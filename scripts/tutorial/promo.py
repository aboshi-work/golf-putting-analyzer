"""紹介動画（ログイン画面から見る1本）。使い方の動画4本と同じ場面・録画から、見どころだけをつなぐ。
使い方: python3 scripts/tutorial/promo.py 場面フォルダ 録画フォルダ 出力フォルダ [見る時刻（秒）…]"""
import importlib.util, os, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); DIRS, LOOK = sys.argv[1:4], [float(x) for x in sys.argv[4:]]
def load(name):
    sys.argv = ['compose.py', *DIRS, name]; spec = importlib.util.spec_from_file_location(f'compose_{name}', f'{HERE}/compose.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
C = {n: load(n) for n in ('live', 'scan', 'replay', 'analysis')}; c = C['live']; ease = c.ease; FADE = .35

# (録画, 絵の種類, その中の始まり, 長さ, 速さ)。intro = 実写風の場面、phone = アプリの操作
SHOTS = [('live', 'intro', 0, 3.1, 1), ('live', 'phone', 11.9, 4.5, 1), ('scan', 'intro', .9, 1.8, 1), ('scan', 'phone', 8.8, 2.8, 1),
         ('replay', 'phone', 6.4, 4.1, 1.25), ('analysis', 'phone', 13.1, 3.4, 1), ('replay', 'intro', .9, 3.6, 1)]
# (何番目の絵から, 何番目の絵まで, 題, 下の行, 大きい字)
SAYS = [(0, 0, 'パットの弱点が、見えてくる', None, True), (1, 1, 'グリーンに、ボールを置くだけ', '距離とラインが一度に入る', False), (2, 3, 'カードに書いて、撮ってもいい', '18ホール分を自動で読み取る', False),
        (4, 4, '1打ずつ、転がして振り返る', 'どこから打って、どう外したか', False), (5, 5, '次に練習することが分かる', '効果の大きい順に出る', False), (6, 6, 'パッティング分析', 'カードに書いて、撮るだけ。', True)]
AT = [0.]
for s in SHOTS: AT.append(AT[-1] + s[3] - FADE)
END = AT[-1] + FADE; LABELS = [c.text(*s[2:]) for s in SAYS]
BAND = [0, 1, 1, 1, 1, 1, 0]  # 字幕の下の暗い帯。最初と最後は、空や芝の上に薄く

def shot(i, t):
    n, kind, start, _, speed = SHOTS[i]; img = getattr(C[n], kind)(start + t * speed).copy(); img.paste((9, 20, 14), (0, 0), c.SHADE if BAND[i] else c.SKY); return img
def draw(t):
    i = max(k for k in range(len(SHOTS)) if t >= AT[k]); img = shot(i, t - AT[i])
    if i and t - AT[i] < FADE: img = Image.blend(shot(i - 1, t - AT[i - 1]), img, ease((t - AT[i]) / FADE))
    for (a, b, *_), lab in zip(SAYS, LABELS):
        k = t - AT[a] - (.1 if a else 0); out = 0 if b == len(SHOTS) - 1 else ease((t - AT[b + 1] + .1) / .15); c.put(img, lab, ease(k / .3) * (1 - out), 14 * (1 - ease(k / .35)))
    return img

sounds = []
for i, (n, kind, start, dur, speed) in enumerate(SHOTS):
    src = C[n].INTRO_SOUNDS if kind == 'intro' else [(e['t'], e['name']) for e in C[n].events if e['type'] == 'sound']
    sounds += [(AT[i] + (t - start) / speed, name) for t, name in src if start <= t < start + (dur - FADE) * speed]
if LOOK:
    for t in LOOK: draw(t).save(f'{DIRS[2]}/intro-{t:g}.png')
else: c.export('intro', END, draw, sounds)
print([(round(t, 1), n) for t, n in sounds], f'{END:.1f}秒')
