# Claude Code 引き継ぎメモ

## 現在の状態

- 作業ブランチ: `fable5/v3-card-analytics-3d`（`fable5/gemini3-ui-refresh` から分岐。2026-09-25 の v3 改修）
- GitHub: `aboshi-work/golf-putting-analyzer`（2026-11 に `aboshiDaisuke/putting-analyzer-v2` から移動・改名。古い URL は GitHub が転送する）
- ドラフトPR: https://github.com/aboshiDaisuke/putting-analyzer-v2/pull/1
- Supabase project ref: `ijrrzinlhqhinlmzunzn` (`putting-analyzer`)
- 本番: https://putting-analyzer-v2.vercel.app/
- **2026-09-25 に Supabase を Restore し、migration 0003・0004・0005 を本番に適用済み**
  （`scripts/db/apply-migrations.ts --apply`。RLS 有効・anon の REST は 401 を確認。適用前のデータは scratchpad に JSON で退避）。
  本番 DB は drizzle の適用履歴テーブルが**空**（手動適用の運用）なので `drizzle-kit migrate` は使わないこと
- 停止の原因: 停止防止の cron が `main`（本番）に入っていなかった。PR #1 をマージすると Vercel の日次 cron が有効になる

## 2026-09-16 の修正（コミット済み・未プッシュ・本番DB未適用）

- RLS 対応の migration `drizzle/0004_enable_rls.sql`（RLS 有効化 + anon/authenticated の権限取消）
- `drizzle/0003_holes_unique_and_fk_indexes.sql`（holes の (roundId, holeNumber) ユニーク、FK 索引、重複行の事前削除）
- ホール保存を1トランザクション化し、ラウンド合計をサーバーで再計算（`server/db.ts` `saveHoles`）
- 手入力のメートル距離が分析に反映されない不具合、OCR のホール番号強制上書き、日付の1日ずれ、
  一覧の平均パット分母、ネイティブ OAuth スキーム、health エンドポイントの情報露出を修正
- 傾斜「未記入」を null で保持（フラットと区別）、ラグ分析は 2nd パットの距離を使用
- 表示名を `users.name` に保存、認証 context にキャッシュ導入、cookie 認証経路など未使用コードを削除

## 2026-09-16 追加分（OCR精度向上・機能）

- OCR: 台形補正（Web）→ 枠の画素判定 → responseSchema → お手本画像 few-shot → 二重読み → 整合性チェック。
  詳細は FABLE5_VERSION.md。`OCR_VERIFY_MODEL` を Vercel 環境変数に追加すると検証モデルを変更/無効化できる（未設定なら lite で有効）
- オフライン保存キュー、距離別チャートのツアー目安、CSV エクスポート
- （v2 の `scripts/ocr/`・`lib/ocr-layout.ts` は v3 で廃止）

## 2026-12-24 コースで使う前提の入力画面と、使い方の動画（ブランチ `feat/real-use`。プッシュ済み・2026-12-25 本番反映済み）

- **ホール入力**（`app/hole-input/[id].tsx`）: 「1打目が入れば」→ パット数 → 1打目の位置 → 「n番へ」の4回で次のホールへ（前は2パットで7回）。ショート/オーバー・2nd・3rd は任意で、左の「2nd も入れる」から
  - ラウンド中に押す部品は高さ56以上・薄い灰色の文字なし・1画面に収める（グリーンの高さで調整。390×664 と 360×640 で確認。幅320では「外れ方」だけスクロールが要る）
- **直した不具合**: Web では、ラウンド詳細のグリーン上の番号と、分析の「得意な場所」を押しても反応しなかった（クリックに `locationX` が無い）。`pressPoint()`（`putting-green.tsx`）で位置を取る
- **使い方の動画**（`/tutorial`、`lib/tutorials.ts`）: 4本・各30秒以内。本人の希望で声とBGMは無し、効果音だけ。実写風の場面（Blender）に、本物のアプリの録画をはめ込む。入口はホーム（ラウンド3件未満とデモ）と設定
  - 作り方は `scripts/tutorial/README.md`。**画面を変えたら録り直す**（場面の描き直しは不要）。動画は圏外用にはしまわない（一覧の絵と文字の手順は圏外でも出る）
