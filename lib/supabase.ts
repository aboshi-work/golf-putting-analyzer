import { createClient, type Session } from "@supabase/supabase-js";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * Storage adapter that uses AsyncStorage for native and localStorage for web.
 * AsyncStorage is used (not SecureStore) because Supabase tokens can exceed
 * the 2KB size limit of SecureStore on iOS.
 */
const ExpoStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === "web") {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    }
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === "web") {
      try {
        localStorage.setItem(key, value);
      } catch {}
      return;
    }
    try {
      await AsyncStorage.setItem(key, value);
    } catch {}
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === "web") {
      try {
        localStorage.removeItem(key);
      } catch {}
      return;
    }
    try {
      await AsyncStorage.removeItem(key);
    } catch {}
  },
};

/** supabase-js の既定と同じ名前。圏外でも、ログイン済みかどうかをここから読む */
const AUTH_STORAGE_KEY = `sb-${supabaseUrl.replace(/^https?:\/\//, "").split(".")[0]}-auth-token`;

/**
 * 端末に残っているログイン情報（有効期限は見ない）。
 * 期限切れのまま圏外で開くと getSession() は「未ログイン」を返すので、ログイン画面へ飛ばさないためにこちらを使う。
 * ログアウトや無効になったログインは、supabase-js がこの保存ごと消す。
 */
export async function readStoredSession(): Promise<Session | null> {
  try {
    const s = JSON.parse((await ExpoStorageAdapter.getItem(AUTH_STORAGE_KEY)) ?? "null");
    return s?.user?.id && s.refresh_token ? (s as Session) : null;
  } catch {
    return null;
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: ExpoStorageAdapter,
    storageKey: AUTH_STORAGE_KEY,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === "web",
  },
});
