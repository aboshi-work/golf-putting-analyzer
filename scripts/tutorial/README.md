# 使い方の動画の作り方

アプリの「使い方の動画」（`app/tutorial.tsx`）で流す4本。声とBGMは無く、字幕と効果音だけ。
実写風の場面（芝に立つスマホ・芝に置いたカード・カップの寄り）は Blender、スマホの中は本物のアプリの録画。録画はデモのデータだけを使う。

**アプリの画面を変えたら、録り直す**（場面の描き直しは要らない）。

1. 素材: `scripts/hero/README.md` の 1〜2 と同じ。背景はぼけるので 8k でもよい（切り出しは `crop=2731:2162:4369:1820`）
2. 場面（最初の1回だけ。M4 で約15分）: `HERO_ASSETS=素材 CARD=カード.png blender -b -P scripts/tutorial/scene.py -- 種類 出力 コマ 質 縮小%`
   - `phone 場面/phone.png 1 160 140`、`card 場面/card-scene.png 1 160 130`、`cup 場面/cup/ 1-58 48 75`
   - カード.png は、デモの記入済みカード（`lib/demo-ocr.ts` の `previewUri` の SVG）を幅 2400px ほどの画像にした物
3. 録画: アプリを `npx expo export` して手元で配り、playwright を入れたフォルダから `node <このフォルダ>/record.mjs アドレス 録画`（台本と字幕はこのファイルの `CLIPS`）
   - `scan` だけは準備が要る。AI は呼ばず、読み取りの返事は録画の台本が返す
     - `npx tsx scripts/tutorial/cards.ts 写真` で、カードの絵（SVG）と読み取り結果（`cards.json`）を書き出す
     - 同じフォルダに `photo-out.jpg`・`photo-in.jpg` を置く（2 の `card` の場面を OUT・IN それぞれのカードで描き、カードの部分を切り出した物）
     - デモでは「読み取る」を押せないので、仮のログインで動かす。アプリは `EXPO_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co` で `--clear` を付けて組み立てる（本物の接続先では動かさない）
     - `PHOTOS=写真 node <このフォルダ>/record.mjs アドレス 録画 scan`
4. 合成: `python3 scripts/tutorial/compose.py 場面 録画 出力 live`（scan / replay / analysis も同じ）。後ろに秒を付けると、その時刻の絵だけを書く
5. mp4 を `assets/video/tutorial-*.mp4`、一覧に出す絵を `assets/images/tutorial-*.webp` に置く。秒数や手順が変わったら `lib/tutorials.ts` も直す
6. 紹介動画（`app/intro.tsx`）: `python3 scripts/tutorial/promo.py 場面 録画 出力` → `intro.mp4` を `assets/video/`、始まりの絵を `assets/images/intro.webp` に置く。どの録画の何秒を使うかは `SHOTS`、字幕は `SAYS`。録り直して時刻がずれたら `SHOTS` も直す
