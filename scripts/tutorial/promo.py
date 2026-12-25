"""紹介動画（ログイン画面から見る1本・ゴルフ中継風）。film.py の4場面に、芝の上の線・数字・効果音を重ねてつなぐ。
使い方: python3 scripts/tutorial/promo.py 場面フォルダ 効果音用の場面と録画（compose.py と同じ2つ） 出力フォルダ [見る時刻（秒）…]"""
import functools, importlib.util, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__)); SRC, SCENES, REC, OUT = sys.argv[1:5]; LOOK = [float(x) for x in sys.argv[5:]]
sys.argv = ['compose.py', SCENES, REC, OUT, 'live']; spec = importlib.util.spec_from_file_location('compose', f'{HERE}/compose.py'); C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)
W, H, FPS = 1080, 1920, 24; WHITE, AMBER = (255, 255, 255), (255, 176, 92)
NAMES = ['line', 'sky', 'phone', 'cup']; INFO = {n: json.load(open(f'{SRC}/{n}/info.json')) for n in NAMES}
AT = [0]
for n in NAMES: AT.append(AT[-1] + INFO[n]['frames'])
END = AT[-1] / FPS
ease = lambda k: (lambda q: 1 - (1 - q) ** 3)(min(1., max(0., k)))
num = functools.lru_cache(None)(lambda s, t='Thin': ImageFont.truetype(f'{HERE}/../../assets/fonts/Num{t}.ttf', s))
jp = functools.lru_cache(None)(lambda s: ImageFont.truetype('/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc', s))

Y_, X_ = np.mgrid[0:H, 0:W]; VIG = (1 - .5 * np.clip(np.hypot((X_ - W / 2) / W, (Y_ - H / 2) / H * .9) - .28, 0, 1) ** 1.2)[..., None].astype(np.float32)
def grade(im, gain=1.):
    """影を少し青緑に、明るい所を暖かく。周りをゆるく落とす"""
    a = np.asarray(im.convert('RGB').resize((W, H), Image.LANCZOS), np.float32) / 255; l = a.mean(2, keepdims=True)
    a = np.clip(a * (1 + np.array([.05, .015, -.05], np.float32) * l + np.array([-.05, 0, .03], np.float32) * (1 - l)), 0, 1); a = a * .84 + a * a * (3 - 2 * a) * .16; return a * VIG * gain

def project(P, cam):
    """場面の中の位置 → 絵の中の位置（px）と、カメラからの距離"""
    q = (np.asarray(P, np.float32) - np.array(cam['C'], np.float32)) @ np.array(cam['R'], np.float32).T; z = -q[..., 2]; k = cam['k'] * H / 2 / np.maximum(z, 1e-3); return np.stack([W / 2 + q[..., 0] * k, H / 2 - q[..., 1] * k], -1), z
SOFT = (0, 1.5, 3, 6, 12, 24)  # ぼけの段（px）
def strip(ds, b, cam, k0, k1, S, v=255):
    """帯を k0〜k1（0〜1）の間だけ塗る。端は点の途中で切る。ds は、ぼけの段ごとの下絵（カメラのピントに合わせて選ぶ）"""
    L, zl = project(b['l'], cam); R, zr = project(b['r'], cam); n = len(L) - 1; ks = [k0 * n] + [i for i in range(int(k0 * n) + 1, int(np.ceil(k1 * n)))] + [k1 * n]
    if k1 <= k0: return
    pick = lambda A, q: A[int(min(q, n - 1e-6))] + (A[int(min(q, n - 1e-6)) + 1] - A[int(min(q, n - 1e-6))]) * (min(q, n - 1e-6) % 1)
    ks = [q for q in ks if pick(zl, q) > .12]
    f_ = 12 * cam['k']; coc = lambda z: f_ * f_ / cam['fstop'] / (cam['focus'] * 1e3) * abs(z - cam['focus']) / z * H / 24 / 4  # 焦点距離 mm → にじみ px
    for a, c in zip(ks, ks[1:]):  # 隣り合う2つの段に分けて塗り、継ぎ目を出さない
        j = float(np.interp(coc(pick(zl, (a + c) / 2)), SOFT, range(len(SOFT)))); lo = min(int(j), len(SOFT) - 2); w = round(v * (j - lo)); poly = [tuple(pick(A, q) * S) for A, q in ((L, a), (L, c), (R, c), (R, a))]
        for d, u in ((ds[lo], v - w), (ds[lo + 1], w)): d.polygon(poly, fill=u) if u else None
