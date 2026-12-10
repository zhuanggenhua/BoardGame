import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import type { PlayerId } from '../../../engine/types';
import type { MageWarsArenaObjectState, MageWarsCore } from '../domain';
import type { MageWarsPhase, MageWarsSpellcastingSource } from '../domain/types';
import {
    getMageWarsSpellcastingSourceKind,
    resolveMageWarsObjectManaContribution,
} from '../domain/spellCasting';
import { resolveMageWarsEnchantmentCosts, resolveMageWarsSpellCost } from '../domain/spellRules';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import {
    getMageWarsSpellCardAspectRatio,
    getMageWarsSpellCardName,
    getMageWarsSpellCardPreviewRef,
} from './cardAtlas';

type BannerMode = 'casting' | 'planning' | 'planned-summary' | 'deployment-guidance';

function formatSpellSourceRestriction(
    source: MageWarsSpellcastingSource | undefined,
    t: (key: string, options?: Record<string, unknown>) => string,
): string {
    if (!source) return '';
    const parts: string[] = [];
    if (source.allowedSpellTypes?.length) {
        parts.push(source.allowedSpellTypes.join(' / '));
    }
    if (typeof source.maxSpellLevel === 'number') {
        parts.push(t('objectSpellBanner.maxLevelRule', { level: source.maxSpellLevel }));
    }
    if (source.allowedSchoolLineIncludes?.length) {
        parts.push(source.allowedSchoolLineIncludes.join(' / '));
    }
    return parts.join(' · ');
}

function MiniCardThumb({ cardId, fallbackTitle }: { cardId: number; fallbackTitle: string }) {
    const previewRef = getMageWarsSpellCardPreviewRef(cardId);
    if (!previewRef) return null;
    const aspectRatio = getMageWarsSpellCardAspectRatio(cardId) ?? 0.715;
    const title = getMageWarsSpellCardName(cardId) ?? fallbackTitle;
    return (
        <div
            className="h-11 shrink-0 overflow-hidden rounded-[0.2rem] border border-amber-200/45 bg-stone-950 shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
            style={{ aspectRatio }}
        >
            <CardPreview
                previewRef={previewRef}
                className="h-full w-full object-cover"
                title={title}
                alt={title}
            />
        </div>
    );
}

