"""紹介動画の場面（ゴルフ中継風）。芝・球・旗・光は scripts/hero/scene.py を使い、カメラと距離と動きを変える。
使い方: HERO_ASSETS=素材 [SCREENS=スマホの画面の連番フォルダ] [PUTTS=線.json] blender -b -P scripts/tutorial/film.py -- line|sky|phone|cup 出力フォルダ 開始-終了[/間隔] 質 縮小%
出力: 0001.png …（絵）、front/0001.png …（線より手前にある物の形）、info.json（線の位置と、コマごとのカメラ）。続きから描ける（ある絵は飛ばす）"""
import os, sys, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
hero = open(os.path.join(HERE, '../hero/scene.py'), encoding='utf-8').read()
setup, render = hero.split('# ── 描画 ──')
CAMS = '''CAMS={
 'line': dict(res=(1080,1920),fov=40,h=.46,pitch=-12,yaw=0,ball=(-.07,.98),hole=(.16,3.95),pole=.78,focus=1.5),
 'sky':  dict(res=(1080,1920),fov=100,h=.46,pitch=-12,yaw=0,ball=(-.62,1.55),hole=(0,3.4),pole=.95,focus=5),
 'cup':  dict(res=(1080,1920),fov=60,h=.17,pitch=-15.5,yaw=0,ball=(-.16,.30),hole=(.03,.72),pole=.80,focus=.60),
 'phone':dict(res=(1080,1920),fov=40,h=.10,pitch=0,yaw=0,ball=(.066,.50),hole=(.20,2.3),pole=.80,focus=.30),
}
'''
def sub(s, a, b): assert s.count(a) == 1, a; return s.replace(a, b)
a, b = setup.index('CAMS={'), setup.index('C=CAMS[VAR]'); setup = setup[:a] + CAMS + setup[b:]
FAR = 1.9  # グリーンの奥のへりを遠ざける（長いパットが入るように）
setup = sub(setup, 'edge=lambda x:4.35+', f'edge=lambda x:{4.35 + FAR}+'); setup = sub(setup, '(y-4.5-.25*', f'(y-{4.5 + FAR}-.25*'); setup = sub(setup, 'np.clip(y-4.9,0,None)', f'np.clip(y-{4.9 + FAR},0,None)')
setup = sub(setup, 'and y<7,', f'and y<{7 + FAR},') if 'and y<7,' in setup else sub(setup, '<=y<7,', f'<=y<{7 + FAR},'); setup = sub(setup, 'np.arange(.12,9,step)', f'np.arange(.12,{9 + FAR},step)')
if 'sky' in sys.argv: setup = sub(sub(setup, 'half=min(8.5,max(.5,y0*math.tan(math.radians(HF/2+3))+.35))', 'half=2.8'), f'np.arange(.12,{9 + FAR},step)', f'np.arange(-.88,{9 + FAR},step)').replace('-size*.53,size*.53', '-size*.5,size*.5')  # 上から見ると、重なった所が格子に見える
NEAR = -9 if 'sky' in sys.argv else 3.3; setup = sub(setup, 'lambda x,y:y<1.9)', f'lambda x,y:y<{NEAR})'); setup = sub(setup, 'lambda x,y:1.8<=y and', f'lambda x,y:{NEAR - .1}<=y and')  # カメラが進むので、細かい芝を奥まで敷く
exec(compile(setup, 'hero-setup', 'exec'))

def look(loc, at, fov, focus, fstop):
    cam.location = loc; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cd.angle_y = math.radians(fov); cd.dof.focus_distance = focus; cd.dof.aperture_fstop = fstop

if VAR == 'sky': ball.data = bpy.data.meshes.new('none')
if VAR == 'phone':
    exec(compile(open(os.path.join(HERE, 'scene.py'), encoding='utf-8').read().split('def rounded')[1].split("if VAR == 'phone'")[0].join(['def rounded', '']), 'slab', 'exec'))
    PW, PH_, D_ = .0716, .1476, .0079
    metal = simple('metal', (.30, .29, .27), .32, Metallic=1.); glass = simple('glass', (.002, .002, .002), .05, Coat_Weight=1.)
    parts = [slab('body', rounded(PW, PH_, .0112), D_, metal, (0, 0, 0), .0014), slab('glass', rounded(PW - .0022, PH_ - .0022, .0102), .0006, glass, (0, -.0004, 0), .0003)]
    for x, z, l_ in ((PW / 2, .022, .019), (-PW / 2, .030, .011), (-PW / 2, .015, .011)): parts.append(slab('key', rounded(.0012, l_, .0005), .003, metal, (x, .0025, z), .0003))
    # 画面。光る面の上に、ガラスの映り込みを残す
    SW = PW - .0052; SH = SW * 844 / 390; o_ = rounded(SW, SH, .0088, 24); m, n, l = mat('screen'); p = n['Principled BSDF']; im_ = n.new('ShaderNodeTexImage'); im_.image = bpy.data.images.load(os.path.join(os.environ['SCREENS'], '0001.png'))
    p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Roughness'].default_value = .06; l.new(im_.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = float(os.environ.get('GLOW', '1.0'))
    me = bpy.data.meshes.new('screen'); me.from_pydata([(x, 0, z) for x, z in o_], [], [list(range(len(o_)))]); me.materials.append(m); uv = me.uv_layers.new(name='uv')
    for lp_ in me.loops: x, z = o_[lp_.vertex_index]; uv.data[lp_.index].uv = (x / SW + .5, z / SH + .5)
    parts.append(add(me, (0, -.0011, 0)))
    e_ = bpy.data.objects.new('phone', None); sc.collection.objects.link(e_); e_.location = (-.012, .30, PH_ / 2 - .003); e_.rotation_euler = (math.radians(-9), math.radians(-3), math.radians(24))
    for o in parts: o.parent = e_