def mask(draw, S=2):
    ms = [Image.new('L', (W * S, H * S)) for _ in SOFT]; draw([ImageDraw.Draw(m) for m in ms], S)
    return np.clip(sum(np.asarray(m.resize((W, H), Image.BOX).filter(ImageFilter.GaussianBlur(q)), np.float32) for m, q in zip(ms, SOFT) if m.getbbox()) + np.zeros((H, W), np.float32), 0, 255) / 255
blur = lambda a, r: np.asarray(Image.fromarray((a * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def lay(a, m, col, strength, glow, front):
    """芝の葉の明暗と、落ちている影を残したまま塗る。front は線より手前の物を除いた所"""
    l = a.mean(2); near = blur(l, 7); tex = np.clip(l / np.maximum(near, .04), .5, 1.7)[..., None] ** .45 * np.clip(near / np.maximum(blur(l, 80), .04), .35, 1.)[..., None]; c = np.array(col, np.float32) / 255
    if glow: a = a + (blur(m, 16) * front)[..., None] * c * glow * tex
    k = (m * strength * front)[..., None]; return a * (1 - k) + np.clip(c * (.42 + .52 * tex), 0, 1) * k

def write(im, items, a=1.):
    """items: (x, y, 文字, 書体, 色, 字間)。文字の下に、ごく薄い影だけを敷く"""
    if a <= 0: return im
    o = Image.new('RGBA', im.size); d = ImageDraw.Draw(o)
    for x, y, t, f, c, sp in items:
        for ch in (t if sp else [t]): d.text((x, y), ch, font=f, fill=c, anchor='ls'); x += d.textlength(ch, font=f) + sp
    sh = Image.new('RGBA', im.size, (4, 14, 8, 255)); sh.putalpha(o.getchannel('A').filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * .6 * a))); o.putalpha(o.getchannel('A').point(lambda v: int(v * a))); return Image.alpha_composite(Image.alpha_composite(im, sh), o)
def figure(x, y, t, unit, size, c=WHITE, u=.28): f = num(size); return [(x - size * .045, y, t, f, c, 0), (x + f.getlength(t) + size * .02, y, unit, num(round(size * u), 'Light'), c, 0)]
def rule(im, pts, a):
    if a <= 0: return im
    o = Image.new('RGBA', (W * 2, H * 2)); ImageDraw.Draw(o).line([(x * 2, y * 2) for x, y in pts], fill=(255, 255, 255, int(200 * a)), width=4); return Image.alpha_composite(im, o.resize((W, H), Image.LANCZOS))
GRAIN = np.random.default_rng(5).normal(0, 1, (H + 256, W + 256)).astype(np.float32); GRAIN = (GRAIN + np.roll(GRAIN, 1, 0) + np.roll(GRAIN, 1, 1)) / 1.73
def done(a, f):
    """撮った映像の粒子を、中間の明るさにだけ薄く乗せる"""
    y, x = np.random.default_rng(f).integers(0, 256, 2); l = a.mean(2, keepdims=True).clip(0, 1); a = a + GRAIN[y:y + H, x:x + W, None] * (.004 + .028 * l * (1 - l)); return Image.fromarray((a.clip(0, 1) * 255).astype(np.uint8)).convert('RGBA')
def frame(n, f):
    if LOOK:  # 描いている途中でも見られるように、近いコマで代える
        f = min((int(x[:-4]) for x in os.listdir(f'{SRC}/{n}') if x.endswith('.png') and (n in ('phone', 'cup') or os.path.exists(f'{SRC}/{n}/front/{x}'))), key=lambda g: abs(g - f))
    fr = 1 - np.asarray(Image.open(f'{SRC}/{n}/front/{f:04d}.png').getchannel('A').resize((W, H), Image.LANCZOS), np.float32) / 255 if n in ('line', 'sky') else None
    return f, grade(Image.open(f'{SRC}/{n}/{f:04d}.png'), 1.), fr

LX = 146  # 打ったあとのシャフトが左端を通るので、文字をその右に置く
def line(f):
    f, a, fr = frame('line', f); i = INFO['line']; t = (f - 1) / FPS; cam = i['camera'][str(f)]; go = i['ball'][str(f)][1]; hit = i['hit']
    k = ease((t - .9) / 1.3); plan = 1 - .62 * ease((t - hit) / .5)  # 狙いのライン。打ったら薄くして、通った跡を濃く出す
    a = lay(a, mask(lambda d, S: strip(d, i['line'], cam, .012, .012 + .975 * k, S)), WHITE, .88 * plan, .10 * plan, fr)
    past = .915  # カップの横
    if go > .012: a = lay(a, mask(lambda d, S: strip(d, i['trail'], cam, .012, min(go, past), S)), WHITE, .92, .12, fr)
    if go > past: a = lay(a, mask(lambda d, S: strip(d, i['trail'], cam, past, go, S)), AMBER, .95, .18, fr)
    im = done(a, f); (hx, hy), _ = project(i['hole'], cam); hx, hy = float(hx), float(hy)
    out = ease((t - hit - 2.25) / .3); s = ease((t - 1.1) / .35) * (1 - out)
    im = rule(im, [(hx - 32, hy + 3), (hx - 32 - 118 * k, hy - 45 * k), (LX + (hx - 150 - LX) * (1 - k), hy - 45 * k)], s)
    im = write(im, [*figure(LX, 820, f"{i['dist'] * k:.1f}", 'm', 210), (LX, 888, '上り・左に曲がる', jp(38), WHITE, 3)], s)
    b = ease((t - hit - 2.55) / .35); return write(im, [*figure(LX, 1560, f"{i['over'] * min(1, max(0, (t - hit - 2.55) / .5)):.1f}", 'm', 260, AMBER), (LX, 1632, 'オーバー', jp(44), WHITE, 5)], b)

ORDER = np.random.default_rng(6).permutation(len(INFO['sky']['lines']))
def sky(f):
    f, a, fr = frame('sky', f); i = INFO['sky']; t = (f - 1) / FPS; cam = i['camera'][str(f)]; rest = [q for q in ORDER if i['lines'][q]['hi'] != 1][::2]; bad = [q for q in ORDER if i['lines'][q]['hi'] == 1]
    def some(ids, t0, dur, each): return lambda d, S: [strip(d, i['lines'][q], cam, 0, ease((t - t0 - dur * n / len(ids)) / each), S) for n, q in enumerate(ids)]
    dim = 1 - .30 * ease((t - 2.5) / .5); a = lay(a, mask(some(rest, .35, 1.7, .55)), WHITE, .48 * dim, 0, fr); 
    if t > 2.3: a = lay(a, mask(some(bad, 2.35, .7, .5)), AMBER, .94, .15, fr)
    k = ease((t - 2.7) / .9); s = ease((t - 2.6) / .4); return write(done(a, f), [(84, 1400, '下り・右に曲がる', jp(46), AMBER, 3), *figure(84, 1650, str(round(24 * k)), '%', 300, u=.32), (84, 1722, '2〜6mで入った割合', jp(38), WHITE, 2)], s)

def phone(f):
    f, a, _ = frame('phone', f); t = (f - 1) / FPS; im = done(a, f)
    for n, (y, s) in enumerate(((200, '外した理由を、'), (298, '次の1打に。'))): k = ease((t - .5 - .55 * n) / .6); im = write(im, [(84, y, s, jp(64), WHITE, 5)], k)
    return im
def cup(f):
    f, a, _ = frame('cup', f); t = (f - 1) / FPS; k = ease((t - INFO['cup']['drop'] - .55) / .7); return write(done(a, f), [(84, 1500, 'パッティング分析', jp(76), WHITE, 9), (84, 1580, 'カードに書いて、撮るだけ。', jp(38), WHITE, 3)], k)

def draw(t):
    n = min(AT[-1] - 1, int(t * FPS + 1e-6)); s = max(k for k in range(4) if n >= AT[k]); return globals()[NAMES[s]](n - AT[s] + 1).convert('RGB')

# ── 音 ── 声とBGMは無し。その場の空気（風・遠くの鳥）を薄く敷き、打つ音・転がる音・カップの音を、絵の動きに合わせる
RT = C.RATE; NS = int(END * RT); rg = np.random.default_rng(8); at_ = lambda n: AT[NAMES.index(n)] / FPS; span = lambda s: np.arange(int(s * RT)) / RT
def band(x, f0, w): f_ = np.fft.rfftfreq(len(x), 1 / RT); y = np.fft.irfft(np.fft.rfft(x) * np.exp(-(np.log(np.maximum(f_, 1) / f0) / w) ** 2), len(x)); return y / np.abs(y).max()
def gust(): t = np.arange(NS) / RT; return .6 + .25 * np.sin(t * .9 + rg.uniform(0, 6)) + .15 * np.sin(t * 2.3 + rg.uniform(0, 6))
bed = np.stack([.030 * band(rg.normal(size=NS), 260, .9) * gust() + .011 * band(rg.normal(size=NS), 3600, .6) * gust() for _ in range(2)], 1)
def put(x, t0, g, pan=.5): i = int(t0 * RT); x = x[:max(0, NS - i)]; bed[i:i + len(x)] += x[:, None] * g * np.array([1 - pan, pan]) * 2
for t0, f0, notes, g, pan in ((.35, 3300, 3, .012, .2), (4.4, 4100, 5, .008, .8), (8.3, 2900, 2, .012, .7), (11.2, 4300, 4, .007, .25), (14.1, 3400, 3, .010, .15), (18.6, 3900, 4, .008, .75)):  # 鳥: 上下にうねる短い声と、林からの遅れた響き
    for n in range(notes):
        t = span(.09 + .05 * rg.uniform()); f_ = f0 * (1 + .10 * np.sin(2 * np.pi * t / t[-1] * rg.uniform(.6, 1.2)) + rg.normal(0, .03)); x = np.sin(2 * np.pi * np.cumsum(f_) / RT) * np.sin(np.pi * t / t[-1]) ** 2
        for d_, k_ in ((0, 1), (.043, .35), (.081, .25), (.137, .14)): put(x, t0 + n * .17 + d_, g * k_, pan + (.5 - pan) * d_ * 4)
s_ = np.array([INFO['line']['ball'][str(f)][0] for f in range(1, INFO['line']['frames'] + 1)]); v_ = np.interp(np.arange(int(len(s_) / FPS * RT)) / RT * FPS, np.arange(len(s_)), np.gradient(s_) * FPS); put(band(rg.normal(size=len(v_)), 700, .7) * (v_ / v_.max()) ** 1.5, 0, .022)  # 芝を転がる音
bed *= np.minimum(1, np.minimum(np.arange(NS), np.arange(NS)[::-1]) / (.4 * RT))[:, None]
C.SOUND['tick'] = C.ring([(3900, .5, .012), (6100, .3, .007), (1700, .3, .02)], .12, .1, .001); C.SOUND['tick'] *= .10 / np.abs(C.SOUND['tick']).max(); sounds = [(at_('line') + INFO['line']['hit'], 'putt')]
for n, (t0, v) in enumerate(INFO['cup']['hits']):  # 最初は旗竿、あとは底で弾む
    if n: x = C.knock(1 + .06 * n); C.SOUND[f'cup{n}'] = x / np.abs(x).max() * .5 * min(1, v / 1.4) ** .8
    sounds.append((at_('cup') + t0, f'cup{n}' if n else 'tick'))
if LOOK:
    for t in LOOK: draw(t).save(f'{OUT}/intro-{t:g}.png')
else: C.export('intro', END, draw, sounds, FPS, '4500k', bed)
print([(round(t, 1), n) for t, n in sounds], f'{END:.1f}秒')
