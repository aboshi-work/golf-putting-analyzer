"""ゴルフ場の場面（Blender / Cycles）。使い方: blender -b -P scene.py -- 構図 出力 [コマ|開始-終了] [サンプル] [縮小%]"""
import bpy, sys, os, math, numpy as np
from mathutils import Vector, Matrix, Euler, Quaternion
A=sys.argv[sys.argv.index('--')+1:]; VAR=A[0]; OUT=A[1]; FR=A[2] if len(A)>2 else '1'; SPP=int(A[3]) if len(A)>3 else 64; PCT=int(A[4]) if len(A)>4 else 50
HERE=os.path.dirname(os.path.abspath(__file__)); PH=os.environ.get('HERO_ASSETS',HERE)  # 素材の置き場所（README.md）
CAMS={ # res, 縦画角, カメラ高, 上下の向き, 横の向き, ボール位置, カップ位置
 'start':dict(res=(1080,2338),fov=50,h=.215,pitch=-5.6,yaw=0,ball=(-.045,.62),hole=(.13,2.6),focus=.95),
 'short':dict(res=(1080,1840),fov=51.5,h=.215,pitch=-3.4,yaw=0,ball=(-.045,.62),hole=(.13,2.6),focus=.95),
 'home': dict(res=(1080,1168),fov=37,h=.215,pitch=-4.4,yaw=0,ball=(.06,.80),hole=(.30,2.6),pole=.66),
 'wide': dict(res=(1920,1200),fov=38,h=.215,pitch=-4.6,yaw=0,ball=(-.10,.82),hole=(.48,2.6),pole=.66),
}
C=CAMS[VAR]; HX,HY=C['hole']; R=.02135
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; rng=np.random.default_rng(4)
def height(x,y):
    x=np.asarray(x,float);y=np.asarray(y,float)
    t=np.clip((y-1.0)/2.2,0,1); z=.115*t*t*(3-2*t)                      # カップへ向かってゆるい上り
    z=z+.010*np.sin(x*1.1+.5)*np.clip(y/3,0,1)+.018*x*np.clip(y/3,0,1.2)
    z=z+.035*np.exp(-((y-4.5-.25*np.sin(x*.9+.6))/.45)**2)-.05*np.clip(y-4.9,0,None)**1.4  # 奥のへりを少し盛り上げてから池へ下る
    return z
# ── 材質 ──
def mat(n): m=bpy.data.materials.new(n); m.use_nodes=True; return m,m.node_tree.nodes,m.node_tree.links
def hole_mask(m,n,l,shader):
    """カップの内側だけ透明にする"""
    out=n['Material Output']; g=n.new('ShaderNodeNewGeometry'); s=n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Position'],s.inputs[0])
    c=n.new('ShaderNodeCombineXYZ'); l.new(s.outputs[0],c.inputs[0]); l.new(s.outputs[1],c.inputs[1])
    d=n.new('ShaderNodeVectorMath'); d.operation='DISTANCE'; l.new(c.outputs[0],d.inputs[0]); d.inputs[1].default_value=(HX,HY,0)
    k=n.new('ShaderNodeMath'); k.operation='LESS_THAN'; l.new(d.outputs['Value'],k.inputs[0]); k.inputs[1].default_value=.054
    t=n.new('ShaderNodeBsdfTransparent'); x=n.new('ShaderNodeMixShader'); l.new(k.outputs[0],x.inputs[0]); l.new(shader,x.inputs[1]); l.new(t.outputs[0],x.inputs[2]); l.new(x.outputs[0],out.inputs[0])
