/**
 * DiceThrone 游戏定义（新引擎架构）
 * 
 * 使用领域内核 + 引擎适配器
 */

import type { ActionLogEntry, ActionLogSegment, Command, GameEvent, MatchState, PlayerId } from '../../engine/types';
import {
    createActionLogSystem,
    createCheatSystem,
    createEventStreamSystem,
    createFlowSystem,
    createInteractionSystem,
    createSimpleChoiceSystem,
    createCompareRollChoiceSystem,
    createMultistepChoiceSystem,
    createRematchSystem,
    createResponseWindowSystem,
    createTutorialSystem,
    createTimingOpportunitySystem,
    createUndoSystem,
} from '../../engine';
import { createGameEngine } from '../../engine/adapter';
import type { GameEngineConfig } from '../../engine/transport/engineConfig';
import { buildDamageBreakdownSegment, type DamageSourceResolver } from '../../engine/primitives/actionLogHelpers';
import { DiceThroneDomain } from './domain';
import { getDiceDefinition } from './domain/diceRegistry';
import { DICETHRONE_COMMANDS, TOKEN_IDS } from './domain/ids';
import type {
    AbilityCard,
    DiceThroneCore,
    DiceThroneCommand,
    DiceThroneEvent,
    DtResponseWindowType,
    TurnPhase,
    ChoiceResolvedEvent,
    DamageDealtEvent,
    AttackResolvedEvent,
    HealAppliedEvent,
    StatusAppliedEvent,
    StatusRemovedEvent,
    AbilityActivatedEvent,
    TokenGrantedEvent,
    TokenConsumedEvent,
    TokenUsedEvent,
    CpChangedEvent,
    CardDrawnEvent,
    BonusDieRolledEvent,
    BonusDiceSettledEvent,
    BonusDieRerolledEvent,
    DamageShieldGrantedEvent,
    DieModifiedEvent,
    DieRerolledEvent,
} from './domain/types';
import { getCommandCategory, CommandCategory, validateCommandCategories } from './domain/commandCategories';
import { createDiceThroneEventSystem } from './domain/systems';
import { createDoctorStrangeSpellSystem } from './domain/doctorStrange/system';
import { canAdvancePhase, getNextPhase, getRollerId, getActiveDice } from './domain/rules';
import { isCurrentBonusRollSettlement, resolveCurrentRollContext } from './domain/rollContext';
import { findPlayerAbility } from './domain/abilityLookup';
import { DICETHRONE_CHEAT_COMMANDS, diceThroneCheatModifier } from './domain/cheatModifier';
import { diceThroneFlowHooks } from './domain/flowHooks';
import { createDiceThroneTimingOpportunitySystemConfig } from './domain/timingOpportunities';
import {
    buildDiceThroneTokenResponseChoiceContractSignature,
    projectDiceThroneTokenResponseChoiceContract,
    readDiceThroneTokenResponseChoiceContract,
    resolveDiceThroneTokenResponseInteractionPendingDamageId,
    resolveDiceThroneTokenResponseSkipCommand,
} from './domain/tokenResponseChoiceContract';
import { isCardPlayableInResponseWindow } from './domain/rules';
import { isDirectDiceInterferenceActor } from './domain/responseWindowGuards';
import { ASSETS, DICE_ATLAS } from './ui/assets';
import {
    isManualSetupSelectionEnabledForSeat,
    registerGameAiRuntime,
    type ManualSetupSeatControllerLike,
} from '../../engine/ai';
import { diceThroneAiRuntime } from './ai';
import { resolveDiceThroneLocalPregameControlledPlayerId } from './localPregameControl';
import { getDiceThroneCardPreviewRef, hasDiceThroneCharacterCard } from './ui/cardPreviewHelper';

// ============================================================================
// ActionLog 共享白名单 + 格式化
// ============================================================================

const ACTION_LOG_ALLOWLIST = [
    'PLAY_CARD',
    'PLAY_UPGRADE_CARD',
    'DISCARD_CARD',
    'SELL_CARD',
    'UNDO_SELL_CARD',
    // 注意：阶段推进属于明确的规则行为，允许撤回 + 记录。
    'ADVANCE_PHASE',
    'USE_DEJA_VU',
    'SELECT_ABILITY',
    'USE_TOKEN',
    'SKIP_TOKEN_RESPONSE',
    'USE_PURIFY',
    'PAY_TO_REMOVE_KNOCKDOWN',
    'USE_PASSIVE_ABILITY',
    // 卡牌/交互改骰与重掷会生成 DIE_MODIFIED / DIE_REROLLED，需要进入玩家可见行动日志。
    'MODIFY_DIE',
    'REROLL_DIE',
    'REROLL_BONUS_DIE',
    // 确认投掷：记录最终骰面结果
    'CONFIRM_ROLL',
    // 确认对掷：记录双方骰面与胜负结果
    'CONFIRM_COMPARE_ROLL',
    // 交互确认会承载关键选择结果（如暴击/精准），需要进入操作日志
    'SYS_INTERACTION_RESPOND',
    // 状态选择类卡牌效果会直接发出 REMOVE_STATUS，后续 TOKEN_CONSUMED / STATUS_REMOVED
    // 是玩家需要看到的结算结果。
    'REMOVE_STATUS',
    // 调试/测试直接伤害仍走正式 DAMAGE_DEALT 事件链，需要验证 ActionLog 渲染。
    DICETHRONE_CHEAT_COMMANDS.DEAL_DAMAGE,
] as const;

const UNDO_ALLOWLIST = [
    'PLAY_CARD',
    'PLAY_UPGRADE_CARD',
    'SELL_CARD',
    'SELECT_ABILITY',
    'ADVANCE_PHASE',
    'USE_DEJA_VU',
] as const;

const DT_NS = 'game-dicethrone';

const isBonusDieSummaryEvent = (event: BonusDieRolledEvent): boolean => (
    typeof event.payload.effectKey === 'string'
    && event.payload.effectKey.includes('.result')
);

const hasPendingBonusDiceSettlementRequestForPlayer = (events: GameEvent[], playerId: PlayerId): boolean => (
    events.some(event => event.type === 'BONUS_DICE_REROLL_REQUESTED'
        && typeof (event as { payload?: { settlement?: { attackerId?: unknown } } }).payload?.settlement?.attackerId === 'string'
        && (event as { payload?: { settlement?: { attackerId?: unknown } } }).payload?.settlement?.attackerId === playerId)
);

const OFFENSIVE_ROLL_END_TOKEN_EFFECT_KEYS: Partial<Record<string, string>> = {
    [TOKEN_IDS.CRIT]: 'actionLog.offensiveRollEndTokenEffect.crit',
    [TOKEN_IDS.ACCURACY]: 'actionLog.offensiveRollEndTokenEffect.accuracy',
    [TOKEN_IDS.LOADED]: 'actionLog.offensiveRollEndTokenEffect.loaded',
};

function getOffensiveRollEndTokenEffectKey(
    tokenId?: string,
    customId?: string,
): string | null {
    if (!tokenId || !customId?.startsWith('use-')) return null;
    return OFFENSIVE_ROLL_END_TOKEN_EFFECT_KEYS[tokenId] ?? null;
}

/** DiceThrone 伤害来源解析器（实现 DamageSourceResolver 接口） */
const dtDamageSourceResolver: DamageSourceResolver = {
    resolve(sourceAbilityId: string) {
        // 系统来源映射
        switch (sourceAbilityId) {
            case 'upkeep-burn': return { label: 'actionLog.damageSource.upkeepBurn', isI18n: true, ns: DT_NS };
            case 'upkeep-poison': return { label: 'actionLog.damageSource.upkeepPoison', isI18n: true, ns: DT_NS };
            case 'retribution-reflect': return { label: 'actionLog.damageSource.retribution', isI18n: true, ns: DT_NS };
            case 'samurai-back-strike-reflect': return { label: 'actionLog.damageSource.backStrike', isI18n: true, ns: DT_NS };
        }
        return null;
    },
};

/**
 * 将 sourceAbilityId 解析为可读的 i18n 来源标签
 * 需要访问 core 状态（技能表查找），所以保留为独立函数而非 resolver 方法
 */
function resolveAbilitySourceLabel(
    sourceAbilityId: string | undefined,
    core: DiceThroneCore,
    _playerId: PlayerId,
): { label: string; isI18n: boolean; ns?: string } | null {
    if (!sourceAbilityId) return null;
    // 先走 resolver（系统来源）
    const fromResolver = dtDamageSourceResolver.resolve(sourceAbilityId);
    if (fromResolver) return fromResolver;
    // 从双方玩家技能表中查找（支持变体 ID）
    for (const pid of Object.keys(core.players)) {
        const found = findPlayerAbility(core, pid, sourceAbilityId);
        if (found) {
            const label = found.variant?.name ?? found.ability.name;
            if (label) {
                return { label, isI18n: label.includes('.'), ns: DT_NS };
            }
        }
    }
    // 被动能力也会作为伤害来源，例如吸血鬼领主的“鲜血之力”加伤。
    for (const player of Object.values(core.players)) {
        const passive = player.passiveAbilities?.find(ability => ability.id === sourceAbilityId);
        if (passive?.nameKey) {
            return { label: passive.nameKey, isI18n: true, ns: DT_NS };
        }
    }
    // 卡牌 ID 解析
    if (sourceAbilityId.startsWith('card-')) {
        const card = findDiceThroneCard(core, sourceAbilityId);
        if (card?.name) {
            return { label: card.name, isI18n: card.name.includes('.'), ns: DT_NS };
        }
    }
    return { label: sourceAbilityId, isI18n: false };
}

