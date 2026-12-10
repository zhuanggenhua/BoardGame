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
    | { kind: 'cast'; command: MageWarsCastSpellCommand; timestamp: number }
    | { kind: 'spell-ability'; command: MageWarsCastSpellCommand; ownerId: string; cardOwnerId?: string; manaCost: number; timestamp: number };

export interface MageWarsRevealWindowContext {
    continuation: MageWarsRevealContinuation;
    mandatoryPayment?: boolean;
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
