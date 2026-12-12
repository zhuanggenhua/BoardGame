import { useTranslation } from 'react-i18next';
import type { MatchState, PlayerId } from '../../../engine/types';
import { MAGE_WARS_COMMANDS, MageWarsDomain, type MageWarsCore } from '../domain';
import { isMageWarsMandatoryTriggerOnlyEnchantmentCardId, resolveMageWarsEnchantmentRevealManaCost } from '../domain/spellRules';
import { getMageWarsSpellCardName, getMageWarsSpellCardPreviewRef } from './cardAtlas';
import { CardPreview } from '../../../components/common/media/CardPreview';

export function HiddenEnchantmentControls({ state, playerId, onReveal }: {
    state: MatchState<MageWarsCore>;
    playerId: PlayerId;
    onReveal: (objectId: string) => void;
}) {
    const { t } = useTranslation('game-mage-wars');
    const objects = Object.values(state.core.objects).filter((object) =>
        object.ownerId === playerId && object.kind === 'enchantment' && object.revealed === false && object.sourceSpellCardId !== 0);
    if (!objects.length) return null;
    return (
        <aside
            data-testid="mage-wars-hidden-enchantment-controls"
            className="pointer-events-auto absolute left-4 top-[17.25rem] z-30 flex max-h-[16.5rem] w-60 flex-col gap-2 overflow-auto rounded-lg border border-amber-200/40 bg-stone-950/92 p-2.5 text-xs text-amber-50 shadow-xl backdrop-blur-sm"
            aria-label={t('privateZones.faceDown')}
        >
            {objects.map((object) => {
                const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, object);
                const result = MageWarsDomain.validate(state, { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId, payload: { objectId: object.id }, timestamp: 0 });
                const enabled = result.valid && !state.sys.interaction?.isBlocked;
                const reason = state.sys.interaction?.isBlocked ? 'waitingForDecision'
                    : isMageWarsMandatoryTriggerOnlyEnchantmentCardId(object.sourceSpellCardId) ? 'revealTriggerOnly'
                    : result.error === 'insufficientMana' ? 'revealInsufficient' : 'revealUnavailable';
                const preview = getMageWarsSpellCardPreviewRef(object.sourceSpellCardId);
                const name = object.name ?? getMageWarsSpellCardName(object.sourceSpellCardId) ?? t('privateZones.spell');
                return <div key={object.id} data-testid="mage-wars-hidden-enchantment-item" data-object-id={object.id} className="flex items-center gap-2 rounded border border-amber-200/20 bg-stone-900/75 p-1.5">
                    {preview ? <CardPreview previewRef={preview} title={name} className="h-12 w-9 shrink-0 rounded" /> : null}
                    <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="truncate font-bold text-amber-100">{name} · {t('privateZones.faceDown')}</div>
                        <div className="text-amber-200/85">{t('privateZones.revealCost', { cost: cost ?? '?' })}</div>
                        {!enabled ? <div className="text-[11px] text-rose-300/90">{t(`privateZones.${reason}`)}</div> : null}
                        <button type="button" disabled={!enabled} onClick={() => onReveal(object.id)} className="mt-0.5 rounded border border-amber-200/60 bg-amber-950/50 px-2.5 py-0.5 font-semibold text-amber-100 transition hover:bg-amber-900/70 disabled:cursor-not-allowed disabled:opacity-45">{t('privateZones.reveal')}</button>
                    </div>
                </div>;
            })}
        </aside>
    );
}
