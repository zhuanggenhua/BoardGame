import { getMinionOngoingActivationDefId } from './activationMetadata';
import type { MatchState } from '../../../engine/types';
import { getBaseDef, getCardDef, getMinionLikePower } from '../data/cards';
import { validate, getActionReplacementRestrictionError, type SmashUpValidateOptions } from './commands';
import { execute } from './reducer';
import { reduceCardTransferredEvent } from './reduce';
import {
    buildActionMinionTargetOptions,
    buildBaseTargetOptions,
    createSkipOption,
    getSetAsideTitansPlayableAs,
    grantExtraAction,
    grantExtraMinion,
} from './abilityHelpers';
import {
    attachDeferredInteractionSnapshot,
    createAbilityRuntimeContinuation,
    createAbilityRuntimeSimpleChoice,
    createPromptProgram,
    executeAbilityProgram,
    readDeferredInteractionSnapshot,
} from './abilityRuntime';
import {
    SU_COMMANDS,
    SU_EVENTS,
    type ActionCardDef,
    type CardInstance,
    type CardTransferredEvent,
    type FusionCardDef,
    type LimitModifiedEvent,
    type SmashUpCore,
    type SmashUpEvent,
    type StoredCardInstance,
} from './types';
import { resolveOngoingActivation } from './abilityRegistry';
import { isCardSuppressed } from './ongoingEffects';
import { isOperationRestricted } from './ongoingEffects';
import { getActionPlayTargetMode } from './playLegality';
import { actionInteractionIds, markActionBodyResult, markActionResolutionResult, readActionEffectOrigin, readActionResolutionOrigin } from './actionEffectProvenance';
import {
    isCardActionLike,
    isCardMinionLike,
    isSameNameDefId,
} from './utils';

type ImmediateExtraLimitPayload = Omit<LimitModifiedEvent['payload'], 'limitType'> & {
    limitType: 'minion' | 'action';
    playTiming: 'immediate';
};
type ImmediateExtraMinionPayload = ImmediateExtraLimitPayload & { limitType: 'minion' };
type ImmediateExtraActionPayload = ImmediateExtraLimitPayload & { limitType: 'action' };

type ImmediateMinionCardSource = 'hand' | 'deck' | 'stored' | 'discard';
type ImmediateActionCardSource = 'hand' | 'stored' | 'discard' | 'borrowed-hand';

type ImmediateMinionCardChoice =
    | { cardUid: string; defId: string; source?: ImmediateMinionCardSource }
    | { titanUid: string; defId: string; playKind: 'minion' };
type ImmediateActionCardChoice = { cardUid: string; defId: string; source?: ImmediateActionCardSource };
type ImmediateBaseChoice = { baseIndex: number };
type ImmediateMinionTargetChoice = { baseIndex: number; minionUid: string };

let immediateExtraPromptCounter = 0;

function isStoredCardInstance(card: CardInstance): card is StoredCardInstance {
    return 'reason' in card && typeof card.reason === 'string';
}

function isBaseModifierActionLike(def: ActionCardDef | FusionCardDef): boolean {
    if (def.type === 'fusion') {
        return def.actionSubtype === 'ongoing' && (def.actionOngoingTarget ?? 'base') === 'base';
    }
    return def.subtype === 'ongoing' && (def.ongoingTarget ?? 'base') === 'base';
}

function buildImmediateExtraEventKey(event: LimitModifiedEvent): string {
    const payload = event.payload as ImmediateExtraLimitPayload;
    return [
        payload.playerId,
        payload.limitType,
        payload.reason,
        payload.playTiming,
        payload.delta,
        payload.restrictToBase ?? '__any_base__',
        payload.excludedBaseIndex ?? '__no_excluded_base__',
        payload.restrictToMinionUid ?? '__any_minion__',
        payload.restrictToOpponentMinionAction ? 'opponent_minion_action' : '__any_action_target__',
        payload.restrictToCardUid ?? '__any_card_uid__',
        payload.restrictToCardDefId ?? '__any_card_def__',
        payload.restrictToBaseModifier ? 'base_modifier_only' : 'any_action_kind',
        payload.allowSkip === false ? 'mandatory_play' : 'optional_play',
        payload.borrowActionFromPlayerId ?? '__no_borrowing__',
        payload.specificCardUid ?? '__any_card__',
        payload.sameNameDefId ?? '__any_name__',
        payload.sameNameOnly ? 'same_name' : 'not_same_name',
        payload.discardStoredCardOnSkipUid ?? '__no_stored_skip_discard__',
        payload.powerMax ?? '__any_power__',
        payload.excludedMinionDefIds?.join(',') ?? '__no_excluded_minions__',
        payload.excludedMinionUid ?? '__no_excluded_minion_uid__',
        payload.specialActionWindow ?? '__any_window__',
        event.timestamp ?? 0,
    ].join('|');
}

function matchesImmediateExtraMinionConstraint(
    defId: string,
    power: number,
    extra: ImmediateExtraMinionPayload,
): boolean {
    if (extra.sameNameOnly && extra.sameNameDefId && !isSameNameDefId(defId, extra.sameNameDefId)) {
        return false;
    }
    if (extra.excludedMinionDefIds?.some(excludedDefId => isSameNameDefId(defId, excludedDefId))) {
        return false;
    }
    if (extra.powerMax !== undefined && power > extra.powerMax) {
        return false;
    }
    return true;
}

