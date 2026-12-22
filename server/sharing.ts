/**
 * 「見せる相手」。招待した相手だけが、持ち主の分析とラウンドを見られる（設計: docs/SHARING.md）。
 *
 *  - 見る権利は読み込みのたびに shares で確かめる（受け取り済み・取り消しなし・本人）
 *  - 隠す項目はここで取り除いてから返す。返す列は1つずつ指定し、列が増えても勝手に漏れないようにする
 */
import { createHash, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { rounds, shares, userProfiles, users } from "../drizzle/schema";
import { getDb, getRoundsWithHoles } from "./db";

const INVITE_DAYS = 7;
const MAX_SHARES = 50;

type ShareScope = { showCourse: boolean; showFeel: boolean };
type FullRound = Awaited<ReturnType<typeof getRoundsWithHoles>>[number];

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "データベースに接続できません" });
  return db;
}

const notFound = () => new TRPCError({ code: "NOT_FOUND", message: "見つからないか、取り消されています" });
const badInvite = () => new TRPCError({ code: "NOT_FOUND", message: "この招待は使えません。期限切れか、使用済みか、取り消されています" });

/** 相手に返してよい項目だけを取り出す */
export function redactRound(r: FullRound, scope: ShareScope) {
  return {
    id: r.id,
    date: r.date,
    courseId: null,
    courseName: scope.showCourse ? r.courseName : "",
    frontNineGreen: scope.showCourse ? r.frontNineGreen : null,
    backNineGreen: scope.showCourse ? r.backNineGreen : null,
    weather: r.weather,
    temperature: r.temperature,
    windSpeed: r.windSpeed,
    roundType: r.roundType,
    competitionFormat: r.competitionFormat,
    grassType: r.grassType,
    stimpmeter: r.stimpmeter,
    mowingHeight: r.mowingHeight,
    compaction: r.compaction,
    greenCondition: r.greenCondition,
    putterId: null,
    putterName: r.putterName,
    totalPutts: r.totalPutts,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    holes: r.holes.map((h) => ({
      holeNumber: h.holeNumber,
      scoreResult: h.scoreResult,
      totalPutts: h.totalPutts,
      putts: h.putts.map((p) => ({
        strokeNumber: p.strokeNumber,
        cupIn: p.cupIn,
        distPrev: p.distPrev,
        result: p.result,
        lengthSteps: p.lengthSteps,
        lengthMeters: p.lengthMeters,
        distanceMeters: p.distanceMeters,
        lineUD: p.lineUD,
        lineLR: p.lineLR,
        missLength: p.missLength,
        missedDirection: p.missedDirection,
        touch: scope.showFeel ? p.touch : null,
        mental: scope.showFeel ? p.mental : null,
      })),
    })),
  };
}

// ─── 持ち主 ───────────────────────────────────────────────────────────────────

export async function createShare(ownerId: number, input: ShareScope & { label: string }) {
  const db = await requireDb();
  const [{ n }] = await db.select({ n: count() }).from(shares).where(and(eq(shares.ownerId, ownerId), isNull(shares.revokedAt)));
  if (n >= MAX_SHARES) throw new TRPCError({ code: "BAD_REQUEST", message: `見せる相手は${MAX_SHARES}人までです` });

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 3600 * 1000);
  const [row] = await db
    .insert(shares)
    .values({ ownerId, label: input.label, showCourse: input.showCourse, showFeel: input.showFeel, tokenHash: hashToken(token), expiresAt })
    .returning({ id: shares.id });
  return { id: row.id, token, expiresAt };
}

export async function listShares(ownerId: number) {
  const db = await requireDb();
  const rows = await db
    .select({
      id: shares.id,
      label: shares.label,
      showCourse: shares.showCourse,
      showFeel: shares.showFeel,
      expiresAt: shares.expiresAt,
      acceptedAt: shares.acceptedAt,
      viewerName: users.name,
    })
    .from(shares)
    .leftJoin(users, eq(users.id, shares.viewerId))
    .where(and(eq(shares.ownerId, ownerId), isNull(shares.revokedAt)))
    .orderBy(desc(shares.createdAt), desc(shares.id));
  const now = Date.now();
  return rows.map((r) => ({ ...r, status: r.acceptedAt ? ("active" as const) : r.expiresAt.getTime() > now ? ("pending" as const) : ("expired" as const) }));
}

