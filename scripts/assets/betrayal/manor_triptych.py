"""Rebuild the opening kit. Blender 4.4 -b --factory-startup -P scripts/assets/betrayal/manor_triptych.py"""
import bpy, bmesh, random, numpy as np
from math import pi, sin, cos, tau, sqrt
from mathutils import Vector
from pathlib import Path

if not bpy.app.background:
    raise RuntimeError('Use a new background process')
bpy.ops.wm.read_factory_settings(use_empty=True)
root = Path(__file__).resolve().parents[3]
random.seed(41)
rng = np.random.default_rng(203)
# Layered, periodic fibres and vessel pores. One linear ORM and one tangent space map.
def noise(w, h, size=512):
    a = rng.random((h,w)).astype('f')
    x,y = np.meshgrid(np.arange(size)*w/size,np.arange(size)*h/size)
    i,j = x.astype(int), y.astype(int)
    u,v=x-i,y-j
    return ((1-u)*a[j,i]+u*a[j,(i+1)%w])*(1-v)+((1-u)*a[(j+1)%h,i]+u*a[(j+1)%h,(i+1)%w])*v

def bitmap(name, channels, linear=True):
    img=bpy.data.images.new(name,width=512,height=512,alpha=False)
    if linear: img.colorspace_settings.name='Non-Color'
    img.pixels.foreach_set(np.stack([*channels,np.ones((512,512))],-1).clip(0,1).astype('f').ravel())
    img.pack()
    return img

