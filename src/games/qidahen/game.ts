import {
    createActionLogSystem,
    createEventStreamSystem,
    createInteractionSystem,
    createTutorialSystem,
    createSimpleChoiceSystem,
    createRematchSystem,
    createUndoSystem,
    createTimingOpportunitySystem,
    createResolutionFrameSystem,
} from '../../engine';
import type { ActionLogEntry, Command, GameEvent, MatchState } from '../../engine/types';
import type { LocalRuntimeControlResolver } from '../../engine/transport/followCurrentTurnPlayer';
import { isManualSetupSelectionEnabledForSeat, registerGameAiRuntime } from '../../engine/ai';
import { createGameEngine } from '../../engine/adapter';
import { qidahenAiRuntime } from './ai';
import { QIDAHEN_AUDIO_CONFIG } from './audio.config';
import { QidahenDomain } from './domain';
import type { QidahenCore } from './domain';
import { QIDAHEN_COMMANDS } from './domain/commands';
import { createQidahenInteractionSystem, createQidahenResponseValidationSystem } from './domain/interactionSystem';
import { createQidahenTurnResolutionSystem } from './domain/turnResolutionSystem';
import { QIDAHEN_TURN_RESOLUTION_CHOICE } from './domain/turnResolutionTypes';
import {
    getInteractionSourceId,
    QIDAHEN_GRANT_PARDON_INTERACTION_SOURCE_ID,
    QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID,
    QIDAHEN_FEIGNED_RETREAT_INTERACTION_SOURCE_ID,
    QIDAHEN_RAID_AND_AMBUSH_INTERACTION_SOURCE_ID,
    QIDAHEN_POST_BATTLE_INTERACTION_SOURCE_ID,
} from './domain/interactionSources';
import { QIDAHEN_MAX_PLAYERS, QIDAHEN_MIN_PLAYERS } from './roomSetup';

const ACTION_ALLOWLIST = Object.values(QIDAHEN_COMMANDS);

const findFactionPlayerId = (core: QidahenCore, factionId?: string): string | undefined => {
    if (!factionId || !(factionId in core.factions)) return undefined;
    return core.factions[factionId as keyof QidahenCore['factions']]?.playerId;
};

const battlePrompts = new Set<string>([
    QIDAHEN_PENDING_TARGET_INTERACTION_SOURCE_ID, QIDAHEN_FEIGNED_RETREAT_INTERACTION_SOURCE_ID,
    QIDAHEN_RAID_AND_AMBUSH_INTERACTION_SOURCE_ID, QIDAHEN_POST_BATTLE_INTERACTION_SOURCE_ID,
]);

const resolveQidahenLocalRuntimeControlledPlayerId: LocalRuntimeControlResolver = args => {
    const interaction = args.state.sys?.interaction?.current;
    // 热座战斗中的守城、暗置和战损决定属于响应方。教程和电脑席不切换人类视角。
    if (interaction && battlePrompts.has(getInteractionSourceId(interaction) ?? '')
        && !args.state.sys.tutorial?.active && args.seatControllers?.[interaction.playerId]?.type === 'human') {
        return interaction.playerId;
    }
    return interaction && (getInteractionSourceId(interaction) === QIDAHEN_GRANT_PARDON_INTERACTION_SOURCE_ID || (interaction.data as { sourceId?: string }).sourceId === QIDAHEN_TURN_RESOLUTION_CHOICE)
        ? interaction.playerId
        : args.fallbackPlayerId;
};

