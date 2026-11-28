import { describe, expect, it } from 'vitest';
import { replayMatchStateEvents } from '../../../engine/pipeline';
import { SmashUpDomain } from '../domain';
import { buildActionPlayedEvent } from '../domain/actionPlayEvent';
import { reduce } from '../domain/reduce';
import { SU_EVENTS } from '../domain/types';
import { makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState } from './helpers';

describe('持续行动实体的事件回放', () => {
    const instanceId = 'temple:0:10:1';
    const initial = () => makeMatchState(makeState({
        players: { '0': makePlayer('0', { hand: [{ ...makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '0'),
            provenance: { ownerId: '0', defaultDestination: { zone: 'discard', playerId: '0' }, sourceControllerId: '1' } }] }), '1': makePlayer('1') },
        bases: [makeBase('base_a')],
    }));
    const played = () => buildActionPlayedEvent({ playerId: '0', cardUid: 'temple', defId: 'ancient_incas_temple_of_the_sun',
        ownerId: '0', actionPlayOrdinal: 1, targetBaseIndex: 0, timestamp: 10 });
    const ready = { type: SU_EVENTS.ACTION_RESOLUTION_READY, payload: { instanceId }, timestamp: 11 } as const;
    const finalized = { type: SU_EVENTS.ACTION_RESOLUTION_FINALIZED, payload: { instanceId }, timestamp: 12 } as const;

    it('附着事件原子消费结算中的原牌，事务仍可回放完成', () => {
        const start = initial();
        const pending = replayMatchStateEvents(SmashUpDomain, start, [played()]);
        expect(pending.core.resolvingActions?.map(entry => entry.card.uid)).toEqual(['temple']);
        const attach = { type: SU_EVENTS.ONGOING_ATTACHED, payload: { cardUid: 'temple', defId: 'ancient_incas_temple_of_the_sun',
            ownerId: '0', targetType: 'base', targetBaseIndex: 0 }, timestamp: 10 } as const;
        const bodyDone = { type: SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED, payload: { instanceId, opened: [], completed: ['body'] }, timestamp: 11 } as const;
        const result = replayMatchStateEvents(SmashUpDomain, pending, [attach, bodyDone, ready, finalized] as any);
        expect(result.core.resolvingActions ?? []).toHaveLength(0);
        expect(result.core.bases[0].ongoingActions.map(action => action.uid)).toEqual(['temple']);
        expect(result.core.bases[0].ongoingActions[0].provenance).toEqual({
            ownerId: '0', defaultDestination: { zone: 'discard', playerId: '0' }, sourceControllerId: '1',
        });
        expect(result.core.players['0'].discard).toHaveLength(0);
        expect(result.sys.resolution?.frames ?? []).toHaveLength(0);
    });

    it('反制事实保留原实体直到最终弃置，回放后仍只有一张', () => {
        const countered = { type: SU_EVENTS.ACTION_COUNTERED, payload: { actionResolutionInstanceId: instanceId,
            playerId: '0', cardUid: 'temple', defId: 'ancient_incas_temple_of_the_sun', ownerId: '0',
            counteredByPlayerId: '1', counteredByDefId: 'geeks_force_of_wil', reason: 'action_counter' }, timestamp: 11 } as const;
        const pending = replayMatchStateEvents(SmashUpDomain, initial(), [played(), countered] as any);
        expect(pending.core.resolvingActions?.map(entry => entry.card.uid)).toEqual(['temple']);
        expect(pending.core.players['0'].discard).toHaveLength(0);
        const result = replayMatchStateEvents(SmashUpDomain, pending, [ready, finalized] as any);
        expect(result.core.resolvingActions ?? []).toHaveLength(0);
        expect(result.core.players['0'].discard.map(card => card.uid)).toEqual(['temple']);
        expect(result.core.players['0'].discard[0].provenance).toEqual({
            ownerId: '0', defaultDestination: { zone: 'discard', playerId: '0' }, sourceControllerId: '1',
        });
        expect(result.sys.resolution?.frames ?? []).toHaveLength(0);
    });

    it.each(['discard', 'transfer', 'top', 'bottom', 'clear', 'stored'] as const)('持续行动从基地进入 %s 后保留原牌来源快照', destination => {
        const start = reduce(initial().core, played());
        const attached = reduce(start, { type: SU_EVENTS.ONGOING_ATTACHED, payload: {
            cardUid: 'temple', defId: 'ancient_incas_temple_of_the_sun', ownerId: '0', targetType: 'base', targetBaseIndex: 0,
        }, timestamp: 11 } as any);
        const payload = { cardUid: 'temple', defId: 'ancient_incas_temple_of_the_sun', ownerId: '0', reason: 'test' };
        const event = destination === 'discard'
            ? { type: SU_EVENTS.ONGOING_DETACHED, payload, timestamp: 12 }
            : destination === 'transfer'
                ? { type: SU_EVENTS.CARD_TRANSFERRED, payload: { ...payload, fromPlayerId: '0', toPlayerId: '1' }, timestamp: 12 }
                : destination === 'clear'
                    ? { type: SU_EVENTS.BASE_CLEARED, payload: { baseIndex: 0, baseDefId: 'base_a' }, timestamp: 12 }
                    : destination === 'stored'
                        ? { type: SU_EVENTS.CARD_STORED, payload: { ...payload, playerId: '0', from: 'play', sourceBaseIndex: 0, sourceCardKind: 'baseOngoingAction' }, timestamp: 12 }
                        : { type: destination === 'top' ? SU_EVENTS.CARD_TO_DECK_TOP : SU_EVENTS.CARD_TO_DECK_BOTTOM, payload, timestamp: 12 };
        const result = reduce(attached, event as any);
        const card = destination === 'discard' || destination === 'clear' ? result.players['0'].discard[0]
            : destination === 'transfer' ? result.players['1'].hand[0]
                : destination === 'stored' ? result.players['0'].storedCards?.[0] : result.players['0'].deck[0];
        expect(card?.uid).toBe('temple');
        expect(card?.provenance).toEqual({ ownerId: '0', defaultDestination: { zone: 'discard', playerId: '0' }, sourceControllerId: '1' });
    });

    it('附着随从的行动离场时保留来源快照', () => {
        const provenance = { ownerId: '0', defaultDestination: { zone: 'discard' as const, playerId: '0' }, sourceControllerId: '1' };
        const state = makeState({ players: { '0': makePlayer('0', { hand: [
            { ...makeCard('power', 'superheroes_expanded_power', 'action', '0'), provenance },
        ] }), '1': makePlayer('1') }, bases: [makeBase('base_a', [makeMinion('host', 'robot_warbot', '0', 1)])] });
        const playedCard = reduce(state, buildActionPlayedEvent({ playerId: '0', cardUid: 'power', defId: 'superheroes_expanded_power',
            ownerId: '0', targetBaseIndex: 0, targetMinionUid: 'host', actionPlayOrdinal: 1, timestamp: 1 }));
        const attached = reduce(playedCard, { type: SU_EVENTS.ONGOING_ATTACHED, payload: {
            cardUid: 'power', defId: 'superheroes_expanded_power', ownerId: '0', targetType: 'minion', targetBaseIndex: 0, targetMinionUid: 'host',
        }, timestamp: 2 } as any);
        expect(attached.bases[0].minions[0].attachedActions[0].provenance).toEqual(provenance);
        const removed = reduce(attached, { type: SU_EVENTS.ONGOING_DETACHED, payload: {
            cardUid: 'power', defId: 'superheroes_expanded_power', ownerId: '0', reason: 'test',
        }, timestamp: 3 } as any);
        expect(removed.players['0'].discard[0].provenance).toEqual(provenance);
    });
});
