import { useTranslation } from 'react-i18next';
import type { QidahenCore, QidahenPendingTargetAction } from '../domain/types';
import { getEffectivePendingDefenderTroops, getPendingActionDefenderForceSnapshot, resolvePendingBattleMode } from '../domain/battleState';
import { expandSpecialTroopStacksToCompatPieces } from '../domain/troopCompat';
import { QIDAHEN_REGION_BOUNDARY_TYPES } from './mapGraph';
import { QidahenBattleRoster } from './QidahenBattleRoster';
import { QIDAHEN_FACTION_MARKER_ASSET } from './factionSelectionCopy';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';

interface Props {
    pending: QidahenPendingTargetAction;
    selectedTroops: number | undefined;
    showSelectionHint: boolean;
    atLimit?: boolean;
    declaration?: Pick<QidahenCore, 'regions' | 'factions'>;
    battlefield?: Pick<QidahenCore, 'factions' | 'mapTokens' | 'regions' | 'pieces'>;
}

/** 只展示已投入的攻方和战场所属守方；没有把留守军当成参战军。 */
export function QidahenBattlePreparation({ pending, selectedTroops, showSelectionHint, atLimit, battlefield, declaration }: Props) {
    const { t } = useTranslation('game-qidahen');
    const declaring = pending.battleStep === 'defender-declaration';
    const boundary = QIDAHEN_REGION_BOUNDARY_TYPES.find(item => item.id === pending.attackBoundaryType);
    // 宣战时只比较公开数量。守城与出城尚未决定时不预设战场。
    if (declaring && declaration) {
        const region = declaration.regions.find(r => !r.isLogicalRegion && r.id === pending.targetRuntimeRegionId);
        if (region) {
            const mode = resolvePendingBattleMode(pending, region, {
                defenderSortieBattle: Boolean(pending.defenderDeclaration?.defenderSortieBattle),
                defenderHoldCity: Boolean(pending.defenderDeclaration?.defenderHoldCity),
            });
            const side = (id: typeof pending.defenderFactionId, name: string | null, count: number, role: 'attacker' | 'defender') =>
                <div data-testid={'qidahen-declare-' + role}>
                    {id !== 'neutral' && <OptimizedImage src={QIDAHEN_FACTION_MARKER_ASSET[id]} alt=""
                        className="size-8 object-contain [clip-path:circle(48%)]" placeholder={false} />}
                    <span><small>{id === 'neutral' ? pending.defenderLabel : declaration.factions[id].name} {t(`board.battleRoll.${role}`)}</small>
                        {name} <b>{count}</b></span>
                </div>;
            return <section className="qh-compare-forces" data-testid="qidahen-battle-preparation">
                {side(pending.attackerFactionId, pending.sourceRegionName, pending.committedTroops, 'attacker')}
                <span title={t('board.actions.pendingTarget.battleWidthTitle')}>{boundary?.label} {pending.battleWidth}<br/>⟶</span>
                {side(pending.defenderFactionId, pending.targetRegionName, getEffectivePendingDefenderTroops(region,pending,mode), 'defender')}
            </section>;
        }
    }
    const committed = pending.forceCommitments?.flatMap(force => force.selectedSpecialPieceIds ?? []) ?? [];
    const target = battlefield?.regions.find(region => !region.isLogicalRegion && region.id === pending.targetRuntimeRegionId);
    const defending = target && battlefield ? expandSpecialTroopStacksToCompatPieces(getPendingActionDefenderForceSnapshot(target, pending,
        resolvePendingBattleMode(pending, target, { defenderSortieBattle: Boolean(pending.defenderDeclaration?.defenderSortieBattle),
            defenderHoldCity: Boolean(pending.defenderDeclaration?.defenderHoldCity) })).specialTroops) : [];
    const participants = new Set([...committed, ...defending.map(piece => piece.id)]);
    const tokens = battlefield?.mapTokens.filter(token =>
        token.type === 'army' && token.pieceId && participants.has(token.pieceId) && token.imageSrc);
    const disclosed = new Set(tokens?.map(token => token.pieceId));
    const levels = new Map(battlefield?.pieces
        .filter(piece => disclosed.has(piece.id))
        .map(piece => [piece.id, piece.level] as const));
    return (
        <section data-testid="qidahen-battle-preparation" className="qh-preparation">
            <div className="qh-battle-heading">
                <span>{pending.sourceRegionName}</span>
                <span aria-hidden="true" className="text-[#c5a060]">→</span>
                <span>{pending.targetRegionName}</span>
                <small title={t('board.actions.pendingTarget.battleWidthTitle')}>
                    {boundary?.label} {t('board.actions.pendingTarget.battleWidthTitle')} {pending.battleWidth}
                </small>
            </div>
            {battlefield && tokens ? <div className="grid grid-cols-2 gap-3 pt-1">
                {(['attacker', 'defender'] as const).map(side => {
                    const factionId = side === 'attacker' ? pending.attackerFactionId : pending.defenderFactionId;
                    const ids = new Set(side === 'attacker' ? committed : defending.map(piece => piece.id));
                    return <div key={side} className="min-w-0">
                        <div className="flex items-center justify-center gap-1.5 text-sm font-bold text-[#f3e1b9]">
                            {factionId !== 'neutral' ? <OptimizedImage src={QIDAHEN_FACTION_MARKER_ASSET[factionId]} alt=""
                                className="size-5 object-contain [clip-path:circle(48%)]" placeholder={false} /> : null}
                            {t('board.battleRoll.sideOwner', { faction: factionId === 'neutral' ? pending.defenderLabel : battlefield.factions[factionId].name, role: t(`board.battleRoll.${side}`) })}
                        </div>
                        <QidahenBattleRoster side={side} levels={levels} tokens={tokens.filter(token => ids.has(token.pieceId!))} />
                    </div>;
                })}
            </div> : null}
            {!battlefield && declaring ? <span className="sr-only">{t('board.battleRoll.defender')} {pending.defenderLabel}</span>
                : !battlefield ? <div data-testid="qidahen-battle-committed-count">
                    {selectedTroops == null ? t('board.actions.pendingTarget.chooseTroops')
                        : t('board.actions.pendingTarget.selectedTroopsTitle') + ' ' + selectedTroops + ' · ' + t('board.actions.pendingTarget.sourceAvailable', { count: pending.sourceAvailableTroops })}
                </div> : null}
            {showSelectionHint && !declaring ? <div className="text-[14px] leading-5 text-[#f3d1a5]" data-testid="qidahen-pending-committed-troops">
                {atLimit ? t('board.actions.pendingTarget.atLimit') : t('board.actions.pendingTarget.selectSourceTroops', { region: pending.sourceRegionName })}
            </div> : null}
            {pending.tacticModifiers?.length ? (
                <div className="flex flex-wrap gap-2">
                    {pending.tacticModifiers.map(modifier => (
                        <span key={modifier.id} className="py-1 text-sm text-[#ffe9b2]">
                            {modifier.label}{modifier.levelBonus !== 0 ? ` · ${t('board.actions.pendingTarget.tacticLevelBonus', { troop: t(`board.wheelRecruitTrain.${modifier.troopKind}`), bonus: modifier.levelBonus > 0 ? `+${modifier.levelBonus}` : modifier.levelBonus })}` : ''}
                        </span>
                    ))}
                </div>
            ) : null}
        </section>
    );
}
