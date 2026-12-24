import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../../contexts/ToastContext';
import { UI_Z_INDEX } from '../../../core/ui/zIndex';
import { getEventStreamEntries } from '../../../engine/systems/EventStreamSystem';
import { useEventStreamCursor } from '../../../engine/hooks/useEventStreamCursor';
import { useEventStreamRollback } from '../../../engine/hooks/EventStreamRollbackContext';
import type { MatchState } from '../../../engine/types';
import type { FateDominationCore, LocationId } from '../domain/types';
import { FGO_SERVANTS, fgoNobleLoadError, loadedFgoCharacter, loadedFgoNoble, preloadFgoCharacter, preloadFgoNoble, retainFgoAssets } from '../fgo-runtime/fgoPreload';
import { createFgoBattleRuntime, type FgoBattleEffect } from '../fgo-runtime/fgoCharacterRuntime';
import { createFgoSceneRuntime } from '../fgo-runtime/fgoSceneRuntime';
import { fateFgoSequencesFor, type FgoSequence } from './fgoSequence';
import { playSound } from '../../../lib/audio/useGameAudio';
import { FATE_BATTLE_IMPACT, FATE_EXCALIBUR_BEAM } from '../audio.config';
import { FateBattleFx } from './FateBattleFx';
import './fgo-effects.css';

const reportPreloadFailure = (label: string) => (error: unknown) => {
  if (!(error instanceof DOMException && error.name === 'AbortError')) console.warn(label, error);
};

