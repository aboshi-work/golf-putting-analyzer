/**
 * 開いた招待の合言葉を、ログインで画面が移る間だけ端末に置いておく。
 * 受け取った・断った・1日たったら消す。
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "putting_analyzer_pending_invite";
const KEEP_MS = 24 * 3600 * 1000;

export async function setPendingInvite(token: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() })).catch(() => undefined);
}

export async function clearPendingInvite(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}

export async function getPendingInvite(): Promise<string | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null");
    if (typeof v?.token === "string" && Date.now() - v.at < KEEP_MS) return v.token;
    if (v) await clearPendingInvite();
  } catch {
    // 読めなければ、招待は無かったものとして扱う
  }
  return null;
}

/** ログイン直後の行き先。招待の途中だったら招待画面へ戻す */
export async function afterLoginPath(): Promise<"/invite" | "/(tabs)"> {
  return (await getPendingInvite()) ? "/invite" : "/(tabs)";
}