- **紹介動画**（`/intro`、20.4秒）: ログインしていない人も見られる。入口はログイン画面の「紹介動画」。ゴルフ中継風の4場面（外れるパット → 苦手な線 → スマホ → カップイン）
  - 場面は `film.py`、芝の上の線は `lines.ts`（デモの記録から）、数字と音は `promo.py`。前の版は「ださい」で作り直した。**黒い帯・太字の字幕・説明調の言葉は使わない**
  - 2026-12-25「もっとリアルに」で全コマ描き直し: パターで打つ動き、枯れ葉や刈り口のある芝、布の旗、土の切り口が見えるカップ、パターに立てかけたスマホ、風と鳥の薄い音。構成・言葉・数字は前と同じ。スタート画面・ホーム・使い方の動画の芝は前の絵のまま（同じ台本で描き直せる）
- 2026-12-25 に main へ直接マージ（`495abae`、PR なし・DB の変更なし）。本番で、ログイン画面 → 紹介動画（音つきで最後まで）→ デモ → 使い方の一覧と、未ログインの API 401 を確認
- 既知: `/login`・`/intro` などを直接開くと React #418 が出る（画面は自動で描き直され、使える）。`vercel.json` の rewrite がどのアドレスでも `/index.html` を返すため。前からある
- 次の候補（本人に提案済み・未決）: 練習の記録（DBに表の追加が要る）、記録の自動バックアップ、2人で比べる
- 未確認: 実機、日なた・手袋、iPhone で動画が押してすぐ音つきで始まるか

## 2026-12-24 グリーンの上で記録・振り返り・分析（ブランチ `feat/real-use`。プッシュ済み・2026-12-25 本番反映済み）

- 本人の希望: 「もっとリアルに作り込みたい」「ゴルフアプリとして洗練されたものに」「最新のデザインと操作性でわかりやすく」。深緑と細い数字（見本B）は変えない
- **真上から見たグリーン**（`components/green/putting-green.tsx`、絵は `scripts/hero/green-top.py` の Blender）を3画面で共用。座標と縮尺は `lib/green-geometry.ts` に集約（近い距離ほど広げて描く）
- **ホール入力**: ボールを置く・なぞる（`ball-pad.tsx`）と、距離・傾斜・曲がりが一度に入る。下のボタン1つで 1st → 2nd → 次のホール。保存の形は変えていない
- **ラウンド詳細**: `round-replay.tsx`。ホールを選ぶと球が転がる（reduced-motion では止まった絵）。`/round/<id>?hole=15` でそのホールから開く
- **分析**: 点のグリーンマップをやめ、8方向×3距離帯の「得意な場所、苦手な場所」（`green-zone-card.tsx`）に。外れた方向の図もグリーンの上に
- **ホーム**: 「ラウンドを始める」（`/new-round?mode=live`）、今日の途中のラウンドがあれば「続きを入力（n番から）」、前回の見どころ2ホール
- 9ホール未満のラウンドは18ホールに換算しない
- 未確認: スマホ実機での指の操作、ログインした状態での保存

## 2026-12-24 スマホ前提の作り直し（同じブランチ `feat/real-use`。プッシュ済み `0d96744`・2026-12-25 本番反映済み）

