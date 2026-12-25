/** 使い方の動画に使う、記入済みカード（デモと同じ中身）の絵と、その読み取り結果を書き出す。使い方: npx tsx scripts/tutorial/cards.ts 出力フォルダ */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { demoOcrResults } from "../../lib/demo-ocr";

const out = process.argv[2];
const results = demoOcrResults();
for (const r of results) writeFileSync(path.join(out, `card-${r.side}.svg`), decodeURIComponent(r.previewUri!.slice(r.previewUri!.indexOf(",") + 1)));
writeFileSync(path.join(out, "cards.json"), JSON.stringify(Object.fromEntries(results.map((r) => [r.side, { card: r.card, conflicts: r.conflicts, warnings: r.warnings }]))));