function buildImmediateExtraValidateOptions(
    extra: ImmediateExtraLimitPayload,
): SmashUpValidateOptions {
    return {
        playContext: {
            phase: 'playCards',
            currentPlayerId: extra.playerId,
            ignoreReactionWindow: true,
            immediateExtra: {
                limitType: extra.limitType,
                playerId: extra.playerId,
                ...(extra.restrictToBase !== undefined ? { restrictToBase: extra.restrictToBase } : {}),
                ...(extra.excludedBaseIndex !== undefined ? { excludedBaseIndex: extra.excludedBaseIndex } : {}),
                ...(extra.restrictToMinionUid !== undefined ? { restrictToMinionUid: extra.restrictToMinionUid } : {}),
                ...(extra.restrictToOpponentMinionAction ? { restrictToOpponentMinionAction: true } : {}),
                ...(extra.restrictToCardUid !== undefined ? { restrictToCardUid: extra.restrictToCardUid } : {}),
                ...(extra.restrictToCardDefId !== undefined ? { restrictToCardDefId: extra.restrictToCardDefId } : {}),
                ...(extra.restrictToBaseModifier ? { restrictToBaseModifier: true } : {}),
                ...(extra.specialActionWindow ? { specialActionWindow: extra.specialActionWindow } : {}),
                ...(extra.powerMax !== undefined ? { powerMax: extra.powerMax } : {}),
                ...(extra.excludedMinionDefIds?.length ? { excludedMinionDefIds: extra.excludedMinionDefIds } : {}),
                ...(extra.sameNameOnly ? { sameNameOnly: true } : {}),
                ...(extra.sameNameDefId ? { sameNameDefId: extra.sameNameDefId } : {}),
                ...(extra.specificCardUid ? { specificCardUid: extra.specificCardUid } : {}),
                ...(extra.allowFromDiscard ? { allowFromDiscard: true } : {}),
            },
        },
    };
}

function buildImmediateMinionPlayPayload(
    choice: Exclude<ImmediateMinionCardChoice, { titanUid: string }>,
    baseIndex: number,
    extra: ImmediateExtraMinionPayload,
) {
    return {
        cardUid: choice.cardUid,
        baseIndex,
        ...(choice.source === 'deck' ? { fromDeck: true } : {}),
        ...(choice.source === 'stored' ? { fromStored: true } : {}),
        ...(choice.source === 'discard'
            ? {
                fromDiscard: true,
                discardPlaySourceId: extra.reason,
                consumesNormalLimit: false,
            }
            : {}),
    };
}

function buildImmediateActionPlayPayload(
    choice: ImmediateActionCardChoice,
    extra: ImmediateExtraActionPayload,
    targetBaseIndex?: number,
    targetMinionUid?: string,
) {
    return {
        cardUid: choice.cardUid,
        targetBaseIndex,
        targetMinionUid,
        ...(extra.borrowActionFromPlayerId !== undefined ? { consumesNormalLimit: false } : {}),
        ...(choice.source === 'stored' ? { fromStored: true } : {}),
        ...(choice.source === 'discard'
            ? {
                fromDiscard: true,
                discardPlaySourceId: extra.reason,
                consumesNormalLimit: false,
            }
            : {}),
    };
}

function buildImmediateExtraMinionCardOptions(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraMinionPayload,
) {
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    const player = state.core.players[extra.playerId];
    if (!player) {
        return extra.allowSkip === false
            ? []
            : [createSkipOption('放弃这次额外随从', 'ui.immediate_extra_minion_skip_option') as any];
    }

    const buildCardOptions = (
        cards: typeof player.hand,
        source: ImmediateMinionCardSource,
        idPrefix: string,
    ) => cards
        .filter(card => isCardMinionLike(card))
        .filter(card => card.uid !== extra.excludedMinionUid)
        .filter(card => !extra.specificCardUid || card.uid === extra.specificCardUid)
        .filter(card => !extra.sameNameDefId || isSameNameDefId(card.defId, extra.sameNameDefId))
        .filter(card => source !== 'stored' || (isStoredCardInstance(card) && (card.counters ?? 0) <= 0))
        .flatMap((card, index) => {
            const power = getMinionLikePower(card.defId) ?? 0;
            if (!matchesImmediateExtraMinionConstraint(card.defId, power, extra)) return [];
            const validBaseIndices = state.core.bases
                .map((_, baseIndex) => baseIndex)
                .filter(baseIndex => validate(state, {
                    type: SU_COMMANDS.PLAY_MINION,
                    playerId: extra.playerId,
                    payload: buildImmediateMinionPlayPayload({ cardUid: card.uid, defId: card.defId, source }, baseIndex, extra),
                }, validateOptions).valid);

            if (validBaseIndices.length === 0) return [];

            const def = getCardDef(card.defId);
            return [{
                id: `${idPrefix}-${index}`,
                label: `${def?.name ?? card.defId} (力量 ${power})`,
                value: { cardUid: card.uid, defId: card.defId, source } satisfies ImmediateMinionCardChoice,
                displayMode: 'card' as const,
                _source: source,
            }];
        });
    const handOptions = buildCardOptions(player.hand, 'hand', 'card');
    const deckOptions = buildCardOptions(player.deck, 'deck', 'deck-card');
    const storedOptions = buildCardOptions(player.storedCards ?? [], 'stored', 'stored-card');
    const discardOptions = extra.allowFromDiscard
        ? buildCardOptions(player.discard, 'discard', 'discard-card')
        : [];

    const titanOptions = extra.specificCardUid ? [] : getSetAsideTitansPlayableAs(state.core, extra.playerId, 'minion')
        .filter(titan => !extra.sameNameDefId || isSameNameDefId(titan.defId, extra.sameNameDefId))
        .flatMap((titan, index) => {
            const power = getMinionLikePower(titan.defId) ?? 0;
            if (!matchesImmediateExtraMinionConstraint(titan.defId, power, extra)) return [];
            const validBaseIndices = state.core.bases
                .map((_, baseIndex) => baseIndex)
                .filter(baseIndex => validate(state, {
                    type: SU_COMMANDS.ACTIVATE_SPECIAL,
                    playerId: extra.playerId,
                    payload: { titanUid: titan.uid, baseIndex },
                }, validateOptions).valid);

            if (validBaseIndices.length === 0) return [];

            const def = getCardDef(titan.defId);
            return [{
                id: `setaside-titan-${index}`,
                label: def?.name ?? titan.defId,
                value: {
                    titanUid: titan.uid,
                    defId: titan.defId,
                    playKind: 'minion',
                } satisfies ImmediateMinionCardChoice,
                displayMode: 'card' as const,
                _source: 'hand' as const,
            }];
        });

    const options = [...handOptions, ...deckOptions, ...storedOptions, ...discardOptions, ...titanOptions];
    return extra.allowSkip === false
        ? options
        : [...options, createSkipOption('放弃这次额外随从', 'ui.immediate_extra_minion_skip_option') as any];
}

