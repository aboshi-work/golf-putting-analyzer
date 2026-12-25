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
if 'sky' in sys.argv: setup = sub(sub(setup, 'half=min(8.5,max(.5,y0*math.tan(math.radians(HF/2+3))+.35))', 'half=2.8'), f'np.arange(.12,{9 + FAR},step)', f'np.arange(-.88,{9 + FAR},step)').replace('-size*.53,size*.53', '-size*.507,size*.507')  # 上から見ると、重なった所が格子に見える
NEAR = -9 if 'sky' in sys.argv else 3.3; setup = sub(setup, 'lambda x,y:y<1.9)', f'lambda x,y:y<{NEAR})'); setup = sub(setup, 'lambda x,y:1.8<=y and', f'lambda x,y:{NEAR - .1}<=y and')  # カメラが進むので、細かい芝を奥まで敷く
PX_, PY_, PYAW = .012, .352, 236  # スマホを支えるパターの位置と向き
exec(compile(setup, 'hero-setup', 'exec'))

def look(loc, at, fov, focus, fstop):
    cam.location = loc; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cd.angle_y = math.radians(fov); cd.dof.focus_distance = focus; cd.dof.aperture_fstop = fstop

if VAR == 'sky': ball.data = bpy.data.meshes.new('none')
g = lambda x, y, z=0.: (x, y, float(height(x, y)) + z)

# ── パター ── 原点は、面の真ん中の下。+y が打つ向き、+x が先（トウ）、-x が手前（人の側）
def putter():
    """半月形のヘッド・1か所曲げたシャフト・グリップ。文字やマークは無い"""
    def head_mat(name, c, rough, scratch):
        m = simple(name, c, rough, Metallic=1.); n, l = m.node_tree.nodes, m.node_tree.links; t = n.new('ShaderNodeTexCoord'); q = n.new('ShaderNodeMapping'); q.inputs['Scale'].default_value = (60, 1400, 1400); w = n.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 1; w.inputs['Detail'].default_value = 3; l.new(t.outputs['Object'], q.inputs[0]); l.new(q.outputs[0], w.inputs['Vector'])
        r_ = n.new('ShaderNodeMapRange'); r_.inputs[3].default_value = rough - scratch; r_.inputs[4].default_value = rough + scratch; l.new(w.outputs[0], r_.inputs[0]); l.new(r_.outputs[0], n['Principled BSDF'].inputs['Roughness']); return m
    dark, steel, white, rub = head_mat('pvd', (.105, .108, .115), .34, .10), head_mat('steel', (.62, .62, .63), .20, .08), simple('sight', (.80, .80, .78), .5), simple('grip', (.018, .018, .020), .8)
    half = [(.0470, 0), (.0490, -.0025), (.0488, -.016)] + [(.0488 * math.cos(a_), -.016 - .046 * math.sin(a_)) for a_ in np.linspace(.12, math.pi / 2, 16)]; ring_ = half + [(-x, y) for x, y in half[::-1][1:]]
    lv = [(.0016, .93), (.0028, .985), (.0050, 1.), (.0150, 1.), (.0190, .985), (.0205, .955), (.0210, .92)]; k = len(ring_); v = [(x * (.5 + .5 * s_), y * s_ if y < 0 else 0, z) for z, s_ in lv for x, y in ring_]; me = bpy.data.meshes.new('putter-head')
    me.from_pydata(v, [], [(j * k + i, j * k + (i + 1) % k, (j + 1) * k + (i + 1) % k, (j + 1) * k + i) for j in range(len(lv) - 1) for i in range(k)] + [list(range(k))[::-1], list(range((len(lv) - 1) * k, len(lv) * k))]); me.materials.append(dark); head = add(me); b_ = head.modifiers.new('b', 'BEVEL'); b_.width = .0009; b_.segments = 3; b_.limit_method = 'ANGLE'; b_.angle_limit = math.radians(28)
    def box_(name, x0, x1, y0, y1, z0, z1, mt, bev):
        o = add(mesh(name, [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)], [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], mt)); b_ = o.modifiers.new('b', 'BEVEL'); b_.width = bev; b_.segments = 3; return o
    ob = [head, box_('putter-line', -.0009, .0009, -.056, -.004, .0204, .02115, white, .0002), box_('putter-face', -.030, .030, -.001, .0006, .0050, .0180, steel, .0003)]
    lie = math.radians(20); d = Vector((-math.sin(lie), 0, math.cos(lie))); a0 = Vector((-.016, -.012, .0195)); a1 = a0 + Vector((0, 0, .030)); path_ = [a0.lerp(a1, i / 6) for i in range(7)]; path_ += [a1 + Vector((0, 0, 1)) * .012 * i / 8 + (d - Vector((0, 0, 1))) * .012 * (i / 8) ** 2 / 2 for i in range(1, 9)]; q0 = path_[-1]
    def tube(name, pts, rad, mt, seg=32):
        V = [];
        for i, p_ in enumerate(pts):
            t_ = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); u_ = t_.cross(Vector((0, 1, 0))).normalized(); w_ = t_.cross(u_); V += [p_ + u_ * rad[i] * math.cos(a_) + w_ * rad[i] * math.sin(a_) for a_ in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
        f = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(len(pts) - 1) for i in range(seg)]; return add(mesh(name, [tuple(p_) for p_ in V], f, mt, smooth=True))
    steps, rad = list(path_), [.0044] * len(path_)
    for i in range(17): r_ = .0044 + .00016 * i; steps += [q0 + d * (.002 + .040 * i + .0390), q0 + d * (.002 + .040 * i + .0400)]; rad += [r_, r_ + .00016]
    ob += [tube('putter-shaft', steps, rad, steel), tube('putter-ferrule', [a0 + Vector((0, 0, z)) for z in (0, .0015, .009, .010)], [.0058, .0062, .0056, .0046], rub), tube('putter-grip', [q0 + d * z for z in (.66, .665, .92, .925)], [.008, .0125, .0145, .004], rub)]
    e_ = bpy.data.objects.new('putter', None); sc.collection.objects.link(e_)
    for o in ob: o.parent = e_
    return e_, ob
