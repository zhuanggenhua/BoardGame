import { FATE_ATTACK_BY_ID, FATE_SERVANTS } from '../data';
import { canPayFateMana } from './mana';
import { canUseFateAbility, createFateCopyRecord, hasDirectDefeatProtection, hasFateDefeat, normalizeFateRuleState, type FateCopyRecord } from './mechanics';
import { fateAbilityUsageKey } from './abilitySource';
import { isFateResidualSkill } from './battlefieldAttacks';
import { fateNoblePhantasmsForbidden } from './environmentRules';
import type { AttackCardDefinition, FateDominationCore, PlayerState, SkillDefinition } from './types';

export interface FatePrintedCardEntry {
    id: string;
    name: string;
    assetPath: string;
    manaCost: number;
    basePower: number;
    type?: string;
    desc?: string;
    oncePerGame?: boolean;
    kind: 'hand' | 'skill';
}

export interface FateCopyCandidate {
    cardId: string;
    ownerId: string;
    definitionId: string;
    printed: FatePrintedCardEntry;
    selfControlled: boolean;
    originalCost: number;
    manaCost: number;
    bonusPower: number;
    affordable: boolean;
    sourceZone: 'active-attack' | 'active-skill' | 'revealed-skill' | 'battlefield' | 'forced-hand';
}

const isStrengthOrAgility = (type?: string): boolean =>
    Boolean(type?.split('/').some(token => token === '力量' || token === '迅捷' || token === '敏捷'));

export function resolveFatePrintedCard(definitionId: string): FatePrintedCardEntry | undefined {
    const baseId = definitionId.split(':')[0];
    const attack = FATE_ATTACK_BY_ID[baseId];
    if (attack) {
        return {
            id: attack.id,
            name: attack.name,
            assetPath: attack.assetPath,
            manaCost: attack.manaCost,
            basePower: attack.basePower,
            type: attack.type,
            desc: attack.desc,
            kind: 'hand',
        };
    }
    for (const servant of FATE_SERVANTS) {
        const index = servant.skillCards?.findIndex(skill => skill.id === baseId) ?? -1;
        if (index >= 0 && servant.skillCards) {
            const skill = servant.skillCards[index];
            return {
                id: skill.id,
                name: skill.name,
                assetPath: servant.skillAssetPaths[index],
                manaCost: Number(skill.cost ?? skill.req ?? 0),
                basePower: Number(skill.power ?? 0),
                type: skill.type,
                desc: skill.desc,
                oncePerGame: skill.oncePerGame === true || Boolean(skill.desc?.includes('每局游戏限一次')) || Boolean(skill.desc?.includes('一局游戏限一次')),
                kind: 'skill',
            };
        }
    }
    return undefined;
}

export function gloryReducedManaCost(originalCost: number): number {
    const base = Math.max(0, originalCost);
    return Math.min(Math.floor(base / 2), Math.max(0, base - 4));
}

export function activeCopyRecordFor(
    copies: readonly FateCopyRecord[] | undefined,
    cardId: string,
): FateCopyRecord | undefined {
    return copies?.find(record => record.proxyCardId === cardId);
}

export function hasLancelotPassiveNoExternalReveal(player: PlayerState): boolean {
    return player.skills.some(skill => skill.id.split(':')[0] === 'sc_lance_2');
}

function resolveCandidateDefinitionId(
    core: FateDominationCore,
    targetPlayer: PlayerState,
    cardId: string,
    skillDef?: SkillDefinition,
): string | undefined {
    const proxy = activeCopyRecordFor(normalizeFateRuleState(core.ruleState).copies, cardId);
    if (proxy) return proxy.printedDefinitionId;
    const handCard = targetPlayer.hand.find(card => card.id === cardId)
        ?? (targetPlayer.forcedRevealedHand ?? []).find(card => card.id === cardId);
    if (handCard) return handCard.definitionId;
    const skill = skillDef ?? targetPlayer.skills.find(item => item.id === cardId);
    if (skill) return skill.id.split(':')[0];
    return undefined;
}

function canActivateEndlessMartialArts(core: FateDominationCore, player: PlayerState, skillId: string): boolean {
    if (core.phase !== 'battle' || core.battleResolution) return false;
    if (!player.activeSkills.includes(skillId)) return false;
    if (player.usedAbilityIds.includes(skillId) || player.usedAbilityIds.includes(fateAbilityUsageKey(skillId, 'battle'))) return false;
    if (!canUseFateAbility(core, player.id, 'battle').valid) return false;
    if (player.locationId !== 'miyama' && player.locationId !== 'shinto') return false;
    if (!hasFateDefeat(core, player.id) || hasDirectDefeatProtection(core, player.id)) return true;
    const faceDown = new Set(player.faceDownAttackIds ?? []);
    return player.activeAttackIds.some(id => !faceDown.has(id)
        && player.hand.find(card => card.id === id)?.definitionId === 'cardluck');
}

