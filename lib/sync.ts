/**
 * 送信待ちの箱（lib/outbox.ts）をサーバーへ送り、サーバーの記録の控えを端末に持つ。
 * 送るきっかけ: 保存した直後・アプリを開いたとき・前面に戻ったとき・電波が戻ったとき・未送信がある間は30秒ごと。
 */
import { AppState } from "react-native";

import * as RemoteApi from "./api-golf";
import { getStoredUserId } from "./_core/auth";
import { dbDelete, dbGet, dbSet } from "./local-db";
import { isRejected, knownOffline, withDeadline } from "./net-error";
import { adoptLegacyQueue, changeOutbox, countPending, dropRound, editSent, holesSent, readOutbox, roundCreated, withHoles, type Outbox, type RoundInfo } from "./outbox";
import type { Round } from "./types";

// ─── 状態（画面に「未送信」を出すため） ─────────────────────────────────────

export type SyncStatus = {
  holes: number;
  rounds: number;
  edits: number;
  sending: boolean;
  /** 直近のやりとりがサーバーに届かなかった */
  offline: boolean;
  /** 控えを出したあとで、中身の違う新しい記録が届くたびに増える。画面はこれを見て読み直す */
  refreshed: number;
  /** 送り直しても受け取ってもらえない記録 */
  problem: { roundIds: string[]; message: string } | null;
};

let status: SyncStatus = { holes: 0, rounds: 0, edits: 0, sending: false, offline: false, refreshed: 0, problem: null };
const listeners = new Set<() => void>();
export const getSyncStatus = () => status;
export function onSyncStatus(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
function setStatus(patch: Partial<SyncStatus>) {
  if (Object.entries(patch).every(([k, v]) => status[k as keyof SyncStatus] === v)) return;
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}
const showCounts = (box: Outbox) => setStatus(countPending(box));

/** 箱を変えて、未送信の数を画面に伝える */
export async function record(userId: string, change: (box: Outbox) => void): Promise<Outbox> {
  const box = await changeOutbox(userId, change);
  showCounts(box);
  return box;
}

// ─── サーバーの記録の控え ───────────────────────────────────────────────────

type CacheName = "rounds" | "putters" | "courses" | "profile";
const cacheKey = (name: CacheName, userId: string) => `${name}:${userId}`;
/** 送信で控えが変わるたびに増える。読み込み中に送信が終わったら、古い読み込み結果で上書きしない */
let generation = 0;

export async function readCache<T>(name: CacheName, userId: string): Promise<T | undefined> {
  return dbGet<T>(cacheKey(name, userId)).catch(() => undefined);
}

export async function changeCachedRounds(userId: string, change: (rounds: Round[]) => Round[]): Promise<void> {
  generation++;
  const rounds = await readCache<Round[]>("rounds", userId);
  if (rounds) await dbSet(cacheKey("rounds", userId), change(rounds)).catch((e) => console.warn("[sync] cache write failed", e));
}

export async function clearCache(userId: string): Promise<void> {
  await Promise.all((["rounds", "putters", "courses", "profile"] as const).map((n) => dbDelete(cacheKey(n, userId)).catch(() => undefined)));
}

/** 電波が弱いとき、画面を待たせる上限。過ぎたら控えを出す */
const READ_WAIT_MS = 2500;
/** 一度届かなかったら、しばらくは控えを先に出す（画面を開くたびに待たせない） */
const WEAK_SIGNAL_MS = 30_000;
let weakUntil = 0;

/** サーバーから読む。届かなければ控えを返す。控えも無ければ失敗のまま返す */
export async function readThrough<T>(name: CacheName, userId: string, fetcher: () => Promise<T>): Promise<T> {
  const cached = await readCache<T>(name, userId);
  const fresh = async (): Promise<T> => {
    let seen = generation;
    let value = await fetcher();
    if (seen !== generation) {
      seen = generation;
      value = await fetcher();
    }
    // 読んでいる間に送信が進んだら、古い内容かもしれないので控えにはしない
    if (seen === generation) await dbSet(cacheKey(name, userId), value).catch((e) => console.warn("[sync] cache write failed", e));
    weakUntil = 0;
    setStatus({ offline: false });
    return value;
  };
  if (cached === undefined) {
    return fresh().catch((e) => {
      if (!isRejected(e)) setStatus({ offline: true });
      throw e;
    });
  }
  if (knownOffline()) {
    setStatus({ offline: true });
    return cached;
  }
  const work = fresh();
  const showLater = () =>
    void work.then(
      (value) => JSON.stringify(value) !== JSON.stringify(cached) && setStatus({ refreshed: status.refreshed + 1 }),
      () => undefined,
    );
  if (Date.now() < weakUntil) {
    showLater();
    return cached;
  }
  try {
    return await withDeadline(work, READ_WAIT_MS);
  } catch (e) {
    if (isRejected(e)) throw e;
    showLater();
    weakUntil = Date.now() + WEAK_SIGNAL_MS;
    setStatus({ offline: true });
    return cached;
  }
}

// ─── 送信 ───────────────────────────────────────────────────────────────────

let running: Promise<void> | null = null;
let again = false;

/** 未送信をすべて送る。同時には1つしか動かない。送信中に呼ばれたら、終わったあとにもう一度送る */
export function flush(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await run();
      } while (again);
    } finally {
      // 「もう一度」の確認と同時に空ける。あとで空けると、その間の保存が送られずに残る
      running = null;
    }
  })();
  return running;
}

