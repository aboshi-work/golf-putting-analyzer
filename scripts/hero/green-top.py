"""真上から見たグリーン（Blender / Cycles）。使い方: blender -b -P green-top.py -- 出力.png [サンプル] [一辺px]
記録・振り返り・分析の図の下地。カップは画面の中心（図の側で描くので、ここには無い）。"""
import bpy, sys, math, numpy as np
from mathutils import Vector
A=sys.argv[sys.argv.index('--')+1:]; OUT=A[0]; SPP=int(A[1]) if len(A)>1 else 48; PX=int(A[2]) if len(A)>2 else 1200
S=33.6  # 写る範囲（m）
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; rng=np.random.default_rng(7)

def edge(t):  # グリーンのふち（角度 → 半径 m）
    return 15.6+.75*np.sin(2*t+.6)+.55*np.sin(3*t+2.1)+.25*np.sin(5*t+.4)
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
BUNKERS=[(-15.2,11.8,4.0,2.3,.7),(15.6,-12.4,3.6,2.1,.6)]  # x, y, 長半径, 短半径, 向き
def bunker(x,y):
    m=np.full(np.shape(x),9.)
    for bx,by,a,b,r in BUNKERS:
        u=(x-bx)*math.cos(r)+(y-by)*math.sin(r); v=-(x-bx)*math.sin(r)+(y-by)*math.cos(r); t=np.arctan2(v/b,u/a)
        m=np.minimum(m,np.hypot(u/a,v/b)/(1+.10*np.sin(3*t+bx)+.06*np.sin(5*t)))
    return m
def height(x,y):
    d=np.hypot(x,y)-edge(np.arctan2(y,x))
    z=.16*np.sin(x*.21+.7)*np.cos(y*.17-.4)+.10*np.sin(x*.11-y*.26+1.2)
    z=z+.10*smooth(.6,2.6,d)+.22*smooth(1,5,d)*np.sin(x*.5+1)*np.cos(y*.45)
    b=bunker(x,y); return z-.75*(1-smooth(.55,1.0,b))+.16*np.exp(-((b-1.10)/.12)**2)

N=900; g=np.linspace(-S*.56,S*.56,N); X,Y=np.meshgrid(g,g); D=np.hypot(X,Y)-edge(np.arctan2(Y,X)); B=bunker(X,Y)
me=bpy.data.meshes.new('ground'); i=(np.arange((N-1)*N).reshape(N-1,N)[:,:-1]).ravel(); f=np.c_[i,i+1,i+N+1,i+N].astype(np.int32)
me.vertices.add(N*N); me.vertices.foreach_set('co',np.c_[X.ravel(),Y.ravel(),height(X,Y).ravel()].astype(np.float32).ravel())
me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,4,dtype=np.int32)); me.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
# R: グリーン 1 → カラー .5 → ラフ 0 ／ G: 砂
zone=np.where(D<0,1.,0)*0+ (1-smooth(-.06,.06,D))*.5+(1-smooth(1.0,1.2,D))*.5; sand=1-smooth(.95,1.0,B)
me.color_attributes.new('c','FLOAT_COLOR','POINT').data.foreach_set('color',np.c_[zone.ravel(),sand.ravel(),np.zeros(N*N),np.ones(N*N)].astype(np.float32).ravel()); me.update(calc_edges=True)
ground=bpy.data.objects.new('ground',me); sc.collection.objects.link(ground)

m=bpy.data.materials.new('turf'); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; p=n['Principled BSDF']; p.inputs['Roughness'].default_value=.85; p.inputs['Specular IOR Level'].default_value=.12
def node(t,**k):
    q=n.new(t); [setattr(q,a,b) for a,b in k.items()]; return q
def math_(op,a,b=0.):
    q=node('ShaderNodeMath',operation=op)
    for j,z in enumerate((a,b)):
        if isinstance(z,(int,float)): q.inputs[j].default_value=z
        else: l.new(z,q.inputs[j])
    return q.outputs[0]
