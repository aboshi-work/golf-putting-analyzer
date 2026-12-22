import { Platform } from "react-native";
import * as Linking from "expo-linking";

import { supabase } from "./supabase";

/** Google ログインを始める。失敗したら画面に出す文を返す */
export async function startGoogleLogin(): Promise<string | null> {
  try {
    const redirectTo = Platform.OS === "web" && typeof window !== "undefined" ? `${window.location.origin}/oauth/callback` : Linking.createURL("oauth/callback");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    return error?.message ?? null;
  } catch {
    return "Googleログインに失敗しました";
  }
}
