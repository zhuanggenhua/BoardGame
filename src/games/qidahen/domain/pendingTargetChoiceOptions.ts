import { getPendingActionSourceForceSnapshot } from './battleState';
import { hasCityDefense, getPassChoices, shelterChoices } from './passDefense';
import { marriagePieces } from './marriageDecision';
import { getPlunderOpponentDeck } from './plunderDeck';
import type { QidahenPendingTargetChoiceValue } from './interactionContracts';
import {
    isQidahenCityRuntimeRegion,
    isQidahenKoreaRuntimeRegionId,
} from './regionConfig';
import { countCompatTroopsByKind, expandSpecialTroopStacksToCompatPieces } from './troopCompat';
import {
    buildPendingTargetAttackerCavalryPlunderChoiceValue,
    buildPendingTargetDefenderCavalryEvasionChoiceValue,
    buildPendingTargetDefenderHoldCityChoiceValue,
    buildPendingTargetDefenderSortieChoiceValue,
    buildPendingTargetRearGuardChoiceValue,
    buildPendingTargetRoutChoiceValue,
} from './pendingTargetChoicePayload';
import { getCavalryEvasionDestinations } from './pendingBattleCombatSupport';
import type { QidahenCore, QidahenPlunderSource } from './types';

interface QidahenPendingTargetChoiceOption {
    id: string;
    label: string;
    labelKey?: string;
    labelParams?: Record<string, string | number>;
    value: QidahenPendingTargetChoiceValue;
}

const isPendingTargetCavalryChoiceAction = (
    pending: QidahenCore['pendingTargetAction'],
): pending is NonNullable<QidahenCore['pendingTargetAction']> => (
    pending != null
    && (
        pending.actionId === 'raid'
        || pending.actionId === 'wheel-dispatch'
        || pending.actionId === 'drive-tiger'
    )
);

const getDefenderCavalryEvasionRetreatChoices = (
    core: QidahenCore,
    pending: QidahenCore['pendingTargetAction'],
): Array<{ id: string; name: string }> => {
    if (!isPendingTargetCavalryChoiceAction(pending) || pending.defenderFactionId === 'neutral') {
        return [];
    }
    if (hasCityDefense(core, pending.targetRuntimeRegionId)) {
        return [];
    }
    const targetRegion = core.regions.find((region) => !region.isLogicalRegion && region.id === pending.targetRuntimeRegionId);
    if (!targetRegion || countCompatTroopsByKind(targetRegion.specialTroops, 'cavalry') <= 0) {
        return [];
    }
    return getCavalryEvasionDestinations(core, targetRegion, pending.defenderFactionId)
        .map((region) => ({ id: region.id, name: region.name }));
};

export const canUseAttackerCavalryPlunder = (
    core: QidahenCore,
    pending: QidahenCore['pendingTargetAction'],
): boolean => {
    if (!isPendingTargetCavalryChoiceAction(pending) || pending.waterRaid || !pending.sourceRegionId) {
        return false;
    }
    if (
        hasCityDefense(core, pending.targetRuntimeRegionId)
        || isQidahenKoreaRuntimeRegionId(pending.targetRuntimeRegionId)
    ) {
        return false;
    }
    const targetRegion = core.regions.find((region) => !region.isLogicalRegion && region.id === pending.targetRuntimeRegionId);
    if (!targetRegion || targetRegion.population <= 0) {
        return false;
    }
    if (pending.movementProfileId === 'infantry' || pending.movementProfileId === 'dispatch-infantry') {
        return false;
    }
    const sourceRegion = getPendingActionSourceForceSnapshot(core, pending);
    if (!sourceRegion) {
        return false;
    }
    const exact = pending.forceCommitments?.filter(force => force.selectedSpecialPieceIds?.length);
    if (exact?.length) return exact.some(force => {
        const region = exact.length === 1 && pending.forceCommitments?.length === 1 ? sourceRegion
            : getPendingActionSourceForceSnapshot(core, { ...pending, sourceRegionId: force.sourceRegionId, attackerPositionRegionId: force.sourceRegionId, forceCommitments: [force] });
        return region && expandSpecialTroopStacksToCompatPieces(region.specialTroops)
            .some(piece => piece.troopKind === 'cavalry' && force.selectedSpecialPieceIds!.includes(piece.id));
    });
    const cavalryCount = countCompatTroopsByKind(sourceRegion.specialTroops, 'cavalry');
    return Math.min(cavalryCount, pending.committedTroops) > 0;
};

