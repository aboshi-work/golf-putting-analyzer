"""歩きながら書いて、ポケットに入れてシワになったカードの「合成写真」を作る。

  FLAT=1 npx tsx scripts/scorecard/gen-handwriting.ts <MNISTの場所> <材料フォルダ>
  python3 scripts/scorecard/gen-rough.py <材料フォルダ> <出力先> [背景写真]
  FIXTURE_DIR=<出力先> npx tsx scripts/scorecard/eval-ocr.ts

筆跡は、紙の上で手が揺れる分（ゆっくりした流れ＋細かい震え）だけ線をゆがめ、筆圧のムラを付ける。
紙は、折り目とシワの高さを mm で計算し、光の当たり方と遠近のゆがみに反映する。Pillow・numpy・scipy・opencv が要る。
"""
import json
import os
import sys

import cv2
import numpy as np
from scipy.interpolate import LinearNDInterpolator

SRC, OUT = sys.argv[1:3]
BG = sys.argv[3] if len(sys.argv) > 3 else None
W, H = 170.0, 204.0  # カードの大きさ mm
OW, OH = 1800, 2400  # 写真の画素
# walk=手の揺れ crumple=くしゃくしゃの高さmm folds=折りジワの本数 tent=真ん中の折り目の浮きmm rx,ry,rz=写す角度
D = dict(walk=1.0, crumple=0.3, folds=5, tent=2.0, rx=6, ry=-4, rz=2, scale=0.86)
CASES = {
    "walk-pen": dict(crumple=0.1, folds=0, tent=1),
    "walk-pencil": dict(crumple=0.1, folds=0, tent=1, rx=-6, ry=6, rz=-3),
    "pocket-pen": dict(crumple=0.7, folds=9, tent=3),
    "pocket-pencil": dict(crumple=0.7, folds=9, tent=3, rx=-7, ry=5, rz=-4),
    "crumple-pen": dict(crumple=1.9, folds=8, tent=3, rx=8),
    "crumple-pencil": dict(crumple=1.9, folds=8, tent=3, rx=5, ry=6, rz=3),
    "sweat-pen": dict(crumple=0.8, folds=6, sweat=1),
    "sweat-pencil": dict(crumple=0.8, folds=6, sweat=1, rx=-5, ry=6),
    "tent-pen": dict(crumple=0.6, folds=5, tent=11),
    "shadow-pencil": dict(crumple=0.7, folds=7, shadow=1),
    "thumb-pen": dict(crumple=0.7, folds=7, thumb=1, tent=4),
    "worst-pen": dict(walk=1.5, crumple=1.9, folds=10, tent=5, sweat=1, shadow=1, rx=10, ry=-7, rz=5),
}


def noise(rng, shape, cell, seed_scale=1.0):
    """なめらかな乱れ（おおよそ -1〜1）。cell は1つの山の大きさ（画素）"""
    h, w = shape
    g = rng.normal(0, 1, (int(h / cell) + 4, int(w / cell) + 4)).astype(np.float32)
    big = cv2.resize(g, None, fx=cell, fy=cell, interpolation=cv2.INTER_CUBIC)
    oy, ox = int(cell), int(cell)
    return big[oy : oy + h, ox : ox + w] * 0.6 * seed_scale


