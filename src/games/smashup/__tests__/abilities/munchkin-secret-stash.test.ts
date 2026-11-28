import { beforeAll, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { fireTriggers } from '../../domain/ongoingEffects';
import { reduce } from '../../domain/reducer';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import {
    applyEvents,
    getSimpleChoicePrompt,
    makeBase,
    makeCard,
    makeMatchState,
    makePlayer,
    makeState,
    respondToPromptOption,
} from '../helpers';
import { runCommand } from '../testRunner';

const SECRET_STASH = 'munchkin_thieves_secret_stash';
const FIXED_RANDOM = {
    random: () => 0.5,
    d: () => 1,
    range: (min: number) => min,
    shuffle: <T>(items: T[]) => [...items],
};

beforeAll(() => {
    resetAbilityInit();
    initAllAbilities();
});

describe('Munchkin Thieves Secret Stash', () => {
    it('打出时储存宝藏牌库顶三张，拥有者回合开始取回一张', () => {
        const core = makeState({
            nextUid: 50,
            treasureDeck: [
                'munchkin_treasure_wishing_ring',
                'munchkin_treasure_dwarf_hireling',
                'munchkin_treasure_bag_of_caltrops',
                'munchkin_treasure_crossbow',
            ],
            players: {
                '0': makePlayer('0', { hand: [makeCard('stash-card', SECRET_STASH, 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_mines')],
        });

        const played = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'stash-card', targetBaseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].storedCards?.map(card => [card.defId, card.storedUnderUid])).toEqual([
            ['munchkin_treasure_wishing_ring', 'stash-card'],
            ['munchkin_treasure_dwarf_hireling', 'stash-card'],
            ['munchkin_treasure_bag_of_caltrops', 'stash-card'],
        ]);
        expect(played.finalState.core.treasureDeck).toEqual(['munchkin_treasure_crossbow']);

        const opponentTurn = fireTriggers(played.finalState.core, 'onTurnStart', {
            state: played.finalState.core,
            playerId: '1',
            random: FIXED_RANDOM,
            now: 20,
        });
        expect(opponentTurn.events).toEqual([]);

        const ownerTurn = fireTriggers(played.finalState.core, 'onTurnStart', {
            state: played.finalState.core,
            playerId: '0',
            random: FIXED_RANDOM,
            now: 21,
        });
        expect(ownerTurn.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.STORED_CARD_RELEASED,
            payload: expect.objectContaining({
                playerId: '0',
                cardUid: played.finalState.core.players['0'].storedCards?.[0]?.uid,
                destination: 'hand',
            }),
        }));
        const afterTurnStart = applyEvents(played.finalState.core, ownerTurn.events);
        expect(afterTurnStart.players['0'].hand).toContainEqual(expect.objectContaining({
            defId: 'munchkin_treasure_wishing_ring',
        }));
        expect(afterTurnStart.players['0'].storedCards).toHaveLength(2);
    });

    it('仅剩一张时可消灭藏匿处并立即打出该宝藏牌', () => {
        const stored = {
            ...makeCard('stored-wish', 'munchkin_treasure_wishing_ring', 'action', '0'),
            storedByPlayerId: '0',
            storedUnderUid: 'stash-on-base',
            storedUnderDefId: SECRET_STASH,
            reason: SECRET_STASH,
        };
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { storedCards: [stored] as any }),
                '1': makePlayer('1'),
            },
            treasureDeck: [],
            bases: [makeBase({
                defId: 'base_the_mines',
                ongoingActions: [{ uid: 'stash-on-base', defId: SECRET_STASH, ownerId: '0' }],
            })],
        }));

        const talent = runCommand(state, {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { ongoingCardUid: 'stash-on-base', baseIndex: 0 },
        } as any, FIXED_RANDOM);

        expect(talent.success, talent.error).toBe(true);
        expect(talent.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.ONGOING_DETACHED,
            payload: expect.objectContaining({
                cardUid: 'stash-on-base',
                isDestruction: true,
                reason: `${SECRET_STASH}_talent`,
            }),
        }));
        const extraActionPrompt = getSimpleChoicePrompt(talent.finalState, 'smashup_immediate_extra_action');
        expect(extraActionPrompt.options.map((option: any) => option.value?.cardUid)).toContain('stored-wish');

        const played = respondToPromptOption(
            talent.finalState,
            option => option.value?.cardUid === 'stored-wish',
            '秘密藏匿处打出唯一储存宝藏',
            '0',
            FIXED_RANDOM,
        );

        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].storedCards).toBeUndefined();
        expect(played.finalState.core.players['0'].vp).toBe(1);
        expect(played.finalState.core.treasureDeck?.at(-1)).toBe('munchkin_treasure_wishing_ring');
        expect(played.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'stored-wish') ?? false).toBe(false);
    });

    it('秘密藏匿处离场时将其余储存牌放回拥有者弃牌堆', () => {
        const stored = {
            ...makeCard('stored-dwarf', 'munchkin_treasure_dwarf_hireling', 'minion', '0'),
            storedByPlayerId: '0',
            storedUnderUid: 'scoring-stash',
            storedUnderDefId: SECRET_STASH,
            reason: SECRET_STASH,
        };
        const core = makeState({
            players: {
                '0': makePlayer('0', { storedCards: [stored] as any }),
                '1': makePlayer('1'),
            },
            bases: [makeBase({
                defId: 'base_the_mines',
                ongoingActions: [{ uid: 'scoring-stash', defId: SECRET_STASH, ownerId: '0' }],
            })],
        });

        const cleared = reduce(core, {
            type: SU_EVENTS.BASE_CLEARED,
            payload: { baseIndex: 0, baseDefId: 'base_the_mines' },
            timestamp: 22,
        } as any);

        expect(cleared.players['0'].storedCards).toBeUndefined();
        expect(cleared.players['0'].discard).toContainEqual(expect.objectContaining({
            uid: 'stored-dwarf',
            defId: 'munchkin_treasure_dwarf_hireling',
        }));
    });
});