# ── 動き ── 時刻（秒）→ カメラ・球
LEN = dict(line=6.0, sky=5.2, phone=4.6, cup=3.8)[VAR]; F = round(LEN * FPS)
ease = lambda k: (lambda q: q * q * q * (q * (q * 6 - 15) + 10))(min(1., max(0., k))); mix = lambda a_, b_, k: tuple(u_ + (v_ - u_) * k for u_, v_ in zip(a_, b_))
g = lambda x, y, z=0.: (x, y, float(height(x, y)) + z)
def curve(bx, by, bend, n_=90, to=None):
    """球からカップ（外れたら止まった所）への曲線。bend は途中のふくらみ（m、右が正）"""
    tx, ty = to or (HX, HY); d_ = math.hypot(tx - bx, ty - by); ux, uy = (tx - bx) / d_, (ty - by) / d_
    return [(bx + ux * d_ * k + uy * bend * 4 * (k ** 1.25) * (1 - k), by + uy * d_ * k - ux * bend * 4 * (k ** 1.25) * (1 - k)) for k in (i / n_ for i in range(n_ + 1))]
def ribbon(pts, w):
    """芝に沿う帯の、左右のへり（場面の中の位置）"""
    L, Rr = [], []
    for i, (x, y) in enumerate(pts):
        x0, y0 = pts[max(0, i - 1)]; x1, y1 = pts[min(len(pts) - 1, i + 1)]; d_ = math.hypot(x1 - x0, y1 - y0) or 1; nx, ny = -(y1 - y0) / d_ * w / 2, (x1 - x0) / d_ * w / 2; L.append(g(x + nx, y + ny, .004)); Rr.append(g(x - nx, y - ny, .004))
    return dict(l=L, r=Rr)
info = dict(fps=FPS, frames=F, hole=g(HX, HY, .004), dist=round(math.hypot(HX - BX, HY - BY), 2)); START = Euler((math.radians(38), math.radians(-24), 0)).to_quaternion()

if VAR == 'line':  # わずかに外れて、カップの先で止まる
    HIT, ROLL = 2.1, 3.3; dd = math.hypot(HX - BX, HY - BY); ux, uy = (HX - BX) / dd, (HY - BY) / dd; w_, e_ = -.118, .40
    path = curve(BX, BY, .085, 240, (HX + ux * e_ + uy * w_, HY + uy * e_ - ux * w_)); acc = [0.]
    for p0, p1 in zip(path, path[1:]): acc.append(acc[-1] + math.dist(p0, p1))
    info.update(line=ribbon(curve(BX, BY, .085), .0105), trail=ribbon(path, .0105), hit=HIT, roll=ROLL, over=round(math.dist(path[-1], (HX, HY)), 1))
    def at(t): k = min(1., max(0., (t - HIT) / ROLL)); s_ = acc[-1] * (1 - (1 - k) ** 2); i = min(len(path) - 2, max(0, int(np.searchsorted(acc, s_, 'right')) - 1)); return s_, mix(path[i], path[i + 1], (s_ - acc[i]) / (acc[i + 1] - acc[i]))
    def camera(t):
        k = ease((t - 1.3) / 4.4); y = .16 * ease(t / 3.5) + 2.0 * k; x = .02 * k; h_ = .46 - .06 * k; return (x, y, h_), (.02 + .10 * k, y + 2.0, h_ - 2.0 * math.tan(math.radians(12 + 4.6 * k))), 40, 1.45 + .3 * k, 5.6
if VAR == 'cup':  # 次は入る
    HIT, ROLL, DROP = -.3, 2.3, .32; TX, TY = HX - .012, HY - .034; dd = math.hypot(TX - BX, TY - BY); ux, uy = (TX - BX) / dd, (TY - BY) / dd
    def at(t): k = min(1., max(0., (t - HIT) / ROLL)); s_ = (dd + .25) * (1 - (1 - k * .72) ** 2) / (1 - .28 ** 2); s_ = min(s_, dd); return s_, (BX + ux * s_, BY + uy * s_)
    t_in = next(i / 200 for i in range(800) if at(i / 200)[0] >= dd - 1e-6); info['drop'] = t_in
    def camera(t): k = ease(t / LEN * .5 + .5) * 2 - 1; return (-.02 + .03 * k, .02 + .10 * k, .150 - .022 * k), (.012, .70, .014), 37 - 2 * k, .68 - .09 * k, 4.5
