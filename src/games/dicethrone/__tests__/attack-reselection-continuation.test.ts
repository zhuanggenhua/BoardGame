import { describe, expect, it } from 'vitest';
import { executePipeline } from '../../../engine/pipeline';
import { DiceThroneDomain } from '../domain';
import type { DiceThroneCommand } from '../domain/types';
import { createHeroMatchup, createQueuedRandom, fixedRandom, getCardById, getSimpleChoicePrompt, getMultistepChoicePrompt, respondToPrompt, testSystems } from './test-utils';

describe('进攻重选与已暂停效果的生命周期', () => {
    it.each(['REROLL_DIE', 'MODIFY_DIE'])('%s 使攻击重选时，结束旧攻击续接并保留已结算的治疗和状态移除', (dieCommand) => {
        let state = createHeroMatchup('tianshi', 'cursed_pirate')(['0', '1'], fixedRandom);
        state.core.players['0'].resources.hp = 40;
        state.core.players['0'].statusEffects.poison = 1;
        state.core.players['0'].hand = [];
        state.core.players['1'].hand = [];
        state.core.players['1'].resources.cp = 10;
        let timestamp = 100;
        const send = (type: string, playerId = '0', payload: Record<string, unknown> = {}, random = fixedRandom) => {
            const result = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state,
                { type, playerId, payload, timestamp: timestamp++ } as DiceThroneCommand, random, ['0', '1']);
            expect(result.success, result.error).toBe(true);
            state = result.state;
            return result;
        };
        send('ADVANCE_PHASE');
        send('ROLL_DICE', '0', {}, createQueuedRandom([5, 5, 6, 1, 1]));
        send('CONFIRM_ROLL');
        send('SELECT_ABILITY', '0', { abilityId: 'divine-purification' });
        send('ADVANCE_PHASE');
        const prompt = getSimpleChoicePrompt(state, 'divine-purification');
        const target = prompt.options.find(option => option.value.value === 0)!;
        const selected = respondToPrompt(state, target.id);
        expect(selected.success, selected.error).toBe(true);
        state = selected.state;
        expect(state.core.players['0'].resources.hp).toBe(44);

        // 反馈原路径：移除状态前打出改骰牌，其选骰交互排在当前状态选择之后。
        const cardId = dieCommand === 'REROLL_DIE' ? 'card-give-hand' : 'card-flick';
        state.core.players['1'].hand = [getCardById(cardId)];
        send('PLAY_CARD', '1', { cardId });
        send('REMOVE_STATUS', '0', { targetPlayerId: '0', statusId: 'poison' });
        const changed = send(dieCommand, '1', { dieId: 4, newValue: 2 }, createQueuedRandom([2]));
        expect(changed.events.some(event => event.type === 'ABILITY_RESELECTION_REQUIRED')).toBe(true);
        expect(state.core.pendingAttack).toBeNull();
        send('SYS_INTERACTION_CONFIRM', '1', { interactionId: getMultistepChoicePrompt(state, cardId).id });
        expect(state.sys.resolution?.frames ?? []).toHaveLength(0);
        expect(state.core.players['0'].resources.hp).toBe(44);
        expect(state.core.players['0'].statusEffects.poison ?? 0).toBe(0);
        expect(state.core.dice[4].value).toBe(2);

        send('CONFIRM_ROLL');
        send('SELECT_ABILITY', '0', { abilityId: 'divine-purification' });
        send('ADVANCE_PHASE');
        const nextPrompt = getSimpleChoicePrompt(state, 'divine-purification');
        const opponent = nextPrompt.options.find(option => option.value.value === 1)!;
        const completed = respondToPrompt(state, opponent.id);
        expect(completed.success, completed.error).toBe(true);
        expect(completed.state.sys.phase).toBe('main2');
        expect(completed.state.core.pendingAttack).toBeNull();
        expect(completed.state.core.players['1'].resources.hp).toBe(45);
        expect(completed.state.sys.resolution?.frames ?? []).toHaveLength(0);
    });
});
