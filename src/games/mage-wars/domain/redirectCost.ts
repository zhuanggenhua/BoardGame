import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import type { MageWarsCore } from './types';
import type { MageWarsSpellRedirectResponseContext } from './responseResolution';
import { resolveMageWarsRedirectedSpellManaCost } from './spellCastRuntime';
import type { ArenaZoneId } from './ids';
import { areAdjacentZones, doesMageWarsWallBlockLineOfSight } from './utils';
import { isMageWarsForcePushSpell, isMageWarsTeleportSpell, isMageWarsUnmovableArenaObject,
    isMageWarsTargetInSpellRange, resolveMageWarsForcePushExtraManaCost, resolveMageWarsTeleportSpellManaCostForTargetZone,
    isMageWarsDissolveSpell, isMageWarsExplodeSpell, resolveMageWarsEnchantmentRevealManaCost, resolveMageWarsEquipmentSpellCostReductionSource, resolveMageWarsSpellCost } from './spellRules';
import { reduceEvent } from './reducer';
import { MAGE_WARS_EVENTS } from './events';

/** 逆转结界的揭示费与被转向法术的施放费差额分别计算。 */
export function resolveMageWarsRedirectCosts(core: MageWarsCore, context: MageWarsSpellRedirectResponseContext, equipmentId?: string, destination?: ArenaZoneId) {
    const response = core.objects[context.responseObjectId];
    const spell = getMageWarsSpellCardFromConfig(context.spellCardId);
    if (!response || !spell) return undefined;
    const revealCost = resolveMageWarsEnchantmentRevealManaCost(core, response);
    const responseSpell = getMageWarsSpellCardFromConfig(response.sourceSpellCardId);
    const revealReduction = responseSpell && resolveMageWarsEquipmentSpellCostReductionSource(core, response.ownerId, responseSpell, 'reveal');
    const afterReveal = revealReduction ? reduceEvent(core, {
        type: MAGE_WARS_EVENTS.SPELL_COST_REDUCTION_USED,
        payload: { sourceObjectId: revealReduction.objectId, sourceAbilityId: revealReduction.abilityId, roundNumber: core.turnNumber },
        timestamp: 0,
    }) : core;
    const cost = resolveMageWarsSpellCost(context.spellCardId, context.originalManaCost, {
        core: afterReveal, playerId: response.ownerId, allowEquipmentReduction: true, timing: 'cast',
    });
    if (revealCost === undefined || !cost) return undefined;
    const equipment = equipmentId ? core.objects[equipmentId] : undefined;
    if (equipmentId && (context.originalCaster.kind !== 'mage' || equipment?.kind !== 'equipment'
        || equipment.anchoredToPlayerId !== context.originalCaster.playerId)) return undefined;
    const target = equipment ?? (context.originalCaster.kind === 'arena-object' ? core.objects[context.originalCaster.objectId] : undefined);
    const targetCost = !cost.fixedCost && target ? resolveMageWarsRedirectedSpellManaCost(spell, target) : undefined;
    let redirectedManaCost = targetCost === undefined ? cost.manaCost : Math.max(0, targetCost - (cost.costReductionAmount ?? 0));
    if (destination) {
        const mage = context.originalCaster.kind === 'mage' ? core.players[context.originalCaster.playerId] : undefined;
        const origin = mage?.mageZoneId ?? target?.zoneId;
        if (!origin || equipment) return undefined;
        if (isMageWarsForcePushSpell(spell)) {
            if (mage?.restrainedByObjectId || (target && isMageWarsUnmovableArenaObject(target))
                || !areAdjacentZones(core, origin, destination)) return undefined;
            redirectedManaCost = cost.manaCost + resolveMageWarsForcePushExtraManaCost(core, origin, destination);
        } else if (isMageWarsTeleportSpell(spell)) {
            const controller = core.players[response.ownerId];
            const price = resolveMageWarsTeleportSpellManaCostForTargetZone(core, origin, destination);
            if (!price || !isMageWarsTargetInSpellRange(core, controller, spell, destination)
                || doesMageWarsWallBlockLineOfSight(core, controller.mageZoneId, destination)) return undefined;
            redirectedManaCost = Math.max(0, price.manaCost - (cost.costReductionAmount ?? 0));
        } else return undefined;
    }
    return { revealCost, redirectedManaCost, manaDifference: Math.max(0, redirectedManaCost - context.originalManaCost),
        revealReduction, castReduction: cost.costReductionSourceObjectId && cost.costReductionSourceAbilityId
            ? { objectId: cost.costReductionSourceObjectId, abilityId: cost.costReductionSourceAbilityId } : undefined };
}

export function redirectDestination(cardId: number) {
    const spell = getMageWarsSpellCardFromConfig(cardId);
    if (spell && isMageWarsForcePushSpell(spell)) return 'pushToZoneId';
    if (spell && isMageWarsTeleportSpell(spell)) return 'targetZoneId';
    return undefined;
}

export function redirectsEquipment(cardId: number): boolean {
    const spell = getMageWarsSpellCardFromConfig(cardId);
    return !!spell && (isMageWarsDissolveSpell(spell) || isMageWarsExplodeSpell(spell));
}
