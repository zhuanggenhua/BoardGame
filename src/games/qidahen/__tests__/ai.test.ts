import { describe, expect, it } from 'vitest';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import { resolveNextAiDispatch } from '../../../engine/ai/localRunner';
import { resolveNextLocalAiAction } from '../../../engine/ai';
import {
    resolveForceEndTurnForStalledAi,
    resolveOnlineAiCurrentPlayerId,
} from '../../../engine/transport/onlineAiRecovery';
import type { MatchState } from '../../../engine/types';
import { buildQidahenAiLegalActions } from '../ai';
import { QIDAHEN_COMMANDS } from '../domain/commands';
import { createInitialCore } from '../domain/initialCoreSetup';
import { getMarriageSubjugationBlockedReason } from '../domain/pendingTargetActionBuilder';
import { getActionChoicesForFaction } from '../domain/factionActionWindow';
import { beginQidahenWheelRecruitTrain } from '../domain/wheelRecruitTrain';
import type { QidahenCore } from '../domain/types';
import { QidahenDomain } from '../domain';
import { engineConfig } from '../game';

// 本地 AI 调度器接收跨游戏的通用配置，测试全程保留原游戏配置及回调。
const aiEngine = engineConfig as Parameters<typeof resolveNextLocalAiAction>[0]['engineConfig'];
const testRandom = {
    random: () => 0.5,
    d: () => 4,
    range: (min: number) => min,
    shuffle: <T>(array: T[]) => [...array],
};

const createAiState = (core: QidahenCore): MatchState<QidahenCore> => QidahenDomain.normalizeRuntimeState!({
    core,
    sys: createInitialSystemState(core.playerIds, engineConfig.systems as any),
});

const applyAiResolution = (
    state: MatchState<QidahenCore>,
    resolution: NonNullable<Awaited<ReturnType<typeof resolveNextLocalAiAction>>>,
): MatchState<QidahenCore> => resolution.action.commands.reduce<MatchState<QidahenCore>>(
    (nextState, command) => executePipeline<QidahenCore>(
        {
            domain: QidahenDomain,
            systems: engineConfig.systems,
        },
        nextState,
        {
            type: command.type,
            playerId: resolution.playerId,
            payload: command.payload as Record<string, unknown>,
        } as any,
        testRandom,
        nextState.core.playerIds,
    ).state,
    state,
);