def grass_mat(name,base,tip,trans,green=True,hole=True):
    """葉の色。c.r=根元から先、c.g・c.b=葉ごとの乱数。枯れ葉・刈り口・草の種類の違いによるまだらを混ぜる"""
    m,n,l=mat(name); p=n['Principled BSDF']; p.inputs['Roughness'].default_value=.58; p.inputs['Specular IOR Level'].default_value=.20
    def node(t,**k): q=n.new(t); [setattr(q,a,b) for a,b in k.items()]; return q
    def rmp(x,a,b,c,d): q=node('ShaderNodeMapRange'); l.new(x,q.inputs[0]); [setattr(q.inputs[i+1],'default_value',v) for i,v in enumerate((a,b,c,d))]; return q.outputs[0]
    def mul(a,b): q=node('ShaderNodeMath',operation='MULTIPLY'); l.new(a,q.inputs[0]); l.new(b,q.inputs[1]); return q.outputs[0]
    def mix(f,a,b):
        q=node('ShaderNodeMix',data_type='RGBA')
        for i,v in ((0,f),(6,a),(7,b)):
            if isinstance(v,tuple): q.inputs[i].default_value=(*v,1)
            else: l.new(v,q.inputs[i])
        return q.outputs[2]
    def noise(sc_,det): q=node('ShaderNodeTexNoise'); q.inputs['Scale'].default_value=sc_; q.inputs['Detail'].default_value=det; l.new(g.outputs['Position'],q.inputs['Vector']); return q.outputs[0]
    g=node('ShaderNodeNewGeometry'); a=node('ShaderNodeVertexColor',layer_name='c'); s=node('ShaderNodeSeparateColor'); l.new(a.outputs[0],s.inputs[0]); T_,R1,R2=s.outputs[:3]
    c=mix(R1,base,tip); patch_=rmp(noise(5.5,3),.52,.64,0,1); c=mix(mul(patch_,rmp(R2,0,1,.15,.75)),c,(.140,.182,.046) if green else (.13,.13,.045))  # 種類の違う草のかたまり
    c=mix(rmp(R2,.925,.935,0,1),c,(.200,.150,.070))  # 枯れ葉
    if green: c=mix(mul(rmp(T_,.86,1,0,.55),rmp(R1,.35,.5,0,1)),c,(.23,.22,.11))  # 刈り口は白っぽく乾く
    v=mul(mul(rmp(T_,0,.8,.45,1.12),rmp(noise(1.3,4),.3,.7,.84,1.16)),rmp(noise(38,2),.3,.7,.86,1.14)); q=node('ShaderNodeVectorMath',operation='SCALE'); l.new(c,q.inputs[0]); l.new(v,q.inputs['Scale']); c=q.outputs[0]; l.new(c,p.inputs['Base Color'])
    t=node('ShaderNodeBsdfTranslucent'); b=node('ShaderNodeVectorMath',operation='MULTIPLY'); l.new(c,b.inputs[0]); b.inputs[1].default_value=(1.45,1.35,.55); l.new(b.outputs[0],t.inputs[0])
    x=node('ShaderNodeMixShader'); x.inputs[0].default_value=trans; l.new(p.outputs[0],x.inputs[1]); l.new(t.outputs[0],x.inputs[2])
    if hole: hole_mask(m,n,l,x.outputs[0])
    else: l.new(x.outputs[0],n['Material Output'].inputs[0])
    return m
GREEN=((.046,.092,.020),(.108,.172,.042)); G=grass_mat('green',*GREEN,.34); LIP=grass_mat('lip',*GREEN,.34,hole=False); RG=grass_mat('rough',(.030,.052,.014),(.105,.140,.038),.40,False)
m,n,l=mat('soil'); n['Principled BSDF'].inputs['Base Color'].default_value=(.032,.048,.013,1); n['Principled BSDF'].inputs['Roughness'].default_value=1; hole_mask(m,n,l,n['Principled BSDF'].outputs[0]); SOIL=m
# ── 地面 ──
def mesh(name,v,f,mt=None,col=None,smooth=False):
    me=bpy.data.meshes.new(name); v=np.asarray(v,np.float32); f=np.asarray(f,np.int32); k=f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co',v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,k))
    if smooth: me.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    if col is not None: me.color_attributes.new('c','FLOAT_COLOR','POINT').data.foreach_set('color',np.c_[col,np.ones(len(v))].astype(np.float32).ravel())
    me.update(calc_edges=True)
    if mt: me.materials.append(mt)
    return me
def add(me,loc=(0,0,0)): o=bpy.data.objects.new(me.name,me); o.location=loc; sc.collection.objects.link(o); return o
xs=np.linspace(-9,9,260); ys=np.linspace(-1.5,14,260); X,Y=np.meshgrid(xs,ys); i=np.arange(259*260).reshape(259,260)[:,:259].ravel()
add(mesh('ground',np.c_[X.ravel(),Y.ravel(),height(X,Y).ravel()],np.c_[i,i+1,i+261,i+260],SOIL,smooth=True))
# ── 芝 ── 1本ずつの葉を敷き詰めたマットを作り、並べる
def patch(name,size,nb,w,h,lean,curl,mt,seed,cut=0.):
    """cut: 刈り機で先を切られた（先がとがらない）葉の割合"""
    r=np.random.default_rng(seed); p=r.uniform(-size*.53,size*.53,(nb,2)); hh=h*r.normal(1,.16,nb).clip(.5,1.45); ww=w*r.uniform(.6,1.3,nb); az=r.uniform(0,2*np.pi,nb); tw=r.normal(0,1.1,nb)
    d=np.c_[r.normal(0,.42,nb),r.normal(lean,.42,nb)]; V=[];cv=[]; rv=r.uniform(0,1,(nb,2)); blunt=r.uniform(0,1,nb)<cut; hh=np.where(blunt,np.minimum(hh,h*1.04),hh)
    for t,k,kb in ((0,.8,.8),(.45,1,1),(.8,.62,.92),(1,.10,.78)):
        s=np.c_[np.cos(az+tw*t),np.sin(az+tw*t)]; k=np.where(blunt,kb,k); off=d*(hh*(t+curl*t*t))[:,None]; z=hh*t*(1-.18*t*np.hypot(d[:,0],d[:,1]))
        for sg in (-1,1): V.append(np.c_[p+off+s*(sg*ww*k/2)[:,None],z]); cv.append(np.c_[np.full(nb,t),rv])
    V=np.stack(V,1).reshape(-1,3); cv=np.stack(cv,1).reshape(-1,3); b=np.arange(nb)[:,None]*8
    F=np.concatenate([b+np.array([q,q+1,q+3,q+2]) for q in (0,2,4)]); return mesh(name,V,F,mt,cv,True)
