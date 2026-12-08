import { useTranslation } from 'react-i18next';
import { QidahenArmyBlock } from './QidahenArmyBlock';
import type { QidahenMapToken, QidahenPiece } from '../domain/types';
import { QIDAHEN_DISPATCH_QUANTITY_ANCHOR_ID, QIDAHEN_DISPATCH_ROSTER_ID } from './dispatchRosterAnchor';
import { buildDispatchGroups } from './dispatchGroupSelection';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';
import type { useQidahenTurnInput } from './useQidahenTurnInput';

type Props = {
    input: ReturnType<typeof useQidahenTurnInput>;
    regionName: string;
    tokens: readonly QidahenMapToken[];
    pieces: readonly QidahenPiece[];
    trainedIds: readonly string[];
    recommendedIds?: readonly string[];
};

export function QidahenDispatchRoster({ input, regionName, tokens, pieces, trainedIds, recommendedIds }: Props) {
    const { t } = useTranslation('game-qidahen');
    const targeting = input.step === 'dispatch-target';
    const visibleIds = new Set(targeting ? [] : input.pieceIds);
    const selectedIds = new Set(input.selectedPieceIds);
    const lineup = buildDispatchGroups(tokens, pieces, visibleIds, new Set(trainedIds));
    const selectedCount = selectedIds.size;
    const selectedNonArtillery = pieces.filter(piece => selectedIds.has(piece.id) && piece.troopKind !== 'artillery').length;
    const constraint = input.dispatchConstraint;
    const back = input.options.find(option => option.id === 'back');
    const targetName = targeting ? input.options.find(option => option.id === input.selectedRegionId)?.label : undefined;
    return <section aria-labelledby="qidahen-dispatch-title" data-testid={QIDAHEN_DISPATCH_ROSTER_ID} data-tutorial-id={QIDAHEN_DISPATCH_ROSTER_ID} data-dispatch-step={input.step}
        className="pointer-events-auto absolute right-[28px] top-[146px] z-[85] flex w-[412px] max-w-[38%] flex-col items-stretch gap-2.5 rounded-[8px] border px-4 py-3 text-[#fff3d6]"
        style={{
            borderColor: UI_STYLE.goldRimSoft,
            background: UI_SURFACE.ebonyDrawer,
            boxShadow: '0 12px 26px rgba(10,6,3,0.48), inset 0 1px 0 rgba(255,236,196,0.14)',
        }}>
        <div className="shrink-0 border-b pb-2" style={{ borderColor: 'rgba(197,160,96,0.28)' }} data-tutorial-id={targeting ? undefined : QIDAHEN_DISPATCH_QUANTITY_ANCHOR_ID}>
            <h2 id="qidahen-dispatch-title" className="text-[17px] font-black tracking-[0.02em] text-[#fff3d6]">{regionName}{!targeting && input.dispatchTargetName ? ` → ${input.dispatchTargetName}` : ''}</h2>
            <p aria-live="polite" className="mt-0.5 text-[13px] text-[#e6cf9f]">
                {targeting ? t('board.turnChoice.dispatchChooseDestination', { defaultValue: '选择目的地以查看路线限制' }) : constraint
                    ? `${constraint.friendly ? '友方调度' : `${constraint.boundaryLabel} · 宽度 ${constraint.battleWidth}（炮兵不占宽度）`} · ${selectedCount}/${Math.min(input.dispatchLimit, constraint.unitCap ?? input.dispatchLimit)}`
                    : t('board.turnChoice.dispatchSelectionCount', { units: selectedCount, limit: input.dispatchLimit })}
            </p>
        </div>
        {targeting ? <div className="grid max-h-[280px] gap-2 overflow-y-auto">{input.options.filter(option => input.mapCandidateIds.includes(option.id)).map(option =>
            <button key={option.id} type="button" aria-pressed={input.selectedRegionId === option.id} onClick={() => input.toggle(option.id)}
                className="rounded border px-3 py-2 text-left text-sm" style={{ borderColor: input.selectedRegionId === option.id ? UI_STYLE.cinnabarBright : UI_STYLE.goldRimSoft }}>
                {option.label}
            </button>)}</div> : null}
        {!targeting ?
        <div className={targeting ? 'flex min-w-0 gap-3 overflow-x-auto p-1' : 'grid max-h-[224px] w-full min-w-0 gap-1.5 overflow-y-auto p-0.5 [scrollbar-width:thin]'}
            data-testid={targeting ? 'qidahen-battle-roster-attacker' : 'qidahen-dispatch-lineup'}>
            {lineup.map(({ token, piece, pieceIds, trained }) => {
                const selected = targeting ? pieceIds : pieceIds.filter(id => selectedIds.has(id));
                const count = selected.length;
                const eligibleCount = pieceIds.filter(id => input.dispatchEligiblePieceIds.includes(id)).length;
                const totalLimit = Math.min(input.dispatchLimit, constraint?.unitCap ?? input.dispatchLimit);
                const widthLimit = !constraint || constraint.friendly || piece.troopKind === 'artillery' ? Infinity : constraint.battleWidth - selectedNonArtillery + count;
                const limit = Math.max(0, Math.min(eligibleCount, totalLimit - selectedCount + count, widthLimit));
                const recommended = !targeting && pieceIds.some(id => recommendedIds?.includes(id));
                const kind = t(`board.wheelRecruitTrain.${piece.troopKind}`);
                const traits = [
                    piece.location === 'city' ? t('board.turnChoice.dispatchGarrison') : '',
                    trained ? t('board.turnChoice.dispatchTrained') : '',
                    constraint?.cavalryOnly && piece.troopKind !== 'cavalry' ? t('board.turnChoice.dispatchCavalryOnly', { defaultValue: '该远程路线仅骑兵可达' }) : '',
                ].filter(Boolean).join(' · ');
                const quantityLabel = t('board.turnChoice.dispatchQuantityLabel', { unit: `${piece.label} · ${piece.level}${traits ? ` · ${traits}` : ''}` });
                const face = token.imageSrc ? <QidahenArmyBlock imageSrc={token.imageSrc}
                    rotation={token.rotationDeg} quantity={pieceIds.length} className={targeting ? 'size-12' : 'size-9'} /> : null;
                return <div key={token.id} data-testid={`qidahen-dispatch-unit-${pieceIds[0]}`} data-piece-ids={pieceIds.join(' ')}
                    data-qidahen-dispatch-selected={count}
                    data-selected-piece-ids={selected.join(' ')}
                    className={targeting ? 'flex w-14 shrink-0 flex-col items-center gap-1' : 'grid min-h-12 grid-cols-[minmax(88px,1fr)_minmax(45px,1fr)_80px] items-center gap-2 rounded-[5px] border px-2.5'}
                    style={targeting ? undefined : {
                        borderColor: count > 0 ? 'rgba(218,120,98,0.45)' : 'rgba(197,160,96,0.2)',
                        backgroundColor: count > 0 ? 'rgba(128,46,34,0.34)' : 'rgba(255,244,218,0.05)',
                        boxShadow: recommended ? 'inset 3px 0 #c5a060' : undefined,
                    }}
                    data-qidahen-dispatch-recommended={recommended ? 'true' : undefined}>
                    {targeting ? <>{face ?? kind}{count > 1 ? <span className="text-sm font-bold tabular-nums">×{count}</span> : null}</>
                        : <>
                            <div className="flex min-w-0 items-center gap-2.5" title={piece.label}>
                                {face}
                                <span className="min-w-0 text-sm font-semibold leading-tight text-[#fff3d6]">{kind}
                                    {traits ? <small className="block text-[#d8c196]">{traits}</small> : null}
                                </span>
                            </div>
                            <input type="range" min={0} max={limit} step={1} value={count} aria-label={t('board.turnChoice.dispatchSliderLabel', { unit: kind })}
                                className="w-full min-w-0 accent-[#c9523d] disabled:opacity-40" disabled={limit === 0}
                                onChange={event => input.setDispatchQuantity(pieceIds, event.currentTarget.valueAsNumber)} />
                            <div className="flex items-center justify-end gap-1.5 text-sm tabular-nums">
                                <input type="number" inputMode="numeric" min={0} max={limit} step={1} value={count} aria-label={quantityLabel}
                                    data-testid={`qidahen-dispatch-quantity-${pieceIds[0]}`}
                                    disabled={limit === 0}
                                    onFocus={event => event.currentTarget.select()}
                                    onChange={event => input.setDispatchQuantity(pieceIds, Number(event.currentTarget.value))}
                                    className="h-8 w-11 rounded border border-[#c5a060] bg-[#f8edd0] px-1 text-center font-bold text-[#2a1f15] [appearance:textfield] enabled:hover:border-[#ffe6a8] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#ffdfa0] disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none" />
                                <span className="text-[#e1c798]">/ {pieceIds.length}</span>
                            </div>
                        </>}
                </div>;
            })}
        </div> : null}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pt-0.5">
            {back ? <button type="button" data-testid="qidahen-turn-option-back" data-tutorial-id="qidahen-turn-option-back"
                disabled={back.disabled} onClick={() => input.choose(back.id)}
                className="min-h-10 rounded-[5px] border px-3 text-left text-sm font-bold transition hover:brightness-110 disabled:opacity-40"
                style={{
                    borderColor: UI_STYLE.goldRimSoft,
                    background: UI_SURFACE.ghostBronzeBtn,
                    color: UI_STYLE.mapIvory,
                }}>
                {back.label}
            </button> : null}
            {!targeting || targetName ? <button type="button" data-testid="qidahen-turn-confirm" data-tutorial-id="qidahen-turn-confirm"
                disabled={!input.canConfirm} onClick={input.confirm}
                className="min-h-11 flex-1 rounded-[5px] border px-4 font-black tracking-[0.02em] transition hover:brightness-110 active:translate-y-0.5 disabled:opacity-40"
                style={{
                    borderColor: UI_STYLE.cinnabarRim,
                    background: UI_SURFACE.cinnabarCta,
                    color: '#fff6e2',
                    boxShadow: '0 4px 12px rgba(10,5,2,0.38)',
                }}>
                {targeting ? t('board.turnChoice.confirmDispatchTarget', { target: targetName }) : t('board.turnChoice.confirmDispatchRoute', { target: input.dispatchTargetName, defaultValue: '确认出兵 · 前往{{target}}' })}
            </button> : null}
            {!targeting && selectedCount > 0 && !input.troopsCanReach ? <small role="status" className="max-w-36 text-[#ffe0ad]">
                {t('board.turnChoice.dispatchUnreachable')}
            </small> : null}
        </div>
    </section>;
}