const canUseAttackerCavalryPlunderDefenderDeck = (
    core: QidahenCore,
    pending: QidahenCore['pendingTargetAction'],
): boolean => (
    isPendingTargetCavalryChoiceAction(pending)
    && canUseAttackerCavalryPlunder(core, pending)
    && getPlunderOpponentDeck(core, pending.targetRuntimeRegionId, pending.defenderFactionId, pending.attackerFactionId) !== null
);

const buildPendingTargetCavalryPlunderChoiceOption = (
    id: string,
    label: string,
    labelKey: string,
    source: QidahenPlunderSource,
): QidahenPendingTargetChoiceOption => ({
    id,
    label,
    labelKey,
    value: buildPendingTargetAttackerCavalryPlunderChoiceValue(source),
});

const canUseCityDefenderChoice = (
    pending: QidahenCore['pendingTargetAction'],
): boolean => (
    isPendingTargetCavalryChoiceAction(pending)
    && pending.defenderFactionId !== 'neutral'
    && isQidahenCityRuntimeRegion(pending.targetRuntimeRegionId)
    // 突袭在宣告前就按城防预填了 city。能否守城取决于宣告阶段及守方所在位置。
    && pending.battleStep === 'defender-declaration'
    && pending.targetKind !== 'siege-attacker'
);

