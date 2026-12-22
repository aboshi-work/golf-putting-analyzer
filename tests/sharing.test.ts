/**
 * 見せる相手（server/sharing.ts）。メモリ上の Postgres（PGlite）に本物のマイグレーションを流し、
 * 実際の API を2人以上のユーザーで呼んで、見せてはいけない物が返らないことを確かめる。
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { rounds, shares, userProfiles, users, type User } from "../drizzle/schema";

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("postgres", () => ({ default: () => ({}) }));
vi.mock("drizzle-orm/postgres-js", () => ({ drizzle: () => h.db }));
process.env.DATABASE_URL = "postgres://test-only.invalid/none";

import { appRouter } from "../server/routers";

const pg = new PGlite();
const db = drizzle(pg);
const as = (user: User | null) => appRouter.createCaller({ user }).golf;
const code = (c: string) => expect.objectContaining({ code: c });

let owner: User;
let coach: User;
let stranger: User;

beforeAll(async () => {
  h.db = db;
  await pg.exec("CREATE ROLE anon; CREATE ROLE authenticated; GRANT ALL ON SCHEMA public TO anon, authenticated; ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated;");
  const dir = path.resolve(__dirname, "../drizzle");
  for (const f of readdirSync(dir).filter((x) => /^\d{4}_.*\.sql$/.test(x)).sort()) await pg.exec(readFileSync(path.join(dir, f), "utf8"));
}, 30000);

beforeEach(async () => {
  await db.delete(users);
  [owner, coach, stranger] = await db
    .insert(users)
    .values([
      { openId: "o", name: "持ち主", email: "owner@example.com" },
      { openId: "c", name: "コーチ", email: "coach@example.com" },
      { openId: "s", name: "他人", email: "stranger@example.com" },
    ])
    .returning();
  await db.insert(userProfiles).values({ userId: owner.id, handicap: 6, birthDate: "1980-01-02" });
  const round = await as(owner).rounds.create({ date: "2026-12-01", courseName: "秘密カントリー", frontNineGreen: "Aグリーン" });
  await as(owner).holes.upsertHoles({
    roundId: round.id,
    holes: [{ holeNumber: 1, scoreResult: "par", totalPutts: 1, putts: [{ strokeNumber: 1, cupIn: true, distanceMeters: 3, lengthMeters: 3, touch: 4, mental: "2" }] }],
  });
});

const invite = (o: Partial<{ label: string; showCourse: boolean; showFeel: boolean }> = {}) => as(owner).sharing.create({ label: "佐藤コーチ", showCourse: true, showFeel: false, ...o });
const shareTo = async (user: User, o = {}) => {
  const { token } = await invite(o);
  return (await as(user).sharing.accept({ token })).id;
};

describe("招待と閲覧", () => {
  it("招待を受け取った人は、ラウンドを見られる", async () => {
    const { token } = await invite();
    expect(await as(null).sharing.preview({ token })).toEqual({ ownerName: "持ち主" });
    const { id } = await as(coach).sharing.accept({ token });
    const res = await as(coach).sharing.rounds({ id });
    expect(res.ownerName).toBe("持ち主");
    expect(res.handicap).toBe(6);
    expect(res.rounds).toHaveLength(1);
    expect(res.rounds[0].holes[0].putts[0].distanceMeters).toBe(3);
    expect(await as(coach).sharing.received()).toEqual([{ id, ownerName: "持ち主", handicap: 6, latestDate: "2026-12-01" }]);
    expect(await as(owner).sharing.list()).toMatchObject([{ id, label: "佐藤コーチ", viewerName: "コーチ", status: "active" }]);
  });

  it("合言葉そのものは DB に残さない", async () => {
    const { token } = await invite();
    const [row] = await db.select().from(shares);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("他人・未ログイン・持ち主自身は、その番号でデータを取れない", async () => {
    const id = await shareTo(coach);
    await expect(as(stranger).sharing.rounds({ id })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(owner).sharing.rounds({ id })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(null).sharing.rounds({ id })).rejects.toEqual(code("UNAUTHORIZED"));
    expect(await as(stranger).sharing.received()).toEqual([]);
  });

  it("受け取る前の招待では見られない", async () => {
    const { id } = await invite();
    await expect(as(coach).sharing.rounds({ id })).rejects.toEqual(code("NOT_FOUND"));
  });
});

describe("使えないリンク", () => {
  it("使用済みのリンクは別の人には使えない。本人が開き直すのはよい", async () => {
    const { token } = await invite();
    const { id } = await as(coach).sharing.accept({ token });
    await expect(as(stranger).sharing.accept({ token })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(null).sharing.preview({ token })).rejects.toEqual(code("NOT_FOUND"));
    expect(await as(coach).sharing.accept({ token })).toEqual({ id });
  });

  it("期限切れ・取り消し済み・でたらめのリンクは使えない", async () => {
    const a = await invite();
    await db.update(shares).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(shares.id, a.id));
    const b = await invite();
    await as(owner).sharing.revoke({ id: b.id });
    for (const token of [a.token, b.token, "x".repeat(43)]) {
      await expect(as(null).sharing.preview({ token })).rejects.toEqual(code("NOT_FOUND"));
      await expect(as(coach).sharing.accept({ token })).rejects.toEqual(code("NOT_FOUND"));
    }
    expect(await as(owner).sharing.list()).toMatchObject([{ id: a.id, status: "expired" }]);
  });

  it("自分の招待は受け取れない", async () => {
    const { token } = await invite();
    await expect(as(owner).sharing.accept({ token })).rejects.toEqual(code("BAD_REQUEST"));
  });
});

describe("取り消しと範囲", () => {
  it("取り消すと、すぐ見られなくなる。取り消したリンクで入り直すこともできない", async () => {
    const { token } = await invite();
    const { id } = await as(coach).sharing.accept({ token });
    await as(owner).sharing.revoke({ id });
    await expect(as(coach).sharing.rounds({ id })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(coach).sharing.accept({ token })).rejects.toEqual(code("NOT_FOUND"));
    expect(await as(coach).sharing.received()).toEqual([]);
  });

  it("見る人が自分から外れられる。他人は外せない", async () => {
    const id = await shareTo(coach);
    await expect(as(stranger).sharing.leave({ id })).rejects.toEqual(code("NOT_FOUND"));
    await as(coach).sharing.leave({ id });
    await expect(as(coach).sharing.rounds({ id })).rejects.toEqual(code("NOT_FOUND"));
  });

  it("隠した項目と個人情報は、応答のどこにも入らない", async () => {
    const id = await shareTo(coach, { showCourse: false, showFeel: false });
    const res = await as(coach).sharing.rounds({ id });
    const text = JSON.stringify(res);
    for (const secret of ["秘密カントリー", "Aグリーン", "owner@example.com", "1980-01-02", '"userId"']) expect(text).not.toContain(secret);
    expect(res.rounds[0].holes[0].putts[0]).toMatchObject({ touch: null, mental: null });

    await as(owner).sharing.update({ id, showCourse: true, showFeel: true });
    const open = await as(coach).sharing.rounds({ id });
    expect(open.rounds[0].courseName).toBe("秘密カントリー");
    expect(open.rounds[0].holes[0].putts[0]).toMatchObject({ touch: 4, mental: "2" });
  });

  it("範囲の変更と取り消しは持ち主だけができる", async () => {
    const id = await shareTo(coach);
    for (const u of [coach, stranger]) {
      await expect(as(u).sharing.update({ id, showFeel: true })).rejects.toEqual(code("NOT_FOUND"));
      await expect(as(u).sharing.revoke({ id })).rejects.toEqual(code("NOT_FOUND"));
    }
  });

  it("同じ人をもう一度招待したら、新しい範囲に置き換わる", async () => {
    const first = await shareTo(coach);
    const second = await shareTo(coach, { showFeel: true });
    await expect(as(coach).sharing.rounds({ id: first })).rejects.toEqual(code("NOT_FOUND"));
    expect(await as(coach).sharing.received()).toHaveLength(1);
    expect(await as(owner).sharing.list()).toMatchObject([{ id: second, showFeel: true }]);
  });
});

describe("書き換えの防止", () => {
  it("見る人は、持ち主のラウンドを読み書きする API を使えない", async () => {
    const shareId = await shareTo(coach);
    const { id } = (await as(coach).sharing.rounds({ id: shareId })).rounds[0];
    await expect(as(coach).rounds.get({ id })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(coach).rounds.delete({ id })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(coach).rounds.resetHoles({ id })).rejects.toEqual(code("NOT_FOUND"));
    await expect(as(coach).holes.upsertHoles({ roundId: id, holes: [] })).rejects.toEqual(code("NOT_FOUND"));
    await as(coach).rounds.update({ id, courseName: "書き換え" }).catch(() => undefined);
    await as(coach).rounds.deleteAll();
    expect(await db.select().from(rounds)).toMatchObject([{ id, courseName: "秘密カントリー", totalPutts: 1 }]);
  });

  it("サーバー以外のロールは shares を読めない", async () => {
    const r = await pg.query<{ a: boolean; b: boolean; rls: boolean }>(
      `SELECT has_table_privilege('anon','public.shares','SELECT') a, has_table_privilege('authenticated','public.shares','SELECT') b, (SELECT relrowsecurity FROM pg_class WHERE relname='shares') rls`,
    );
    expect(r.rows[0]).toEqual({ a: false, b: false, rls: true });
  });

  it("持ち主が退会すると、共有も消える", async () => {
    await shareTo(coach);
    await db.delete(users).where(eq(users.id, owner.id));
    expect(await db.select().from(shares)).toEqual([]);
  });
});
