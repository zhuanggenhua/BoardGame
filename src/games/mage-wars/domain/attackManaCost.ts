import type { MatchState, RandomFn } from '../../../engine/types';
import { MAGE_WARS_EVENTS, type MageWarsArenaObjectAttackManaCostAvailableEvent, type MageWarsEvent } from './events';
import type { MageWarsCore } from './types';
import { resolveMageWarsBasicAttackEvents, resolveMageWarsObjectAttackEvents } from './execute';

export function resolveMageWarsAttackManaCost(state: MatchState<MageWarsCore>, event: MageWarsArenaObjectAttackManaCostAvailableEvent, random: RandomFn, pay: boolean): MageWarsEvent[] {
    const controller = state.core.players[event.payload.ownerId];
    if (!controller) return [];
    const mentalCalmRequiredMana = event.payload.mentalCalmSources.reduce(
        (total, source) => total + source.value,
        0,
    );
    const meleeAttackManaTaxRequiredMana = event.payload.meleeAttackManaTaxSources.reduce(
        (total, source) => total + source.value,
        0,
    );
    const canPay = pay && (event.payload.requiredMana === 0 || controller.mana >= event.payload.requiredMana);
    const sourceCommandType = event.sourceCommandType ?? 'mw.timing-opportunity';
    const timestamp = event.timestamp ?? 0;

    const paymentEvents: MageWarsEvent[] = canPay
        ? [
            ...(mentalCalmRequiredMana > 0 ? [{
                type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: {
                    playerId: controller.id,
                    amount: mentalCalmRequiredMana,
                    sourceAbilityId: 'mw.enchantment.1912',
                    spellCardId: 1912,
                    targetObjectId: event.payload.attackerObjectId,
                },
                sourceCommandType,
                timestamp,
            } satisfies MageWarsEvent] : []),
            ...event.payload.meleeAttackManaTaxSources.map((source) => ({
                type: MAGE_WARS_EVENTS.MANA_SPENT,
                payload: {
                    playerId: controller.id,
                    amount: source.value,
                    sourceAbilityId: `mw.equipment.${source.sourceSpellCardId}.melee-attack-mana-tax`,
                    spellCardId: source.sourceSpellCardId,
                    targetObjectId: event.payload.attackerObjectId,
                },
                sourceCommandType,
                timestamp,
            } satisfies MageWarsEvent)),
        ]
        : [];
    const actor = state.core.objects[event.payload.attackerObjectId];
    const creatureId = actor?.kind === 'equipment' ? actor.ownerId : event.payload.attackerObjectId;
    const triggerEvents: MageWarsEvent[] = [
        ...(event.payload.mentalCalmSources.length > 0
            ? [{
                type: MAGE_WARS_EVENTS.MENTAL_CALM_TRIGGERED,
                payload: {
                    attackerObjectId: event.payload.attackerObjectId,
                    sourceObjectIds: event.payload.mentalCalmSources.map((source) => source.objectId),
                    roundNumber: state.core.turnNumber,
                    requiredMana: mentalCalmRequiredMana,
                },
                sourceCommandType,
                timestamp,
            } satisfies MageWarsEvent]
            : []),
        ...(event.payload.meleeAttackManaTaxSources.length > 0 && event.payload.targetPlayerId
            ? [{
                type: MAGE_WARS_EVENTS.MELEE_ATTACK_MANA_TAX_TRIGGERED,
                payload: {
                    attackerObjectId: creatureId,
                    targetPlayerId: event.payload.targetPlayerId,
                    sourceObjectIds: event.payload.meleeAttackManaTaxSources.map((source) => source.objectId),
                    roundNumber: state.core.turnNumber,
                    requiredMana: meleeAttackManaTaxRequiredMana,
                },
                sourceCommandType,
                timestamp,
            } satisfies MageWarsEvent]
            : []),
    ];
    if (!actor && creatureId === controller.id && event.payload.targetPlayerId) {
        const defenderId = event.payload.targetPlayerId;
        const actionCost = event.payload.actionCost;
        if (!canPay) return [...triggerEvents, {
            type: MAGE_WARS_EVENTS.ATTACK_DECLARED,
            payload: { attackerId: creatureId, defenderId, actionCost, diceResults: [], baseDamage: 0 }, sourceCommandType, timestamp,
        }, {
            type: MAGE_WARS_EVENTS.ATTACK_MISSED,
            payload: { attackerId: creatureId, targetPlayerId: defenderId, sourceAbilityId: 'mw.attack.additional-mana-cost' },
            sourceCommandType, timestamp,
        }];
        return [...paymentEvents, ...triggerEvents, ...resolveMageWarsBasicAttackEvents({
            state, random, sourceCommandType, timestamp, attackerId: creatureId, defenderId, actionCost,
            skipFearHelmet: true, skipPreAttackManaCosts: true, skipEnchantmentRevealWindow: true,
            allowDefenseOpportunity: event.payload.allowDefenseOpportunity,
        })];
    }
    const resolutionEvents: MageWarsEvent[] = canPay
        ? [
            ...paymentEvents,
            ...triggerEvents,
            ...resolveMageWarsObjectAttackEvents({
                state: state,
                sourceCommandType,
                timestamp,
                random: random,
                attackerObjectId: event.payload.attackerObjectId,
                attackProfileId: event.payload.attackProfileId,
                targetPlayerId: event.payload.targetPlayerId,
                targetObjectId: event.payload.targetObjectId,
                actionCost: event.payload.actionCost,
                allowDefenseOpportunity: event.payload.allowDefenseOpportunity,
                allowCounterstrikeOpportunity: event.payload.allowCounterstrikeOpportunity,
                removeGuardAfterMelee: event.payload.removeGuardAfterMelee,
                counterstrikeSourceObjectId: event.payload.counterstrikeSourceObjectId,
                skipPreAttackManaCosts: true,
            }),
        ]
        : [
            ...triggerEvents,
            {
                type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_DECLARED,
                payload: {
                    ownerId: event.payload.ownerId,
                    attackerObjectId: event.payload.attackerObjectId,
                    attackProfileId: event.payload.attackProfileId,
                    ...(event.payload.attackName ? { attackName: event.payload.attackName } : {}),
                    targetPlayerId: event.payload.targetPlayerId,
                    targetObjectId: event.payload.targetObjectId,
                    targetZoneId: event.payload.targetZoneId,
                    diceResults: [],
                    strikeIndex: 0,
                    strikeCount: event.payload.strikeCount,
                    baseDamage: 0,
                    ...(event.payload.actionCost ? { actionCost: event.payload.actionCost } : {}),
                },
                sourceCommandType,
                timestamp,
            },
            {
                type: MAGE_WARS_EVENTS.ATTACK_MISSED,
                payload: {
                    attackerObjectId: event.payload.attackerObjectId,
                    targetPlayerId: event.payload.targetPlayerId,
                    targetObjectId: event.payload.targetObjectId,
                    sourceAbilityId: 'mw.attack.additional-mana-cost',
                },
                sourceCommandType,
                timestamp,
            },
        ];
    return resolutionEvents;
}