Y,X=np.mgrid[:512,:512]
wave=noise(5,6)
bands=np.sin(.33*Y+wave*19+noise(8,22)*2)
tone=.48+.25*noise(4,82)+.18*noise(24,330)+.19*noise(4,9)+.06*bands-.21*(noise(64,440)>.80)
oakmap=bitmap('Fumed oak',[tone,tone*.929,tone*.842],False)
du,dv=np.gradient(tone)
norm=bitmap('Open pores',[.5-dv*.98,.5-du*.98,.99+du*0])
rough=np.clip(.37+.38*noise(7,12)+(.78-tone)*1.4,.22,.95)
orm=bitmap('Wax and wear',[tone,rough,tone*0])
mats=[]
def material(name,col,rough=.59,metal=0,wood=False,glow=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    n=m.node_tree.nodes
    link=m.node_tree.links.new
    bs=next(o for o in n if o.type=='BSDF_PRINCIPLED')
    m.diffuse_color=(*col,1)
    bs.inputs['Base Color'].default_value=(*col,1)
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    if wood:
        def texture(img,y):
            t=n.new('ShaderNodeTexImage');t.image=img;t.location=(-890,y)
            return t.outputs[0]
        mix=n.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
        mix.inputs[2].default_value=(*col,1);mix.location=(-470,380)
        link(texture(oakmap,480),mix.inputs[1]);link(mix.outputs[0],bs.inputs['Base Color'])
        normal=n.new('ShaderNodeNormalMap');normal.location=(-510,-290)
        link(texture(norm,-280),normal.inputs[1]);link(normal.outputs[0],bs.inputs['Normal'])
        sep=n.new('ShaderNodeSeparateColor');sep.location=(-480,60)
        link(texture(orm,90),sep.inputs[0]);link(sep.outputs[1],bs.inputs['Roughness'])
    if glow:
        bs.inputs['Emission Color'].default_value=(*col,1)
        bs.inputs['Emission Strength'].default_value=glow
    mats.append(m)
    return len(mats)-1

walnut=material('Walnut',(.27,.113,.053),wood=True)
dark=material('Jacobean',(.083,.038,.023),wood=True)
honey=material('Polished nosing',(.49,.219,.088),wood=True)
brass=material('Antique brass',(.58,.318,.099),.36,.69)
iron=material('Forged iron',(.038,.045,.043),.47,.63)
jade=material('Sage plaster',(.173,.215,.177),.92)
# Repeating botanical damask, with mottled paper and faded ink.
u=(X+32*(Y//128))%64-32
v=Y%128-64
ink=np.exp(-((np.abs(u)-14-9*np.cos(v*.099))**2)/4)
for sign in [-1,1]:
    for t in [-36,-14,8,30]:
        ink+=np.exp(-((u*sign-9-(v-t)*.53)**2/16+(v-t)**2/61))
aging=(.55+.17*noise(5,6)+.13*noise(38,47)+.12*noise(470,500))*(1-.38*ink.clip(0,1))
paper_map=bitmap("Faded sage damask",[aging*.55,aging*.693,aging*.562],False)
mat=mats[jade]
tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=paper_map;tex.location=(-650,250)
mat.node_tree.links.new(tex.outputs[0],next(o for o in mat.node_tree.nodes if o.type=='BSDF_PRINCIPLED').inputs['Base Color'])
wine=material('Oxblood leather',(.19,.028,.017),.51)
paper=material('Vellum',(.69,.56,.35),.91)
glass=material('Moon glass',(.173,.447,.55),.28,0,.84)
flame=material('Fireglass',(1,.48,.118),.35,0,3)
sage=material('Bookcloth',(.05,.122,.106),.87)

verts=[];faces=[];indices=[];parts={}
def poly(points,m):
    faces.append(tuple(points));indices.append(m)
def loft(sections,m):
    n=len(sections[0]);a=len(verts)
    for j,section in enumerate(sections):
        verts.extend((x,-z,h) for x,z,h in section)
        if j:
            for i in range(n):
                p=a+(j-1)*n+i;b=a+(j-1)*n+(i+1)%n
                poly((p,b,b+n,p+n),m)
    poly(range(a,a+n),m);poly(reversed(range(len(verts)-n,len(verts))),m)
def box(x,z,h,w,d,t,m=walnut,angle=0):
    loft([[(x+u*cos(angle)-v*sin(angle),z+v*cos(angle)+u*sin(angle),y)
          for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]] for y in (h-t/2,h+t/2)],m)
def lathe(x,z,h,path,m,n=12):
    loft([[(x+r*cos(tau*i/n),z+r*sin(tau*i/n),h+y) for i in range(n)] for y,r in path],m)
def wire(path,r,m,n=7):
    rings=[]
    for i,p in enumerate(path):
        t=(Vector(path[min(i+1,len(path)-1)])-Vector(path[max(i-1,0)])).normalized()
        u=t.cross(Vector((0,0,1)) if abs(t.z)<.92 else Vector((1,0,0))).normalized()
        v=t.cross(u)
        rings.append([Vector(p)+r*(u*cos(tau*j/n)+v*sin(tau*j/n)) for j in range(n)])
    loft(rings,m)
def frame(x,z,h,w,t,m,r=.046):
    for s in [-1,1]:
        box(x+s*w/2,z,h,r,r,t,m);box(x,z,h+s*t/2,w+r,r,r,m)
def finish(name,bevel=0):
    me=bpy.data.meshes.new(name)
    me.from_pydata(verts,[],faces)
    used=sorted(set(indices))
    for i in used: me.materials.append(mats[i])
    for f,i in zip(me.polygons,indices):f.material_index=used.index(i)
    bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(me);bm.free();me.update()
    uv=me.uv_layers.new(name='Grain')
    for f in me.polygons:
        a=max(range(3),key=lambda i:abs(f.normal[i]))
        b,c=[i for i in range(3) if i!=a]
        if a!=2 and max(me.vertices[i].co.z for i in f.vertices)-min(me.vertices[i].co.z for i in f.vertices)>.4:b,c=c,b
        for i in f.loop_indices:
            v=me.vertices[me.loops[i].vertex_index].co
            uv.data[i].uv=(v[b]*.41,v[c]*.87)
    o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);parts[name]=o
    if bevel:
        mod=o.modifiers.new('Edge catch','BEVEL');mod.width=bevel;mod.segments=2;mod.use_clamp_overlap=False;mod.harden_normals=True
    verts.clear();faces.clear();indices.clear()

# Modular bay. Local +depth faces the interior.
def panel(x,w):
    box(x,0,2.08,w,.34,4.16,dark)
    box(x,.175,2.49,w,.035,2.65,jade)
    for y,t,d,m in [(.11,.22,.49,dark),(.27,.066,.445,walnut),(1.12,.11,.46,walnut),(1.2,.04,.52,honey),(1.26,.035,.48,brass),(3.85,.14,.44,walnut),(3.975,.105,.54,dark),(4.09,.13,.609,walnut),(4.177,.041,.62,honey)]:
        box(x,0,y,w,d,t,m)
    for i in range(round(w/.6)):
        px=x-w/2+(i+.5)*.6
        box(px,.189,.68,.466,.043,.647,walnut)
        frame(px,.218,.68,.49,.69,dark,.05)
        frame(px,.239,.68,.413,.597,honey,.018)
    for i in range(round(w/1.2)):
        px=x-w/2+(i+.5)*1.2
        frame(px,.212,2.537,1.07,2.32,walnut,.037)
        frame(px,.218,2.537,.99,2.24,brass,.013)
    for s in [-1,1]:
        px=x+s*(w/2-.076)
        box(px,.187,2,.142,.134,3.83,dark)
        for h in [.3,1.25,3.69,3.78]:box(px,.21,h,.194,.163,.058,walnut)

panel(0,7.2);finish('SolidBay',.005)
for s in [-1,1]: panel(s*2.4,2.4)
box(0,0,3.6,2.4,.31,1.17,dark)
for s in [-1,1]:
    box(s*1.244,0,1.57,.174,.57,3.14,walnut)
    for j in range(3):box(s*(1.19+.049*j),.302,1.56,.024,.045,3.1,honey)
    for h in [.16,2.98,3.14]:box(s*1.24,0,h,.28,.643,.112,dark)
for h,w,t,d,m in [(3.12,2.98,.119,.63,walnut),(3.24,3.06,.062,.74,honey),(3.95,2.55,.22,.54,walnut),(4.12,2.47,.154,.64,wine)]:
    box(0,0,h,w,d,t,m)
for i in range(-6,7):box(i*.186,.18,3.532,.153,.041,.454,glass if i%3 else sage)
for h in [3.29,3.785]:box(0,.24,h,2.46,.086,.068,brass)
for s in [-1,1]:box(s*1.19,0,4.2,.066,.63,.041,brass)
finish('DoorBay',.006)
for s in [-1,1]:
    x=s*.584
    box(x,0,1.49,1.164,.139,2.98,walnut)
    for face in [-1,1]:
        for h,t in [(.61,.81),(1.29,.255),(2.126,1.121)]:
            box(x,face*.079,h,.854,.04,t,wine)
            frame(x,face*.098,h,.931,t+.064,dark,.072)
            frame(x,face*.123,h,.849,t,honey,.034)
            frame(x,face*.128,h,.746,t-.091,brass,.013)
        box(s*1.037,face*.116,1.31,.104,.052,.377,brass)
        wire([(s*1.037,face*.11,1.35),(s*1.037,face*.233,1.35)],.055,brass,12)
    finish('LeafLeft' if s==1 else 'LeafRight',.005)

for s in [-1,1]:
    panel(s*2.4,2.4)
    box(1.216*s,0,2,.14,.526,4,walnut)
box(0,0,.49,2.4,.35,.98,dark)
box(0,0,.97,2.71,.83,.116,honey)
box(0,0,3.94,2.4,.45,.413,dark)
for i in range(-3,4):
    x=i*.34
    h=1.62+sqrt(1.23**2-x*x)
    box(x,0,1+h/2,.332,.096,h,glass)
    box(x-.17,.07,2.34,.031,.12,2.7,iron)
    for j in range(5):
        y=1.24+j*.433
        wire([(x-.163,.12,y),(x,.12,y+.206),(x+.163,.12,y)],.013,iron)
        wire([(x-.163,.12,y),(x,.12,y-.206),(x+.163,.12,y)],.013,iron)
for r,m in [(1.204,dark),(1.273,honey)]:
    wire([(r*cos(i*pi/32),.223,2.61+r*sin(i*pi/32)) for i in range(33)],.056,m)
finish('WestWindow',.004)

# High passage with two fluted columns and curved intrados.
for s in [-1,1]:
    box(2.735*s,0,2.08,1.73,.34,4.16,dark)
    for i in range(2):
        for face in [-1,1]:
            frame(s*(2.3+.78*i),face*.187,2,.659,3.44,walnut,.074)
            frame(s*(2.3+.78*i),face*.199,2,.55,3.33,brass,.017)
    lathe(1.82*s,0,0,[(0,.24),(.21,.24),(.26,.19),(.4,.165),(2.62,.15),(2.71,.193),(2.85,.238),(2.93,.24)],walnut,16)
    for h in [.28,2.62,2.76]:lathe(1.82*s,0,h,[(0,.208),(.046,.208)],brass,16)
    for i in range(12):
        a=i*tau/12
        box(1.82*s+cos(a)*.154,.154*sin(a),1.48,.023,.023,2.17,honey)
for z,r,m in [(0,.147,dark),(.12,.047,honey),(-.12,.047,honey)]:
    wire([(1.82*cos(i*pi/32),z,2.9+1.12*sin(i*pi/32)) for i in range(33)],r,m,12)
box(0,0,4.071,7.2,.473,.194,walnut)
box(0,0,4.175,7.2,.493,.037,brass)
finish('Passage',.005)

for i in range(13):
    x=1.32-i*3.3/13;h=4.2*(i+1)/13
    w=1.496+.386*.49**i
    for dy,thick,front,m in [(0,.073,.033,honey),(-.074,.268,-.018,walnut),(-.078,.018,.023,brass)]:
        line=[(x+front-(.025+.236*.55**i)*(j/12)**2,w*j/12) for j in range(-12,13)]
        outline=[(x-.301,-w)]+line+[(x-.301,w)]
        loft([[(a,b,y) for a,b in outline] for y in (h+dy-thick,h+dy)],m)
for s in [-1,1]:
    loft([[(1.19,z,0),(-2.17,z,0),(-2.17,z,4.15),(1.19,z,.2)] for z in [1.31*s,1.46*s]],dark)
    for i in range(13):
        x=1.02-i*.25;z=s*(1.474-.121*sin(pi*i/12));h=.389+.315*i
        lathe(x,z,h-.13,[(0,.072),(.29,.039),(.398,.059),(.48,.029),(.68,.022),(.784,.047),(.89,.04),(1.025,.068)],iron,10)
        lathe(x,z,h+.21,[(0,.05),(.042,.068),(.082,.05)],brass)
        if i<12:
            wire([(x-.125+.083*cos(j*tau/18),z,h+.55+.202*sin(j*tau/18)-.11*cos(j*tau/18)) for j in range(19)],.013,iron)
    for dy,r,m in [(0,.068,walnut),(.811,.084,dark),(.874,.05,honey),(.83,.01,brass)]:
        wire([(1.02-i*.125,s*(1.474-.121*sin(pi*i/24)),.39+.1575*i+dy) for i in range(25)],r,m,12)
    lathe(1.024,1.473*s,.239,[(0,.156),(.19,.156),(.247,.12),(.294,.14),(.68,.09),(.752,.126),(.805,.102),(.884,.147),(.951,.147),(.98,.087)],walnut,12)
    lathe(1.024,1.473*s,1.213,[(0,.08),(.078,.147),(.14,.146),(.21,.09),(.234,.014)],brass,16)
box(-2.762,0,1.919,1.561,2.84,3.81,dark)
finish('GrandFlight',.004)

def legs(w,d,h):
    for x in [-w,w]:
        for z in [-d,d]:
            lathe(x,z,0,[(0,.069),(.076,.073),(.123,.045),(.4*h,.031),(.616*h,.054),(.71*h,.08),(.84*h,.056),(h,.078)],dark)
            lathe(x,z,h*.7,[(0,.075),(.035,.078)],brass)
legs(.917,.421,.82)
box(0,0,.785,1.98,.95,.266,walnut)
for i in [-1,0,1]:
    box(i*.64,.506,.784,.59,.07,.211,dark)
    frame(i*.64,.55,.784,.506,.145,walnut,.022)
    wire([(i*.64,.54,.78),(i*.64,.643,.78)],.031,brass)
box(0,0,.945,2.136,1.135,.087,honey)
box(0,0,.999,2.1,1.104,.036,dark)
box(0,.055,1.024,1.63,.83,.021,sage)
for s in [-1,1]:
    box(s*.208,.12,1.065,.402,.572,.058,paper,.13)
    for j in range(10):box(s*.208,.12+j*.036-.159,1.097,.288,.009,.007,dark,.13)
    for j in range(5):
        box(s*.663,-.255,1.076+.081*j,.37,.554,.085,[wine,sage,walnut][j%3],.12*sin(j))
        box(s*.663,-.23,1.076+.081*j,.325,.541,.055,paper,.12*sin(j))
lathe(-.841,.197,1.035,[(0,.084),(.052,.117),(.096,.04),(.353,.023),(.41,.1)],brass)
lathe(-.841,.197,1.435,[(0,.04),(.207,.04)],paper)
lathe(-.841,.197,1.642,[(0,.025),(.056,.039),(.126,.002)],flame)
finish('Escritoire',.005)
legs(.365,.36,.54)
box(0,0,.533,.89,.852,.133,walnut)
box(0,0,.643,.874,.817,.157,wine)
for s in [-1,1]:box(s*.406,-.352,1.091,.076,.091,1.281,dark)
box(0,-.368,1.27,.763,.132,.811,wine)
frame(0,-.29,1.27,.784,.832,honey,.047)
for i in range(3):
    for j in range(3):wire([((i-1)*.222,-.29,1.27+(j-1)*.222),((i-1)*.222,-.256,1.27+(j-1)*.222)],.023,brass)
finish('Chair',.013)

legs(.47,.383,.762)
for h,w,d,t,m in [(.765,1.2,.982,.088,walnut),(.956,1.065,.897,.321,dark),(1.136,1.21,.99,.092,honey)]:
    box(0,0,h,w,d,t,m)
frame(0,.45,.946,.895,.223,brass,.022)
lathe(-.078,.066,1.18,[(0,.365),(.037,.365)],iron,40)
lathe(-.078,.066,1.219,[(0,.123),(.009,.123)],wine,24)
wire([(.4,.28,1.16),(.4,.28,1.37),(.19,.15,1.34),(.17,.15,1.239)],.03,brass)
wire([(.337,-.278,1.17),(.337,-.278,1.63),(.296,-.275,1.69),(.154,-.263,1.736)],.066,brass)
def horn(t,a):
    r=(.067+.45*t**3)*(1+.049*cos(10*a))
    return (.157-.807*t+.563*r*cos(a),-.263+r*sin(a),1.736+.557*t+.825*r*cos(a))
loft([[horn(j/16,tau*i/60) for i in range(60)] for j in range(17)],brass)
faces.pop();indices.pop()
wire([horn(1,tau*i/60) for i in range(61)],.018,honey)
finish('Phonograph')


# Export kit in local coordinates so the game retains ownership of hinged leaves and cutaways.
bpy.ops.export_scene.gltf(filepath=str(root/'public/assets/betrayal/models/manor-triptych.glb'),export_apply=True,export_texcoords=True)
library=bpy.data.collections.new('Modules')
bpy.context.scene.collection.children.link(library)
for o in parts.values():
    library.objects.link(o);bpy.context.collection.objects.unlink(o)
library.hide_viewport=True;library.hide_render=True
def place(name,x,z,angle=0):
    o=parts[name].copy();bpy.context.collection.objects.link(o)
    o.location=(x,-z,0);o.rotation_euler.z=angle
for x in [0,7.2,14.4]:
    for s in [-1,1]:
        place('SolidBay' if not x else 'DoorBay',x,3.6*s,pi if s==1 else 0)
        if x:
            place('LeafLeft',x-1.18,s*3.6);place('LeafRight',x+1.18,s*3.6)
    if x:place('Passage',x-3.6,0,pi/2)
place('DoorBay',18,0,-pi/2)
place('LeafLeft',18,-1.18,-pi/2);place('LeafRight',18,1.18,-pi/2)
place('WestWindow',-3.6,0,pi/2)
place('GrandFlight',0,0)
place('Chair',9.67,-2.561,-.247)
place('Escritoire',16.472,-2.564,-.1)
place('Phonograph',16.97,2.62,1.28)
for row in range(30):
    for col in range(12):
        x=col*1.8-2.7;z=row*.24-3.48
        if x<2.6 and 1.58<z<3.16 and x>-2.13:continue
        box(x,z,-.056,1.79,.235,.11,walnut)
box(9.38,0,.01,16.34,2.16,.02,sage)
finish('FloorPreview')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'evidence/betrayal/manor-local/manor-triptych.blend'))


# The 4.4 exporter drops the constant multiplier of a MixRGB grain texture.
import json, struct
def restore_tint(path):
    data=path.read_bytes()
    n=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+n])
    for mat in doc['materials']:
        pbr=mat.get('pbrMetallicRoughness',{})
        if 'baseColorTexture' in pbr and mat['name']!='Sage plaster':
            pbr['baseColorFactor']=list(bpy.data.materials[mat['name']].diffuse_color)
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    path.write_bytes(data[:8]+struct.pack('<II',len(data)+len(header)-n,len(header))+b'JSON'+header+data[20+n:])
restore_tint(root/'public/assets/betrayal/models/manor-triptych.glb')
