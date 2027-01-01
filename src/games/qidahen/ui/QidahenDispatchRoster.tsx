import { playSound } from '../../../lib/audio/useGameAudio';
import { QIDAHEN_SOUNDS } from '../audio.config';
import { useTranslation } from 'react-i18next';
import { QidahenArmyBlock } from './QidahenArmyBlock';
import type { QidahenMapToken, QidahenPiece } from '../domain/types';
import { QIDAHEN_DISPATCH_QUANTITY_ANCHOR_ID, QIDAHEN_DISPATCH_ROSTER_ID } from './dispatchRosterAnchor';
import { buildDispatchGroups } from './dispatchGroupSelection';
import './campaignDecisions.css';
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
    const selectedIds = new Set(input.selectedPieceIds);
    const eligibleIds = new Set(input.dispatchEligiblePieceIds);
    const lineup = targeting ? [] : buildDispatchGroups(tokens, pieces, new Set(input.pieceIds), new Set(trainedIds));
    const selectedCount = selectedIds.size;
    const selectedNonArtillery = pieces.filter(piece => selectedIds.has(piece.id) && piece.troopKind !== 'artillery').length;
    const constraint = input.dispatchConstraint;
    const totalLimit = Math.min(input.dispatchLimit, constraint?.unitCap ?? input.dispatchLimit);
    const back = input.options.find(option => option.id === 'back');
    const targetName = targeting ? input.options.find(option => option.id === input.selectedRegionId)?.label : undefined;

    return (
        <section
            aria-labelledby="qidahen-dispatch-title"
            data-testid={QIDAHEN_DISPATCH_ROSTER_ID}
            data-tutorial-id={QIDAHEN_DISPATCH_ROSTER_ID}
            data-dispatch-step={input.step}
            className="qh-command-sheet qh-dispatch"
        >
            <header data-tutorial-id={targeting ? undefined : QIDAHEN_DISPATCH_QUANTITY_ANCHOR_ID}>
                <h2 id="qidahen-dispatch-title">
                    {regionName}{!targeting && input.dispatchTargetName ? ` → ${input.dispatchTargetName}` : ''}
                </h2>
                <p aria-live="polite">
                    {targeting ? t('board.turnChoice.dispatchChooseDestination') : constraint
                        ? `${constraint.friendly ? t('board.turnChoice.friendlyDispatch') : t('board.turnChoice.dispatchWidth', { boundary: constraint.boundaryLabel, width: constraint.battleWidth })} · ${selectedCount}/${totalLimit}`
                        : t('board.turnChoice.dispatchSelectionCount', { units: selectedCount, limit: totalLimit })}
                </p>
            </header>
            {targeting ? (
                <details className="qh-destination-picker">
                    <summary>{t('board.turnChoice.dispatchDestinations', { defaultValue: t('board.turnChoice.dispatchChooseDestination') })}</summary>
                    <div className="qh-destinations">
                        {input.options.filter(option => input.mapCandidateIds.includes(option.id)).map(option => (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={input.selectedRegionId === option.id}
                                disabled={option.disabled}
                                onClick={event => {
                                    event.currentTarget.closest('details')?.removeAttribute('open');
                                    input.toggle(option.id);
                                }}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>
                </details>
            ) : (
                <div className="qh-muster" data-testid="qidahen-dispatch-lineup">
                    {lineup.map(({ token, piece, pieceIds, trained }) => {
                        const selected = pieceIds.filter(id => selectedIds.has(id));
                        const count = selected.length;
                        const eligibleCount = pieceIds.filter(id => eligibleIds.has(id)).length;
                        const widthLimit = !constraint || constraint.friendly || piece.troopKind === 'artillery'
                            ? Infinity : constraint.battleWidth - selectedNonArtillery + count;
                        const limit = Math.max(0, Math.min(eligibleCount, totalLimit - selectedCount + count, widthLimit));
                        const recommended = pieceIds.some(id => recommendedIds?.includes(id));
                        const kind = t(`board.wheelRecruitTrain.${piece.troopKind}`);
                        const traits = [
                            piece.location === 'city' ? t('board.turnChoice.dispatchGarrison') : '',
                            trained ? t('board.turnChoice.dispatchTrained') : '',
                            constraint?.cavalryOnly && piece.troopKind !== 'cavalry' ? t('board.turnChoice.dispatchCavalryOnly') : '',
                        ].filter(Boolean).join(' · ');
                        const unit = token.imageSrc ? `${piece.label} · ${piece.level}${traits ? ` · ${traits}` : ''}` : t('board.map.armyBackAlt');
                        const adjust = (next: number) => {
                            if (!Number.isFinite(next)) return;
                            const quantity = Math.max(0, Math.min(limit, Math.floor(next)));
                            if (quantity === count) return;
                            input.setDispatchQuantity(pieceIds, quantity);
                            playSound(QIDAHEN_SOUNDS.place);
                        };
                        return (
                            <div
                                key={token.id}
                                className="qh-muster-unit"
                                data-testid={`qidahen-dispatch-unit-${pieceIds[0]}`}
                                data-piece-ids={pieceIds.join(' ')}
                                data-qidahen-dispatch-selected={count}
                                data-selected-piece-ids={selected.join(' ')}
                                data-qidahen-dispatch-recommended={recommended || undefined}
                            >
                                <button
                                    type="button"
                                    aria-label={unit}
                                    aria-pressed={count > 0}
                                    title={unit + ' · ' + count + '/' + limit}
                                    className="qh-muster-piece"
                                    disabled={limit === 0 && count === 0}
                                    onClick={() => adjust(count >= limit ? 0 : count + 1)}
                                >
                                    <QidahenArmyBlock
                                        faction={token.faction}
                                        kind={token.imageSrc ? piece.troopKind : 'standard'}
                                        level={token.imageSrc ? piece.level : undefined}
                                        imageSrc={token.imageSrc}
                                        rotation={token.rotationDeg}
                                        quantity={pieceIds.length}
                                        className="size-[62px]"
                                    />
                                    <span>
                                        {token.imageSrc ? kind : unit} <b>×{pieceIds.length}</b>
                                        {token.imageSrc && traits && <small>{traits}</small>}
                                    </span>
                                </button>
                                <div className="qh-quantity">
                                    <button type="button" aria-label={`${t('board.map.decreaseDispatch')} · ${unit}`}
                                        disabled={!count} onClick={() => adjust(count - 1)}>−</button>
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        max={limit}
                                        step={1}
                                        value={count}
                                        aria-label={t('board.turnChoice.dispatchQuantityLabel', { unit })}
                                        data-testid={`qidahen-dispatch-quantity-${pieceIds[0]}`}
                                        disabled={limit === 0}
                                        onFocus={event => event.currentTarget.select()}
                                        onChange={event => adjust(Number(event.currentTarget.value))}
                                    />
                                    <button type="button" aria-label={`${t('board.map.increaseDispatch')} · ${unit}`}
                                        disabled={count >= limit} onClick={() => adjust(count + 1)}>+</button>
                                    <input type="range" min={0} max={limit} step={1} value={count}
                                        aria-label={t('board.turnChoice.dispatchSliderLabel', { unit: token.imageSrc ? kind : unit })}
                                        disabled={limit === 0}
                                        onChange={event => adjust(event.currentTarget.valueAsNumber)} />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
            {!targeting && selectedCount > 0 && !input.troopsCanReach && (
                <p role="status">{t('board.turnChoice.dispatchUnreachable')}</p>
            )}
            <footer>
                {targeting && input.options.some(c=>c.id==='split-dispatch') && (
                    <button type="button" data-testid="qidahen-turn-option-split-dispatch" onClick={()=>input.choose('split-dispatch')}>{t('board.turnChoice.splitDispatch')}</button>
                )}
                {back && (
                    <button type="button" data-testid="qidahen-turn-option-back" data-tutorial-id="qidahen-turn-option-back"
                        disabled={back.disabled} onClick={() => input.choose(back.id)}>
                        {back.label}
                    </button>
                )}
                {(!targeting || targetName) && (
                    <button type="button" data-testid="qidahen-turn-confirm" data-tutorial-id="qidahen-turn-confirm"
                        className="qh-commit" disabled={!input.canConfirm} onClick={input.confirm}>
                        {targeting ? t('board.turnChoice.confirmDispatchTarget', { target: targetName })
                            : t('board.turnChoice.confirmDispatchRoute', { target: input.dispatchTargetName })}
                    </button>
                )}
            </footer>
        </section>
    );
}
