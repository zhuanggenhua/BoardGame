import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { isOperationRestricted } from '../../domain/ongoingEffects';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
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

const GHOSTLY_PRESENTS = 'nightmare_before_christmas_ghostly_presents';

describe('Ghostly Presents', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('附着在对手控制的角色上时，只禁止该角色控制者在该基地打出力量 3 或以下角色', () => {
        const core = makeState({
            turnOrder: ['0', '1'],
            currentPlayerIndex: 1,
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', {
                    hand: [
                        makeCard('low', 'geckos_june', 'minion', '1'),
                        makeCard('high', 'geckos_hokusai', 'minion', '1'),
                    ],
                }),
            },
            bases: [
                makeBase('base_a', [makeMinion('host', 'nightmare_before_christmas_sally', '1', 3, {
                    attachedActions: [{ uid: 'ghostly', defId: GHOSTLY_PRESENTS, ownerId: '0' }],
                })]),
                makeBase('base_b'),
            ],
        });

        expect(isOperationRestricted(core, 0, '1', 'play_minion', {
            minionDefId: 'geckos_june',
            basePower: 1,
        })).toBe(true);
        expect(isOperationRestricted(core, 0, '1', 'play_minion', {
            minionDefId: 'geckos_hokusai',
            basePower: 4,
        })).toBe(false);
        expect(isOperationRestricted(core, 0, '0', 'play_minion', {
            minionDefId: 'geckos_june',
            basePower: 1,
        })).toBe(false);
        expect(isOperationRestricted(core, 1, '1', 'play_minion', {
            minionDefId: 'geckos_june',
            basePower: 1,
        })).toBe(false);

        const blocked = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '1',
            payload: { cardUid: 'low', baseIndex: 0 },
        } as any, defaultTestRandom);
        expect(blocked.success).toBe(false);

        const highPower = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '1',
            payload: { cardUid: 'high', baseIndex: 0 },
        } as any, defaultTestRandom);
        expect(highPower.success, highPower.error).toBe(true);
    });

    it('医生把幽灵礼物移到己方角色时销毁它，并给移动者额外打出力量 3 或以下角色的机会', () => {
        const core = makeState({
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_a', [
                    makeMinion('doctor', 'nightmare_before_christmas_dr_finkelstein', '0', 3),
                    makeMinion('enemy-host', 'nightmare_before_christmas_sally', '1', 3, {
                        attachedActions: [{ uid: 'ghostly', defId: GHOSTLY_PRESENTS, ownerId: '1' }],
                    }),
                    makeMinion('friendly-host', 'nightmare_before_christmas_sally', '0', 3),
                ]),
            ],
        });

        const activated = runCommand(makeMatchState(core), {
            type: SU_COMMANDS.USE_TALENT,
            playerId: '0',
            payload: { minionUid: 'doctor', baseIndex: 0 },
        } as any, defaultTestRandom);
        expect(activated.success, activated.error).toBe(true);

        const moved = respondToPromptOption(
            activated.finalState,
            option => option.value?.cardUid === 'ghostly'
                && option.value?.targetMinionUid === 'friendly-host',
            '选择把幽灵礼物移到己方角色',
            '0',
            defaultTestRandom,
        );

        expect(moved.success, moved.error).toBe(true);
        expect(moved.finalState.core.players['1'].discard.map(card => card.uid)).toContain('ghostly');
        expect(moved.finalState.core.bases[0].minions
            .flatMap(minion => minion.attachedActions.map(action => action.uid))).not.toContain('ghostly');
        expect(moved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.LIMIT_MODIFIED,
            payload: expect.objectContaining({
                playerId: '0',
                limitType: 'minion',
                delta: 1,
                reason: GHOSTLY_PRESENTS,
                powerMax: 3,
            }),
        }));
    });
});
