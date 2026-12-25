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

## 紹介動画（`app/intro.tsx`、ゴルフ中継風の1本・20.4秒）

使い方の動画とは別の作り。カメラと球とパターが動く場面を1コマずつ描き、芝の上の線と数字を重ねる。黒い帯と太字は使わない（「ださい」と言われてやめた）。

1. 素材: `scripts/hero/README.md` の 1〜2（背景は 16k から切り出す。8k だと奥が粗い）
2. 線: `npx tsx scripts/tutorial/lines.ts 線.json`。デモの記録から、いちばん損している向きをオレンジにする。**画面に出る割合（34回中8回＝24%）が変わったら、`promo.py` の文字も直す**
3. スマホの中: 録画（上の 3 の `replay`）の 7.0 秒からを、時計の帯を足して 1170×2532 の連番 `元の画面/0001.png`〜（24コマ/秒・約4.7秒分）にし、`python3 scripts/tutorial/screens.py 元の画面 画面` で電波・電池・カメラの穴を足す
4. 場面: `HERO_ASSETS=素材 PUTTS=線.json SCREENS=画面 GLOW=1.5 blender -b -P scripts/tutorial/film.py -- 種類 場面/種類 1-200 28 80`（種類は line / sky / phone / cup。途中で止めても続きから描ける。`1-200/12 10 34` で粗い試し描き）
5. つなぐ: `python3 scripts/tutorial/promo.py 場面 使い方の動画の場面 録画 出力`（後ろに秒を付けると、その時刻の絵だけ）→ `intro.mp4` を `assets/video/`、始まりの絵を `assets/images/intro.webp` に置く

本物らしさのために入れてある物:
- 打つ人は画面に出さず、パター（文字やマークは無し）と影だけ。引き・当たり・送りは振り子の動きで、当たった時の速さから球が転がり出す
- カップに落ちる球は、縁・旗竿・底に当たって弾む計算。音もその時刻と強さに合わせる
- 線は、カメラのピントに合わせてぼかし、落ちている影の中では暗くする
- カップの内側は、土の切り口（奥ほど暗い）の下に白い筒。切り口を明るい灰色にすると、低いカメラでは穴でなく石の板に見える
- 芝の葉は穴の中で透明にしている。`transparent_max_bounces` を下げると、カップの壁に黒いひびが出る