def mix(f_,a,b):
    q=node('ShaderNodeMix',data_type='RGBA'); [l.new(z,q.inputs[j]) if not isinstance(z,(int,float,tuple)) else setattr(q.inputs[j],'default_value',z if not isinstance(z,tuple) else (*z,1)) for j,z in ((0,f_),(6,a),(7,b))]; return q.outputs[2]
def noise(scale,detail=5,rough=.6,stretch=None):
    q=node('ShaderNodeTexNoise'); q.inputs['Scale'].default_value=scale; q.inputs['Detail'].default_value=detail; q.inputs['Roughness'].default_value=rough
    src=geo.outputs['Position']
    if stretch: mp=node('ShaderNodeMapping'); mp.inputs['Scale'].default_value=stretch; mp.inputs['Rotation'].default_value=(0,0,ROT); l.new(src,mp.inputs[0]); src=mp.outputs[0]
    l.new(src,q.inputs['Vector']); return q.outputs[0]
geo=node('ShaderNodeNewGeometry'); ROT=math.radians(24)
vc=node('ShaderNodeVertexColor',layer_name='c'); sp=node('ShaderNodeSeparateColor'); l.new(vc.outputs[0],sp.inputs[0]); Z,SD=sp.outputs[0],sp.outputs[1]
# 刈り目: 向きを変えて2回刈った市松
xyz=node('ShaderNodeSeparateXYZ'); mp=node('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(0,0,ROT); l.new(geo.outputs['Position'],mp.inputs[0]); l.new(mp.outputs[0],xyz.inputs[0])
wob=math_('MULTIPLY',math_('SUBTRACT',noise(.5,2),.5),.22)
def stripe(c,w): return math_('ADD',math_('MULTIPLY',math_('MINIMUM',math_('MAXIMUM',math_('MULTIPLY',math_('SINE',math_('MULTIPLY',math_('ADD',c,wob),math.pi/w)),2.6),-1.),1.),.5),.5)
st=math_('ADD',math_('MULTIPLY',stripe(xyz.outputs[0],1.7),.84),math_('MULTIPLY',stripe(xyz.outputs[1],1.7),.16))
big=noise(.16,4); mid=noise(1.6,6,.65); fine=noise(26,8,.75); grain=noise(9,6,.7,(1,.18,1))
def lift(c,x,a,b):  # x(0〜1) で明るさを a〜b 倍
    v=node('ShaderNodeVectorMath',operation='SCALE'); l.new(c,v.inputs[0]); mr=node('ShaderNodeMapRange'); mr.inputs[1].default_value=.28; mr.inputs[2].default_value=.72; mr.inputs[3].default_value=a; mr.inputs[4].default_value=b; l.new(x,mr.inputs[0]); l.new(mr.outputs[0],v.inputs['Scale']); return v.outputs[0]
gr=mix(st,(.050,.094,.024),(.063,.115,.030)); gr=mix(math_('MULTIPLY',big,.55),gr,(.082,.120,.034)); gr=lift(gr,mid,.90,1.10); gr=lift(gr,grain,.93,1.07); gr=lift(gr,fine,.80,1.20)
co=lift(lift(mix(big,(.036,.070,.018),(.050,.086,.023)),mid,.8,1.2),fine,.65,1.35)
ro=lift(lift(lift(mix(big,(.030,.062,.014),(.070,.098,.026)),mid,.65,1.35),noise(5,8,.8),.62,1.38),fine,.55,1.5)
sa=lift(lift(mix(mid,(.50,.42,.29),(.60,.52,.38)),fine,.9,1.1),noise(7,3,.5,(1,.08,1)),.90,1.08)
zg=math_('MINIMUM',math_('MAXIMUM',math_('SUBTRACT',math_('MULTIPLY',Z,2.),1.),0),1.); zc=math_('MINIMUM',math_('MULTIPLY',Z,2.),1.)
l.new(mix(SD,mix(zg,mix(zc,ro,co),gr),sa),p.inputs['Base Color'])
bp=node('ShaderNodeBump'); bp.inputs['Distance'].default_value=.05; bp.inputs['Strength'].default_value=.6; l.new(math_('MULTIPLY',fine,math_('SUBTRACT',1.15,Z)),bp.inputs['Height']); l.new(bp.outputs[0],p.inputs['Normal']); me.materials.append(m)

# ラフの草むら: 低い株を散らして、ふちに本物の影を落とす
def tuft(k):
    r=np.random.default_rng(k); V=[];F=[]
    for q in range(46):
        a=r.uniform(0,6.28); o=r.normal(0,.07,2); h_=r.uniform(.05,.13); w=.010; dx,dy=math.cos(a),math.sin(a); L=r.uniform(.03,.10); j=len(V)
        V+=[(o[0]-dy*w,o[1]+dx*w,0),(o[0]+dy*w,o[1]-dx*w,0),(o[0]+dx*L,o[1]+dy*L,h_)]; F.append((j,j+1,j+2))
    q=bpy.data.meshes.new(f't{k}'); q.from_pydata(V,[],F); q.materials.append(TM[k%3]); return q
TM=[]
for c in ((.050,.092,.020),(.072,.112,.028),(.095,.120,.036)):
    t=bpy.data.materials.new('t'); t.use_nodes=True; t.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*c,1); t.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.8; TM.append(t)
