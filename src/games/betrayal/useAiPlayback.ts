import { useLayoutEffect, useState } from "react";
import type { BetrayalCore } from "./game";
import type { EventStreamEntry, MatchState } from "../../engine/types";
import { computeEventStreamDelta } from "../../engine/systems/EventStreamSystem";
import { EVENTS } from "./events";

const visibleSteps = new Set<string>([
  EVENTS.EXPLORER_MOVED, EVENTS.MONSTER_MOVED, EVENTS.ROOM_EXPLORED,
  EVENTS.EVENT_ROLLED, EVENTS.EVENT_CHOICE_RESOLVED, EVENTS.HAUNT_ATTACK_RESOLVED,
  EVENTS.MONSTER_ATTACK_HERO_RESOLVED, EVENTS.MONSTER_MOVEMENT_GROUP_ROLLED,
  EVENTS.DAMAGE_ALLOCATION_RESOLVED, EVENTS.POSSESSION_USED, EVENTS.POSSESSION_TRADED,
]);

/** Keep the board still for movement. Only an existing result dock can wait for input. */
export function useAiPlayback(
  entries: EventStreamEntry[],
  pause: ((paused: boolean) => void) | undefined,
  resultId: string | null | undefined,
  announcing = false,
  readable = true,
) {
  const [playback, setPlayback] = useState<{
    cursor: number; enabled: boolean; playing?: number; read?: string;
  }>(() => ({ cursor: entries.at(-1)?.id ?? -1, enabled: !!pause }));
  const delta = computeEventStreamDelta(entries, playback.cursor);
  if (delta.nextLastSeenId !== playback.cursor || !!pause !== playback.enabled) {
    const reset = !pause || delta.shouldReset;
    setPlayback({
      ...playback, cursor: delta.nextLastSeenId, enabled: !!pause,
      playing: reset ? undefined : delta.newEntries.some(({event}) => visibleSteps.has(event.type))
        ? delta.nextLastSeenId : playback.playing,
      read: reset ? undefined : playback.read,
    });
  }
  const { playing, read } = playback;
  useLayoutEffect(() => {
    if (playing == null) return;
    const timer = window.setTimeout(() => setPlayback(current =>
      current.playing === playing ? { ...current, playing: undefined } : current), 2000);
    return () => window.clearTimeout(timer);
  }, [playing]);
  const waiting = pause && resultId && resultId !== read;
  useLayoutEffect(() => {
    if (!waiting || !readable || announcing) return;
    const timer = window.setTimeout(() => setPlayback(current =>
      ({ ...current, read: resultId, playing: undefined })), 8000);
    return () => window.clearTimeout(timer);
  }, [waiting, resultId, readable, announcing]);
  const held = announcing || playing != null || !!waiting;
  useLayoutEffect(() => {
    if (!pause || !held) return;
    pause(true);
    return () => pause(false);
  }, [held, pause]);
  return waiting && readable && !announcing ? () => {
    setPlayback(current => ({ ...current, read: resultId, playing: undefined }));
  } : undefined;
}

type Frame = MatchState<BetrayalCore>;

// Match transport stays live. Only the viewing seat can delay its own read-only presentation.
export function useOnlineAiFrames(live: Frame, viewer: string | null) {
  const [held, hold] = useState(false);
  const [frames, setFrames] = useState(() => ({ viewer, shown: live, latest: live, queue: [] as Frame[] }));
  const { shown, latest, queue } = frames;
  const reset = !viewer || viewer !== frames.viewer || live.sys?.gameover ||
    live.core?.phase === "characterSelect" || live.sys?.interaction?.current?.playerId === viewer ||
    live.sys?.undo?.rollbackRevision !== latest.sys?.undo?.rollbackRevision ||
    (live.sys?.eventStream?.nextId ?? 0) < (latest.sys?.eventStream?.nextId ?? 0);
  if (reset) {
    if (shown !== live || frames.viewer !== viewer || queue.length)
      setFrames({ viewer, shown: live, latest: live, queue: [] });
  } else if (latest !== live) {
    const queued = held || queue.length > 0;
    // Coalesce transport-only refreshes; keep every distinct action in order.
    const same = latest.sys?.eventStream?.nextId === live.sys?.eventStream?.nextId &&
      latest.core?.currentPlayer === live.core?.currentPlayer;
    const pending = same && queue.length ? queue.slice(0, -1) : queue;
    setFrames({ viewer, latest: live, shown: queued ? shown : live, queue: queued ? [...pending, live] : [] });
  }
  useLayoutEffect(() => {
    if (reset || held || !queue.length) return;
    // Let the displayed frame acquire its own movement/result hold before advancing.
    const timer = window.setTimeout(() => setFrames(current => current.queue.length
      ? { ...current, shown: current.queue[0], queue: current.queue.slice(1) } : current), 100);
    return () => window.clearTimeout(timer);
  }, [reset, held, shown, queue.length > 0]);
  return { frame: reset ? live : shown, hold };
}
