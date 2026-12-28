"""Render independent camera takes for the Bloodshot edit. Run from the media work directory."""
from pathlib import Path
import subprocess, sys, math
from PIL import Image
import moderngl as gl

SRC = Path(__file__).resolve().parent
W, H, FPS = 1280, 720, 30
TAKES = [('threshold', 'house', 6), ('crypt', 'vault', 6), ('oath', 'sun', 8),
         ('seal', 'seal', 6), ('curse', 'wrath', 5)]
ctx = gl.create_standalone_context(require=330)
print(ctx.info['GL_RENDERER'], flush=True)
target = ctx.simple_framebuffer((W,H), components=3)
full = ctx.texture((2*W,2*H),3)
hi = ctx.framebuffer([full])
resolve = ctx.program(vertex_shader=(SRC/'vault.vert').read_text(), fragment_shader="""#version 330 core
uniform sampler2D frame;
uniform float radius;
in vec2 st;
out vec4 color;
void main(){
    // A separable tent across the 2x render removes subpixel glints on gold trim.
    vec2 pixel=1./vec2(textureSize(frame,0));
    color=vec4(0.);
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
        float w=(i==0?.5:.25)*(j==0?.5:.25);
        color+=w*texture(frame,st+vec2(i,j)*pixel*radius);
    }
}
""")
downsample = ctx.vertex_array(resolve, [])

def layer(name):
    p = ctx.program(vertex_shader=(SRC/(name+'.vert')).read_text(), fragment_shader=(SRC/(name+'.frag')).read_text())
    return p,ctx.vertex_array(p,[])

shot,stage = layer('vault')
air,sparks = layer('dust')
cloth,ribbons = layer('linen')
ctx.enable(gl.PROGRAM_POINT_SIZE)
ctx.blend_func = gl.SRC_ALPHA,gl.ONE
Path('takes').mkdir(exist_ok=True)
for index,(name,base,length) in enumerate(TAKES):
    if len(sys.argv)>2 and name not in sys.argv[2:]: continue
    with Image.open('plates/'+base+'.png') as im:
        tex=ctx.texture(im.size,3,im.convert('RGB').tobytes(),alignment=1)
    tex.build_mipmaps()
    tex.repeat_x=tex.repeat_y=False
    # Slightly wider reconstruction for the mask’s thin specular contours.
    resolve['radius']=1.85 if name=='seal' else 1.45
    for p in (shot,air):
        p['scene']=index
    def render(t):
        hi.use()
        tex.use(0)
        shot['s']=air['s']=t
        ctx.disable(gl.BLEND)
        stage.render(vertices=3)
        ctx.enable(gl.BLEND)
        if name=='curse' and t<2.38:
            ctx.blend_func=gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA
            cloth['s']=t
            for strand in range(2):
                ribbons.render(mode=gl.TRIANGLE_STRIP,vertices=514,first=514*strand)
            ctx.blend_func=gl.SRC_ALPHA,gl.ONE
        sparks.render(mode=gl.POINTS,vertices=420)
        ctx.disable(gl.BLEND)
        target.use()
        full.use(0)
        downsample.render(vertices=3)
        return target.read(components=3,alignment=1)
    if sys.argv[1]=='scout':
        for n in [0,1,2,3]:
            frame=render(length*(.06+.28*n))
            Image.frombytes('RGB',(W,H),frame).save('takes/%s%d.jpg'%(name,n),quality=94)
    else:
        dest=Path('takes')/(name+'.mp4')
        if dest.exists(): raise FileExistsError(dest)
        command=['ffmpeg','-v','error','-n','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{W}x{H}',
                 '-framerate',str(FPS),'-i','pipe:0','-an','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast',
                 '-threads','3','-crf','13','-g','15','-bf','0',str(dest)]
        with subprocess.Popen(command,stdin=subprocess.PIPE) as enc:
            for frame in range(FPS*length):
                enc.stdin.write(render(frame/FPS))
            enc.stdin.close()
            if enc.wait()!=0: raise RuntimeError(name)
    print(name,flush=True)
    tex.release()
