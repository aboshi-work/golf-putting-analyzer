/** 使い方の動画（作り方は scripts/tutorial/README.md）。steps は動画の字幕と同じ流れで、音や動画を使えないときに読む */
export type TutorialId = "live" | "scan" | "replay" | "analysis";

export const TUTORIALS: { id: TutorialId; title: string; seconds: number; steps: string[]; tryLabel: string; to: string }[] = [
  {
    id: "live",
    title: "グリーンの上で記録する",
    seconds: 25,
    steps: ["ホームで「ラウンドを始める」を押し、コースを選ぶ", "1打目が入れば何のスコアかと、パット数を選ぶ", "グリーンの絵で、打った場所にボールを置く。距離とラインが一度に入る", "「2番へ」で次のホールへ。電波がなくてもスマホに残る"],
    tryLabel: "ラウンドを始める",
    to: "/new-round?mode=live",
  },
  {
    id: "scan",
    title: "カードを撮って記録する",
    seconds: 24,
    steps: ["OUT と IN のカードを1枚ずつ撮る", "18ホール分の距離・傾斜・曲がり・パット数を自動で読み取る", "「次の要確認へ」で、迷った所だけカードの写真と見比べる", "「18ホールを保存」で完成"],
    tryLabel: "カードを撮影する",
    to: "/scan-card",
  },
  {
    id: "replay",
    title: "1ホールずつ振り返る",
    seconds: 17,
    steps: ["履歴から、見たい日のラウンドを開く", "18ホールの1打目の場所が、1枚のグリーンに並ぶ。白は1パット、黒は3パット以上", "番号を押すと、そのホールのパットが転がる"],
    tryLabel: "履歴を開く",
    to: "/rounds",
  },
  {
    id: "analysis",
    title: "次の練習を決める",
    seconds: 19,
    steps: ["分析を開くと、同じ腕前の平均より何打損しているかが出る", "得意な場所と苦手な場所を、グリーンの明るさで見る", "距離ごとの損得を見る", "「練習の優先順位」に、効果の大きい順で練習が出る"],
    tryLabel: "分析を開く",
    to: "/analytics",
  },
];