def golfer(bx, by):
    """打つ人。画面には出さず、影だけを芝に落とす（右打ち。球の左に立つ）"""
    m = simple('golfer', (.1, .1, .1), 1)
    def limb(a_, b_, r0, r1):
        a_, b_ = Vector(a_), Vector(b_); o = lathe('golfer', [(.0001, -r0 * .8), (r0 * .7, -r0 * .5), (r0, 0), (r1, (b_ - a_).length), (r1 * .7, (b_ - a_).length + r1 * .5), (.0001, (b_ - a_).length + r1 * .8)], m, (bx + a_.x, by + a_.y, a_.z), 20); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (b_ - a_).to_track_quat('Z', 'Y'); o.visible_camera = o.visible_diffuse = o.visible_glossy = False
    for sy in (-.17, .15): limb((-.40, sy, .04), (-.27, sy, .05), .045, .04); limb((-.43, sy, .06), (-.40, sy * .85, .48), .055, .07); limb((-.40, sy * .85, .48), (-.50, sy * .6, .90), .07, .10); limb((-.24, sy * 1.15, 1.22), (-.28, 0, .80), .05, .035)
    limb((-.50, 0, .92), (-.24, 0, 1.28), .16, .19); limb((-.13, 0, 1.40), (-.07, 0, 1.50), .09, .10); limb((-.02, .02, 1.46), (.06, .06, 1.47), .10, .08)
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
    e_ = bpy.data.objects.new('phone', None); sc.collection.objects.link(e_); e_.location = (-.012, .30, PH_ / 2 * math.cos(math.radians(13)) + .0008); e_.rotation_euler = (math.radians(-13), math.radians(-1.2), math.radians(24))
    for o in parts: o.parent = e_
    # 寝かせたパターのヘッドに立てかける
    pt, ob = putter(); pt.rotation_mode = 'QUATERNION'; pt.rotation_quaternion = Quaternion((0, 0, 1), math.radians(PYAW)) @ Quaternion((0, 1, 0), math.radians(-70)); pt.location = (PX_, PY_, 0); bpy.context.view_layer.update(); pt.location.z = .0035 - min((o.matrix_world @ v_.co).z for o in ob for v_ in o.data.vertices)


