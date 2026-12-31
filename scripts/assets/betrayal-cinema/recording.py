import os,pathlib,json,re,subprocess as sp,bisect,math
# Run in artifact-care with SOURCE pointing to a completed BETRAYAL_FILM_DIR.
# Remux the original seat audio. No music or reconstructed game sounds.
root=pathlib.Path(os.environ['SOURCE'])
dest=pathlib.Path(os.environ['CODEX_ARTIFACT_DIR'])
os.chdir(dest)
log=(root/'run.log').read_text(encoding="utf-8",errors='replace')
cuts=[json.loads(x) for x in re.findall('GOLDEN_CUT (\\{.*?\\})',log)]
assert cuts and '1 passed' in log
start=cuts[0]['at']
finish=cuts[-1]['at']+3000
frames={}
starts={}
for i in range(3):
 frames[i]=sorted([(int(p.stem.split('-')[1]),p) for p in root.glob(str(i)+'-*.jpg')])
 starts[i]=int(next(f for f in [root/(str(i)+'-start.txt'),root/(str(i)+'.start')] if f.exists()).read_text())
 print(i,len(frames[i]),frames[i][0][0]-start,frames[i][-1][0]-start,starts[i]-start)
total=(finish-start)/1000
switches=[]
a=0
preps={'03':'厨房牌序、事件与检定骰','08':'血腥房间与急救包牌序','10':'队友伤势和交易物品','15':'已有预兆、圣符与作祟骰','18':'战斗前的位置与持有物','19':'本次攻击骰'}
def stamp(s):
 v=int(round(s*100))
 return f'{v//360000}:{v//6000%60:02d}:{v//100%60:02d}.{v%100:02d}'
sub="""[Script Info]
ScriptType: v4.00+
PlayResX: 1600
PlayResY: 944
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Guide,Microsoft YaHei,24,&H00BDD6EA,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,1,26,26,9,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
def title(s,e,t,right=False):
 global sub
 sub+=f'Dialogue: 0,{stamp(s)},{stamp(e)},Guide,,0,0,0,,'+('{\\an3}' if right else '')+t+'\n'
for c in cuts:
 t=(c['at']-start)/1000
 e=c['event']
 print(round(t,1),c['seat'],e)
 if e.startswith('预置'):
  title(t,min(t+3,total),'本段预置  ·  '+preps[e.split()[1]],True)
  continue
 seat=int(c['seat'])
 if not switches or switches[-1][1]!=seat:switches.append((t,seat))
title(0,5,'三席联机演示  ·  含局面预置与结局剧透',True)
times={k:[f[0] for f in v] for k,v in frames.items()}
active=[[] for _ in frames]
for j,(t,s) in enumerate(switches):
 end=switches[j+1][0] if j+1<len(switches) else total
 title(t,end,'木乃伊横行     /     '+['第一席','第二席','第三席'][s])
 active[s].append(f'between(t,{t},{end})')
pathlib.Path('labels.ass').write_text(sub,encoding='utf8')
args=['ffmpeg','-v','error','-threads','3','-f','image2pipe','-framerate','25','-vcodec','mjpeg','-i','-']
filters=[]
for i in frames:
 args+=['-i',str(root/(str(i)+'.webm'))]
 x='+'.join(active[i])
 delta=starts[i]-start
 shift='atrim=start='+str(-delta/1000)+',asetpts=PTS-STARTPTS' if delta<=0 else 'adelay='+str(delta)+':all=1'
 filters.append(f"[{i+1}:a]aresample=async=1:first_pts=0,{shift},volume='if(gt({x},0),1,0)':eval=frame[a{i}]")
filters.append('[a0][a1][a2]amix=inputs=3:normalize=0,alimiter=limit=0.95:level=false,apad[audio]')
args+=['-filter_complex',';'.join(filters),'-map','0:v','-map','[audio]','-t',str(total),'-vf','scale=1600:900:in_range=full:out_range=tv,pad=1600:944:0:0:color=0x101617,ass=labels.ass','-c:v','libx264','-preset','superfast','-threads','4','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','faststart','seats.mp4']
p=sp.Popen(args,stdin=sp.PIPE)
last=None
for n in range(math.ceil(total*25)):
 t=n/25
 seat=switches[bisect.bisect_right(switches,(t,10))-1][1]
 idx=max(0,bisect.bisect_right(times[seat],start+1000*t)-1)
 f=frames[seat][idx][1]
 if last!=f: data=f.read_bytes();last=f
 p.stdin.write(data)
p.stdin.close()
assert p.wait()==0
pathlib.Path('labels.ass').rename('labels.txt')
print(dest)

src=dest/'seats.mp4'
dur=round(1000*float(sp.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(src)])))
names=[('01-','三席选角'),('剧本选择','选择木乃伊横行'),('序章','序章'),('01a-','进入庄园'),('04-','探索与事件检定'),('08-','第二席发现物品'),('预置 10','治疗与交易'),('预兆','圣符与作祟'),('作祟读本','两方私密目标'),('预置 18','木乃伊行动与攻防'),('英雄受伤','受伤与属性分配'),('25-','拾取、交付与返棺'),('29-','结局动画'),('30-','三席胜负报告')]
chap=[]
for key,name in names:
 c=next(x for x in cuts if x['event'].startswith(key))
 t=c['at']-cuts[0]['at']
 chap.append((t,name))
 print(f'{t//60000:02d}:{t//1000%60:02d}',name)
s=';FFMETADATA1\n'
for i,(t,n) in enumerate(chap):
 end=chap[i+1][0] if i+1<len(chap) else dur
 assert t<end
 s+=f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={t}\nEND={end}\ntitle={n}\n'
m=dest/'chapters.txt';m.write_text(s,encoding='utf8')
sp.run(['ffmpeg','-v','error','-i',str(src),'-i',str(m),'-map','0:v','-map','0:a','-map_chapters','1','-c','copy','-movflags','faststart',str(dest/'manor-complete.mp4')],check=True)