/** 送信中なら終わるまで待つ（削除と作成がぶつからないように） */
export const settled = (): Promise<void> => running ?? Promise.resolve();

async function run(): Promise<void> {
  const userId = await getStoredUserId();
  if (!userId) return;
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return sendAll(userId);
  // 別のタブが送っている間は任せる
  await locks.request(`flush:${userId}`, { ifAvailable: true }, (lock) => (lock ? sendAll(userId) : undefined));
}

async function sendAll(userId: string): Promise<void> {
  await adoptLegacyQueue(userId).catch((e) => console.warn("[sync] legacy queue", e));
  let box = await readOutbox(userId);
  showCounts(box);
  const pending = (b: Outbox) => Object.values(countPending(b)).some((n) => n > 0);
  if (!pending(box)) return setStatus({ problem: null });
  if (knownOffline()) return setStatus({ offline: true });

  setStatus({ sending: true });
  const refused = new Map<string, string>();
  /** 断られた記録だけ飛ばして続ける。届かなかったときは例外のまま止める */
  const attempt = async (roundId: string, work: () => Promise<void>) => {
    if ((await getStoredUserId()) !== userId) throw new Error("ログインが変わりました");
    try {
      await work();
    } catch (e) {
      if (!isRejected(e)) throw e;
      refused.set(roundId, e instanceof Error ? e.message : String(e));
    }
  };

  try {
    for (;;) {
      const rev = box.rev;
      for (const localId of Object.keys(box.rounds)) await attempt(localId, () => sendRound(userId, localId));
      box = await readOutbox(userId);
      for (const [id, { patch, rev: sentRev }] of Object.entries(box.edits)) {
        if (box.rounds[id]) continue;
        await attempt(id, async () => {
          await RemoteApi.updateRound(id, patch);
          await changeCachedRounds(userId, (rounds) => rounds.map((r) => (r.id === id ? { ...r, ...patch } : r)));
          await record(userId, (b) => editSent(b, id, sentRev));
        });
      }
      for (const [id, slot] of Object.entries(box.holes)) {
        if (box.rounds[id]) continue;
        await attempt(id, async () => {
          const holes = Object.values(slot).map((x) => x.hole);
          await RemoteApi.saveHolesForRound(id, holes);
          await changeCachedRounds(userId, (rounds) => rounds.map((r) => (r.id === id ? withHoles(r, holes) : r)));
          await record(userId, (b) => holesSent(b, id, slot));
        });
      }
      box = await readOutbox(userId);
      // 送っている間に新しい入力が増えていたら、続けて送る
      if (box.rev === rev || !pending(box)) break;
    }
    weakUntil = 0;
    setStatus({ offline: false });
  } catch (e) {
    console.warn("[sync] stopped, will retry:", e instanceof Error ? e.message : e);
    setStatus({ offline: true });
  } finally {
    setStatus({
      sending: false,
      problem: refused.size ? { roundIds: [...refused.keys()], message: [...refused.values()][0] } : null,
    });
  }
}

