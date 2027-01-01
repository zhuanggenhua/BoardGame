import { useClearDecision } from './useClearDecision';
import { diplomacyMarkerImageByFaction } from '../domain/mapTokens';
import { applyQidahenWheelDiplomacy } from '../domain/wheelSlotActions';
import { useState } from 'react';
import type { MatchState } from '../../../engine/types';
import type { PromptOption, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { getQidahenTurnResolutionFrame } from '../domain/turnResolutionOpportunities';
import { QIDAHEN_TURN_RESOLUTION_CHOICE, type QidahenTurnResolutionFact } from '../domain/turnResolutionTypes';
import type { QidahenCore } from '../domain/types';
import { getQidahenDispatchDraftTargets, getQidahenDispatchTroopsConstraint } from '../domain/wheelDispatchDraft';
import { setDispatchGroupCount } from './dispatchGroupSelection';

/** UI仅选择正式请求中的实体；候选、数量和最终效果仍由规则owner决定。 */
export function useQidahenTurnInput(state: MatchState<QidahenCore>, playerId: string | null, dispatch: (type: string, payload?: unknown) => void, disabled: boolean) {
    const current = state.sys.interaction?.current;
    const data = current?.data as SimpleChoiceData<QidahenTurnResolutionFact> | undefined;
    const active = data?.sourceId === QIDAHEN_TURN_RESOLUTION_CHOICE;
    const frame = getQidahenTurnResolutionFrame(state);
    const step = frame?.metadata.qidahenTurn.step;
    const maintenanceFortificationId = active && (step === 'maintenance' || step === 'maintenance-payment')
        ? state.core.fortifications[frame!.metadata.qidahenTurn.maintenanceIndex].id : null;
    const [draft, setDraft] = useState<{ interactionId?: string; ids: string[] }>({ ids: [] });
    const options = active ? data.options : [];
    const handOptions = options.filter((option): option is PromptOption<Extract<QidahenTurnResolutionFact, { kind: 'choose-hand' }>> => option.value.kind === 'choose-hand');
    const handActionCardIds = handOptions.flatMap(option => option.value.sourceHandCardId ? [option.value.sourceHandCardId] : []);
    const min = data?.multi?.min ?? 1;
    const max = data?.multi?.max ?? 1;
    const tutorialStep = state.sys.tutorial?.active ? state.sys.tutorial.step : null;
    const tutorialAllowsInput = !tutorialStep || tutorialStep.infoStep !== true
        && (!tutorialStep.allowedCommands?.length || tutorialStep.allowedCommands.includes('SYS_INTERACTION_RESPOND'));
    const canAct = active && !disabled && tutorialAllowsInput && (playerId == null || playerId === current?.playerId);
    const regionIds = new Set(state.core.regions.filter(region => !region.isLogicalRegion).map(region => region.id));
    const mapCandidateIds = active ? options.filter(option => !option.disabled && regionIds.has(option.id)).map(option => option.id) : [];
    const cardIds = active ? options.filter(option => state.core.handCards.some(card => card.id === option.id)).map(option => option.id) : [];
    const pieceIds = step === 'dispatch-troops' || step === 'upkeep' || step === 'replace-troops' ? options.filter(option => state.core.pieces.some(piece => piece.id === option.id)).map(option => option.id) : [];
    const dispatchEligiblePieceIds = step === 'dispatch-troops' && canAct ? options.filter(option => !option.disabled && pieceIds.includes(option.id)).map(option => option.id) : [];
    const restoredDispatchIds = frame?.metadata.qidahenTurn.selectedPieceIds?.filter(id => dispatchEligiblePieceIds.includes(id)).slice(0, max) ?? [];
    const selectedIds = draft.interactionId === current?.id ? draft.ids : restoredDispatchIds;
    const allowedTargets = state.sys.tutorial?.active ? state.sys.tutorial.step?.allowedTargets : undefined;
    const authoredSelectionAllowed = (ids: string[]) => ['dispatch-source', 'dispatch-troops', 'dispatch-target', 'claim-year'].includes(tutorialStep?.id ?? '')
        || !allowedTargets?.length || ids.length > 0 && ids.every(id => allowedTargets.includes(id)
        || allowedTargets.includes(state.core.handCards.find(card => card.id === id)?.cardDefId ?? ''))
        && (!data?.multi || allowedTargets.every(id => ids.includes(id)));
    const turn = frame?.metadata.qidahenTurn;
    const routeId = step === 'dispatch-target' ? selectedIds.find(id => mapCandidateIds.includes(id)) : turn?.targetRegionId;
    const dispatchConstraint = turn?.sourceRegionId && routeId
        ? getQidahenDispatchTroopsConstraint(state.core, turn.factionId, turn.sourceRegionId, routeId) : undefined;
    const troopsCanReach = step !== 'dispatch-troops' || !turn || getQidahenDispatchDraftTargets(state.core, turn.factionId, turn.sourceRegionId!, selectedIds).some(target => target.regionId === turn.targetRegionId);
    const toggle = (id: string) => {
        if (!canAct || !options.some(option => option.id === id && !option.disabled)) return;
        setDraft(previous => {
            const ids = previous.interactionId === current!.id ? previous.ids : restoredDispatchIds;
            if (ids.includes(id)) return { interactionId: current!.id, ids: ids.filter(value => value !== id) };
            if (max === 1) return { interactionId: current!.id, ids: [id] };
            return ids.length < max ? { interactionId: current!.id, ids: [...ids, id] } : previous;
        });
    };
    const selectRegion = (regionId: string, tokenId?: string): boolean => {
        if (!active) return false;
        if (step === 'dispatch-source' && mapCandidateIds.includes(regionId)) { submit([regionId]); return true; }
        if (step === 'dispatch-troops' || step === 'upkeep' || step === 'replace-troops') {
            const pieceId = state.core.mapTokens.find(token => token.id === tokenId)?.pieceId;
            if (pieceId) toggle(pieceId);
            return true;
        }
        if (mapCandidateIds.length) { toggle(regionId); return true; }
        return false;
    };
    const setDispatchQuantity = (ids: readonly string[], count: number) => {
        if (!canAct || step !== 'dispatch-troops' || !current || !Number.isFinite(count)) return;
        setDraft(previous => ({
            interactionId: current.id,
            ids: setDispatchGroupCount(previous.interactionId === current.id ? previous.ids : restoredDispatchIds,
                ids, new Set(dispatchEligiblePieceIds), max, count),
        }));
    };
    const submit = (ids: string[]) => {
        if (!canAct || ids.length < min || ids.length > max || ids.some(id => !options.some(option => option.id === id && !option.disabled))) return;
        if (!authoredSelectionAllowed(ids)) {
            // 正式候选仍可选择；偏离本次示范时复用教程完整检查点，不提交另一套规则结果。
            dispatch('SYS_TUTORIAL_RESTART_STEP', {});
            setDraft({ ids: [] });
            return;
        }
        dispatch('SYS_INTERACTION_RESPOND', { interactionId: current!.id, ...(data?.multi ? { optionIds: ids } : { optionId: ids[0] }) });
    };
    const confirm = () => { if (troopsCanReach) submit(selectedIds); };
    // 单次抽象动作没有实体草稿；实体选择或真正的多选继续保留确认。
    const isDirectChoice = (id: string) => (step === 'dispatch-troops' && id === 'back')
        || max === 1 && !mapCandidateIds.includes(id) && !cardIds.includes(id) && !pieceIds.includes(id);
    const choose = (id: string) => { if (isDirectChoice(id)) submit([id]); };
    const chooseHandCard = (cardId: string) => {
        const option = handOptions.find(option => option.value.sourceHandCardId === cardId);
        if (option) choose(option.id);
    };
    const selectedRegionIds = selectedIds.filter(id => regionIds.has(id));
    const clear = () => setDraft({ interactionId: current?.id, ids: [] });
    useClearDecision(canAct && selectedIds.length > 0 && step !== 'dispatch-troops', clear);
    const diplomacy = (() => {
        if (!active || turn?.step !== 'diplomacy-targets') return;
        const core = state.core;
        const region = core.regions.find(r => r.id === selectedIds[0]);
        const after = region && applyQidahenWheelDiplomacy(core, turn.factionId, region.id).regions.find(r => r.id === region.id);
        const relation = (r: QidahenCore['regions'][number]) => r.diplomacyMarkerFaction
            ? core.factions[r.diplomacyMarkerFaction].name + (r.diplomacyMarkerSide === 'vassal' ? '附庸' : '友好')
            : r.controller === 'neutral' ? '中立' : core.factions[r.controller].name + '控制';
        return {
            actor: turn.factionId,
            history: core.regions.filter(r => turn.diplomacyRegionIds.includes(r.id)).map(r => r.name + ' · ' + relation(r)),
            preview: region && after ? {
                name: region.name, before: relation(region), after: relation(after),
                beforeImage: region.diplomacyMarkerFaction && region.diplomacyMarkerSide && diplomacyMarkerImageByFaction[region.diplomacyMarkerFaction][region.diplomacyMarkerSide],
                afterImage: after.diplomacyMarkerFaction && after.diplomacyMarkerSide && diplomacyMarkerImageByFaction[after.diplomacyMarkerFaction][after.diplomacyMarkerSide],
                losses: region.troops + (region.cityState?.troops ?? 0) - after.troops - (after.cityState?.troops ?? 0),
            } : null,
        };
    })();
    const actorName = active ? Object.values(state.core.factions).find(faction => faction.playerId === current?.playerId)?.name : undefined;
    return { active, canAct, step, clear, diplomacy, recommendedDecision: tutorialStep?.allowedTargets?.[0], selectedRegionIds, min, max, maintenanceFortificationId, actorName, title: active ? data.title : '', options, handOptions, handActionCardIds, chooseHandCard, selectedIds, mapCandidateIds, cardIds, pieceIds,
        dispatchEligiblePieceIds, dispatchLimit: Math.min(max, dispatchEligiblePieceIds.length), dispatchConstraint, setDispatchQuantity, troopsCanReach,
        committedPieceIds: step === 'dispatch-target' ? frame?.metadata.qidahenTurn.selectedPieceIds ?? [] : [],
        dispatchSourceRegionId: step === 'dispatch-troops' || step === 'dispatch-target' ? frame?.metadata.qidahenTurn.sourceRegionId ?? null : null,
        dispatchTargetRegionId: turn?.targetRegionId ?? null,
        dispatchTargetName: state.core.regions.find(region => region.id === routeId)?.name,
        season: frame?.metadata.qidahenTurn.season ?? null, choose, isDirectChoice,
        yearOpening: active && frame?.metadata.qidahenTurn.season === 'new-year'
            && frame.metadata.qidahenTurn.yearCharacterIndex >= 0
            && ['year-characters', 'character-conflict', 'wei-extra-character', 'reveal-next-year'].includes(step ?? ''),
        selectedPieceIds: selectedIds.filter(id => pieceIds.includes(id)), selectedCardIds: selectedIds.filter(id => cardIds.includes(id)), selectedRegionId: selectedRegionIds[0],
        canConfirm: canAct && troopsCanReach && selectedIds.length >= min && selectedIds.length <= max, toggle, selectRegion, confirm,
    };
}
