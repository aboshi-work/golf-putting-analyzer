/** 電波が無くて読み取れなかったカードの写真。読み取って保存するまで端末に残す */
import { getStoredUserId } from "./_core/auth";
import { dbGet, dbSet } from "./local-db";
import type { PreparedImage } from "./ocr-image";
import type { CardSide } from "./scorecard/layout";

export type SavedCard = { id: string; roundId?: string; savedAt: string; shots: { side: CardSide; prepared: PreparedImage }[] };

const keyOf = async () => {
  const userId = await getStoredUserId();
  return userId ? `photos:${userId}` : null;
};

export async function listCards(): Promise<SavedCard[]> {
  const key = await keyOf();
  return key ? ((await dbGet<SavedCard[]>(key).catch(() => undefined)) ?? []) : [];
}

/** 同じ id なら置き換える。残せなかったときは例外にする（「残しました」と言わないため） */
export async function keepCard(card: SavedCard): Promise<void> {
  const key = await keyOf();
  if (!key) throw new Error("ログインが必要です");
  const rest = ((await dbGet<SavedCard[]>(key)) ?? []).filter((c) => c.id !== card.id);
  await dbSet(key, [...rest, card]);
}

export async function removeCard(id: string): Promise<void> {
  const key = await keyOf();
  if (key) await dbSet(key, (await listCards()).filter((c) => c.id !== id));
}
