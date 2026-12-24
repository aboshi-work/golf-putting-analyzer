import { beforeEach, describe, expect, it, vi } from "vitest";

/** 端末の保存・通信を差し替えた、小さなサーバー。圏外や不調を再現する */
const env = vi.hoisted(() => ({
  store: new Map<string, string>(),
  user: "u1" as string | null,
  server: { rounds: [] as any[], nextId: 100 },
  /** 呼ばれる前に実行する。例外を投げれば「届かなかった」になる */
  before: (_name: string): void | Promise<void> => undefined,
  /** 処理のあとに実行する。例外を投げれば「登録はできたが返事を失った」になる */
  after: (_name: string): void => undefined,
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => env.store.get(k) ?? null,
    setItem: async (k: string, v: string) => void env.store.set(k, v),
    removeItem: async (k: string) => void env.store.delete(k),
  },
}));
vi.mock("../_core/auth", () => ({ getStoredUserId: async () => env.user }));
vi.mock("../api-golf", () => {
  const call =
    (name: string, work: (...a: any[]) => unknown) =>
    async (...a: any[]) => {
      await env.before(name);
      const r = structuredClone(work(...a));
      env.after(name);
      return r;
    };
  const find = (id: string) => {
    const r = env.server.rounds.find((x) => x.id === id);
    if (!r) throw new RejectedByServer("Round not found", "NOT_FOUND");
    return r;
  };
  return {
    getRounds: call("getRounds", () => env.server.rounds),
    getRoundsWithHoles: call("getRoundsWithHoles", () => env.server.rounds),
    getRound: call("getRound", find),
    saveRound: call("saveRound", (r) => {
      const at = new Date().toISOString();
      const round = { ...r, id: String(env.server.nextId++), holes: [], totalPutts: 0, holesPlayed: 0, createdAt: at, updatedAt: at };
      env.server.rounds.push(round);
      return round;
    }),
    updateRound: call("updateRound", (id, patch) => Object.assign(find(id), patch)),
    saveHolesForRound: call("saveHolesForRound", (id, holes) => {
      const r = find(id);
      const m = new Map(r.holes.map((h: any) => [h.holeNumber, h]));
      for (const h of holes) m.set(h.holeNumber, h);
      r.holes = [...m.values()];
      r.totalPutts = r.holes.reduce((n: number, h: any) => n + h.totalPutts, 0);
      r.holesPlayed = r.holes.filter((h: any) => h.totalPutts > 0).length;
    }),
    deleteRound: call("deleteRound", (id) => {
      env.server.rounds = env.server.rounds.filter((r) => r.id !== id);
      return true;
    }),
  };
});

import { ApiError as RejectedByServer, OfflineError } from "../net-error";
import { deleteRound, getRound, getRoundsWithHoles, saveHolesForRound, saveRound, updateRound } from "../storage";
import { discardProblem, flush, getSyncStatus } from "../sync";
import type { HoleData, Round } from "../types";

const hole = (holeNumber: number, totalPutts = 2): HoleData => ({ holeNumber, scoreResult: "par", totalPutts, putts: [] });
const info = (courseName = "山の上カントリー"): Omit<Round, "id" | "createdAt" | "updatedAt"> => ({
  date: "2026-12-24", weather: "sunny", windSpeed: "calm", courseId: "", courseName, frontNineGreen: "", backNineGreen: "", roundType: "private",
  competitionFormat: "stroke", grassType: "bent", stimpmeter: 9, greenCondition: "good", putterId: "", putterName: "", holes: [], totalPutts: 0,
});
const offline = () => (env.before = () => { throw new OfflineError(); });
const online = () => (env.before = () => undefined);
const putts = (r: { holes: HoleData[] } | null | undefined) => Object.fromEntries((r?.holes ?? []).filter((h) => h.totalPutts > 0).map((h) => [h.holeNumber, h.totalPutts]));