/** 端末とサーバーの時計のずれの許容 */
const CLOCK_SLACK_MS = 10 * 60 * 1000;

async function sendRound(userId: string, localId: string): Promise<void> {
  const before = await readOutbox(userId);
  const item = before.rounds[localId];
  if (!item) return;
  let created: Round | undefined;
  if (item.attemptedAt) {
    // 前回は返事をもらえなかった。実は登録できていたなら、もう1つ作らずにそれを使う
    const since = Date.parse(item.attemptedAt) - CLOCK_SLACK_MS;
    const known = new Set(Object.values(before.ids));
    created = (await RemoteApi.getRounds()).find((r) => !known.has(r.id) && Date.parse(r.createdAt) >= since && sameRound(r, item.info) && !r.holesPlayed);
  } else {
    await record(userId, (b) => {
      if (b.rounds[localId]) b.rounds[localId].attemptedAt = new Date().toISOString();
    });
  }
  created ??= await RemoteApi.saveRound({ ...item.info, holes: [], totalPutts: 0 });
  const round = created;
  if (!(await readOutbox(userId)).rounds[localId]) {
    // 送っている間に、本人がこのラウンドを消した
    await RemoteApi.deleteRound(round.id);
    return;
  }
  await changeCachedRounds(userId, (rounds) => [withHoles(round, []), ...rounds.filter((r) => r.id !== round.id)]);
  await record(userId, (b) => roundCreated(b, localId, round.id));
}

function sameRound(r: Round, info: RoundInfo): boolean {
  return r.date.slice(0, 10) === info.date.slice(0, 10) && r.courseName === info.courseName && r.putterName === info.putterName && r.weather === info.weather && r.stimpmeter === info.stimpmeter;
}

/** 受け取ってもらえない記録の控えを、端末から消す（本人が選んだときだけ） */
export async function discardProblem(): Promise<void> {
  const userId = await getStoredUserId();
  const ids = status.problem?.roundIds ?? [];
  if (!userId) return;
  await record(userId, (box) => ids.forEach((id) => dropRound(box, id)));
  setStatus({ problem: null });
}

/** 圏外でもラウンドを始められるように、開いた時点で必要な一覧を端末にそろえる */
async function warmCache(): Promise<void> {
  const userId = await getStoredUserId();
  if (!userId || knownOffline()) return;
  const load = <T,>(name: CacheName, fetcher: () => Promise<T>) => readThrough(name, userId, fetcher).catch(() => undefined);
  await Promise.all([load("rounds", () => RemoteApi.getRoundsWithHoles()), load("putters", RemoteApi.getPutters), load("courses", RemoteApi.getCourses), load("profile", RemoteApi.getUserProfile)]);
}

const RETRY_MS = 30_000;

/** ログイン中に1回だけ呼ぶ。返り値を呼ぶと止まる */
export function startSync(): () => void {
  const go = () => void flush();
  const app = AppState.addEventListener("change", (s) => s === "active" && go());
  const timer = setInterval(() => {
    if (AppState.currentState !== "active") return;
    if (status.holes + status.rounds + status.edits > 0) go();
  }, RETRY_MS);
  const web = typeof window !== "undefined" && typeof window.addEventListener === "function";
  const back = () => {
    weakUntil = 0;
    setStatus({ offline: false });
    go();
  };
  const gone = () => setStatus({ offline: true });
  if (web) {
    window.addEventListener("online", back);
    window.addEventListener("offline", gone);
    // 容量が足りないときに、ブラウザがこのアプリの控えを勝手に消さないように頼む
    void navigator.storage?.persist?.().catch(() => undefined);
  }
  if (knownOffline()) gone();
  void flush().then(warmCache);
  return () => {
    app.remove();
    clearInterval(timer);
    if (web) {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", gone);
    }
  };
}
