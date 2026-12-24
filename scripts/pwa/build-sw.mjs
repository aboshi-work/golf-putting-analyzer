/** 書き出した Web アプリ（dist）から、圏外用にしまうファイルの一覧を作り、dist/sw.js を書く。使い方: node scripts/pwa/build-sw.mjs [dist] */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist");
const KEEP = [/^\/_expo\/static\//, /^\/assets\/.*\.(webp|png|ttf|jpg|svg)$/, /^\/icons\//, /^\/manifest\.json$/, /^\/favicon\.ico$/];

const files = readdirSync(dist, { recursive: true })
  .map((f) => `/${String(f).split(path.sep).join("/")}`)
  .filter((f) => !path.basename(f).startsWith("._") && KEEP.some((re) => re.test(f)) && statSync(path.join(dist, f)).isFile())
  .sort();
if (!files.some((f) => f.endsWith(".js"))) throw new Error(`${dist} にアプリ本体が見つかりません`);

const hash = createHash("sha256");
for (const f of ["/index.html", ...files]) hash.update(f).update(readFileSync(path.join(dist, f)));
const source = readFileSync(new URL("./sw.js", import.meta.url), "utf8")
  .replaceAll("__VERSION__", hash.digest("hex").slice(0, 12))
  .replace("__FILES__;", `${JSON.stringify(files.map((f) => encodeURI(f)), null, 1)};`);
writeFileSync(path.join(dist, "sw.js"), source);
const mb = files.reduce((n, f) => n + statSync(path.join(dist, f)).size, 0) / 1e6;
console.log(`sw.js: ${files.length}ファイル・${mb.toFixed(1)}MB を圏外用にしまいます`);
