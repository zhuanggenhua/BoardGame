import './manor/mirror.css';
import { scenarioArt } from './scenarioArt';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreviewTooltip } from '../../components/game/framework/widgets/CardPreviewTooltip';
import { getBetrayalEventPreviewRef } from './cardPreviewRef';
import type { BetrayalCore, BetrayalExplorerSummary, BetrayalTraitKey } from './game';
import { TRAIT_LABEL_LOCAL } from './traitTrackSurface';

type MirrorRuntime = NonNullable<BetrayalCore['scenarioRuntime']['uponReflection']>;
const selectClass = 'mirror-choice';

export function BetrayalMirrorHauntSurface({
  core, viewerPlayerId, explorers, canAct, onHint, onBreakCurse,
}: {
  core: BetrayalCore;
  viewerPlayerId: string | null;
  explorers: BetrayalExplorerSummary[];
  canAct: boolean;
  onHint: (eventName: string, targetPlayerId: string) => void;
  onBreakCurse: (trait: BetrayalTraitKey, omenId: string) => void;
}) {
  const { t, i18n } = useTranslation('game-betrayal');
  const [eventName, setEventName] = React.useState('');
  const [targetPlayerId, setTargetPlayerId] = React.useState('');
  const [trait, setTrait] = React.useState<BetrayalTraitKey | ''>('');
  const [omenId, setOmenId] = React.useState('');
  const mirror: MirrorRuntime | undefined = core.scenarioRuntime.uponReflection;
  if (core.phase !== 'haunt' || !mirror || !viewerPlayerId) return null;

  const isRevealer = viewerPlayerId === mirror.revealerPlayerId;
  const isCurrent = core.currentPlayer === viewerPlayerId;
  const secret = isRevealer ? mirror.secretCombination : null;
  const receivedHints = mirror.hintedEvents.filter((hint) => hint.targetPlayerId === viewerPlayerId);
  const livingHeroes = explorers.filter((explorer) => explorer.playerId !== mirror.revealerPlayerId
    && !core.scenarioRuntime.deadExplorerPlayerIds.includes(explorer.playerId));
  const omens = core.currentExplorer.inventory.filter((card) => card.kind === 'omen');
  const room = core.rooms.find((item) => item.id === core.currentExplorer.roomId);
  const hintUsed = core.usedCardIdsThisTurn.includes('give-mirror-hint') || mirror.hintedEvents.some((hint) => (
    hint.revealerPlayerId === viewerPlayerId && hint.turnNumber === core.turnNumber
  ));
  const canHint = isRevealer && isCurrent && canAct && !hintUsed
    && core.eventOrder.some((event) => event.name === eventName)
    && livingHeroes.some((hero) => hero.playerId === targetPlayerId);
  const canBreak = !isRevealer && isCurrent && canAct
    && !core.scenarioRuntime.deadExplorerPlayerIds.includes(viewerPlayerId)
    && !core.usedCardIdsThisTurn.includes('break-mirror-curse')
    && trait !== '' && omens.some((omen) => omen.id === omenId);

  if (!secret && !isCurrent && !receivedHints.length) return null;
  return (
    <section data-testid="betrayal-mirror-haunt" className="mirror-ritual">
      <img aria-hidden="true" alt="" src={scenarioArt('uponReflection')} />
      <div className="mirror-controls">
      {secret ? <div data-testid="betrayal-mirror-secret">{t('mirrorHint.secret', { trait: TRAIT_LABEL_LOCAL[secret.trait], omen: secret.omenName, room: secret.roomName })}</div> : null}
      {receivedHints.length > 0 ? <div className="max-h-32 overflow-y-auto">{receivedHints.map((hint, index) => <div key={`${hint.turnNumber}-${hint.eventName}-${index}`} data-testid="betrayal-mirror-received-hint">
        {t('mirrorHint.received')}：<CardPreviewTooltip previewRef={getBetrayalEventPreviewRef(hint.eventName)} locale={i18n.resolvedLanguage ?? i18n.language}>{hint.eventName}</CardPreviewTooltip>
        <p>{hint.eventText}</p>
      </div>)}</div> : null}
      {isCurrent && isRevealer ? <div className="mirror-options">
        <label>{t('mirrorHint.event')} <select aria-label={t('mirrorHint.eventLabel')} value={eventName} onChange={(event) => setEventName(event.target.value)} className={selectClass}><option value="">{t('mirrorHint.select')}</option>{core.eventOrder.map((event, index) => <option key={`${event.name}-${index}`} value={event.name}>{event.name}</option>)}</select></label>
        <label>{t('mirrorHint.target')} <select aria-label={t('mirrorHint.targetLabel')} value={targetPlayerId} onChange={(event) => setTargetPlayerId(event.target.value)} className={selectClass}><option value="">{t('mirrorHint.select')}</option>{livingHeroes.map((hero) => <option key={hero.playerId} value={hero.playerId}>{hero.displayName}</option>)}</select></label>
        <button type="button" disabled={!canHint} onClick={() => onHint(eventName, targetPlayerId)}>{t('mirrorHint.give')}</button>
        {hintUsed ? <span role="status">{t('mirrorHint.given')}</span> : null}
        {eventName ? <p className="mirror-event">{core.eventOrder.find((event) => event.name === eventName)?.description}</p> : null}
      </div> : null}
      {isCurrent && !isRevealer ? <div className="mirror-options">
        <span className="mirror-room">{t('mirrorHint.currentRoom', { room: room?.name ?? t('mirrorHint.unknownRoom') })}</span>
        <label>{t('mirrorHint.trait')} <select aria-label={t('mirrorHint.traitLabel')} value={trait} onChange={(event) => setTrait(event.target.value as BetrayalTraitKey | '')} className={selectClass}><option value="">{t('mirrorHint.select')}</option>{(['might', 'speed', 'sanity', 'knowledge'] as const).map((item) => <option key={item} value={item}>{TRAIT_LABEL_LOCAL[item]}</option>)}</select></label>
        <label>{t('mirrorHint.omen')} <select aria-label={t('mirrorHint.omenLabel')} value={omenId} onChange={(event) => setOmenId(event.target.value)} className={selectClass}><option value="">{t('mirrorHint.select')}</option>{omens.map((omen) => <option key={omen.id} value={omen.id}>{omen.name}</option>)}</select></label>
        <button type="button" disabled={!canBreak} onClick={() => { if (trait) onBreakCurse(trait, omenId); }}>{t('mirrorHint.break')}</button>
      </div> : null}
      </div>
    </section>
  );
}