NV=5
near=[patch(f'n{k}',.1,11500,.00056,.0042,.24,.55,G,k,.7) for k in range(NV)]
mid=[patch(f'm{k}',.2,16000,.00095,.0048,.24,.55,G,20+k,.7) for k in range(NV)]
fringe=[patch(f'f{k}',.2,2600,.0024,.018,.3,.7,RG,40+k) for k in range(NV)]
rough=[patch(f'r{k}',.25,2600,.0026,.060,.25,1.3,RG,60+k) for k in range(NV)]
def lay(ps,size,test,flip=True,sc_=(1,1),step=None):
    cnt=0; step=step or size
    for y0 in np.arange(.12,9,step):
        half=min(8.5,max(.5,y0*math.tan(math.radians(HF/2+3))+.35))
        for x0 in np.arange(-math.ceil(half/.4)*.4+size/2,half,step):
            xx,yy=(x0,y0) if flip else (x0+rng.uniform(-.07,.07),y0+rng.uniform(-.07,.07))
            if not test(xx,yy): continue
            z=float(height(xx,yy)); e=.02; nrm=Vector((-(float(height(xx+e,yy))-z)/e,-(float(height(xx,yy+e))-z)/e,1)).normalized()
            o=bpy.data.objects.new('g',ps[rng.integers(len(ps))])
            # 刈り目: 帯ごとに葉の寝る向きが逆になる
            if not flip: sc_=(.35+.75*min(1,max(0,(yy-float(edge(xx)))/.35)),)*2 if step<.12 else sc_
            rot=(math.pi if int(math.floor((xx+50+1e-6)/.4))%2 else 0)+rng.normal(0,.02) if flip else rng.uniform(0,6.28)
            o.matrix_world=Matrix.LocRotScale(Vector((xx,yy,z)),Vector((0,0,1)).rotation_difference(nrm)@Quaternion((0,0,1),rot),Vector((1,1,rng.uniform(*sc_)))); sc.collection.objects.link(o); cnt+=1
    print('patches',cnt)
W_,H_=C['res']; HF=math.degrees(2*math.atan(math.tan(math.radians(C['fov']/2))*W_/H_))
edge=lambda x:4.35+.25*np.sin(x*.9+.6)-.02*x*x
lay(near,.1,lambda x,y:y<1.9); lay(mid,.2,lambda x,y:1.8<=y and y<edge(x)); lay(fringe,.2,lambda x,y:edge(x)-.12<=y<edge(x)+.4,False,(.5,1.1),.11); lay(rough,.25,lambda x,y:edge(x)+.25<=y<7,False,(.45,1.2),.16)
# ── カップと旗竿 ──
def simple(n_,c,r,**k):
    m,n,l=mat(n_); p=n['Principled BSDF']; p.inputs['Base Color'].default_value=(*c,1); p.inputs['Roughness'].default_value=r
    for a,b in k.items(): p.inputs[a.replace('_',' ')].default_value=b
    return m
def lathe(name,prof,mt,loc,seg=96):
    a=np.linspace(0,2*np.pi,seg,endpoint=False); v=[(r*np.cos(t),r*np.sin(t),z) for r,z in prof for t in a]; f=[(j*seg+i_,j*seg+(i_+1)%seg,(j+1)*seg+(i_+1)%seg,(j+1)*seg+i_) for j in range(len(prof)-1) for i_ in range(seg)]
    return add(mesh(name,v,f,mt,smooth=True),loc)
