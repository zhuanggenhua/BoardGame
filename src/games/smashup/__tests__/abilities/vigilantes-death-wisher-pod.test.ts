import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { clearInteractionHandlers } from '../../domain/abilityInteractionHandlers';
import { clearRegistry } from '../../domain/abilityRegistry';
import { reduceMinionMovedEvent } from '../../domain/reduce';
import { clearOngoingEffectRegistry } from '../../domain/ongoingEffects';
import { SU_EVENTS } from '../../domain/types';
import {
    getSimpleChoicePrompt,
    getReactionPrompt,
    getReactionPromptOptionBySourceDefId,
    makeBase,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPrompt,
    respondToPromptOption,
    scoreBaseViaFlow,
} from '../helpers';
import { defaultTestRandom } from '../testRunner';

beforeEach(() => {
    clearRegistry();
    clearOngoingEffectRegistry();
    clearInteractionHandlers();
    resetAbilityInit();
    initAllAbilities();
});

describe('vigilantes_death_wisher_pod', () => {
    it('基地计分前允许消灭本回合移动到该基地的随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_jungle_paradise', [makeMinion('moved-target', 'truckers_good_buddy', '1', 2)]),
                makeBase('base_the_jungle', [makeMinion('death-wisher', 'vigilantes_death_wisher_pod', '0', 4)]),
            ],
        });
        const movedCore = reduceMinionMovedEvent(core, {
            type: SU_EVENTS.MINION_MOVED,
            payload: {
                minionUid: 'moved-target',
                minionDefId: 'truckers_good_buddy',
                fromBaseIndex: 0,
                toBaseIndex: 1,
                reason: 'test_move',
            },
            timestamp: 900,
        } as any);
        const result = scoreBaseViaFlow(
            movedCore,
            1,
            movedCore.baseDeck,
            '0',
            1000,
            defaultTestRandom,
            makeMatchState(movedCore),
        );

        expect(movedCore.bases[1].minions.find(minion => minion.uid === 'moved-target')?.movedToBaseThisTurn)
            .toEqual({ turnNumber: movedCore.turnNumber, baseIndex: 1 });
        const reactionPrompt = getReactionPrompt(result.matchState!);
        const triggerOption = getReactionPromptOptionBySourceDefId(
            result.matchState!, reactionPrompt, 'vigilantes_death_wisher_pod',
        );
        const opened = respondToPrompt(result.matchState!, triggerOption.id, '0', defaultTestRandom);
        const prompt = getSimpleChoicePrompt(opened.finalState, 'vigilantes_death_wisher_pod');
        const resolved = respondToPromptOption(
            opened.finalState,
            option => option.value?.minionUid === 'moved-target',
            'Death Wisher POD 选择刚移动到本基地的随从',
            '0',
            defaultTestRandom,
        );

        expect(prompt.playerId).toBe('0');
        expect(resolved.finalState.core.bases[1].minions.some(minion => minion.uid === 'moved-target')).toBe(false);
        expect(resolved.finalState.core.players['1'].discard).toContainEqual(expect.objectContaining({ uid: 'moved-target' }));
    });

    it('基地计分前允许消灭本回合打到该基地的随从', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('death-wisher', 'vigilantes_death_wisher_pod', '0', 4),
                    makeMinion('played-target', 'truckers_good_buddy', '1', 2, { playedThisTurn: true }),
                ]),
            ],
        });
        const result = scoreBaseViaFlow(
            core,
            0,
            core.baseDeck,
            '0',
            1100,
            defaultTestRandom,
            makeMatchState(core),
        );
        const reactionPrompt = getReactionPrompt(result.matchState!);
        const triggerOption = getReactionPromptOptionBySourceDefId(
            result.matchState!, reactionPrompt, 'vigilantes_death_wisher_pod',
        );
        const opened = respondToPrompt(result.matchState!, triggerOption.id, '0', defaultTestRandom);
        getSimpleChoicePrompt(opened.finalState, 'vigilantes_death_wisher_pod');

        const resolved = respondToPromptOption(
            opened.finalState,
            option => option.value?.minionUid === 'played-target',
            'Death Wisher POD 选择本回合打出的随从',
            '0',
            defaultTestRandom,
        );

        expect(resolved.finalState.core.bases[0].minions.some(minion => minion.uid === 'played-target')).toBe(false);
        expect(resolved.finalState.core.players['1'].discard).toContainEqual(expect.objectContaining({ uid: 'played-target' }));
    });

    it('不会把本回合未打出也未移动到该基地的随从列为目标', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_jungle', [
                    makeMinion('death-wisher', 'vigilantes_death_wisher_pod', '0', 4),
                    makeMinion('stationary-target', 'truckers_good_buddy', '1', 2),
                ]),
            ],
        });
        const result = scoreBaseViaFlow(
            core,
            0,
            core.baseDeck,
            '0',
            1200,
            defaultTestRandom,
            makeMatchState(core),
        );

        expect(() => getSimpleChoicePrompt(result.matchState!, 'vigilantes_death_wisher_pod')).toThrow();
        expect(result.events).not.toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ reason: 'vigilantes_death_wisher_pod' }),
        }));
    });
});