- 本人の希望: 「スマホで使うこと前提なので、そういう仕組みに」「コストやすく精度高く運用したい」。まず0円（Vercel・Supabase・Gemini とも無料枠）のまま運用する方針
- **記録は先に端末へ**: 書き込みは `lib/outbox.ts`（送信待ちの箱。人ごとに別・サーバーが受け取るまで消さない）→ `lib/sync.ts` が送る。圏外で作ったラウンドは仮の番号 `local-…`。返事を失ったときは一覧と照合して二重登録を防ぐ。旧 `offline-queue.ts` は廃止（ログイン切れやサーバー不調で消えることがあった）
- **控え**: ラウンド・パター・コース・プロフィールを IndexedDB（`lib/local-db.ts`）に持ち、2.5秒返事が無ければ控えを出す。遅れて届いた新しい記録は `refreshed` で画面に反映
- **圏外でも開く**: `scripts/pwa/build-sw.mjs` が書き出し後に `dist/sw.js` を作る（ビルドは `npm run build`。`expo export` だけだと圏外で開けない）。期限切れのログインでも、ログアウトしていなければ開く（`readStoredSession`）
- **カードの写真**: 圏外や混雑で読めなかった写真は `lib/photo-box.ts` に残り、撮影画面から読み直せる。保存すると消える
- **ホーム画面に追加**: 案内は `components/install-guide.tsx`（ホームと設定）。iPhone の時計が読めるよう、上の帯は default に変更
- 確認: `lib/__tests__/sync.test.ts`（圏外・返事の取りこぼし・送信中の書き直し・ログイン切れなど）。偽サーバーを止める通し確認も実施
- 未確認: iPhone / Android の実機、ホーム画面のアイコンから開いたときの Google ログイン
- 移転の検討（未決）: 会社や商売で使うなら Vercel 無料版は規約で使えない（個人・非商用だけ）。候補は Cloudflare（無料版は計算が1回10ミリ秒まで。カードの画像処理は手元で0.6〜1.5秒なので、スマホ側へ移すか月5ドルの有料版）。Supabase はそのまま
- 注意: `EXPO_PUBLIC_*` を変えて組み立てるときは `--clear` を付ける（前の接続先が残る）

## 2026-12-22 シワ・歩き書きのカードを読む（PR #10、同日 main へマージ・本番反映済み。ログイン後の読み取りは本番では未確認）

- 想定: 立って・歩きながら書いた乱れた字、折り目、ポケットのシワ、汗、自分の影、親指。写真は合成（`scripts/scorecard/gen-rough.py`。実物の写真ではない）
- 直したこと: ①印刷の枠線を手がかりに紙を平らに戻す（`lib/scorecard/flatten.ts`）②影と線を見分け、食い違ったら要確認（`combineChoice`）
  ③影の中の■を探す（`locateCard` の2回目）④面コードがずれていても読む（枠線が合っている写真だけ。緩めると角の切れた写真まで通る）
- 評価: シワ・歩き書き48枚すべて読めて 4317/4392（98.3%）、要確認に出ない誤読 27件（ほぼ数字。4→9・1→7 など字そのものが紛らわしいもの）。
  同じ12枚の前後: 読めた枚数 10→12、同じ10枚の正解 888→904/916、見逃し 13→3。従来の写真は 366/366・457/458・912/915 で悪化なし
- Gemini は無料枠（1モデル 1分15回）。両方のモデルが 503 で混むと読み取りが失敗する（評価中 68枚で9枚。時間を置けば読めた）
- シートの評価: 折って 102×170mm（上限 107.95×177.8mm）。枠は 5.4 / 6.8mm。弱点は印刷の文字（1.7〜2.3mm ≒ 5〜6.5pt）。
  枠の位置を変えずに文字だけ 2.3〜3mm にする案を見せて返事待ち

## 2026-12-22 写真に近いゴルフ場（PR #9、同日 main へマージ・本番反映済み）

- 「本気でリアルに」と言われ、その場で描く 3D をやめて Blender の動画にした。背景は本物のゴルフ場の360度写真（CC0）
- iPhone 実機での自動再生は未確認（低電力モードでは静止画になる作り）

## 2026-12-22 見せる相手（PR #9、同日 本番 DB に 0006 を適用・本番反映済み）

- 招待した相手だけが分析とラウンドを見られる（見るだけ）。設計と実装の場所は `docs/SHARING.md`。設定 → 見せる相手
- 本番で確認済み: デモの「見せる相手」と相手の画面、でたらめな招待リンクは開けない、未ログインの API は 401
- 開発用に `@electric-sql/pglite` を追加（テスト専用）。pnpm で入れるときは `--store-dir ~/Library/pnpm/store` を付ける（付けないと置き場が違うと言われて止まる）
- Google ログインを通した招待の受け取りは未確認（手元では仮のログインで確認）

## 2026-12-22 UI の作り直しと読み取り精度（PR #8、2026-12-22 に main へマージ・本番反映済み）