hz=float(height(HX,HY))
def cup_wall():
    """切り口: 根と土の壁。上のへりは刃で切ったままの荒さを残す"""
    sg,rg=360,26; r=np.random.default_rng(11); a=np.linspace(0,2*np.pi,sg,endpoint=False); z=np.linspace(.0016,-.0255,rg); q=r.normal(0,1,(rg,sg))
    for _ in range(3): q=(q+np.roll(q,1,1)+np.roll(q,-1,1)+np.roll(q,1,0)+np.roll(q,-1,0))/5
    rr=.0540+q*.0006; rr[0]+=.0004; zz=z[:,None]+q*.0004; i=np.arange((rg-1)*sg).reshape(rg-1,sg); j=np.roll(i,-1,1); m,n,l=mat('cut'); p=n['Principled BSDF']; p.inputs['Roughness'].default_value=.95
    g=n.new('ShaderNodeNewGeometry'); w=n.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=170; w.inputs['Detail'].default_value=9; l.new(g.outputs['Position'],w.inputs['Vector']); k=n.new('ShaderNodeValToRGB'); e=k.color_ramp.elements; e[0].position=.30; e[0].color=(.050,.034,.020,1); e[1].position=.72; e[1].color=(.185,.135,.082,1); l.new(w.outputs[0],k.inputs[0])
    sp=n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Position'],sp.inputs[0]); dz=n.new('ShaderNodeMapRange'); dz.inputs['From Min'].default_value=hz-.020; dz.inputs['From Max'].default_value=hz-.002; dz.inputs['To Min'].default_value=.22; l.new(sp.outputs['Z'],dz.inputs['Value'])  # 奥ほど湿って暗い
    mx=n.new('ShaderNodeVectorMath'); mx.operation='SCALE'; l.new(k.outputs[0],mx.inputs[0]); l.new(dz.outputs[0],mx.inputs['Scale']); l.new(mx.outputs[0],p.inputs['Base Color'])
    add(mesh('dirt',np.c_[(rr*np.cos(a)).ravel(),(rr*np.sin(a)).ravel(),zz.ravel()],np.stack([i,j,j+sg,i+sg],-1).reshape(-1,4),m,smooth=True),(HX,HY,hz))
def lip():
    """縁の芝。穴の側へ少し垂れる葉と、外へ倒れた葉"""
    r=np.random.default_rng(12); nb=3600; a=r.uniform(0,2*np.pi,nb); rad=.0540+np.abs(r.normal(0,.0016,nb))-.0002; out=np.c_[np.cos(a),np.sin(a)]; tan=np.c_[-out[:,1],out[:,0]]; d=out*r.normal(-.12,.42,nb)[:,None]+tan*r.normal(0,.42,nb)[:,None]; hh=.0040*r.normal(1,.2,nb).clip(.4,1.5); s=tan*np.cos(b:=r.uniform(0,3.14,nb))[:,None]+out*np.sin(b)[:,None]; V=[];cv=[]; rv=r.uniform(0,1,(nb,2))
    for t,k in ((0,.8),(.5,1),(1,.55)):
        for sg in (-1,1): V.append(np.c_[out*rad[:,None]+d*(hh*(t+.5*t*t))[:,None]+s*(sg*.00056*k/2),hh*t]); cv.append(np.c_[np.full(nb,t),rv])
    q=np.arange(nb)[:,None]*6; add(mesh('lip',np.stack(V,1).reshape(-1,3),np.concatenate([q+np.array([0,1,3,2]),q+np.array([2,3,5,4])]),LIP,np.stack(cv,1).reshape(-1,3),True),(HX,HY,hz))
cup_wall(); lip(); lathe('cup',[(.0541,-.0250),(.0520,-.0250),(.0516,-.0262),(.0516,-.105),(.0500,-.1075),(.012,-.1075),(.009,-.112),(.009,-.13)],simple('liner',(.78,.78,.75),.32,Coat_Weight=.25),(HX,HY,hz),128)
POLE=C.get('pole',.70); lathe('pole',[(.0001,-.12),(.0062,-.12),(.0056,POLE),(.0001,POLE+.003)],simple('pole',(.80,.79,.74),.34,Coat_Weight=.45,Coat_Roughness=.12),(HX,HY,hz),32); lathe('knob',[(.0001,POLE-.002),(.0085,POLE),(.0085,POLE+.010),(.0001,POLE+.015)],simple('knob',(.7,.7,.7),.3,Metallic=1.),(HX,HY,hz),32)
FPS=24; N=240
nu,nv=70,40; u,v=np.meshgrid(np.linspace(0,1,nu),np.linspace(0,1,nv)); FW,FH=.25,.17
def flag_sim():
    """布の計算。N コマで元に戻るように、終わりの30コマを始まりへ重ねる"""
    PRE,MIXN=90,30; o=add(mesh('cloth',np.c_[(u*FW).ravel(),np.zeros(nu*nv),(-v*FH).ravel()],np.c_[i_:=np.arange((nv-1)*nu).reshape(nv-1,nu)[:,:-1].ravel(),i_+1,i_+nu+1,i_+nu])); vg=o.vertex_groups.new(name='pin'); vg.add([k*nu for k in range(nv)],1,'REPLACE')
    c=o.modifiers.new('cloth','CLOTH'); q=c.settings; q.vertex_group_mass='pin'; q.quality=8; q.mass=.0009; q.air_damping=1; q.tension_stiffness=q.compression_stiffness=6; q.shear_stiffness=3; q.bending_stiffness=.004; q.tension_damping=q.compression_damping=2; q.bending_damping=.1; c.point_cache.frame_start=1; c.point_cache.frame_end=PRE+N+MIXN
    def field(t,s,**k): bpy.ops.object.effector_add(type=t); f=bpy.context.object; f.field.strength=s; [setattr(f.field,a,b) for a,b in k.items()]; return f
    f=field('WIND',WIND_ON,noise=1.5,seed=3); f.rotation_euler=(math.radians(90),0,math.radians(82)); g=field('TURBULENCE',WIND_ON*.55,size=.16,flow=.2,seed=5); g.field.use_global_coords=True; out=[]; sc.frame_start,sc.frame_end=1,PRE+N+MIXN
    for k in range(1,PRE+N+MIXN+1):
        sc.frame_set(k); g.location=(-.02*k,.004*k,0); f.field.strength=WIND_ON*(1+.35*math.sin(k*.043)+.2*math.sin(k*.11+1))
        if k>PRE: me=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); out.append(co.reshape(-1,3))
    for q in (o,f,g): bpy.data.objects.remove(q)
    out=np.stack(out); k=(lambda a:a*a*(3-2*a))(np.linspace(0,1,MIXN))[:,None,None]; out[:MIXN]=out[N:N+MIXN]*(1-k)+out[:MIXN]*k; out=out[:N]; out[...,0]+=.0058; sc.frame_set(1); return out
