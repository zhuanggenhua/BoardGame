import React from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { AudioManager } from "../../lib/audio/AudioManager";
import { filmCaptions, filmSeconds, type Film } from "./scenarioFilms";
import type { HauntDossierId } from "./scenarioReader";
import { scenarioArt } from "./scenarioArt";
import { useFilmControls } from "./manor/useFilmControls";
import "./manor/waking.css";

import { getDirectAssetPath } from "../../core/AssetLoader";

// Keep the original muxed track for playback. Decode once offscreen to reject
// missing, silent or truncated narration before advancing the opening.
async function prepareOpening(src: string, signal: AbortSignal) {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error(`Film request failed (${response.status})`);
  const file = await response.blob();
  signal.throwIfAborted();
  const decoder = new OfflineAudioContext(1, 1, 24000);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer());
  signal.throwIfAborted();
  if (!audio.getChannelData(0).some(sample => Math.abs(sample) > 0.001)) {
    throw new Error("Opening audio is silent");
  }
  return { file, seconds: audio.duration };
}

export function ScenarioProjection({ film, dossierId, variant = "opening", label, text, actionSlot, testId, onPlaybackProgress }: {
  film: Film; dossierId: HauntDossierId; variant?: string;
  onPlaybackProgress?: (seconds: number) => void;
  label: string; text: string; actionSlot: React.ReactNode; testId: string;
}) {
  const { t } = useTranslation("game-betrayal");
  React.useEffect(() => AudioManager.scopeBgmMix(() => 0), []);
  const captions = React.useMemo(() => filmCaptions(film, text), [film, text]);
  const screen = React.useRef<HTMLVideoElement>(null);
  const opening = variant === "opening";
  const src = getDirectAssetPath("betrayal/films/mix2/" + film + ".mp4");
  const [stage, setStage] = React.useState<"loading" | "ready" | "started" | "failed">("loading");
  const [attempt, setAttempt] = React.useState(0);
  const audioSeconds = React.useRef(0);
  React.useEffect(() => {
    if (!opening) return;
    const video = screen.current!;
    const request = new AbortController();
    let url: string | undefined;
    prepareOpening(src, request.signal).then(({ file, seconds }) => {
      if (request.signal.aborted) return;
      audioSeconds.current = seconds;
      url = URL.createObjectURL(file);
      video.src = url;
      video.load();
    }).catch(error => {
      if (request.signal.aborted) return;
      console.warn("Opening media could not be prepared", error);
      setStage("failed");
    });
    return () => {
      request.abort();
      if (url) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
      }
    };
  }, [attempt, opening, src]);
  const resumeAfterReading = React.useRef(false);
  const [index, show] = React.useState(0);
  const [reading, read] = React.useState(false);
  const [paused, pause] = React.useState(() =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false);
  const failed = stage === "failed";
  const started = stage === "started";
  const [ended, finish] = React.useState(false);
  const [muted, mute] = React.useState(AudioManager.muted);
  const controls = useFilmControls(reading || paused || ended || !started);
  const poster = scenarioArt(dossierId, film === "waking");
  const checkBuffer = React.useCallback((video: HTMLVideoElement) => {
    if (stage !== "loading" || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA || !video.videoWidth) return;
    if (opening) {
      // The blob already contains the complete movie, regardless of how much the
      // browser chooses to buffer in its native decoder.
      if (!Number.isFinite(video.duration)) return;
      setStage(audioSeconds.current >= video.duration - 0.25 ? "ready" : "failed");
      return;
    }
    // Endings still stream from their original media URLs.
    const ranges = video.buffered;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= video.currentTime + 0.05 &&
          ranges.end(i) >= Math.min(video.duration - 0.05, video.currentTime + 2)) {
        setStage("ready");
        return;
      }
    }
  }, [stage, opening]);
  function retry() {
    setStage("loading");
    pause(false);
    finish(false);
    show(0);
    if (opening) setAttempt(n => n + 1);
    else screen.current!.load();
  }
  const transcriptText = film === "sand-fall" ? captions.map(c => c.line).join(" ") : text;
  const cue = captions[index] ?? captions[0]!;
  const sync = React.useCallback((video: HTMLVideoElement) => {
    const total = video.duration || filmSeconds(film);
    const position = video.ended ? 1 : Math.min(1, video.currentTime / total);
    const next = captions.findIndex(c => c.at > video.currentTime);
    show(next < 0 ? captions.length - 1 : Math.max(0, next - 1));
    finish(position >= 1);
    video.volume = AudioManager.masterVolume * AudioManager.sfxVolume;
    if (AudioManager.muted && !video.muted) video.muted = true;
  }, [captions, film]);
  async function play(video: HTMLVideoElement) {
    video.volume = AudioManager.masterVolume * AudioManager.sfxVolume;
    if (AudioManager.muted) video.muted = true;
    try {
      await video.play();
    } catch (error) {
      if (!video.isConnected) return;
      // A browser can require a new user gesture after downloading. Never
      // restart muted or advance the captions behind the permission prompt.
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        pause(true);
      } else if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStage("failed");
      }
    }
  }
  React.useEffect(() => {
    const video = screen.current!;
    if (stage !== "loading") return;
    if (opening) return;
    checkBuffer(video);
    // Some mobile browsers suspend preload before a canplaythrough event.
    const timeout = window.setTimeout(() => setStage(current => current === "loading" ? "failed" : current), 30000);
    return () => window.clearTimeout(timeout);
  }, [stage, checkBuffer, opening]);
  React.useEffect(() => {
    if (stage === "ready" && !paused && !reading && !document.hidden) void play(screen.current!);
  }, [stage, paused, reading]);
  React.useEffect(() => {
    const video = screen.current!;
    const suspend = () => {
      if (document.hidden) {
        video.pause();
        pause(true);
      }
    };
    document.addEventListener("visibilitychange", suspend);
    return () => {
      document.removeEventListener("visibilitychange", suspend);
      video.pause();
    };
  }, []);
  React.useLayoutEffect(() => {
    if (started && !reading) sync(screen.current!);
  }, [started, reading, sync]);
  function toggle() {
    const video = screen.current!;
    if (!started) {
      if (stage === "ready" && video.paused) void play(video);
      return;
    }
    if (ended) {
      video.currentTime = 0;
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
    <div {...controls} className="crypt-film waking" data-testid={testId} data-film={film} data-cinematic-narration={variant}
      data-cinematic-stage="standalone" data-cinematic-coordinate="portal"
      data-relic={film === "waking" ? "scarab" : dossierId} data-reading={reading} data-film-stage={stage} data-vow={started && !reading && cue.vow}>
      <video ref={screen} playsInline preload="auto" aria-hidden="true"
        poster={poster} src={opening ? undefined : src}
        onLoadedData={e => checkBuffer(e.currentTarget)} onProgress={e => checkBuffer(e.currentTarget)}
        onCanPlay={e => checkBuffer(e.currentTarget)} onCanPlayThrough={e => checkBuffer(e.currentTarget)}
        onPlaying={() => setStage("started")}
        onPlay={() => pause(false)} onPause={e => { pause(true); sync(e.currentTarget); }}
        onTimeUpdate={e => { sync(e.currentTarget); onPlaybackProgress?.(e.currentTarget.currentTime); }} onSeeking={e => sync(e.currentTarget)}
        onVolumeChange={e => mute(e.currentTarget.muted)}
        onEnded={e => sync(e.currentTarget)} onError={() => setStage("failed")} />
      {!started && <img className="waking-poster" src={poster} alt="" />}
      {opening && !reading && !started && !failed && (
        <div className="waking-retry" role="status">
          {stage === "ready" && paused
            ? <button type="button" data-testid="betrayal-film-start" onClick={toggle}>
                <Play aria-hidden="true" size={18}/>{t("study.filmPlay")}
              </button>
            : <span>{t("study.filmLoading")}</span>}
        </div>
      )}
      {!reading && failed && <div className="waking-retry" role="alert">
        {t("study.filmFailed")}
        <button type="button" onClick={retry} data-testid="betrayal-film-retry">{t("study.filmRetry")}</button>
      </div>}
      <div className="crypt-rule"><i/><b>{label}</b></div>
      {ended && !reading && <div className="waking-title">
        <i aria-hidden="true" />
        {t(`board.haunts.${dossierId}.title`)}
      </div>}
      {(started || reading) && <div className="crypt-lines">
        {!reading && <span className="sr-only">{transcriptText}</span>}
        <p aria-hidden={!reading} key={reading ? "reading" : index} className="betrayal-cinematic-narration__line">
          {reading ? transcriptText : cue.line}
        </p>
      </div>}
      <div className="crypt-control">
        {!failed && (started || (!opening && stage === "ready")) && <>
          {!reading && <button type="button" onClick={toggle} data-testid="betrayal-prologue-play"
            aria-label={t(ended ? "study.replay" : paused ? "study.resume" : "study.pause")}>
            {ended ? <RotateCcw/> : paused ? <Play/> : <Pause/>}
          </button>}
          {!reading && <>
            <button type="button" aria-label={t(muted ? "study.soundOn" : "study.soundOff")}
              disabled={AudioManager.muted} onClick={() => {
                const video = screen.current!;
                video.muted = !video.muted;
              }}>{muted ? <VolumeX/> : <Volume2/>}</button>
          </>}
        </>}
          {(!opening || started || failed) && <button type="button" data-testid="betrayal-prologue-transcript"
            aria-label={t(reading ? "study.resume" : "study.transcript")} aria-pressed={reading}
            onClick={transcript}>{reading ? <X/> : <BookOpen/>}</button>}
      </div>
      <div className="crypt-enter">{actionSlot}</div>
    </div>
  );
}