# ── 動き ── 時刻（秒）→ カメラ・球
LEN = dict(line=6.8, sky=5.2, phone=4.6, cup=3.8)[VAR]; F = round(LEN * FPS)
ease = lambda k: (lambda q: q * q * q * (q * (q * 6 - 15) + 10))(min(1., max(0., k))); mix = lambda a_, b_, k: tuple(u_ + (v_ - u_) * k for u_, v_ in zip(a_, b_))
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
    HIT, ROLL = 2.9, 3.3; dd = math.hypot(HX - BX, HY - BY); ux, uy = (HX - BX) / dd, (HY - BY) / dd; w_, e_ = -.118, .40
    path = curve(BX, BY, .085, 240, (HX + ux * e_ + uy * w_, HY + uy * e_ - ux * w_)); acc = [0.]
    for p0, p1 in zip(path, path[1:]): acc.append(acc[-1] + math.dist(p0, p1))
    info.update(line=ribbon(curve(BX, BY, .085), .0105), trail=ribbon(path, .0105), hit=HIT, roll=ROLL, over=round(math.dist(path[-1], (HX, HY)), 1))
    def at(t): k = min(1., max(0., (t - HIT) / ROLL)); s_ = acc[-1] * (1 - (1 - k) ** 2); i = min(len(path) - 2, max(0, int(np.searchsorted(acc, s_, 'right')) - 1)); return s_, mix(path[i], path[i + 1], (s_ - acc[i]) / (acc[i + 1] - acc[i]))
    def camera(t):
        k = ease((t - 2.1) / 4.4); y = .10 * ease(t / 3.5) + 2.06 * k; x = .02 * k; h_ = .46 - .06 * k; p_ = g(*at(t)[1]); f_ = math.dist((x, y, h_), p_) - R * .6; return (x, y, h_), (.02 + .10 * k, y + 2.0, h_ - 2.0 * math.tan(math.radians(12 + 4.6 * k))), 40, f_, 4.5
    # 打つ動き: 左から入れて構える → 引く → 打つ → 送る
    pt, _ = putter(); golfer(BX, BY); BACK, FWD, AWAY = .23, .31, .23; V_ = BACK * math.pi / 2 / FWD; aim = math.atan2(path[6][1] - BY, path[6][0] - BX) - math.pi / 2
    def club(t):
        """→ 面の位置（球の中心から打つ向きへ、横へ、高さ）、面の開き、上下の傾き"""
        q = t - HIT; sway_ = .0012 * math.sin(t * 2.3) + .0008 * math.sin(t * 3.7 + 1); k = ease((t - .25) / 1.05); s_ = -R - .013
        if q < -FWD - .72: return s_ - .05 * (1 - k) + sway_ * (1 - k), -.30 * (1 - k) ** 1.2, .0035 + .050 * (1 - k) ** .8 * min(1, (1 - k) * 4), math.radians(9 * (1 - k)), 0
        if q < -FWD: d_ = -BACK * ease((q + FWD + .72) / .70)
        elif q < 0: d_ = -BACK * math.cos(math.pi / 2 * (q + FWD) / FWD)
        else: w_ = math.pi / 2 * AWAY / V_; d_ = AWAY * math.sin(min(1, q / w_) * math.pi / 2) - .05 * ease((q - w_) / 1.2)
        th = d_ / 1.25; return s_ + .013 * min(1, max(0, (d_ + BACK) / BACK)) * (q > -FWD) + d_, -.12 * d_ * d_, .0035 + 1.25 * (1 - math.cos(th)) * .75 + .004 * ease((q - .1) / .5), math.radians(-14) * d_ / .25 * .35, th
