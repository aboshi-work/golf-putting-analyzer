/**
 * 撮影画面 → 確認画面への読み取り結果の受け渡し（メモリ上）。
 * 補正済みプレビュー画像を含むため URL パラメータには載せない。
 */
import type { CardSide } from "./scorecard/layout";
import type { OcrCard } from "./scorecard/ocr";

export type SideResult = {
  side: CardSide;
  card: OcrCard;
  conflicts: string[];
  warnings: Record<number, string[]>;
  /** 補正済み画像（JPEG base64）。補正できなかったときは撮影した写真 */
  preview: string | null;
  /** preview の代わりに表示する画像の URI（デモのサンプルで SVG を出すとき） */
  previewUri?: string;
  rectified: boolean;
  blurry: boolean;
  /** 2つのモデルで読み比べできたか。false なら片方の読みだけなので、数字を見比べてもらう */
  verified?: boolean;
};

/** cardId = 端末に残してある写真（lib/photo-box.ts）。保存できたら消す */
type OcrSession = { roundId?: string; cardId?: string; results: SideResult[] };

let pending: OcrSession | null = null;

export function setOcrSession(value: OcrSession) {
  pending = value;
}

export function getOcrSession() {
  return pending;
}

export function clearOcrSession() {
  pending = null;
}