function formatDiceThroneActionEntry({
    command,
    state,
    events,
    afterEventsRound = 0,
}: {
    command: Command;
    state: MatchState<unknown>;
    events: GameEvent[];
    afterEventsRound?: number;
}): ActionLogEntry | ActionLogEntry[] | null {
    const core = (state as MatchState<DiceThroneCore>).core;
    const timestamp = typeof command.timestamp === 'number' ? command.timestamp : 0;
    const entries: ActionLogEntry[] = [];
    const tokenDefinitions = core.tokenDefinitions ?? [];
    const shouldRecordCommandEntry = afterEventsRound === 0;
    const eventStreamEntryIdByEvent = new Map<GameEvent, number>();
    for (const eventStreamEntry of state.sys?.eventStream?.entries ?? []) {
        eventStreamEntryIdByEvent.set(eventStreamEntry.event, eventStreamEntry.id);
    }
    const getEventLogIdentity = (event: GameEvent, eventIndex: number, entryTimestamp: number): string => {
        const eventStreamId = eventStreamEntryIdByEvent.get(event);
        return eventStreamId === undefined
            ? `${entryTimestamp}-${eventIndex}`
            : `event-${eventStreamId}`;
    };

    // i18n segment 工厂：延迟翻译，渲染时由客户端 useTranslation 翻译
    const i18nSeg = (
        key: string,
        params?: Record<string, string | number>,
        paramI18nKeys?: string[],
    ) => ({
        type: 'i18n' as const,
        ns: DT_NS,
        key,
        ...(params ? { params } : {}),
        ...(paramI18nKeys ? { paramI18nKeys } : {}),
    });

    const getTokenI18nKey = (tokenId: string): string => {
        const def = tokenDefinitions.find(item => item.id === tokenId);
        if (!def?.name) return tokenId;
        // 如果 name 包含 '.'，说明是 i18n key（如 'token.shield.name'）
        if (def.name.includes('.')) return def.name;
        return def.name;
    };

    const getAbilityI18nKey = (rawName?: string): string => {
        if (!rawName) return '';
        // 如果包含 '.'，说明是 i18n key
        if (rawName.includes('.')) return rawName;
        return rawName;
    };

    const getPlayerCharacterId = (playerId?: PlayerId): string | undefined => {
        if (!playerId) return undefined;
        const characterId = core.players[playerId]?.characterId;
        return characterId && characterId !== 'unselected' ? characterId : undefined;
    };

    const resolveCardPreviewRef = (
        cardId: string,
        actorId?: PlayerId,
        card?: AbilityCard,
    ) => {
        const characterId = getPlayerCharacterId(actorId);
        if (characterId) {
            const characterPreviewRef = getDiceThroneCardPreviewRef(cardId, characterId);
            if (characterPreviewRef) return characterPreviewRef;
            if (hasDiceThroneCharacterCard(cardId, characterId)) return undefined;
        }

        return card?.previewRef ?? getDiceThroneCardPreviewRef(cardId) ?? undefined;
    };

    const buildCardSegment = (
        cardId: string,
        actorId: PlayerId,
        card?: AbilityCard,
    ): ActionLogSegment => {
        const resolvedCard = card ?? findDiceThroneCard(core, cardId, actorId) ?? findDiceThroneCard(core, cardId);
        const previewText = resolvedCard?.name ?? cardId;
        const isI18nKey = previewText.includes('.');
        const previewRef = resolveCardPreviewRef(cardId, actorId, resolvedCard);
        return {
            type: 'card',
            cardId,
            previewText,
            ...(isI18nKey ? { previewTextNs: DT_NS } : {}),
            ...(previewRef ? { previewRef } : {}),
        };
    };

    const buildCardSource = (sourceId: string, actorId: PlayerId): {
        actorId: PlayerId;
        cardSegment: ActionLogSegment;
    } => {
        const card = findDiceThroneCard(core, sourceId, actorId) ?? findDiceThroneCard(core, sourceId);
        return {
            actorId,
            cardSegment: buildCardSegment(sourceId, actorId, card),
        };
    };

    const resolveCurrentInteractionSourceCard = (): {
        actorId: PlayerId;
        cardSegment: ActionLogSegment;
    } | null => {
        const currentInteraction = (state as MatchState<DiceThroneCore>).sys?.interaction?.current as {
            kind?: unknown;
            playerId?: unknown;
            data?: unknown;
        } | undefined;
        if (currentInteraction?.kind !== 'dt:card-interaction') return null;
        if (currentInteraction.playerId !== command.playerId) return null;
        const interactionData = currentInteraction.data as { sourceId?: unknown; sourceCardId?: unknown } | undefined;
        const sourceId = typeof interactionData?.sourceId === 'string'
            ? interactionData.sourceId
            : interactionData?.sourceCardId;
        if (typeof sourceId !== 'string' || !sourceId.startsWith('card-')) return null;
        return buildCardSource(sourceId, command.playerId);
    };

    const resolveConfirmedInteractionSourceCard = (): {
        actorId: PlayerId;
        cardSegment: ActionLogSegment;
    } | null => {
        const currentSource = resolveCurrentInteractionSourceCard();
        if (currentSource) return currentSource;

        for (let i = events.length - 1; i >= 0; i -= 1) {
            const event = events[i] as GameEvent & {
                payload?: {
                    playerId?: unknown;
                    sourceId?: unknown;
                };
            };
            if (event.type !== 'SYS_INTERACTION_CONFIRMED') continue;
            const sourceId = event.payload?.sourceId;
            if (typeof sourceId !== 'string' || !sourceId.startsWith('card-')) continue;
            const actorId = typeof event.payload?.playerId === 'string'
                ? event.payload.playerId as PlayerId
                : command.playerId;
            return buildCardSource(sourceId, actorId);
        }
        return null;
    };

    const isRemoveStatusResolutionEvent = (event: GameEvent): boolean => (
        (event as { sourceCommandType?: string }).sourceCommandType === 'REMOVE_STATUS'
    );

    const buildCompareRollParticipantLabelSegment = (participant: {
        label?: string;
        labelKey?: string;
        labelParams?: Record<string, string | number>;
    }): ActionLogSegment => {
        if (participant.labelKey) {
            return i18nSeg(participant.labelKey, participant.labelParams);
        }
        return { type: 'text', text: participant.label ?? '' };
    };

    const buildCompareRollDiceSegment = (participant: {
        characterId?: string;
        roll: number;
    }): ActionLogSegment | null => {
        if (!participant.characterId) return null;
        const spriteAsset = ASSETS.DICE_SPRITE(participant.characterId);
        const value = Math.max(1, Math.min(6, participant.roll));
        const mapping = DICE_ATLAS.faceMap[value] ?? DICE_ATLAS.faceMap[1];
        return {
            type: 'diceResult',
            spriteAsset,
            spriteCols: DICE_ATLAS.cols,
            spriteRows: DICE_ATLAS.rows,
            dice: [{
                value,
                col: mapping.col,
                row: mapping.row,
            }],
        };
    };

    const buildDiceResultSegment = (
        playerId: PlayerId,
        values: number[],
    ): ActionLogSegment | null => {
        const characterId = core.players[playerId]?.characterId;
        if (!characterId || characterId === 'unselected' || values.length === 0) return null;
        return {
            type: 'diceResult',
            spriteAsset: ASSETS.DICE_SPRITE(characterId),
            spriteCols: DICE_ATLAS.cols,
            spriteRows: DICE_ATLAS.rows,
            dice: values.map((rawValue) => {
                const value = Math.max(1, Math.min(6, rawValue));
                const mapping = DICE_ATLAS.faceMap[value] ?? DICE_ATLAS.faceMap[1];
                return { value, col: mapping.col, row: mapping.row };
            }),
        };
    };

    if (shouldRecordCommandEntry && (command.type === 'PLAY_CARD' || command.type === 'PLAY_UPGRADE_CARD')) {
        const cardId = (command.payload as { cardId: string }).cardId;
        const card = findDiceThroneCard(core, cardId, command.playerId);
        if (!card) return null;

        const actionKey = command.type === 'PLAY_UPGRADE_CARD'
            ? 'actionLog.playUpgradeCard'
            : 'actionLog.playCard';

        const cardSegment = buildCardSegment(card.id, command.playerId, card);

        entries.push({
            id: `${command.type}-${command.playerId}-${timestamp}`,
            timestamp,
            actorId: command.playerId,
            kind: command.type,
            segments: [
                i18nSeg(actionKey),
                cardSegment,
            ],
        });

        // 卡牌效果包含投掷时，记录投掷结果
        const bonusDieEvents = events.filter(
            (e): e is BonusDieRolledEvent => e.type === 'BONUS_DIE_ROLLED'
        );
        const hasDeferredBonusDiceSettlement = hasPendingBonusDiceSettlementRequestForPlayer(events, command.playerId);
        if (bonusDieEvents.length > 0 && !hasDeferredBonusDiceSettlement) {
            const isChoiceResult = bonusDieEvents.some(event => event.payload.presentationKind === 'choice');
            const rollSegments: ActionLogSegment[] = [
                i18nSeg(isChoiceResult ? 'actionLog.cardChoiceResult' : 'actionLog.cardRollResult'),
            ];
            for (const bde of bonusDieEvents) {
                const effectKey = bde.payload.effectKey;
                if (effectKey) {
                    rollSegments.push(i18nSeg(effectKey, bde.payload.effectParams));
                }
            }
            entries.push({
                id: `${command.type}-ROLL-${command.playerId}-${timestamp}`,
                timestamp: timestamp + 1,
                actorId: command.playerId,
                kind: 'CARD_ROLL_RESULT',
                segments: rollSegments,
            });
        }
    }

    if (shouldRecordCommandEntry && command.type === 'SELL_CARD') {
        const cardId = (command.payload as { cardId: string }).cardId;
        const card = findDiceThroneCard(core, cardId, command.playerId);

        const segments: ActionLogSegment[] = [
            i18nSeg('actionLog.sellCard'),
            buildCardSegment(cardId, command.playerId, card),
        ];
        segments.push(i18nSeg('actionLog.sellCardCp'));

        entries.push({
            id: `SELL_CARD-${command.playerId}-${timestamp}`,
            timestamp,
            actorId: command.playerId,
            kind: 'SELL_CARD',
            segments,
        });
    }

    if (shouldRecordCommandEntry && command.type === 'DISCARD_CARD') {
        const cardId = (command.payload as { cardId: string }).cardId;
        const card = findDiceThroneCard(core, cardId, command.playerId);

        const segments: ActionLogSegment[] = [
            i18nSeg('actionLog.discardCard'),
            buildCardSegment(cardId, command.playerId, card),
        ];

        entries.push({
            id: `DISCARD_CARD-${command.playerId}-${timestamp}`,
            timestamp,
            actorId: command.playerId,
            kind: 'DISCARD_CARD',
            segments,
        });
    }

    if (shouldRecordCommandEntry && command.type === 'UNDO_SELL_CARD') {
        const undoEvent = events.find((event) => event.type === 'SELL_UNDONE') as { payload?: { cardId?: string } } | undefined;
        const cardId = undoEvent?.payload?.cardId ?? core.lastSoldCardId ?? '';
        const card = cardId ? findDiceThroneCard(core, cardId, command.playerId) : undefined;

        const segments: ActionLogSegment[] = [
            i18nSeg('actionLog.undoSellCard'),
        ];
        if (cardId) {
            segments.push(buildCardSegment(cardId, command.playerId, card));
        }

        entries.push({
            id: `UNDO_SELL_CARD-${command.playerId}-${timestamp}`,
            timestamp,
            actorId: command.playerId,
            kind: 'UNDO_SELL_CARD',
            segments,
        });
    }

    if (shouldRecordCommandEntry && command.type === 'ADVANCE_PHASE') {
        const phaseChanged = [...events]
            .reverse()
            .find(event => event.type === 'SYS_PHASE_CHANGED') as
            | { payload?: { to?: string; activePlayerId?: string } }
            | undefined;
        const currentPhase = (state as MatchState<DiceThroneCore>).sys?.phase as TurnPhase | undefined;
        const nextPhase = phaseChanged?.payload?.to ?? (currentPhase ? getNextPhase(core, currentPhase) : undefined);
        const phaseI18nKey = nextPhase ? `phase.${nextPhase}.label` : '';
        const actorId = phaseChanged?.payload?.activePlayerId ?? command.playerId;
        entries.push({
            id: `${command.type}-${command.playerId}-${timestamp}`,
            timestamp,
            actorId,
            kind: command.type,
            segments: [i18nSeg('actionLog.advancePhase', { phase: phaseI18nKey }, ['phase'])],
        });

    }

    // onPhaseEnter may emit this event in a later afterEvents round, so it must
    // not be gated by shouldRecordCommandEntry (which is only true in round 0).
    const autoDefenseEvent = command.type === 'ADVANCE_PHASE'
        ? events.find(
            (event): event is AbilityActivatedEvent => {
                if (event.type !== 'ABILITY_ACTIVATED') return false;
                const payload = event.payload;
                return typeof payload === 'object'
                    && payload !== null
                    && 'isDefense' in payload
                    && payload.isDefense === true
                    && 'abilityId' in payload
                    && typeof payload.abilityId === 'string'
                    && 'playerId' in payload
                    && typeof payload.playerId === 'string'
                    && event.sourceCommandType === 'ADVANCE_PHASE';
            }
        )
        : undefined;
    if (autoDefenseEvent) {
        const { abilityId, playerId } = autoDefenseEvent.payload;
        const match = findPlayerAbility(core, playerId, abilityId);
        const rawAbilityName = match?.variant?.name ?? match?.ability.name ?? abilityId;
        const abilityNameKey = getAbilityI18nKey(rawAbilityName) || abilityId;
        const isI18nKey = abilityNameKey.includes('.');
        entries.push({
            id: `AUTO_DEFENSE-${playerId}-${abilityId}-${timestamp}`,
            timestamp: timestamp + 0.5,
            actorId: playerId,
            kind: 'SELECT_ABILITY',
            segments: [i18nSeg(
                'actionLog.abilityActivatedDefense',
                { abilityName: abilityNameKey },
                isI18nKey ? ['abilityName'] : undefined,
            )],
        });
    }

    if (shouldRecordCommandEntry && command.type === 'SELECT_ABILITY') {
        const abilityEvent = events.find(
            event => event.type === 'ABILITY_ACTIVATED'
        ) as AbilityActivatedEvent | undefined;
        const abilityId = abilityEvent?.payload.abilityId
            ?? (command.payload as { abilityId?: string }).abilityId;
        const playerId = abilityEvent?.payload.playerId ?? command.playerId;
        if (abilityId && playerId) {
            const match = findPlayerAbility(core, playerId, abilityId);
            // 分层型变体有独立名称时优先使用（如战斗"而非父级"力大无穷 II"）
            const rawAbilityName = match?.variant?.name ?? match?.ability.name ?? abilityId;
            const abilityNameKey = getAbilityI18nKey(rawAbilityName) || abilityId;
            const isI18nKey = abilityNameKey.includes('.');
            const actionKey = abilityEvent?.payload.isDefense
                ? 'actionLog.abilityActivatedDefense'
                : 'actionLog.abilityActivated';
            entries.push({
                id: `${command.type}-${playerId}-${timestamp}`,
                timestamp,
                actorId: playerId,
                kind: command.type,
                segments: [i18nSeg(
                    actionKey,
                    { abilityName: abilityNameKey },
                    isI18nKey ? ['abilityName'] : undefined,
                )],
            });
        }
    }

    if (shouldRecordCommandEntry && command.type === 'USE_PURIFY') {
        const statusId = (command.payload as { statusId?: string }).statusId;
        if (statusId) {
            const tokenKey = getTokenI18nKey(statusId);
            const isI18nKey = tokenKey.includes('.');
            entries.push({
                id: `USE_PURIFY-${command.playerId}-${timestamp}`,
                timestamp,
                actorId: command.playerId,
                kind: 'USE_PURIFY',
                segments: [
                    i18nSeg('actionLog.usePurify', { statusLabel: tokenKey }, isI18nKey ? ['statusLabel'] : undefined),
                ],
            });
        }
    }

    if (shouldRecordCommandEntry && command.type === 'PAY_TO_REMOVE_KNOCKDOWN') {
        entries.push({
            id: `PAY_TO_REMOVE_KNOCKDOWN-${command.playerId}-${timestamp}`,
            timestamp,
            actorId: command.playerId,
            kind: 'PAY_TO_REMOVE_KNOCKDOWN',
            segments: [
                i18nSeg('actionLog.payToRemoveKnockdown'),
            ],
        });
    }

    if (shouldRecordCommandEntry && command.type === 'USE_PASSIVE_ABILITY') {
        const passiveId = (command.payload as { passiveId?: string }).passiveId;
        if (passiveId) {
            const source = resolveAbilitySourceLabel(passiveId, core, command.playerId);
            const label = source?.label ?? passiveId;
            const isI18nKey = source?.isI18n ?? false;
            entries.push({
                id: `USE_PASSIVE_ABILITY-${command.playerId}-${timestamp}`,
                timestamp,
                actorId: command.playerId,
                kind: 'USE_PASSIVE_ABILITY',
                segments: [
                    i18nSeg('actionLog.usePassiveAbility', { abilityName: label }, isI18nKey ? ['abilityName'] : undefined),
                ],
            });
        }
    }

    if (shouldRecordCommandEntry && command.type === 'CONFIRM_ROLL') {
        const phase = (state as MatchState<DiceThroneCore>).sys?.phase as TurnPhase | undefined;
        const currentRollContext = resolveCurrentRollContext(core, phase);
        const rollerId = getRollerId(core, phase);
        const activeDice = getActiveDice(core);
        const characterId = core.players[rollerId]?.characterId;

        // 奖励骰确认由 BONUS_DICE_SETTLED 单独记录；不能把当前奖励骰复用成正式防御骰确认。
        const isBonusRoll = currentRollContext?.kind === 'bonus';

        if (!isBonusRoll && characterId && characterId !== 'unselected' && activeDice.length > 0) {
            const spriteAsset = getDiceDefinition(activeDice[0]?.definitionId)?.assets?.spriteSheet
                ?? ASSETS.DICE_SPRITE(characterId);
            const SPRITE_COLS = 3;
            const SPRITE_ROWS = 3;
            // 精灵图中骰面值→网格位置的映射
            const FACE_MAP: Record<number, { col: number; row: number }> = {
                1: { col: 0, row: 2 },
                2: { col: 0, row: 1 },
                3: { col: 1, row: 2 },
                4: { col: 1, row: 1 },
                5: { col: 2, row: 1 },
                6: { col: 2, row: 2 },
            };

            const diceData = activeDice.map(die => {
                const mapping = FACE_MAP[die.value] ?? FACE_MAP[1];
                return { value: die.value, col: mapping.col, row: mapping.row };
            });

            const isDefense = phase === 'defensiveRoll';

            // 获取当前选中的技能名
            const abilityId = isDefense
                ? core.pendingAttack?.defenseAbilityId
                : core.pendingAttack?.sourceAbilityId ?? core.activatingAbilityId;
            const segments: ActionLogSegment[] = [];
            if (abilityId) {
                const match = findPlayerAbility(core, rollerId, abilityId);
                const rawName = match?.variant?.name ?? match?.ability.name ?? abilityId;
                const abilityNameKey = getAbilityI18nKey(rawName) || abilityId;
                const isI18nKey = abilityNameKey.includes('.');
                const actionKey = isDefense ? 'actionLog.confirmRollDefenseWithAbility' : 'actionLog.confirmRollWithAbility';
                segments.push(i18nSeg(actionKey, { abilityName: abilityNameKey }, isI18nKey ? ['abilityName'] : undefined));
            } else {
                const actionKey = isDefense ? 'actionLog.confirmRollDefense' : 'actionLog.confirmRoll';
                segments.push(i18nSeg(actionKey));
            }
            segments.push({
                type: 'diceResult',
                spriteAsset,
                spriteCols: SPRITE_COLS,
                spriteRows: SPRITE_ROWS,
                dice: diceData,
            });

            entries.push({
                id: `CONFIRM_ROLL-${rollerId}-${timestamp}`,
                timestamp,
                actorId: rollerId,
                kind: 'CONFIRM_ROLL',
                segments,
            });
        }
    }

    const attackResolved = [...events].reverse().find(
        (event): event is AttackResolvedEvent => event.type === 'ATTACK_RESOLVED'
    );

    events.forEach((event, index) => {
        // 效果事件的 timestamp 必须严格大于命令 entry 的 timestamp，
        // 否则 newest-first 排序时效果会显示在命令下方（看起来先于命令发生）
        const rawEventTs = typeof event.timestamp === 'number' ? event.timestamp : timestamp;
        const entryTimestamp = Math.max(rawEventTs, timestamp + 1 + index);

        if (command.type === 'SYS_INTERACTION_RESPOND' && event.type === 'CHOICE_RESOLVED') {
            const choiceEvent = event as ChoiceResolvedEvent;
            const { tokenId, customId, playerId } = choiceEvent.payload;
            const effectKey = getOffensiveRollEndTokenEffectKey(tokenId, customId);

            if (tokenId && effectKey) {
                const tokenKey = getTokenI18nKey(tokenId);
                const paramI18nKeys = ['effectLabel'];
                if (tokenKey.includes('.')) {
                    paramI18nKeys.push('tokenLabel');
                }

                entries.push({
                    id: `TOKEN_USED-${playerId}-${entryTimestamp}-${index}`,
                    timestamp: entryTimestamp,
                    actorId: playerId,
                    kind: 'TOKEN_USED',
                    segments: [
                        i18nSeg(
                            'actionLog.offensiveRollEndTokenUsed',
                            { tokenLabel: tokenKey, effectLabel: effectKey },
                            paramI18nKeys,
                        ),
                    ],
                });
                return;
            }
        }

        if (event.type === 'CHOICE_REQUESTED') {
            const choiceRequestedEvent = event as GameEvent & {
                payload?: {
                    playerId?: PlayerId;
                    titleKey?: string;
                    compareRoll?: {
                        contestants?: Array<{
                            label?: string;
                            labelKey?: string;
                            labelParams?: Record<string, string | number>;
                            roll: number;
                            characterId?: string;
                        }>;
                        resultText?: string;
                        resultTextKey?: string;
                        resultTextParams?: Record<string, string | number>;
                    };
                };
            };
            const compareRoll = choiceRequestedEvent.payload?.compareRoll;
            const contestants = compareRoll?.contestants;
            if (compareRoll && Array.isArray(contestants) && contestants.length === 2) {
                const first = contestants[0];
                const second = contestants[1];
                const firstDice = buildCompareRollDiceSegment(first);
                const secondDice = buildCompareRollDiceSegment(second);
                const segments: ActionLogSegment[] = [];

                if (choiceRequestedEvent.payload?.titleKey) {
                    segments.push(i18nSeg('actionLog.compareRollPrefix'));
                    segments.push(i18nSeg(choiceRequestedEvent.payload.titleKey));
                    segments.push({ type: 'text', text: ' ' });
                }

                segments.push(buildCompareRollParticipantLabelSegment(first));
                segments.push({ type: 'text', text: ': ' });
                if (firstDice) {
                    segments.push(firstDice);
                } else {
                    segments.push({ type: 'text', text: String(first.roll) });
                }
                segments.push({ type: 'text', text: ' vs ' });
                segments.push(buildCompareRollParticipantLabelSegment(second));
                segments.push({ type: 'text', text: ': ' });
                if (secondDice) {
                    segments.push(secondDice);
                } else {
                    segments.push({ type: 'text', text: String(second.roll) });
                }

                if (compareRoll.resultTextKey || compareRoll.resultText) {
                    segments.push({ type: 'text', text: ' ' });
                    if (compareRoll.resultTextKey) {
                        segments.push(i18nSeg(compareRoll.resultTextKey, compareRoll.resultTextParams));
                    } else if (compareRoll.resultText) {
                        segments.push({ type: 'text', text: compareRoll.resultText });
                    }
                }

                entries.push({
                    id: `COMPARE_ROLL-${choiceRequestedEvent.payload?.playerId ?? command.playerId}-${entryTimestamp}-${index}`,
                    timestamp: entryTimestamp,
                    actorId: choiceRequestedEvent.payload?.playerId ?? command.playerId,
                    kind: 'COMPARE_ROLL',
                    segments,
                });
                return;
            }
        }

        if (event.type === 'DAMAGE_DEALT') {
            const damageEvent = event as DamageDealtEvent;
            const { targetId, amount, actualDamage, sourceAbilityId, modifiers, breakdown, sourcePlayerId, shieldsConsumed } = damageEvent.payload;
            let actorId = targetId;
            if (attackResolved) {
                if (targetId === attackResolved.payload.defenderId) {
                    actorId = attackResolved.payload.attackerId;
                } else if (sourceAbilityId === 'retribution-reflect' && attackResolved.payload.defenderId) {
                    actorId = attackResolved.payload.defenderId;
                }
            } else if (sourcePlayerId && sourcePlayerId !== targetId) {
                // Token 响应窗口关闭后产生的伤害：用 sourcePlayerId 推断攻击方
                actorId = sourcePlayerId;
            }
            // actualDamage 由 reducer 在消耗护盾、防止和 HP 钳制后回填为正式净掉血。
            // 日志只读该正式结果，不能再根据 shieldsConsumed 二次推导。
            const finalDamage = actualDamage ?? amount ?? 0;
            
            const isSelfDamage = actorId === targetId;

            // 解析来源技能名
            const effectiveSourceId = sourceAbilityId ?? attackResolved?.payload.sourceAbilityId;
            const source = resolveAbilitySourceLabel(effectiveSourceId, core, actorId);

            // 使用引擎层通用工具构建 breakdown segment
            const breakdownSeg = buildDamageBreakdownSegment(
                finalDamage,
                {
                    sourceAbilityId: effectiveSourceId,
                    breakdown,
                    modifiers,
                    shieldsConsumed,
                },
                {
                    resolve: (sid) => resolveAbilitySourceLabel(sid, core, actorId),
                },
                DT_NS,
                {
                    // 自定义护盾渲染：解析护盾来源名称
                    renderShields: (shields) => shields.map(shield => {
                        const shieldSource = shield.sourceId
                            ? resolveAbilitySourceLabel(shield.sourceId, core, targetId)
                            : null;
                        return {
                            label: shieldSource?.label ?? 'actionLog.damageSource.shield',
                            labelIsI18n: shieldSource?.isI18n ?? true,
                            labelNs: shieldSource?.isI18n ? shieldSource.ns : DT_NS,
                            value: -shield.absorbed,
                            color: 'negative' as const,
                        };
                    }),
                },
            );

            // 统一用 before + breakdown + after 模式
            let segments: ActionLogSegment[];
            if (isSelfDamage) {
                const afterKey = source ? 'actionLog.damageAfter.takenWithSource' : 'actionLog.damageAfter.taken';
                const afterParams = source ? { source: source.label } : undefined;
                const afterI18nKeys = source?.isI18n ? ['source'] : undefined;
                segments = [
                    i18nSeg('actionLog.damageBefore.taken'),
                    breakdownSeg,
                    i18nSeg(afterKey, afterParams, afterI18nKeys),
                ];
            } else {
                if (source) {
                    segments = [
                        i18nSeg('actionLog.damageBefore.dealt', { targetPlayerId: targetId, source: source.label }, source.isI18n ? ['source'] : undefined),
                        breakdownSeg,
                        i18nSeg('actionLog.damageAfter.dealt', { targetPlayerId: targetId, source: source.label }, source.isI18n ? ['source'] : undefined),
                    ];
                } else {
                    segments = [
                        i18nSeg('actionLog.damageBefore.dealtPlain', { targetPlayerId: targetId }),
                        breakdownSeg,
                        i18nSeg('actionLog.damageAfter.dealtPlain', { targetPlayerId: targetId }),
                    ];
                }
            }

            entries.push({
                id: `DAMAGE_DEALT-${targetId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId,
                kind: 'DAMAGE_DEALT',
                segments,
            });
            return;
        }

        if (event.type === 'HEAL_APPLIED') {
            const healEvent = event as HealAppliedEvent;
            const { targetId, amount, sourceAbilityId: healSourceId } = healEvent.payload;

            // 解析治疗来源
            const healSource = resolveAbilitySourceLabel(healSourceId, core, command.playerId);

            // 使用引擎层通用工具构建 breakdown segment
            const healBreakdown = buildDamageBreakdownSegment(
                amount,
                { sourceAbilityId: healSourceId },
                { resolve: (sid) => resolveAbilitySourceLabel(sid, core, command.playerId) },
                DT_NS,
            );

            const afterKey = healSource ? 'actionLog.healAfter.withSource' : 'actionLog.healAfter.plain';
            const afterParams = healSource ? { source: healSource.label } : undefined;
            const afterI18nKeys = healSource?.isI18n ? ['source'] : undefined;

            entries.push({
                id: `HEAL_APPLIED-${targetId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: command.playerId,
                kind: 'HEAL_APPLIED',
                segments: [
                    i18nSeg('actionLog.healBefore', { targetPlayerId: targetId }),
                    healBreakdown,
                    i18nSeg(afterKey, afterParams, afterI18nKeys),
                ],
            });
            return;
        }

        if (event.type === 'STATUS_APPLIED') {
            const statusEvent = event as StatusAppliedEvent;
            const { targetId, statusId, stacks, newTotal } = statusEvent.payload;
            const tokenKey = getTokenI18nKey(statusId);
            const isI18nKey = tokenKey.includes('.');
            entries.push({
                id: `STATUS_APPLIED-${targetId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: command.playerId,
                kind: 'STATUS_APPLIED',
                segments: [
                    i18nSeg('actionLog.statusApplied', {
                        targetPlayerId: targetId,
                        statusLabel: tokenKey,
                    }, isI18nKey ? ['statusLabel'] : undefined),
                    i18nSeg('actionLog.statusAppliedDelta', { stacks, total: newTotal }),
                ],
            });
            return;
        }

        if (event.type === 'STATUS_REMOVED') {
            const statusEvent = event as StatusRemovedEvent;
            const { targetId, statusId, stacks } = statusEvent.payload;
            const tokenKey = getTokenI18nKey(statusId);
            const isI18nKey = tokenKey.includes('.');
            const sourceCard = isRemoveStatusResolutionEvent(event)
                ? resolveConfirmedInteractionSourceCard()
                : null;
            if (sourceCard) {
                entries.push({
                    id: `STATUS_REMOVED-${targetId}-${entryTimestamp}-${index}`,
                    timestamp: entryTimestamp,
                    actorId: sourceCard.actorId,
                    kind: 'STATUS_REMOVED',
                    segments: [
                        i18nSeg('actionLog.statusRemovedBySourcePrefix'),
                        sourceCard.cardSegment,
                        i18nSeg('actionLog.statusRemovedBySourceResult', {
                            targetPlayerId: targetId,
                            statusLabel: tokenKey,
                            stacks,
                        }, isI18nKey ? ['statusLabel'] : undefined),
                    ],
                });
                return;
            }
            entries.push({
                id: `STATUS_REMOVED-${targetId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: command.playerId,
                kind: 'STATUS_REMOVED',
                segments: [
                    i18nSeg('actionLog.statusRemoved', {
                        targetPlayerId: targetId,
                        statusLabel: tokenKey,
                    }, isI18nKey ? ['statusLabel'] : undefined),
                    i18nSeg('actionLog.statusRemovedDelta', { stacks }),
                ],
            });
            return;
        }

        if (event.type === 'TOKEN_GRANTED') {
            const tokenEvent = event as TokenGrantedEvent;
            const { targetId, tokenId, amount, newTotal } = tokenEvent.payload;
            const tokenKey = getTokenI18nKey(tokenId);
            const isI18nKey = tokenKey.includes('.');
            entries.push({
                id: `TOKEN_GRANTED-${targetId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: command.playerId,
                kind: 'TOKEN_GRANTED',
                segments: [
                    i18nSeg('actionLog.tokenGranted', {
                        targetPlayerId: targetId,
                        tokenLabel: tokenKey,
                        amount,
                    }, isI18nKey ? ['tokenLabel'] : undefined),
                    i18nSeg('actionLog.tokenTotal', { total: newTotal }),
                ],
            });
            return;
        }

        if (event.type === 'TOKEN_CONSUMED') {
            const tokenEvent = event as TokenConsumedEvent;
            const { playerId, tokenId, amount, newTotal } = tokenEvent.payload;
            const tokenKey = getTokenI18nKey(tokenId);
            const isI18nKey = tokenKey.includes('.');
            const sourceCard = isRemoveStatusResolutionEvent(event)
                ? resolveConfirmedInteractionSourceCard()
                : null;
            if (sourceCard) {
                entries.push({
                    id: `TOKEN_CONSUMED-${playerId}-${entryTimestamp}-${index}`,
                    timestamp: entryTimestamp,
                    actorId: sourceCard.actorId,
                    kind: 'TOKEN_CONSUMED',
                    segments: [
                        i18nSeg('actionLog.tokenRemovedBySourcePrefix'),
                        sourceCard.cardSegment,
                        i18nSeg('actionLog.tokenRemovedBySourceResult', {
                            targetPlayerId: playerId,
                            tokenLabel: tokenKey,
                            amount,
                        }, isI18nKey ? ['tokenLabel'] : undefined),
                        i18nSeg('actionLog.tokenRemaining', { total: newTotal }),
                    ],
                });
                return;
            }
            entries.push({
                id: `TOKEN_CONSUMED-${playerId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'TOKEN_CONSUMED',
                segments: [
                    i18nSeg('actionLog.tokenConsumed', { tokenLabel: tokenKey, amount }, isI18nKey ? ['tokenLabel'] : undefined),
                    i18nSeg('actionLog.tokenRemaining', { total: newTotal }),
                ],
            });
            return;
        }

        if (event.type === 'TOKEN_USED') {
            const tokenEvent = event as TokenUsedEvent;
            const { playerId, tokenId, effectType, damageModifier, evasionRoll } = tokenEvent.payload;
            const tokenKey = getTokenI18nKey(tokenId);
            const isTokenI18n = tokenKey.includes('.');
            const effectLabelKey = `actionLog.tokenEffect.${effectType}`;
            const paramI18nKeys = ['effectLabel'];
            if (isTokenI18n) paramI18nKeys.push('tokenLabel');
            const segments = [
                i18nSeg('actionLog.tokenUsed', { tokenLabel: tokenKey, effectLabel: effectLabelKey }, paramI18nKeys),
            ];
            
            // 伏击 Token：damageModifier 在 reducer 层为 0，真正的伤害值在 BONUS_DIE_ROLLED 的 pendingDamageBonus
            // 优先使用 BONUS_DIE_ROLLED 的值（如果存在）
            let actualDamageModifier = damageModifier;
            if (tokenId === 'sneak_attack' && typeof damageModifier === 'number') {
                const bonusDieEvent = events.find(
                    (e): e is BonusDieRolledEvent => e.type === 'BONUS_DIE_ROLLED'
                ) as BonusDieRolledEvent | undefined;
                if (bonusDieEvent?.payload.pendingDamageBonus !== undefined) {
                    actualDamageModifier = bonusDieEvent.payload.pendingDamageBonus;
                }
            }
            
            if (typeof actualDamageModifier === 'number') {
                segments.push(i18nSeg('actionLog.tokenModifier', { amount: actualDamageModifier }));
            }
            if (evasionRoll) {
                const resultKey = evasionRoll.success ? 'actionLog.tokenEvasionSuccess' : 'actionLog.tokenEvasionFail';
                segments.push(i18nSeg('actionLog.tokenEvasion', {
                    value: evasionRoll.value,
                    result: resultKey,
                }, ['result']));
            }
            entries.push({
                id: `TOKEN_USED-${playerId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'TOKEN_USED',
                segments,
            });
        }

        if (event.type === 'CP_CHANGED') {
            const cpEvent = event as CpChangedEvent;
            const { playerId, delta, newValue, sourceAbilityId } = cpEvent.payload;
            if (delta === 0) return;
            const source = resolveAbilitySourceLabel(sourceAbilityId, core, command.playerId);
            const isGain = delta > 0;
            const key = isGain
                ? (source ? 'actionLog.cpGained' : 'actionLog.cpGainedPlain')
                : (source ? 'actionLog.cpSpent' : 'actionLog.cpSpentPlain');
            const params: Record<string, string | number> = {
                amount: Math.abs(delta),
                newValue,
            };
            const paramI18nKeys: string[] = [];
            if (source) {
                params.source = source.label;
                if (source.isI18n) paramI18nKeys.push('source');
            }
            entries.push({
                id: `CP_CHANGED-${playerId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'CP_CHANGED',
                segments: [
                    i18nSeg(key, params, paramI18nKeys.length > 0 ? paramI18nKeys : undefined),
                ],
            });
        }

        if (event.type === 'DAMAGE_SHIELD_GRANTED') {
            const shieldEvent = event as DamageShieldGrantedEvent;
            const { targetId, sourceId, reductionPercent } = shieldEvent.payload;
            // 只为百分比减免护盾生成日志（固定值护盾由 PREVENT_DAMAGE 处理）
            if (reductionPercent == null) return;

            const source = resolveAbilitySourceLabel(sourceId, core, command.playerId);
            const key = source ? 'actionLog.damageShieldPercent' : 'actionLog.damageShieldPercentPlain';
            const params: Record<string, string | number> = { percent: reductionPercent };
            const paramI18nKeys: string[] = [];
            if (source) {
                params.source = source.label;
                if (source.isI18n) paramI18nKeys.push('source');
            }

            entries.push({
                id: `DAMAGE_SHIELD-${targetId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: targetId,
                kind: 'DAMAGE_SHIELD_GRANTED',
                segments: [
                    i18nSeg(key, params, paramI18nKeys.length > 0 ? paramI18nKeys : undefined),
                ],
            });
        }

        if (event.type === 'DIE_MODIFIED') {
            const modEvent = event as DieModifiedEvent;
            const { dieId, oldValue, newValue, playerId, sourceCardId, target } = modEvent.payload;
            const card = sourceCardId ? findDiceThroneCard(core, sourceCardId, playerId) : undefined;
            const cardName = card?.name ?? sourceCardId;
            const isCardI18n = cardName?.includes('.');
            const modifiedKey = target === 'pendingBonusDie'
                ? 'actionLog.bonusDieModified'
                : 'actionLog.dieModified';
            const eventIdentity = getEventLogIdentity(event, index, entryTimestamp);
            
            const segments: ActionLogSegment[] = [
                i18nSeg(modifiedKey, {
                    dieId: dieId + 1, 
                    oldValue, 
                    newValue 
                }),
            ];
            if (sourceCardId && cardName) {
                segments.push(i18nSeg('actionLog.dieModifiedSource', { 
                    source: cardName 
                }, isCardI18n ? ['source'] : undefined));
            }
            
            entries.push({
                id: `DIE_MODIFIED-${playerId}-${eventIdentity}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'DIE_MODIFIED',
                segments,
            });
            return;
        }

        if (event.type === 'DIE_REROLLED') {
            const rerollEvent = event as DieRerolledEvent;
            const { dieId, oldValue, newValue, playerId, sourceCardId, target } = rerollEvent.payload;
            const card = sourceCardId ? findDiceThroneCard(core, sourceCardId, playerId) : undefined;
            const cardName = card?.name ?? sourceCardId;
            const isCardI18n = cardName?.includes('.');
            const rerollKey = target === 'pendingBonusDie'
                ? 'actionLog.bonusDieRerolled'
                : 'actionLog.dieRerolled';
            const eventIdentity = getEventLogIdentity(event, index, entryTimestamp);
            
            const segments: ActionLogSegment[] = [
                i18nSeg(rerollKey, {
                    dieId: dieId + 1, 
                    oldValue, 
                    newValue 
                }),
            ];
            if (sourceCardId && cardName) {
                segments.push(i18nSeg('actionLog.dieRerolledSource', { 
                    source: cardName 
                }, isCardI18n ? ['source'] : undefined));
            }
            
            entries.push({
                id: `DIE_REROLLED-${playerId}-${eventIdentity}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'DIE_REROLLED',
                segments,
            });
            return;
        }

        if (event.type === 'BONUS_DIE_ROLLED') {
            const bonusDieEvent = event as BonusDieRolledEvent;
            const { playerId } = bonusDieEvent.payload;
            const playerBonusDieEvents = events.filter(
                (candidate): candidate is BonusDieRolledEvent => candidate.type === 'BONUS_DIE_ROLLED'
                    && (candidate as BonusDieRolledEvent).payload.playerId === playerId,
            );
            const rolledBonusDieEvents = playerBonusDieEvents.filter(candidate => !isBonusDieSummaryEvent(candidate));
            const summaryEvent = playerBonusDieEvents.find(isBonusDieSummaryEvent);
            const renderableBonusDieEvents = rolledBonusDieEvents.length > 0
                ? rolledBonusDieEvents
                : [summaryEvent ?? bonusDieEvent];
            const firstBonusDieIndex = events.findIndex(candidate => candidate === renderableBonusDieEvents[0]);
            if (index !== firstBonusDieIndex) return;
            const shouldDeferBonusDiceEffect = hasPendingBonusDiceSettlementRequestForPlayer(events, playerId)
                || core.pendingBonusDiceSettlement?.attackerId === playerId;
            const diceResult = buildDiceResultSegment(
                playerId,
                renderableBonusDieEvents.map(candidate => candidate.payload.value),
            );
            const segments: ActionLogSegment[] = [
                i18nSeg('actionLog.bonusDiceRolled'),
            ];
            if (diceResult) {
                segments.push(diceResult);
            } else {
                segments.push({
                    type: 'text',
                    text: renderableBonusDieEvents.map(candidate => candidate.payload.value).join(', '),
                });
            }
            const firstEffect = shouldDeferBonusDiceEffect
                ? undefined
                : summaryEvent ?? renderableBonusDieEvents.find(candidate => candidate.payload.effectKey);
            if (firstEffect?.payload.effectKey) {
                segments.push({ type: 'text', text: ' ' });
                segments.push(i18nSeg(firstEffect.payload.effectKey, firstEffect.payload.effectParams));
            }
            entries.push({
                id: `BONUS_DIE_ROLLED-${playerId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'BONUS_DIE_ROLLED',
                segments,
            });
            return;
        }

        if (event.type === 'BONUS_DICE_SETTLED') {
            const settledEvent = event as BonusDiceSettledEvent;
            const { attackerId, finalDice, effectKey, effectParams } = settledEvent.payload;
            const diceResult = buildDiceResultSegment(
                attackerId,
                finalDice.map(die => die.value),
            );
            const segments: ActionLogSegment[] = [
                i18nSeg('actionLog.bonusDiceSettled'),
            ];
            if (diceResult) {
                segments.push(diceResult);
            } else {
                segments.push({
                    type: 'text',
                    text: finalDice.map(die => die.value).join(', '),
                });
            }
            if (effectKey) {
                segments.push({ type: 'text', text: ' ' });
                segments.push(i18nSeg(effectKey, effectParams));
            }
            entries.push({
                id: `BONUS_DICE_SETTLED-${attackerId}-${entryTimestamp}-${index}`,
                timestamp: entryTimestamp,
                actorId: attackerId,
                kind: 'BONUS_DICE_SETTLED',
                segments,
            });
            return;
        }

        if (event.type === 'BONUS_DIE_REROLLED') {
            const bonusDieEvent = event as BonusDieRerolledEvent;
            const { dieIndex, oldValue, newValue, playerId } = bonusDieEvent.payload;
            const eventIdentity = getEventLogIdentity(event, index, entryTimestamp);
            entries.push({
                id: `BONUS_DIE_REROLLED-${playerId}-${eventIdentity}`,
                timestamp: entryTimestamp,
                actorId: playerId,
                kind: 'BONUS_DIE_REROLLED',
                segments: [
                    i18nSeg('actionLog.bonusDieRerolled', {
                        dieId: dieIndex + 1,
                        oldValue,
                        newValue,
                    }),
                ],
            });
            return;
        }

        if (event.type === 'CARD_DRAWN') {
            // 抽牌事件在 forEach 外合并处理，跳过单条
        }
    });

    // 合并同一批的 CARD_DRAWN 事件，按 (playerId, sourceAbilityId) 分组
    const drawGroups = new Map<string, { playerId: string; count: number; sourceAbilityId?: string; lastTimestamp: number; lastIndex: number }>();
    events.forEach((event, index) => {
        if (event.type !== 'CARD_DRAWN') return;
        const { playerId, sourceAbilityId } = (event as CardDrawnEvent).payload;
        const groupKey = `${playerId}|${sourceAbilityId ?? ''}`;
        const existing = drawGroups.get(groupKey);
        const rawTs = typeof event.timestamp === 'number' ? event.timestamp : timestamp;
        const entryTs = Math.max(rawTs, timestamp + 1 + index);
        if (existing) {
            existing.count++;
            existing.lastTimestamp = entryTs;
            existing.lastIndex = index;
        } else {
            drawGroups.set(groupKey, { playerId, count: 1, sourceAbilityId, lastTimestamp: entryTs, lastIndex: index });
        }
    });
    for (const [, group] of drawGroups) {
        const source = resolveAbilitySourceLabel(group.sourceAbilityId, core, command.playerId);
        const key = source ? 'actionLog.cardDrawn' : 'actionLog.cardDrawnPlain';
        const params: Record<string, string | number> = { count: group.count };
        const paramI18nKeys: string[] = [];
        if (source) {
            params.source = source.label;
            if (source.isI18n) paramI18nKeys.push('source');
        }
        entries.push({
            id: `CARD_DRAWN-${group.playerId}-${group.lastTimestamp}-${group.lastIndex}`,
            timestamp: group.lastTimestamp,
            actorId: group.playerId,
            kind: 'CARD_DRAWN',
            segments: [
                i18nSeg(key, params, paramI18nKeys.length > 0 ? paramI18nKeys : undefined),
            ],
        });
    }

    if (entries.length === 0) return null;
    return entries.length === 1 ? entries[0] : entries;
}

function findDiceThroneCard(
    core: DiceThroneCore,
    cardId: string,
    playerId?: PlayerId
): AbilityCard | undefined {
    if (playerId && core.players[playerId]) {
        const player = core.players[playerId];
        return (
            player.hand.find(card => card.id === cardId)
            ?? player.deck.find(card => card.id === cardId)
            ?? player.discard.find(card => card.id === cardId)
        );
    }

    for (const player of Object.values(core.players)) {
        const found = player.hand.find(card => card.id === cardId)
            ?? player.deck.find(card => card.id === cardId)
            ?? player.discard.find(card => card.id === cardId);
        if (found) return found;
    }

    return undefined;
}

// 创建系统集合（默认系统 + FlowSystem + DiceThrone 专用系统 + 作弊系统）
// FlowSystem 配置由 FlowHooks 提供，符合设计规范
// 注意：撤销快照保留 1 个 + 极度缩减日志（maxEntries: 20）以避免 MongoDB 16MB 限制
const systems = [
    createFlowSystem<DiceThroneCore>({ hooks: diceThroneFlowHooks }),
    createEventStreamSystem<DiceThroneCore>(),
    createActionLogSystem<DiceThroneCore>({
        commandAllowlist: ACTION_LOG_ALLOWLIST,
        formatEntry: formatDiceThroneActionEntry,
    }),
    createUndoSystem<DiceThroneCore>({
        maxSnapshots: 10,
        // 只对白名单命令做撤回快照，避免 UI/系统行为导致“一进局就可撤回”。
        snapshotCommandAllowlist: UNDO_ALLOWLIST,
    }),
    createInteractionSystem<DiceThroneCore>(),
    createSimpleChoiceSystem<DiceThroneCore>(),
    createCompareRollChoiceSystem<DiceThroneCore>(),
    createMultistepChoiceSystem<DiceThroneCore>(),
    createRematchSystem<DiceThroneCore>(),
    createResponseWindowSystem<DiceThroneCore>({
        // 使用分类系统（推荐）
        allowedCommandCategories: [
            CommandCategory.TACTICAL,
            CommandCategory.UI_INTERACTION,
            CommandCategory.STATE_MANAGEMENT,
        ],
        // 语义去重冷却：避免响应窗口在短时间内重复 reopen
        reopenDedupeCooldownMs: 1200,
        getCommandCategory,
        
        // 保留旧的白名单配置作为补充（可选）
        // 如果某些命令需要特殊处理，可以在这里添加
        allowedCommands: [
            // dt:card-interaction 的选目标确认仍走旧命令，不在分类表内。
            'RESOLVE_INTERACTION',
        ],
        
        responderExemptCommands: ['USE_TOKEN', 'SKIP_TOKEN_RESPONSE', 'USE_PASSIVE_ABILITY', 'USE_DEJA_VU'],
        allowNonResponderCommand: ({ state, command, currentWindow }) => {
            const matchState = state as MatchState<DiceThroneCore>;
            const currentInteraction = matchState.sys.interaction?.current as {
                id?: unknown;
                playerId?: unknown;
                kind?: unknown;
                data?: unknown;
            } | undefined;
            const isOwnedInteractionCommand = (): boolean => {
                if (currentInteraction?.playerId !== command.playerId) {
                    return false;
                }
                if (currentInteraction.kind === 'multistep-choice') {
                    return command.type === 'MODIFY_DIE'
                        || command.type === 'REROLL_DIE'
                        || command.type === 'RESOLVE_INTERACTION';
                }
                if (currentInteraction.kind !== 'dt:card-interaction') {
                    return false;
                }
                const interactionData = currentInteraction.data as { type?: unknown } | undefined;
                switch (interactionData?.type) {
                    case 'selectStatus':
                    case 'selectTargetStatus':
                        return command.type === 'REMOVE_STATUS'
                            || command.type === 'TRANSFER_STATUS'
                            || command.type === 'RESOLVE_INTERACTION';
                    case 'selectPlayer':
                        return command.type === 'RESOLVE_INTERACTION'
                            || command.type === 'REMOVE_STATUS';
                    case 'selectHandCard':
                    case 'selectDeckCard':
                        return command.type === 'RESOLVE_INTERACTION';
                    default:
                        return command.type === 'RESOLVE_INTERACTION';
                }
            };
            const activeBonusSettlement = matchState.core.pendingBonusDiceSettlement;
            if (
                currentInteraction?.playerId === command.playerId
                && currentInteraction?.kind === 'dt:bonus-dice'
                && (
                    command.type === 'CONFIRM_ROLL'
                    || command.type === 'REROLL_BONUS_DIE'
                    || command.type === 'SKIP_BONUS_DICE_REROLL'
                )
                && activeBonusSettlement
                && activeBonusSettlement.attackerId === command.playerId
            ) {
                // 临时奖励骰有独立交互归属：即使响应窗口当前轮到别人，
                // 骰主也必须能确认/重掷自己的临时骰，确认后再回到正式骰区。
                return true;
            }

            if (isOwnedInteractionCommand()) {
                // 卡牌效果已经创建了玩家自己的私有交互时，玩家必须能完成该交互；
                // 否则 afterCardPlayed 等响应窗口会把触发牌玩家的后续选择挡住。
                return true;
            }

            if (currentWindow.windowType !== 'afterRollConfirmed') {
                return false;
            }

            if (!isDirectDiceInterferenceActor(matchState.core, currentWindow, command.playerId)) {
                return false;
            }

            if (
                currentInteraction?.playerId === command.playerId
                && (
                    currentInteraction?.kind === 'dt:card-interaction'
                    || currentInteraction?.kind === 'multistep-choice'
                )
            ) {
                // 队友在 afterRollConfirmed 提前打出改骰牌后，后续选目标/改骰命令
                // 也必须继续放行。这里不能依赖 pendingInteractionId，
                // 因为当前实现只会给“当前 responder”的交互写锁，队友直改骰交互不会写进去。
                return true;
            }

            if (command.type !== 'PLAY_CARD') {
                return false;
            }

            const cardId = (command.payload as { cardId?: string } | undefined)?.cardId;
            if (!cardId) {
                return false;
            }

            const player = matchState.core.players[command.playerId];
            const card = player?.hand.find((item) => item.id === cardId);
            if (!card) {
                return false;
            }

            return isCardPlayableInResponseWindow(
                matchState.core,
                command.playerId,
                card,
                currentWindow.windowType as DtResponseWindowType,
                matchState.sys.phase as TurnPhase,
            );
        },
        responseAdvanceEvents: [
            { eventType: 'CARD_PLAYED' },
        ],
        interactionLock: {
            requestEvent: 'INTERACTION_REQUESTED',
        },
    }),
    createTutorialSystem<DiceThroneCore>(),
    createDiceThroneEventSystem(),
    createDoctorStrangeSpellSystem(),
    createTimingOpportunitySystem(DiceThroneDomain, createDiceThroneTimingOpportunitySystemConfig()),
    createCheatSystem<DiceThroneCore>(diceThroneCheatModifier),
];

// 导出系统配置供测试使用
export { systems as diceThroneSystemsForTest };

// 所有业务命令类型（系统命令由 adapter 自动合并，无需手动添加）
const COMMAND_TYPES = [
    // 骰子操作
    'ROLL_DICE',
    'TOGGLE_DIE_LOCK',
    'CONFIRM_ROLL',
    // 技能选择
    'SELECT_ABILITY',
    // 卡牌操作
    'DRAW_CARD',
    'DISCARD_CARD',
    'SELL_CARD',
    'UNDO_SELL_CARD',
    'REORDER_CARD_TO_END',
    'PLAY_CARD',
    'PLAY_UPGRADE_CARD',
    // 选择与阶段
    'RESOLVE_CHOICE',
    'USE_DEJA_VU',
    // 卡牌交互（骰子修改、状态移除/转移）
    'MODIFY_DIE',
    'REROLL_DIE',
    'REMOVE_STATUS',
    'TRANSFER_STATUS',
    'GRANT_TOKENS',
    'SELECT_DEFENDER_TARGET',
    // CONFIRM_INTERACTION 和 CANCEL_INTERACTION 已废弃 - 使用 InteractionSystem 的 RESPOND/CANCEL
    // 选角相关
    'SELECT_CHARACTER',
    'HOST_START_GAME',
    'MOVE_SEAT',
    'REQUEST_SEAT_SWAP',
    'RESPOND_SEAT_SWAP',
    'CANCEL_SEAT_SWAP',
    'PLAYER_READY',
    'PLAYER_UNREADY',
    // Token 响应系统
    'USE_TOKEN',
    'SKIP_TOKEN_RESPONSE',
    'USE_PURIFY',
    // 击倒移除
    DICETHRONE_COMMANDS.PAY_TO_REMOVE_KNOCKDOWN,
    // 奖励骰重掷
    'REROLL_BONUS_DIE',
    'SKIP_BONUS_DICE_REROLL',
    // 被动能力（如教皇税）
    'USE_PASSIVE_ABILITY',
    // 系统命令（InteractionSystem）- 新交互系统需要
    'SYS_INTERACTION_RESPOND',
    'SYS_INTERACTION_TIMEOUT',
    'SYS_INTERACTION_CANCEL',
    'SYS_INTERACTION_CONFIRM',
];

// 开发环境：验证所有命令都已分类
// 只在浏览器环境中运行（Node.js 环境中 import.meta.env 不存在）
if (typeof window !== 'undefined' && typeof import.meta.env !== 'undefined' && import.meta.env.DEV) {
    validateCommandCategories(COMMAND_TYPES);
}

// 适配器配置
const adapterConfig = {
    domain: DiceThroneDomain,
    systems,
    minPlayers: 2,
    maxPlayers: 4,
    commandTypes: COMMAND_TYPES,
};

const resolveDiceThroneForcedInteractionRecoveryCommand = (args: {
    playerId: string;
    interaction: {
        id?: unknown;
        kind?: unknown;
        data?: Record<string, unknown> | undefined;
    };
}) => {
    const interactionKind = typeof args.interaction.kind === 'string' ? args.interaction.kind : '';
    if (interactionKind === 'dt:token-response') {
        const contract = readDiceThroneTokenResponseChoiceContract(args.interaction);
        const projection = projectDiceThroneTokenResponseChoiceContract(contract);
        if (!projection) {
            const pendingDamageId = resolveDiceThroneTokenResponseInteractionPendingDamageId(args.interaction);
            return {
                type: 'SKIP_TOKEN_RESPONSE',
                payload: pendingDamageId ? { pendingDamageId } : {},
            };
        }
        const skipCommand = resolveDiceThroneTokenResponseSkipCommand(args.interaction);
        if (projection.playerId !== args.playerId || !skipCommand) {
            return false;
        }
        return skipCommand;
    }
    if (interactionKind === 'dt:bonus-dice') {
        // 奖励骰不是可关闭弹窗。可见 dt:bonus-dice 必须保留给右侧 2D 骰盘普通“确认”。
        // AI displayOnly 残留清理由 resolveDiceThroneSeatLegalOnlyRecovery 专门处理。
        return false;
    }
    if (interactionKind !== 'dt:defender-choice') {
        return null;
    }

    const options = Array.isArray(args.interaction.data?.options) ? args.interaction.data.options : [];
    const enabledPlayerIds = options
        .filter((option): option is { playerId: string; disabled?: unknown } =>
            typeof (option as { playerId?: unknown } | undefined)?.playerId === 'string'
                && (option as { disabled?: unknown } | undefined)?.disabled !== true,
        )
        .map((option) => option.playerId);

    if (enabledPlayerIds.length !== 1) {
        return null;
    }

    return {
        type: 'SELECT_DEFENDER_TARGET',
        payload: { defenderId: enabledPlayerIds[0] },
    };
};

const resolveDiceThroneOfflineAdjudicationCommand = (args: {
    playerId: string;
    interaction: {
        kind?: unknown;
        data?: unknown;
    };
}): string | null | undefined => {
    const interactionKind = typeof args.interaction.kind === 'string' ? args.interaction.kind : '';
    if (interactionKind === 'dt:token-response') {
        const contract = readDiceThroneTokenResponseChoiceContract(args.interaction);
        const projection = projectDiceThroneTokenResponseChoiceContract(contract);
        if (!projection) {
            return 'SKIP_TOKEN_RESPONSE';
        }
        const skipCommand = resolveDiceThroneTokenResponseSkipCommand(args.interaction);
        if (projection.playerId !== args.playerId || !skipCommand) {
            return null;
        }
        return skipCommand.type;
    }
    if (interactionKind === 'dt:bonus-dice') {
        return null;
    }
    return undefined;
};

const buildDiceThronePendingDamageRecoveryFingerprintSignature = (pendingDamage: unknown): string => {
    if (!pendingDamage || typeof pendingDamage !== 'object') {
        return '';
    }

    const raw = pendingDamage as Record<string, unknown>;
    return JSON.stringify({
        id: typeof raw.id === 'string' ? raw.id : null,
        responderId: typeof raw.responderId === 'string' ? raw.responderId : null,
        responseType: typeof raw.responseType === 'string' ? raw.responseType : null,
        currentDamage: typeof raw.currentDamage === 'number' ? raw.currentDamage : null,
        sourceAbilityId: typeof raw.sourceAbilityId === 'string' ? raw.sourceAbilityId : null,
        tokenUsageTotals: raw.tokenUsageTotals ?? null,
    });
};

const buildDiceThronePendingBonusDiceSettlementRecoveryFingerprintSignature = (settlement: unknown): string => {
    if (!settlement || typeof settlement !== 'object') {
        return '';
    }

    const raw = settlement as Record<string, unknown>;
    return JSON.stringify({
        id: typeof raw.id === 'string' ? raw.id : null,
        attackerId: typeof raw.attackerId === 'string' ? raw.attackerId : null,
        displayOnly: raw.displayOnly === true ? true : null,
        rerollCount: typeof raw.rerollCount === 'number' ? raw.rerollCount : null,
        dice: raw.dice ?? null,
    });
};

const buildDiceThroneDefenderChoiceRecoveryFingerprintOptionSignature = (options: unknown): string => {
    if (!Array.isArray(options)) {
        return '';
    }

    return options
        .map((option) => {
            const item = option as { playerId?: unknown; customId?: unknown; disabled?: unknown } | undefined;
            const playerId = typeof item?.playerId === 'string' ? item.playerId : '';
            const customId = typeof item?.customId === 'string' ? item.customId : '';
            const disabledFlag = item?.disabled === true ? '1' : '0';
            return `${playerId}:${customId}:${disabledFlag}`;
        })
        .join(',');
};

const buildDiceThroneInteractionRecoveryFingerprintHint = (args: {
    state: MatchState<unknown>;
    playerId: string;
    phase: string;
    interaction: {
        id?: unknown;
        kind?: unknown;
        data?: Record<string, unknown> | undefined;
    };
}): string | null => {
    const interactionKind = typeof args.interaction.kind === 'string' ? args.interaction.kind : '';
    const interactionId = typeof args.interaction.id === 'string' ? args.interaction.id : '';
    const sourceId = typeof args.interaction.data?.sourceId === 'string' ? args.interaction.data.sourceId : '';

    if (interactionKind === 'dt:defender-choice') {
        const attackerId = typeof args.interaction.data?.attackerId === 'string' ? args.interaction.data.attackerId : '';
        const targetRollValue = typeof args.interaction.data?.targetRollValue === 'number'
            ? String(args.interaction.data.targetRollValue)
            : '';
        const optionSignature = buildDiceThroneDefenderChoiceRecoveryFingerprintOptionSignature(args.interaction.data?.options);
        return `interaction:${args.playerId}:${args.phase}:dt:defender-choice:${sourceId}:${attackerId}:${targetRollValue}:${optionSignature}:${interactionId}`;
    }

    const core = args.state.core as {
        pendingDamage?: unknown;
        pendingBonusDiceSettlement?: unknown;
    } | undefined;
    if (interactionKind === 'dt:token-response') {
        const choiceContractSignature = buildDiceThroneTokenResponseChoiceContractSignature(args.interaction);
        return [
            'interaction',
            args.playerId,
            args.phase,
            'dt:token-response',
            sourceId,
            buildDiceThronePendingDamageRecoveryFingerprintSignature(core?.pendingDamage),
            choiceContractSignature ?? 'legacy-no-choice-contract',
            interactionId,
        ].join(':');
    }
    if (interactionKind === 'dt:bonus-dice') {
        return `interaction:${args.playerId}:${args.phase}:dt:bonus-dice:${sourceId}:${buildDiceThronePendingBonusDiceSettlementRecoveryFingerprintSignature(core?.pendingBonusDiceSettlement)}:${interactionId}`;
    }

    return null;
};

const shouldSuppressDiceThroneUnsatisfiableInteractionFeedback = (args: {
    sharedInteraction: { kind?: unknown } | null | undefined;
    seatInteraction: { kind?: unknown } | null | undefined;
    sharedSelectability: { selectionState?: unknown } | null;
    seatSelectability: { selectionState?: unknown } | null;
}): boolean => (
    args.sharedInteraction?.kind === 'dt:defender-choice'
    && args.seatInteraction?.kind === 'dt:defender-choice'
    && args.sharedSelectability?.selectionState === 'no-options'
    && args.seatSelectability?.selectionState === 'no-options'
);

type DiceThroneBonusRecoveryCore = DiceThroneCore & {
    currentRollContext?: {
        id?: unknown;
        kind?: unknown;
        status?: unknown;
        display?: { replayOnly?: unknown };
        policy?: { blocksPhaseFlow?: unknown };
    };
    pendingBonusDiceSettlement?: {
        id?: unknown;
        attackerId?: unknown;
        displayOnly?: unknown;
    };
};

const getRecoverableCurrentDisplayOnlyBonusSettlement = (
    core: DiceThroneBonusRecoveryCore | undefined,
) => {
    const settlement = core?.pendingBonusDiceSettlement;
    if (!core || settlement?.displayOnly !== true || typeof settlement.attackerId !== 'string') {
        return null;
    }

    const currentContext = core.currentRollContext;
    if (currentContext) {
        if (currentContext.kind !== 'bonus') {
            return null;
        }
        if (typeof settlement.id === 'string' && currentContext.id !== `bonus:${settlement.id}`) {
            return null;
        }
        if (
            currentContext.status === 'settled'
            && currentContext.display?.replayOnly === true
            && currentContext.policy?.blocksPhaseFlow === false
        ) {
            return null;
        }
    }

    return isCurrentBonusRollSettlement(
        core,
        settlement as DiceThroneCore['pendingBonusDiceSettlement'],
    )
        ? settlement
        : null;
};

const getCurrentBonusRollActorId = (
    core: DiceThroneBonusRecoveryCore | undefined,
): string | null => {
    const settlement = core?.pendingBonusDiceSettlement;
    if (!core || typeof settlement?.attackerId !== 'string') {
        return null;
    }
    return isCurrentBonusRollSettlement(
        core,
        settlement as DiceThroneCore['pendingBonusDiceSettlement'],
    )
        ? settlement.attackerId
        : null;
};

const resolveDiceThroneSeatLegalOnlyRecovery = (args: {
    state: MatchState<unknown>;
    phase: string;
}) => {
    const core = args.state.core as DiceThroneBonusRecoveryCore | undefined;
    const settlement = getRecoverableCurrentDisplayOnlyBonusSettlement(core);
    if (!settlement) {
        return null;
    }

    const settlementId = typeof settlement.id === 'string' && settlement.id.length > 0
        ? settlement.id
        : 'unknown-display-only-settlement';

    return {
        playerId: settlement.attackerId,
        fingerprintHint: `display-only-bonus:${settlement.attackerId}:${args.phase || 'unknown-phase'}:${settlementId}`,
        attemptSuffix: `display-only-bonus:${settlement.attackerId}:${settlementId}`,
        command: { type: 'CONFIRM_ROLL', payload: {} },
    };
};

const resolveDiceThroneRuntimeActorId = (args: {
    state: MatchState<unknown>;
    phase: string;
    fallbackPlayerId: string | null;
}): string | null => {
    const core = args.state.core as DiceThroneBonusRecoveryCore & {
        pendingAttack?: {
            defenderId?: unknown;
        };
        pendingDamage?: {
            responderId?: unknown;
        };
    } | undefined;

    const currentBonusRollActorId = getCurrentBonusRollActorId(core);
    if (currentBonusRollActorId) {
        return currentBonusRollActorId;
    }

    if (args.phase !== 'defensiveRoll') {
        return args.fallbackPlayerId;
    }

    const pendingDamageResponderId = core?.pendingDamage?.responderId;
    if (typeof pendingDamageResponderId === 'string') {
        return pendingDamageResponderId;
    }

    const pendingAttack = core?.pendingAttack;

    return typeof pendingAttack?.defenderId === 'string'
        ? pendingAttack.defenderId
        : args.fallbackPlayerId;
};

const resolveDiceThroneOnlineAiCurrentPlayerId = (args: {
    state: MatchState<unknown>;
    phase: string;
    fallbackPlayerId: string | null;
}): string | null => resolveDiceThroneRuntimeActorId(args);

const shouldProbeDiceThroneHumanTurnLegalActionOnlyCandidate = (args: {
    state: MatchState<unknown>;
    phase: string;
    currentPlayerId: string;
}): boolean | undefined => {
    if (args.phase !== 'defensiveRoll') {
        return undefined;
    }
    const decisionPlayerId = resolveDiceThroneRuntimeActorId({
        state: args.state,
        phase: args.phase,
        fallbackPlayerId: args.currentPlayerId,
    });
    return decisionPlayerId !== args.currentPlayerId ? undefined : false;
};

const resolveDiceThroneLocalRuntimeControlledPlayerId = (args: {
    state: MatchState<unknown>;
    fallbackPlayerId: string | null;
}): string | null => resolveDiceThroneRuntimeActorId({
    ...args,
    phase: args.state.sys?.phase ?? '',
});

const resolveDiceThroneManualSetupSelectionTakeoverPlayerId = (args: {
    sharedState: MatchState<unknown>;
    currentPlayerId: string | null;
    seatControllers: Record<string, unknown>;
    hasManualDispatch: boolean;
}): string | null => {
    if (!args.hasManualDispatch) {
        return null;
    }

    const manualAiSeatIds = Object.entries(args.seatControllers)
        .filter(([, controller]) => isManualSetupSelectionEnabledForSeat(
            controller as ManualSetupSeatControllerLike | null | undefined,
        ))
        .map(([playerId]) => playerId);
    if (manualAiSeatIds.length === 0) {
        return null;
    }

    const core = (args.sharedState.core as {
        hostStarted?: unknown;
        selectedCharacters?: unknown;
    } | undefined);
    if (core?.hostStarted !== false || !core.selectedCharacters || typeof core.selectedCharacters !== 'object') {
        return null;
    }

    const selectedCharacters = core.selectedCharacters as Record<string, unknown>;
    return manualAiSeatIds.find((playerId) => {
        const selectedCharacter = selectedCharacters[playerId];
        return typeof selectedCharacter !== 'string' || selectedCharacter === 'unselected';
    }) ?? null;
};

const shouldReleaseDiceThroneManualSetupAttemptFromSharedState = (args: {
    sharedState: MatchState<unknown>;
    playerId: string;
    actionKind: string;
    selectionId: string;
}): boolean | undefined => {
    if (args.actionKind !== 'setup-select-character') {
        return undefined;
    }

    const core = (args.sharedState.core as {
        hostStarted?: unknown;
        selectedCharacters?: unknown;
    } | undefined);
    const selectedCharacters = core?.selectedCharacters && typeof core.selectedCharacters === 'object'
        ? core.selectedCharacters as Record<string, unknown>
        : null;
    if (selectedCharacters?.[args.playerId] === args.selectionId) {
        return true;
    }
    return core?.hostStarted === true;
};

// 引擎配置
export const engineConfig: GameEngineConfig<DiceThroneCore, DiceThroneCommand, DiceThroneEvent> = {
    ...createGameEngine(adapterConfig),
    resolveLocalPregameControlledPlayerId: resolveDiceThroneLocalPregameControlledPlayerId,
    resolveLocalRuntimeControlledPlayerId: resolveDiceThroneLocalRuntimeControlledPlayerId,
    onlineAiRecovery: {
        publicPregameLegalActionPhases: ['setup'],
        activeTurnLegalActionOnlyPhases: ['offensiveRoll', 'targetingRoll', 'defensiveRoll'],
        humanTurnLegalActionProbePhases: ['defensiveRoll', 'targetingRoll'],
        shouldProbeHumanTurnLegalActionOnlyCandidate: shouldProbeDiceThroneHumanTurnLegalActionOnlyCandidate,
        resolveCurrentPlayerId: resolveDiceThroneOnlineAiCurrentPlayerId,
        buildActiveTurnRecoveryFingerprint: ({ state }) => `turn-${(state.core as DiceThroneCore).turnNumber}`,
        resolveManualSetupSelectionTakeoverPlayerId: resolveDiceThroneManualSetupSelectionTakeoverPlayerId,
        shouldReleaseManualSetupAttemptFromSharedState: shouldReleaseDiceThroneManualSetupAttemptFromSharedState,
        buildInteractionRecoveryFingerprintHint: ({ state, playerId, phase, interaction }) =>
            buildDiceThroneInteractionRecoveryFingerprintHint({ state, playerId, phase, interaction }) ?? undefined,
        resolveForcedInteractionCommand: resolveDiceThroneForcedInteractionRecoveryCommand,
        resolveOfflineAdjudicationCommand: resolveDiceThroneOfflineAdjudicationCommand,
        resolveSeatLegalOnlyRecovery: resolveDiceThroneSeatLegalOnlyRecovery,
        shouldSuppressUnsatisfiableInteractionFeedback: shouldSuppressDiceThroneUnsatisfiableInteractionFeedback,
        allowForceCommandAfterLegalActionExhausted: ({ state, phase }) => {
            if (phase !== 'defensiveRoll') return false;
            const core = state.core as DiceThroneCore | undefined;
            return !!core && canAdvancePhase(core, phase);
        },
    },
};

export default engineConfig;

// 导出 ActionLog 格式化函数供测试
export { formatDiceThroneActionEntry };

// 注册卡牌预览获取函数
import { registerCardPreviewGetter } from '../../components/game/registry/cardPreviewRegistry';
registerCardPreviewGetter('dicethrone', (cardId, context) => (
    getDiceThroneCardPreviewRef(cardId, context?.characterId)
));

// 注册关键图片解析器
import { registerCriticalImageResolver } from '../../core';
import { diceThroneCriticalImageResolver } from './criticalImageResolver';
registerCriticalImageResolver('dicethrone', diceThroneCriticalImageResolver);

// 导出类型（兼容）
export type { DiceThroneCore } from './domain';

registerGameAiRuntime(diceThroneAiRuntime);
