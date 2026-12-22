/**
 * AI を呼ばずに、■の検出と枠の判定（チェック欄・数字枠のインク）だけを測る。無料で速いので、枚数を増やして確かめるとき用。
 *
 *   npx tsx scripts/scorecard/eval-pixels.ts <フォルダ> [<フォルダ>…]
 *
 * 誤り = 自信ありと判定して間違えた数。保留 = 判断できず AI に任せた数。DUMP=1 で誤りの場所も出す。
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { CardFill } from "../../lib/scorecard/card-svg";
import type { CardSide } from "../../lib/scorecard/layout";
import { processCardPhoto, type ChoiceMark, type InkMark } from "../../lib/scorecard/process";
import { decodePng } from "../../tests/helpers/png";

for (const dir of process.argv.slice(2)) {
  const sum = { n: 0, wrong: 0, weakWrong: 0, unsure: 0, ink: 0, inkWrong: 0, inkUnsure: 0, lost: [] as string[], ms: 0, cards: 0 };
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".png") && existsSync(path.join(dir, f.replace(".png", ".json"))))) {
    const name = file.replace(".png", "");
    const { side, fill } = JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8")) as { side: CardSide; fill: CardFill };
    const photo = decodePng(readFileSync(path.join(dir, file)));
    const t = Date.now();
    const p = processCardPhoto(photo);
    sum.ms += Date.now() - t;
    sum.cards++;
    if (!p || p.marks.side !== side) {
      sum.lost.push(name);
      continue;
    }
    const bad: string[] = [];
    const choice = (m: ChoiceMark, want: number | undefined, at: string) => {
      sum.n++;
      if (m.hint === "unsure") sum.unsure++;
      else if (m.hint !== (want ?? null)) {
        if (m.strong) sum.wrong++;
        else sum.weakWrong++;
        bad.push(`${at}${m.strong ? "" : "(弱)"} ${m.hint}←${want ?? null} [${m.ratios.map((r) => r.toFixed(2)).join(" ")}]`);
      }
    };
    const ink = (m: InkMark, want: boolean, at: string) => {
      sum.ink++;
      if (m.hint === "unsure") sum.inkUnsure++;
      else if (m.hint !== want) {
        sum.inkWrong++;
        bad.push(`${at} インク ${m.hint}←${want} ${m.ratio.toFixed(3)}`);
      }
    };
    p.marks.rows.forEach((m, i) => {
      const r = fill.rows[i];
      choice(m.puttFor, r?.puttFor, `${i}.puttFor`);
      choice(m.p1.ud, r?.p1?.ud, `${i}.p1.ud`);
      choice(m.p1.lr, r?.p1?.lr, `${i}.p1.lr`);
      choice(m.p1.miss, r?.p1?.miss, `${i}.p1.miss`);
      choice(m.p2.ud, r?.p2?.ud, `${i}.p2.ud`);
      choice(m.p2.lr, r?.p2?.lr, `${i}.p2.lr`);
      const d1 = (r?.p1?.dist ?? "").padStart(2, " ");
      m.p1.dist.forEach((c, k) => ink(c, d1[k] !== " ", `${i}.p1.dist${k}`));
      for (const key of ["p2", "p3"] as const) {
        const [a = "", b = ""] = (r?.[key]?.dist ?? "").split(".");
        ink(m[key].dist[0], a !== "", `${i}.${key}.dist0`);
        ink(m[key].dist[1], b !== "", `${i}.${key}.dist1`);
      }
      ink(m.total, Boolean(r?.total), `${i}.total`);
    });
    if (process.env.DUMP) console.log(`${name}: ${bad.length ? bad.join(" / ") : "誤りなし"}`);
  }
  console.log(
    `${path.basename(dir)}: ${sum.cards}枚 ■なし=${sum.lost.length}${sum.lost.length ? `(${sum.lost.join(",")})` : ""} チェック欄 ${sum.n} 誤り=${sum.wrong} 弱い誤り=${sum.weakWrong} 保留=${sum.unsure} ／ 数字枠 ${sum.ink} 誤り=${sum.inkWrong} 保留=${sum.inkUnsure} ／ ${Math.round(sum.ms / Math.max(1, sum.cards))}ms/枚`,
  );
}
