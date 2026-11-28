import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import {
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPromptOption,
} from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

describe('On your turn active base abilities', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('Agrabah Bazaar can only activate once during the player’s turn', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('action-cost', 'aladdin_wish', 'action', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_agrabah_bazaar', [makeMinion('guard', 'aladdin_palace_guard', '0', 2)])],
        });
        const firstUse = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_BASE_ABILITY,
            playerId: '0',
            payload: { baseIndex: 0 },
        }, defaultTestRandom);
        const cost = respondToPromptOption(
            firstUse.finalState,
            option => option.value?.cardUid === 'action-cost',
            'Agrabah Bazaar pays its action-card cost',
            '0',
            defaultTestRandom,
        );
        const firstCounter = respondToPromptOption(
            cost.finalState,
            option => option.value?.minionUid === 'guard',
            'Agrabah Bazaar places its first counter',
            '0',
            defaultTestRandom,
        );
        const secondCounter = respondToPromptOption(
            firstCounter.finalState,
            option => option.value?.minionUid === 'guard',
            'Agrabah Bazaar places its second counter',
            '0',
            defaultTestRandom,
        );
        const repeated = runCommand(secondCounter.finalState, {
            type: SU_COMMANDS.USE_BASE_ABILITY,
            playerId: '0',
            payload: { baseIndex: 0 },
        }, defaultTestRandom);

        expect(firstUse.success, firstUse.error).toBe(true);
        expect(repeated.success).toBe(false);
        expect(repeated.error).toContain('本回合已使用');
    });

    it('Gaston’s Tavern can only activate once during the player’s turn', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('tavern-cost', 'aladdin_wish', 'action', '0'),
                        makeCard('extra-minion', 'pirate_first_mate', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_gastons_tavern')],
        });
        const firstUse = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_BASE_ABILITY,
            playerId: '0',
            payload: { baseIndex: 0 },
        }, defaultTestRandom);
        const paid = respondToPromptOption(
            firstUse.finalState,
            option => option.value?.cardUid === 'tavern-cost',
            'Gaston’s Tavern pays its discard cost',
            '0',
            defaultTestRandom,
        );
        const repeated = runCommand(paid.finalState, {
            type: SU_COMMANDS.USE_BASE_ABILITY,
            playerId: '0',
            payload: { baseIndex: 0 },
        }, defaultTestRandom);

        expect(paid.finalState.core.players['0'].discard.map(card => card.uid)).toContain('tavern-cost');
        expect(repeated.success).toBe(false);
        expect(repeated.error).toContain('本回合已使用');
    });

    it('The Power Strip can only activate once during the player’s turn', () => {
        const core = makeState({
            bases: [
                makeBase('base_the_power_strip', [makeMinion('mover', 'pirate_first_mate', '0', 2)]),
                makeBase('base_the_dump'),
            ],
        });
        const firstUse = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_BASE_ABILITY,
            playerId: '0',
            payload: { baseIndex: 0 },
        }, defaultTestRandom);
        const moved = respondToPromptOption(
            firstUse.finalState,
            option => option.value?.minionUid === 'mover' && option.value?.toBaseIndex === 1,
            'The Power Strip moves a character to another base',
            '0',
            defaultTestRandom,
        );
        const repeated = runCommand(moved.finalState, {
            type: SU_COMMANDS.USE_BASE_ABILITY,
            playerId: '0',
            payload: { baseIndex: 0 },
        }, defaultTestRandom);

        expect(firstUse.success, firstUse.error).toBe(true);
        expect(repeated.success).toBe(false);
        expect(repeated.error).toContain('本回合已使用');
    });
});