describe("スマホに先に保存して、あとで送る", () => {
  beforeEach(async () => {
    await flush();
    env.store.clear();
    env.user = "u1";
    env.server = { rounds: [], nextId: 100 };
    env.after = () => undefined;
    online();
    if (!process.env.SHOW) vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("圏外でラウンドを始めて18番まで入れ、電波が戻ると1つのラウンドとして届く", async () => {
    offline();
    const r = await saveRound(info());
    for (let n = 1; n <= 18; n++) await saveHolesForRound(r.id, [hole(n)]);
    await flush();
    expect(env.server.rounds).toHaveLength(0);
    expect((await getRound(r.id))?.totalPutts).toBe(36);
    expect((await getRoundsWithHoles()).map((x) => x.id)).toEqual([r.id]);
    expect(getSyncStatus()).toMatchObject({ rounds: 1, holes: 18, offline: true });

    online();
    await flush();
    expect(env.server.rounds).toHaveLength(1);
    expect(env.server.rounds[0].holes).toHaveLength(18);
    expect(getSyncStatus()).toMatchObject({ rounds: 0, holes: 0, offline: false, problem: null });
    // 開いたままの画面は仮の番号を使い続ける
    expect((await getRound(r.id))?.totalPutts).toBe(36);
    await saveHolesForRound(r.id, [hole(18, 1)]);
    await flush();
    expect(putts(env.server.rounds[0])[18]).toBe(1);
    expect(await getRoundsWithHoles()).toHaveLength(1);
  });

  it("登録はできたのに返事を失っても、二重に登録しない", async () => {
    env.after = (name) => { if (name === "saveRound") throw new OfflineError(); };
    const r = await saveRound(info());
    await saveHolesForRound(r.id, [hole(1, 3)]);
    await flush();
    expect(env.server.rounds).toHaveLength(1);
    env.after = () => undefined;
    await flush();
    expect(env.server.rounds).toHaveLength(1);
    expect(putts(env.server.rounds[0])).toEqual({ 1: 3 });
  });

  it("同じ日に同じコースで2ラウンド始めたら、2つとも登録する", async () => {
    offline();
    await saveRound(info());
    await saveRound(info());
    online();
    await flush();
    expect(env.server.rounds).toHaveLength(2);
  });

  it.each([
    ["ログイン切れ", () => new RejectedByServer("Please login", "UNAUTHORIZED")],
    ["サーバーの不調", () => new RejectedByServer("Database not available", "INTERNAL_SERVER_ERROR")],
    ["おかしな返事", () => new RejectedByServer("API error 502")],
  ])("%s でも記録を消さず、直ったら送る", async (_label, error) => {
    await getRoundsWithHoles(); // アプリはホームで一覧を読んでから始まる
    const r = await saveRound(info());
    await flush();
    env.before = () => { throw error(); };
    await saveHolesForRound(r.id, [hole(1), hole(2)]);
    await flush();
    expect(getSyncStatus().holes).toBe(2);
    expect(putts(await getRound(r.id))).toEqual({ 1: 2, 2: 2 });
    online();
    await flush();
    expect(putts(env.server.rounds[0])).toEqual({ 1: 2, 2: 2 });
  });

  it("送っている間に同じホールを直しても、直したほうが残る", async () => {
    const r = await saveRound(info());
    await flush();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let first = true;
    env.before = (name) => {
      if (name !== "saveHolesForRound" || !first) return;
      first = false;
      return gate;
    };
    await saveHolesForRound(r.id, [hole(5, 3)]);
    await vi.waitFor(() => expect(first).toBe(false));
    await saveHolesForRound(r.id, [hole(5, 1), hole(6, 2)]);
    release();
    await flush();
    expect(putts(env.server.rounds[0])).toEqual({ 5: 1, 6: 2 });
    expect(getSyncStatus().holes).toBe(0);
  });

  it("別の端末で消されたラウンドの分は知らせるだけで、ほかは送り、本人が選ぶまで消さない", async () => {
    const gone = await saveRound(info("消えたコース"));
    const alive = await saveRound(info());
    await flush();
    env.server.rounds = env.server.rounds.filter((r) => r.courseName !== "消えたコース");
    await saveHolesForRound(gone.id, [hole(1)]);
    await saveHolesForRound(alive.id, [hole(1)]);
    await flush();
    expect(putts(env.server.rounds[0])).toEqual({ 1: 2 });
    expect(getSyncStatus().holes).toBe(1);
    expect(getSyncStatus().problem).not.toBeNull();
    await discardProblem();
    expect(getSyncStatus()).toMatchObject({ holes: 0, problem: null });
  });

  it("圏外でも、前に開いた記録を見られて、直せる", async () => {
    const r = await saveRound(info());
    await saveHolesForRound(r.id, [hole(1)]);
    await flush();
    const [seen] = await getRoundsWithHoles();
    offline();
    expect(putts((await getRoundsWithHoles())[0])).toEqual({ 1: 2 });
    await updateRound(seen.id, { weather: "rainy" });
    await saveHolesForRound(seen.id, [hole(2, 3)]);
    const shown = await getRound(seen.id);
    expect(shown?.weather).toBe("rainy");
    expect(putts(shown)).toEqual({ 1: 2, 2: 3 });
    online();
    await flush();
    expect(env.server.rounds[0]).toMatchObject({ weather: "rainy" });
    // 送り終えた直後にまた圏外になっても、控えに残っている
    offline();
    expect(putts((await getRoundsWithHoles())[0])).toEqual({ 1: 2, 2: 3 });
  });

  it("別の人がログインしたら、前の人の未送信は見せず、送らない", async () => {
    offline();
    await saveRound(info());
    await flush();
    env.user = "u2";
    online();
    await flush();
    expect(env.server.rounds).toHaveLength(0);
    expect(await getRoundsWithHoles()).toHaveLength(0);
    env.user = "u1";
    await flush();
    expect(env.server.rounds).toHaveLength(1);
  });

  it("まだ送っていないラウンドは圏外でも消せて、あとから登録されない", async () => {
    offline();
    const local = await saveRound(info());
    await flush();
    expect(await deleteRound(local.id)).toBe(true);
    expect(getSyncStatus().rounds).toBe(0);
    online();
    await flush();
    expect(env.server.rounds).toHaveLength(0);
  });

  it("旧版の送信待ちに残っていたホールを引き継ぐ", async () => {
    const r = await saveRound(info());
    await flush();
    const id = env.server.rounds[0].id;
    env.store.set("putting_analyzer_pending_hole_saves", JSON.stringify([{ roundId: id, holes: [hole(3, 3)], queuedAt: "" }]));
    await flush();
    expect(putts(env.server.rounds[0])).toEqual({ 3: 3 });
    expect(env.store.has("putting_analyzer_pending_hole_saves")).toBe(false);
    expect(putts(await getRound(r.id))).toEqual({ 3: 3 });
  });
});

describe("電波が弱いとき", () => {
  it("待たせず控えを出し、あとから届いた新しい記録を知らせる", async () => {
    env.store.clear();
    env.user = "u1";
    env.server = { rounds: [], nextId: 100 };
    online();
    await saveRound(info());
    await flush();
    await getRoundsWithHoles();
    vi.useFakeTimers();
    try {
      env.server.rounds[0].courseName = "別の端末で直した名前";
      env.before = () => new Promise<void>((resolve) => setTimeout(resolve, 6000));
      const before = getSyncStatus().refreshed;
      const reading = getRoundsWithHoles();
      await vi.advanceTimersByTimeAsync(3000);
      expect((await reading)[0].courseName).toBe("山の上カントリー");
      expect(getSyncStatus().refreshed).toBe(before);
      await vi.advanceTimersByTimeAsync(4000);
      expect(getSyncStatus()).toMatchObject({ refreshed: before + 1, offline: false });
    } finally {
      vi.useRealTimers();
    }
    online();
    expect((await getRoundsWithHoles())[0].courseName).toBe("別の端末で直した名前");
  });
});