export function ObjectSpellFlowBanner({
    hidden,
    phase,
    canAct,
    activePlayerId,
    core,
    selectedObject,
    isSelectedObjectPlanning,
    spellSelection,
    onCancelSelection,
    onRemovePlan,
}: {
    hidden: boolean;
    phase: MageWarsPhase;
    canAct: boolean;
    activePlayerId?: PlayerId;
    core: MageWarsCore;
    selectedObject?: MageWarsArenaObjectState;
    isSelectedObjectPlanning?: boolean;
    spellSelection?: { cardId: number; casterObjectId?: string } | null;
    onCancelSelection: () => void;
    onRemovePlan: () => void;
}) {
    const { t } = useTranslation('game-mage-wars');
    if (hidden) return null;

    const castingObject = spellSelection?.casterObjectId
        ? core.objects[spellSelection.casterObjectId]
        : undefined;
    const readySpawnPoints = activePlayerId
        ? Object.values(core.objects).filter((object) => (
            object.ownerId === activePlayerId
            && object.spellcastingSource?.phase === 'deployment'
            && object.preparedSpellCardId !== undefined
        ))
        : [];

    let mode: BannerMode | null = null;
    if (spellSelection?.casterObjectId && castingObject) {
        mode = 'casting';
    } else if (phase === 'planning' && selectedObject?.preparedSpellCardId !== undefined) {
        mode = 'planned-summary';
    } else if (phase === 'planning' && isSelectedObjectPlanning && selectedObject) {
        mode = 'planning';
    } else if (phase === 'deployment' && canAct && !spellSelection) {
        mode = 'deployment-guidance';
    }

    if (!mode) return null;

    let eyebrow = '';
    let title = '';
    let body = '';
    let primaryCardId: number | undefined;
    let primaryCardLabel = '';
    let secondaryCardId: number | undefined;
    let secondaryCardLabel = '';
    let showCancelButton = false;

    if (mode === 'casting' && castingObject && spellSelection) {
        const spellName = getMageWarsSpellCardName(spellSelection.cardId) ?? t('privateZones.spell');
        const sourceKind = getMageWarsSpellcastingSourceKind(castingObject.spellcastingSource);
        const targetHint = sourceKind === 'spawn-point'
            ? t('objectSpellBanner.castingTargetSpawnPoint')
            : t('objectSpellBanner.castingTargetDefault');
        const costResolution = resolveMageWarsSpellCost(spellSelection.cardId, 0, {
            core,
            playerId: castingObject.ownerId,
        });
        const totalCost = costResolution?.manaCost ?? 0;
        const objectPay = costResolution
            ? resolveMageWarsObjectManaContribution(castingObject, costResolution.spell, totalCost)
            : Math.min(castingObject.mana ?? 0, totalCost);
        const magePay = Math.max(0, totalCost - objectPay);
        eyebrow = t(`phases.${phase}`);
        title = t('objectSpellBanner.castingTitle', {
            objectName: castingObject.name,
            spellName,
        });
        body = magePay > 0
            ? t('objectSpellBanner.castingCostSplit', {
                totalCost,
                objectName: castingObject.name,
                objectPay,
                magePay,
                targetHint,
            })
            : t('objectSpellBanner.castingCostObjectOnly', {
                totalCost,
                objectName: castingObject.name,
                objectPay,
                targetHint,
            });
        const selectedSpell = getMageWarsSpellCardFromConfig(spellSelection.cardId);
        if (selectedSpell && resolveMageWarsEnchantmentCosts(selectedSpell)) {
            body += ` ${t('objectSpellBanner.enchantmentRevealLater')}`;
        }
        primaryCardId = castingObject.sourceSpellCardId;
        primaryCardLabel = castingObject.name;
        secondaryCardId = spellSelection.cardId;
        secondaryCardLabel = spellName;
        showCancelButton = true;
    } else if (mode === 'planning' && selectedObject) {
        const sourceKind = getMageWarsSpellcastingSourceKind(selectedObject.spellcastingSource);
        const unlockPhase = selectedObject.spellcastingSource?.phase ?? 'deployment';
        const restrictions = formatSpellSourceRestriction(selectedObject.spellcastingSource, t);
        eyebrow = t('phases.planning');
        title = t('objectSpellBanner.planningTitle', { objectName: selectedObject.name });
        body = sourceKind === 'spawn-point'
            ? t('objectSpellBanner.planningSpawnPointBody', {
                objectName: selectedObject.name,
                phaseName: t(`phases.${unlockPhase}`),
                restrictions,
            })
            : t('objectSpellBanner.planningFamiliarBody', {
                objectName: selectedObject.name,
                phaseName: t(`phases.${unlockPhase}`),
                restrictions,
            });
        primaryCardId = selectedObject.sourceSpellCardId;
        primaryCardLabel = selectedObject.name;
        showCancelButton = true;
    } else if (mode === 'planned-summary' && selectedObject && selectedObject.preparedSpellCardId !== undefined) {
        const spellName = getMageWarsSpellCardName(selectedObject.preparedSpellCardId) ?? t('privateZones.spell');
        const unlockPhase = selectedObject.spellcastingSource?.phase ?? 'deployment';
        eyebrow = t('phases.planning');
        title = t('objectSpellBanner.plannedSummaryTitle', {
            objectName: selectedObject.name,
            spellName,
        });
        body = t('objectSpellBanner.plannedSummaryBody', {
            objectName: selectedObject.name,
            spellName,
            phaseName: t(`phases.${unlockPhase}`),
        });
        primaryCardId = selectedObject.sourceSpellCardId;
        primaryCardLabel = selectedObject.name;
        secondaryCardId = selectedObject.preparedSpellCardId;
        secondaryCardLabel = spellName;
        showCancelButton = true;
    } else if (mode === 'deployment-guidance') {
        const primarySpawn = readySpawnPoints[0];
        eyebrow = t('phases.deployment');
        if (primarySpawn && primarySpawn.preparedSpellCardId !== undefined) {
            const spellName = getMageWarsSpellCardName(primarySpawn.preparedSpellCardId) ?? t('privateZones.spell');
            title = t('objectSpellBanner.deploymentReadyTitle', {
                objectName: primarySpawn.name,
                spellName,
            });
            body = t('objectSpellBanner.deploymentReadyBody', {
                objectName: primarySpawn.name,
                spellName,
            });
            primaryCardId = primarySpawn.sourceSpellCardId;
            primaryCardLabel = primarySpawn.name;
            secondaryCardId = primarySpawn.preparedSpellCardId;
            secondaryCardLabel = spellName;
        } else {
            title = t('objectSpellBanner.deploymentMageWaitTitle');
            body = t('objectSpellBanner.deploymentMageWaitBody');
        }
    }

    return (
        <aside
            className="pointer-events-none absolute inset-x-0 top-[5.25rem] z-30 flex justify-center px-4"
            data-testid="mage-wars-object-spell-banner"
            data-banner-mode={mode}
        >
            <div className="pointer-events-auto flex max-w-[44rem] items-center gap-3 rounded-[0.45rem] border border-amber-200/45 bg-stone-950/90 px-3.5 py-2 shadow-[0_14px_32px_rgba(0,0,0,0.52)] backdrop-blur-sm">
                {primaryCardId != null ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                        <MiniCardThumb cardId={primaryCardId} fallbackTitle={primaryCardLabel} />
                        {secondaryCardId != null ? (
                            <>
                                <span className="text-xs font-black text-amber-200/80">+</span>
                                <MiniCardThumb cardId={secondaryCardId} fallbackTitle={secondaryCardLabel} />
                            </>
                        ) : null}
                    </div>
                ) : null}
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[0.68rem] font-black tracking-wide text-amber-300/90">
                        <span>{eyebrow}</span>
                    </div>
                    <p className="truncate text-sm font-bold text-amber-50">{title}</p>
                    <p className="text-xs leading-snug text-stone-200/90">{body}</p>
                </div>
                {mode === 'planned-summary' && canAct ? (
                    <button
                        type="button"
                        className="shrink-0 rounded-[0.25rem] border border-amber-200/35 bg-stone-800/90 px-2.5 py-1 text-xs font-bold text-amber-100 transition hover:bg-stone-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-100"
                        data-testid="mage-wars-object-spell-unplan"
                        onClick={(event) => { event.stopPropagation(); onRemovePlan(); }}
                    >
                        {t('objectSpellBanner.removePlan')}
                    </button>
                ) : null}
                {showCancelButton ? (
                    <button
                        type="button"
                        className="shrink-0 rounded-[0.25rem] border border-amber-200/35 bg-stone-800/90 px-2.5 py-1 text-xs font-bold text-amber-100 transition hover:bg-stone-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-100"
                        data-testid="mage-wars-object-spell-banner-cancel"
                        onClick={(event) => {
                            event.stopPropagation();
                            onCancelSelection();
                        }}
                    >
                        {t('objectSpellBanner.cancel')}
                    </button>
                ) : null}
            </div>
        </aside>
    );
}