- **UI（見本B「深緑と細い数字」に決定）**: 白地（ダークは黒地）＋罫線＋細く大きな数字。色は深緑1色（`theme.config.js`）、損は墨・棒は灰。warning は「要確認」専用
  - 数字は `NUM_THIN`（40px以上）/ `NUM_LIGHT`（20〜39px）。Inter を数字だけに絞った書体（`assets/fonts/`）。太字は見出し・主要ボタン・リンクだけ
  - **ゴルフ場の場面**: Blender で描いた動画（`assets/video/golf-*.mp4`）と、1コマ目と同じ静止画（`assets/images/golf-*.webp`）。`components/green/golf-hero.web.tsx` が流す。起動・ログイン・招待・ホームで使う。構図は start / short（背の低い縦画面）/ home / wide（横長）の4つ。作り直し方は `scripts/hero/README.md`
    画面外と裏のタブで停止・ホームは1回転がして停止。reduced-motion・通信量の節約・自動再生できない端末・ネイティブは静止画。
    文字の下の影は `SKY_SHADE`・`SCENE_SHADE`（緑の影は作り物に見えるので使わない。白文字の明暗比5以上を確認済み）
  - 分析: 固定タブ（概要・距離・ライン・条件）。上部は「全期間・HC15比　変更」の1行。グリーンマップは真上から見た図
  - 下メニューは全幅の帯・文字だけ。中央の「撮影」は直接 `/scan-card`。手入力とカード印刷は撮影画面の下のリンク
  - 撮影: OUT/IN を横並び。**Web は端末の標準カメラを開く**（ページ内カメラは解像度を指定できない。実機では未確認）
  - 確認: ホールを開くと、その行の写真を切り抜いて表示（`components/scorecard/row-crop.tsx`）
- **OCR**: 傾いた写真で向きキーを四隅■と取り違え、IN を OUT として読む不具合を修正（`locateCard` が候補を総当たり。再発防止は `card-v4-in-tilt`）。
  ○囲み・影の境目・薄い印の判定、小数点抜けの補完、読んだ数字とインクのある枠の照合、傾斜／曲がりの片方だけ印がある行の警告を追加
- AI の片方が固まったら、もう片方の読了から 20 秒で打ち切る（`OCR_SECOND_PASS_GRACE_MS`）。確認画面で「数字をすべて見比べて」と案内
- 評価: 通常 366/366、悪条件 457/458（見逃し0）、手書き数字の合成写真 912/915（改修前 905/915、要確認 62→6件、見逃し 4→3件）。
  手書き数字は `scripts/scorecard/gen-handwriting.ts`（MNIST。画像はリポジトリに入れない）
- 画面確認の開発サーバーは `CI=1` を付けない（変更を監視せず、古い画面が出る）

## 2026-11-26 カード v4（ブランチ feature/card-v4）

- **プロ・シングル向けに全項目を残したまま枠を約1.4倍**（チェック欄 3.8→5.4mm、数字 5.2→6.8mm）。1ホール2段（上段: 何のパット・1st / 下段: 計・2nd・3rd）
- **OUT 用・IN 用の2枚**。1枚 = 開いて 170×204mm（上半分5ホール・下半分4ホール）、山折りで 170×102mm（4.25×7インチに約6mm の余裕）
- **撮影は開いて1枚**（1ラウンド2枚のまま）。OCR の構造（9行・OcrCard の型）は v3 と同じで、座標だけ layout.ts で変えた
- v3 カードは読めなくなった（座標が違う）。v3 の印刷ファイル・テスト写真は削除
- 縦長の写真で四隅■が見つからない不具合を修正（`findCornerMarkers` の縮小を長い辺基準に）
- 1回の読み（1モデル）に 60 秒の上限（`OCR_PASS_TIMEOUT_MS`）。片方が 503 で粘っても、もう片方の読みで続ける
- 評価: 通常 275/275、悪条件 456/458（誤読2件は要確認に表示）、1枚 7〜20 秒
- 表の右側に約12mm の空き（`RESERVED_X0`〜`TABLE_LIMIT_X1`）。項目を足すならここ
- 規則の書き方を修正: 自分で書いたメモは大きさの範囲内ならラウンド中に見てよい（R&A・USGA の FAQ 3・10・11）

## 2026-11-26 UI の改善（ブランチ feature/card-v4）

