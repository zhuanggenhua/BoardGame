import { isFateFieldAttack } from './battlefieldAttacks';
import type { AttackCardDefinition, FateDominationCore } from './types';
import {resolveFateAttack} from './attackSelection';
import {fateDeploymentTerrain} from './deployment';
import { normalizeFateRuleState, resolveFatePowerValue } from './mechanics';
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
    const base = fateEventBasePower(events, definition.basePower);
    const type = definition.type ?? '';
    const value = base + (definition.bonusPower ?? 0) + fateSituationAttackBonus(core.situation, type, player.locationId) + fateEventAttackBonus(events, type, base);
    return resolveFatePowerValue(core, value, {
        selector: 'attack',
        actorId: playerId,
        locationId: player.locationId ?? 'workshop',
        attackTypes: [definition.type ?? definition.name],
    }).value;
};

export const calculateFatePower = (core: FateDominationCore, playerId: string, cardIds: string[]) => {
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
    const base = basePowers.reduce((sum, power) => sum + power, 0);
    const terrain = player.locationId
        ? resolveFatePowerValue(core, fateEventTerrain(events, fateDeploymentTerrain(player)), {
            selector: 'terrain',
            actorId: playerId,
            locationId: player.locationId,
        }).value
        : 0;
    const total = base + terrain + fateEnvironmentTotalBonus(core, playerId, attackTypes);
    return player.locationId
        ? resolveFatePowerValue(core, total, { selector: 'total', actorId: playerId, locationId: player.locationId, attackTypes }).value
        : total;
};
