"""Render the manor cuts from original story plates and licensed in-project foley.
Run via artifact-care from the project root. Only completed mp4s go to films/mix2.
"""
import os, json, subprocess as sp
from pathlib import Path
import numpy as np
import cv2
from scipy.signal import butter, sosfilt, resample_poly
import soundfile as sf

out = Path(os.environ['CODEX_ARTIFACT_DIR'])
base = Path('public/assets/betrayal/films')
src = Path(__file__).parent
rate = 48000
cv2.setNumThreads(2)
library = {e['key'].split('.')[-1]:e['src'] for e in json.loads(Path('src/assets/audio/registry-slim.json').read_text('utf8'))['entries']}
def sample(key):
    p = Path('public/assets/common/audio') / library[key]
    wave, hz = sf.read(p if p.exists() else p.parent/'compressed'/p.name, always_2d=True)
    return resample_poly(wave.mean(1), rate, hz)
# Story cues, not music. Timings correspond to the action on screen.
foley = dict(
    step='footstep_wood_001', sand='rockmisc_crafting_stone_item_01_krst',
    book='card_take_002', cloth='clothmisc_moving_cloth_in_inventory_01_krst',
    glass='broken_glass_1', pebble='rockmisc_crafting_stone_item_05_krst',
    crack='rockcrsh_break_rock_02_krst', seal='wooden_component_handle_a',
    page='paprmisc_moving_paper_in_inventory_01_krst', thud='sfx_body_hit_generic_small_1',
    air='whsh_cloth_whoosh_04')
events = {
 'waking': [(1,'step'),(2.3,'step'),(6,'sand'),(9,'seal'),(12,'cloth'),(18,'air'),(23,'pebble'),(25,'breath'),(27,'gust')],
 'sand-lost': [(0.7,'step'),(2,'step'),(4.1,'seal'),(6.8,'cloth'),(8.9,'step'),(10.3,'step'),(11.7,'cloth'),(14.3,'breath'),(18,'pulse'),(19,'pulse'),(22,'gust'),(26,'sand'),(27,'rumble')],
 'sand-freed': [(0.7,'page'),(2.9,'thud'),(3.3,'gust'),(6,'step'),(7.6,'step'),(9,'cloth'),(11,'sand'),(12,'gust'),(15,'sand'),(18,'air'),(20,'cloth'),(23,'hush')],
 'sand-fall': [(0.3,'thud'),(2,'pebble'),(5,'step'),(7,'step'),(8.6,'rumble')],
 'mirror-awakens': [(1,'step'),(3,'hush'),(6.1,'pulse'),(8,'cloth'),(9,'breath'),(12,'step'),(12.5,'step'),(13,'air')],
 'mirror-freed': [(0.4,'pulse'),(2,'breath'),(5.8,'glass'),(6,'gust'),(9,'hush'),(12.3,'step'),(13,'step')],
 'mirror-lost': [(0.4,'step'),(1,'step'),(2.6,'gust'),(3.6,'thud'),(6,'seal'),(8,'hush'),(11.6,'rumble')],
 'stone-awakens': [(0.3,'step'),(1.3,'step'),(3.4,'pebble'),(5.6,'sand'),(6.4,'cloth'),(9,'sand'),(12,'pulse')],
 'stone-freed': [(0.5,'sand'),(3.3,'pebble'),(5.4,'crack'),(6.3,'pebble'),(7.2,'sand'),(10,'hush'),(12.5,'step'),(13.2,'step')],
 'stone-lost': [(1,'pulse'),(3.3,'thud'),(4,'seal'),(6.3,'sand'),(8,'pebble'),(9.3,'sand'),(12.2,'breath')]
}
events['sand-ring'] = [(1,'seal'),(3.6,'sand'),*events['sand-lost'][3:]]
def band(x, low, high):
    return sosfilt(butter(2, [low, high], fs=rate, btype='bandpass', output='sos'),x)
def mix(name, seconds):
    rng = np.random.default_rng(sum(map(ord,name)))
    n = seconds*rate
    t = np.arange(n)/rate
    bed = band(rng.normal(size=n),75,450)
    bed = bed / bed.std() * (.008+.002*np.cos(t*1.1))
    data = np.stack([bed, np.roll(bed,110)],1)
    shapes = {'pulse':(.42,45,97), 'hush':(2,150,800),'rumble':(2.8,43,130),'gust':(3,100,1050),'breath':(2.6,230,1550)}
    for pos, key in events[name]:
        if key in shapes:
            dur,lo,hi = shapes[key]
            x = band(rng.normal(size=int(rate*dur)),lo,hi)
            x *= np.sin(np.linspace(0,np.pi,len(x)))**2
        else:
            x = sample(foley[key])
            x = np.interp(np.arange(0,len(x),.78),np.arange(len(x)),x)
            x = band(x,70,2450 if key in ('glass','pebble','sand') else 3650)
        x *= dict(gust=.052, breath=.041, hush=.032, rumble=.078, pulse=.12, thud=.125).get(key,.105)/max(.001,abs(x).max())
        pan = rng.uniform(-.19,.19)
        for offset,gain in ((0,1),(.084,.15),(.165,.09)):
            i=int((pos+offset)*rate)
            y=x[:n-i,None]*gain
            data[i:i+len(y)] += y*np.array([1-pan,1+pan])
    data *= np.minimum(1,np.minimum(t/.6,(seconds-t)/1.6))[:,None]
    # Retain dynamics, bound transients and leave headroom for menu actions.
    data *= min(.50/np.max(np.abs(data)),.052/np.std(data))
    # A single fixed gain per film keeps quiet passages quiet.
    path = out/(name+'.wav')
    sf.write(path,data,rate)
    meter = sp.run(['ffmpeg','-hide_banner','-nostats','-i',str(path),'-af',
                    'ebur128=peak=true:framelog=verbose','-f','null','-'],capture_output=True,check=True)
    report = meter.stderr.decode('utf8','ignore').split('Summary:')[-1]
    gain = min(-26-float(report.split('I:')[1].split()[0]), -5-float(report.split('Peak:')[1].split()[0]))
    sf.write(path, data * 10**(gain/20), rate)
    return path

