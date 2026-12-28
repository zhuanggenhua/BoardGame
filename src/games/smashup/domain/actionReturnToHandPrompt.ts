import type { MatchState } from '../../../engine/types';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { getCardDef } from '../data/cards';
import type { ActionReturnToHandOptionArmedEvent, SmashUpCore } from './types';

/** 从明确的行动事实投影回手选择，事件回放和在线执行共用。 */
export function queueActionReturnToHandPrompt(state: MatchState<SmashUpCore>, event: ActionReturnToHandOptionArmedEvent): MatchState<SmashUpCore> {
    const { playerId, ownerId, cardUid, defId, reason } = event.payload;
    const id = `smashup_action_return_to_hand_${cardUid}_${event.timestamp ?? 0}`;
    if ([state.sys.interaction?.current, ...(state.sys.interaction?.queue ?? [])].some(item => item?.id === id)) return state;
    const owner = state.core.players[ownerId];
    const inDiscard = owner?.discard.some(card => card.uid === cardUid && card.defId === defId) ?? false;
    const inResolution = state.core.resolvingActions?.some(entry => entry.card.uid === cardUid
        && entry.card.defId === defId && entry.card.owner === ownerId) ?? false;
    if (!inDiscard && !inResolution) return state;
    const actionName = getCardDef(defId)?.name ?? defId;
    return queueInteraction(state, createSimpleChoice(id, playerId, `无限循环：是否将${actionName}收入手牌？`, [
        { id: 'return', label: '收入手牌', labelKey: 'ui.geeks_non_infinite_loop_return_option',
            displayMode: 'button', value: { returnToHand: true, cardUid, defId, ownerId, reason } },
        { id: 'leave', label: '留在原处', labelKey: 'ui.geeks_non_infinite_loop_leave_option',
            displayMode: 'button', value: { returnToHand: false, cardUid, defId, ownerId, reason } },
    ], { sourceId: 'geeks_non_infinite_loop_return', targetType: 'button', buttonIntent: 'known-card-action', autoResolveIfSingle: false,
        titleKey: 'ui.geeks_non_infinite_loop_return_title', titleParams: { actionName } }));
}
