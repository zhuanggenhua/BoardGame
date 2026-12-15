import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FATE_MASTER_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { buildFateAiLegalActions, chooseFateAiAction } from '../ai';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import type { AiDecisionContext } from '../../../engine/ai';
import { cancelPrompt, createRespondToPromptCommand, getCurrentInteractionSummary, getPromptOptions } from '../../../engine/testing/interactionTestFacade';

it.each(['score', 'mana'] as const)('死之艺术放弃地利，AI 能选择 %s 并完成结算', choice => {
    const ids = ['0', '1', '2'];
    const random = createSeededRandom(`art-of-death-${choice}`);
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'art-of-death') };
    const player = state.core.players['0'];
    player.masterId = 'm_ryuunosuke';
    player.skills = FATE_MASTER_BY_ID.m_ryuunosuke.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    const skillId = player.skills.find(skill => skill.id.startsWith('s2:'))!.id;
    player.activeSkills = [skillId]; player.locationId = 'miyama'; player.deploymentSlot = 0; player.mana = 4;
    state.core.phase = 'action'; state.core.currentPlayerId = '0'; state.core.battlefield.miyama.playerIds = ['0'];
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId } };
    expect(buildFateAiLegalActions({ state, playerId: '0' }).some(action => action.commands.some(item => item.type === 'PLAY_SKILL' && (item.payload as { skillId?: string }).skillId === skillId))).toBe(true);
    const started = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, command, random, ids);
    expect(started.success, String(started.error)).toBe(true);
    expect(started.state.core.players['0'].deploymentSlot).toBe(0);
    expect(getCurrentInteractionSummary(started.state).sourceId).toBe('fate:art-of-death');
    expect(getPromptOptions(started.state).some(option => option.id === choice)).toBe(true);
    const response = createRespondToPromptCommand(started.state, { playerId: '0', optionId: choice });
    expect(buildFateAiLegalActions({ state: started.state, playerId: '0' }).some(action => action.commands.some(item => JSON.stringify(item.payload) === JSON.stringify(response.payload)))).toBe(true);
    const visibleState = applyPlayerViewToState(engineConfig, started.state, '0');
    const legalActions = buildFateAiLegalActions({ state: visibleState, playerId: '0' });
    const context: AiDecisionContext = { gameId: 'fate-domination', matchId: 'test', playerId: '0', visibleState, interaction: null, responseWindow: null,
        legalActions, rulesVersion: null, decisionBudgetMs: 5000, source: 'local',
        difficulty: { level: 'normal', searchDepth: 1, shortlistSize: 8, simulationBudgetMs: 50, randomness: 0, beliefSampleCount: 1, evaluatorProfile: 'basic' } };
    const selected = chooseFateAiAction(context);
    expect(legalActions.find(action => action.actionId === selected?.actionId)?.commands[0].payload).toMatchObject({ optionId: 'mana' });
    const resolved = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, started.state,
        response, random, ids);
    expect(resolved.success, String(resolved.error)).toBe(true);
    expect(resolved.state.core.players['0'].deploymentSlot).toBeNull();
    expect(resolved.state.core.players['0'].activeSkills).not.toContain(skillId);
    expect(resolved.state.core.players['0'].mana).toBe(choice === 'mana' ? 9 : 4);
    expect(resolved.state.core.players['0'].victoryPoints).toBe(choice === 'score' ? 2 : 0);
    expect(resolved.state.sys.actionLog.entries.some(entry => entry.kind === 'FATE_ART_OF_DEATH_RESOLVED')).toBe(true);
});

it('死之艺术关闭时或没有战场地利时不能发动', () => {
    const ids = ['0', '1'];
    const random = createSeededRandom('art-of-death-invalid');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'art-of-death-invalid') };
    const player = state.core.players['0'];
    player.masterId = 'm_ryuunosuke';
    player.skills = FATE_MASTER_BY_ID.m_ryuunosuke.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    const skillId = player.skills.find(skill => skill.id.startsWith('s2:'))!.id;
    player.locationId = 'miyama'; player.deploymentSlot = 0; player.activeSkills = [];
    state.core.phase = 'action'; state.core.currentPlayerId = '0'; state.core.battlefield.miyama.playerIds = ['0'];
    const command = { type: 'PLAY_SKILL' as const, playerId: '0', payload: { skillId } };
    expect(FateDominationDomain.validate(state, command).valid).toBe(false);
    player.activeSkills = [skillId]; player.deploymentSlot = null;
    expect(FateDominationDomain.validate(state, command).valid).toBe(false);
    player.deploymentSlot = 0; player.locationId = 'workshop';
    expect(FateDominationDomain.validate(state, command).valid).toBe(false);
});

it('死之艺术为可选触发，取消后保留地利与激活状态并可再次发动', () => {
    const ids = ['0', '1', '2'];
    const random = createSeededRandom('art-of-death-cancel');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'art-of-death-cancel') };
    const player = state.core.players['0'];
    player.masterId = 'm_ryuunosuke';
    player.skills = FATE_MASTER_BY_ID.m_ryuunosuke.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    const skillId = player.skills.find(skill => skill.id.startsWith('s2:'))!.id;
    player.activeSkills = [skillId]; player.locationId = 'miyama'; player.deploymentSlot = 0; player.mana = 4;
    state.core.phase = 'action'; state.core.currentPlayerId = '0'; state.core.battlefield.miyama.playerIds = ['0'];
    const started = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type: 'PLAY_SKILL', playerId: '0', payload: { skillId } }, random, ids);
    expect(started.success, String(started.error)).toBe(true);
    const cancelled = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, started.state, cancelPrompt(started.state, { playerId: '0' }), random, ids);
    expect(cancelled.success, String(cancelled.error)).toBe(true);
    expect(getCurrentInteractionSummary(cancelled.state).id).toBeUndefined();
    expect(cancelled.state.core.players['0'].deploymentSlot).toBe(0);
    expect(cancelled.state.core.players['0'].activeSkills).toContain(skillId);
});