if VAR == 'cup':  # 次は入る
    HIT, ROLL = -.3, 2.3; TX, TY = HX - .012, HY - .054; dd = math.hypot(TX - BX, TY - BY); ux, uy = (TX - BX) / dd, (TY - BY) / dd  # 縁に着くまで転がり、あとは落ちる
    def at(t): k = min(1., max(0., (t - HIT) / ROLL)); s_ = (dd + .25) * (1 - (1 - k * .72) ** 2) / (1 - .28 ** 2); s_ = min(s_, dd); return s_, (BX + ux * s_, BY + uy * s_)
    t_in = next(i / 2000 for i in range(8000) if at(i / 2000)[0] >= dd - 1e-6); v_in = (at(t_in - .01)[0] - at(t_in - .03)[0]) / .02
    # 落ち方: 縁の角・旗竿・奥の壁・底に当たって弾む（進む向き a と高さ z の2次元、1万分の1秒きざみ）
    FALL, pa, pz, va, vz, sp_, th_ = [], 0., R, v_in, 0., v_in / R, 0.
    HITS = []
    for i in range(int((LEN - t_in + .2) * 1e4)):
        if i % 10 == 0: FALL.append((pa, pz, th_))
        vz -= 9.81e-4; pa += va * 1e-4; pz += vz * 1e-4; th_ += sp_ * 1e-4
        def hit(nx_, nz_, e__):
            global va, vz; vn = va * nx_ + vz * nz_
            if vn < 0:
                if vn < -.12: HITS.append((round(i * 1e-4 + t_in, 3), round(-vn, 2)))
                va -= (1 + e__ * (vn < -.05)) * vn * nx_; vz -= (1 + e__ * (vn < -.05)) * vn * nz_
        rr = math.hypot(pa, pz)
        if pz > 0 and pa > 0 and rr < R: hit(pa / rr, pz / rr, .1); pa, pz = pa / rr * R, pz / rr * R
        elif pa <= 0 and pz < R: pz = R; hit(0, 1, .1)
        if pa > .054 - .0062 - R and pz < .5 : pa = .054 - .0062 - R; hit(-1, 0, .35)
        if pz < 0 and pa < R + .002: pa = R + .002; hit(1, 0, .35)
        if pz < -.1075 + R: pz = -.1075 + R; hit(0, 1, .42); va *= .9995
    info['drop'] = t_in; info['hits'] = HITS[:14]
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
    def camera(t): k = t / LEN; return mix((.098, .006, .128), (-.012, -.022, .158), k), mix((-.001, .30, .080), (-.002, .30, .085), k), 38.5, .322, 5.6

# 木もれ日（球・カップ・スマホの周りは日なたのまま）と、手で持ったカメラのわずかなぶれ
SHADE = tree_shadow(*dict(line=(.40, [(BX, BY, .55), (HX, HY, .60)]), sky=(.38, [(HX, HY, 1.3)]), phone=(.40, [(0, .32, .22)]), cup=(.40, [(HX, HY, .40)]))[VAR])
HAND = dict(line=.9, sky=.55, phone=.6, cup=.7)[VAR]; wob = lambda t, s_: sum(a_ * math.sin(2 * math.pi * f_ * t + s_ * 1.7 + i * 2.1) for i, (a_, f_) in enumerate(((.55, .23), (.30, .57), (.12, 1.3), (.05, 2.9))))
def pose(t):
    loc, at_, fov, focus, fstop = camera(t); far = min(1., math.dist(loc, at_)); loc = Vector(loc) + Vector((wob(t, 1), wob(t, 2), wob(t, 3))) * .0030 * HAND * far; q_ = (Vector(at_) - loc).to_track_quat('-Z', 'Y') @ Euler([math.radians(.20 * HAND) * wob(t, s_) for s_ in (4, 5, 6)]).to_quaternion(); return loc, q_, fov, focus, fstop
