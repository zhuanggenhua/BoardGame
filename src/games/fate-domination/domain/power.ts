import { isFateFieldAttack } from './battlefieldAttacks';
import type { AttackCardDefinition, FateDominationCore } from './types';
import {resolveFateAttack, fateSasakiTsubameAvailable} from './attackSelection';
import {fateDeploymentTerrain} from './deployment';
import { hasFateDefeat, normalizeFateRuleState, resolveFatePowerValue } from './mechanics';
import { fateSituationAttackBonus, fateEventBasePower, fateEventAttackBonus, fateEventTerrain, fateEnvironmentTotalBonus } from './environmentRules';

/** Authoritative single-card attack power after copy bonus, situation, events, and attack modifiers. */
export const calculateFateAttackCardPower = (
    core: FateDominationCore,
    playerId: string,
    definition: AttackCardDefinition & { bonusPower?: number },
): number => {
    const player = core.players[playerId];
    const location = player.locationId ? core.battlefield[player.locationId] : undefined;
    const events = location?.eventCards ?? [];
    const type = definition.type ?? '';
    // FAQ 313-318: events that alter basic power resolve before 心眼（真）;
    // situation and ordinary event bonuses follow the nullification.
    const eventAdjustedBase = fateEventBasePower(events, definition.basePower);
    const base = resolveFatePowerValue(core, eventAdjustedBase, {
        selector: 'attack',
        actorId: playerId,
        locationId: player.locationId ?? 'workshop',
        attackTypes: [definition.type ?? definition.name],
    }).value;
    return base + (definition.bonusPower ?? 0) + fateSituationAttackBonus(core.situation, type, player.locationId) + fateEventAttackBonus(events, type, base);
};

export const calculateFatePowerBreakdown = (core: FateDominationCore, playerId: string, cardIds: string[]) => {
    const player = core.players[playerId];
    const copies = normalizeFateRuleState(core.ruleState).copies;
    const selected = [...new Set([...cardIds, ...player.activeSkills])]
        .filter(id => !(player.faceDownAttackIds ?? []).includes(id) && !(player.selectedFaceDownIds ?? []).includes(id))
        .map(id => resolveFateAttack(player, id, copies)?.definition).filter(Boolean);
    const fieldCards = core.battlefieldAttacks?.filter(card => card.playerId === playerId && card.locationId === player.locationId) ?? [];
    for (const card of fieldCards) {
        const definition = resolveFateAttack(player, card.skillId, copies)?.definition;
        if (definition && isFateFieldAttack(card.skillId)) selected.push({ ...definition, type: definition.type?.replace('/宝具', '') });
    }
    const attackTypes = selected.map((card) => card!.type ?? card!.name);
    const location = player.locationId ? core.battlefield[player.locationId] : undefined;
    const events = location?.eventCards ?? [];
    const basePowers = selected.map((card) => calculateFateAttackCardPower(core, playerId, card!));
    const collapseBonus = player.collapseDraw?.attack && [...cardIds, ...player.activeSkills].includes(player.collapseDraw.id)
        && !(player.faceDownAttackIds ?? []).includes(player.collapseDraw.id)
        && !(player.selectedFaceDownIds ?? []).includes(player.collapseDraw.id) ? 3 : 0;
    const base = basePowers.reduce((sum, power) => sum + power, 0) + collapseBonus;
    const terrain = player.locationId
        ? resolveFatePowerValue(core, fateEventTerrain(events, fateDeploymentTerrain(player)), {
            selector: 'terrain',
            actorId: playerId,
            locationId: player.locationId,
        }).value
        : 0;
    const nemesis = player.masterId === 'm_kariya' && player.nemesisPlayerId && (player.locationId === 'miyama' || player.locationId === 'shinto')
        && core.battlefield[player.locationId].playerIds.includes(player.nemesisPlayerId)
        && !core.players[player.nemesisPlayerId]?.eliminated && !hasFateDefeat(core,player.nemesisPlayerId) ? -2 : 0;
    const swordBorrower = core.tokiomiItems?.[playerId]?.['mercury-sword'];
    const swordPenalty = swordBorrower && swordBorrower !== playerId && (player.locationId === 'miyama' || player.locationId === 'shinto')
        && core.battlefield[player.locationId].playerIds.includes(swordBorrower) && !core.players[swordBorrower]?.eliminated ? -2 : 0;
    const tsubame = player.activeSkills.some(id => id.split(':')[0] === 'sc_sasaki_3') && fateSasakiTsubameAvailable(core, playerId) ? 3 : 0;
    const environment = fateEnvironmentTotalBonus(core, playerId, attackTypes) + nemesis + swordPenalty + tsubame - 2 * (player.burnMarkers ?? 0);
    const subtotal = base + terrain + environment;
    const total = player.locationId
        ? resolveFatePowerValue(core, subtotal, { selector: 'total', actorId: playerId, locationId: player.locationId, attackTypes }).value
        : subtotal;
    return { cards: base, terrain, environment, modifier: total - subtotal, total };
};

export const calculateFatePower = (core: FateDominationCore, playerId: string, cardIds: string[]) =>
    calculateFatePowerBreakdown(core, playerId, cardIds).total;
