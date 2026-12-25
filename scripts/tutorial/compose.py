"""録画（record.mjs）を、実写風の場面（scene.py）のスマホにはめ込み、字幕・指・効果音を付けて mp4 にする。
使い方: python3 scripts/tutorial/compose.py 場面フォルダ 録画フォルダ 出力フォルダ 名前 [見る時刻（秒）…]
  時刻を付けると、動画の代わりにその時刻の絵だけを 名前-秒.png に書く。Pillow・numpy・ffmpeg が要る"""
import json, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SCENES, REC, OUT, NAME = sys.argv[1:5]; LOOK = [float(x) for x in sys.argv[5:]]
HERE = os.path.dirname(os.path.abspath(__file__)); VIDEO = os.path.join(HERE, '../../assets/video')
W, H, FPS, RATE = 1080, 1920, 30, 48000
# 始まりの実写風の場面: 題名、映像、長さ、（時刻, 音）
INTRO = {
    'live': ('グリーンの上で記録する', ('video', f'{VIDEO}/golf-start.mp4', 1.1), 2.6, [(.3, 'putt')]),
    'scan': ('カードを撮って記録する', ('still', f'{SCENES}/card-scene.png'), 2.6, [(2.15, 'shutter')]),
    'replay': ('1ホールずつ振り返る', ('frames', f'{SCENES}/cup'), 2.7, [(2.02, 'cup')]),
    'analysis': ('次の練習を決める', ('video', f'{VIDEO}/golf-start.mp4', 5.0), 2.7, [(1.4, 'cup')]),
}
TITLE, SRC, INTRO_S, INTRO_SOUNDS = INTRO[NAME]
FADE = .45
log = json.load(open(f'{REC}/{NAME}/log.json')); frames, events = log['frames'], log['events']
END = log['end'] + INTRO_S + .5
ease = lambda k: (lambda q: q * q * (3 - 2 * q))(min(1., max(0., k)))
font = lambda size, bold: ImageFont.truetype('/System/Library/Fonts/ヒラギノ角ゴシック W%d.ttc' % (7 if bold else 4), size)

# ── スマホと画面 ──
plate = Image.open(f'{SCENES}/phone.png').convert('RGB'); PW, PH = plate.size; K = PW / W
q = json.load(open(f'{SCENES}/phone.json')); X0, Y0, X1, Y1 = (round(v) for v in (q['x0'] * PW, q['y0'] * PH, q['x1'] * PW, q['y1'] * PH))
SW, SH = X1 - X0, Y1 - Y0; BAR = round(SH * 47 / 844); APP = round(SH * 763 / 844); CSS = SW / 390
glass = np.asarray(plate.crop((X0, Y0, X1, Y1)), np.float32) * .45
mask = Image.new('L', (SW * 2, SH * 2)); ImageDraw.Draw(mask).rounded_rectangle((0, 0, SW * 2 - 1, SH * 2 - 1), round(.0086 / .0664 * SW * 2), 255); mask = mask.resize((SW, SH), Image.LANCZOS)
times = np.array([t for t, _ in frames]); cache = {}

def screen(t):
    i = max(0, int(np.searchsorted(times, t, 'right')) - 1)
    if cache.get('i') == i: return cache['canvas']
    app = Image.open(f'{REC}/{NAME}/{frames[i][1]}').convert('RGB'); top = tuple(int(v) for v in np.median(np.asarray(app.crop((0, 0, app.width, 6))).reshape(-1, 3), 0))
    low = tuple(int(v) for v in np.median(np.asarray(app.crop((0, app.height - 6, app.width, app.height))).reshape(-1, 3), 0))
    s = Image.new('RGB', (SW, SH), low); s.paste(top, (0, 0, SW, BAR + 2)); s.paste(app.resize((SW, APP), Image.LANCZOS), (0, BAR))
    d = ImageDraw.Draw(s); ink = (17, 22, 19) if sum(top) > 380 else (255, 255, 255); f = font(round(16 * CSS), True)
    d.text((34 * CSS, BAR / 2 + 2 * CSS), '9:41', ink, f, anchor='lm')
    bx, by = SW - 58 * CSS, BAR / 2 - 4 * CSS; d.rounded_rectangle((bx, by, bx + 25 * CSS, by + 12 * CSS), 3.5 * CSS, outline=ink, width=round(CSS)); d.rounded_rectangle((bx + 2.4 * CSS, by + 2.4 * CSS, bx + 19 * CSS, by + 9.6 * CSS), 1.6 * CSS, ink)
    d.ellipse((SW / 2 - 6 * CSS, BAR / 2 - 4 * CSS, SW / 2 + 6 * CSS, BAR / 2 + 8 * CSS), (8, 10, 9))  # 前のカメラ
    a = np.asarray(s, np.float32) * .97; a = a + glass * (1 - a / 255)  # 画面のガラスに、空がうっすら映る
    c = plate.copy(); c.paste(Image.fromarray(a.clip(0, 255).astype(np.uint8)), (X0, Y0), mask); cache.update(i=i, canvas=c); return c

