# スタート画面・ホームのゴルフ場の作り方

Blender（Cycles）で描いた 3D を、動画と静止画にしてアプリに入れている。

- 芝・ボール（くぼみ362個）・カップ・旗は `scene.py` が作る。芝は1本ずつの葉を並べたもの（枯れ葉・刈り口・草の種類のまだら入り）。旗は布の計算で、結果は `素材フォルダ/flag-*.npy` に取っておく（計算の中身を変えたら消す）
- 今の `golf-*.mp4`・`golf-*.webp`・`tutorial-*.mp4` は、2026-12-25 に芝・カップ・旗を作り直す前の絵。描き直すと新しい見た目になる
- 背景と光は、本物のゴルフ場を360度撮影した写真 [limpopo_golf_course](https://polyhaven.com/a/limpopo_golf_course)（Poly Haven、CC0＝表示義務なしで自由に使える）
- 動かない景色は1枚だけ描き、ボールと旗の周りだけを1コマずつ描いて `comp.py` で重ねる（1構図5〜10分、M4）

## 作り直す手順

素材は大きいのでリポジトリに入れていない。作業用フォルダで次を行う。

1. Poly Haven から `limpopo_golf_course` の HDR を 4k と 16k で落とし、4k は `素材フォルダ/limpopo_golf_course_4k.hdr` に置く
2. 16k から背景を切り出す: `ffmpeg -i 16k.hdr -vf "crop=5462:4324:8738:3641" -pix_fmt gbrpf32le -compression zip16 素材フォルダ/back.exr`
3. 試し描き: `HERO_ASSETS=素材フォルダ blender -b -P scripts/hero/scene.py -- start 試し.png 1 48 50`（構図 出力 コマ 質 縮小%）。構図は start / short / home / wide
4. 部品を描く: `HERO_ASSETS=素材フォルダ blender -b -P scripts/hero/scene.py -- start 部品/start tiles:1-240 96 100`
5. 重ねる: `python3 scripts/hero/comp.py 部品/start golf-start 出力先`（Pillow・numpy・ffmpeg が要る）
6. 出てきた mp4 を `assets/video/`、png を webp にして `assets/images/` に置く

## 真上から見たグリーン（記録・振り返り・分析の図の下地）

`green-top.py` が作る。素材は要らない（M4 で約10秒）。カップ・距離の輪・ボールは画面側（`components/green/putting-green.tsx`）で重ねるので、絵の中心がカップの位置になる。

1. `blender -b -P scripts/hero/green-top.py -- 出力.png 40 1400`（出力 質 一辺px）
2. webp（質82）にして `assets/images/green-top.webp` に置く
