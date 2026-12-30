import { useLayoutEffect, useState } from "react";
import type { EventStreamEntry } from "../../engine/types";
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
  const held = announcing || playing != null || !!waiting;
  useLayoutEffect(() => {
    if (!pause || !held) return;
    pause(true);
    return () => pause(false);
  }, [held, pause]);
  return waiting ? () => {
    setPlayback(current => ({ ...current, read: resultId, playing: undefined }));
  } : undefined;
}