# 24fps story reel. Directional sand follows the spell, the room falls still at dawn.
def render(name, audio):
    w,h,fps=1280,720,24
    shots = {
      'sand-lost':[(0,0),(3.5,1),(6,2),(8.5,3),(11,4),(14,5),(17,6),(21,7)],
      'sand-ring':[(0,8),(3.5,2),(8.5,3),(11,4),(14,5),(17,6),(21,7)],
      'sand-fall':[(0,9)],
      'sand-freed':[(0,10),(5,-1),(18,11)],
    }[name]
    movie = cv2.VideoCapture(str(base/'sand-freed.mp4')) if name=='sand-freed' else None
    if movie: movie.set(cv2.CAP_PROP_POS_MSEC,5000)
    cmd = ['ffmpeg','-loglevel','error','-f','rawvideo','-pixel_format','bgr24','-video_size',f'{w}x{h}','-framerate',str(fps),'-i','-','-i',str(audio),'-c:v','libx264','-threads','3','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',*encode,str(out/(name+'.mp4'))]
    proc = sp.Popen(cmd,stdin=sp.PIPE)
    rng = np.random.default_rng(930)
    motes = rng.random((86,5))
    for j,(begin,k) in enumerate(shots):
        end=shots[j+1][0] if j+1<len(shots) else (12 if name=='sand-fall' else 30)
        if k>=0:
            sheet=cv2.imread(str(src/('plate-%s.png'%(k//4))))
            hh,ww=sheet.shape[0]//2,sheet.shape[1]//2
            top,left=(k//2%2)*hh,(k%2)*ww
            frame=sheet[top+4:top+hh-4,left+4:left+ww-4]
        for i in range(int((end-begin)*fps)):
            t=i/fps
            u=t/(end-begin)
            if k<0:
                target=int((begin+t)*movie.get(cv2.CAP_PROP_FPS))
                while movie.get(cv2.CAP_PROP_POS_FRAMES)<=target:
                    ok,img=movie.read()
                    assert ok
                shot=cv2.resize(img,(w,h))
            else:
                # Optical push or reveal, no deformation of a character.
                zoom=1.015+.088*((1-u) if k in (7,9,11) else u)
                z=max(w/frame.shape[1],h/frame.shape[0])*zoom
                shot=cv2.warpAffine(frame,np.float32([[z,0,(w-z*frame.shape[1])*.5],[0,z,(h-z*frame.shape[0])*.48]]),(w,h),flags=cv2.INTER_CUBIC)
            pulse=1+.009*np.sin(t*6.4)+.007*np.sin(t*11)
            glow=np.zeros((h//2,w//2,3),np.uint8)
            for x,y,v,a,b in motes:
                dist=60+v*120
                px=(x*w+t*dist*(.18 if k!=5 else .94)+12*np.sin(t+a*8))%w
                py=(y*h+t*(8+18*b)+np.cos(a*6+t)*11)%h
                if k==5:
                    if not .3*w<px<.75*w:continue
                    py=h*(.32+.14*(px/w-.33)+.11*(y-.5)+.04*np.sin(px/48+t))
                cv2.circle(glow,(int(px/2),int(py/2)),1,(15+22*v,55+60*v,68+97*v),-1,cv2.LINE_AA)
            factor=min(1,(t+.06)/.24,(end-begin-t)/.20)
            if not j:factor=min(factor,t/.5)
            if end in (12,30):factor=min(factor,(end-begin-t)/.85)
            shot=cv2.addWeighted(shot,pulse*factor,cv2.resize(glow,(w,h)),factor*(.74 if k==5 else .29),0)
            proc.stdin.write(shot.tobytes())
    proc.stdin.close()
    assert proc.wait()==0
    if movie:movie.release()

encode=['-c:a','aac','-b:a','160k','-movflags','faststart']
for name in events:
    if (out/(name+'.mp4')).exists():continue
    print(name,flush=True)
    audio=mix(name,12 if name=='sand-fall' else 30 if name.startswith('sand-') or name=='waking' else 15)
    if os.environ.get('REMIX_ONLY'):
        sp.run(['ffmpeg','-v','error','-i',str(base/'mix2'/(name+'.mp4')),'-i',str(audio),'-map','0:v:0','-map','1:a:0','-c:v','copy',*encode,str(out/(name+'.mp4'))],check=True)
    elif name.startswith('sand-'):render(name,audio)
    else:sp.run(['ffmpeg','-v','error','-i',str(base/(name+'.mp4')),'-i',str(audio),'-map','0:v:0','-map','1:a:0','-c:v','copy',*encode,str(out/(name+'.mp4'))],check=True)

