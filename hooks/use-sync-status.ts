import { useEffect, useState, useSyncExternalStore } from "react";

import { getSyncStatus, onSyncStatus, type SyncStatus } from "@/lib/sync";

/** すぐ送れたときに表示がちらつかないよう、未送信がこの時間続いたら知らせる */
const SETTLE_MS = 2500;

export function useSyncStatus(): SyncStatus & { unsent: string | null } {
  const s = useSyncExternalStore(onSyncStatus, getSyncStatus, getSyncStatus);
  const pending = s.holes + s.rounds + s.edits > 0;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!pending) {
      setLate(false);
      return;
    }
    const t = setTimeout(() => setLate(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [pending]);
  const unsent = !pending || !(late || s.offline) ? null : s.holes > 0 ? `未送信 ${s.holes}ホール` : s.rounds > 0 ? `未送信 ${s.rounds}ラウンド` : "未送信の変更";
  return { ...s, unsent };
}
