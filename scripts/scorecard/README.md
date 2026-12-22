# パッティングカード v4 のスクリプト

- `gen-fixtures.ts`・`build-fewshot.ts` は Microsoft Edge のヘッドレスをコマンドラインで呼んで撮影する（`edge-shot.ts`。Playwright 不要）。
  Playwright の page.screenshot は Edge 158 で止まる（2026-11-26）。
- `render-pdf.js` だけ Playwright を使う。一時ディレクトリで `npm i playwright@latest`（1.65 で動作確認）し、`NODE_PATH=<その node_modules>` を付けて実行する（Microsoft Edge チャネル）。

| スクリプト | 役割 |
|---|---|
| `build-card.ts` | `lib/scorecard/layout.ts` から印刷用 HTML と各面の SVG を `public/scorecard/` に生成（`npx tsx`） |
| `render-pdf.js` | HTML → A4 PDF。日本語フォントは静的 TTF に差し替えて埋め込む |
| `gen-fixtures.ts` | 手書き風に記入したカードを斜め・回転・照明ムラ付きで撮った「合成写真」と正解 JSON を `tests/fixtures/` に生成 |
| `build-fewshot.ts` | OCR のお手本（記入済みカード画像＋正解）を `server/_core/card-fewshot.ts` に埋め込む |
| `eval-ocr.ts` | 実際の Gemini で合成写真を読み、フィールドごとの正解率と「要確認に出ない誤読」を表示（課金あり） |
| `gen-handwriting.ts` | 本物の手書き数字（MNIST）を貼った評価写真を作る。`npx tsx scripts/scorecard/gen-handwriting.ts <MNIST のフォルダ> <出力先>`。測るときは `FIXTURE_DIR=<出力先>` |
| `gen-rough.py` | 歩きながら書いて、ポケットでシワになったカードの写真を作る（折り目・陰・汗・自分の影・親指）。`FLAT=1` を付けた `gen-handwriting.ts` の出力が材料。使い方はファイルの先頭 |
| `eval-pixels.ts` | AI を呼ばずに、■の検出と枠の判定だけを測る（無料・速い）。`npx tsx scripts/scorecard/eval-pixels.ts <フォルダ>…` |

`eval-ocr.ts` は Gemini の無料枠（1モデル 1分15回）に当たるので、枚数が多いときは `CONCURRENCY=2` にする。
レイアウトを変えたら上から順に全部やり直し、`npx vitest run` と `eval-ocr.ts` で確認する。
