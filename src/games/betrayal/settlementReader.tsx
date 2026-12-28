import React from "react";
import { BookOpen, ChevronLeft, ChevronRight, Minus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { computeEventStreamDelta } from "../../engine/systems/EventStreamSystem";
import type { EventStreamEntry } from "../../engine/types";
import { EVENTS, type BetrayalEvent } from "./events";

type Note = { id: number; player: string; text: string; title?: string; score?: string };

// Keep only public result copy from this seat's event stream. Never retain core snapshots or private choices.
export function settlementFor({id, event}: EventStreamEntry, viewer: string): Note | null {
  const e = event as BetrayalEvent;
  const note = (player: string, text: string, title?: string, score?: string) =>
    player && player !== viewer && text?.trim() ? { id, player, text, title, score } : null;
  switch (e.type) {
    case EVENTS.ROOM_EXPLORED:
    case EVENTS.EVENT_CHOICE_RESOLVED:
      return note(e.payload.playerId, e.payload.logText, e.payload.discovery?.title);
    case EVENTS.EVENT_ROLLED:
      return note(e.payload.playerId, e.payload.logText, e.payload.sourceTitle, String(e.payload.eventRoll.total));
    case EVENTS.MONSTER_MOVEMENT_GROUP_ROLLED:
      return note(e.payload.result.playerId, e.payload.logText, e.payload.result.monsterName, String(e.payload.result.total));
    case EVENTS.MONSTER_ATTACK_HERO_RESOLVED:
      return note(e.payload.playerId, e.payload.logText, e.payload.monsterName,
        e.payload.monsterRoll + " ∶ " + e.payload.heroRoll);
    case EVENTS.HAUNT_ATTACK_RESOLVED: {
      const { attackerPlayerId, logText, attackerRoll, defenderRoll } = e.payload;
      return note(attackerPlayerId, logText, undefined, attackerRoll != null && defenderRoll != null
        ? attackerRoll + " ∶ " + defenderRoll : undefined);
    }
    case EVENTS.MUMMY_ATTACK_REWARD_RESOLVED:
      return note(e.payload.controllerPlayerId, e.payload.logText);
    case EVENTS.DAMAGE_ALLOCATION_RESOLVED:
      return note(e.payload.playerId, e.payload.logText, e.payload.sourceTitle);
    case EVENTS.POSSESSION_USED:
    case EVENTS.POSSESSION_TRADED:
    case EVENTS.RABBIT_FOOT_USED:
    case EVENTS.MONSTER_MOVED:
    case EVENTS.EXPLORER_MOVED:
    case EVENTS.MUMMY_GIRL_PICKED_UP:
    case EVENTS.MUMMY_GIRL_GIVEN:
    case EVENTS.MUMMY_OMEN_GIVEN:
    case EVENTS.MUMMY_BANISHED:
      return note(e.payload.playerId, e.payload.logText);
    default:
      return null;
  }
}

export function SettlementReader({entries, viewer, names, quiet}: {
  entries: EventStreamEntry[]; viewer: string; names: Map<string,string>; quiet: boolean;
}) {
  const {t} = useTranslation("game-betrayal");
  const cursor = React.useRef(entries.at(-1)?.id ?? -1);
  const [queue, setQueue] = React.useState<Note[]>([]);
  const [collapsed, setCollapsed] = React.useState<boolean>();
  React.useEffect(() => {
    const delta = computeEventStreamDelta(entries, cursor.current);
    cursor.current = delta.nextLastSeenId;
    if (delta.shouldReset) {
      setQueue([]);
      setCollapsed(undefined);
      return;
    }
    const added = delta.newEntries.map(entry => settlementFor(entry, viewer)).filter((n): n is Note => n !== null);
    if (added.length) setQueue(previous => previous.concat(added));
  }, [entries, viewer]);

  const current = queue[0];
  if (!current) return null;
  const minimized = collapsed ?? quiet;
  const advance = (all: boolean) => {
    setQueue(previous => previous.slice(all ? queue.length : 1));
    if (all || queue.length === 1) setCollapsed(undefined);
  };
  return <aside className="manor-reader" data-testid="betrayal-settlements" data-count={queue.length}
    data-current={current.id} data-folded={minimized} aria-label={t("study.results")}>
    <button className="reader-handle" type="button" aria-expanded={!minimized}
      onClick={() => setCollapsed(!minimized)}>
      <BookOpen size={17}/>{t("study.results")} <b>{queue.length}</b>
      {minimized ? <ChevronLeft size={18}/> : <Minus size={18}/>}
    </button>
    {!minimized && <div key={current.id} className="reader-page">
      <div aria-live="polite">
        <strong>{names.get(current.player)}{current.title && " · " + current.title}</strong>
        {current.score && <b>{current.score}</b>}
        <p>{current.text}</p>
      </div>
      <footer>
        {queue.length > 1 && <button type="button" onClick={() => advance(true)}>{t("study.catchUp")}</button>}
        <button data-testid="betrayal-settlement-next" type="button" onClick={() => advance(false)}>
          {t(queue.length > 1 ? "study.nextResult" : "study.doneReading")}<ChevronRight size={16}/>
        </button>
      </footer>
    </div>}
  </aside>;
}