WIND_ON=float(os.environ.get('WIND','1')); FC=os.path.join(PH,f'flag-{WIND_ON:g}-{N}.npy')  # 布の計算は約20秒かかるので取っておく（計算の中身を変えたら消す）
if not os.path.exists(FC): np.save(FC,flag_sim())
FLAG=np.load(FC); flag_co=lambda fr:FLAG[int(fr)%N]
i=np.arange((nv-1)*nu).reshape(nv-1,nu)[:,:-1].ravel(); m,n,l=mat('flag'); p=n['Principled BSDF']; p.inputs['Base Color'].default_value=(.30,.014,.016,1); p.inputs['Roughness'].default_value=.62; p.inputs['Sheen Weight'].default_value=.3
t=n.new('ShaderNodeBsdfTranslucent'); t.inputs[0].default_value=(.55,.022,.016,1); x=n.new('ShaderNodeMixShader'); x.inputs[0].default_value=.34; l.new(p.outputs[0],x.inputs[1]); l.new(t.outputs[0],x.inputs[2]); l.new(x.outputs[0],n['Material Output'].inputs[0])
w=n.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=900; bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.12; bp.inputs['Distance'].default_value=.0006; l.new(w.outputs[0],bp.inputs['Height']); l.new(bp.outputs[0],p.inputs['Normal'])
flag=add(mesh('flag',flag_co(0),np.c_[i,i+1,i+nu+1,i+nu],m,smooth=True),(HX,HY,hz+POLE-.012)); flag.rotation_euler=(0,0,math.radians(14))
# ── ボール ── 362個のくぼみを本当の凹みで作る
import bmesh
bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1); base=[Vector(v_.co) for v_ in bm.verts]; tri=[[v_.index for v_ in f_.verts] for f_ in bm.faces]; bm.free()
bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=8,radius=1); bco=np.array([v_.co[:] for v_ in bm.verts]); bf=np.array([[v_.index for v_ in f_.verts] for f_ in bm.faces]); bm.free()
bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1); ico=np.array([v_.co[:] for v_ in bm.verts]); it=np.array([[v_.index for v_ in f_.verts] for f_ in bm.faces]); bm.free()
fq=6 if len(ico)==12 else 3; pts=[]
for a,b,c in it:
    for i_ in range(fq+1):
        for j_ in range(fq+1-i_): q=(ico[a]*i_+ico[b]*j_+ico[c]*(fq-i_-j_)); pts.append(q/np.linalg.norm(q))