function canActivateForSomeonesGlory(core: FateDominationCore, player: PlayerState, skillId: string): boolean {
    if (core.phase !== 'action' || core.battleResolution || core.currentPlayerId !== player.id) return false;
    if (player.masterId === 'm_zouken' ? !canPayFateMana(player, 4) : player.commandSpells < 1) return false;
    if (fateNoblePhantasmsForbidden(core.situation, player.masterId)) return false;
    if (!canUseFateAbility(core, player.id, 'action').valid) return false;
    const copyUsageKey = fateAbilityUsageKey(skillId, 'glory-copy');
    if (player.usedAbilityIds.includes(skillId) || player.usedAbilityIds.includes(copyUsageKey)) return false;
    return player.skills.some(skill => skill.id === skillId);
}

export function canTriggerFateCopySkill(core: FateDominationCore, playerId: string, skillId: string): boolean {
    const player = core.players[playerId];
    if (!player || player.eliminated) return false;
    const baseId = skillId.split(':')[0];
    if (baseId === 'sc_lance_1') {
        return canActivateEndlessMartialArts(core, player, skillId)
            && fateCopyCandidates(core, playerId, skillId).some(candidate => candidate.affordable);
    }
    if (baseId === 'sc_lance_3') {
        return canActivateForSomeonesGlory(core, player, skillId)
            && fateCopyCandidates(core, playerId, skillId).some(candidate => candidate.affordable);
    }
    return false;
}

export function fateCopyCandidates(
    core: FateDominationCore,
    playerId: string,
    skillId: string,
): FateCopyCandidate[] {
    const player = core.players[playerId];
    if (!player || player.eliminated) return [];
    const baseId = skillId.split(':')[0];
    const seen = new Set<string>();
    const results: FateCopyCandidate[] = [];

    const pushCandidate = (
        owner: PlayerState,
        cardId: string,
        definitionId: string,
        sourceZone: FateCopyCandidate['sourceZone'],
        oncePerGame = false,
    ) => {
        if (seen.has(cardId) || cardId === skillId) return;
        const printed = resolveFatePrintedCard(definitionId);
        if (!printed) return;
        const selfControlled = owner.id === playerId;
        if (baseId === 'sc_lance_1') {
            if (isFateResidualSkill(cardId) || isFateResidualSkill(definitionId)) return;
            if (!isStrengthOrAgility(printed.type)) return;
            seen.add(cardId);
            results.push({
                cardId,
                ownerId: owner.id,
                definitionId: printed.id,
                printed,
                selfControlled,
                originalCost: 0,
                manaCost: 0,
                bonusPower: selfControlled ? 3 : 0,
                affordable: true,
                sourceZone,
            });
            return;
        }
        if (baseId === 'sc_lance_3') {
            if (printed.id === 'sc_lance_3' || printed.type === '被动' || printed.oncePerGame || oncePerGame) return;
            seen.add(cardId);
            const originalCost = printed.manaCost;
            const manaCost = gloryReducedManaCost(originalCost);
            results.push({
                cardId,
                ownerId: owner.id,
                definitionId: printed.id,
                printed,
                selfControlled,
                originalCost,
                manaCost,
                bonusPower: 0,
                affordable: canPayFateMana(player, manaCost + (player.masterId === 'm_zouken' && skillId.split(':')[0] === 'sc_lance_3' ? 4 : 0)),
                sourceZone,
            });
        }
    };

    const copies = normalizeFateRuleState(core.ruleState).copies;
    const pushProjectedPublicCandidates = (candidateOwner: PlayerState, includeRevealed: boolean) => {
        const publicView = candidateOwner.publicView;
        if (!publicView) return;
        for (const card of publicView.playedCards) {
            if (card.definitionId === 'hidden') continue;
            const proxy = activeCopyRecordFor(copies, card.id);
            pushCandidate(candidateOwner, card.id, proxy?.printedDefinitionId ?? card.definitionId, 'active-attack');
        }
        for (const skill of publicView.playedSkills) {
            const proxy = activeCopyRecordFor(copies, skill.id);
            pushCandidate(candidateOwner, skill.id, proxy?.printedDefinitionId ?? skill.id.split(':')[0], 'active-skill');
        }
        if (!includeRevealed) return;
        for (const skill of publicView.skillCards) {
            if (!skill) continue;
            const proxy = activeCopyRecordFor(copies, skill.id);
            pushCandidate(candidateOwner, skill.id, proxy?.printedDefinitionId ?? skill.id.split(':')[0], 'revealed-skill');
        }
        for (const revealedCard of candidateOwner.forcedRevealedHand ?? []) {
            pushCandidate(candidateOwner, revealedCard.id, revealedCard.definitionId, 'forced-hand');
        }
    };

    if (baseId === 'sc_lance_1') {
        if (!canActivateEndlessMartialArts(core, player, skillId)) return [];
        const locationId = player.locationId;
        for (const id of core.playerIds) {
            const candidateOwner = core.players[id];
            if (!candidateOwner || candidateOwner.eliminated || candidateOwner.locationId !== locationId) continue;
            if (candidateOwner.publicView && candidateOwner.id !== playerId) {
                pushProjectedPublicCandidates(candidateOwner, false);
                continue;
            }
            const faceDown = new Set(candidateOwner.faceDownAttackIds ?? []);
            for (const cardId of candidateOwner.activeAttackIds) {
                if (faceDown.has(cardId)) continue;
                const defId = resolveCandidateDefinitionId(core, candidateOwner, cardId);
                if (defId) pushCandidate(candidateOwner, cardId, defId, 'active-attack');
            }
            for (const activeSkillId of candidateOwner.activeSkills) {
                const defId = resolveCandidateDefinitionId(core, candidateOwner, activeSkillId);
                if (defId) pushCandidate(candidateOwner, activeSkillId, defId, 'active-skill');
            }
        }
        return results;
    }

    if (baseId === 'sc_lance_3') {
        if (!canActivateForSomeonesGlory(core, player, skillId)) return [];
        for (const id of core.playerIds) {
            const candidateOwner = core.players[id];
            if (!candidateOwner || candidateOwner.eliminated) continue;
            if (candidateOwner.publicView && candidateOwner.id !== playerId) {
                pushProjectedPublicCandidates(candidateOwner, true);
                continue;
            }
            const faceDown = new Set(candidateOwner.faceDownAttackIds ?? []);
            for (const cardId of candidateOwner.activeAttackIds) {
                if (faceDown.has(cardId)) continue;
                const defId = resolveCandidateDefinitionId(core, candidateOwner, cardId);
                if (defId) pushCandidate(candidateOwner, cardId, defId, 'active-attack');
            }
            for (const activeSkillId of candidateOwner.activeSkills) {
                const skill = candidateOwner.skills.find(item => item.id === activeSkillId);
                const defId = resolveCandidateDefinitionId(core, candidateOwner, activeSkillId, skill);
                if (defId) pushCandidate(candidateOwner, activeSkillId, defId, 'active-skill', skill?.oncePerGame === true);
            }
            const revealedIds = candidateOwner.isRevealed
                ? candidateOwner.skills.map(skill => skill.id)
                : candidateOwner.revealedSkillIds;
            for (const revealedSkillId of revealedIds) {
                const skill = candidateOwner.skills.find(item => item.id === revealedSkillId);
                const defId = resolveCandidateDefinitionId(core, candidateOwner, revealedSkillId, skill);
                if (defId) pushCandidate(candidateOwner, revealedSkillId, defId, 'revealed-skill', skill?.oncePerGame === true);
            }
            for (const revealedCard of candidateOwner.forcedRevealedHand ?? []) {
                pushCandidate(candidateOwner, revealedCard.id, revealedCard.definitionId, 'forced-hand');
            }
        }
        for (const fieldCard of core.battlefieldAttacks ?? []) {
            const candidateOwner = core.players[fieldCard.playerId];
            if (!candidateOwner || candidateOwner.eliminated) continue;
            pushCandidate(candidateOwner, fieldCard.skillId, fieldCard.skillId.split(':')[0], 'battlefield');
        }
        return results;
    }

    return [];
}