- 確認画面: カードと同じ2段表示・要確認の欄を黄色・画面下に「次の要確認へ」・各ホールに「このままでOK」
- デモモードの撮影画面に「サンプルのカードで試す」（`lib/demo-ocr.ts`。AI を呼ばずに 確認 → 保存 を試せる）
- 記録の流れ: 読み取りから作ったラウンドは続けて「ラウンドの情報」（`/new-round?edit=<id>&after=scan`、「あとで」で飛ばせる）。
  ラウンド詳細に「情報を編集」。新規作成と読み取りからの作成で、パター・芝・グリーンの速さ・種別を前回のラウンドから引き継ぐ
- 手入力に「詳しく（任意）」: 2段のライン・外れた方向（5方向）・タッチ1〜5・メンタル1〜5、ホールごとに乗せたショットの距離（yd → 1st の distPrev）。
  型・API・zod・CSV に missedDirection / touch / mental を戻した（DB の列は 0000 からある）。分析画面の「詳しい記録の傾向」で使う（`detailStats`）。デモは直近8ラウンドに詳しい記録あり（別の乱数で追加）
- 分析画面に目次と「目次へ」ボタン。ラウンド一覧のゴミ箱は外した（削除は詳細画面だけ）
- 小さな修正: 手入力のホール切り替えの「2打」が切れる（flexShrink）、新規ラウンドの入力漏れをそのステップで止める

## 2026-09-25 v3 改修（カード・OCR・分析・3D）

- **カード v3**: 1枚で18ホール（A4 に表 OUT・裏 IN を印刷して二つ折り、175×105mm = 規則のポケットサイズ以内）。
  座標の正は `lib/scorecard/layout.ts`（mm）。SVG は `lib/scorecard/card-svg.ts`、印刷ページは
  `npx tsx scripts/scorecard/build-card.ts` → `public/scorecard/putting-card-v3.html`、PDF は `scripts/scorecard/render-pdf.js`。
  **レイアウトを変えたら** build-card → render-pdf → gen-fixtures → build-fewshot を再実行し `npx vitest run` と eval-ocr で確認
- **OCR v3**: サーバー（`server/card-ocr.ts` / `server/_core/card-image.ts`）で JPEG デコード → 四隅■＋向きキーで 0/90/180/270° 補正
  → 面コードで OUT/IN 判定 → 全チェック枠を画素判定・数字枠のインク有無 → Gemini（全体＋行ごとの切り抜き＋記入済みお手本）→ 統合・検証。
  精度評価は `npx tsx scripts/scorecard/eval-ocr.ts`（合成写真3枚で 275/275、要確認に出ない誤読 0）。v2 カードの読み取りは廃止
- **データ**: putts に `missLength`（short/long）を追加 → `drizzle/0005_putts_miss_length.sql`（未適用）。
  `putts.result` は「このパットが入れば何のスコアか」（1ホール1回の「何のパット？」から自動で埋める。`lib/putting.ts`）
- **分析**: ストロークス・ゲインド中心に作り直し（`lib/putting-stats.ts`、設計は `docs/ANALYTICS.md`）
- **3D**: その場で描く three.js 版（`green-scene`・`golf-scene-core.ts`）は 2026-12-22 に廃止し、Blender の動画に置き換えた。`three` も外した
- **デモモード**: ログイン画面「ログインせずにデモを見る」。`lib/demo-mode.ts`（メモリ上のストア）＋ `lib/demo-data.ts`。
  Supabase 停止中の画面確認にも使える（localStorage `putting_analyzer_demo_mode=1`）

## 2026-11-26 の状態（最優先）

- Supabase は停止していた（停止防止が main に無いため）→ 2026-11-26 に Resume 済み。/api/health は connected
- Vercel の Git 連携はリポジトリ移動で切れていた → 2026-11-26 に `aboshi-work/golf-putting-analyzer` へつなぎ直し済み
  （GitHub の Vercel アプリは aboshi-work にこのリポジトリだけ許可）。Vercel のプロジェクト名と本番 URL は putting-analyzer-v2 のまま
- **読み取りモデルを変更（61b3007）**: 既定を `gemini-3.1-flash-lite`＋確認用 `gemini-3.5-flash-lite` に。`gemini-3.5-flash` は廃止で 503 が続き、
  1枚 90〜220 秒かかっていた。評価 275/275・悪条件 456/458（誤読は全て要確認に表示）、1枚 7〜9 秒、1回 入力約1.3万/出力約1,100 トークン。
  Vercel の環境変数に GEMINI_MODEL / OCR_VERIFY_MODEL は無い（2026-11-26 確認）＝コードの既定が使われる
