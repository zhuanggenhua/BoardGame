import type { useQidahenTurnInput } from './useQidahenTurnInput';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import type { CardPreviewRef } from '../../../core/types';
import { getQidahenSetupCharacterPreview } from './setupCardPreviews';
import type { QidahenFactionId } from '../domain/types';
import { useTranslation } from 'react-i18next';
import { DecisionHeading, Envoy } from './CampaignDecision';

/** 纪年决策嵌入纪年区。地区选择统一在顶栏下确认，实体仍在地图或手牌选择。 */
export function QidahenTurnChoicePanel({ input, dock, inline = false, locale, onInspect }: {
    input: ReturnType<typeof useQidahenTurnInput>;
    dock: { right: number; bottom: number; width: number; maxHeight?: number };
    inline?: boolean;
    locale?: string;
    onInspect: (previewRef: CardPreviewRef, title: string) => void;
}) {
    const { t } = useTranslation('game-qidahen');
    if (!input.active || input.step === 'menu' || input.step === 'finish-hand' || input.step === 'dispatch-troops' || input.cardIds.length > 0) return null;
    const spatial = input.mapCandidateIds.length > 0 || input.pieceIds.length > 0;
    const buttonOptions = input.options.filter(option => !input.mapCandidateIds.includes(option.id) && !input.cardIds.includes(option.id) && !input.pieceIds.includes(option.id));
    const showConfirm = input.options.some(option => !input.isDirectChoice(option.id))
        && (!buttonOptions.some(option => input.isDirectChoice(option.id)) || input.selectedIds.length > 0);
    if (input.step === 'maintenance') {
        return <section className="qh-map-order qh-maintain" data-testid="qidahen-turn-choice" data-turn-step={input.step}>
            <strong>{input.title}</strong>
            {buttonOptions.map(o => <button type="button" key={o.id} data-testid={'qidahen-turn-option-'+o.id}
                data-tutorial-id={'qidahen-turn-option-'+o.id} data-guided={input.recommendedDecision === o.id || undefined}
                disabled={!input.canAct || o.disabled}
                onClick={() => input.choose(o.id)}>{o.label}</button>)}
        </section>;
    }
    if (input.diplomacy) {
        const { actor, history, preview } = input.diplomacy;
        const finish = buttonOptions.find(o => o.id === 'finish-diplomacy');
        return <section className="qh-decision qh-envoys" data-testid="qidahen-turn-choice" data-turn-step={input.step}>
            <div className="qh-audience">
                <Envoy faction={actor} />
                {preview && <span key={preview.name} aria-hidden="true" className="qh-emissary" />}
                <div className="qh-parties">
                    <b>{input.actorName}</b>
                    {preview && <b>{preview.name}</b>}
                </div>
            </div>
            <header><h2>{t('board.turnChoice.diplomacy')}</h2><small>{input.title.replace(/^外交（(.+)）$/, '$1')}</small></header>
            {history.length > 0 && <p data-testid="qidahen-diplomacy-history" role="status">✓ {history.join('　✓ ')}</p>}

            <div className="qh-relations" key={preview?.name} aria-label={preview?.name} aria-live="polite">{preview ? <>
                <div className="qh-treaty">
                    {preview.beforeImage && <OptimizedImage src={preview.beforeImage} alt="" />}
                    {preview.before}<i>⟶</i>
                    {preview.afterImage && <OptimizedImage src={preview.afterImage} alt="" />}
                    <b>{preview.after}</b>
                </div>
                {preview.losses > 0 && <em>{t('board.turnChoice.mercenaryLosses', { count: preview.losses })}</em>}
            </> : <p>{input.mapCandidateIds.length ? t('board.turnChoice.chooseDiplomacyRegion') : t('board.turnChoice.noDiplomacyRegions')}</p>}</div>
            <footer>
                {finish && <button type="button" data-testid="qidahen-turn-option-finish-diplomacy"
                    data-tutorial-id="qidahen-turn-option-finish-diplomacy" disabled={!input.canAct || finish.disabled}
                    onClick={() => input.choose(finish.id)}>{finish.label}</button>}
                <button type="button" data-testid="qidahen-turn-confirm" data-tutorial-id="qidahen-turn-confirm"
                    disabled={!input.canConfirm} onClick={input.confirm}>{t('board.turnChoice.sendEnvoys')}</button>
            </footer>
        </section>;
    }
    if (input.step === 'dispatch-source' && !input.selectedRegionId) return null;
    if (!inline && input.mapCandidateIds.length && !input.pieceIds.length && !buttonOptions.length) {
        const selected = input.options.filter(option => input.selectedIds.includes(option.id));
        const action = input.step === 'farm-target' ? t('board.turnChoice.militaryFarm') : input.step === 'hire-target' ? t('board.turnChoice.hire')
            : input.step === 'reclaim-targets' ? t('board.turnChoice.reclaim') : t('board.turnChoice.confirm');
        const destination = selected.map(option => option.label).join('、');
        const command = !selected.length && input.min === 0 ? t('board.turnChoice.skip') : action;
        return <section key={input.step} data-testid="qidahen-turn-choice" data-turn-step={input.step}
            className="qh-map-order" aria-label={input.title} data-multiple={input.max>1 || undefined}>
            {!selected.length && <strong>{input.title}</strong>}
            {input.max > 1 && !!selected.length && <span role="status" aria-label={destination}>{selected.length} / {input.max}</span>}
            {selected.length > 0 && <button type="button" onClick={input.clear} aria-label={t('board.turnChoice.clear')}>{t('board.turnChoice.clear')}</button>}
            {showConfirm && (selected.length > 0 || input.min === 0) && <button type="button" data-testid="qidahen-turn-confirm" data-tutorial-id="qidahen-turn-confirm"
                disabled={!input.canConfirm} onClick={input.confirm}
                aria-label={destination ? command + ' · ' + destination : command}>
                {command}
            </button>}
        </section>;
    }
    return <section key={input.step} className={`qh-choice qh-decision ${inline ? 'relative' : 'absolute'}`}
        data-testid="qidahen-turn-choice" data-turn-step={input.step}
        style={inline ? {width:'100%', maxHeight:660} : {
            right: dock.right, bottom: dock.bottom, width: dock.width, maxHeight: dock.maxHeight ?? 680,
        }}>
        <DecisionHeading kicker={input.actorName} title={input.title} />
        {input.pieceIds.length > 0 ? <p className="mt-1.5 text-[14px] text-[#e6cf9f]" data-testid="qidahen-turn-selected-count">{input.step === 'upkeep' ? t('board.turnChoice.selectedSupport', { cards: input.selectedCardIds.length, units: input.selectedPieceIds.length }) : t('board.turnChoice.selectedTroops', { units: input.selectedPieceIds.length })}</p> : null}
        {input.cardIds.length > 0 ? <p className="mt-1.5 text-[14px] text-[#e6cf9f]">{input.step === 'upkeep' ? t('board.turnChoice.supportOrRemove') : t('board.turnChoice.selectHand')}</p> : null}
        {spatial && input.selectedRegionId && input.step !== 'dispatch-source' ? <p className="mt-1.5 text-[14px] text-[#e6cf9f]">{input.options.find(option => option.id === input.selectedRegionId)?.label}</p> : null}
        {buttonOptions.length > 0 ? <div className={input.step === 'year-characters' ? 'qh-person-cards' : inline ? 'mt-2 grid grid-cols-2 gap-2' : 'mt-3 flex flex-col gap-2'}>
            {buttonOptions.map(option => {
                const factionId = option.id.split('-')[0] as QidahenFactionId;
                const preview = ['ming', 'mongol', 'jin'].includes(factionId) ? getQidahenSetupCharacterPreview(factionId, option.id) : null;
                const selected = input.selectedIds.includes(option.id);
                return <div key={option.id} className="relative flex gap-2">
                <button type="button" data-testid={`qidahen-turn-option-${option.id}`} data-tutorial-id={`qidahen-turn-option-${option.id}`} disabled={!input.canAct || option.disabled}
                data-qidahen-direct-choice={input.isDirectChoice(option.id) ? 'true' : undefined}
                aria-pressed={input.isDirectChoice(option.id) ? undefined : selected}
                onClick={() => input.isDirectChoice(option.id) ? input.choose(option.id) : input.toggle(option.id)}
                aria-label={preview ? option.label : undefined}
                className={preview ? 'qh-person-card' : 'qh-alternative flex-1'}>
                {preview ? <CardPreview previewRef={preview} locale={locale} className="aspect-[487/672] w-full" />
                    : <strong>{option.label}</strong>}
                {option.description && !preview && <span>{option.description}</span>}
            </button>
            {preview && <CardInspectButton ariaLabel={option.label} alwaysVisible buttonSize="34px"
                onInspect={() => onInspect(preview, option.label)} testId={'qidahen-turn-inspect-' + option.id} />}
            </div>; })}
        </div> : null}
        {showConfirm && <footer>
            {input.selectedIds.length > 0 && <button type="button" onClick={input.clear}>{t('board.turnChoice.clear')}</button>}
            <button type="button" data-testid="qidahen-turn-confirm" data-tutorial-id="qidahen-turn-confirm"
                disabled={!input.canConfirm} onClick={input.confirm}>
                {input.min === 0 && !input.selectedIds.length ? t('board.turnChoice.skip') : t('board.turnChoice.confirm')}
            </button></footer>}
    </section>;
}