export function buildFateCopyProxyRecord(
    core: FateDominationCore,
    playerId: string,
    skillId: string,
    candidate: FateCopyCandidate,
): FateCopyRecord {
    const baseId = skillId.split(':')[0];
    return createFateCopyRecord({
        id: `${playerId}:${skillId}:proxy`,
        sourceCardId: candidate.cardId,
        proxyCardId: skillId,
        printedDefinitionId: candidate.definitionId,
        copyMode: baseId === 'sc_lance_3' ? 'glory-copy' : 'battle-copy',
        bonusPower: candidate.bonusPower,
        manaSpent: candidate.manaCost,
        source: { sourceId: candidate.cardId, effectId: baseId },
        copierId: playerId,
        executorId: playerId,
        ownerId: candidate.ownerId,
        controllerId: playerId,
        holderId: playerId,
        sourceControllerId: candidate.ownerId,
        originEventId: `${playerId}:${skillId}:copy`,
        duration: 'round-end',
    });
}

export function copyRecordAttackDefinition(
    record: FateCopyRecord,
    fallbackId: string,
): (AttackCardDefinition & { bonusPower?: number }) | undefined {
    const printed = resolveFatePrintedCard(record.printedDefinitionId);
    if (!printed) return undefined;
    return {
        id: fallbackId,
        kind: printed.kind === 'hand' ? 'attack' : 'skill',
        name: printed.name,
        assetPath: printed.assetPath,
        manaCost: record.manaSpent ?? printed.manaCost,
        basePower: printed.basePower,
        bonusPower: record.bonusPower ?? 0,
        type: printed.type,
        desc: printed.desc,
        sourceStatus: 'verified',
    };
}