def make(name, c, seed):
    rng = np.random.default_rng(seed)
    truth = json.load(open(f"{SRC}/hw-{name}.json"))
    blank = cv2.imread(f"{SRC}/blank-{truth['side']}.png").astype(np.float32)
    full = cv2.imread(f"{SRC}/hw-{name}.png").astype(np.float32)
    h, w = blank.shape[:2]
    mm = w / W
    ink = np.clip(blank - full, 0, 255)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # 1. 歩き書き: 線のゆがみと筆圧
    k = c["walk"] * mm
    dx = noise(rng, (h, w), 13 * mm) * 0.75 * k + noise(rng, (h, w), 3.2 * mm) * 0.38 * k + noise(rng, (h, w), 1.3 * mm) * 0.13 * k
    dy = noise(rng, (h, w), 13 * mm) * 0.75 * k + noise(rng, (h, w), 3.2 * mm) * 0.38 * k + noise(rng, (h, w), 1.3 * mm) * 0.13 * k
    ink = cv2.remap(ink, xx + dx, yy + dy, cv2.INTER_LINEAR, borderValue=0)
    press = np.clip(0.88 + 0.3 * noise(rng, (h, w), 5 * mm) + 0.18 * noise(rng, (h, w), 0.8 * mm), 0.35, 1.1)
    ink *= press[..., None]

    # 2. 汗のしみ: にじんで薄くなり、ふちが茶色い
    paper = np.full((h, w, 3), (246, 249, 250), np.float32) * (1 + 0.012 * noise(rng, (h, w), 0.6 * mm))[..., None]
    if c.get("sweat"):
        wet = np.zeros((h, w), np.float32)
        for _ in range(4):
            cx, cy, r = rng.uniform(20, 150) * mm, rng.uniform(20, 185) * mm, rng.uniform(9, 22) * mm
            wet = np.maximum(wet, np.clip((r + noise(rng, (h, w), 7 * mm) * 5 * mm - np.hypot(xx - cx, yy - cy)) / (1.5 * mm), 0, 1))
        blur = cv2.GaussianBlur(ink, (0, 0), 0.32 * mm) * 1.05
        ink = ink * (1 - wet[..., None]) + blur * wet[..., None]
        edge = np.clip(cv2.GaussianBlur(wet, (0, 0), 0.8 * mm) * (1 - wet) * 4, 0, 1)
        paper -= (wet * 9 + edge * 26)[..., None] * np.array([1.5, 1.0, 0.8], np.float32)
    printed = (255 - blank) / 255

    # 3. 紙の高さ（mm）: くしゃくしゃの面・折りジワ・真ん中の折り目
    gh, gw = int(H * 4), int(W * 4)
    gy, gx = np.mgrid[0:gh, 0:gw] / 4.0
    n = 190
    pts = np.r_[np.c_[rng.uniform(-10, W + 10, n), rng.uniform(-10, H + 10, n)], [[-40, -40], [W + 40, -40], [-40, H + 40], [W + 40, H + 40]]]
    z = LinearNDInterpolator(pts, rng.normal(0, c["crumple"], len(pts)))(gx, gy).astype(np.float32)
    crease = np.zeros_like(z)
    for _ in range(c["folds"]):
        a, px, py = rng.uniform(0, np.pi), rng.uniform(15, W - 15), rng.uniform(15, H - 15)
        d = (gx - px) * np.sin(a) - (gy - py) * np.cos(a)
        t = (gx - px) * np.cos(a) + (gy - py) * np.sin(a)
        win = np.exp(-((t / rng.uniform(25, 70)) ** 2))
        amp = rng.uniform(0.5, 1.3) * rng.choice([-1, 1])
        z += (amp * np.exp(-np.abs(d) / rng.uniform(3, 8)) * win).astype(np.float32)
        crease = np.maximum(crease, (np.exp(-((d / 0.28) ** 2)) * win).astype(np.float32))
    crease = np.maximum(crease, np.exp(-(((gy - H / 2) / 0.35) ** 2)).astype(np.float32))
    z = cv2.GaussianBlur(z, (0, 0), 1.4)
    z += (c["tent"] * (1 - np.abs(gy - H / 2) / (H / 2))).astype(np.float32)
    zy, zx = np.gradient(z, 0.25)
    light = np.array([-0.55, -0.5, 0.67])
    if c["rx"] < 0:
        light[0] *= -1
    shade = (-zx * light[0] - zy * light[1] + light[2]) / np.sqrt(zx**2 + zy**2 + 1) / light[2]
    shade = 0.42 + 0.58 * np.clip(shade, 0.1, 1.5)
    up = lambda a: cv2.resize(a.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
    # 折り目では印刷とインクが少しはげる
    wear = 1 - 0.55 * up(crease) * np.clip(0.6 + noise(rng, (h, w), 1.2 * mm), 0, 1)
    card = paper * (1 - printed * 0.93 * wear[..., None]) - ink * wear[..., None]
    for _ in range(40):  # 砂や土の粒
        cv2.circle(card, (int(rng.uniform(0, w)), int(rng.uniform(0, h))), int(rng.uniform(0.08, 0.28) * mm), tuple(rng.uniform(90, 170, 3)), -1, cv2.LINE_AA)
    card = np.clip(card, 0, 255) * up(shade)[..., None]

    # 4. 写真に写す（シワの高さで像がずれる）
    rx, ry, rz = np.radians([c["rx"], c["ry"], c["rz"]])
    Rx = np.array([[1, 0, 0], [0, np.cos(rx), -np.sin(rx)], [0, np.sin(rx), np.cos(rx)]])
    Ry = np.array([[np.cos(ry), 0, np.sin(ry)], [0, 1, 0], [-np.sin(ry), 0, np.cos(ry)]])
    Rz = np.array([[np.cos(rz), -np.sin(rz), 0], [np.sin(rz), np.cos(rz), 0], [0, 0, 1]])
    sy, sx = np.mgrid[0 : H + 0.1 : 2.0, 0 : W + 0.1 : 2.0]
    zz = cv2.remap(z, (np.clip(sx * 4, 0, gw - 1)).astype(np.float32), (np.clip(sy * 4, 0, gh - 1)).astype(np.float32), cv2.INTER_LINEAR)
    P = np.stack([sx - W / 2, sy - H / 2, -zz], -1).reshape(-1, 3) @ (Rz @ Ry @ Rx).T
    dist = 330.0
    f = c["scale"] * OW / W * dist
    q = np.c_[OW / 2 + f * P[:, 0] / (dist + P[:, 2]), OH / 2 + f * P[:, 1] / (dist + P[:, 2])]
    oy, ox = np.mgrid[0:OH:6, 0:OW:6]
    inv = LinearNDInterpolator(q, np.c_[sx.ravel(), sy.ravel()], fill_value=-999)(ox, oy)
    m = np.where(inv < -500, np.nan, inv)
    valid = cv2.resize((~np.isnan(m[..., 0])).astype(np.float32), (OW, OH), interpolation=cv2.INTER_LINEAR)
    # ふちが欠けないよう、外側は平面の式で補う
    Hm, _ = cv2.findHomography(q.astype(np.float32), np.c_[sx.ravel(), sy.ravel()].astype(np.float32))
    flat = cv2.perspectiveTransform(np.stack([ox, oy], -1).reshape(-1, 1, 2).astype(np.float32), Hm).reshape(ox.shape + (2,))
    m = np.where(np.isnan(m), flat, m).astype(np.float32)
    mp = cv2.resize(m, (OW, OH), interpolation=cv2.INTER_LINEAR)
    photo = cv2.remap(card.astype(np.float32), mp[..., 0] * mm, mp[..., 1] * mm, cv2.INTER_AREA, borderValue=(0, 0, 0))
    inside = ((mp[..., 0] > 0) & (mp[..., 0] < W) & (mp[..., 1] > 0) & (mp[..., 1] < H)).astype(np.float32)
    inside = cv2.GaussianBlur(inside, (0, 0), 0.9)[..., None]
    if BG:
        b = cv2.imread(BG)
        b = b[b.shape[0] // 2 :]
        bg = cv2.GaussianBlur(cv2.resize(b, (OW, OH)), (0, 0), 2).astype(np.float32)
    else:
        bg = np.full((OH, OW, 3), (80, 97, 111), np.float32)
    sh = cv2.GaussianBlur(inside[..., 0], (0, 0), 22)
    bg *= (1 - 0.55 * np.roll(sh, (16, 14), (0, 1)))[..., None]
    img = bg * (1 - inside) + photo * inside
    Y, X = np.mgrid[0:OH, 0:OW].astype(np.float32)
    if c.get("thumb"):  # 右の余白を親指で押さえる
        tx, ty = OW * 0.99, OH * 0.55
        ca, sa = np.cos(0.25), np.sin(0.25)
        u, v = (X - tx) * ca + (Y - ty) * sa, -(X - tx) * sa + (Y - ty) * ca
        t = np.clip((1 - ((u / 190) ** 2 + (v / 95) ** 2)) * 14, 0, 1)
        t = cv2.GaussianBlur(np.maximum(t, ((u > 0) & (np.abs(v) < 95)).astype(np.float32)), (0, 0), 3)
        skin = np.array([128, 160, 205], np.float32) * (1 - 0.35 * np.clip(np.abs(v) / 95, 0, 1) ** 2)[..., None]
        img *= (1 - 0.35 * cv2.GaussianBlur(t, (0, 0), 14))[..., None]
        img = img * (1 - t[..., None]) + skin * t[..., None]
    lit = 1.0 + 0.10 * (X / OW - 0.5) - 0.12 * (Y / OH - 0.5)
    if c.get("shadow"):  # 日なたで、自分の影が斜めにかかる
        s = 1 / (1 + np.exp((0.82 * X + 0.55 * Y - 1450 + 60 * np.sin(Y / 190)) / 16))
        lit *= 1.12 - 0.60 * s
        img *= (1 + (np.array([0.10, 0.02, -0.05]) * s[..., None])).astype(np.float32)
    img = img * lit[..., None] * 0.93
    img = cv2.GaussianBlur(img, (0, 0), 0.9) + rng.normal(0, 3.2, img.shape)
    os.makedirs(OUT, exist_ok=True)
    cv2.imwrite(f"{OUT}/hw-{name}.png", np.clip(img, 0, 255).astype(np.uint8))
    json.dump(truth, open(f"{OUT}/hw-{name}.json", "w"), ensure_ascii=False)
    print(name, flush=True)


only = os.environ.get("ONLY")
for i, (name, c) in enumerate(CASES.items()):
    if not only or name in only.split(","):
        make(name, {**D, **c}, int(os.environ.get("SEED", "100")) + i)
