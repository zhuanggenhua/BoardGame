import { useState } from 'react';
import { INTERACTION_COMMANDS, type InteractionDescriptor, type SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import {
    QIDAHEN_EVENT_CHARACTER_TARGET_INTERACTION_SOURCE_ID, QIDAHEN_EVENT_OPPONENT_HAND_CHOICE_INTERACTION_SOURCE_ID,
    QIDAHEN_FEIGNED_RETREAT_INTERACTION_SOURCE_ID, QIDAHEN_OPEN_GATE_SURRENDER_INTERACTION_SOURCE_ID,
    QIDAHEN_RAID_AND_AMBUSH_INTERACTION_SOURCE_ID, QIDAHEN_SUPPLY_SOURCE,
} from '../domain/interactionSources';
import type { QidahenCore } from '../domain/types';
import { useClearDecision } from './useClearDecision';
import { getQidahenEventCharacterTargetSelectionFromInteraction, getQidahenEventOpponentHandChoiceSelectionFromInteraction, getQidahenOpenGateSurrenderSelectionFromInteraction } from '../domain/interactionSelectionAccessors';

const sources = new Set<string>([
    QIDAHEN_SUPPLY_SOURCE, QIDAHEN_EVENT_CHARACTER_TARGET_INTERACTION_SOURCE_ID,
    QIDAHEN_EVENT_OPPONENT_HAND_CHOICE_INTERACTION_SOURCE_ID, QIDAHEN_OPEN_GATE_SURRENDER_INTERACTION_SOURCE_ID,
    QIDAHEN_RAID_AND_AMBUSH_INTERACTION_SOURCE_ID, QIDAHEN_FEIGNED_RETREAT_INTERACTION_SOURCE_ID,
]);

/** 名录、地图和提交只读取当前玩家的正式请求。实体与选项 ID 不同，提交始终保留原 ID。 */
export function useFieldDecision(core: QidahenCore, current: InteractionDescriptor | undefined | null,
    seat: string | null, dispatch: (type: string, payload: unknown) => void) {
    const data = current?.data as SimpleChoiceData | undefined;
    const active = current && (seat == null || seat === current.playerId) && sources.has(data?.sourceId ?? '') && data;
    const key = active && current ? JSON.stringify([current.id, current.playerId, active.options.map(o=>o.id)]) : '';
    const [draft, setDraft] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] });
    if (draft.key !== key) setDraft({ key, ids: [] });
    const selected = draft.key === key ? draft.ids : [];
    const clear = () => setDraft({key, ids: []});
    useClearDecision(selected.length > 0, clear);
    if (!active || !current) return null;
    const min = active.multi?.min ?? 1;
    const max = active.multi?.max ?? 1;
    const valid = active.options.filter(o => !o.disabled).map(o => o.id);
    const accepts = (id: string) => valid.includes(id) && (selected.includes(id) || max === 1 || selected.length < max);
    const toggle = (id: string) => {
        if (!accepts(id)) return;
        setDraft({key, ids: selected.includes(id) ? selected.filter(s => s !== id) : max === 1 ? [id] : [...selected, id]});
    };
    const regionIds = core.regions.filter(r => !r.isLogicalRegion && valid.includes(r.id)).map(r => r.id);
    const gate = getQidahenOpenGateSurrenderSelectionFromInteraction(current);
    const characterTarget = getQidahenEventCharacterTargetSelectionFromInteraction(current);
    const hand = getQidahenEventOpponentHandChoiceSelectionFromInteraction(current);
    const event = gate ?? characterTarget ?? hand;
    const pieceOption = (id:string) => gate?.phase === 'jin-troops' ? 'piece:' + id : id;
    const pieces = core.pieces.filter(p => valid.includes(pieceOption(p.id))).map(p => p.id);
    const tokens = core.mapTokens.filter(t => valid.includes(t.id));
    const site = core.supplyQueue?.[0];
    const fixedRegion = core.fieldOrder?.kind==='hire' ? core.fieldOrder.place : !core.fieldOrder && site?.chooseBanner ? site.regionId : undefined;
    const unitRegions = fixedRegion ? [fixedRegion] : Array.from(new Set(core.mapTokens.filter(t => (t.pieceId && pieces.includes(t.pieceId)) || tokens.includes(t))
        .flatMap(t=>t.regionId ? [t.regionId] : [])));
    const selectRegion = (region: string, tokenId?: string) => {
        const token = core.mapTokens.find(t => t.id === tokenId);
        if (token && valid.includes(token.id)) toggle(token.id);
        else if (token?.pieceId && pieces.includes(token.pieceId)) toggle(pieceOption(token.pieceId));
        else if (regionIds.includes(region)) toggle(region);
    };
    const canConfirm = selected.length >= min && selected.length <= max && selected.every(id => valid.includes(id));
    const confirm = () => {
        if (canConfirm) dispatch(INTERACTION_COMMANDS.RESPOND, {interactionId:current.id,
            ...(active.multi ? {optionIds:selected} : {optionId:selected[0]})});
    };
    return { fixedRegion, unitRegions, event, characterTarget, hand, data: active, min, max, accepts, toggle, selected, clear, confirm, canConfirm, selectRegion,
        faction: Object.values(core.factions).find(f => f.playerId === current.playerId),
        regionIds, pieces, tokenIds: tokens.map(t => t.id),
        selectedPieceIds: pieces.filter(id => selected.includes(pieceOption(id))),
        selectedTokenIds: selected.filter(id => tokens.some(t => t.id === id)),
        selectedRegions: selected.filter(id => regionIds.includes(id)) };
}

