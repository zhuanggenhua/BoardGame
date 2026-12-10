import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import type { MageWarsCore } from './types';
import type { MageWarsSpellRedirectResponseContext } from './responseResolution';
import { resolveMageWarsRedirectedSpellManaCost } from './spellCastRuntime';
import { resolveMageWarsEnchantmentRevealManaCost, resolveMageWarsEquipmentSpellCostReductionSource, resolveMageWarsSpellCost } from './spellRules';
import { reduceEvent } from './reducer';
import { MAGE_WARS_EVENTS } from './events';

/** 逆转结界的揭示费与被转向法术的施放费差额分别计算。 */
export function resolveMageWarsRedirectCosts(core: MageWarsCore, context: MageWarsSpellRedirectResponseContext) {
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
    const target = context.originalCaster.kind === 'arena-object' ? core.objects[context.originalCaster.objectId] : undefined;
    const targetCost = !cost.fixedCost && target ? resolveMageWarsRedirectedSpellManaCost(spell, target) : undefined;
    const redirectedManaCost = targetCost === undefined ? cost.manaCost : Math.max(0, targetCost - (cost.costReductionAmount ?? 0));
    return { revealCost, redirectedManaCost, manaDifference: Math.max(0, redirectedManaCost - context.originalManaCost),
        revealReduction, castReduction: cost.costReductionSourceObjectId && cost.costReductionSourceAbilityId
            ? { objectId: cost.costReductionSourceObjectId, abilityId: cost.costReductionSourceAbilityId } : undefined };
}