if VAR == 'sky':
    info['lines'] = []
    for i_, q in enumerate(json.load(open(os.environ['PUTTS']))):
        bx, by = HX + q['x'], HY + q['y']; d_ = math.hypot(q['x'], q['y']); ux, uy = -q['x'] / d_, -q['y'] / d_; to = None
        if not q['in']:  # 外れた球は、カップの低い側を抜けて（または手前で）止まる
            e_ = min(.26, (q['leave'] or .3) * .4) * (-1 if q['short'] else 1); w_ = -(1 if q['bend'] > 0 else -1) * (.05 + .05 * ((i_ * .618) % 1)); to = (HX + ux * e_ + uy * w_, HY + uy * e_ - ux * w_)
        info['lines'].append(dict(ribbon(curve(bx, by, q['bend'], 40, to), .0085), hi=q['hi'], **{'in': q['in']}))
    def camera(t): k = 1 - (1 - min(1., t / 3.6)) ** 3; k = .94 * k + .06 * t / LEN; return mix((-.18, 1.55, 1.05), (-.75, -.55, 4.7), k), mix((0, 3.30, .10), (-.10, 3.02, 0), k), 40, 1.9 + 4.1 * k, 11
if VAR == 'phone':
    def camera(t): k = t / LEN; return mix((.098, .006, .128), (-.012, -.022, .158), k), mix((-.001, .30, .080), (-.002, .30, .085), k), 38.5, .322, 6.3

CAMERA = {}
for f in range(0, F + 2):
    t = (f - 1) / FPS; look(*camera(t)); cam.rotation_mode = 'QUATERNION'; q_ = (Vector(camera(t)[1]) - Vector(camera(t)[0])).to_track_quat('-Z', 'Y'); cam.rotation_quaternion = q_
    for k in ('location', 'rotation_quaternion'): cam.keyframe_insert(k, frame=f)
    CAMERA[f] = dict(R=[list(v_) for v_ in q_.to_matrix().transposed()], C=list(cam.location), k=1 / math.tan(math.radians(camera(t)[2]) / 2))
    if VAR in ('line', 'cup'):
        s_, (x, y) = at(t); (x0, y0), (x1, y1) = at(t - .02)[1], at(t + .02)[1]; n_ = math.hypot(x1 - x0, y1 - y0); dz = 0
        if n_ > 1e-6: last = ((x1 - x0) / n_, (y1 - y0) / n_)
        else: last = globals().get('last', (0, 1))
        if VAR == 'cup' and t > t_in: q2 = (t - t_in) / DROP; dz = min(.085, .11 * q2 * q2 + .012 * q2); x += ux * min(.012, .05 * q2 * .3); y += uy * min(.012, .05 * q2 * .3)
        turn = Quaternion((-last[1], last[0], 0), (s_ - globals().get('s0', s_)) / R) @ globals().get('turn', START); s0 = s_
        ball.location = (*g(x, y)[:2], g(x, y)[2] + R + .0022 - dz); ball.rotation_quaternion = turn
        for k in ('location', 'rotation_quaternion'): ball.keyframe_insert(k, frame=f)
        info.setdefault('ball', {})[f] = [round(s_, 4), round(s_ / acc[-1], 4)] if VAR == 'line' else round(s_, 4)
if VAR == 'phone': ball.location = g(BX, BY, R + .0022); ball.rotation_quaternion = START
info['camera'] = CAMERA; os.makedirs(OUT + '/front', exist_ok=True); json.dump(info, open(OUT + '/info.json', 'w'))

exec(compile(render.split('fs=[int(FR)]')[0], 'hero-render', 'exec'))
span, _, step = FR.partition('/'); a_, b_ = ([int(v_) for v_ in span.split('-')] * 2)[:2]; fs = [f for f in range(a_, min(b_, F) + 1, int(step or 1))]
def go(path):
    if os.path.exists(path): return
    t = time.time(); r.filepath = path; bpy.ops.render.render(write_still=True); print('FRAME', os.path.basename(path), round(time.time() - t, 1), flush=True)
for f in fs:
    sc.frame_set(f); cd.angle_y = math.radians(camera((f - 1) / FPS)[2]); cd.dof.focus_distance, cd.dof.aperture_fstop = camera((f - 1) / FPS)[3:]; flag_at(f)
    if VAR == 'phone': im_.image.filepath = os.path.join(os.environ['SCREENS'], f'{f:04d}.png'); im_.image.reload()
    go(f'{OUT}/{f:04d}.png')
if VAR in ('line', 'sky'):  # 線より手前にある物（球・旗・旗竿）の形。線をその後ろに回すのに使う
    for o in sc.objects:
        if o.type == 'MESH' and o.data.name.split('.')[0] not in ('ball', 'pole', 'knob', 'flag'): o.hide_render = True
    r.film_transparent = True; r.image_settings.color_mode = 'RGBA'; cy.samples = 16; cy.use_denoising = False
    for f in fs: sc.frame_set(f); cd.angle_y = math.radians(camera((f - 1) / FPS)[2]); flag_at(f); go(f'{OUT}/front/{f:04d}.png')
