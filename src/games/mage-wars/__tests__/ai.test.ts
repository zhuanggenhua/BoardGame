import { describe, expect, it } from 'vitest';
import { buildAiDecisionContext, getGameAiRuntime } from '../../../engine/ai';
import { resolveNextLocalAiAction } from '../../../engine/ai/localRunner';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { INTERACTION_COMMANDS, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { setUndoAiSeatIds } from '../../../engine/systems/UndoSystem';
import type { MatchState, RandomFn } from '../../../engine/types';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { buildMageWarsAiLegalActions, mageWarsAiRuntime } from '../ai';
import { MageWarsDomain, MAGE_WARS_COMMANDS } from '../domain';
import { MAGE_IDS, ARENA_ZONE_IDS } from '../domain/ids';
import type { MageWarsArenaObjectState, MageWarsCore, MageWarsPhase } from '../domain/types';
import {
    getMageWarsPresetSpellbookEntriesForMage,
    getMageWarsSpellbookCardCount,
} from '../domain/spellbook';
import { engineConfig } from '../game';
import { resolveForceAdvancePhaseAfterRecovery, resolveForceEndTurnForStalledAi } from '../../../engine/transport/onlineAiRecovery';
import manifest from '../manifest';
import { getCurrentPrompt, makeArenaObject } from './helpers/domainFlowHarness';

const PLAYER_IDS = ['0', '1'];

const fixedRandom: RandomFn = {
    random: () => 0.5,
    d: () => 3,
    range: (min: number) => min,
    shuffle: <T,>(array: T[]) => [...array],
};

function stateFor(core: MageWarsCore, phase: MageWarsPhase): MatchState<MageWarsCore> {
    return {
        core,
        sys: {
            ...createInitialSystemState(PLAYER_IDS, engineConfig.systems, 'local:mage-wars-ai-test'),
            phase,
        },
    };
}

function withMage(core: MageWarsCore, mageId: typeof MAGE_IDS[keyof typeof MAGE_IDS], mana = 10): MageWarsCore {
    const spellbookEntries = getMageWarsPresetSpellbookEntriesForMage(mageId);
    return {
        ...core,
        players: {
            ...core.players,
            '0': {
                ...core.players['0'],
                mageId,
                mana,
                spellbookEntries,
                spellbookCount: getMageWarsSpellbookCardCount(spellbookEntries),
            },
        },
    };
}

function addObject(core: MageWarsCore, object: MageWarsArenaObjectState): MageWarsCore {
    return {
        ...core,
        objects: { ...core.objects, [object.id]: object },
        arena: core.arena.map((zone) => zone.id !== object.zoneId
            ? zone
            : { ...zone, objectIds: [...zone.objectIds, object.id] }),
    };
}

function sourceObject(
    id: string,
    sourceSpellCardId: 2908 | 2218,
    kind: 'creature' | 'conjuration',
    zoneId: typeof ARENA_ZONE_IDS[keyof typeof ARENA_ZONE_IDS],
    mana: number,
    ownerId: '0' | '1' = '0',
): MageWarsArenaObjectState {
    const source = getMageWarsSpellCardFromConfig(sourceSpellCardId)?.spellcastingSource;
    if (!source) throw new Error(`missing test source ${sourceSpellCardId}`);
    return {
        id,
        kind,
        ownerId,
        sourceSpellCardId,
        sourceObjectId: `spell-${sourceSpellCardId}`,
        spellcastingSource: source,
        mana,
        name: sourceSpellCardId === 2908 ? '乌鸦魔宠胡金' : '巢穴',
        zoneId,
        life: sourceSpellCardId === 2908 ? 5 : 13,
        damage: 0,
        armor: sourceSpellCardId === 2908 ? 0 : 3,
        actionReady: kind === 'creature',
        guarding: false,
        statusTokens: {},
        attackOrTraitLine: getMageWarsSpellCardFromConfig(sourceSpellCardId)?.attackOrTraitLine,
    };
}

describe('mage-wars local AI support', () => {
    it.each(['reveal', 'decline-payment'])('AI resolves attack reversal with %s', (optionId) => {
        const base = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        const attacker = makeArenaObject('ai-reversal-attacker', '0', ARENA_ZONE_IDS.A2, { life: 20 });
        const defender = makeArenaObject('ai-reversal-defender', '1', ARENA_ZONE_IDS.A2, { life: 20 });
        const response = makeArenaObject('ai-reversal', '1', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1904, revealed: false, anchoredToObjectId: defender.id,
        });
        const core = [attacker, defender, response].reduce(addObject, base);
        const attack = executePipeline(engineConfig, stateFor(core, 'creatureAction'), {
            type: MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, playerId: '0', timestamp: 1,
            payload: { attackerObjectId: attacker.id, attackProfileId: 'attack-0', targetObjectId: defender.id },
        } as never, fixedRandom, PLAYER_IDS);
        expect(attack.success, attack.error).toBe(true);
        const actions = buildMageWarsAiLegalActions({ state: attack.state, playerId: '1' });
        const action = actions.find((candidate) => (candidate.commands[0]?.payload as { optionId?: string })?.optionId === optionId);
        expect(action).toBeDefined();
        const result = executePipeline(engineConfig, attack.state, { ...action!.commands[0], playerId: '1', timestamp: 2 } as never, fixedRandom, PLAYER_IDS);
        expect(result.success, result.error).toBe(true);
        expect(getCurrentPrompt(result.state)).toBeUndefined();
        expect(result.state.core.objects[response.id]).toBeUndefined();
        expect(result.state.core.objects[attacker.id].damage > 0).toBe(optionId === 'reveal');
        expect(result.state.core.objects[defender.id].damage > 0).toBe(optionId === 'decline-payment');
    });
    it('lets AI decline an affordable teleport trap and closes the interaction', () => {
        const base = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        const creature = makeArenaObject('ai-trap-creature', '1', ARENA_ZONE_IDS.A1);
        const trap = makeArenaObject('ai-trap', '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1907, revealed: false, anchoredToZoneId: ARENA_ZONE_IDS.A2,
        });
        let core = addObject(addObject(base, creature), trap);
        core = { ...core, phaseActorId: '1', players: { ...core.players, '0': { ...core.players['0'], mana: 10 } } };
        const state = stateFor(core, 'creatureAction');
        const entered = executePipeline(engineConfig, state, { type: MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT,
            playerId: '1', payload: { objectId: creature.id, toZoneId: ARENA_ZONE_IDS.A2 }, timestamp: 1 } as never, fixedRandom, PLAYER_IDS);
        expect(entered.success, entered.error).toBe(true);
        const actions = buildMageWarsAiLegalActions({ state: entered.state, playerId: '0' });
        const decline = actions.find((action) => (action.commands[0]?.payload as { optionId?: string })?.optionId === 'decline-payment');
        expect(decline).toBeDefined();
        const resolved = executePipeline(engineConfig, entered.state, { ...decline!.commands[0], playerId: '0', timestamp: 2 } as never, fixedRandom, PLAYER_IDS);
        expect(resolved.success, resolved.error).toBe(true);
        expect(getCurrentPrompt(resolved.state)).toBeUndefined();
        expect(resolved.state.core.objects[trap.id]).toBeUndefined();
        expect(resolved.state.core.objects[creature.id].zoneId).toBe(ARENA_ZONE_IDS.A2);
    });
    it('cancels its own empty optional interaction without touching the human interaction', () => {
        const state = queueInteraction(stateFor(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), 'creatureAction'), { id: 'empty-ai', kind: 'simple-choice', playerId: '0', data: { options: [] } } as never);
        const actions = buildMageWarsAiLegalActions({ state, playerId: '0' });
        expect(actions[0]?.commands[0]?.type).toBe(INTERACTION_COMMANDS.CANCEL);
        expect(buildMageWarsAiLegalActions({ state, playerId: '1' })).toEqual([]);
        const result = executePipeline(engineConfig, state, { ...actions[0].commands[0], playerId: '0', timestamp: 1 } as never, fixedRandom, PLAYER_IDS);
        expect(result.success, result.error).toBe(true);
        expect(getCurrentPrompt(result.state)).toBeUndefined();
    });
    it('offers a legal reveal for its hidden Decoy and resolves it', () => {
        const base = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        const decoy = makeArenaObject('ai-hidden-decoy', '0', ARENA_ZONE_IDS.A2, { kind: 'enchantment', sourceSpellCardId: 1811, revealed: false, anchoredToZoneId: ARENA_ZONE_IDS.A2 });
        const state = stateFor(addObject(base, decoy), 'creatureAction');
        const action = buildMageWarsAiLegalActions({ state, playerId: '0' }).find((candidate) => candidate.kind === 'reveal-enchantment');
        expect(action).toBeDefined();
        const command = action!.commands[0];
        const result = executePipeline(engineConfig, state, { ...command, playerId: '0', timestamp: 1 } as never, fixedRandom, PLAYER_IDS);
        expect(result.success, result.error).toBe(true);
        expect(result.state.core.objects[decoy.id]).toBeUndefined();
        expect(result.state.core.players['0'].mana).toBe(state.core.players['0'].mana + 2);
    });
    it('在线计划阶段 AI 完成后等待真人，未完成时只恢复合法计划动作', () => {
        const core = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        const controllers = { '0': { type: 'human' as const }, '1': { type: 'local-ai' as const } };
        const state = stateFor({ ...core, currentPlayerId: '1', phaseActorId: '1', phaseReadyPlayerIds: ['1'] }, 'planning');
        const candidate = (current: MatchState<MageWarsCore>) => resolveForceEndTurnForStalledAi({
            sharedState: current, seatStates: {}, seatControllers: controllers, engineConfig,
        });
        expect(buildMageWarsAiLegalActions({ playerId: '1', state })).toEqual([]);
        expect(candidate(state)).toBeNull();
        const aiPending = { ...state, core: { ...state.core, phaseReadyPlayerIds: ['0'] } };
        expect(buildMageWarsAiLegalActions({ playerId: '1', state: aiPending }).some(action => action.kind === 'plan-spells')).toBe(true);
        expect(candidate(aiPending)).toMatchObject({ playerId: '1', reason: 'active-turn-legal-only', legalActionOnly: true });
        const quickcast = { ...state, sys: { ...state.sys, phase: 'initiativeQuickcast' }, core: { ...state.core, phaseActorId: '0' } };
        expect(candidate(quickcast)).toBeNull();
        expect(resolveForceAdvancePhaseAfterRecovery({ authoritativeState: quickcast, seatControllers: controllers, playerId: '1', engineConfig })).toBeNull();
        const aiQuickcast = { ...quickcast, core: { ...quickcast.core, currentPlayerId: '0', phaseActorId: '1' } };
        expect(candidate(aiQuickcast)).toMatchObject({ playerId: '1', reason: 'active-turn' });
    });

    it('AI 实际提交计划后等待真人，真人提交后正常离开计划阶段', () => {
        const initial = stateFor({ ...MageWarsDomain.setup(PLAYER_IDS, fixedRandom), currentPlayerId: '1', phaseActorId: '1' }, 'planning');
        const runPlan = (state: MatchState<MageWarsCore>, playerId: string) => executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            state, { type: MAGE_WARS_COMMANDS.PLAN_SPELLS, playerId, payload: { spellCardIds: [] }, timestamp: 1 } as never,
            fixedRandom, PLAYER_IDS,
        );
        const aiPlan = runPlan(initial, '1');
        expect(aiPlan.success).toBe(true);
        expect(aiPlan.state.sys.phase).toBe('planning');
        expect(aiPlan.state.core.phaseReadyPlayerIds).toContain('1');
        expect(resolveForceEndTurnForStalledAi({
            sharedState: aiPlan.state, seatStates: {},
            seatControllers: { '0': { type: 'human' }, '1': { type: 'local-ai' } }, engineConfig,
        })).toBeNull();
        const humanPlan = runPlan(aiPlan.state, '0');
        expect(humanPlan.success).toBe(true);
        expect(humanPlan.state.sys.phase).not.toBe('planning');
    });

    it('manifest opens local AI and game registration exposes the runtime', () => {
        expect(manifest.ai).toMatchObject({
            capture: true,
            localAi: true,
            remoteAi: false,
            defaultLocalAiSeats: 'first-opponent',
        });
        expect(getGameAiRuntime('mage-wars')).toBe(mageWarsAiRuntime);
    });

    it('planning phase exposes legal mage and object spell planning actions', () => {
        let core = withMage(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), MAGE_IDS.WIZARD_APPRENTICE);
        core = addObject(core, sourceObject('familiar-ai', 2908, 'creature', ARENA_ZONE_IDS.A2, 3));
        const state = stateFor(core, 'planning');

        const actions = buildMageWarsAiLegalActions({ playerId: '0', state });
        const actionKinds = actions.map((action) => action.kind);
        const objectPlan = actions.find((action) => action.kind === 'plan-object-spell');

        expect(actionKinds).toContain('plan-object-spell');
        expect(actionKinds).toContain('plan-spells');
        expect(objectPlan?.commands[0]).toMatchObject({
            type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL,
            payload: { objectId: 'familiar-ai' },
        });
        expect(MageWarsDomain.validate(state, {
            type: objectPlan!.commands[0]!.type,
            playerId: '0',
            payload: objectPlan!.commands[0]!.payload,
            timestamp: 1,
        } as never).valid).toBe(true);
    });

    it('sequential phases expose a legal phase-advance fallback', () => {
        const state = stateFor(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), 'deployment');

        const actions = buildMageWarsAiLegalActions({ playerId: '0', state });
        const advance = actions.find((action) => action.kind === 'advance-phase');

        expect(advance?.commands[0]).toEqual({
            type: FLOW_COMMANDS.ADVANCE_PHASE,
            payload: {},
        });
    });

    it('部署阶段为巢穴中已计划的动物法术提供合法施放动作', () => {
        let core = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        const den = { ...sourceObject('ai-den', 2218, 'conjuration', ARENA_ZONE_IDS.A1, 4, '1'), preparedSpellCardId: 2819 };
        core = addObject({ ...core, currentPlayerId: '1', phaseActorId: '1', phaseReadyPlayerIds: [],
            players: { ...core.players, '1': { ...core.players['1'], mageId: MAGE_IDS.BEASTMASTER_APPRENTICE, mana: 5,
                spellbookEntries: getMageWarsPresetSpellbookEntriesForMage(MAGE_IDS.BEASTMASTER_APPRENTICE) } } }, den);
        const state = stateFor(core, 'deployment');
        expect(MageWarsDomain.validate(state, { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '1',
            payload: { casterObjectId: den.id, spellCardId: 2819, manaCost: 9, targetZoneId: ARENA_ZONE_IDS.A1 }, timestamp: 1 } as never)).toEqual({ valid: true });
        const cast = buildMageWarsAiLegalActions({ playerId: '1', state }).find((action) => action.kind === 'cast-object-spell');
        expect(cast).toBeDefined();
        expect(MageWarsDomain.validate(state, { ...cast!.commands[0], playerId: '1', timestamp: 1 } as never).valid).toBe(true);
    });

    it('策略层会比较准备方案，而不是永远按动作种类拿第一个', async () => {
        let core = withMage(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), MAGE_IDS.WIZARD_APPRENTICE);
        core = addObject(core, sourceObject('familiar-ai', 2908, 'creature', ARENA_ZONE_IDS.A2, 3));
        const state = stateFor(core, 'planning');
        const context = buildAiDecisionContext({
            gameId: 'mage-wars',
            matchId: 'local:mage-wars-ai-policy-test',
            playerId: '0',
            visibleState: state,
            rulesVersion: null,
            decisionBudgetMs: 250,
            source: 'local',
            seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });

        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        const selectedAction = context.legalActions.find((action) => action.actionId === decision?.actionId);

        expect(selectedAction?.kind).toBe('plan-spells');
        expect(selectedAction?.metadata?.planningValueTotal).toBeGreaterThan(0);
    });

    it('有明确击杀窗口时优先攻击目标，不会先移动或推进阶段', async () => {
        let core = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        core = withMage(core, MAGE_IDS.WIZARD_APPRENTICE);
        core = {
            ...core,
            phaseActorId: '0',
            currentPlayerId: '0',
        };
        core = addObject(core, sourceObject(
            'attacker-ai',
            2908,
            'creature',
            ARENA_ZONE_IDS.A2,
            3,
            '0',
        ));
        core = addObject(core, {
            ...sourceObject('target-ai', 2908, 'creature', ARENA_ZONE_IDS.A2, 0, '1'),
            life: 1,
            actionReady: false,
        });
        const state = stateFor(core, 'creatureAction');
        const context = buildAiDecisionContext({
            gameId: 'mage-wars',
            matchId: 'local:mage-wars-ai-kill-window',
            playerId: '0',
            visibleState: state,
            rulesVersion: null,
            decisionBudgetMs: 250,
            source: 'local',
            seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });

        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        const selectedAction = context.legalActions.find((action) => action.actionId === decision?.actionId);

        expect(selectedAction?.kind).toBe('object-attack');
        expect(selectedAction?.commands[0]?.payload).toMatchObject({
            attackerObjectId: 'attacker-ai',
            targetObjectId: 'target-ai',
        });
    });

    it('合法但被高护甲挡住的攻击没有收益时，不会为了消耗行动而优先攻击', async () => {
        let core = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        core = withMage(core, MAGE_IDS.WIZARD_APPRENTICE);
        core = {
            ...core,
            phaseActorId: '0',
            currentPlayerId: '0',
        };
        core = addObject(core, sourceObject(
            'attacker-ai',
            2908,
            'creature',
            ARENA_ZONE_IDS.A2,
            3,
            '0',
        ));
        core = addObject(core, {
            ...sourceObject('armored-target-ai', 2908, 'creature', ARENA_ZONE_IDS.A2, 0, '1'),
            armor: 99,
            actionReady: false,
        });
        const state = stateFor(core, 'creatureAction');
        const context = buildAiDecisionContext({
            gameId: 'mage-wars',
            matchId: 'local:mage-wars-ai-no-benefit-attack',
            playerId: '0',
            visibleState: state,
            rulesVersion: null,
            decisionBudgetMs: 250,
            source: 'local',
            seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });

        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        const selectedAction = context.legalActions.find((action) => action.actionId === decision?.actionId);

        expect(selectedAction?.kind).not.toBe('object-attack');
    });

    it.each([
        { damage: 0, spellCardId: 3402, expected: 'advance-phase' },
        { damage: 0, spellCardId: 3408, expected: 'advance-phase' },
        { damage: 12, spellCardId: 3402, expected: 'cast-spell' },
    ])('女祭司快速施法时按实际可恢复伤害决策 $spellCardId / $damage', async ({ damage, spellCardId, expected }) => {
        const core = withMage(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), MAGE_IDS.PRIESTESS_APPRENTICE, 20);
        core.currentPlayerId = '0';
        core.phaseActorId = '0';
        core.players['0'] = {
            ...core.players['0'], damage, preparedSpellSlots: 1, preparedSpellCardIds: [spellCardId],
            actionReady: true, quickcastReady: true,
        };
        const context = buildAiDecisionContext({
            gameId: 'mage-wars', matchId: 'local:mage-wars-healing', playerId: '0',
            visibleState: stateFor(core, 'initiativeQuickcast'), rulesVersion: null,
            decisionBudgetMs: 250, source: 'local', seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });
        expect(context.legalActions.some(action => action.kind === 'cast-spell'
            && (action.metadata?.targetPlayerId === '0' || action.metadata?.targetZoneId === core.players['0'].mageZoneId))).toBe(true);
        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        const chosen = context.legalActions.find(action => action.actionId === decision?.actionId);
        expect(chosen?.kind).toBe(expected);
        if (damage > 0) expect(chosen?.metadata?.targetPlayerId).toBe('0');
    });

    it('完整行动可选群体治疗时，友方都满血则保留法力', async () => {
        const core = withMage(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), MAGE_IDS.PRIESTESS_APPRENTICE, 20);
        core.players['0'] = {
            ...core.players['0'], preparedSpellSlots: 1, preparedSpellCardIds: [3405], actionReady: true,
        };
        const context = buildAiDecisionContext({
            gameId: 'mage-wars', matchId: 'local:mage-wars-group-healing', playerId: '0',
            visibleState: stateFor(core, 'creatureAction'), rulesVersion: null,
            decisionBudgetMs: 250, source: 'local', seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });
        expect(context.legalActions.some(action => action.kind === 'cast-spell'
            && action.metadata?.targetZoneId === core.players['0'].mageZoneId)).toBe(true);
        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        expect(context.legalActions.find(action => action.actionId === decision?.actionId)?.kind).not.toBe('cast-spell');
    });

    it('法师生命过低时优先守卫，而不是无意义地推进阶段', async () => {
        let core = MageWarsDomain.setup(PLAYER_IDS, fixedRandom);
        core = withMage(core, MAGE_IDS.PRIESTESS_APPRENTICE);
        core = {
            ...core,
            phaseActorId: '0',
            currentPlayerId: '0',
            players: {
                ...core.players,
                '0': {
                    ...core.players['0'],
                    damage: core.players['0'].life - 2,
                    actionReady: true,
                },
            },
        };
        const state = stateFor(core, 'creatureAction');
        const context = buildAiDecisionContext({
            gameId: 'mage-wars',
            matchId: 'local:mage-wars-ai-low-life',
            playerId: '0',
            visibleState: state,
            rulesVersion: null,
            decisionBudgetMs: 250,
            source: 'local',
            seatController: { type: 'local-ai', minimumActionDelayMs: 0 },
        });

        const decision = await mageWarsAiRuntime.localPolicies?.baseline.decide(context);
        const selectedAction = context.legalActions.find((action) => action.actionId === decision?.actionId);

        expect(selectedAction?.kind).toBe('guard');
    });

    it('shared local AI runner can resolve a real AI-seat planning command', async () => {
        const state = stateFor(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), 'planning');

        const resolution = await resolveNextLocalAiAction({
            engineConfig: engineConfig as import('../../../engine/transport/engineConfig').AnyGameEngineConfig,
            state,
            matchId: 'local:mage-wars-ai-runner-test',
            seatControllers: {
                '0': { type: 'human' },
                '1': { type: 'local-ai', minimumActionDelayMs: 0 },
            },
        });

        expect(resolution?.playerId).toBe('1');
        expect(resolution?.source).toBe('local-ai');
        expect(resolution?.action.kind).toBe('plan-spells');
        expect(resolution?.action.commands[0]?.type).toBe(MAGE_WARS_COMMANDS.PLAN_SPELLS);
    });

    it('AI-seat planning commands do not create human undo snapshots', () => {
        const state = setUndoAiSeatIds(
            stateFor(MageWarsDomain.setup(PLAYER_IDS, fixedRandom), 'planning'),
            ['1'],
        );

        const planned = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            state,
            {
                type: MAGE_WARS_COMMANDS.PLAN_SPELLS,
                playerId: '1',
                payload: { spellCardIds: [] },
                timestamp: 1,
            } as never,
            fixedRandom,
            PLAYER_IDS,
        );

        expect(planned.success).toBe(true);
        expect(planned.state.sys.undo.snapshots).toHaveLength(0);
    });
});
