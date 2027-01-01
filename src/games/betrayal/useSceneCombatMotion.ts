import { resolveInventoryEffectId } from './possessionEffects';
import React from 'react';
import { useVisualEventStream } from '../../components/game/framework/hooks/useVisualEventStream';
import type { EventStreamEntry } from '../../engine/types';
import type { BetrayalEvent } from './events';
import type { SceneCombatMotion } from './threeRoomScene';

export function useSceneCombatMotion(entries: EventStreamEntry[], reducedMotion: boolean, rollbackRevision = 0, attackReady = true, fire?: () => void) {
    const [motions, setMotions] = React.useState<SceneCombatMotion[]>([]);
    const motion = motions[0];
    const previousRevision = React.useRef(rollbackRevision);
    const { consumeNew, resetToLatest } = useVisualEventStream({
        entries, strategy: 'requiredSequence', consumeInitialEntries: false, consumeOnReconcile: true,
    });

    React.useLayoutEffect(() => {
        const revisionChanged = previousRevision.current !== rollbackRevision;
        previousRevision.current = rollbackRevision;
        if (revisionChanged) resetToLatest(true);
        const delta = consumeNew();
        if (delta.didReset || delta.didOptimisticRollback) {
            setMotions([]);
            return;
        }
        const nextMotions: SceneCombatMotion[] = [];
        for (const entry of delta.entries) {
            const event = entry.event as BetrayalEvent;
            if (event.type === 'MONSTER_ATTACK_HERO_RESOLVED') {
                nextMotions.push({
                    id: `${rollbackRevision}:${entry.id}`, kind: 'attack',
                    sourceId: `monster:${event.payload.monsterId}`,
                    targetId: `player:${event.payload.targetPlayerId}`,
                    durationMs: reducedMotion ? 0 : 1100,
                });
            } else if (event.type === 'HAUNT_ATTACK_RESOLVED'
                && (event.payload.defenderPlayerId || event.payload.defenderMonsterId)) {
                const weapon = resolveInventoryEffectId(event.payload.weaponCardId ?? '');
                nextMotions.push({
                    id: `${rollbackRevision}:${entry.id}`, kind: 'attack',
                    contact: (event.payload.damageToAttacker ?? 0) > 0 ? 'source'
                        : event.payload.outcome === 'no-damage' ? 'none' : 'target',
                    projectile: weapon === 'gun' ? 'bullet'
                        : weapon === 'crossbow' ? 'bolt' : undefined,
                    sourceId: `player:${event.payload.attackerPlayerId}`,
                    targetId: event.payload.defenderMonsterId
                        ? `monster:${event.payload.defenderMonsterId}`
                        : `player:${event.payload.defenderPlayerId}`,
                    durationMs: reducedMotion ? 0 : weapon === 'gun' ? 620 : 1100,
                });
            } else if (event.type === 'MUMMY_ATTACK_REWARD_RESOLVED' && event.payload.choice === 'steal') {
                nextMotions.push({
                    id: `${rollbackRevision}:${entry.id}`, kind: 'steal',
                    itemId: event.payload.stolenCardId,
                    sourceId: `player:${event.payload.defenderPlayerId}`,
                    targetId: `monster:${event.payload.monsterId}`,
                    durationMs: reducedMotion ? 0 : 2000,
                });
            }
        }
        if (revisionChanged || nextMotions.length) setMotions(current => revisionChanged ? nextMotions : [...current, ...nextMotions]);
    }, [entries, consumeNew, resetToLatest, reducedMotion, rollbackRevision]);

    const fired = React.useRef<SceneCombatMotion | undefined>(undefined);
    React.useLayoutEffect(() => {
        if (attackReady && motion?.projectile === 'bullet' && fired.current !== motion) {
            fired.current = motion;
            fire?.();
        }
    }, [motion, attackReady, fire]);

    React.useEffect(() => {
        if (!motion) return;
        if (motion.kind === 'attack' && !attackReady) return;
        if (motion.kind === 'steal' && motion.itemId !== 'mummy-girl-token') return;
        const timer = window.setTimeout(() => {
            setMotions(current => current[0]?.id === motion.id ? current.slice(1) : current);
        }, motion.durationMs + 100);
        return () => window.clearTimeout(timer);
    }, [motion, attackReady]);

    const complete = React.useCallback((id: string) => {
        setMotions(current => current[0]?.id === id ? current.slice(1) : current);
    }, []);
    return React.useMemo(() => motion && (motion.kind !== 'attack' || attackReady)
        ? { ...motion, onPresentationComplete: complete } : undefined, [motion, complete, attackReady]);
}