CAMERA = {}; cam.rotation_mode = 'QUATERNION'; turn = START; s0 = last = None
if VAR in ('line', 'cup'): s0 = at(-1 / FPS)[0]
for f in range(0, F + 2):
    t = (f - 1) / FPS; loc, q_, fov, focus, _ = pose(t); cam.location, cam.rotation_quaternion = loc, q_
    for k in ('location', 'rotation_quaternion'): cam.keyframe_insert(k, frame=f)
    CAMERA[f] = dict(R=[list(v_) for v_ in q_.to_matrix().transposed()], C=list(loc), k=1 / math.tan(math.radians(fov) / 2), focus=focus, fstop=_)
    if VAR in ('line', 'cup'):
        s_, (x, y) = at(t); (x0, y0), (x1, y1) = at(t - .02)[1], at(t + .02)[1]; n_ = math.hypot(x1 - x0, y1 - y0); ax = (-(y1 - y0) / n_, (x1 - x0) / n_, 0) if n_ > 1e-6 else last or (-1, 0, 0); last = ax
        slip = .35 + .65 * min(1, max(0, t - HIT) / .35) if VAR == 'line' else 1  # 打った直後は、すべってから転がる
        turn = Quaternion(ax, (s_ - s0) * slip / R) @ turn; s0 = s_; ball.location = (*g(x, y)[:2], g(x, y)[2] + R + .0018); ball.rotation_quaternion = turn
        if VAR == 'cup' and t > t_in: a_, z_, th = FALL[min(len(FALL) - 1, int((t - t_in) * 1000))]; x, y = TX + ux * a_, TY + uy * a_; ball.location = (x, y, hz + .0018 + z_); ball.rotation_quaternion = Quaternion(ax, th) @ turn
        for k in ('location', 'rotation_quaternion'): ball.keyframe_insert(k, frame=f)
        info.setdefault('ball', {})[f] = [round(s_, 4), round(s_ / acc[-1], 4)] if VAR == 'line' else round(s_, 4)
    if VAR == 'line':
        d_, side, up, face, tilt = club(t); pt.location = g(BX - math.sin(aim) * d_ + math.cos(aim) * side, BY + math.cos(aim) * d_ + math.sin(aim) * side, up); pt.rotation_euler = (-tilt, 0, aim + face)
        for k in ('location', 'rotation_euler'): pt.keyframe_insert(k, frame=f)
if VAR == 'phone': ball.location = g(BX, BY, R + .0022); ball.rotation_quaternion = START
info['camera'] = CAMERA; os.makedirs(OUT + '/front', exist_ok=True); json.dump(info, open(OUT + '/info.json', 'w'))

exec(compile(render.split('fs=[int(FR)]')[0], 'hero-render', 'exec'))
span, _, step = FR.partition('/'); a_, b_ = ([int(v_) for v_ in span.split('-')] * 2)[:2]; fs = [f for f in range(a_, min(b_, F) + 1, int(step or 1))]
def go(path):
    if os.path.exists(path): return
    t = time.time(); r.filepath = path; bpy.ops.render.render(write_still=True); print('FRAME', os.path.basename(path), round(time.time() - t, 1), flush=True)
sc.view_settings.exposure = dict(line=.30, sky=.85, phone=.38, cup=.30)[VAR]; cy.use_animated_seed = True; cy.adaptive_threshold = .03; cy.max_bounces = 5; r.motion_blur_shutter = .5; r.use_simplify = False
def setup_at(f): sc.frame_set(f); cd.angle_y, cd.dof.focus_distance, cd.dof.aperture_fstop = math.radians(camera((f - 1) / FPS)[2]), *camera((f - 1) / FPS)[3:]; SHADE.default_value = f * .004; flag_at(f)
for f in fs:
    setup_at(f)
    if VAR == 'phone': im_.image.filepath = os.path.join(os.environ['SCREENS'], f'{f:04d}.png'); im_.image.reload()
    go(f'{OUT}/{f:04d}.png')
if VAR in ('line', 'sky'):  # 線より手前にある物（球・旗・旗竿）の形。線をその後ろに回すのに使う
    for o in sc.objects:
        if o.type == 'MESH' and o.data.name.split('.')[0] not in ('ball', 'pole', 'knob', 'flag') and not o.data.name.startswith('putter'): o.hide_render = True
    r.film_transparent = True; r.image_settings.color_mode = 'RGBA'; cy.samples = 16; cy.use_denoising = False
    for f in fs: setup_at(f); go(f'{OUT}/front/{f:04d}.png')
