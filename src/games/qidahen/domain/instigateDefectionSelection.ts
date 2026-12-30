import { buildCommittedBattleUnits, buildCommittedBattleUnitsFromForceCommitments } from './battleRollMath';
import { getPendingActionSourceForceSnapshot } from './battleState';
import { discardQidahenHandCards } from './handCardState';
import {
    getEffectivePendingDefenderTroops,
    getPendingActionDefenderForceSnapshot,
} from './battleState';
import {
    expandSpecialTroopStacksToCompatPieces,
    getSpecialTroopCount,
} from './troopCompat';
import { getQidahenTroopKindLabel } from './troopStacks';
import type {
    QidahenCore,
    QidahenInstigateDefectionSelection,
} from './types';

export const QIDAHEN_INSTIGATE_DEFECTION_ALT_CARD_DEF_ID = 'qidahen-atlas05-1629-instigate-defection-alt' as const;

export function isDefectionCard(id?: string | null) {
    return id === QIDAHEN_INSTIGATE_DEFECTION_ALT_CARD_DEF_ID || id === 'qidahen-atlas05-1604-instigate-defection-insider'
        || id === 'qidahen-atlas05-1611-instigate-defection';
}

export const buildQidahenInstigateDefectionSelection = (
    state: QidahenCore,
    cardId: string,
): QidahenInstigateDefectionSelection | null => {
    const pending = state.pendingTargetAction;
    if (!pending || pending.defenderFactionId === 'neutral') {
        return null;
    }
    const card = state.handCards.find((candidate) => (
        candidate.id === cardId
        && isDefectionCard(candidate.cardDefId)
        && (candidate.faction === pending.attackerFactionId || candidate.faction === pending.defenderFactionId)
        && candidate.cardKind === 'tactic'
        && candidate.status !== 'disabled'
    ));
    const targetRegion = state.regions.find((region) => (
        !region.isLogicalRegion
        && region.id === pending.targetRuntimeRegionId
    ));
    if (!card || !targetRegion) {
        return null;
    }

    const mode = pending.battleMode ?? 'field';
    const defenderForce = getPendingActionDefenderForceSnapshot(targetRegion, pending, mode);
    const effectiveDefenderTroops = getEffectivePendingDefenderTroops(targetRegion, pending, mode);
    const defenderPressure = Math.max(1, Math.min(effectiveDefenderTroops, pending.battleWidth));
    const specialPieces = expandSpecialTroopStacksToCompatPieces(defenderForce.specialTroops);
    const genericTroopCount = Math.max(
        0,
        defenderForce.troops - getSpecialTroopCount({ specialTroops: defenderForce.specialTroops }),
    );
    const artilleryPieces = specialPieces.filter((piece) => piece.troopKind === 'artillery');
    const nonArtilleryParticipants = [
        ...specialPieces
            .filter((piece) => piece.troopKind !== 'artillery')
            .map((piece) => ({ piece, level: piece.level })),
        ...Array.from({ length: genericTroopCount }, () => ({ piece: null, level: 2 })),
    ]
        .sort((left, right) => right.level - left.level)
        .slice(0, defenderPressure)
        .flatMap((entry) => entry.piece ? [entry.piece] : []);
    const attacking = card.faction === pending.attackerFactionId;
    const source = getPendingActionSourceForceSnapshot(state,pending);
    const committed = !attacking && source ? (pending.forceCommitments?.length
        ? buildCommittedBattleUnitsFromForceCommitments(state,pending,pending.battleWidth)
        : buildCommittedBattleUnits(source,pending.committedTroops,pending.battleWidth,pending.movementProfileId)) : [];
    const participatingIds = new Set(committed.flatMap(unit=>unit.pieceIds));
    const insider = attacking && mode === 'city' && card.faction === 'jin' && card.cardDefId === 'qidahen-atlas05-1604-instigate-defection-insider';
    const participatingSecondaryPieces = (attacking ? [...artilleryPieces,...nonArtilleryParticipants]
        : state.pieces.filter(piece=>participatingIds.has(piece.id)))
        .filter(piece=>insider || piece.troopClass === 'secondary' || piece.troopClass === 'auxiliary');
    const choices = participatingSecondaryPieces.map((piece) => {
        const token = state.mapTokens.find((candidate) => candidate.pieceId === piece.id);
        return {
            id: token?.id ?? piece.id,
            tokenId: token?.id ?? piece.id,
            pieceId: piece.id,
            troopKind: piece.troopKind,
            label: `${piece.label}（${getQidahenTroopKindLabel(piece.troopKind)} ${piece.level}级）`,
        };
    });
    if (choices.length === 0) {
        return null;
    }
    return {
        cardId,
        cardDefId: card.cardDefId!,
        factionId: card.faction,
        targetRuntimeRegionId: pending.targetRuntimeRegionId,
        targetRegionName: pending.targetRegionName,
        choices,
    };
};

export const resolveQidahenInstigateDefectionSelection = (
    state: QidahenCore,
    choiceId: string,
    timestamp: number,
): QidahenCore => {
    const selection = state.instigateDefectionSelection;
    const pending = state.pendingTargetAction;
    const choice = selection?.choices.find((candidate) => candidate.id === choiceId);
    const playedCard = selection
        ? state.handCards.find((card) => card.id === selection.cardId)
        : null;
    if (!selection || !pending || !choice || !playedCard) {
        return state;
    }
    const modifier = {
        id: `tactic-${timestamp}-${playedCard.id}`,
        sourceCardDefId: playedCard.cardDefId ?? null,
        label: playedCard.label,
        side: selection.factionId === pending.attackerFactionId ? 'attacker' as const : 'defender' as const,
        troopKind: choice.troopKind,
        levelBonus: 0,
        convertEnemyTroopCount: 1,
        targetPieceId: choice.pieceId,
    };
    return {
        ...state,
        pendingTargetAction: {
            ...pending,
            tacticModifiers: [...(pending.tacticModifiers ?? []), modifier],
            restriction: `${pending.restriction} · 策反：1 个敌方次级部队临时转阵`,
            resolutionHint: `${pending.resolutionHint} · 策反 ${choice.label} 转阵`,
        },
        instigateDefectionSelection: selection.following ?? null,
        ...discardQidahenHandCards(state, [selection.cardId]),
        lastSeasonSummary: {
            id: `summary-${timestamp}`,
            title: '战术牌',
            lines: [
                `${state.factions[selection.factionId].name} 打出战术牌「${playedCard.label}」。`,
                `${choice.label}本次战斗临时改为${state.factions[selection.factionId].name}阵营并立即参战，战后恢复原阵营。`,
            ],
        },
        actionLog: [
            ...state.actionLog,
            {
                id: `log-${timestamp}`,
                text: `${state.factions[selection.factionId].name} 打出「${playedCard.label}」，策反 ${choice.label} 参与本次战斗。`,
                timestamp,
            },
        ],
    };
};
