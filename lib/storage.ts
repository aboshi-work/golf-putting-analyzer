/**
 * storage.ts
 *
 * 画面が記録を読み書きする入口。デモ・ログイン中・未ログインの切り替えはここで行う。
 *  - ラウンドとホールの書き込みは、端末の送信待ち（lib/outbox.ts）に入れてから送る（lib/sync.ts）
 *  - 読み込みは、サーバーに届かなければ端末の控えを返す
 *  - パター・コースの登録と、ラウンドの削除は、電波のある所でだけできる（lib/api-golf.ts を直接呼ぶ）
 *
 * getUserProfile / saveUserProfile also fall back to AsyncStorage so the app
 * remains usable before the user is authenticated (e.g. profile name is stored
 * locally until a server round-trip can succeed).
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  UserProfile,
  Putter,
  GolfCourse,
  Round,
  HoleData,
  STORAGE_KEYS,
  DEFAULT_USER_PROFILE,
} from "./types";

import { getStoredUserId } from "./_core/auth";
import * as RemoteApi from "./api-golf";
import { DemoStore, isDemoMode, loadDemoFlag } from "./demo-mode";
import { dropRound, isLocalId, localRound, overlayRound, overlayRounds, putEdit, putHoles, putRound, readOutbox, resolveId, withHoles, type RoundInfo } from "./outbox";
import { changeCachedRounds, flush, readThrough, record, settled } from "./sync";

/**
 * デモモード中はメモリ上のサンプルデータ、それ以外はサーバー（tRPC）を使う。
 * 画面側は storage.ts の関数だけを呼ぶので、切り替えはここで完結する。
 */
async function api(): Promise<Pick<typeof RemoteApi, keyof typeof DemoStore>> {
  // 起動直後はフラグの読み込みを待つ（デモ中に本番 API を呼ばないため）
  await loadDemoFlag();
  return isDemoMode() ? DemoStore : RemoteApi;
}

/** 控えと送信待ちを使うのは、ログイン中だけ（デモはメモリ上のデータだけで動く） */
async function syncUser(): Promise<string | null> {
  return (await loadDemoFlag()) ? null : getStoredUserId();
}

// ─── ID generator (kept for backward compat; not used for server data) ────────

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// ─── User Profile ─────────────────────────────────────────────────────────────
// Falls back to AsyncStorage so an unauthenticated user can still store a name.

export async function getUserProfile(): Promise<UserProfile | null> {
  if (await loadDemoFlag()) return DemoStore.getUserProfile();
  try {
    const userId = await syncUser();
    const profile = userId ? await readThrough("profile", userId, RemoteApi.getUserProfile) : await RemoteApi.getUserProfile();
    if (profile) {
      // 名前はサーバー(users.name)が正。未設定なら旧バージョンで端末に保存した名前を補う。
      if (!profile.name) {
        try {
          const local = await AsyncStorage.getItem(STORAGE_KEYS.USER_PROFILE);
          if (local) {
            const localProfile: UserProfile = JSON.parse(local);
            if (localProfile.name) profile.name = localProfile.name;
          }
        } catch {
          // Ignore AsyncStorage read errors
        }
      }
      return profile;
    }
  } catch {
    // API unavailable — fall through to local storage
  }

  // AsyncStorage fallback
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.USER_PROFILE);
    return data ? JSON.parse(data) : null;
  } catch (error) {
    console.error("[storage] Error getting user profile from AsyncStorage:", error);
    return null;
  }
}