T=[tuft(k) for k in range(9)]; P=rng.uniform(-S*.54,S*.54,(60000,2)); d=np.hypot(P[:,0],P[:,1])-edge(np.arctan2(P[:,1],P[:,0])); P=P[(d>1.25)&(bunker(P[:,0],P[:,1])>1.03)]; H=height(P[:,0],P[:,1])
for (x,y),z in zip(P,H):
    o=bpy.data.objects.new('g',T[rng.integers(9)]); o.location=(x,y,z-.01); o.rotation_euler=(0,0,rng.uniform(0,6.28)); s_=rng.uniform(.7,1.5); o.scale=(s_,s_,s_); sc.collection.objects.link(o)
print('tufts',len(P))
# 画面の外の木。影だけがラフとグリーンの端に落ちる
lm=TM[0]; L=bpy.data.meshes.new('leaf'); L.from_pydata([(-.16,-.10,0),(.16,-.10,.03),(.12,.12,0),(-.12,.12,.04)],[],[(0,1,2,3)]); L.materials.append(lm)
for tx,ty,R in ((-25,14,4.2),(-27,4,3.6),(-22.5,22,4.4),(-28,-8,3.8),(-13,26.5,3.6)):
    for q in range(2600):
        v=rng.normal(0,1,3); v/=np.linalg.norm(v); r_=R*rng.uniform(.45,1)*(1+.22*math.sin(v[0]*5+tx)*math.cos(v[1]*6))
        o=bpy.data.objects.new('l',L); o.location=(tx+v[0]*r_,ty+v[1]*r_,7.5+v[2]*r_*.8); o.rotation_euler=rng.uniform(0,6.28,3); s_=rng.uniform(.9,2.2); o.scale=(s_,s_,s_); sc.collection.objects.link(o)

w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.52,.68,.95,1); w.node_tree.nodes['Background'].inputs[1].default_value=.75
sl=bpy.data.lights.new('sun','SUN'); sl.energy=5.2; sl.angle=math.radians(.9); sl.color=(1,.90,.74); so=bpy.data.objects.new('sun',sl); sc.collection.objects.link(so)
so.rotation_euler=Vector((-math.cos(math.radians(36))*.90,math.cos(math.radians(36))*.44,math.sin(math.radians(36)))).to_track_quat('Z','Y').to_euler()
cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); sc.collection.objects.link(cam); sc.camera=cam; cd.type='ORTHO'; cd.ortho_scale=S; cam.location=(0,0,40); cd.clip_end=100
sc.render.engine='CYCLES'; pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices(); [setattr(d_,'use',d_.type=='METAL') for d_ in pr.devices]
cy=sc.cycles; cy.device='GPU'; cy.samples=SPP; cy.use_denoising=False; cy.max_bounces=4; r=sc.render; r.resolution_x=r.resolution_y=PX; r.filepath=OUT; r.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.2
bpy.ops.render.render(write_still=True); print('DONE')