const resolveQidahenOnlineAiCurrentPlayerId = (args: {
    state: MatchState<unknown>;
    phase: string;
    fallbackPlayerId: string | null;
}): string | null => {
    const core = args.state.core as QidahenCore | undefined;
    if (!core) {
        return args.fallbackPlayerId;
    }
    const interaction = args.state.sys.interaction?.current;
    if (interaction && (interaction.data as { sourceId?: string }).sourceId === QIDAHEN_TURN_RESOLUTION_CHOICE) return interaction.playerId;

    // AI 合法动作按 factionSelection -> scenarioVote -> 剧本人物/军备选择排序。
    // 初始化时后两类选择会提前写入 core，但阵营选择未完成前它们尚不可执行。
    // 必须先交给当前仍未选阵营的玩家，不能让预置选择抢走恢复归属。
    if (core.factionSelection) {
        const pendingSelectionPlayerId = core.playerIds.find((playerId) => (
            core.factionSelection?.selections[playerId] == null
        ));
        return pendingSelectionPlayerId ?? args.fallbackPlayerId;
    }
    if (core.scenarioVote) {
        const hostPlayerId = core.scenarioVote.hostPlayerId;
        if (core.scenarioVote.votes[hostPlayerId] == null) return hostPlayerId;
        return args.fallbackPlayerId;
    }

    // 剧本前置选择是按势力归属的隐式决策窗口。历史线上房间可能已经把
    // currentPlayer 推进到下一势力，但前一势力仍有待选人物/军备；watchdog
    // 必须把恢复归属还原到真正拥有待选项的 seat，避免给下一位 AI 生成
    // 通用 ADVANCE_PHASE（七大恨没有该命令）。
    const pendingFactionId = core.pendingScenarioCharacterChoices[0]?.factionId
        ?? core.pendingScenarioArmamentChoices[0]?.factionId;
    const pendingPlayerId = pendingFactionId
        ? core.factions[pendingFactionId]?.playerId
        : undefined;

    return pendingPlayerId ?? args.fallbackPlayerId;
};

const buildQidahenOnlineAiFeedbackDiagnosticContext = (args: {
    state: MatchState<unknown>;
}): Record<string, unknown> => {
    const core = args.state.core as QidahenCore | undefined;
    if (!core) return {};

    const factionSelection = core.factionSelection;
    const scenarioVote = core.scenarioVote;
    return {
        turnPhase: core.turnPhase,
        factionCount: Object.keys(core.factions).length,
        factionSelection: factionSelection
            ? {
                pendingCount: core.playerIds.filter((playerId) => factionSelection.selections[playerId] == null).length,
                selectedCount: Object.keys(factionSelection.selections).length,
            }
            : null,
        scenarioVote: scenarioVote
            ? {
                hasHost: Boolean(scenarioVote.hostPlayerId),
                pendingCount: Object.entries(scenarioVote.votes)
                    .filter(([, vote]) => vote == null)
                    .length,
            }
            : null,
        pendingScenarioCharacterChoices: core.pendingScenarioCharacterChoices.map((group) => ({
            count: group.count,
            optionCount: group.characterIds.length,
        })),
        pendingScenarioArmamentChoices: core.pendingScenarioArmamentChoices.map((group) => ({
            count: group.count,
            optionCount: group.armamentIds.length,
        })),
    };
};

const resolveQidahenManualSetupSelectionTakeoverPlayerId = (args: {
    sharedState: MatchState<unknown>;
    seatControllers: Record<string, unknown>;
    hasManualDispatch: boolean;
}): string | null => {
    if (!args.hasManualDispatch) {
        return null;
    }
    const core = args.sharedState.core as {
        factionSelection?: {
            selections?: Record<string, unknown>;
        } | null;
    } | undefined;
    const selections = core?.factionSelection?.selections;
    if (!selections || typeof selections !== 'object') {
        return null;
    }
    return Object.entries(args.seatControllers)
        .filter(([, controller]) => isManualSetupSelectionEnabledForSeat(
            controller as { type?: unknown; manualSetupSelection?: unknown; manualFactionSelection?: unknown },
        ))
        .map(([playerId]) => playerId)
        .find((playerId) => typeof selections[playerId] !== 'string' || selections[playerId] === 'unselected')
        ?? null;
};

const shouldReleaseQidahenManualSetupSelection = (args: {
    sharedState: MatchState<unknown>;
    playerId: string;
    actionKind: string;
    selectionId: string;
}): boolean | undefined => {
    if (args.actionKind !== 'faction-selection') {
        return undefined;
    }
    const core = args.sharedState.core as {
        factionSelection?: {
            selections?: Record<string, unknown>;
        } | null;
    } | undefined;
    if (core && core.factionSelection === null) {
        return true;
    }
    return core?.factionSelection?.selections?.[args.playerId] === args.selectionId;
};

