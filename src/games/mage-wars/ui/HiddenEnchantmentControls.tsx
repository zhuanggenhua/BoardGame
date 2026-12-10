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
        <aside className="pointer-events-auto absolute bottom-24 left-4 z-30 flex max-h-48 max-w-64 flex-col gap-1 overflow-auto rounded bg-stone-950/90 p-2 text-xs text-amber-50" aria-label={t('privateZones.faceDown')}>
            {objects.map((object) => {
                const cost = resolveMageWarsEnchantmentRevealManaCost(state.core, object);
                const result = MageWarsDomain.validate(state, { type: MAGE_WARS_COMMANDS.REVEAL_ENCHANTMENT, playerId, payload: { objectId: object.id }, timestamp: 0 });
                const enabled = result.valid && !state.sys.interaction?.isBlocked;
                const reason = state.sys.interaction?.isBlocked ? 'waitingForDecision'
                    : isMageWarsMandatoryTriggerOnlyEnchantmentCardId(object.sourceSpellCardId) ? 'revealTriggerOnly'
                    : result.error === 'insufficientMana' ? 'revealInsufficient' : 'revealUnavailable';
                const preview = getMageWarsSpellCardPreviewRef(object.sourceSpellCardId);
                const name = object.name ?? getMageWarsSpellCardName(object.sourceSpellCardId) ?? t('privateZones.spell');
                return <div key={object.id} className="flex items-center gap-2">
                    {preview ? <CardPreview previewRef={preview} title={name} className="h-12 w-9" /> : null}
                    <div><div>{name} · {t('privateZones.faceDown')}</div>
                        <div>{t('privateZones.revealCost', { cost: cost ?? '?' })}</div>
                        {!enabled ? <div>{t(`privateZones.${reason}`)}</div> : null}
                        <button type="button" disabled={!enabled} onClick={() => onReveal(object.id)} className="rounded border border-amber-200 px-2 disabled:opacity-50">{t('privateZones.reveal')}</button>
                    </div>
                </div>;
            })}
        </aside>
    );
}
