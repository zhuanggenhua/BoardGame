import type { useQidahenTurnInput } from './useQidahenTurnInput';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { CardInspectButton } from '../../../components/common/overlays/CardInspectButton';
import type { CardPreviewRef } from '../../../core/types';
import { getQidahenSetupCharacterPreview } from './setupCardPreviews';
import type { QidahenFactionId } from '../domain/types';
import { useTranslation } from 'react-i18next';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

/** 复用正式请求；纪年决策嵌入纪年区，其余停靠右下指令区（弃牌堆上方），实体仍在地图或手牌选择。 */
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
    if (input.step === 'dispatch-source' && !input.selectedRegionId) return null;
    return <section key={input.step} className={`qh-choice pointer-events-auto z-[85] overflow-y-auto rounded-[8px] border text-[#fff3d6] ${inline ? 'relative p-2.5' : 'absolute p-4'}`}
        data-testid="qidahen-turn-choice" data-turn-step={input.step}
        style={{
            ...(inline ? { width: '100%', maxHeight: 660 } : {
                right: `calc(${dock.right}px - var(--qidahen-mobile-edge-pull, 0px))`,
                bottom: `calc(${dock.bottom}px + var(--qidahen-mobile-bottom-inset, 0px))`,
                width: dock.width,
                maxHeight: dock.maxHeight ?? 680,
            }),
            borderColor: UI_STYLE.goldRimSoft,
            background: UI_SURFACE.ebonyDrawer,
            boxShadow: '0 12px 26px rgba(10,6,3,0.48), inset 0 1px 0 rgba(255,236,196,0.14)',
        }}>
        <h2 className={`${inline ? 'text-[15px]' : 'text-[18px]'} font-black leading-6 tracking-[0.02em] text-[#fff3d6]`}>{input.step === 'dispatch-source'
            ? input.options.find(option => option.id === input.selectedRegionId)?.label
            : `${input.actorName ? `${input.actorName} · ` : ''}${input.title}`}</h2>
        {input.pieceIds.length > 0 ? <p className="mt-1.5 text-[14px] text-[#e6cf9f]" data-testid="qidahen-turn-selected-count">{input.step === 'upkeep' ? t('board.turnChoice.selectedSupport', { cards: input.selectedCardIds.length, units: input.selectedPieceIds.length }) : t('board.turnChoice.selectedTroops', { units: input.selectedPieceIds.length })}</p> : null}
        {input.cardIds.length > 0 ? <p className="mt-1.5 text-[14px] text-[#e6cf9f]">{input.step === 'upkeep' ? t('board.turnChoice.supportOrRemove') : t('board.turnChoice.selectHand')}</p> : null}
        {spatial && input.selectedRegionId && input.step !== 'dispatch-source' ? <p className="mt-1.5 text-[14px] text-[#e6cf9f]">{input.options.find(option => option.id === input.selectedRegionId)?.label}</p> : null}
        {buttonOptions.length > 0 ? <div className={inline ? 'mt-2 grid grid-cols-2 gap-2' : 'mt-3 flex flex-col gap-2'}>
            {buttonOptions.map(option => {
                const factionId = option.id.split('-')[0] as QidahenFactionId;
                const preview = ['ming', 'mongol', 'jin'].includes(factionId) ? getQidahenSetupCharacterPreview(factionId, option.id) : null;
                const selected = input.selectedIds.includes(option.id);
                return <div key={option.id} className="relative flex gap-2">
                {preview ? <div className="relative w-[72px] shrink-0">
                    <CardPreview previewRef={preview} locale={locale} className="aspect-[487/672] w-full" />
                    <CardInspectButton ariaLabel={option.label} alwaysVisible buttonSize="30px" onInspect={() => onInspect(preview, option.label)} testId={`qidahen-turn-inspect-${option.id}`} />
                </div> : null}
                <button type="button" data-testid={`qidahen-turn-option-${option.id}`} data-tutorial-id={`qidahen-turn-option-${option.id}`} disabled={!input.canAct || option.disabled}
                data-qidahen-direct-choice={input.isDirectChoice(option.id) ? 'true' : undefined}
                aria-pressed={input.isDirectChoice(option.id) ? undefined : selected}
                onClick={() => input.isDirectChoice(option.id) ? input.choose(option.id) : input.toggle(option.id)}
                className={`min-h-11 flex-1 rounded-[5px] border px-3 py-2 text-left ${inline ? 'text-[14px]' : 'text-[15px]'} font-bold transition hover:brightness-105 disabled:opacity-70`}
                style={{
                    borderColor: selected ? UI_STYLE.cinnabarBright : '#b59b73',
                    background: selected ? UI_SURFACE.parchmentOptionSelected : UI_SURFACE.parchmentOption,
                    color: UI_STYLE.ink,
                    boxShadow: selected ? '0 0 0 1px rgba(159,52,38,0.45), 0 3px 8px rgba(10,6,3,0.28)' : '0 2px 5px rgba(10,6,3,0.2)',
                }}>
                {option.label}
            </button></div>; })}
        </div> : null}
        {showConfirm ? <button type="button" data-testid="qidahen-turn-confirm" data-tutorial-id="qidahen-turn-confirm" disabled={!input.canConfirm} onClick={input.confirm}
            className="mt-3.5 min-h-11 w-full rounded-[5px] border px-3 py-2 text-[15px] font-black tracking-[0.03em] transition hover:brightness-110 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
            style={{
                borderColor: UI_STYLE.cinnabarRim,
                background: UI_SURFACE.cinnabarCta,
                color: '#fff6e2',
                boxShadow: '0 4px 12px rgba(10,5,2,0.4)',
            }}>{t('board.turnChoice.confirm')}</button> : null}
    </section>;
}
