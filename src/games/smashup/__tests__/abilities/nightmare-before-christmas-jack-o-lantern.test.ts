import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { getDrawPhaseBonus, interceptEvent } from '../../domain/ongoingEffects';
import { SU_EVENTS } from '../../domain/types';
import { reduceCardsDrawnEvent, reduceMunchkinTreasureRewardDistributedEvent } from '../../domain/reduce';
import { makeBase, makeCard, makeMatchState, makeMinion, makeState } from '../helpers';
import { runCommand } from '../testRunner';

const JACK_O_LANTERN = 'nightmare_before_christmas_jack_o_lantern_in_the_box';

function stateWithJack(hostController: string, actionController: string) {
    return makeState({
        bases: [makeBase('test_base', [makeMinion('host', 'nightmare_before_christmas_sally', hostController, 3, {
            attachedActions: [{ uid: 'jack', defId: JACK_O_LANTERN, ownerId: actionController }],
        })])],
    });
}

describe('Jack-O’lantern-in-the-Box', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it.each(['all', 'partial'] as const)('抽牌限制的 %s 弃置应按卡牌拥有者分配并保留其他抽牌', (mode) => {
        const state = stateWithJack('0', '1');
        state.players['0'] = { ...state.players['0'], deck: [
            makeCard('borrowed', 'wizard_neophyte', 'minion', '1'),
            makeCard('own', 'pirate_first_mate', 'minion', '0'),
        ] };
        const event = {
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: '0', count: 2, cardUids: ['borrowed', 'own'],
                ...(mode === 'all' ? { discardInstead: true } : { discardCardUids: ['borrowed'] }) }, timestamp: 1,
        } as any;
        const next = reduceCardsDrawnEvent(state, event);
        expect(next.players['1'].discard.map(card => card.uid)).toEqual(['borrowed']);
        expect(next.players['0'].discard.map(card => card.uid)).toEqual(mode === 'all' ? ['own'] : []);
        expect(next.players['0'].hand.map(card => card.uid)).toEqual(mode === 'partial' ? ['own'] : []);
        expect(next.players['0'].deck).toHaveLength(0);
    });

    it('控制者不是宿主控制者时，额外抽牌会进弃牌堆，回收留在弃牌堆，回手改为弃置', () => {
        const state = stateWithJack('0', '1');
        state.players['0'] = {
            ...state.players['0'],
            discard: [makeCard('recovered', 'test_action', 'action', '0')],
        };

        expect(interceptEvent(state, {
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: '0', count: 1, cardUids: ['drawn'] },
            timestamp: 1,
        } as any)).toMatchObject({ payload: { discardInstead: true } });
        expect(interceptEvent(state, {
            type: SU_EVENTS.CARD_RECOVERED_FROM_DISCARD,
            payload: { playerId: '0', cardUids: ['recovered'], reason: 'test' },
            timestamp: 2,
        } as any)).toBeNull();
        expect(interceptEvent(state, {
            type: SU_EVENTS.MINION_RETURNED,
            payload: { minionUid: 'returned', minionDefId: 'test_minion', fromBaseIndex: 0, toPlayerId: '0', reason: 'test' },
            timestamp: 3,
        } as any)).toMatchObject({ payload: { discardInstead: true } });
        expect(interceptEvent(state, {
            type: SU_EVENTS.MADNESS_DRAWN,
            payload: { playerId: '0', count: 1, cardUids: ['madness'], reason: 'test' },
            timestamp: 4,
        } as any)).toMatchObject({ payload: { discardInstead: true } });
        expect(interceptEvent(state, {
            type: SU_EVENTS.MUNCHKIN_TREASURES_DRAWN,
            payload: { playerId: '0', count: 1, reason: 'test' },
            timestamp: 5,
        } as any)).toMatchObject({ payload: { discardInstead: true } });
        expect(interceptEvent(state, {
            type: SU_EVENTS.CARD_TRANSFERRED,
            payload: { cardUid: 'transferred', defId: 'test_action', fromPlayerId: '1', toPlayerId: '0', reason: 'test' },
            timestamp: 6,
        } as any)).toMatchObject({ payload: { destination: 'discard' } });
        expect(interceptEvent(state, {
            type: SU_EVENTS.MUNCHKIN_MONSTER_DEFEATED,
            payload: { playerId: '0', baseIndex: 0, monsterUid: 'monster', reason: 'test' },
            timestamp: 7,
        } as any)).toMatchObject({ payload: { discardTreasureReward: true } });
        expect(interceptEvent(state, {
            type: SU_EVENTS.ONGOING_DETACHED,
            payload: { cardUid: 'detached', defId: 'test_ongoing', ownerId: '0', destination: 'hand', reason: 'test' },
            timestamp: 8,
        } as any)).toMatchObject({ payload: { destination: 'discard' } });

        const drawState = stateWithJack('0', '1');
        drawState.players['0'] = {
            ...drawState.players['0'],
            deck: [makeCard('drawn', 'test_action', 'action', '0')],
        };
        const blockedDraw = interceptEvent(drawState, {
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: '0', count: 1, cardUids: ['drawn'] },
            timestamp: 9,
        } as any);
        const reducedDraw = reduceCardsDrawnEvent(drawState, blockedDraw as any);
        expect(reducedDraw.players['0'].hand).toHaveLength(0);
        expect(reducedDraw.players['0'].discard.map(card => card.uid)).toEqual(['drawn']);
    });

    it('限制只在宿主控制者自己的回合生效，并保留抽牌阶段基础两张', () => {
        const state = stateWithJack('0', '1');
        const drawTwo = {
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: '0', count: 2, cardUids: ['drawn-a', 'drawn-b'], drawPhase: 'draw_two_cards' },
            timestamp: 4,
        } as any;

        expect(interceptEvent(state, drawTwo)).toBeUndefined();
        expect(interceptEvent(state, {
            ...drawTwo,
            payload: { ...drawTwo.payload, count: 3, cardUids: ['a', 'b', 'c'] },
        })).toMatchObject({
            payload: { count: 3, discardCardUids: ['c'] },
        });
        expect(interceptEvent({ ...state, currentPlayerIndex: 1 }, {
            type: SU_EVENTS.CARDS_DRAWN,
            payload: { playerId: '0', count: 1, cardUids: ['drawn'] },
            timestamp: 5,
        } as any)).toBeUndefined();
    });

    it('控制该随从时，在抽两张牌阶段额外抽一张；同一玩家受另一张杰克限制时不再额外抽', () => {
        const controlled = stateWithJack('0', '0');
        expect(getDrawPhaseBonus(controlled, '0')).toBe(1);
        expect(getDrawPhaseBonus(controlled, '1')).toBe(0);

        const conflicting = makeState({
            bases: [makeBase('test_base', [
                makeMinion('own-host', 'nightmare_before_christmas_sally', '0', 3, {
                    attachedActions: [{ uid: 'own-jack', defId: JACK_O_LANTERN, ownerId: '0' }],
                }),
                makeMinion('opponent-host', 'nightmare_before_christmas_sally', '0', 3, {
                    attachedActions: [{ uid: 'opponent-jack', defId: JACK_O_LANTERN, ownerId: '1' }],
                }),
            ])],
        });
        expect(getDrawPhaseBonus(conflicting, '0')).toBe(0);
    });

    it('附着在自己控制的角色上时，回合结束真实抽牌阶段抽三张', () => {
        const state = stateWithJack('1', '1');
        state.currentPlayerIndex = 1;
        state.players['1'] = { ...state.players['1'], deck: [
            makeCard('draw-1', 'pirate_first_mate', 'minion', '1'),
            makeCard('draw-2', 'pirate_first_mate', 'minion', '1'),
            makeCard('draw-3', 'pirate_first_mate', 'minion', '1'),
        ] };
        const result = runCommand(makeMatchState(state), { type: 'ADVANCE_PHASE', playerId: '1', payload: {} } as any);
        expect(result.success, result.error).toBe(true);
        expect(result.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARDS_DRAWN, payload: expect.objectContaining({ playerId: '1', count: 3 }),
        }));
        expect(result.finalState.core.players['1'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2', 'draw-3']);
    });

    it('Munchkin 自动分发时把本应进入受限手牌的宝藏改放其弃牌堆', () => {
        const state = stateWithJack('0', '1');
        const reward = {
            baseIndex: 0,
            baseDefId: 'test_base',
            treasureCards: [
                { uid: 'blocked-reward', defId: 'munchkin_treasure_dwarf_hireling', type: 'minion' as const },
                { uid: 'allowed-reward', defId: 'munchkin_treasure_halfling_hireling', type: 'minion' as const },
            ],
            eligiblePlayerIds: ['0', '1'],
            nextRecipientIndex: 0,
            reason: 'test',
        };
        const result = reduceMunchkinTreasureRewardDistributedEvent({
            ...state,
            pendingMunchkinTreasureReward: reward,
            treasureDeck: ['remaining_treasure'],
        }, {
            type: SU_EVENTS.MUNCHKIN_TREASURE_REWARD_DISTRIBUTED,
            payload: { baseIndex: 0, reason: 'test' },
            timestamp: 7,
        } as any);

        expect(result.players['0'].hand).toHaveLength(0);
        expect(result.players['0'].discard.map(card => card.uid)).toEqual(['blocked-reward']);
        expect(result.players['1'].hand).toHaveLength(1);
        expect(result.players['1'].hand[0].uid).toBe('allowed-reward');
        expect(result.treasureDeck).toEqual(['remaining_treasure']);
        expect(result.pendingMunchkinTreasureReward).toBeUndefined();
    });
});