const getPayloadValue = (command: Command, key: string): unknown => (
    command.payload && typeof command.payload === 'object'
        ? (command.payload as Record<string, unknown>)[key]
        : undefined
);

const formatQidahenFallbackLogText = (core: QidahenCore, command: Command): string => {
    switch (command.type) {
        case QIDAHEN_COMMANDS.CAST_SCENARIO_VOTE:
            return getPayloadValue(command, 'scenarioId') ? '房主选择剧本' : '清空剧本选择';
        case QIDAHEN_COMMANDS.SELECT_FACTION:
            return '确认阵营';
        case QIDAHEN_COMMANDS.SELECT_REGION: {
            const regionId = getPayloadValue(command, 'regionId');
            const regionName = typeof regionId === 'string'
                ? core.regions.find((region) => region.id === regionId)?.name
                : undefined;
            return regionName ? `选择地图区域：${regionName}` : '选择地图区域';
        }
        case QIDAHEN_COMMANDS.CONFIRM_PREVIEW_ACTION:
        case QIDAHEN_COMMANDS.EXECUTE_ACTION: {
            const actionId = getPayloadValue(command, 'actionId');
            const actionLabel = typeof actionId === 'string'
                ? core.actionChoices.find((action) => action.id === actionId)?.label
                : undefined;
            return `${command.type === QIDAHEN_COMMANDS.EXECUTE_ACTION ? '执行行动' : '选择行动'}${actionLabel ? `：${actionLabel}` : ''}`;
        }
        case QIDAHEN_COMMANDS.SELECT_WHEEL_MOVE:
        case QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE: {
            const moveId = getPayloadValue(command, 'moveId');
            const moveLabel = typeof moveId === 'string'
                ? core.wheelMoveChoices.find((move) => move.id === moveId)?.label
                : undefined;
            return `${command.type === QIDAHEN_COMMANDS.EXECUTE_WHEEL_MOVE ? '执行轮盘移动' : '选择轮盘移动'}${moveLabel ? `：${moveLabel}` : ''}`;
        }
        case QIDAHEN_COMMANDS.SELECT_PAYMENT_CARD:
            return '选择支付手牌';
        case QIDAHEN_COMMANDS.SELECT_HAND_LIMIT_DISCARD_CARD:
            return '选择超限弃牌';
        case QIDAHEN_COMMANDS.SELECT_SUN_YUANHUA_TECH_CARD:
            return '选择孙元化弃牌';
        case QIDAHEN_COMMANDS.SELECT_GAO_DI_DISPATCH_CARD:
            return '选择高第调度手牌';
        case QIDAHEN_COMMANDS.RESOLVE_HAND_LIMIT_DISCARD:
            return '确认超限弃牌';
        case QIDAHEN_COMMANDS.RESOLVE_SUN_YUANHUA_TECH:
            return '结算孙元化';
        case QIDAHEN_COMMANDS.RESOLVE_GAO_DI_DISPATCH:
            return '结算高第调度';
        case QIDAHEN_COMMANDS.RESOLVE_INTERNAL_DISPATCH:
            return '确认调度选择';
        case QIDAHEN_COMMANDS.EXECUTE_SELECTED_ACTION:
            return '执行已选行动';
        case QIDAHEN_COMMANDS.RESOLVE_PENDING_ACTION:
            return '结算待决行动';
        case QIDAHEN_COMMANDS.PLAY_TACTIC_CARD:
            return '打出战术牌';
        case QIDAHEN_COMMANDS.RESOLVE_POST_BATTLE_DECISION:
            return '结算战后选择';
        case QIDAHEN_COMMANDS.RESOLVE_KHAN_EDICT_CHOICE:
            return '结算大汗令箭';
        case QIDAHEN_COMMANDS.RESOLVE_DIPLOMACY_CHOICE:
            return '确认外交选择';
        case QIDAHEN_COMMANDS.RESOLVE_MA_SHI_TRADE_CHOICE:
            return '确认马市贸易';
        case QIDAHEN_COMMANDS.RESOLVE_DRIVE_TIGER_CONSENT:
            return '确认驱虎吞狼回应';
        case QIDAHEN_COMMANDS.RESOLVE_RECRUIT_CHOICE:
            return '确认征召军队';

        case QIDAHEN_COMMANDS.RESOLVE_SCENARIO_CHARACTER_CHOICE:
            return '确认剧本人物';
        case QIDAHEN_COMMANDS.RESOLVE_SCENARIO_ARMAMENT_CHOICE:
            return '确认剧本军备';
        default:
            return command.type;
    }
};