export async function saveUserProfile(
  profile: Partial<UserProfile>,
): Promise<UserProfile> {
  if (await loadDemoFlag()) return DemoStore.saveUserProfile(profile);
  // Always persist to AsyncStorage (covers offline / unauthenticated case)
  let localProfile: UserProfile;
  try {
    const existing = await AsyncStorage.getItem(STORAGE_KEYS.USER_PROFILE);
    const now = new Date().toISOString();
    const parsed: UserProfile | null = existing ? JSON.parse(existing) : null;
    localProfile = parsed
      ? { ...parsed, ...profile, updatedAt: now }
      : {
          id: generateId(),
          ...DEFAULT_USER_PROFILE,
          ...profile,
          createdAt: now,
          updatedAt: now,
        };
    await AsyncStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(localProfile));
  } catch (error) {
    console.error("[storage] Error saving user profile to AsyncStorage:", error);
    const now = new Date().toISOString();
    localProfile = {
      id: generateId(),
      ...DEFAULT_USER_PROFILE,
      ...profile,
      createdAt: now,
      updatedAt: now,
    };
  }

  // Best-effort server sync (non-fatal on failure)
  try {
    const serverProfile = await (await api()).saveUserProfile(profile);
    return { ...serverProfile, name: serverProfile.name || localProfile.name };
  } catch {
    // Server unavailable — return local data
    return localProfile;
  }
}

// ─── Putters ──────────────────────────────────────────────────────────────────

export async function getPutters(): Promise<Putter[]> {
  const userId = await syncUser();
  return userId ? readThrough("putters", userId, RemoteApi.getPutters) : (await api()).getPutters();
}

export async function getPutter(id: string): Promise<Putter | null> {
  return (await api()).getPutter(id);
}

export async function savePutter(
  putter: Omit<Putter, "id" | "createdAt" | "updatedAt">,
): Promise<Putter> {
  return (await api()).savePutter(putter);
}

export async function updatePutter(
  id: string,
  updates: Partial<Putter>,
): Promise<Putter | null> {
  return (await api()).updatePutter(id, updates);
}

export async function deletePutter(id: string): Promise<boolean> {
  return (await api()).deletePutter(id);
}

// ─── Courses ──────────────────────────────────────────────────────────────────

export async function getCourses(): Promise<GolfCourse[]> {
  const userId = await syncUser();
  return userId ? readThrough("courses", userId, RemoteApi.getCourses) : (await api()).getCourses();
}

export async function getCourse(id: string): Promise<GolfCourse | null> {
  return (await api()).getCourse(id);
}

export async function saveCourse(
  course: Omit<GolfCourse, "id" | "createdAt">,
): Promise<GolfCourse> {
  return (await api()).saveCourse(course);
}

export async function updateCourse(
  id: string,
  updates: Partial<Omit<GolfCourse, "id" | "createdAt">>,
): Promise<GolfCourse | null> {
  return (await api()).updateCourse(id, updates);
}

export async function deleteCourse(id: string): Promise<boolean> {
  return (await api()).deleteCourse(id);
}

// ─── Rounds ───────────────────────────────────────────────────────────────────
// 書き込みは送信待ちの箱（lib/outbox.ts）に入れてから送る。読み込みは、サーバーの記録か端末の控えに送信待ちを重ねて返す。

export async function getRounds(): Promise<Round[]> {
  const userId = await syncUser();
  if (!userId) return (await api()).getRounds();
  return getRoundsWithHoles();
}

export async function getRoundsWithHoles(fromDate?: string): Promise<Round[]> {
  const userId = await syncUser();
  if (!userId) return (await api()).getRoundsWithHoles(fromDate);
  let rounds: Round[] = [];
  try {
    rounds = await readThrough("rounds", userId, () => RemoteApi.getRoundsWithHoles());
  } catch (e) {
    // 控えがまだ無い端末でも、圏外で始めたラウンドは見せる
    if (Object.keys((await readOutbox(userId)).rounds).length === 0) throw e;
  }
  const all = overlayRounds(rounds, await readOutbox(userId));
  return fromDate ? all.filter((r) => r.date >= fromDate) : all;
}

export async function getRound(id: string): Promise<Round | null> {
  const userId = await syncUser();
  if (!userId) return (await api()).getRound(id);
  const box = await readOutbox(userId);
  const local = localRound(box, id);
  if (local) return local;
  const known = resolveId(box, id);
  if (isLocalId(known)) return null;
  const rounds = await readThrough("rounds", userId, () => RemoteApi.getRoundsWithHoles());
  const round = rounds.find((r) => r.id === known) ?? (await RemoteApi.getRound(known));
  return round && overlayRound(round, await readOutbox(userId));
}

