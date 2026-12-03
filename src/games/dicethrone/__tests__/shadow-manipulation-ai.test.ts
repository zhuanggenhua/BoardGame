import { describe, expect, it } from 'vitest';
import { resolveNextLocalAiAction } from '../../../engine/ai';
import { resolveOnlineAiDecisionView } from '../../../engine/ai/onlineDecisionView';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import { engineConfig } from '../game';
import { buildDiceThroneAiLegalActions, diceThroneAiRuntime } from '../ai';
import { TOKEN_IDS } from '../domain/ids';
import { cmd, createHeroMatchup, createRunner, fixedRandom, getCardById } from './test-utils';

describe('暗影操控 AI 防御骰响应', () => {
    it.each([0, 1])('潜行层数 %i 时，AI 出牌后完成改骰并把确认权交还防御方', async (sneak) => {
        const runner = createRunner(fixedRandom);
        const beforeDefense = runner.run({
            name: '暗影贼进攻并进入防御掷骰',
            setup: createHeroMatchup('shadow_thief', 'barbarian'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'dagger-strike-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'),
            ],
        });
        expect(beforeDefense.assertionErrors).toEqual([]);
        expect(beforeDefense.steps.filter(step => !step.success)).toEqual([]);
        const state = beforeDefense.finalState;
        state.core.players['0'].hand = [getCardById('action-shadow-manipulation')];
        state.core.players['0'].resources.cp = 6;
        state.core.players['0'].tokens[TOKEN_IDS.SNEAK] = sneak;
        runner.setState(state);
        expect(runner.dispatch('CONFIRM_ROLL', { playerId: '1' }).success).toBe(true);
        expect(runner.dispatch('PLAY_CARD', { playerId: '0', cardId: 'action-shadow-manipulation' }).success).toBe(true);
        const pending = runner.getState();
        expect(getCurrentInteractionSummary(pending)).toMatchObject({ kind: 'multistep-choice', playerId: '0' });
        const onlineView = resolveOnlineAiDecisionView({
            runtime: diceThroneAiRuntime,
            playerId: '0',
            sharedState: applyPlayerViewToState(engineConfig, pending, null),
            privateOverlay: applyPlayerViewToState(engineConfig, pending, '0'),
        });
        expect(onlineView.canDecide, onlineView.blockedReason ?? '').toBe(true);
        expect(buildDiceThroneAiLegalActions({ playerId: '0', state: onlineView.visibleState })
            .some(action => action.kind === 'interaction-multistep')).toBe(true);
        if (sneak) {
            expect(buildDiceThroneAiLegalActions({ playerId: '0', state: pending }).some(action =>
                action.commands.filter(command => command.type === 'MODIFY_DIE').length === 2,
            )).toBe(true);
        }

        const decision = await resolveNextLocalAiAction({
            engineConfig,
            state: pending,
            matchId: `shadow-manipulation-${sneak}`,
            seatControllers: { '0': { type: 'local-ai' } },
        });
        expect(decision?.action.kind).toBe('interaction-multistep');
        if (!decision) throw new Error('AI 未选择改骰动作');
        const beforeValues = pending.core.dice.map(die => die.value);
        const changes = decision.action.commands.filter(command => command.type === 'MODIFY_DIE');
        expect(changes.length).toBeGreaterThanOrEqual(1);
        expect(changes.length).toBeLessThanOrEqual(sneak ? 2 : 1);
        for (const command of decision.action.commands) {
            const result = runner.dispatch(command.type, { playerId: '0', ...(command.payload as object) });
            expect(result.success, `${command.type}: ${result.error ?? ''}`).toBe(true);
        }
        const result = runner.getState();
        expect(result.core.dice.map(die => die.value)).not.toEqual(beforeValues);
        expect(getCurrentInteractionSummary(result).kind).not.toBe('multistep-choice');
        expect(result.core.rollConfirmed).toBe(false);
        expect(runner.dispatch('CONFIRM_ROLL', { playerId: '1' }).success).toBe(true);
    });

    it('暗影贼对自己的进攻骰使用时仍能完成改骰', async () => {
        const runner = createRunner(fixedRandom);
        const rolled = runner.run({
            name: '暗影贼进攻掷骰',
            setup: createHeroMatchup('shadow_thief', 'barbarian', core => {
                core.players['0'].hand = [getCardById('action-shadow-manipulation')];
                core.players['0'].resources.cp = 6;
            }),
            commands: [cmd('ADVANCE_PHASE', '0'), cmd('ROLL_DICE', '0')],
        });
        expect(rolled.steps.filter(step => !step.success)).toEqual([]);
        runner.setState(rolled.finalState);
        expect(runner.dispatch('PLAY_CARD', { playerId: '0', cardId: 'action-shadow-manipulation' }).success).toBe(true);
        const before = runner.getState();
        const beforeValues = before.core.dice.map(die => die.value);
        const decision = await resolveNextLocalAiAction({
            engineConfig, state: before, matchId: 'shadow-manipulation-own-dice',
            seatControllers: { '0': { type: 'local-ai' } },
        });
        expect(decision?.action.kind).toBe('interaction-multistep');
        if (!decision) throw new Error('AI 未选择改骰动作');
        for (const command of decision.action.commands) {
            const result = runner.dispatch(command.type, { playerId: '0', ...(command.payload as object) });
            expect(result.success, `${command.type}: ${result.error ?? ''}`).toBe(true);
        }
        const after = runner.getState();
        expect(after.core.dice.map(die => die.value)).not.toEqual(beforeValues);
        expect(getCurrentInteractionSummary(after).kind).not.toBe('multistep-choice');
    });
});
