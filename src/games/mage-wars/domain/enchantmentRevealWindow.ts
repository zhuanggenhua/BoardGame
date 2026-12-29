import type { MatchState, PlayerId } from '../../../engine/types';
import type { MageWarsCore, MageWarsEvent } from './types';
import type { MageWarsCastSpellCommand } from './commands';
import type { MageWarsObjectAttackResolutionParams, MageWarsBasicAttackResolutionParams } from './execute';
import { MAGE_WARS_EVENTS } from './events';
import { isMageWarsMandatoryTriggerOnlyEnchantmentCardId, resolveMageWarsEnchantmentRevealManaCost } from './spellRules';

type ObjectAttack = Omit<MageWarsObjectAttackResolutionParams, 'state' | 'random'>;
type BasicAttack = Omit<MageWarsBasicAttackResolutionParams, 'state' | 'random'>;
export type MageWarsRevealContinuation =
    | { kind: 'object-attack'; params: ObjectAttack }
    | { kind: 'basic-attack'; params: BasicAttack }
    | { kind: 'cast'; command: MageWarsCastSpellCommand; timestamp: number; payment?: import('./events').MageWarsSpellCastStartedEvent['payload'] }
    | { kind: 'spell-ability'; dazeChecked?: boolean; selectedDefense?: string; chainPath?: import('./events').ChainPath; command: MageWarsCastSpellCommand; ownerId: string; cardOwnerId?: string; manaCost: number; timestamp: number };

export interface MageWarsRevealWindowContext {
    continuation: MageWarsRevealContinuation;
    mandatoryPayment?: boolean;
    otherMandatory?: string[];
    objectIds: string[];
    playerIds: PlayerId[];
    zoneIds: string[];
    passedObjectIds: string[];
}

export function createMageWarsRevealWindowEvent(
    state: MatchState<MageWarsCore>, context: MageWarsRevealWindowContext,
): MageWarsEvent | undefined {
    const object = Object.values(state.core.objects).find((candidate) => {
        if (candidate.kind !== 'enchantment' || candidate.revealed === true
            || context.passedObjectIds.includes(candidate.id)
            || isMageWarsMandatoryTriggerOnlyEnchantmentCardId(candidate.sourceSpellCardId)) return false;
        const relevant = (candidate.anchoredToObjectId && context.objectIds.includes(candidate.anchoredToObjectId))
            || (candidate.anchoredToPlayerId && context.playerIds.includes(candidate.anchoredToPlayerId))
            || (candidate.anchoredToZoneId && context.zoneIds.includes(candidate.anchoredToZoneId));
        const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, candidate);
        return Boolean(relevant && cost !== undefined && (state.core.players[candidate.ownerId]?.mana ?? -1) >= cost);
    });
    if (!object) return undefined;
    const timestamp = context.continuation.kind === 'cast' || context.continuation.kind === 'spell-ability' ? context.continuation.timestamp : context.continuation.params.timestamp;
    const sourceCommandType = context.continuation.kind === 'cast' || context.continuation.kind === 'spell-ability' ? context.continuation.command.type : context.continuation.params.sourceCommandType;
    return {
        type: MAGE_WARS_EVENTS.ENCHANTMENT_REVEAL_WINDOW,
        payload: { objectId: object.id, ownerId: object.ownerId, context },
        sourceCommandType,
        timestamp,
    };
}

// 第 26 页。格挡和攻击逆转同时触发时只能使用一个防御，按起始玩家优先。
export function evasionOrder(core: MageWarsCore, hostId: string, selected?: string) {
    const sources = Object.values(core.objects).filter(o => o.kind === 'enchantment' && !o.revealed
        && (o.anchoredToObjectId ?? o.anchoredToPlayerId) === hostId
        && (o.sourceSpellCardId === 1806 || o.sourceSpellCardId === 1904));
    const priority = sources.find(o => o.ownerId === core.currentPlayerId) ?? sources[0];
    const choices = sources.filter(o => o.ownerId === priority.ownerId).map(o => o.id);
    const first = sources.find(o => o.id === selected) ?? priority;
    return {
        first,
        order: !selected && choices.length > 1 ? { ownerId: priority.ownerId, sources: choices } : undefined,
        otherMandatory: sources.filter(o => o !== first).map(o => o.id),
    };
}
