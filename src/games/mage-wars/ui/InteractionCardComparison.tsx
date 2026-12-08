import type { PromptOption } from '../../../engine/systems/InteractionSystem';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import type { CardPreviewRef } from '../../../core';
import type { MageWarsCore } from '../domain';
import { getMageWarsObjectAttackProfile, getMageWarsObjectDefenseProfiles, getMageWarsPlayerDefenseProfiles } from '../domain/spellRules';
import { getMageWarsMagePreviewRef, getMageWarsSpellCardAspectRatio, getMageWarsSpellCardName, getMageWarsSpellCardPreviewRef } from './cardAtlas';

type ChoiceValue = {
    attackerObjectId?: string;
    attackerId?: string;
    defenderObjectId?: string;
    defenderId?: string;
    incomingAttackProfileId?: string;
    defenseProfileId?: string;
    spellCardId?: number;
};

export function InteractionCardComparison({ core, titleKey, titleParams, options }: {
    core: MageWarsCore;
    titleKey?: string;
    titleParams?: Record<string, string | number>;
    options: PromptOption[];
}) {
    const { t } = useTranslation('game-mage-wars');
    const isDefense = titleKey === 'interaction.defense.title';
    const isCounterstrike = titleKey === 'interaction.counterstrike.title';
    const isResponse = titleKey === 'interaction.enchantmentResponse.title';
    if (!isDefense && !isCounterstrike && !isResponse) return null;

    const choice = options.map((option) => option.value as ChoiceValue | null).find((value) => value && typeof value === 'object');
    const attacker = choice?.attackerObjectId ? core.objects[choice.attackerObjectId] : undefined;
    const defender = choice?.defenderObjectId ? core.objects[choice.defenderObjectId] : undefined;
    const attackerPlayer = choice?.attackerId ? core.players[choice.attackerId] : undefined;
    const defenderPlayer = choice?.defenderId ? core.players[choice.defenderId] : undefined;
    const cardId = isResponse ? titleParams?.responseCardId : choice?.spellCardId ?? attacker?.sourceSpellCardId;
    const sourceRef = typeof cardId === 'number' ? getMageWarsSpellCardPreviewRef(cardId)
        : attackerPlayer ? getMageWarsMagePreviewRef(attackerPlayer.mageId, 'card') : null;
    const responseAttacker = isResponse && typeof titleParams?.attackerObjectId === 'string'
        ? core.objects[titleParams.attackerObjectId] : undefined;
    const responseTargetId = isResponse ? titleParams?.spellCardId ?? responseAttacker?.sourceSpellCardId : undefined;
    const profiles = defender ? getMageWarsObjectDefenseProfiles(defender, core)
        : defenderPlayer ? getMageWarsPlayerDefenseProfiles(core, defenderPlayer) : [];
    const selectedIds = options.flatMap((option) => {
        const value = option.value as ChoiceValue | null;
        return value?.defenseProfileId ? [value.defenseProfileId] : [];
    });
    const selectedProfiles = profiles.filter((profile) => selectedIds.includes(profile.id));
    const targetRef = typeof responseTargetId === 'number' ? getMageWarsSpellCardPreviewRef(responseTargetId)
        : defender ? getMageWarsSpellCardPreviewRef(defender.sourceSpellCardId)
        : defenderPlayer ? getMageWarsMagePreviewRef(defenderPlayer.mageId, 'card') : null;
    const sourceCardName = typeof cardId === 'number'
        ? getMageWarsSpellCardName(cardId) ?? attacker?.name
        : attacker?.name ?? attackerPlayer?.mageId;
    const responseTargetCardName = typeof responseTargetId === 'number'
        ? getMageWarsSpellCardName(responseTargetId) ?? responseAttacker?.name
        : responseAttacker?.name;
    const attackName = attacker && choice?.incomingAttackProfileId
        ? getMageWarsObjectAttackProfile(attacker, choice.incomingAttackProfileId)?.attackName : undefined;
    const renderCard = (previewRef: CardPreviewRef | null, spellId?: number) => previewRef ? (
        <div className="h-[clamp(70px,16vh,140px)] shrink-0" style={{ aspectRatio: spellId ? getMageWarsSpellCardAspectRatio(spellId) ?? 0.7 : 0.7 }}>
            <CardPreview previewRef={previewRef} className="h-full w-full rounded" alt="" />
        </div>
    ) : null;
    return (
        <div className="mb-2 flex max-h-[24vh] items-center justify-center gap-3" data-testid="mage-wars-interaction-card-comparison">
            <div className="grid justify-items-center gap-1">
                {renderCard(sourceRef, typeof cardId === 'number' ? cardId : undefined)}
                {(sourceCardName || attackName) ? (
                    <span className="max-w-[10rem] truncate text-xs font-bold text-amber-100">
                        {[sourceCardName, attackName].filter(Boolean).join(' · ')}
                    </span>
                ) : null}
            </div>
            <span className="text-xs font-black tracking-wide text-amber-300">{isResponse ? t('releaseUi.responseTriggered') : 'VS'}</span>
            <div className="flex items-center gap-2">
                {selectedProfiles.length ? selectedProfiles.map((profile) => {
                    const sourceId = profile.sourceObjectId ? core.objects[profile.sourceObjectId]?.sourceSpellCardId : defender?.sourceSpellCardId;
                    const preview = sourceId ? getMageWarsSpellCardPreviewRef(sourceId)
                        : defenderPlayer ? getMageWarsMagePreviewRef(defenderPlayer.mageId, 'card') : null;
                    const defenseCardName = typeof sourceId === 'number' ? getMageWarsSpellCardName(sourceId) : undefined;
                    return <div className="grid justify-items-center gap-1" key={profile.id}>
                        {renderCard(preview, sourceId)}
                        {defenseCardName && <span className="max-w-[10rem] truncate text-xs font-bold text-cyan-100">{defenseCardName}</span>}
                        <span className="text-xs text-stone-300">
                            {defender?.name ? `${defender.name} · ` : ''}{profile.minRoll}+ · {profile.usesPerRound == null ? '∞' : `${profile.usesPerRound}x`}
                        </span>
                    </div>;
                }) : <div className="grid justify-items-center gap-1">
                    {renderCard(targetRef, typeof responseTargetId === 'number' ? responseTargetId : defender?.sourceSpellCardId)}
                    {(responseTargetCardName ?? defender?.name) && (
                        <span className="max-w-[10rem] truncate text-xs font-bold text-cyan-100">
                            {responseTargetCardName ?? defender?.name}
                        </span>
                    )}
                </div>}
            </div>
        </div>
    );
}
