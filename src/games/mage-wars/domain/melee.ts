import type { PlayerId } from '../../../engine/types';
import { MAGE_WARS_EVENTS } from './events';
import type { MageWarsArenaObjectState, MageWarsCore, MageWarsEvent, MageWarsPlayerState } from './types';
import {
    isMageWarsIncapacitated, resolveMageWarsObjectCounterstrikeEligibility, resolveMageWarsAttachedVisibleEnchantmentTraitSources,
    resolveMageWarsObjectEffectiveLife, type MageWarsObjectAttackProfile,
} from './spellRules';

type MeleeTarget = { targetPlayerId?: PlayerId; targetObjectId?: string };
type Combatant = MageWarsArenaObjectState | MageWarsPlayerState;

export function mageMeleeProfile(mage: MageWarsPlayerState): MageWarsObjectAttackProfile {
    return {
        id: 'mage-basic-melee', index: 0, actionKind: 'quick', rangeKind: 'melee',
        diceCount: mage.baseMeleeDice, pierce: 0, strikeCount: 1, damageTypes: [], line: '',
    };
}

export function createGuardRemoval(
    core: MageWarsCore,
    sourceCommandType: string,
    target: MeleeTarget,
    rangeKind: 'melee' | 'ranged',
    timestamp: number,
): MageWarsEvent | undefined {
    if (rangeKind !== 'melee') return undefined;
    if (target.targetPlayerId !== undefined) {
        const mage = core.players[target.targetPlayerId];
        if (!mage?.guarding) return undefined;
        return {
            type: MAGE_WARS_EVENTS.GUARD_REMOVED,
            payload: { ownerId: mage.id, targetPlayerId: mage.id, sourceAbilityId: 'mw.guard.melee-attack' },
            sourceCommandType,
            timestamp,
        };
    }
    if (!target.targetObjectId) return undefined;

    const targetObject = core.objects[target.targetObjectId];
    if (!targetObject?.guarding) return undefined;

    return {
        type: MAGE_WARS_EVENTS.ARENA_OBJECT_ATTACK_GUARD_REMOVAL_AVAILABLE,
        payload: {
            ownerId: targetObject.ownerId,
            targetObjectId: targetObject.id,
            sourceAbilityId: 'mw.guard.melee-attack',
        },
        sourceCommandType,
        timestamp,
    };
}

// 规则书第 29–31 页。近战被回避仍有反击步骤，反击本身不能再次触发反击。
export function createCounterstrikeAvailableEvent(
    core: MageWarsCore,
    sourceCommandType: string,
    source: Combatant,
    target: MeleeTarget,
    incoming: MageWarsObjectAttackProfile,
    damage: number,
    timestamp: number,
): MageWarsEvent | undefined {
    if (incoming.rangeKind !== 'melee') return undefined;
    // 武器是攻击来源，实际承受反击的是持有它的法师。
    const attacker = 'kind' in source && source.kind === 'equipment' && source.anchoredToPlayerId
        ? core.players[source.anchoredToPlayerId] : source;
    const defender = target.targetPlayerId !== undefined
        ? core.players[target.targetPlayerId] : core.objects[target.targetObjectId!];
    if (!attacker || !defender || attacker.id === defender.id || isMageWarsIncapacitated(defender)) return undefined;
    const life = resolveMageWarsObjectEffectiveLife(core, defender);
    if (defender.damage + damage >= life) return undefined;
    const counterEnchant = 'kind' in defender ? undefined
        : resolveMageWarsAttachedVisibleEnchantmentTraitSources(core, defender, 'counterstrike')[0];
    const eligibility = 'kind' in defender
        ? resolveMageWarsObjectCounterstrikeEligibility(core, attacker, defender, incoming)
        : defender.guarding || counterEnchant ? {
            counterstrikeAttackProfile: mageMeleeProfile(defender),
            sourceAbilityId: defender.guarding ? 'mw.guard.counterstrike' : 'mw.trait.counterstrike',
            counterstrikeSourceObjectId: counterEnchant?.objectId,
        } : undefined;
    if (!eligibility) return undefined;
    return {
        type: MAGE_WARS_EVENTS.COUNTERSTRIKE_AVAILABLE,
        payload: {
            ownerId: 'kind' in defender ? defender.ownerId : defender.id,
            ...('kind' in attacker ? { attackerObjectId: attacker.id } : { attackerId: attacker.id }),
            ...('kind' in defender ? { defenderObjectId: defender.id } : { defenderId: defender.id }),
            incomingAttackProfileId: incoming.id,
            counterstrikeAttackProfileId: eligibility.counterstrikeAttackProfile.id,
            sourceAbilityId: eligibility.sourceAbilityId,
            ...(eligibility.counterstrikeSourceObjectId
                ? { counterstrikeSourceObjectId: eligibility.counterstrikeSourceObjectId } : {}),
        },
        sourceCommandType,
        timestamp,
    };
}
