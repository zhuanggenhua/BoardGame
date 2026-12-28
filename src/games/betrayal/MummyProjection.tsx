import React from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { AudioManager } from "../../lib/audio/AudioManager";
import { filmCaptions, filmSeconds, type Film } from "./scenarioFilms";
import type { HauntDossierId } from "./scenarioReader";
import { scenarioArt } from "./scenarioArt";
import "./manor/waking.css";

import { getDirectAssetPath } from "../../core/AssetLoader";

export function ScenarioProjection({ film, dossierId, variant = "opening", label, text, actionSlot, testId, onPlaybackProgress }: {
  film: Film; dossierId: HauntDossierId; variant?: string;
  onPlaybackProgress?: (seconds: number) => void;
  label: string; text: string; actionSlot: React.ReactNode; testId: string;
}) {
  const { t } = useTranslation("game-betrayal");
  const captions = React.useMemo(() => filmCaptions(film, text), [film, text]);
  const screen = React.useRef<HTMLVideoElement>(null);
  const bar = React.useRef<HTMLInputElement>(null);
  const resumeAfterReading = React.useRef(false);
  const [index, show] = React.useState(0);
  const [reading, read] = React.useState(false);
  const [reduced, reduce] = React.useState(() =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false);
  const [failed, fail] = React.useState(false);
  const [paused, pause] = React.useState(true);
  const [ended, finish] = React.useState(false);
  const [muted, mute] = React.useState(AudioManager.muted);
  const full = reading || reduced || failed;
  const cue = captions[index] ?? captions[0]!;
  function sync(video: HTMLVideoElement) {
    const total = video.duration || filmSeconds(film);
    const position = video.ended ? 1 : Math.min(1, video.currentTime / total);
    const next = captions.findIndex(c => c.at > video.currentTime);
    show(next < 0 ? captions.length - 1 : Math.max(0, next - 1));
    finish(position >= 1);
    if (bar.current) {
      bar.current.value = String(Math.round(position * 1000));
      bar.current.style.backgroundSize = `${position * 100}% 2px,100% 2px`;
    }
    video.volume = AudioManager.masterVolume * AudioManager.sfxVolume;
    if (AudioManager.muted && !video.muted) video.muted = true;
  }
  async function play(video: HTMLVideoElement) {
    video.volume = AudioManager.masterVolume * AudioManager.sfxVolume;
    if (AudioManager.muted) video.muted = true;
    try {
      await video.play();
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "NotAllowedError" || !video.isConnected) return;
      video.muted = true;
      try { await video.play(); } catch { pause(true); }
    }
  }
  React.useEffect(() => {
    const video = screen.current!;
    if (!reduced) void play(video);
    const suspend = () => { if (document.hidden) video.pause(); };
    document.addEventListener("visibilitychange", suspend);
    return () => {
      document.removeEventListener("visibilitychange", suspend);
      video.pause();
    };
  }, [reduced]);
  React.useLayoutEffect(() => {
    if (!full) sync(screen.current!);
  }, [full, captions]);
  function toggle() {
    const video = screen.current!;
    if (reduced || ended) {
      video.currentTime = 0;
      reduce(false);
      read(false);
    } else if (!video.paused) {
      video.pause();
      sync(video);
      return;
    }
    void play(video);
  }
  function transcript() {
    const video = screen.current!;
    if (!reading) {
      resumeAfterReading.current = !video.paused;
      video.pause();
    } else if (resumeAfterReading.current) void play(video);
    read(!reading);
  }
  return (
    <div className="crypt-film waking" data-testid={testId} data-film={film} data-cinematic-narration={variant}
      data-cinematic-stage="standalone" data-cinematic-coordinate="portal"
      data-relic={film === "waking" ? "scarab" : dossierId} data-reading={full} data-vow={!full && cue.vow}>
      <video ref={screen} playsInline preload={reduced ? "none" : "auto"} aria-hidden="true"
        poster={scenarioArt(dossierId, film === "waking")} src={getDirectAssetPath("betrayal/films/" + film + ".mp4")}
        onPlay={() => pause(false)} onPause={e => { pause(true); sync(e.currentTarget); }}
        onTimeUpdate={e => { sync(e.currentTarget); onPlaybackProgress?.(e.currentTarget.currentTime); }} onSeeking={e => sync(e.currentTarget)}
        onVolumeChange={e => mute(e.currentTarget.muted)}
        onEnded={e => sync(e.currentTarget)} onError={() => fail(true)} />
      <div className="crypt-rule"><i/><b>{label}</b></div>
      {ended && !full && <div className="waking-title">
        <i aria-hidden="true" />
        {t(`board.haunts.${dossierId}.title`)}
      </div>}
      <div className="crypt-lines">
        {!full && <span className="sr-only">{text}</span>}
        <p aria-hidden={!full} key={full ? "reading" : index} className="betrayal-cinematic-narration__line">
          {full ? text : cue.line}
        </p>
      </div>
      <div className="crypt-control">
        {!failed && <>
          {!reading && <button type="button" onClick={toggle} data-testid="betrayal-prologue-play"
            aria-label={t(ended || reduced ? "study.replay" : paused ? "study.resume" : "study.pause")}>
            {ended || reduced ? <RotateCcw/> : paused ? <Play/> : <Pause/>}
          </button>}
          {!full && <>
            <input ref={bar} data-testid="betrayal-prologue-position" aria-label={t("study.seek")}
              type="range" min="0" max="1000" step="1" defaultValue="0"
              onChange={e => {
                const video = screen.current!;
                video.currentTime = e.currentTarget.valueAsNumber / 1000 * (video.duration || filmSeconds(film));
                sync(video);
              }}/>
            <button type="button" aria-label={t(muted ? "study.soundOn" : "study.soundOff")}
              disabled={AudioManager.muted} onClick={() => {
                const video = screen.current!;
                video.muted = !video.muted;
              }}>{muted ? <VolumeX/> : <Volume2/>}</button>
          </>}
          {!reduced && <button type="button" data-testid="betrayal-prologue-transcript"
            aria-label={t(reading ? "study.resume" : "study.transcript")} aria-pressed={reading}
            onClick={transcript}>{reading ? <X/> : <BookOpen/>}</button>}
        </>}
      </div>
      <div className="crypt-enter">{actionSlot}</div>
    </div>
  );
}