const findQidahenDomainLog = (core: QidahenCore, events: GameEvent[]) => {
    const timestampByLogId: ReadonlyMap<string, number> = new Map(events.map((event) => [`log-${event.timestamp}`, event.timestamp] as const));
    const entry = core.actionLog.find((item) => timestampByLogId.has(item.id)) ?? null;
    return entry ? { entry, timestamp: timestampByLogId.get(entry.id) ?? null } : null;
};

function formatQidahenActionEntry({
    command,
    state,
    events,
}: {
    command: Command;
    state: MatchState<unknown>;
    events: GameEvent[];
}): ActionLogEntry | null {
    const core = state.core as QidahenCore;
    const domainLog = findQidahenDomainLog(core, events);
    const timestamp = domainLog?.timestamp ?? events[0]?.timestamp ?? command.timestamp ?? 0;
    const text = domainLog?.entry.publicText ?? domainLog?.entry.text ?? formatQidahenFallbackLogText(core, command);

    return {
        id: domainLog?.entry.id ? `qidahen-${domainLog.entry.id}` : `${command.type}-${command.playerId}-${timestamp}`,
        timestamp,
        actorId: findFactionPlayerId(core, domainLog?.entry.faction) ?? command.playerId,
        kind: command.type,
        segments: [{ type: 'text', text }],
    };
}

const systems: import('../../engine/systems/types').EngineSystem<QidahenCore>[] = [
    createActionLogSystem({
        commandAllowlist: ACTION_ALLOWLIST,
        formatEntry: formatQidahenActionEntry,
    }),
    createUndoSystem({
        snapshotCommandAllowlist: ACTION_ALLOWLIST,
    }),
    createInteractionSystem(),
    createTutorialSystem(),
    createEventStreamSystem(),
    createQidahenResponseValidationSystem(),
    createSimpleChoiceSystem(),
    createQidahenInteractionSystem(),
    createQidahenTurnResolutionSystem(),
    createTimingOpportunitySystem(QidahenDomain),
    createResolutionFrameSystem(),
    createRematchSystem(),
];

export const engineConfig = {
    ...createGameEngine({
    domain: QidahenDomain,
    systems,
    minPlayers: QIDAHEN_MIN_PLAYERS,
    maxPlayers: QIDAHEN_MAX_PLAYERS,
    commandTypes: Object.values(QIDAHEN_COMMANDS),
    }),
    onlineAiRecovery: {
        // 七大恨没有通用 ADVANCE_PHASE；预置选择/行动窗口必须由本游戏
        // 的合法命令恢复，禁止 watchdog 发送未知命令污染线上房间。
        disableFallbackAdvancePhase: true,
        resolveCurrentPlayerId: resolveQidahenOnlineAiCurrentPlayerId,
        buildFeedbackDiagnosticContext: buildQidahenOnlineAiFeedbackDiagnosticContext,
        resolveManualSetupSelectionTakeoverPlayerId: resolveQidahenManualSetupSelectionTakeoverPlayerId,
        shouldReleaseManualSetupAttemptFromSharedState: shouldReleaseQidahenManualSetupSelection,
        resolveManualSetupSelectionActionKindFromCommand: ({ type, payload }: { type: string; payload: unknown }) => (
            type === QIDAHEN_COMMANDS.SELECT_FACTION
            && Boolean(payload)
            && typeof payload === 'object'
            && !Array.isArray(payload)
            && typeof (payload as { factionId?: unknown }).factionId === 'string'
                ? 'faction-selection'
                : undefined
        ),
    },
    resolveLocalRuntimeControlledPlayerId: resolveQidahenLocalRuntimeControlledPlayerId,
};

registerGameAiRuntime(qidahenAiRuntime);

export { QIDAHEN_AUDIO_CONFIG as audioConfig };
export default engineConfig;