pts=np.unique(np.round(pts,5),axis=0); print('dimples',len(pts),'verts',len(bco))
from mathutils.kdtree import KDTree
kd=KDTree(len(pts)); [kd.insert(Vector(q),k) for k,q in enumerate(pts)]; kd.balance(); dist=np.array([kd.find(Vector(q))[2] for q in bco]); rd=.0905 if len(pts)>300 else .1
e=np.clip(dist/rd,0,1); dep=.0135*(1-e**2)**1.0*(1/(1+np.exp((e-.93)*40))); co=bco*(1-dep)[:,None]*R
m,n,l=mat('ball'); p=n['Principled BSDF']; p.inputs['Base Color'].default_value=(.86,.87,.86,1); p.inputs['Roughness'].default_value=.24; p.inputs['Coat Weight'].default_value=.7; p.inputs['Coat Roughness'].default_value=.06; p.inputs['Subsurface Weight'].default_value=.12; p.inputs['Subsurface Scale'].default_value=.002; p.inputs['Subsurface Radius'].default_value=(1,.95,.85)
tc=n.new('ShaderNodeTexCoord'); s=n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'],s.inputs[0]); def_=lambda op,a,b:(lambda q:(setattr(q,'operation',op),l.new(a,q.inputs[0]) if not isinstance(a,(int,float)) else setattr(q.inputs[0],'default_value',a),l.new(b,q.inputs[1]) if not isinstance(b,(int,float)) else setattr(q.inputs[1],'default_value',b),q.outputs[0])[-1])(n.new('ShaderNodeMath'))
ln=def_('MULTIPLY',def_('LESS_THAN',def_('ABSOLUTE',s.outputs[0],0),.0007),def_('GREATER_THAN',s.outputs[2],.004)); mx=n.new('ShaderNodeMix'); mx.data_type='RGBA'; l.new(ln,mx.inputs[0]); mx.inputs[6].default_value=(.86,.87,.86,1); mx.inputs[7].default_value=(.012,.07,.035,1); l.new(mx.outputs[2],p.inputs['Base Color'])
ball=add(mesh('ball',co,bf,m,smooth=True)); ball.rotation_mode='QUATERNION'
# 動き: 1.4秒止まっている → 転がる → カップイン → 旗だけ（最後に、止まっているボールの絵へゆっくり重ねてつなぐ）
BX,BY=C['ball']; T0,T_AC,T_ROLL,T_DROP=1.4,.35,5.0,.5
TX,TY=HX-.010,HY-.031  # 旗竿の手前に当たって落ちる
D=math.hypot(TX-BX,TY-BY); V1=.13; V0=(D+V1*0-.5*V1*(T_ROLL-T_AC))/(.5*T_AC+.5*(T_ROLL-T_AC)); DEC=(V0-V1)/(T_ROLL-T_AC)
def pos_at(s):
    k=min(1,max(0,s/D)); off=.05*math.sin(math.pi*k)
    return BX+(TX-BX)*k-off,BY+(TY-BY)*k
def ball_state(t):
    t-=T0
    if t<=0: return 0,0,True
    if t<=T_AC: return .5*V0/T_AC*t*t,0,True
    if t<=T_ROLL: u_=t-T_AC; return .5*V0*T_AC+V0*u_-.5*DEC*u_*u_,0,True
    q=(t-T_ROLL)/T_DROP
    return D+min(.003,.02*q),min(.075,.105*q*q+.01*q),q<3
def set_frame(f,force=False):
    t=((f-1)%N)/FPS; s_,dz,vis=ball_state(t); x,y=pos_at(min(s_,D)); dx,dy=(TX-BX)/D,(TY-BY)/D
    if s_>D: x+=dx*(s_-D); y+=dy*(s_-D)
    ball.location=(x,y,float(height(x,y))+R+.0022-dz); ball.rotation_quaternion=Quaternion((-dy,dx,0),s_/R)@Euler((math.radians(38),math.radians(-24),0)).to_quaternion()
    ball.hide_render=not vis
    for k in ('location','rotation_quaternion'): ball.keyframe_insert(k,frame=f)
    ball.keyframe_insert('hide_render',frame=f)
# ── 光と背景 ──
wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; n=wd.node_tree.nodes; l=wd.node_tree.links; bg=n['Background']; YAW=72+C['yaw']; ph=math.radians(-90-YAW)
tc=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(0,0,ph); l.new(tc.outputs['Generated'],mp.inputs[0]); ev=n.new('ShaderNodeTexEnvironment'); ev.image=bpy.data.images.load(os.path.join(PH,'limpopo_golf_course_4k.hdr')); l.new(mp.outputs[0],ev.inputs[0]); bg.inputs[1].default_value=1
def M(op,a,b=0.):
    q=n.new('ShaderNodeMath'); q.operation=op
    for k,z in enumerate((a,b)):
        if isinstance(z,(int,float)): q.inputs[k].default_value=z
        else: l.new(z,q.inputs[k])
    return q.outputs[0]
