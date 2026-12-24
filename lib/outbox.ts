/**
 * 送信待ちの箱。ラウンドの作成・情報の編集・ホールの保存は、まずここに入れてから送る。
 *  - 端末に保存し、サーバーが受け取ったと答えるまで消さない
 *  - 圏外で作ったラウンドは仮の番号（local-…）を持ち、送ったあとは ids で本当の番号に読み替える
 *  - 送っている間に同じホールを直しても消えないよう、rev が同じときだけ箱から出す
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { HoleData, Round } from "./types";

export type RoundInfo = Omit<Round, "id" | "createdAt" | "updatedAt" | "holes" | "totalPutts" | "holesPlayed">;

export type Outbox = {
  rev: number;
  /** まだサーバーに無いラウンド。attemptedAt = 送り始めた時刻（返事を失ったときの二重登録を防ぐ） */
  rounds: Record<string, { info: RoundInfo; createdAt: string; attemptedAt: string | null }>;
  edits: Record<string, { patch: Partial<RoundInfo>; rev: number }>;
  holes: Record<string, Record<string, { hole: HoleData; rev: number }>>;
  /** 仮の番号 → サーバーの番号 */
  ids: Record<string, string>;
};

const LEGACY_KEY = "putting_analyzer_pending_hole_saves";
const keyOf = (userId: string) => `putting_analyzer_outbox:${userId}`;

export const emptyOutbox = (): Outbox => ({ rev: 0, rounds: {}, edits: {}, holes: {}, ids: {} });
export const isLocalId = (id: string) => id.startsWith("local-");
export const resolveId = (box: Outbox, id: string) => box.ids[id] ?? id;

// ─── 中身の変更（純粋な計算） ────────────────────────────────────────────────

export function putRound(box: Outbox, localId: string, info: RoundInfo, createdAt: string) {
  box.rev++;
  box.rounds[localId] = { info, createdAt, attemptedAt: null };
}

export function putHoles(box: Outbox, roundId: string, holes: HoleData[]) {
  const id = resolveId(box, roundId);
  const rev = ++box.rev;
  const slot = (box.holes[id] ??= {});
  for (const hole of holes) slot[hole.holeNumber] = { hole, rev };
}

export function putEdit(box: Outbox, roundId: string, patch: Partial<RoundInfo>) {
  const id = resolveId(box, roundId);
  box.edits[id] = { patch: { ...box.edits[id]?.patch, ...patch }, rev: ++box.rev };
}

/** ラウンドがサーバーにできた。仮の番号に付いていた編集とホールを、本当の番号へ付け替える */
export function roundCreated(box: Outbox, localId: string, serverId: string) {
  delete box.rounds[localId];
  box.ids[localId] = serverId;
  if (box.edits[localId]) box.edits[serverId] = box.edits[localId];
  if (box.holes[localId]) box.holes[serverId] = { ...box.holes[serverId], ...box.holes[localId] };
  delete box.edits[localId];
  delete box.holes[localId];
}

export function editSent(box: Outbox, id: string, rev: number) {
  if (box.edits[id]?.rev === rev) delete box.edits[id];
}

export function holesSent(box: Outbox, id: string, sent: Record<string, { rev: number }>) {
  const slot = box.holes[id];
  if (!slot) return;
  for (const [n, { rev }] of Object.entries(sent)) if (slot[n]?.rev === rev) delete slot[n];
  if (Object.keys(slot).length === 0) delete box.holes[id];
}

export function dropRound(box: Outbox, roundId: string) {
  const id = resolveId(box, roundId);
  delete box.rounds[id];
  delete box.edits[id];
  delete box.holes[id];
}

export function countPending(box: Outbox) {
  return {
    rounds: Object.keys(box.rounds).length,
    edits: Object.keys(box.edits).length,
    holes: Object.values(box.holes).reduce((n, slot) => n + Object.keys(slot).length, 0),
  };
}

// ─── 表示用: サーバーの記録に、送信待ちを重ねる ─────────────────────────────

export function withHoles(round: Round, changed: HoleData[]): Round {
  const byNumber = new Map([...round.holes, ...changed].map((h) => [h.holeNumber, h]));
  const holes = Array.from({ length: 18 }, (_, i): HoleData => byNumber.get(i + 1) ?? { holeNumber: i + 1, scoreResult: "par", totalPutts: 0, putts: [] });
  return { ...round, holes, totalPutts: holes.reduce((n, h) => n + h.totalPutts, 0), holesPlayed: holes.filter((h) => h.totalPutts > 0).length };
}

export function overlayRound(round: Round, box: Outbox): Round {
  const edit = box.edits[round.id];
  const slot = box.holes[round.id];
  if (!edit && !slot) return round;
  return withHoles({ ...round, ...edit?.patch }, Object.values(slot ?? {}).map((x) => x.hole));
}

export function localRound(box: Outbox, id: string): Round | null {
  const r = box.rounds[id];
  if (!r) return null;
  return overlayRound(withHoles({ ...r.info, id, holes: [], totalPutts: 0, createdAt: r.createdAt, updatedAt: r.createdAt }, []), box);
}

export function overlayRounds(rounds: Round[], box: Outbox): Round[] {
  const locals = Object.keys(box.rounds).map((id) => localRound(box, id)!);
  return [...locals, ...rounds.map((r) => overlayRound(r, box))].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

// ─── 端末への保存 ───────────────────────────────────────────────────────────

export async function readOutbox(userId: string): Promise<Outbox> {
  const raw = await AsyncStorage.getItem(keyOf(userId));
  return raw ? { ...emptyOutbox(), ...(JSON.parse(raw) as Outbox) } : emptyOutbox();
}

let tail: Promise<unknown> = Promise.resolve();

/** 読む → 変える → 書く を1つずつ順に行う（別のタブとも重ならない）。書けなければ例外にして、画面に失敗と出す */
export function changeOutbox(userId: string, change: (box: Outbox) => void): Promise<Outbox> {
  const work = async () => {
    const box = await readOutbox(userId);
    change(box);
    await AsyncStorage.setItem(keyOf(userId), JSON.stringify(box));
    return box;
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  const next = tail.then(() => (locks ? (locks.request(`outbox:${userId}`, work) as unknown as Promise<Outbox>) : work()));
  tail = next.catch(() => undefined);
  return next;
}

/** 旧版（ホールだけの送信待ち）に残っていた分を引き継ぐ */
export async function adoptLegacyQueue(userId: string): Promise<void> {
  const raw = await AsyncStorage.getItem(LEGACY_KEY);
  if (!raw) return;
  const items = JSON.parse(raw) as { roundId: string; holes: HoleData[] }[];
  await changeOutbox(userId, (box) => {
    for (const { roundId, holes } of items) putHoles(box, roundId, holes.filter((h) => !box.holes[roundId]?.[h.holeNumber]));
  });
  await AsyncStorage.removeItem(LEGACY_KEY);
}
