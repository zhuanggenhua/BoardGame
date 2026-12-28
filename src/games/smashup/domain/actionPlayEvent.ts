import type { PlayerId } from '../../../engine/types';
import type { ActionPlayedEvent } from './types';
import { SU_EVENTS } from './types';

type BuildActionPlayedEventParams = {
    replacementSourceUid?: string;
    replacedSpecificCardUid?: string;
    playerId: PlayerId;
    cardUid: string;
    defId: string;
    actionPlayOrdinal?: number;
    ownerId?: PlayerId;
    fromHandOfPlayerId?: PlayerId;
    timestamp: number;
    isExtraAction?: boolean;
    fromBuried?: boolean;
    fromDiscard?: boolean;
    fromDiscardOfPlayerId?: PlayerId;
    fromStored?: boolean;
    fromDeck?: boolean;
    discardPlaySourceId?: string;
    consumesNormalLimit?: boolean;
    destinationOverride?: 'hand' | 'deckBottom';
    targetBaseIndex?: number;
    targetMinionUid?: string;
    sourceCommandType?: string;
};

export function buildActionPlayedEvent(params: BuildActionPlayedEventParams): ActionPlayedEvent {
    const {
        playerId,
        cardUid,
        defId,
        actionPlayOrdinal,
        ownerId,
        fromHandOfPlayerId,
        timestamp,
        isExtraAction,
        fromBuried,
        fromDiscard,
        fromDiscardOfPlayerId,
        fromStored,
        fromDeck,
        discardPlaySourceId,
        consumesNormalLimit,
        destinationOverride,
        targetBaseIndex,
        targetMinionUid,
        sourceCommandType,
    } = params;

    return {
        type: SU_EVENTS.ACTION_PLAYED,
        payload: {
            playerId,
            ...(params.replacementSourceUid ? { replacementSourceUid: params.replacementSourceUid } : {}),
            ...(params.replacedSpecificCardUid ? { replacedSpecificCardUid: params.replacedSpecificCardUid } : {}),
            cardUid,
            defId,
            ...(actionPlayOrdinal !== undefined ? { actionPlayOrdinal } : {}),
            ...(ownerId !== undefined ? { ownerId } : {}),
            ...(fromHandOfPlayerId !== undefined ? { fromHandOfPlayerId } : {}),
            ...(isExtraAction ? { isExtraAction: true } : {}),
            ...(fromBuried ? { fromBuried: true } : {}),
            ...(fromDiscard ? { fromDiscard: true } : {}),
            ...(fromDiscardOfPlayerId !== undefined ? { fromDiscardOfPlayerId } : {}),
            ...(fromStored ? { fromStored: true } : {}),
            ...(fromDeck ? { fromDeck: true } : {}),
            ...(discardPlaySourceId ? { discardPlaySourceId } : {}),
            ...(consumesNormalLimit === false ? { consumesNormalLimit: false } : {}),
            ...(destinationOverride ? { destinationOverride } : {}),
            ...(targetBaseIndex !== undefined
                ? {
                    targetBaseIndex,
                    targetType: targetMinionUid ? 'minion' : 'base',
                }
                : {}),
            ...(targetMinionUid ? { targetMinionUid } : {}),
        },
        ...(sourceCommandType ? { sourceCommandType } : {}),
        timestamp,
    };
}
