import type { HauntDossierId } from "./scenarioReader";
import { scenarioArt } from "./scenarioArt";
import React from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronRight, Pause, Play, RotateCcw, X } from "lucide-react";
import { HudPortal } from "../../core";
import { createPrologue } from "./manor/prologueShot";
import "./manor/prologue.css";
import { MummyProjection } from "./MummyProjection";

type Props = {
  label: string;
  text: string;
  dossierId: HauntDossierId;
  continueLabel: string;
  onContinue: () => void;
  onPlaybackProgress?: (seconds: number) => void;
};

export function narrationCues(text: string) {
  const chinese = /[\u3400-\u9fff]/u.test(text);
  const fragments = text.match(/[^。！？.!?\n]+[。！？.!?]*[”’"]*|[。！？.!?]+/gu) ?? [text];
  const cues: string[] = [];
  for (const sentence of fragments) {
    const n = cues.length - 1;
    if (n >= 0 && cues[n].length + sentence.length <= (chinese ? 36 : 105)) {
      cues[n] += sentence;
    } else cues.push(sentence);
  }
  return cues.filter(line => line.trim().length);
}

type ProjectionProps = {
  onPlaybackProgress?: (seconds: number) => void;
  label:string; text:string; dossierId: HauntDossierId; actionSlot:React.ReactNode; testId:string;
};

export function StoryProjection(props: ProjectionProps) {
  return props.dossierId === "mummyRampage" ? <MummyProjection {...props}/> : <ManorProjection {...props}/>;
}

function ManorProjection({label,text,dossierId,actionSlot,testId,onPlaybackProgress}: ProjectionProps) {
  const {t}=useTranslation("game-betrayal");
  const cues=React.useMemo(()=>narrationCues(text),[text]);
  const illustrated = dossierId === "uponReflection" || dossierId === "bloodFromStone";
  const duration=Math.max(11600,cues.length*4300);
  const canvas=React.useRef<HTMLCanvasElement>(null);
  const playhead=React.useRef(0);
  const [time, setTime]=React.useState(0);
  const [reading,setReading]=React.useState(false);
  const [paused,setPaused]=React.useState(false);
  const [unavailable,setUnavailable]=React.useState(false);
  const [reduced,setReduced]=React.useState(()=>window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false);
  React.useEffect(() => { onPlaybackProgress?.(time * duration / 1000); }, [time, duration, onPlaybackProgress]);
  const run=React.useRef(false);
  const full=reading || reduced || unavailable;
  const ended=time>=1;
  const line=Math.min(cues.length-1,Math.floor(time*cues.length));
  React.useLayoutEffect(()=>{run.current=!paused && !full && !ended;},[paused,full,ended]);
  React.useEffect(()=>{
    const node=canvas.current;
    if(!node || typeof WebGL2RenderingContext==="undefined"){setUnavailable(true);return;}
    let scene: ReturnType<typeof createPrologue> | undefined;
    let frame=0, last=0, previous=-1;
    function failed() { setUnavailable(true);cancelAnimationFrame(frame); }
    function resize() { previous=-1; }
    function resetClock() { last=0; }
    function render(now:number) {
      if(!scene) return;
      if (run.current && !document.hidden && last) {
        playhead.current=Math.min(1,playhead.current+(now-last)/duration);
      }
      // Initial shader compilation may block the first paint. Give the first
      // subtitle its full interval once the opening frame is on screen.
      last=document.hidden || previous<0 ? 0 : now;
      const progress=reduced ? .64:playhead.current;
      if(progress!==previous){
        try{ scene.draw(progress); } catch { failed();return; }
        previous=progress;
        setTime(playhead.current);
      }
      frame=requestAnimationFrame(render);
    }
    try {
      scene=createPrologue(node,false,illustrated);
      frame=requestAnimationFrame(render);
    } catch { failed(); }
    node.addEventListener("webglcontextlost",failed);
    document.addEventListener("visibilitychange",resetClock);
    window.addEventListener("resize",resize);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("resize",resize);
      document.removeEventListener("visibilitychange",resetClock);
      node.removeEventListener("webglcontextlost",failed);
      scene?.dispose();
    };
  },[duration,illustrated,reduced]);
  const seek=(n:number)=>{
    playhead.current=n;
    setTime(n);
  };
  const toggle=()=>{
    if(ended || reduced){
      seek(0);setReduced(false);setPaused(false);setReading(false);
    } else setPaused(value=>!value);
  };
  return (
    <div className="crypt-film" data-testid={testId} data-cinematic-narration="opening"
      data-cinematic-stage="standalone" data-cinematic-coordinate="portal"
      data-relic={illustrated ? dossierId : "clock"} data-reading={full}>
      {illustrated && <img className="story-plate" alt="" src={scenarioArt(dossierId)} />}
      <canvas ref={canvas} aria-hidden="true" />
      <div className="crypt-light" aria-hidden="true" />
      <div className="crypt-letter">
        <div className="crypt-rule"><i/><b>{label}</b></div>
        <div className="crypt-lines" key={full?"transcript":line}>
          {full ? <p className="betrayal-cinematic-narration__line">{text}</p> :
            cues.map((cue,index)=>
              <p className="betrayal-cinematic-narration__line" hidden={index!==line}
                key={index} aria-hidden={index!==line}>{cue}</p>)}
        </div>
      </div>
      <div className="crypt-control">
        {!unavailable && <>
          {(!reading || reduced) && <button type="button" onClick={toggle} data-testid="betrayal-prologue-play"
            aria-label={t(ended||reduced?"study.replay":paused?"study.resume":"study.pause")}>
            {ended||reduced?<RotateCcw/>:paused?<Play/>:<Pause/>}
          </button>}
          {!full && <input data-testid="betrayal-prologue-position" aria-label={t("study.seek")}
            type="range" min="0" max="1000" step="1" value={Math.round(time*1000)}
            style={{backgroundSize:(time*100)+"% 2px,100% 2px"}} onChange={e=>seek(Number(e.currentTarget.value)/1000)} />}
          {!reduced && <button type="button" data-testid="betrayal-prologue-transcript"
            aria-label={t(reading?"study.resume":"study.transcript")} aria-pressed={reading}
            onClick={()=>setReading(v=>!v)}>{reading?<X/>:<BookOpen/>}</button>}
        </>}
      </div>
      <div className="crypt-enter">{actionSlot}</div>
    </div>
  );
}

export function BetrayalScenarioStartOpeningStageSurface({
  label,text,continueLabel,dossierId,onContinue,onPlaybackProgress,
}:Props) {
  return (
    <HudPortal>
      <div className="crypt-stage" data-testid="betrayal-start-scenario-opening-stage"
        role="dialog" aria-modal="true" aria-label={label}>
        <StoryProjection testId="betrayal-start-scenario-opening-cinematic" onPlaybackProgress={onPlaybackProgress} {...{label,text,dossierId}}
          actionSlot={<button type="button" data-testid="betrayal-start-scenario-opening-continue"
            onClick={onContinue}>{continueLabel}<ChevronRight size={16} aria-hidden="true"/></button>}
        />
      </div>
    </HudPortal>
  );
}
