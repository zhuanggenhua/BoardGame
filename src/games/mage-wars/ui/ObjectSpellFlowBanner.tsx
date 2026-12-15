import { useTranslation } from 'react-i18next';
import type { PlayerId } from '../../../engine/types';
import type { MageWarsArenaObjectState, MageWarsCore } from '../domain';
import type { MageWarsPhase } from '../domain/types';
import { getMageWarsSpellcastingSourceKind, resolveMageWarsObjectManaContribution } from '../domain/spellCasting';
import { resolveMageWarsEnchantmentCosts, resolveMageWarsSpellCost } from '../domain/spellRules';
import { getMageWarsSpellCardName } from './cardAtlas';

type FlowProps = {
    hidden: boolean;
    phase: MageWarsPhase;
    canAct: boolean;
    deploymentNotice?: boolean;
    activePlayerId?: PlayerId;
    core: MageWarsCore;
    selectedObject?: MageWarsArenaObjectState;
    isSelectedObjectPlanning?: boolean;
    spellSelection?: { cardId: number; casterObjectId?: string } | null;
};

function getFlowMode({ hidden, phase, canAct, activePlayerId, selectedObject, isSelectedObjectPlanning, spellSelection, core }: FlowProps) {
    if (hidden) return null;
    if (spellSelection?.casterObjectId && core.objects[spellSelection.casterObjectId]) return 'casting';
    if (phase === 'planning' && selectedObject?.preparedSpellCardId !== undefined) return 'planned-summary';
    if (phase === 'planning' && isSelectedObjectPlanning && selectedObject) return 'planning';
    if (phase === 'planning' && canAct && activePlayerId && Object.values(core.objects).some(object => object.ownerId === activePlayerId && object.spellcastingSource && object.preparedSpellCardId === undefined)) return 'planning-guidance';
    if (phase === 'deployment' && canAct && !spellSelection) return 'deployment-guidance';
    return null;
}

export function ObjectSpellFlowBanner(props: FlowProps) {
    const { t } = useTranslation('game-mage-wars');
    const { phase, core, activePlayerId, selectedObject, spellSelection } = props;
    const mode = getFlowMode(props);
    if (!mode) return null;

    let message = '';
    if (mode === 'casting' && spellSelection?.casterObjectId) {
        const object = core.objects[spellSelection.casterObjectId];
        const cost = resolveMageWarsSpellCost(spellSelection.cardId, 0, { core, playerId: object.ownerId });
        const objectPay = cost ? resolveMageWarsObjectManaContribution(object, cost.spell, cost.manaCost) : 0;
        const magePay = cost ? Math.max(0, cost.manaCost - objectPay) : 0;
        const target = getMageWarsSpellcastingSourceKind(object.spellcastingSource) === 'spawn-point'
            ? t('objectSpellBanner.chooseSummonZone') : t('objectSpellBanner.chooseTarget');
        const payment = cost ? t('objectSpellBanner.paymentShort', { objectName: object.name, objectPay, magePay }) : '';
        const reveal = cost && resolveMageWarsEnchantmentCosts(cost.spell) ? t('objectSpellBanner.revealShort') : '';
        message = [target, payment, reveal].filter(Boolean).join(' · ');
    } else if (mode === 'planning' && selectedObject) {
        message = t('objectSpellBanner.chooseSpell', { objectName: selectedObject.name });
    } else if (mode === 'planned-summary' && selectedObject?.preparedSpellCardId !== undefined) {
        message = t('objectSpellBanner.plannedShort', { objectName: selectedObject.name, spellName: getMageWarsSpellCardName(selectedObject.preparedSpellCardId) ?? t('privateZones.spell') });
    } else if (mode === 'planning-guidance') {
        message = t('objectSpellBanner.chooseSource');
    } else if (mode === 'deployment-guidance' && phase === 'deployment') {
        const ready = activePlayerId && Object.values(core.objects).find(object => object.ownerId === activePlayerId && object.spellcastingSource?.phase === 'deployment' && object.preparedSpellCardId !== undefined);
        message = props.deploymentNotice
            ? t('error.magePreparedInDeployment')
            : ready ? t('objectSpellBanner.chooseSpawnPoint', { objectName: ready.name }) : t('objectSpellBanner.endDeploymentShort');
    }

    return (
        <aside className="pointer-events-none absolute inset-x-0 top-[5.25rem] z-30 flex justify-center px-4" data-testid="mage-wars-object-spell-banner" data-banner-mode={mode} role="status">
            <div className="w-[min(90%,42rem)] border-y border-amber-200/40 bg-gradient-to-r from-transparent via-stone-950/95 to-transparent px-10 py-2 text-center text-base font-bold text-amber-100 shadow-lg">
                {message}
            </div>
        </aside>
    );
}

export function ObjectSpellFlowActions(props: FlowProps & { onCancelSelection: () => void; onRemovePlan: () => void }) {
    const { t } = useTranslation('game-mage-wars');
    const mode = getFlowMode(props);
    if (!mode || mode === 'deployment-guidance' || mode === 'planning-guidance') return null;
    return (
        <div className="pointer-events-auto flex gap-2">
            {mode === 'planned-summary' && props.canAct ? (
                <button type="button" className="rounded border border-amber-200/35 bg-stone-800/95 px-3 py-1.5 text-sm font-bold text-amber-100" data-testid="mage-wars-object-spell-unplan" onClick={props.onRemovePlan}>{t('objectSpellBanner.removePlan')}</button>
            ) : null}
            <button type="button" className="rounded border border-amber-200/35 bg-stone-800/95 px-3 py-1.5 text-sm font-bold text-amber-100" data-testid="mage-wars-object-spell-banner-cancel" onClick={props.onCancelSelection}>{t('objectSpellBanner.cancel')}</button>
        </div>
    );
}