export async function updateShare(ownerId: number, id: number, patch: Partial<ShareScope & { label: string }>) {
  const db = await requireDb();
  const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  if (Object.keys(set).length === 0) return;
  const rows = await db
    .update(shares)
    .set(set)
    .where(and(eq(shares.id, id), eq(shares.ownerId, ownerId), isNull(shares.revokedAt)))
    .returning({ id: shares.id });
  if (rows.length === 0) throw notFound();
}

export async function revokeShare(ownerId: number, id: number) {
  const db = await requireDb();
  const rows = await db
    .update(shares)
    .set({ revokedAt: new Date() })
    .where(and(eq(shares.id, id), eq(shares.ownerId, ownerId), isNull(shares.revokedAt)))
    .returning({ id: shares.id });
  if (rows.length === 0) throw notFound();
}

// ─── 招待を受け取る ───────────────────────────────────────────────────────────

/** ログイン前に見せるのは、持ち主の表示名だけ */
export async function previewInvite(token: string) {
  const db = await requireDb();
  const [row] = await db
    .select({ ownerName: users.name })
    .from(shares)
    .innerJoin(users, eq(users.id, shares.ownerId))
    .where(and(eq(shares.tokenHash, hashToken(token)), isNull(shares.viewerId), isNull(shares.revokedAt), gt(shares.expiresAt, new Date())))
    .limit(1);
  if (!row) throw badInvite();
  return { ownerName: row.ownerName ?? "" };
}

export async function acceptInvite(viewerId: number, token: string) {
  const db = await requireDb();
  const tokenHash = hashToken(token);
  return db.transaction(async (tx) => {
    const [invite] = await tx.select().from(shares).where(eq(shares.tokenHash, tokenHash)).for("update").limit(1);
    if (!invite || invite.revokedAt) throw badInvite();
    if (invite.ownerId === viewerId) throw new TRPCError({ code: "BAD_REQUEST", message: "自分が作った招待は受け取れません" });
    // 受け取った本人がリンクを開き直したときは、そのまま見られるようにする
    if (invite.viewerId === viewerId) return { id: invite.id };
    if (invite.viewerId || invite.expiresAt.getTime() <= Date.now()) throw badInvite();

    const now = new Date();
    // 同じ持ち主から前にも見せてもらっていたら、新しい招待に置き換える
    await tx
      .update(shares)
      .set({ revokedAt: now })
      .where(and(eq(shares.ownerId, invite.ownerId), eq(shares.viewerId, viewerId), isNull(shares.revokedAt), ne(shares.id, invite.id)));
    await tx.update(shares).set({ viewerId, acceptedAt: now }).where(eq(shares.id, invite.id));
    return { id: invite.id };
  });
}

// ─── 見る人 ───────────────────────────────────────────────────────────────────

const activeFor = (viewerId: number) => and(eq(shares.viewerId, viewerId), isNotNull(shares.acceptedAt), isNull(shares.revokedAt));

export async function listReceived(viewerId: number) {
  const db = await requireDb();
  return db
    .select({
      id: shares.id,
      ownerName: users.name,
      handicap: userProfiles.handicap,
      latestDate: sql<string | null>`(SELECT max(${rounds.date}) FROM ${rounds} WHERE ${rounds.userId} = ${shares.ownerId})`,
    })
    .from(shares)
    .innerJoin(users, eq(users.id, shares.ownerId))
    .leftJoin(userProfiles, eq(userProfiles.userId, shares.ownerId))
    .where(activeFor(viewerId))
    .orderBy(desc(shares.acceptedAt), desc(shares.id));
}

export async function leaveShare(viewerId: number, id: number) {
  const db = await requireDb();
  const rows = await db.update(shares).set({ revokedAt: new Date() }).where(and(eq(shares.id, id), activeFor(viewerId))).returning({ id: shares.id });
  if (rows.length === 0) throw notFound();
}

export async function getSharedRounds(viewerId: number, id: number) {
  const db = await requireDb();
  const [share] = await db
    .select({ ownerId: shares.ownerId, showCourse: shares.showCourse, showFeel: shares.showFeel, ownerName: users.name, handicap: userProfiles.handicap })
    .from(shares)
    .innerJoin(users, eq(users.id, shares.ownerId))
    .leftJoin(userProfiles, eq(userProfiles.userId, shares.ownerId))
    .where(and(eq(shares.id, id), activeFor(viewerId)))
    .limit(1);
  if (!share) throw notFound();
  const all = await getRoundsWithHoles(share.ownerId);
  return {
    ownerName: share.ownerName ?? "",
    handicap: share.handicap,
    showCourse: share.showCourse,
    rounds: all.map((r) => redactRound(r, share)),
  };
}