- 次: ①② 済み → プレビュー確認 → ③ main に再マージ（revert の revert）→ ④ 本番で通し確認・cron と keep-alive の動作確認

## 2026-09-25 夕方の中断時点

- **本番は旧版に戻してある**: PR #1 は一度マージ（`e67f518`）したが本番の API が全滅したため revert（GitHub の main = `3c8f4cc`）。
  旧版でデータ API 200 を確認済み。DB（0003〜0005・RLS）は旧版とも互換。**停止防止 cron は本番で未有効のまま**。
  GitHub のリモート名は `github`（`origin` は別物）
- 落ちた原因: `server/_core/context.ts` の `import { decodeJwt } from "jose"`（ESM 専用）→ Vercel で ERR_REQUIRE_ESM。
  修正 `1496860`（JWT の exp を自前で読む）を作業ブランチにプッシュ済み。プレビューの health / golf.rounds.list は 200
- **OCR の 504 対策をプッシュ済み（`6b6081c`）**: 思考量を minimal（`OCR_THINKING`、評価 275/275・1枚 30〜43 秒。low でも 89 秒だった）、
  `vercel.json` の api の `maxDuration` を 300（プロジェクトは Fluid compute で上限 300 秒）。flash-lite 単独は 10〜17 秒だが 271/275
- **次回やること**: ① プレビューで `ocr.analyzeCard` が 200 になるか確認（未確認。`scripts/check/smoke-ocr.ts` は環境変数 E2E_EMAIL / E2E_PASSWORD が必要＝.env には無い）
  ② 問題なければ main に再マージ（revert の revert が必要）→ 本番で通し確認・停止防止 cron の有効化を確認
- プレビューは保護付きなので `vercel curl` で叩く。その際 Vercel に「Protection Bypass for Automation」トークンが自動作成された（不要なら Settings → Deployment Protection で削除）
- 本番/プレビューの確認スクリプトは `scripts/check/`（smoke-ocr.ts = 読み取り API の所要時間、smoke-api.ts = データ API、vercel-local.ts = 関数の単体起動）

## 次にやること

1. ~~Supabase を Restore / 0003〜0005 を適用 / anon の REST が 401 / ローカルで ログイン→撮影→読み取り→保存→分析 の通し確認~~（2026-09-25 済み）
2. PR #1 をマージして本番にデプロイ（停止防止の cron が有効になる）。デプロイ後に本番でも通しで確認
3. 本番の `/api/health` が `{"ok":true,...}`（古い `dbUrlPreview` 付きではない）になっていることを確認
4. GitHub Actions の keep-alive が成功していることを確認（公開リポジトリは60日コミットが無いと自動停止）
5. カード v3 を印刷（実寸 175×105mm になっているか定規で確認）し、実際に記入・撮影して OCR を試す
   （■未検出が続く場合は `lib/ocr-image-core.ts` の `findCornerMarkers`、印の判定は `lib/scorecard/process.ts` の MARK_*/INK_* を調整）
6. 問題がなければプッシュし、ドラフトPRを Ready にする

## 重要な注意

- ローカルでは別アプリが `[::1]:3000` を使っていることがある。その場合ブラウザの `localhost:3000` は別アプリに届く
  （CORS エラーになる）。API を `PORT=3001` で起動し、`.env` の `EXPO_PUBLIC_API_BASE_URL` を一時的に `http://127.0.0.1:3001` にして Metro を `--clear` で再起動する

- `.env` やアクセストークン、DBパスワードなどの秘密情報をログやコミットに出さないこと。
- 本番DBを変更する前に現行スキーマを読み取り確認し、適用後も検証すること。
- リポジトリにはDrizzle migrationを使用する。Supabase CLIのmigration形式へ勝手に移行しないこと。
- 外付けボリュームでは `drizzle/meta/._*`（AppleDouble）があると `drizzle-kit generate` が壊れる。
  `find drizzle -name "._*" -delete` してから実行する。
- `drizzle-kit generate` は `DATABASE_URL` が環境変数に無いと config で落ちる（接続はしない）。
