"""Render five-shot masters with the existing waking.blood edit. Run via artifact-care."""
if __name__ == '__main__':
    import os as _artifact_os
    if _artifact_os.name == 'nt' and _artifact_os.path.isfile('D:/codex-home/tools/artifact_entry.py'):
        import runpy as _artifact_runpy
        _artifact_runpy.run_path('D:/codex-home/tools/artifact_entry.py')['launch'](__file__)
import os, sys, subprocess as sp, tempfile, json, shutil
from pathlib import Path
from PIL import Image
import moderngl as gl

src=Path(__file__).resolve().parent
repo=src.parents[2]
art=repo/'artifacts/betrayal-mummy/source'
films=repo/'public/assets/betrayal/films'
exe=repo/'temp/manor/bloodshot-film/bloodshot-dev/target/waking.exe'
work=Path(os.environ['CODEX_ARTIFACT_DIR'])
# Four 2x2 boards, then dedicated key art. Each tuple is one edit in chronological order.
edits={
 'stone-awakens':(15,[18,0,1,2,3]),
 'mirror-awakens':(15,[4,17,5,7,6]),
 'stone-freed':(15,[2,16,8,0,9]),
 'stone-lost':(15,[1,11,0,2,3]),
 'mirror-freed':(15,[5,17,10,18,9]),
 'mirror-lost':(15,[6,5,11,17,7]),
 'sand-freed':(30,[12,19,13,14,20]),
 'sand-lost':(30,[14,21,15,22,15]),
}
extras=['cherubs','mirror','hall','wrath','vault','seal','sun']
ctx=gl.create_standalone_context(require=330)
print(ctx.info['GL_RENDERER'],flush=True)
def shader(name,vertex='vault'):
    p=ctx.program(vertex_shader=(src/(vertex+'.vert')).read_text(),fragment_shader=(src/(name+'.frag')).read_text())
    return p,ctx.vertex_array(p,[])
_,clean=shader('clean')
shot,quad=shader('stories')
air,dust=shader('dust','dust')
ctx.enable(gl.PROGRAM_POINT_SIZE)
ctx.blend_func=gl.SRC_ALPHA,gl.ONE
target=ctx.simple_framebuffer((1280,720),components=3)

def take(folder,n,key,idx):
    if key<16:
        board=art/'stories'/f'{key//4}.png'
        # Atlas coordinates, trimmed inside each gutter
        im=Image.open(board)
        w,h=im.width//2,im.height//2
        x,y=key%2*w,key//2%2*h
        im=im.crop((x+5,y+5,x+w-5,y+h-5))
    else:
        name=extras[key-16]
        im=Image.open(films/'compressed'/(name+'.webp') if key<=18 else art/'plates'/(name+'.png'))
    tex=ctx.texture(im.size,3,im.convert('RGB').tobytes(),alignment=1)
    filtered=ctx.texture(im.size,3)
    for a in [tex,filtered]:a.repeat_x=a.repeat_y=False
    fb=ctx.framebuffer([filtered])
    fb.use();tex.use();clean.render(vertices=3)
    filtered.build_mipmaps()
    filtered.use();target.use()
    shot['imageId']=key
    shot['shot']=n
    shot['seed']=float(idx*5+n)
    air['scene']=2 if key==13 else 4 if key in (8,10) else 1 if idx>=6 or key in (1,9,11) else 0
    count=[180,180,240,180,150][n]
    out=folder/(['threshold','crypt','oath','seal','curse'][n]+'.mp4')
    with sp.Popen(['ffmpeg','-v','error','-n','-f','rawvideo','-pix_fmt','rgb24','-s','1280x720','-r','30','-i','-','-an','-pix_fmt','yuv420p','-c:v','h264_nvenc','-preset','p4','-cq','14','-bf','0','-g','15',str(out)],stdin=sp.PIPE) as enc:
        for f in range(count):
            shot['t']=f/(count-1)
            air['s']=f/30
            quad.render(vertices=3)
            ctx.enable(gl.BLEND)
            dust.render(mode=gl.POINTS,vertices=1900 if key==13 else 240)
            ctx.disable(gl.BLEND)
            enc.stdin.write(target.read(components=3,alignment=1))
        enc.stdin.close()
        if enc.wait():raise RuntimeError(out)
    for obj in (fb,tex,filtered):obj.release()

def render(name,idx):
    duration,keys=edits[name]
    dest=films/(name+'.mp4')
    if dest.exists():raise FileExistsError(dest)
    with tempfile.TemporaryDirectory(dir=work,ignore_cleanup_errors=False) as folder:
        d=Path(folder)
        (d/'cut').mkdir();(d/'takes').mkdir()
        shutil.copyfile(art/'chamber.wav',d/'chamber.wav')
        for n,key in enumerate(keys):take(d/'takes',n,key,idx)
        print(name,'Bloodshot',flush=True)
        sp.run([str(exe),'--render','master.mp4','--backend','ffmpeg','--crf','14'],cwd=d/'cut',check=True)
        out=d/'movie.mp4'
        speed=duration/30
        # Local environmental recording and a filtered gust at the visual turn.
        gust=round(19000*speed)
        tone=[240,1200,560,185,1800,440,720,280][idx]
        mix=f'[0:a]atrim=start={idx*1.6 if duration==15 else 0}:duration={duration},asetpts=PTS-STARTPTS,volume=0.82[bed];anoisesrc=color=pink:duration=2.2:seed={idx+1},bandpass=f={tone}:w={tone//2},afade=in:d=0.42,afade=out:st=0.42:d=1.78,adelay={gust-420}:all=1[wind];[bed][wind]amix=inputs=2:normalize=0,alimiter=limit=0.9,afade=in:d=0.32,afade=out:st={duration-1}:d=1[a]'
        sp.run(['ffmpeg','-v','error','-i',str(d/'cut/master.mp4'),'-filter_complex',mix,'-map','0:v','-map','[a]','-vf',f'setpts={speed}*PTS,fps=30','-t',str(duration),'-c:v','libx264','-threads','4','-preset','fast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','-c:a','aac','-b:a','160k',str(out)],check=True)
        streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
        assert [s['codec_type'] for s in streams]==['video','audio'] and abs(float(streams[0]['duration'])-duration)<.05
        shutil.copyfile(out,dest)
        print(name,dest.stat().st_size,flush=True)
for idx,name in enumerate(edits):
    if not sys.argv[1:] or name in sys.argv[1:]:render(name,idx)