function buildImmediateExtraMinionBaseOptions(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraMinionPayload,
    choice: ImmediateMinionCardChoice,
) {
    if (extra.sameNameDefId && !isSameNameDefId(choice.defId, extra.sameNameDefId)) {
        return [];
    }
    if (extra.specificCardUid) {
        if ('titanUid' in choice || choice.cardUid !== extra.specificCardUid) return [];
    }
    if ('cardUid' in choice && choice.cardUid === extra.excludedMinionUid) return [];
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    if ('titanUid' in choice) {
        const candidates = state.core.bases
            .map((base, baseIndex) => ({ baseIndex, label: getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}` }))
            .filter(candidate => extra.restrictToBase === undefined || candidate.baseIndex === extra.restrictToBase)
            .filter(candidate => candidate.baseIndex !== extra.excludedBaseIndex)
            .filter(candidate => validate(state, {
                type: SU_COMMANDS.ACTIVATE_SPECIAL,
                playerId: extra.playerId,
                payload: { titanUid: choice.titanUid, baseIndex: candidate.baseIndex },
            }, validateOptions).valid);

        return buildBaseTargetOptions(candidates, state.core);
    }

    const candidates = state.core.bases
        .map((base, baseIndex) => ({ baseIndex, label: getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}` }))
        .filter(candidate => extra.restrictToBase === undefined || candidate.baseIndex === extra.restrictToBase)
        .filter(candidate => candidate.baseIndex !== extra.excludedBaseIndex)
        .filter(candidate => validate(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: extra.playerId,
            payload: buildImmediateMinionPlayPayload(choice, candidate.baseIndex, extra),
        }, validateOptions).valid);

    return buildBaseTargetOptions(candidates, state.core);
}

function buildImmediateExtraActionCardOptions(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraActionPayload,
) {
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    const player = state.core.players[extra.playerId];
    if (!player) {
        return extra.allowSkip === false
            ? []
            : [createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any];
    }

    const buildActionOptions = (
        cards: typeof player.hand,
        source: ImmediateActionCardSource,
        idPrefix: string,
    ) => cards
        .filter(card => isCardActionLike(card))
        .filter(card => extra.restrictToCardUid === undefined || card.uid === extra.restrictToCardUid)
        .filter(card => extra.restrictToCardDefId === undefined || card.defId === extra.restrictToCardDefId)
        .filter(card => source !== 'stored' || (isStoredCardInstance(card) && (card.counters ?? 0) <= 0))
        .flatMap((card, index) => {
            const def = getCardDef(card.defId) as ActionCardDef | FusionCardDef | undefined;
            if (!def) return [];
            if (extra.restrictToBaseModifier && !isBaseModifierActionLike(def)) return [];

            const choice = { cardUid: card.uid, defId: card.defId, source } satisfies ImmediateActionCardChoice;
            const play = getImmediateActionPlayState(state, extra, choice);
            if (!play) return [];
            const targetMode = getActionPlayTargetMode(def);
            if (extra.restrictToMinionUid && targetMode !== 'minion') return [];
            const playable = (() => {
                if (targetMode === 'none') {
                    return validate(play.state, {
                        type: SU_COMMANDS.PLAY_ACTION,
                        playerId: extra.playerId,
                        payload: buildImmediateActionPlayPayload({ cardUid: card.uid, defId: card.defId, source }, extra),
                    }, validateOptions).valid;
                }
                if (targetMode === 'base') {
                    const baseChecks = state.core.bases.map((_base, baseIndex) => {
                        const blockedByBaseRestriction = extra.restrictToBase !== undefined && extra.restrictToBase !== baseIndex;
                        const blockedByWindowRestriction = !blockedByBaseRestriction
                            && Boolean(
                                extra.specialActionWindow
                                && isOperationRestricted(state.core, baseIndex, extra.playerId, 'play_action', {
                                    activationWindow: extra.specialActionWindow,
                                }),
                            );
                        const validation = !blockedByBaseRestriction && !blockedByWindowRestriction
                            ? validate(play.state, {
                                type: SU_COMMANDS.PLAY_ACTION,
                                playerId: extra.playerId,
                                payload: buildImmediateActionPlayPayload({ cardUid: card.uid, defId: card.defId, source }, extra, baseIndex),
                            }, validateOptions)
                            : { valid: false, error: blockedByBaseRestriction ? 'restricted_to_other_base' : 'restricted_by_window' };
                        return {
                            baseIndex,
                            blockedByBaseRestriction,
                            blockedByWindowRestriction,
                            valid: validation.valid,
                            error: validation.valid ? null : validation.error ?? null,
                        };
                    });
                    return baseChecks.some(check => check.valid);
                }
                return state.core.bases.some((base, baseIndex) => {
                    if (extra.restrictToBase !== undefined && extra.restrictToBase !== baseIndex) return false;
                    if (extra.specialActionWindow && isOperationRestricted(state.core, baseIndex, extra.playerId, 'play_action', {
                        activationWindow: extra.specialActionWindow,
                    })) return false;
                    return base.minions.some(minion => validate(play.state, {
                        type: SU_COMMANDS.PLAY_ACTION,
                        playerId: extra.playerId,
                        payload: buildImmediateActionPlayPayload({ cardUid: card.uid, defId: card.defId, source }, extra, baseIndex, minion.uid),
                    }, validateOptions).valid);
                });
            })();

            if (!playable) return [];

            return [{
                id: `${idPrefix}-${index}`,
                label: def.name ?? card.defId,
                ...(extra.borrowActionFromPlayerId !== undefined ? {
                    labelKey: source === 'borrowed-hand' ? 'ui.immediate_extra_action_borrowed_card' : 'ui.immediate_extra_action_own_card',
                    labelParams: { card: `cards.${card.defId}.name` },
                    displayCard: { defId: card.defId, cardUid: card.uid },
                } : {}),
                value: choice,
                displayMode: 'card' as const,
                _source: source,
            }];
        });
    const replacements = getActionReplacementRestrictionError(state.core, extra.playerId, true) ? [] : state.core.bases.flatMap((base, baseIndex) => base.minions
        .filter(minion => {
            const id = getMinionOngoingActivationDefId(state.core, minion);
            const def = id ? getCardDef(id) : undefined;
            return minion.controller === extra.playerId && def?.type === 'minion' && def.actionPlayReplacement
                && !isCardSuppressed(state.core, minion.uid) && resolveOngoingActivation(def.id);
        })
        .map(minion => ({ id: `replace-action-${minion.uid}`, label: '改为抓牌',
            labelKey: 'ui.replace_action_with_draw', displayMode: 'card' as const,
            value: { cardUid: minion.uid, defId: minion.defId, replacementMinionUid: minion.uid, baseIndex } })));
    const options = [
        ...replacements,
        ...buildActionOptions(player.hand, 'hand', 'card'),
        ...(extra.borrowActionFromPlayerId === undefined
            ? buildActionOptions(player.storedCards ?? [], 'stored', 'stored-card')
            : buildActionOptions(state.core.players[extra.borrowActionFromPlayerId]?.hand ?? [], 'borrowed-hand', 'borrowed-card')),
        ...(extra.allowFromDiscard ? buildActionOptions(player.discard, 'discard', 'discard-card') : []),
    ];

    return extra.allowSkip === false
        ? options
        : [...options, createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any];
}