function BattleMotion({ sequence, anchor, onComplete }: { sequence: Extract<FgoSequence, { kind: 'battle' }>; anchor: HTMLElement; onComplete: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [strike, setStrike] = useState<Extract<FgoBattleEffect, { kind: 'strike' }>>();
  const [impact, setImpact] = useState<Extract<FgoBattleEffect, { kind: 'impact' }>>();
  const showEffect = useCallback((effect: FgoBattleEffect) => {
    if (effect.kind === 'strike') {
      setStrike(effect);
    } else {
      playSound(FATE_BATTLE_IMPACT);
      setImpact(effect);
    }
  }, []);
  React.useLayoutEffect(() => {
    if (!layer.current) return;
    const element = layer.current;
    let frame = 0;
    const follow = () => {
      const bounds = anchor.getBoundingClientRect();
      Object.assign(element.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [anchor]);
  useEffect(() => {
    if (!host.current) { onComplete(); return; }
    const actors = sequence.actors.flatMap(actor => {
      const loaded = loadedFgoCharacter(actor.servantId);
      return loaded ? [{ ...actor, loaded }] : [];
    });
    try {
      const runtime = createFgoBattleRuntime(host.current, actors, sequence.laneCount, onComplete, showEffect);
      if (!runtime) { onComplete(); return; }
      return () => runtime.destroy();
    } catch (error) {
      console.warn('Fate 战斗演出无法播放', error);
      onComplete();
    }
  }, [sequence, onComplete, showEffect]);
  // 战斗演出层介于地图（auto）与手牌（20）之间：手牌与自机坞永远在最上层，不因演出被遮挡。
  return <div ref={layer} className="fd-fgo-battle" style={{ zIndex: 12 }} data-testid="fate-fgo-battle" aria-hidden="true">
    <div ref={host} className="fd-fgo-battle-canvas"><canvas aria-hidden="true" /></div>
    {strike && <FateBattleFx key={`strike-${strike.turnId}`} effect={strike} />}
    {impact && <FateBattleFx key={`impact-${impact.turnId}`} effect={impact} />}
  </div>;
}

function NobleMotion({ onComplete }: { onComplete: () => void }) {
  const { warning } = useToast();
  const host = useRef<HTMLDivElement>(null);
  const { t } = useTranslation('game-fate-domination');
  const finished = useRef(false);
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onComplete();
  }, [onComplete]);
  useEffect(() => {
    const loaded = loadedFgoNoble();
    if (!host.current || !loaded) {
      warning(t('ui.battlePresentation.nobleNotPlayed', { reason: t('ui.battlePresentation.nobleAssetsNotReady') }));
      finish(); return;
    }
    let alive = true;
    let beamPlayed = false;
    const beamAt = loaded.effects.timeline.find(event => event.type === 'playEffect' && event.target === '100100_beam_light')?.time;
    const fade = loaded.effects.timeline.filter(event => event.type === 'fade').sort((a, b) => b.time - a.time)[0];
    const fadeKeys = fade && (Array.isArray(fade.fadeCurve) ? fade.fadeCurve : fade.fadeCurve?.m_Curve);
    const endAt = fade && fadeKeys?.at(-1)?.value === 1
      ? Math.min(loaded.effects.duration, fade.time + fade.duration) : loaded.effects.duration;
    try {
      const runtime = createFgoSceneRuntime(host.current, loaded, {
        autoplay: true, shouldAttach: () => alive,
        onStatus: status => {
          if (!beamPlayed && alive && !finished.current && beamAt !== undefined && status.time >= beamAt && status.time < endAt) {
            beamPlayed = true;
            playSound(FATE_EXCALIBUR_BEAM);
          }
          if (alive && status.time >= endAt) finish();
        },
      });
      return () => { alive = false; runtime.destroy(); };
    } catch (error) {
      console.warn('Fate 宝具演出无法播放', error instanceof Error ? error.stack : String(error));
      warning(t('ui.battlePresentation.nobleNotPlayed', { reason: /webgl|context/i.test(String(error))
        ? t('ui.battlePresentation.webglUnavailable') : t('ui.battlePresentation.nobleStartFailed') }));
      finish();
      return () => { alive = false; };
    }
  }, [finish, t, warning]);
  return <div className="fd-fgo-noble" style={{ zIndex: UI_Z_INDEX.cinematic }} data-testid="fate-fgo-noble">
    <div ref={host} className="fd-fgo-noble-canvas" aria-hidden="true" />
    <button type="button" className="fd-fgo-noble-skip" onClick={finish}>
      <span>{t('skipNobleAnimation')}</span><span className="fd-fgo-noble-skip-arrows" aria-hidden="true">»</span>
    </button>
  </div>;
}

export function FateFgoEffects({ state, displayCore, viewerId, battleAnchors, onPlaybackChange }: {
  state: MatchState<FateDominationCore>; displayCore?: FateDominationCore; viewerId: string | null; battleAnchors?: Partial<Record<LocationId, HTMLDivElement>>; onPlaybackChange?: (playing: boolean, activeLocationId: LocationId | 'noble' | null) => void;
}) {
  const sequenceCore = displayCore ?? state.core;
  const selectedPlayer = viewerId ? state.core.players[viewerId] : undefined;
  const selected = selectedPlayer?.servantId;
  const selectedRevealed = selectedPlayer?.isRevealed;
  const entries = getEventStreamEntries(state);
  const { consumeNew } = useEventStreamCursor({ entries, consumeOnReconcile: true });
  const rollback = useEventStreamRollback();
  const [queue, setQueue] = useState<FgoSequence[]>([]);
  const [missingAssets, setMissingAssets] = useState(false);
  const { warning } = useToast();
  const { t } = useTranslation('game-fate-domination');
  useEffect(() => retainFgoAssets(), []);
  useEffect(() => {
    if (selected) void preloadFgoCharacter(selected, selectedRevealed ? 'high' : 'low').catch(reportPreloadFailure('角色素材加载失败'));
    const timer = window.setTimeout(() => {
      for (const servantId of Object.keys(FGO_SERVANTS)) {
        if (servantId !== selected) void preloadFgoCharacter(servantId, 'low').catch(reportPreloadFailure('角色素材加载失败'));
      }
      void preloadFgoNoble('low').catch(reportPreloadFailure('宝具素材加载失败'));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [selected, selectedRevealed]);
  useEffect(() => {
    if (selected === 'servant-saber' && selectedRevealed) {
      void preloadFgoNoble('high').catch(reportPreloadFailure('宝具素材加载失败'));
    }
  }, [selected, selectedRevealed]);
  useEffect(() => {
    const result = consumeNew();
    for (const entry of result.entries) {
      if (entry.event.type !== 'LOCATION_RESOLVED') continue;
      const payload = entry.event.payload as import('../domain/types').LocationResolvedEvent['payload'];
      if (payload.noblePlayerIds?.length && !loadedFgoNoble()) {
        warning(t('ui.battlePresentation.nobleNotPlayed', { reason: t(fgoNobleLoadError()
          ? 'ui.battlePresentation.nobleAssetsFailed' : 'ui.battlePresentation.nobleAssetsNotReady') }), undefined,
          { dedupeKey: `fate-noble-skipped:${entry.id}`, ttlMs: 6500 });
      }
    }
    if (result.entries.some(entry => {
      if (entry.event.type !== 'LOCATION_RESOLVED') return false;
      const payload = entry.event.payload as import('../domain/types').LocationResolvedEvent['payload'];
      if (payload.locationId === 'recon' || payload.results.length < 2 || new Set(payload.results.map(item => item.power)).size < 2) return false;
      return payload.results.some(item => {
        const player = sequenceCore.players[item.playerId];
        const servantId = player?.servantId || payload.snapshot?.participants.find(participant => participant.playerId === item.playerId)?.servantId;
        return Boolean(servantId && FGO_SERVANTS[servantId] && (player?.isRevealed || payload.snapshot?.participants.some(participant => participant.playerId === item.playerId && participant.servantId)) && !loadedFgoCharacter(servantId));
      });
    })) setMissingAssets(true);
    const sequences = result.entries.flatMap(entry => fateFgoSequencesFor(entry, sequenceCore));
    if (sequences.length || result.didReset || result.didOptimisticRollback) {
      setQueue(current => {
        const lastValid = result.didReset ? (entries.at(-1)?.id ?? -1)
          : result.didOptimisticRollback ? rollback.watermark : null;
        const retained = result.didOptimisticRollback && lastValid === null ? []
          : lastValid === null ? current : current.filter(sequence => sequence.id <= lastValid);
        return [...retained, ...sequences];
      });
    }
  }, [entries, consumeNew, sequenceCore, rollback.watermark, warning, t]);
  useEffect(() => {
    if (!missingAssets) return;
    const timer = window.setTimeout(() => setMissingAssets(false), 3500);
    return () => window.clearTimeout(timer);
  }, [missingAssets]);
  const finish = useCallback(() => setQueue(current => current.slice(1)), []);
  const active = queue[0];
  const battleAnchor = active?.kind === 'battle' ? battleAnchors?.[active.locationId] : undefined;
  const activeLocation = active ? (active.kind === 'battle' ? active.locationId : 'noble') : null;
  React.useLayoutEffect(() => { onPlaybackChange?.(Boolean(active), activeLocation); }, [active, activeLocation, onPlaybackChange]);
  useEffect(() => {
    if (active?.kind === 'battle' && !battleAnchor) finish();
  }, [active, battleAnchor, finish]);
  const notice = missingAssets ? createPortal(<div className="fd-fgo-load-notice" style={{ zIndex: UI_Z_INDEX.hint }} role="status">{t('ui.battlePresentation.assetsNotReady')}</div>, document.body) : null;
  if (!active) return notice;
  if (active.kind === 'battle') return <>{notice}{battleAnchor ? createPortal(
    <BattleMotion key={`${active.id}-${active.actors.map(actor => actor.playerId).join('-')}`} sequence={active} anchor={battleAnchor} onComplete={finish} />, document.body,
  ) : null}</>;
  return <>{notice}{createPortal(<NobleMotion key={active.id} onComplete={finish} />, document.body)}</>;
}