fingers = [e for e in events if e['type'] == 'finger']
def finger(img, t):
    """押す所に出す、指先の丸"""
    past = [e for e in fingers if e['t'] <= t]
    if not past: return img
    e = past[-1]; i = fingers.index(e); a, r = 1., 26.
    if e['to'] == 'down': k = (t - e['t']) / .42; a, r = ease(k * 1.8), 40 - 14 * ease(k)
    elif e['to'] == 'up': k = (t - e['t']) / .45; a, r = 1 - ease(k), 26 + 20 * ease(k)
    elif i + 1 < len(fingers): n = fingers[i + 1]; k = min(1, (t - e['t']) / max(.001, n['t'] - e['t'])); e = dict(x=e['x'] + (n['x'] - e['x']) * k, y=e['y'] + (n['y'] - e['y']) * k)
    if a <= .01: return img
    x, y, r = X0 + e['x'] * CSS, Y0 + BAR + e['y'] * CSS, r * CSS; m = int(r * 1.7); o = Image.new('RGBA', (2 * m, 2 * m)); d = ImageDraw.Draw(o)
    d.ellipse((m - r, m - r + 5 * CSS, m + r, m + r + 5 * CSS), (0, 0, 0, int(80 * a))); o = o.filter(ImageFilter.GaussianBlur(5 * CSS)); d = ImageDraw.Draw(o)
    d.ellipse((m - r, m - r, m + r, m + r), (255, 255, 255, int(150 * a)), (14, 74, 52, int(235 * a)), round(2.4 * CSS))
    img = img.copy(); img.paste(o, (int(x - m), int(y - m)), o); return img

looks = [dict(t=-9, y=.5, zoom=1.)] + [e for e in events if e['type'] == 'look']
def camera(t):
    y, z = .5, 1.
    for e in looks:
        k = ease((t - e['t']) / .8)
        if k > 0: y, z = y + (e['y'] - y) * k, z + (e['zoom'] - z) * k
    return y, z * (1 + .012 * ease(t / 12))  # 止まって見えないよう、ごくゆっくり寄る
def phone(t):
    img = finger(screen(t), t); y, z = camera(t); w, h = PW / z, PH / z
    cy = PH / 2 + (Y0 + BAR + y * APP - PH / 2 - .06 * h) * min(1, (z - 1) / .1) if z > 1 else PH / 2
    x, yy = (PW - w) / 2, min(PH - h, max(0, cy - h / 2)); return img.resize((W, H), Image.BICUBIC, (x, yy, x + w, yy + h))

# ── 始まりの場面 ──
def cover(im, zoom=1., up=.5):
    k = max(W / im.width, H / im.height) * zoom; w, h = W / k, H / k; x, y = (im.width - w) / 2, (im.height - h) * up; return im.resize((W, H), Image.BICUBIC, (x, y, x + w, y + h))
if SRC[0] == 'video':
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(SRC[2]), '-t', str(INTRO_S + FADE + .2), '-i', SRC[1], '-vf', f'fps={FPS},scale={W}:-2,crop={W}:{H}:0:(ih-{H})*0.62', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    clip = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3); intro = lambda t: cover(Image.fromarray(clip[min(len(clip) - 1, int(t * FPS))]), 1 + .03 * t / INTRO_S)
elif SRC[0] == 'still':
    st = Image.open(SRC[1]).convert('RGB'); intro = lambda t: cover(st, 1.02 + .10 * ease(t / (INTRO_S + FADE)), .42)
else:
    fs = sorted(f for f in os.listdir(SRC[1]) if f.endswith('.png')); intro = lambda t: cover(Image.open(f'{SRC[1]}/{fs[min(len(fs) - 1, int(t * 24))]}').convert('RGB'), 1 + .04 * t / INTRO_S)

# ── 字幕 ──
grad = lambda h, a: Image.fromarray((np.linspace(1, 0, h)[:, None] ** 1.3 * a * np.ones((1, W))).astype(np.uint8))
SHADE = Image.fromarray((np.interp(np.arange(330), [0, 205, 329], [238, 232, 0])[:, None] * np.ones((1, W))).astype(np.uint8)); SKY = grad(430, 200); says = [e for e in events if e['type'] == 'say']
def text(title, sub, big=False):
    o = Image.new('RGBA', (W, 430)); d = ImageDraw.Draw(o); size = 84 if big else 66
    while font(size, True).getlength(title) > W - 110: size -= 2
    y = 120 if big else 78; d.text((55, y), title, (255, 255, 255, 255), font(size, True)); 
    if sub: d.text((57, y + size * 1.42), sub, (232, 240, 234, 255), font(43, False))
    return o
labels = [text(e['title'], e['sub']) for e in says]; head = text(TITLE, None, True)
def put(img, lab, a, dy=0):
    if a > .01: m = lab.getchannel('A').point(lambda v: int(v * a)); img.paste(lab.convert('RGB'), (0, int(dy)), m)
