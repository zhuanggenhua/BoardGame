import React from 'react';
import { useVisualEventStream } from '../../components/game/framework/hooks/useVisualEventStream';
import type { EventStreamEntry } from '../../engine/types';
import type { BetrayalEvent } from './events';
import type { SceneCombatMotion } from './threeRoomScene';

export function useSceneCombatMotion(entries: EventStreamEntry[], reducedMotion: boolean) {
    const [motion, setMotion] = React.useState<SceneCombatMotion>();
    const { consumeNew } = useVisualEventStream({
        entries, strategy: 'requiredSequence', consumeInitialEntries: false, consumeOnReconcile: true,
    });

    React.useLayoutEffect(() => {
        const delta = consumeNew();
        if (delta.didReset || delta.didOptimisticRollback) {
            setMotion(undefined);
            return;
        }
        for (const entry of delta.entries) {
            const event = entry.event as BetrayalEvent;
            if (event.type === 'MONSTER_ATTACK_HERO_RESOLVED') {
                setMotion({
                    id: String(entry.id), kind: 'attack',
                    sourceId: `monster:${event.payload.monsterId}`,
                    targetId: `player:${event.payload.targetPlayerId}`,
                    durationMs: reducedMotion ? 0 : 1100,
                });
            } else if (event.type === 'HAUNT_ATTACK_RESOLVED'
                && (event.payload.defenderPlayerId || event.payload.defenderMonsterId)) {
                setMotion({
                    id: String(entry.id), kind: 'attack',
                    projectile: /^(gun)(?:-\d+)?$/.test(event.payload.weaponCardId ?? '') ? 'bullet'
                        : /^(crossbow)(?:-\d+)?$/.test(event.payload.weaponCardId ?? '') ? 'bolt' : undefined,
                    sourceId: `player:${event.payload.attackerPlayerId}`,
                    targetId: event.payload.defenderMonsterId
                        ? `monster:${event.payload.defenderMonsterId}`
                        : `player:${event.payload.defenderPlayerId}`,
                    durationMs: reducedMotion ? 0 : 1100,
                });
            } else if (event.type === 'MUMMY_ATTACK_REWARD_RESOLVED' && event.payload.choice === 'steal') {
                setMotion({
                    id: String(entry.id), kind: 'steal',
                    itemId: event.payload.stolenCardId,
                    sourceId: `player:${event.payload.defenderPlayerId}`,
                    targetId: `monster:${event.payload.monsterId}`,
                    durationMs: reducedMotion ? 0 : 2000,
                });
            }
        }
    }, [entries, consumeNew, reducedMotion]);

    React.useEffect(() => {
        if (!motion) return;
        const timer = window.setTimeout(() => {
            setMotion(current => current?.id === motion.id ? undefined : current);
        }, motion.durationMs + 100);
        return () => window.clearTimeout(timer);
    }, [motion]);

    return motion;
}