const newLocalId = () => `local-${generateId()}`;

function toInfo(round: Partial<Round>): Partial<RoundInfo> {
  const { id: _id, holes: _holes, totalPutts: _t, holesPlayed: _p, createdAt: _c, updatedAt: _u, ...info } = round;
  return info;
}

export async function saveRound(
  round: Omit<Round, "id" | "createdAt" | "updatedAt">,
): Promise<Round> {
  const userId = await syncUser();
  if (!userId) return (await api()).saveRound(round);
  const id = newLocalId();
  const box = await record(userId, (b) => {
    putRound(b, id, toInfo(round) as RoundInfo, new Date().toISOString());
    if (round.holes.length > 0) putHoles(b, id, round.holes);
  });
  void flush();
  return localRound(box, id)!;
}

export async function updateRound(
  id: string,
  updates: Partial<Round>,
): Promise<Round | null> {
  const userId = await syncUser();
  if (!userId) return (await api()).updateRound(id, updates);
  await record(userId, (b) => {
    putEdit(b, id, toInfo(updates));
    if (updates.holes?.length) putHoles(b, id, updates.holes);
  });
  void flush();
  return getRound(id);
}

/** 削除は電波のある所でだけできる（まだ送っていないラウンドは端末から消すだけ）。できなければ false */
export async function deleteRound(id: string): Promise<boolean> {
  const userId = await syncUser();
  if (!userId) return (await api()).deleteRound(id);
  await settled();
  const serverId = resolveId(await readOutbox(userId), id);
  if (!isLocalId(serverId) && !(await RemoteApi.deleteRound(serverId))) return false;
  await changeCachedRounds(userId, (rounds) => rounds.filter((r) => r.id !== serverId));
  await record(userId, (b) => dropRound(b, serverId));
  return true;
}

export async function resetRoundHoles(id: string): Promise<boolean> {
  const userId = await syncUser();
  if (!userId) return (await api()).resetRoundHoles(id);
  await settled();
  const serverId = resolveId(await readOutbox(userId), id);
  if (!isLocalId(serverId) && !(await RemoteApi.resetRoundHoles(serverId))) return false;
  await changeCachedRounds(userId, (rounds) => rounds.map((r) => (r.id === serverId ? withHoles({ ...r, holes: [] }, []) : r)));
  await record(userId, (b) => {
    delete b.holes[serverId];
  });
  return true;
}

export async function deleteAllRounds(): Promise<boolean> {
  const userId = await syncUser();
  if (!userId) return (await api()).deleteAllRounds();
  await settled();
  if (!(await RemoteApi.deleteAllRounds())) return false;
  await changeCachedRounds(userId, () => []);
  await record(userId, (b) => Object.assign(b, { rounds: {}, edits: {}, holes: {} }));
  return true;
}

// ─── Holes ────────────────────────────────────────────────────────────────────

/** ホールの保存。端末に書けた時点で終わり、送信はうしろで行う */
export async function saveHolesForRound(roundId: string, holes: HoleData[]): Promise<void> {
  const userId = await syncUser();
  if (!userId) {
    await (await api()).saveHolesForRound(roundId, holes);
    return;
  }
  await record(userId, (b) => putHoles(b, roundId, holes));
  void flush();
}

// ─── Utility ──────────────────────────────────────────────────────────────────

/**
 * clearAllData — clears local AsyncStorage only.
 * Server data is not deleted (use account deletion for that).
 */
export async function clearAllData(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.USER_PROFILE,
      STORAGE_KEYS.PUTTERS,
      STORAGE_KEYS.COURSES,
      STORAGE_KEYS.ROUNDS,
    ]);
  } catch (error) {
    console.error("[storage] Error clearing local data:", error);
    throw error;
  }
}