s=n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Generated'],s.inputs[0]); lon=M('ARCTAN2',s.outputs[0],s.outputs[1]); lat=M('ARCSINE',s.outputs[2])
ZOOM,LIFT,PAN=float(os.environ.get('ZOOM','1.35')),math.radians(float(os.environ.get('LIFT','5.5'))),math.radians(float(os.environ.get('PAN','-31')))
lon=M('ADD',M('DIVIDE',lon,ZOOM),math.radians(YAW)+PAN); lat=M('DIVIDE',M('SUBTRACT',lat,LIFT),ZOOM)
# 木と水面を、風でわずかに揺らす（SWAY.default_value を時刻で進める）
wn=n.new('ShaderNodeTexNoise'); wn.noise_dimensions='4D'; wn.inputs['Scale'].default_value=85; wn.inputs['Detail'].default_value=2; l.new(tc.outputs['Generated'],wn.inputs['Vector']); SWAY=wn.inputs['W']; ws=n.new('ShaderNodeSeparateColor'); l.new(wn.outputs['Color'],ws.inputs[0]); lon=M('ADD',lon,M('MULTIPLY',M('SUBTRACT',ws.outputs[0],.5),.0028)); lat=M('ADD',lat,M('MULTIPLY',M('SUBTRACT',ws.outputs[1],.5),.0016))
uu=M('ADD',M('DIVIDE',lon,2*math.pi),.5); vv=M('ADD',M('DIVIDE',lat,math.pi),.5)  # 全体での位置
uu=M('DIVIDE',M('SUBTRACT',uu,8738/16384),5462/16384); vv=M('DIVIDE',M('SUBTRACT',vv,1-(3641+4324)/8192),4324/8192)
cb=n.new('ShaderNodeCombineXYZ'); l.new(uu,cb.inputs[0]); l.new(vv,cb.inputs[1]); im=n.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(os.path.join(PH,'back.exr')); im.extension='EXTEND'; l.new(cb.outputs[0],im.inputs[0])
lp=n.new('ShaderNodeLightPath'); mx=n.new('ShaderNodeMix'); mx.data_type='RGBA'; l.new(lp.outputs['Is Camera Ray'],mx.inputs[0]); l.new(ev.outputs[0],mx.inputs[6]); wm=n.new('ShaderNodeVectorMath'); wm.operation='MULTIPLY'; l.new(im.outputs[0],wm.inputs[0]); wm.inputs[1].default_value=(1.08,1.0,.86); l.new(wm.outputs[0],mx.inputs[7]); l.new(mx.outputs[2],bg.inputs[0])
# 薄曇りの太陽を少し補い、影をはっきりさせる（写真の太陽と同じ向き: 正面から左へ約36度、高さ約28度）
sl=bpy.data.lights.new('sun','SUN'); sl.energy=float(os.environ.get('SUN','4.2')); sl.angle=math.radians(.75); sl.color=(1,.87,.68); so=bpy.data.objects.new('sun',sl); sc.collection.objects.link(so)
az=math.radians(-(YAW-35.5)); el=math.radians(29); dv=Vector((math.sin(az)*math.cos(el),math.cos(az)*math.cos(el),math.sin(el))); so.rotation_euler=dv.to_track_quat('Z','Y').to_euler()
def tree_shadow(amount,fade=None,z=6.):
    """画面の外の木の影（木もれ日）。影だけを落とす板。amount=影の広さ（0〜1）、fade=(x,y,半径) は必ず日なたにする所"""
    m,n,l=mat('leaves'); g=n.new('ShaderNodeNewGeometry'); k=z/dv.z; a=n.new('ShaderNodeVectorMath'); a.operation='SUBTRACT'; l.new(g.outputs['Position'],a.inputs[0]); a.inputs[1].default_value=(dv.x*k,dv.y*k,z); G_=a.outputs[0]
    def nz(sc_,det): q=n.new('ShaderNodeTexNoise'); q.noise_dimensions='4D'; q.inputs['Scale'].default_value=sc_; q.inputs['Detail'].default_value=det; l.new(G_,q.inputs['Vector']); return q
    def rmp(x,a_,b_,c_=0.,d_=1.): q=n.new('ShaderNodeMapRange'); l.new(x,q.inputs[0]); [setattr(q.inputs[i_+1],'default_value',v_) for i_,v_ in enumerate((a_,b_,c_,d_))]; return q.outputs[0]
    def mm(op,x,y): q=n.new('ShaderNodeMath'); q.operation=op; l.new(x,q.inputs[0]); l.new(y,q.inputs[1]); return q.outputs[0]
    big,leaf=nz(.62,1),nz(7.5,4); f=mm('MULTIPLY',rmp(big.outputs[0],.62-.3*amount,.74-.3*amount),rmp(leaf.outputs[0],.40,.50))
    for x_,y_,r_ in fade or []: d=n.new('ShaderNodeVectorMath'); d.operation='DISTANCE'; l.new(G_,d.inputs[0]); d.inputs[1].default_value=(x_,y_,0); f=mm('MULTIPLY',f,rmp(d.outputs['Value'],r_,r_*1.7))
    t=n.new('ShaderNodeBsdfTransparent'); b=n.new('ShaderNodeBsdfDiffuse'); b.inputs[0].default_value=(0,0,0,1); x=n.new('ShaderNodeMixShader'); l.new(f,x.inputs[0]); l.new(t.outputs[0],x.inputs[1]); l.new(b.outputs[0],x.inputs[2]); l.new(x.outputs[0],n['Material Output'].inputs[0])
    o=add(mesh('leaves',[(-14,-6,0),(14,-6,0),(14,22,0),(-14,22,0)],[(0,1,2,3)],m),(0,0,z)); o.visible_camera=o.visible_diffuse=o.visible_glossy=o.visible_transmission=False; return leaf.inputs['W']
