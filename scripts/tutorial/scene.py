"""使い方の動画の、実写風の場面（芝に立つスマホ・芝に置いたカード・カップの寄り）。
芝・ボール・カップ・旗・光は scripts/hero/scene.py をそのまま使い、置く物とカメラだけを変える。
使い方: HERO_ASSETS=素材 [CARD=カード.png] blender -b -P scripts/tutorial/scene.py -- phone|card|cup 出力 [コマ|開始-終了] [質] [縮小%]"""
import os, sys, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
hero = open(os.path.join(HERE, '../hero/scene.py'), encoding='utf-8').read()
setup, render = hero.split('# ── 描画 ──')
CAMS = '''CAMS={
 'phone':dict(res=(1080,1920),fov=40,h=.0800,pitch=0,yaw=0,ball=(-.10,.60),hole=(.47,2.6),focus=.241),
 'card': dict(res=(1080,1920),fov=44,h=.40,pitch=-56,yaw=0,ball=(.075,.375),hole=(.9,3.4),focus=.49),
 'cup':  dict(res=(1080,1920),fov=38,h=.17,pitch=-15.5,yaw=0,ball=(-.13,.36),hole=(.03,.62),focus=.60),
}
'''
a, b = setup.index('CAMS={'), setup.index('C=CAMS[VAR]')
exec(compile(setup[:a] + CAMS + setup[b:], 'hero-setup', 'exec'))

def rounded(w, h, r, k=16):
    return [(sx * (w / 2 - r) + r * math.cos(t), sy * (h / 2 - r) + r * math.sin(t))
            for sx, sy, t0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))
            for t in [math.radians(t0 + 90 * i / k) for i in range(k + 1)]]

def slab(name, outline, depth, mt, loc, bevel=0):
    """正面（-y）を向いた板"""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in outline])
    g = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in g['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, depth, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mt); o = add(me, loc)
    if bevel:
        q = o.modifiers.new('b', 'BEVEL'); q.width = bevel; q.segments = 5; q.limit_method = 'ANGLE'; q.angle_limit = math.radians(50)
    for p_ in me.polygons: p_.use_smooth = len(p_.vertices) == 4
    return o

if VAR == 'phone':
    PW, PH_, D_ = .0716, .1476, .0079; Y0 = .241; CZ = PH_ / 2 - .0012
    metal = simple('metal', (.30, .29, .27), .32, Metallic=1.); glass = simple('glass', (.002, .002, .002), .05, Coat_Weight=1.)
    slab('body', rounded(PW, PH_, .0112), D_, metal, (0, Y0, CZ), .0014)
    slab('glass', rounded(PW - .0022, PH_ - .0022, .0102), .0006, glass, (0, Y0 - .0004, CZ), .0003)
    for x, z, l_ in ((PW / 2, .022, .019), (-PW / 2, .030, .011), (-PW / 2, .015, .011)): slab('key', rounded(.0012, l_, .0005), .003, metal, (x, Y0 + .0025, CZ + z), .0003)
    SW = PW - .0052; SH = SW * 844 / 390
    # 絵の中の画面の位置（左上が 0,0、右下が 1,1）。カメラは正面なので、割り算だけで出る
    fh = 2 * math.tan(math.radians(C['fov'] / 2)) * (Y0 - .0004); fw = fh * W_ / H_; dz_ = C['h'] - CZ
    json.dump(dict(x0=.5 - SW / 2 / fw, x1=.5 + SW / 2 / fw, y0=.5 + (dz_ - SH / 2) / fh, y1=.5 + (dz_ + SH / 2) / fh), open(os.path.splitext(OUT)[0] + '.json', 'w'))

if VAR == 'card':
    # 開いた 170×204mm のカード。まん中の折り目で少し浮く
    m, n, l = mat('paper'); p = n['Principled BSDF']; p.inputs['Roughness'].default_value = .75; p.inputs['Specular IOR Level'].default_value = .2
    im_ = n.new('ShaderNodeTexImage'); im_.image = bpy.data.images.load(os.environ['CARD']); l.new(im_.outputs[0], p.inputs['Base Color'])
    nx, ny = 40, 60; W, H = .170, .204; vs = []; uvs = []
    for j in range(ny + 1):
        for i_ in range(nx + 1):
            s_, t_ = i_ / nx, j / ny; y = (t_ - .5) * H
            vs.append(((s_ - .5) * W, y, .0065 + .0075 * math.exp(-abs(y) / .022) + .0016 * math.sin(s_ * 5 + 1) * abs(t_ - .5) * 2)); uvs.append((s_, t_))
    f = [(j * (nx + 1) + i_, j * (nx + 1) + i_ + 1, (j + 1) * (nx + 1) + i_ + 1, (j + 1) * (nx + 1) + i_) for j in range(ny) for i_ in range(nx)]
    me = mesh('card', vs, f, m, smooth=True); uv = me.uv_layers.new(name='uv'); uv.data.foreach_set('uv', [c for q in f for k in q for c in uvs[k]])
    card = add(me, (-.012, .262, 0)); card.rotation_euler = (0, 0, math.radians(5))
    # 鉛筆
    wood = simple('pencil', (.018, .085, .045), .35, Coat_Weight=.5); tip = simple('tip', (.62, .42, .24), .7); lead = simple('lead', (.03, .03, .03), .4)
    for nm, prof, mt in (('p1', [(.0001, 0), (.0036, 0), (.0036, .085)], wood), ('p2', [(.0036, .085), (.0010, .100)], tip), ('p3', [(.0010, .100), (.0001, .104)], lead)):
        o = lathe(nm, prof, mt, (.093, .165, .0085), 6 if nm == 'p1' else 24); o.rotation_euler = (math.radians(-90), 0, math.radians(9))
    # 印が浮いて見えないよう、カードの下の芝は寝かせる
    for o in sc.objects:
        if o.name.startswith('g') and o.type == 'MESH' and o.name != 'ground' and abs(o.location.x) < .15 and .11 < o.location.y < .42:
            s3 = o.scale.copy(); o.scale = (s3.x, s3.y, s3.z * .8)

if VAR == 'cup':
    # ころがって入る。動きは hero と同じ式で、寄りの距離に合わせて短くする
    T0, T_ROLL = .15, 1.9; D = math.hypot(TX - BX, TY - BY); V1 = .16
    V0 = (D - .5 * V1 * (T_ROLL - T_AC)) / (.5 * T_AC + .5 * (T_ROLL - T_AC)); DEC = (V0 - V1) / (T_ROLL - T_AC)
    pos_at = lambda s: (BX + (TX - BX) * min(1, max(0, s / D)), BY + (TY - BY) * min(1, max(0, s / D)))

exec(compile(render, 'hero-render', 'exec'))