export const buildPendingTargetChoiceOptions = (
    core: QidahenCore,
    pending: QidahenCore['pendingTargetAction'],
): QidahenPendingTargetChoiceOption[] => {
    if (!pending) {
        return [];
    }

    if (pending.tacticWindow?.phase === 'commit') {
        return [{ id: 'tactic-pass', label: '不出战术牌', labelKey: 'battle.pendingTargetChoice.tacticPass', value: { choiceId: 'tactic-pass' } }];
    }
    if (pending.tacticWindow?.phase === 'reveal') {
        return [
            { id: 'tactic-reveal', label: '翻开生效', labelKey: 'battle.pendingTargetChoice.tacticReveal', value: { choiceId: 'tactic-reveal' } },
            { id: 'tactic-conceal', label: '不翻 · 战后弃置', labelKey: 'battle.pendingTargetChoice.tacticConceal', value: { choiceId: 'tactic-conceal' } },
        ];
    }
    if (pending.damageChoice) {
        const kinds = { infantry:'步兵', cavalry:'骑兵', artillery:'炮兵' };
        return pending.damageChoice.candidates.map((unit, i) => ({
            id: 'absorb-' + i, label: kinds[unit.troopKind] + ' ' + unit.level + '级 · 防御' + unit.defense,
            labelKey: `battle.pendingTargetChoice.absorb.${unit.troopKind}`,
            labelParams: { level: unit.level, defense: unit.defense },
            value: { choiceId: 'absorb-' + i, casualtyPieceId: unit.pieceId },
        }));
    }
    if (pending.actionId === 'marriage-subjugation' && pending.defenderFactionId !== 'neutral') {
        const cost = pending.defenderPayCost ?? 0;
        if (core.factions[pending.defenderFactionId].handCount >= cost) {
            return [{ id: 'marriage-pay', label: cost ? '支付手牌' : '免付', labelKey: cost ? 'battle.pendingTargetChoice.marriagePay' : 'battle.pendingTargetChoice.marriageFree', value: { choiceId: 'marriage-pay' } }];
        }
        const pieces = marriagePieces(core, pending);
        if (!pieces.length) return [{ id: 'marriage-yield', label: '转移控制权', labelKey: 'battle.pendingTargetChoice.marriageYield', value: { choiceId: 'marriage-yield' } }];
        return pieces.map((piece, index) => ({
            id: 'marriage-convert-' + index,
            label: '转降 ' + piece.label + ' · ' + piece.level + '级',
            labelKey: 'battle.pendingTargetChoice.marriageConvert',
            labelParams: { unit: piece.label, level: piece.level },
            value: { choiceId: 'marriage-convert-' + index, marriagePieceId: piece.id },
        }));
    }

    const retreatOptions: QidahenPendingTargetChoiceOption[] = [
        {
            id: 'rear-guard',
            label: '断后',
            labelKey: 'battle.pendingTargetChoice.rearGuard',
            value: buildPendingTargetRearGuardChoiceValue(),
        },
        {
            id: 'rout',
            label: '溃退',
            labelKey: 'battle.pendingTargetChoice.rout',
            value: buildPendingTargetRoutChoiceValue(),
        },
    ];

    if (pending.battleStep === 'retreat') return retreatOptions;
    const defenderDeclaration = pending.battleStep === 'defender-declaration';
    const options: QidahenPendingTargetChoiceOption[] = [{
        id: defenderDeclaration ? 'defender-fight' : 'fight',
        label: defenderDeclaration ? '应战' : '开始战斗',
        labelKey: defenderDeclaration ? 'battle.pendingTargetChoice.defenderFight' : 'battle.pendingTargetChoice.fight',
        value: { choiceId: defenderDeclaration ? 'defender-fight' : 'fight' },
    }];

    if (defenderDeclaration) {
        shelterChoices(core, pending).forEach(({key, label}, index) => {
            const id = 'pass-shelter-' + index;
            options.push({ id, label: '避入山海关 · ' + label, value: { choiceId: id, passShelter: key } });
        });
        getPassChoices(core, pending).forEach((pieces, passDefenseIndex) => {
            const id = 'pass-defense-' + passDefenseIndex;
            options.push({ id, label: '入关 · ' + pieces.map(p => p.label + p.level + '级').join('、'),
                value: { choiceId: id, passDefenseIndex } });
        });
    }
    if (defenderDeclaration && hasCityDefense(core, pending.targetRuntimeRegionId) && canUseCityDefenderChoice(pending)) {
        options.unshift(
            {
                id: 'defender-sortie',
                label: '出城野战',
                labelKey: 'battle.pendingTargetChoice.defenderSortie',
                value: buildPendingTargetDefenderSortieChoiceValue(),
            },
            {
                id: 'defender-hold-city',
                label: '守城避战',
                labelKey: 'battle.pendingTargetChoice.defenderHoldCity',
                value: buildPendingTargetDefenderHoldCityChoiceValue(),
            },
        );
    }

    if (!defenderDeclaration && canUseAttackerCavalryPlunder(core, pending)) {
        options.unshift(buildPendingTargetCavalryPlunderChoiceOption(
            'cavalry-plunder-attacker',
            '骑兵劫掠己方牌堆',
            'battle.pendingTargetChoice.cavalryPlunderAttacker',
            'attacker',
        ));
        if (canUseAttackerCavalryPlunderDefenderDeck(core, pending)) {
            options.unshift(buildPendingTargetCavalryPlunderChoiceOption(
                'cavalry-plunder-defender',
                '骑兵劫掠守方牌堆',
                'battle.pendingTargetChoice.cavalryPlunderDefender',
                'defender',
            ));
        }
    }

    for (const choice of defenderDeclaration ? getDefenderCavalryEvasionRetreatChoices(core, pending) : []) {
        options.unshift({
            id: `cavalry-evasion:${choice.id}`,
            label: `骑兵避战至${choice.name}`,
            value: buildPendingTargetDefenderCavalryEvasionChoiceValue(choice.id),
        });
    }

    return options;
};