describe('七大恨 AI', () => {
    it('两格轮盘 AI 会指定真实对手，新增命令通过领域校验', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], testRandom);
        const state = createAiState(core);
        const twoSpaceAction = buildQidahenAiLegalActions({ playerId: core.currentPlayer, state })
            .find((action) => action.commands.some((command) => (
                command.type === QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE
                && (command.payload as Record<string, unknown>).moveId === 'move-2-one-opponent'
            )));

        expect(twoSpaceAction).toBeTruthy();
        const command = twoSpaceAction!.commands[0]!;
        const opponentFactionId = (command.payload as Record<string, unknown>).opponentFactionId as keyof typeof core.factions;
        expect(opponentFactionId).toBeTruthy();
        expect(core.currentFactionOrder).toContain(opponentFactionId);
        expect(opponentFactionId).not.toBe(core.currentFactionOrder[0]);
        expect(core.factions[opponentFactionId].playerId).not.toMatch(/^qidahen-neutral-/);
        expect(QidahenDomain.validate(state, {
            type: command.type as never,
            playerId: core.currentPlayer,
            payload: command.payload as never,
            timestamp: 1,
        }).valid).toBe(true);
    });

    it('后金当前选中建州首都时，AI 应先选合法联姻目标再执行行动', () => {
        const baseCore = createInitialCore(['0', '1', '2'], 'post-sarhu-1619', true);
        const state = createAiState({
            ...baseCore,
            currentPlayer: baseCore.factions.jin.playerId,
            currentFactionOrder: ['mongol', 'jin', 'ming'],
            actionChoices: getActionChoicesForFaction('jin'),
            selectedRegionId: 'city-region-13',
            confirmedActionId: null,
            wheelActionUsed: true,
            factionActionUsed: false,
            turnPhase: 'action-window',
            pendingScenarioCharacterChoices: [],
            pendingScenarioArmamentChoices: [],
        });

        const actions = buildQidahenAiLegalActions({ playerId: state.core.currentPlayer, state });

        const marriageAction = actions.find((action) => action.commands.some((command) => (
            command.type === QIDAHEN_COMMANDS.EXECUTE_ACTION
            && (command.payload as Record<string, unknown>).actionId === 'marriage-subjugation'
        )));
        expect(marriageAction?.commands.map((command) => command.type)).toEqual([
            QIDAHEN_COMMANDS.SELECT_REGION,
            QIDAHEN_COMMANDS.EXECUTE_ACTION,
        ]);
        const selectedRegionId = (marriageAction?.commands.find((command) => command.type === QIDAHEN_COMMANDS.SELECT_REGION)?.payload as { regionId?: string } | undefined)?.regionId as string | undefined;
        expect(selectedRegionId).toBeTruthy();
        expect(getMarriageSubjugationBlockedReason(
            state.core,
            state.core.regions.find((region) => region.id === selectedRegionId),
        )).toBeNull();
        const resolvedState = applyAiResolution(state, {
            playerId: state.core.currentPlayer,
            action: marriageAction!,
        } as NonNullable<Awaited<ReturnType<typeof resolveNextLocalAiAction>>>);
        expect(resolvedState.core.factionActionUsed).toBe(true);
        expect(resolvedState.core.pendingTargetAction?.actionId).toBe('marriage-subjugation');

        const confirmedRaidState = createAiState({ ...state.core, confirmedActionId: 'raid' });
        expect(buildQidahenAiLegalActions({ playerId: confirmedRaidState.core.currentPlayer, state: confirmedRaidState })
            .some((action) => action.commands[0]?.type === QIDAHEN_COMMANDS.CANCEL_PREVIEW_ACTION)).toBe(true);
    });

    it('AI 能支付、执行征兵训练、选择目标、完成，并在教程式进度中持续产生合法动作', () => {
        const core = QidahenDomain.setup(['0', '1', '2'], testRandom);
        const pendingCore = beginQidahenWheelRecruitTrain({
            ...core,
            actionWheelPosition: 'wheel-recruit-train',
            wheelActionUsed: true,
        }, 'wheel', 1);
        let state = createAiState(pendingCore);
        let executedKinds: string[] = [];

        for (let index = 0; index < 24 && state.core.wheelRecruitTrainProgress != null; index += 1) {
            const legalActions = buildQidahenAiLegalActions({ playerId: state.core.currentPlayer, state });
            expect(legalActions.length, `第 ${index + 1} 步必须有可执行的 AI 动作`).toBeGreaterThan(0);
            const action = legalActions[0]!;
            executedKinds.push(action.kind);
            state = action.commands.reduce((currentState, command) => executePipeline<QidahenCore>(
                {
                    domain: QidahenDomain,
                    systems: engineConfig.systems,
                },
                currentState,
                {
                    type: command.type,
                    playerId: currentState.core.currentPlayer,
                    payload: command.payload as Record<string, unknown>,
                } as any,
                testRandom,
                currentState.core.playerIds,
            ).state as MatchState<QidahenCore>, state);
        }

        expect(state.core.wheelRecruitTrainProgress).toBeNull();
        expect(executedKinds).toContain('wheel-recruit-train-select-payment');
        expect(executedKinds).toContain('wheel-recruit-train-confirm-payment');
        expect(executedKinds).toContain('wheel-recruit-train-choice');
        expect(state.core.wheelActionUsed).toBe(true);
        const postTutorialActions = buildQidahenAiLegalActions({ playerId: state.core.currentPlayer, state });
        expect(postTutorialActions, JSON.stringify({
            currentPlayer: state.core.currentPlayer,
            turnPhase: state.core.turnPhase,
            factionActionUsed: state.core.factionActionUsed,
            wheelActionUsed: state.core.wheelActionUsed,
            actionChoices: state.core.actionChoices.map((choice) => choice.id),
            payment: state.core.payment,
            selectedActionId: state.core.selectedActionId,
            confirmedActionId: state.core.confirmedActionId,
            interaction: state.sys.interaction?.current,
            validation: QidahenDomain.validate(state, {
                type: QIDAHEN_COMMANDS.EXECUTE_ACTION,
                playerId: state.core.currentPlayer,
                payload: { actionId: 'recruit' },
                timestamp: 0,
            } as never),
        })).not.toHaveLength(0);
    });

    it('剧本前置选择未完成时，online AI watchdog 应归属待选势力 seat，避免对下一位 AI 发 ADVANCE_PHASE', () => {
        const baseCore = createInitialCore(['0', '1'], 'dingmao-rebellion-1627', false);
        const state = createAiState({
            ...baseCore,
            factions: {
                ...baseCore.factions,
                ming: { ...baseCore.factions.ming, playerId: '1' },
                jin: { ...baseCore.factions.jin, playerId: '0' },
            },
            currentPlayer: '1',
            pendingScenarioCharacterChoices: [{
                id: 'dingmao-rebellion-1627:jin:character:0',
                factionId: 'jin',
                factionName: '后金',
                count: 1,
                characterIds: ['jin-huangtaiji', 'jin-amin', 'jin-daisan'],
                characterNames: ['皇太极', '阿敏', '代善'],
            }],
            pendingScenarioArmamentChoices: [],
        });

        const resolvedPlayerId = engineConfig.onlineAiRecovery?.resolveCurrentPlayerId?.({
            state,
            phase: '',
            fallbackPlayerId: '1',
        });

        expect(resolvedPlayerId).toBe(state.core.factions.jin.playerId);
        expect(resolvedPlayerId).toBe('0');
        expect(resolveOnlineAiCurrentPlayerId(state, {
            engineConfig,
            gameId: 'qidahen',
        })).toBe('0');
        expect(buildQidahenAiLegalActions({ playerId: '1', state })).toEqual([]);
        const jinActions = buildQidahenAiLegalActions({ playerId: '0', state });
        expect(jinActions.length).toBeGreaterThan(0);
        expect(new Set(jinActions.map((action) => action.commands[0]?.type)))
            .toEqual(new Set([QIDAHEN_COMMANDS.RESOLVE_SCENARIO_CHARACTER_CHOICE]));

        const candidate = resolveForceEndTurnForStalledAi({
            sharedState: state,
            seatControllers: {
                '0': { type: 'local-ai' },
                '1': { type: 'local-ai' },
            },
            seatStates: {
                '0': state,
                '1': state,
            },
            engineConfig,
            gameId: 'qidahen',
        });

        expect(engineConfig.onlineAiRecovery?.disableFallbackAdvancePhase).toBe(true);
        expect(candidate?.reason).toBe('active-turn-legal-only');
        expect(candidate?.resolution.action.commands).toEqual([]);
    });

    it('阵营选择未完成时，watchdog 应优先选择待选阵营 seat 而非预置剧本选择 seat', () => {
        const baseCore = createInitialCore(['0', '1'], 'dingmao-rebellion-1627', false);
        const state = createAiState({
            ...baseCore,
            factions: {
                ...baseCore.factions,
                ming: { ...baseCore.factions.ming, playerId: '0' },
                jin: { ...baseCore.factions.jin, playerId: '1' },
            },
            currentPlayer: '0',
            factionSelection: {
                availableFactionIds: ['ming', 'jin'],
                selections: { '1': 'ming' },
            },
            pendingScenarioCharacterChoices: [{
                id: 'dingmao-rebellion-1627:jin:character:0',
                factionId: 'jin',
                factionName: '后金',
                count: 1,
                characterIds: ['jin-huangtaiji', 'jin-amin', 'jin-daisan'],
                characterNames: ['皇太极', '阿敏', '代善'],
            }],
            pendingScenarioArmamentChoices: [{
                id: 'dingmao-rebellion-1627:ming:armament:0',
                factionId: 'ming',
                factionName: '明军',
                count: 1,
                armamentIds: ['cavalry-firearm', 'long-barreled-musket'],
                armamentNames: ['火器骑兵', '长管火枪'],
            }],
        });

        expect(engineConfig.onlineAiRecovery?.resolveCurrentPlayerId?.({
            state,
            phase: '',
            fallbackPlayerId: '0',
        })).toBe('0');
        expect(buildQidahenAiLegalActions({ playerId: '1', state })).toEqual([]);
        expect(new Set(buildQidahenAiLegalActions({ playerId: '0', state }).map((action) => action.commands[0]?.type)))
            .toEqual(new Set([QIDAHEN_COMMANDS.SELECT_FACTION]));

        const candidate = resolveForceEndTurnForStalledAi({
            sharedState: state,
            seatControllers: {
                '0': { type: 'local-ai' },
                '1': { type: 'local-ai' },
            },
            seatStates: { '0': state, '1': state },
            engineConfig,
            gameId: 'qidahen',
        });

        expect(candidate?.playerId).toBe('0');
        expect(candidate?.reason).toBe('active-turn-legal-only');
        expect(candidate?.resolution.action.commands).toEqual([]);
    });

    it('确认阵营阶段会为尚未选择的 AI 座位生成合法阵营动作', () => {
        const baseCore = createInitialCore(['0', '1', '2'], 'post-sarhu-1619', false);
        const state = createAiState({
            ...baseCore,
            factionSelection: {
                availableFactionIds: ['ming', 'mongol', 'jin'],
                selections: { '0': 'ming' },
            },
        });

        const actions = buildQidahenAiLegalActions({ playerId: '1', state });

        expect(actions.map((action) => action.commands[0])).toEqual([
            { type: QIDAHEN_COMMANDS.SELECT_FACTION, payload: { factionId: 'mongol' } },
            { type: QIDAHEN_COMMANDS.SELECT_FACTION, payload: { factionId: 'jin' } },
        ]);
    });

    it('手动代选七大恨阵营时，adapter 应接管未选 AI、识别直接命令并在权威状态确认后释放', () => {
        const baseCore = createInitialCore(['0', '1', '2'], 'post-sarhu-1619', false);
        const pendingState = createAiState({
            ...baseCore,
            factionSelection: {
                availableFactionIds: ['ming', 'mongol', 'jin'],
                selections: { '0': 'ming' },
            },
        });

        expect(engineConfig.onlineAiRecovery?.resolveManualSetupSelectionTakeoverPlayerId?.({
            sharedState: pendingState,

            seatControllers: {
                '0': { type: 'human' },
                '1': { type: 'local-ai', manualFactionSelection: true },
            },
            hasManualDispatch: true,
        })).toBe('1');

        expect(engineConfig.onlineAiRecovery?.resolveManualSetupSelectionActionKindFromCommand?.({
            type: QIDAHEN_COMMANDS.SELECT_FACTION,
            payload: { factionId: 'mongol' },
        })).toBe('faction-selection');

        expect(engineConfig.onlineAiRecovery?.shouldReleaseManualSetupAttemptFromSharedState?.({
            sharedState: createAiState({
                ...pendingState.core,
                factionSelection: {
                    ...pendingState.core.factionSelection!,
                    selections: { '0': 'ming', '1': 'mongol' },
                },
            }),
            playerId: '1',
            actionKind: 'faction-selection',
            selectionId: 'mongol',
        })).toBe(true);

        expect(engineConfig.onlineAiRecovery?.shouldReleaseManualSetupAttemptFromSharedState?.({
            sharedState: createAiState({
                ...pendingState.core,
                factionSelection: null,
            }),
            playerId: '1',
            actionKind: 'faction-selection',
            selectionId: 'mongol',
        })).toBe(true);
    });

    it('单席恢复调度按完整席位等真人，其他未选 AI 不会造成互等', async () => {
        const core = createInitialCore(['0','1','2'], 'post-sarhu-1619', false);
        const bot = { type: 'local-ai' } as const;
        const decide = (selections: NonNullable<QidahenCore['factionSelection']>['selections'], human: boolean) =>
            resolveNextAiDispatch({
                engineConfig: aiEngine, matchId: 'qidahen-recovery',
                state: createAiState({ ...core, factionSelection: { availableFactionIds: ['ming','mongol','jin'], selections } }),
                seatControllers: { '1': bot },
                allSeatControllers: { '0': human ? { type: 'human' } : bot, '1': bot, '2': bot },
            });
        expect((await decide({}, true)).kind).toBe('idle');
        expect((await decide({ '0': 'jin' }, true)).kind).toBe('action');
        expect((await decide({}, false)).kind).toBe('action');
    });

    it.each(['ming', 'mongol', 'jin'] as const)('最后一个真人可自由选 %s，随后 AI 只拿剩余阵营', async factionId => {
        const core = createInitialCore(['0', '1', '2'], 'post-sarhu-1619', false);
        const decide = (selections: NonNullable<QidahenCore['factionSelection']>['selections']) =>
            resolveNextLocalAiAction({
                engineConfig: aiEngine, matchId: 'qidahen-human-first',
                state: createAiState({ ...core, factionSelection: { availableFactionIds: ['ming', 'mongol', 'jin'], selections } }),
                seatControllers: { '0': { type: 'local-ai' }, '1': { type: 'human' }, '2': { type: 'human' } },
            });
        const first = factionId === 'ming' ? 'jin' : 'ming';
        expect(await decide({})).toBeNull();
        expect(await decide({ '1': first })).toBeNull();
        const result = await decide({ '1': first, '2': factionId });
        expect(result?.action.commands[0]).toMatchObject({
            type: QIDAHEN_COMMANDS.SELECT_FACTION,
            payload: { factionId: ['ming','mongol','jin'].find(id => id !== first && id !== factionId) },
        });
    });

    it('手动代选七大恨阵营时，本地 AI 不应自动提交 faction-selection', async () => {
        const baseCore = createInitialCore(['0', '1', '2'], 'post-sarhu-1619', false);
        const state = createAiState({
            ...baseCore,
            factionSelection: {
                availableFactionIds: ['ming', 'mongol', 'jin'],
                selections: { '0': 'ming' },
            },
        });

        const resolution = await resolveNextLocalAiAction({
            engineConfig: aiEngine,
            state,
            matchId: 'qidahen-manual-faction-selection',
            seatControllers: {
                '0': { type: 'human' },
                '1': { type: 'local-ai', manualFactionSelection: true },
                '2': { type: 'human' },
            },
        });

        expect(resolution).toBeNull();
    });

    it('会为对应势力生成剧本前置选择动作', () => {
        const core = createInitialCore(['0', '1', '2'], 'shanhaiguan-1622', false);
        const state = createAiState(core);

        const mingActions = buildQidahenAiLegalActions({
            playerId: '0',
            state,
        });
        const mongolActions = buildQidahenAiLegalActions({
            playerId: '1',
            state,
        });
        const jinActions = buildQidahenAiLegalActions({
            playerId: '2',
            state,
        });

        expect(mingActions.length).toBeGreaterThan(0);
        expect(mingActions.every((action) => (
            action.commands[0]?.type === QIDAHEN_COMMANDS.RESOLVE_SCENARIO_CHARACTER_CHOICE
            || action.commands[0]?.type === QIDAHEN_COMMANDS.RESOLVE_SCENARIO_ARMAMENT_CHOICE
        ))).toBe(true);
        expect(mongolActions).toEqual([]);
        expect(jinActions.length).toBeGreaterThan(0);
    });

    it('本地 AI 能从剧本前置推进到主流程动作', async () => {
        let state = createAiState(createInitialCore(['0', '1', '2'], 'shanhaiguan-1622', true));
        const seatControllers = {
            '0': { type: 'local-ai' as const },
            '1': { type: 'local-ai' as const },
            '2': { type: 'local-ai' as const },
        };
        const seenCommandTypes: string[] = [];
        const visitedPlayers = new Set<string>();

        for (let step = 0; step < 16; step += 1) {
            const resolution = await resolveNextLocalAiAction({
                engineConfig: aiEngine,
                state,
                matchId: `qidahen-ai-pregame-${step}`,
                seatControllers,
            });

            expect(resolution).not.toBeNull();
            if (!resolution) {
                break;
            }

            const commandType = resolution.action.commands[0]?.type ?? '';
            seenCommandTypes.push(commandType);
            visitedPlayers.add(resolution.playerId);

            state = applyAiResolution(state, resolution);

            const reachedMainFlowAcrossAllPlayers = (
                state.core.pendingScenarioCharacterChoices.length === 0
                && state.core.pendingScenarioArmamentChoices.length === 0
                && seenCommandTypes.includes(QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE)
                && seenCommandTypes.includes(QIDAHEN_COMMANDS.EXECUTE_ACTION)
                && seenCommandTypes.includes('SYS_INTERACTION_RESPOND')
                && ['0', '1', '2'].every((playerId) => visitedPlayers.has(playerId))
            );
            if (reachedMainFlowAcrossAllPlayers) {
                break;
            }
        }

        expect(state.core.pendingScenarioCharacterChoices).toEqual([]);
        expect(state.core.pendingScenarioArmamentChoices).toEqual([]);
        expect(seenCommandTypes).toContain(QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE);
        expect(seenCommandTypes).toContain(QIDAHEN_COMMANDS.EXECUTE_ACTION);
        expect(seenCommandTypes).toContain('SYS_INTERACTION_RESPOND');
        expect(Array.from(visitedPlayers)).toEqual(expect.arrayContaining(['0', '1', '2']));
    });

    it('手牌上限弃牌交互会直接提交合法多选响应', () => {
        const baseCore = createInitialCore(['0', '1', '2']);
        const discardCardIds = baseCore.handCards
            .filter((card) => card.faction === 'ming' && card.status !== 'disabled')
            .slice(0, 2)
            .map((card) => card.id);

        const state = createAiState({
            ...baseCore,
            pendingScenarioCharacterChoices: [],
            pendingScenarioArmamentChoices: [],
            turnPhase: 'hand-limit-discard',
            handLimitDiscardSelection: {
                factionId: 'ming',
                factionName: '大明',
                handLimit: 4,
                handCount: 6,
                requiredDiscardCount: 2,
                candidateCardIds: discardCardIds,
                selectedCardIds: [],
            },
        });
        const actions = buildQidahenAiLegalActions({
            playerId: '0',
            state,
        });

        expect((state.sys.interaction?.current?.data as { ai?: { status?: string } } | undefined)?.ai?.status)
            .toBe('semantic');
        expect(actions[0]?.commands[0]).toMatchObject({
            type: 'SYS_INTERACTION_RESPOND',
            payload: {
                interactionId: 'qidahen-hand-limit-discard-ming',
                optionIds: discardCardIds,
            },
        });
    });
});