function getImmediateActionPlayState(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraActionPayload,
    choice: ImmediateActionCardChoice,
    timestamp = 0,
): { state: MatchState<SmashUpCore>; transfer?: CardTransferredEvent } | undefined {
    if (choice.source !== 'borrowed-hand') return { state };
    const fromPlayerId = extra.borrowActionFromPlayerId;
    if (fromPlayerId === undefined || fromPlayerId === extra.playerId) return undefined;
    const card = state.core.players[fromPlayerId]?.hand.find(candidate =>
        candidate.uid === choice.cardUid && candidate.defId === choice.defId && isCardActionLike(candidate),
    );
    if (!card) return undefined;
    const transfer: CardTransferredEvent = {
        type: SU_EVENTS.CARD_TRANSFERRED,
        payload: {
            cardUid: card.uid, defId: card.defId, fromPlayerId, toPlayerId: extra.playerId,
            reason: extra.reason,
        },
        timestamp,
    };
    return { state: { ...state, core: reduceCardTransferredEvent(state.core, transfer) }, transfer };
}

function buildImmediateExtraActionBaseOptions(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraActionPayload,
    choice: ImmediateActionCardChoice,
) {
    const play = getImmediateActionPlayState(state, extra, choice);
    if (!play) return [];
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    const candidates = state.core.bases
        .map((base, baseIndex) => ({ baseIndex, label: getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}` }))
        .filter(candidate => extra.restrictToBase === undefined || candidate.baseIndex === extra.restrictToBase)
        .filter(candidate => !extra.specialActionWindow || !isOperationRestricted(state.core, candidate.baseIndex, extra.playerId, 'play_action', {
            activationWindow: extra.specialActionWindow,
        }))
        .filter(candidate => validate(play.state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: extra.playerId,
            payload: buildImmediateActionPlayPayload(choice, extra, candidate.baseIndex),
        }, validateOptions).valid);

    return buildBaseTargetOptions(candidates, state.core);
}

function buildImmediateExtraActionMinionOptions(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraActionPayload,
    choice: ImmediateActionCardChoice,
) {
    const play = getImmediateActionPlayState(state, extra, choice);
    if (!play) return [];
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    const candidates: Array<{ uid: string; defId: string; baseIndex: number; label: string }> = [];

    for (let baseIndex = 0; baseIndex < state.core.bases.length; baseIndex += 1) {
        if (extra.restrictToBase !== undefined && extra.restrictToBase !== baseIndex) continue;
        if (extra.specialActionWindow && isOperationRestricted(state.core, baseIndex, extra.playerId, 'play_action', {
            activationWindow: extra.specialActionWindow,
        })) continue;
        const base = state.core.bases[baseIndex];
        const baseName = getBaseDef(base.defId)?.name ?? `基地 ${baseIndex + 1}`;
        for (const minion of base.minions) {
            if (extra.restrictToMinionUid && minion.uid !== extra.restrictToMinionUid) continue;
            if (!validate(play.state, {
                type: SU_COMMANDS.PLAY_ACTION,
                playerId: extra.playerId,
                payload: buildImmediateActionPlayPayload(choice, extra, baseIndex, minion.uid),
            }, validateOptions).valid) {
                continue;
            }

            const def = getCardDef(minion.defId);
            candidates.push({
                uid: minion.uid,
                defId: minion.defId,
                baseIndex,
                label: `${def?.name ?? minion.defId} @ ${baseName}`,
            });
        }
    }

    return buildActionMinionTargetOptions(candidates, {
        state: state.core,
        sourcePlayerId: extra.playerId,
        sourceDefId: choice.defId,
    });
}

function executeImmediateExtraMinionPlay(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraMinionPayload,
    choice: ImmediateMinionCardChoice,
    baseIndex: number,
    timestamp: number,
    random: Parameters<typeof execute>[2],
) {
    if (extra.excludedBaseIndex === baseIndex) {
        return { matchState: state, events: [] };
    }
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    if (extra.specificCardUid) {
        if ('titanUid' in choice || choice.cardUid !== extra.specificCardUid) {
            return { matchState: state, events: [] };
        }
    }
    const validation = 'titanUid' in choice
        ? validate(state, {
            type: SU_COMMANDS.ACTIVATE_SPECIAL,
            playerId: extra.playerId,
            payload: { titanUid: choice.titanUid, baseIndex },
        }, validateOptions)
        : validate(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: extra.playerId,
            payload: buildImmediateMinionPlayPayload(choice, baseIndex, extra),
        }, validateOptions);
    if (!validation.valid) {
        return { matchState: state, events: [] };
    }

    const execState: MatchState<SmashUpCore> = { ...state, sys: { ...state.sys } };
    const events = 'titanUid' in choice
        ? execute(execState, {
            type: SU_COMMANDS.ACTIVATE_SPECIAL,
            playerId: extra.playerId,
            payload: { titanUid: choice.titanUid, baseIndex },
            timestamp,
        }, random, { deferPostProcessing: true })
        : execute(execState, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: extra.playerId,
            payload: buildImmediateMinionPlayPayload(choice, baseIndex, extra),
            timestamp,
    }, random, { deferPostProcessing: true });
    const needsBankedExtra = 'titanUid' in choice || choice.source === undefined || choice.source === 'hand';

    return {
        matchState: execState,
        events: [
            ...(needsBankedExtra ? [grantExtraMinion(
                    extra.playerId,
                    extra.reason,
                    timestamp,
                    extra.restrictToBase,
                    {
                        powerMax: extra.powerMax,
                        excludedMinionDefIds: extra.excludedMinionDefIds,
                        sameNameOnly: extra.sameNameOnly,
                        sameNameDefId: extra.sameNameDefId,
                    },
                )] : []),
            ...events,
        ],
    };
}

function executeImmediateExtraActionPlay(
    state: MatchState<SmashUpCore>,
    extra: ImmediateExtraActionPayload,
    choice: ImmediateActionCardChoice,
    timestamp: number,
    random: Parameters<typeof execute>[2],
    targetBaseIndex?: number,
    targetMinionUid?: string,
) {
    if (extra.restrictToMinionUid && targetMinionUid !== extra.restrictToMinionUid) {
        return { matchState: state, events: [] };
    }
    if (extra.restrictToBase !== undefined && targetBaseIndex !== extra.restrictToBase) {
        return { matchState: state, events: [] };
    }
    const choiceDef = getCardDef(choice.defId) as ActionCardDef | FusionCardDef | undefined;
    if (!choiceDef) {
        return { matchState: state, events: [] };
    }
    if (extra.restrictToCardUid !== undefined && choice.cardUid !== extra.restrictToCardUid) {
        return { matchState: state, events: [] };
    }
    if (extra.restrictToCardDefId !== undefined && choice.defId !== extra.restrictToCardDefId) {
        return { matchState: state, events: [] };
    }
    if (extra.restrictToBaseModifier && !isBaseModifierActionLike(choiceDef)) {
        return { matchState: state, events: [] };
    }
    const play = getImmediateActionPlayState(state, extra, choice, timestamp);
    if (!play) return { matchState: state, events: [] };
    const validateOptions = buildImmediateExtraValidateOptions(extra);
    const validation = validate(play.state, {
        type: SU_COMMANDS.PLAY_ACTION,
        playerId: extra.playerId,
        payload: buildImmediateActionPlayPayload(choice, extra, targetBaseIndex, targetMinionUid),
    }, validateOptions);
    if (!validation.valid) {
        return { matchState: state, events: [] };
    }

    const execState: MatchState<SmashUpCore> = { ...play.state, sys: { ...state.sys } };
    const playedEvents = execute(execState, {
        type: SU_COMMANDS.PLAY_ACTION,
        playerId: extra.playerId,
        payload: buildImmediateActionPlayPayload(choice, extra, targetBaseIndex, targetMinionUid),
        timestamp,
    }, random, { destroyAttachedActionAtTurnEnd: extra.destroyAttachedActionAtTurnEnd, deferPostProcessing: true });
    if (playedEvents.length === 0) return { matchState: state, events: [] };
    const events = extra.borrowActionFromPlayerId === undefined ? playedEvents : playedEvents.map(event =>
        event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === choice.cardUid
            ? { ...event, payload: { ...event.payload, returnToOwnerAtTurnEnd: extra.reason } }
            : event,
    );
    const needsBankedExtra = extra.borrowActionFromPlayerId === undefined && choice.source !== 'stored' && choice.source !== 'discard';
    return {
        matchState: { ...execState, core: state.core },
        events: [
            ...(play.transfer ? [play.transfer] : []),
            ...(needsBankedExtra ? [grantExtraAction(extra.playerId, extra.reason, timestamp)] : []),
            ...events,
        ],
    };
}

export interface ImmediateExtraMinionPromptContext {
    matchState: MatchState<SmashUpCore>;
    extra: ImmediateExtraMinionPayload;
    playedBaseIndex?: number;
}

interface ImmediateExtraMinionBasePromptContext extends ImmediateExtraMinionPromptContext {
    choice: ImmediateMinionCardChoice;
}

interface ImmediateExtraActionPromptContext {
    matchState: MatchState<SmashUpCore>;
    extra: ImmediateExtraActionPayload;
}

interface ImmediateExtraActionBasePromptContext extends ImmediateExtraActionPromptContext {
    choice: ImmediateActionCardChoice;
}

interface ImmediateExtraActionMinionPromptContext extends ImmediateExtraActionPromptContext {
    choice: ImmediateActionCardChoice;
}

function buildMinionSkipEvents(
    playerId: string,
    extra: ImmediateExtraMinionPayload | undefined,
    timestamp: number,
): SmashUpEvent[] {
    return [
        ...(extra?.consumePendingMinionPlayEffectOnSkip
            ? [{ type: SU_EVENTS.MINION_PLAY_EFFECT_CONSUMED, payload: { playerId }, timestamp } as SmashUpEvent]
            : []),
        ...buildStoredCardSkipEvents(playerId, extra, timestamp),
    ];
}

function buildStoredCardSkipEvents(
    playerId: string,
    extra: ImmediateExtraLimitPayload | undefined,
    timestamp: number,
): SmashUpEvent[] {
    const cardUid = extra?.discardStoredCardOnSkipUid;
    return cardUid
        ? [{
            type: SU_EVENTS.STORED_CARD_RELEASED,
            payload: { playerId, cardUid, reason: extra.reason, destination: 'discard' },
            timestamp,
        } as SmashUpEvent]
        : [];
}

const immediateExtraMinionBasePromptProgram = createPromptProgram<ImmediateExtraMinionBasePromptContext>({
    sourceId: 'smashup_immediate_extra_minion_base',
    buildInteraction: (context) => {
        const interaction = createAbilityRuntimeSimpleChoice(
            `smashup_immediate_extra_minion_base_${immediateExtraPromptCounter++}`,
            context.extra.playerId,
            '选择要打出该额外随从的基地',
            [
                ...buildImmediateExtraMinionBaseOptions(context.matchState, context.extra, context.choice),
                createSkipOption('放弃这次额外随从', 'ui.immediate_extra_minion_skip_option') as any,
            ],
            {
                sourceId: 'smashup_immediate_extra_minion_base',
                targetType: 'base',
                autoResolveIfSingle: false,
                titleKey: 'ui.immediate_extra_minion_base_title',
            },
        );
        const interactionWithSnapshot = attachDeferredInteractionSnapshot(interaction, {
            extra: context.extra,
            choice: context.choice,
        });
        (interactionWithSnapshot.data as any).optionsGenerator = (
            latestState: MatchState<SmashUpCore>,
            data: Record<string, unknown> | undefined,
        ) => {
            const snapshot = readDeferredInteractionSnapshot<{
                extra?: ImmediateExtraMinionPayload;
                choice?: ImmediateMinionCardChoice;
            }>(data);
            const latestExtra = snapshot?.extra;
            const latestChoice = snapshot?.choice;
            if (!latestExtra || !latestChoice) return [];
            return [
                ...buildImmediateExtraMinionBaseOptions(latestState, latestExtra, latestChoice),
                createSkipOption('放弃这次额外随从', 'ui.immediate_extra_minion_skip_option') as any,
            ];
        };
        return interactionWithSnapshot;
    },
    onResolve: ({ context, state, playerId, value, random, timestamp }) => {
        if ((value as { skip?: boolean })?.skip) {
            return {
                matchState: state,
                events: buildMinionSkipEvents(playerId, context.extra, timestamp),
            };
        }
        const { baseIndex } = value as ImmediateBaseChoice;
        if (baseIndex === undefined || context.extra.playerId !== playerId) {
            return { matchState: state, events: [] };
        }
        const result = executeImmediateExtraMinionPlay(state, context.extra, context.choice, baseIndex, timestamp, random);
        return {
            ...result,
            context: {
                ...context,
                ...(result.events.some(event => event.type === SU_EVENTS.MINION_PLAYED) ? { playedBaseIndex: baseIndex } : {}),
            },
        };
    },
});

export const immediateExtraMinionPromptProgram = createPromptProgram<ImmediateExtraMinionPromptContext>({
    sourceId: 'smashup_immediate_extra_minion',
    buildInteraction: (context) => {
        const interaction = createAbilityRuntimeSimpleChoice(
            `smashup_immediate_extra_${immediateExtraPromptCounter++}`,
            context.extra.playerId,
            '立刻打出一个额外随从，或放弃这次机会',
            buildImmediateExtraMinionCardOptions(context.matchState, context.extra) as any[],
            {
                sourceId: 'smashup_immediate_extra_minion',
                targetType: 'hand',
                autoResolveIfSingle: false,
                titleKey: 'ui.immediate_extra_minion_title',
            },
        );
        const interactionWithSnapshot = attachDeferredInteractionSnapshot(interaction, { extra: context.extra });
        // 候选可能来自暂存区、牌库或弃牌堆；客户端无法序列化生成器，
        // 不能用仅检查手牌的通用刷新过滤这些候选。权威端仍实时重算校验。
        (interactionWithSnapshot.data as any).responseValidationMode = 'live';
        (interactionWithSnapshot.data as any).optionsGenerator = (
            latestState: MatchState<SmashUpCore>,
            data: Record<string, unknown> | undefined,
        ) => {
            const snapshot = readDeferredInteractionSnapshot<{ extra?: ImmediateExtraMinionPayload }>(data);
            const latestExtra = snapshot?.extra;
            if (!latestExtra) {
                return [createSkipOption('放弃这次额外随从', 'ui.immediate_extra_minion_skip_option') as any];
            }
            return buildImmediateExtraMinionCardOptions(latestState, latestExtra) as any[];
        };
        return interactionWithSnapshot;
    },
    onResolve: ({ context, state, playerId, value, random, timestamp }) => {
        if ((value as { skip?: boolean })?.skip) {
            return {
                matchState: state,
                events: buildMinionSkipEvents(playerId, context.extra, timestamp),
            };
        }

        const choice = value as ImmediateMinionCardChoice;
        if ((!('cardUid' in choice) && !('titanUid' in choice)) || context.extra.playerId !== playerId) {
            return { matchState: state, events: [] };
        }

        const baseOptions = buildImmediateExtraMinionBaseOptions(state, context.extra, choice);
        if (baseOptions.length === 0) {
            return { matchState: state, events: [] };
        }
        return {
            matchState: state,
            events: [],
            continuation: createAbilityRuntimeContinuation({
                matchState: state,
                extra: context.extra,
                choice,
            }, immediateExtraMinionBasePromptProgram),
        };
    },
});

const immediateExtraActionBasePromptProgram = createPromptProgram<ImmediateExtraActionBasePromptContext>({
    sourceId: 'smashup_immediate_extra_action_base',
    buildInteraction: (context) => {
        const interaction = createAbilityRuntimeSimpleChoice(
            `smashup_immediate_extra_action_base_${immediateExtraPromptCounter++}`,
            context.extra.playerId,
            '选择该额外战术的目标基地',
            [
                ...buildImmediateExtraActionBaseOptions(context.matchState, context.extra, context.choice),
                ...(context.extra.allowSkip === false
                    ? []
                    : [createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any]),
            ],
            {
                sourceId: 'smashup_immediate_extra_action_base',
                targetType: 'base',
                autoResolveIfSingle: false,
                titleKey: 'ui.immediate_extra_action_base_title',
            },
        );
        const interactionWithSnapshot = attachDeferredInteractionSnapshot(interaction, {
            extra: context.extra,
            choice: context.choice,
        });
        (interactionWithSnapshot.data as any).optionsGenerator = (
            latestState: MatchState<SmashUpCore>,
            data: Record<string, unknown> | undefined,
        ) => {
            const snapshot = readDeferredInteractionSnapshot<{
                extra?: ImmediateExtraActionPayload;
                choice?: ImmediateActionCardChoice;
            }>(data);
            const latestExtra = snapshot?.extra;
            const latestChoice = snapshot?.choice;
            if (!latestExtra || !latestChoice) return [];
            return [
                ...buildImmediateExtraActionBaseOptions(latestState, latestExtra, latestChoice),
                ...(latestExtra.allowSkip === false
                    ? []
                    : [createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any]),
            ];
        };
        return interactionWithSnapshot;
    },
    onResolve: ({ context, state, playerId, value, random, timestamp }) => {
        if ((value as { skip?: boolean })?.skip) {
            return { matchState: state, events: buildStoredCardSkipEvents(playerId, context.extra, timestamp) };
        }
        const { baseIndex } = value as ImmediateBaseChoice;
        if (baseIndex === undefined || context.extra.playerId !== playerId) {
            return { matchState: state, events: [] };
        }
        return executeImmediateExtraActionPlay(state, context.extra, context.choice, timestamp, random, baseIndex);
    },
});

const immediateExtraActionMinionPromptProgram = createPromptProgram<ImmediateExtraActionMinionPromptContext>({
    sourceId: 'smashup_immediate_extra_action_minion',
    buildInteraction: (context) => {
        const interaction = createAbilityRuntimeSimpleChoice(
            `smashup_immediate_extra_action_minion_${immediateExtraPromptCounter++}`,
            context.extra.playerId,
            '选择该额外战术的目标随从',
            [
                ...buildImmediateExtraActionMinionOptions(context.matchState, context.extra, context.choice),
                ...(context.extra.allowSkip === false
                    ? []
                    : [createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any]),
            ],
            {
                sourceId: 'smashup_immediate_extra_action_minion',
                targetType: 'minion',
                autoResolveIfSingle: false,
                titleKey: 'ui.immediate_extra_action_minion_title',
            },
        );
        const interactionWithSnapshot = attachDeferredInteractionSnapshot(interaction, {
            extra: context.extra,
            choice: context.choice,
        });
        (interactionWithSnapshot.data as any).optionsGenerator = (
            latestState: MatchState<SmashUpCore>,
            data: Record<string, unknown> | undefined,
        ) => {
            const snapshot = readDeferredInteractionSnapshot<{
                extra?: ImmediateExtraActionPayload;
                choice?: ImmediateActionCardChoice;
            }>(data);
            const latestExtra = snapshot?.extra;
            const latestChoice = snapshot?.choice;
            if (!latestExtra || !latestChoice) return [];
            return [
                ...buildImmediateExtraActionMinionOptions(latestState, latestExtra, latestChoice),
                ...(latestExtra.allowSkip === false
                    ? []
                    : [createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any]),
            ];
        };
        return interactionWithSnapshot;
    },
    onResolve: ({ context, state, playerId, value, random, timestamp }) => {
        if ((value as { skip?: boolean })?.skip) {
            return { matchState: state, events: buildStoredCardSkipEvents(playerId, context.extra, timestamp) };
        }
        const { baseIndex, minionUid } = value as ImmediateMinionTargetChoice;
        if (baseIndex === undefined || !minionUid || context.extra.playerId !== playerId) {
            return { matchState: state, events: [] };
        }
        return executeImmediateExtraActionPlay(state, context.extra, context.choice, timestamp, random, baseIndex, minionUid);
    },
});

const immediateExtraActionPromptProgram = createPromptProgram<ImmediateExtraActionPromptContext>({
    sourceId: 'smashup_immediate_extra_action',
    buildInteraction: (context) => {
        const interaction = createAbilityRuntimeSimpleChoice(
            `smashup_immediate_extra_${immediateExtraPromptCounter++}`,
            context.extra.playerId,
            context.extra.allowSkip === false ? '立刻打出一张额外战术' : '立刻打出一张额外战术，或放弃这次机会',
            buildImmediateExtraActionCardOptions(context.matchState, context.extra) as any[],
            {
                sourceId: 'smashup_immediate_extra_action',
                targetType: context.extra.borrowActionFromPlayerId !== undefined ? 'generic' : 'hand',
                ...(context.extra.borrowActionFromPlayerId !== undefined ? { genericIntent: 'card-pool' as const } : {}),
                autoResolveIfSingle: false,
                titleKey: context.extra.allowSkip === false ? 'ui.immediate_extra_action_required_title' : 'ui.immediate_extra_action_title',
            },
        );
        const interactionWithSnapshot = attachDeferredInteractionSnapshot(interaction, { extra: context.extra });
        // 候选可能来自暂存区、牌库或弃牌堆；客户端无法序列化生成器，
        // 不能用仅检查手牌的通用刷新过滤这些候选。权威端仍实时重算校验。
        (interactionWithSnapshot.data as any).responseValidationMode = 'live';
        (interactionWithSnapshot.data as any).optionsGenerator = (
            latestState: MatchState<SmashUpCore>,
            data: Record<string, unknown> | undefined,
        ) => {
            const snapshot = readDeferredInteractionSnapshot<{ extra?: ImmediateExtraActionPayload }>(data);
            const latestExtra = snapshot?.extra;
            if (!latestExtra) {
                return [createSkipOption('放弃这次额外战术', 'ui.immediate_extra_action_skip_option') as any];
            }
            return buildImmediateExtraActionCardOptions(latestState, latestExtra) as any[];
        };
        return interactionWithSnapshot;
    },
    onResolve: ({ context, state, playerId, value, random, timestamp }) => {
        if ((value as { skip?: boolean })?.skip) {
            return { matchState: state, events: buildStoredCardSkipEvents(playerId, context.extra, timestamp) };
        }

        const replacement = value as { replacementMinionUid?: string; baseIndex?: number };
        if (replacement.replacementMinionUid && context.extra.playerId === playerId) {
            const baseIndex = replacement.baseIndex;
            const minion = baseIndex !== undefined && state.core.bases[baseIndex]?.minions.find(m =>
                m.uid === replacement.replacementMinionUid && m.controller === playerId);
            if (!minion || isCardSuppressed(state.core, minion.uid)
                || getActionReplacementRestrictionError(state.core, playerId, true)) return { events: [] };
            const defId = getMinionOngoingActivationDefId(state.core, minion);
            const def = defId ? getCardDef(defId) : undefined;
            if (def?.type !== 'minion' || !def.actionPlayReplacement) return { events: [] };
            const executor = resolveOngoingActivation(def.id);
            if (!executor) return { events: [] };
            const result = executor({ state: state.core, matchState: state, playerId, cardUid: minion.uid,
                defId: def.id, baseIndex: baseIndex!, random, now: timestamp });
            return { ...result, events: [...result.events.map(event => event.type === SU_EVENTS.ACTION_PLAYED
                ? { ...event, payload: { ...event.payload, consumesNormalLimit: false, isExtraAction: true, replacedSpecificCardUid: undefined } } : event),
                ...buildStoredCardSkipEvents(playerId, context.extra, timestamp)] };
        }
        const choice = value as ImmediateActionCardChoice;
        if (!choice.cardUid || context.extra.playerId !== playerId) {
            return { matchState: state, events: [] };
        }

        const def = getCardDef(choice.defId) as ActionCardDef | FusionCardDef | undefined;
        if (!def) {
            return { matchState: state, events: [] };
        }

        const targetMode = getActionPlayTargetMode(def);
        if (targetMode === 'none') {
            return executeImmediateExtraActionPlay(state, context.extra, choice, timestamp, random);
        }

        if (targetMode === 'base') {
            const baseOptions = buildImmediateExtraActionBaseOptions(state, context.extra, choice);
            if (baseOptions.length === 0) {
                return { matchState: state, events: [] };
            }
            return {
                matchState: state,
                events: [],
                continuation: createAbilityRuntimeContinuation({
                    matchState: state,
                    extra: context.extra,
                    choice,
                }, immediateExtraActionBasePromptProgram),
            };
        }

        const minionOptions = buildImmediateExtraActionMinionOptions(state, context.extra, choice);
        if (minionOptions.length === 0) {
            return { matchState: state, events: [] };
        }
        return {
            matchState: state,
            events: [],
            continuation: createAbilityRuntimeContinuation({
                matchState: state,
                extra: context.extra,
                choice,
            }, immediateExtraActionMinionPromptProgram),
        };
    },
});

export function queueImmediateExtraPlayInteractions(
    state: MatchState<SmashUpCore>,
    events: LimitModifiedEvent[],
): MatchState<SmashUpCore> {
    let nextState = state;
    const runtimeSys = nextState.sys as typeof nextState.sys & {
        _processedImmediateExtraEvents?: Set<string>;
    };
    const processedImmediateExtraEvents = runtimeSys._processedImmediateExtraEvents instanceof Set
        ? runtimeSys._processedImmediateExtraEvents
        : new Set<string>();
    runtimeSys._processedImmediateExtraEvents = processedImmediateExtraEvents;

    for (const event of events) {
        if (event.payload.playTiming !== 'immediate' || event.payload.delta <= 0) continue;
        if (event.payload.limitType === 'flexibleCard') continue;
        const eventKey = buildImmediateExtraEventKey(event);
        if (processedImmediateExtraEvents.has(eventKey)) continue;
        processedImmediateExtraEvents.add(eventKey);
        const payload = event.payload as ImmediateExtraLimitPayload;
        if (payload.limitType === 'action' && payload.allowSkip === false
            && !nextState.sys.interaction?.current && !(nextState.sys.interaction?.queue?.length)
            && buildImmediateExtraActionCardOptions(nextState, { ...payload, limitType: 'action' }).length === 0) {
            continue;
        }
        const directOrigin = readActionEffectOrigin(event);
        const origin = directOrigin ?? readActionResolutionOrigin(event);
        const beforeIds = origin ? actionInteractionIds(nextState) : undefined;
        const result = payload.limitType === 'minion'
            ? executeAbilityProgram(immediateExtraMinionPromptProgram, {
                matchState: nextState,
                extra: { ...payload, limitType: 'minion' },
            })
            : executeAbilityProgram(immediateExtraActionPromptProgram, {
                matchState: nextState,
                extra: { ...payload, limitType: 'action' },
            });
        const resultState = result.matchState ?? nextState;
        if (origin && beforeIds) {
            const causalState = markActionResolutionResult(beforeIds, resultState, [], origin).state;
            // 额外出牌仍属于父行动正文，但新牌的效果不能视为父行动直接作用。
            nextState = directOrigin ? markActionBodyResult(beforeIds, causalState, [], directOrigin).state : causalState;
        } else {
            nextState = resultState;
        }
    }

    return nextState;
}
