/**
 * 見せる相手（画面側）。サーバーは server/sharing.ts、設計は docs/SHARING.md。
 * デモモードではメモリ上の架空の相手を使い、通信しない。
 */
import { Platform } from "react-native";

import { dbRoundToClient, trpcMutate, trpcQuery, type DbRound } from "./api-golf";
import { generateDemoRounds } from "./demo-data";
import { isDemoMode, loadDemoFlag, onDemoModeChange } from "./demo-mode";
import { WEB_ORIGIN } from "./print-card";
import type { Round } from "./types";

export type ShareScope = { showCourse: boolean; showFeel: boolean };
export type ShareOut = ShareScope & {
  id: number;
  label: string;
  status: "pending" | "active" | "expired";
  expiresAt: string;
  acceptedAt: string | null;
  /** 受け取った人の、アプリに登録した名前 */
  viewerName: string | null;
};
export type ShareIn = { id: number; ownerName: string | null; handicap: number | null; latestDate: string | null };
export type SharedData = { ownerName: string; handicap: number | null; showCourse: boolean; rounds: Round[] };

const DAY = 24 * 3600 * 1000;

// ─── デモ ─────────────────────────────────────────────────────────────────────

type Demo = { out: ShareOut[]; in: ShareIn[]; seq: number };
let demo: Demo | null = null;
onDemoModeChange(() => {
  demo = null;
});

function demoRounds(): Round[] {
  return generateDemoRounds(12, 77).map((r) => ({
    ...r,
    totalPutts: r.holes.reduce((a, h) => a + h.totalPutts, 0),
    // 「メンタルとタッチは見せない」相手の例
    holes: r.holes.map((h) => ({ ...h, putts: h.putts.map((p) => ({ ...p, touch: null, mental: null })) })),
  }));
}

function d(): Demo {
  if (!demo) {
    const now = Date.now();
    const iso = (days: number) => new Date(now + days * DAY).toISOString();
    demo = {
      seq: 10,
      out: [
        { id: 1, label: "佐藤コーチ", status: "active", showCourse: true, showFeel: false, expiresAt: iso(-5), acceptedAt: iso(-12), viewerName: "佐藤" },
        { id: 2, label: "田中さん", status: "pending", showCourse: true, showFeel: false, expiresAt: iso(4.5), acceptedAt: null, viewerName: null },
      ],
      in: [{ id: 3, ownerName: "鈴木", handicap: 6, latestDate: demoRounds().map((r) => r.date).sort().at(-1) ?? null }],
    };
  }
  return demo;
}

async function inDemo(): Promise<boolean> {
  await loadDemoFlag();
  return isDemoMode();
}

// ─── 持ち主 ───────────────────────────────────────────────────────────────────

export async function listShares(): Promise<ShareOut[]> {
  if (await inDemo()) return d().out.map((s) => ({ ...s }));
  return trpcQuery<ShareOut[]>("golf.sharing.list");
}

/** 合言葉は # の後ろに置く（サーバーの記録に残らない） */
export function inviteUrl(token: string): string {
  const origin = Platform.OS === "web" ? window.location.origin : WEB_ORIGIN;
  return `${origin}/invite#t=${token}`;
}

export async function createShare(input: ShareScope & { label: string }): Promise<{ id: number; url: string }> {
  if (await inDemo()) {
    const id = ++d().seq;
    d().out.unshift({ ...input, id, status: "pending", expiresAt: new Date(Date.now() + 7 * DAY).toISOString(), acceptedAt: null, viewerName: null });
    return { id, url: inviteUrl("demo") };
  }
  const { id, token } = await trpcMutate<{ id: number; token: string }>("golf.sharing.create", input);
  return { id, url: inviteUrl(token) };
}

export async function updateShare(id: number, patch: Partial<ShareScope>): Promise<void> {
  if (await inDemo()) {
    d().out = d().out.map((s) => (s.id === id ? { ...s, ...patch } : s));
    return;
  }
  await trpcMutate("golf.sharing.update", { id, ...patch });
}

export async function revokeShare(id: number): Promise<void> {
  if (await inDemo()) {
    d().out = d().out.filter((s) => s.id !== id);
    return;
  }
  await trpcMutate("golf.sharing.revoke", { id });
}

// ─── 招待を受け取る（デモでは使わない） ───────────────────────────────────────

export const previewInvite = (token: string) => trpcMutate<{ ownerName: string }>("golf.sharing.preview", { token });
export const acceptInvite = (token: string) => trpcMutate<{ id: number }>("golf.sharing.accept", { token });

// ─── 見る人 ───────────────────────────────────────────────────────────────────

export async function listReceived(): Promise<ShareIn[]> {
  if (await inDemo()) return [...d().in];
  return trpcQuery<ShareIn[]>("golf.sharing.received");
}

export async function leaveShare(id: number): Promise<void> {
  if (await inDemo()) {
    d().in = d().in.filter((s) => s.id !== id);
    return;
  }
  await trpcMutate("golf.sharing.leave", { id });
}

export async function getSharedData(id: number): Promise<SharedData> {
  if (await inDemo()) {
    const s = d().in.find((x) => x.id === id);
    if (!s) throw new Error("見つからないか、取り消されています");
    return { ownerName: s.ownerName ?? "", handicap: s.handicap, showCourse: true, rounds: demoRounds().sort((a, b) => b.date.localeCompare(a.date)) };
  }
  const res = await trpcQuery<Omit<SharedData, "rounds"> & { rounds: DbRound[] }>("golf.sharing.rounds", { id });
  return { ...res, rounds: res.rounds.map(dbRoundToClient).sort((a, b) => b.date.localeCompare(a.date)) };
}

/** 「鈴木」→「鈴木さん」。名前が未設定の人もいる */
export function withSan(name: string | null | undefined): string {
  const n = name?.trim();
  return n ? `${n}さん` : "名前が未設定の方";
}