def draw(t):
    ta = t - INTRO_S
    if ta < 0: img = intro(t)
    else:
        img = phone(ta)
        if ta < FADE: img = Image.blend(intro(t), img, ease(ta / FADE))
    k = ease((ta - FADE / 2) / FADE)  # 始まりは空の上に薄く、操作の間は字幕の帯をしっかり
    img.paste((9, 20, 14), (0, 0), SKY.point(lambda v: int(v * (1 - k)))); img.paste((9, 20, 14), (0, 0), SHADE.point(lambda v: int(v * k))); put(img, head, ease(t / .4) * (1 - ease((ta + .1) / .25)))
    for i, e in enumerate(says):
        s = max(e['t'], .2); n = max(says[i + 1]['t'], .2) if i + 1 < len(says) else 1e9
        put(img, labels[i], ease((ta - s) / .25) * (1 - ease((ta - n + .12) / .12)), 14 * (1 - ease((ta - s) / .3)))
    return img
os.makedirs(OUT, exist_ok=True)
if __name__ == '__main__' and LOOK:
    for t in LOOK: draw(t).save(f'{OUT}/{NAME}-{t:g}.png')
    sys.exit()

# ── 効果音 ── 録音は使わず、当たった物の響きを計算で作る
rng = np.random.default_rng(3)
def ring(parts, s, noise=0., nd=.004):
    t = np.arange(int(s * RATE)) / RATE; y = sum(a * np.sin(2 * np.pi * f * t + p) * np.exp(-t / d) for f, a, d, p in [(*q, rng.uniform(0, 6)) for q in parts]); y = y + noise * rng.normal(0, 1, len(t)) * np.exp(-t / nd); y[:24] *= np.linspace(0, 1, 24); return y
def mix(items, s):
    y = np.zeros(int(s * RATE))
    for at, g, x in items: i = int(at * RATE); x = x[:len(y) - i]; y[i:i + len(x)] += g * x
    return y
knock = lambda k=1.: ring([(640 * k, .7, .030), (1130 * k, .5, .022), (1870 * k, .35, .013), (3100 * k, .15, .007)], .16, .25, .0025)
SOUND = {  # 名前: (最大値, 波形)
    'tap': (0.22, ring([(1250, .6, .010), (2300, .25, .006)], .06, .12, .002)),
    'place': (0.32, ring([(420, .8, .028), (860, .3, .014)], .14, .10, .003)),
    'putt': (0.55, ring([(1480, .55, .020), (2650, .45, .015), (4200, .28, .009), (520, .35, .022)], .16, .35, .0018)),
    'cup': (0.6, mix([(at, g, knock(k)) for at, g, k in ((0, 1, 1), (.085, .62, 1.12), (.15, .45, .94), (.20, .32, 1.2), (.236, .22, 1.05), (.264, .14, 1.15))], .5)),
    'shutter': (0.4, mix([(0, 1, ring([(2100, .3, .006), (900, .3, .010)], .08, .7, .007)), (.075, .8, ring([(1500, .3, .008), (700, .35, .012)], .1, .6, .010))], .25)),
    'done': (0.28, mix([(0, 1, ring([(784, .8, .16), (1568, .2, .08)], .7)), (.12, 1, ring([(1175, .8, .22), (2350, .15, .1)], .9))], 1.1)),
}
SOUND = {n: x * peak / np.abs(x).max() for n, (peak, x) in SOUND.items()}  # 音の大きさは、最大値でそろえる
def export(name, end, draw, sounds, fps=FPS, rate='2500k', bed=None):
    """絵（draw(秒)）と効果音（[(秒, 名前)]）を 出力/name.mp4 にする。bed: 下に敷くステレオの音"""
    track = np.zeros(int(end * RATE) + 2 * RATE)
    for t, n in sounds: i = int(t * RATE); x = SOUND[n]; track[i:i + len(x)] += x
    track = track[:int(end * RATE)]; track = track if bed is None else track[:, None] + bed; print('音の最大', round(float(np.abs(track).max()), 2)); wav = f'{OUT}/{name}.wav'
    with wave.open(wav, 'wb') as w: w.setnchannels(track.ndim); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((track.clip(-.98, .98) * 32767).astype('<i2').tobytes())
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-', '-i', wav, '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-maxrate', rate, '-bufsize', '5000k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '80k' if bed is None else '128k', '-movflags', '+faststart', '-shortest', f'{OUT}/{name}.mp4'], stdin=subprocess.PIPE)
    for i in range(int(end * fps + 1e-6)): ff.stdin.write(draw(i / fps).tobytes())
    ff.stdin.close(); assert ff.wait() == 0; print(name, f'{end:.1f}秒', f'{os.path.getsize(f"{OUT}/{name}.mp4") / 1e6:.1f}MB')
if __name__ == '__main__': export(NAME, END, draw, INTRO_SOUNDS + [(e['t'] + INTRO_S, e['name']) for e in events if e['type'] == 'sound'])