# ── カメラ ──
cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); sc.collection.objects.link(cam); sc.camera=cam; cd.sensor_fit='VERTICAL'; cd.angle_y=math.radians(C['fov']); cam.location=(0,0,C['h']); cam.rotation_euler=(math.radians(90+C['pitch']),0,0); cd.clip_start=.01
cd.dof.use_dof=True; cd.dof.focus_distance=C.get('focus',1.05); cd.dof.aperture_fstop=float(os.environ.get('FSTOP','10')); 
# ── 描画 ──
sc.render.engine='CYCLES'; pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices(); [setattr(d,'use',d.type=='METAL') for d in pr.devices]; cy=sc.cycles; cy.device='GPU'
cy.samples=SPP; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.012; cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.denoising_input_passes='RGB_ALBEDO_NORMAL'; cy.max_bounces=7; cy.transparent_max_bounces=96; cy.sample_clamp_indirect=6; cy.seed=1; cy.use_animated_seed=False
r=sc.render; r.resolution_x,r.resolution_y=C['res']; r.resolution_percentage=PCT; r.use_persistent_data=True; r.use_motion_blur=True; r.motion_blur_shutter=.3; r.fps=FPS; r.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - '+os.environ.get('LOOK','Medium High Contrast'); sc.view_settings.exposure=float(os.environ.get('EXP','0'))
import time
from bpy_extras.object_utils import world_to_camera_view as wcv
def box(ps,l=0,t=0,rr=0,b=0):
    q=[wcv(sc,cam,Vector(p_)) for p_ in ps]; xs_=[a.x for a in q]; ys_=[a.y for a in q]; w=1/W_; h=1/H_
    return (max(0,min(xs_)-l*w),max(0,min(ys_)-b*h),min(1,max(xs_)+rr*w),min(1,max(ys_)+t*h))
def shot(path,bx=None,spp=SPP):
    t=time.time(); r.use_border=bx is not None; r.use_crop_to_border=False; cy.samples=spp
    if bx: r.border_min_x,r.border_min_y,r.border_max_x,r.border_max_y=bx
    r.filepath=path; bpy.ops.render.render(write_still=True); print('DONE',os.path.basename(path),round(time.time()-t,1),flush=True)
def flag_at(f):
    SWAY.default_value=f*.03
    flag.data.vertices.foreach_set('co',flag_co(f-1).ravel()); flag.data.update()
if FR.startswith('tiles'):  # tiles:開始-終了 … 動く部分だけ。plate … 動かない景色
    import json; a,b=map(int,FR.split(':')[1].split('-')); os.makedirs(OUT,exist_ok=True)
    for f in range(1,N+1): set_frame(f)
    bpy.context.view_layer.update(); mw=flag.matrix_world.copy(); fp=[mw@Vector(p_) for f in range(1,N+1,2) for p_ in flag_co(f-1).reshape(nv,nu,3)[[0,nv//2,-1]][:,::6].reshape(-1,3)]+[mw@Vector(p_) for f in range(1,N+1,2) for p_ in flag_co(f-1).reshape(nv,nu,3)[:,-1][::6]]; fb=box(fp,14,14,14,14); meta={}
    ONLY=os.environ.get('ONLY')  # ONLY=ball … ボールだけ描き直す
    if a==1 and not ONLY: ball.animation_data.action.name; ball.location.z-=5; ball.hide_render=True; ba=ball.animation_data.action; ball.animation_data.action=None; ball.location=(0,-5,-5); ball.hide_render=True; flag.hide_render=True; shot(f'{OUT}/plate.png',None,320); flag.hide_render=False; ball.animation_data.action=ba
    rest=int(T0*FPS)+1; end=int((T0+T_ROLL+T_DROP*3)*FPS)+2
    for f in range(a,b+1):
        flag_at(f); sc.frame_set(f); ONLY or shot(f'{OUT}/f{f:04d}.png',fb); m_={'flag':fb}
        if (f==1) or (rest<f<=end):
            g=[pos_at(min(ball_state(max(0,(q-1)/FPS))[0],D)) for q in (f-.5,f,f+.5)]; P=[]
            for x_,y_ in g:
                z_=float(height(x_,y_)); P+=[(x_-R,y_,z_-.004),(x_+R,y_,z_+2*R+.004),(x_+.10,y_-.075,z_),(x_-.01,y_-.075,z_)]
            m_['ball']=box(P,14,12,14,12); shot(f'{OUT}/b{f:04d}.png',m_['ball'])
        meta[f]=m_; json.dump(meta,open(f'{OUT}/meta_{a}.json','w'))
    sys.exit()
fs=[int(FR)] if '-' not in FR else list(range(int(FR.split('-')[0]),int(FR.split('-')[1])+1))
for f in sorted({max(1,min(N,g)) for f in fs for g in (f-1,f,f+1)}): set_frame(f)
for f in fs:
    t=time.time(); flag_at(f); sc.frame_set(f); r.filepath=OUT if len(fs)==1 else f'{OUT}{f:04d}.png'; bpy.ops.render.render(write_still=True); print('FRAME',f,round(time.time()-t,1),flush=True)
