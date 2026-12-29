import { expect } from 'vitest';
import { syncQidahenCorePieceCollections } from '../../domain/coreDerivedState';
import { buildRegularTroopStack, buildArtilleryTroopStack } from '../../domain/troopStacks';
import { getQidahenDispatchSourcePieces } from '../../domain/wheelDispatchDraft';
import { clearRuntimeBattleFixture, mingTurn, setRegionCavalry } from './paymentSelectionHarness';
import { start, move, choose, ids, frame } from './turnPipeline';
import type { QidahenCore } from '../../domain/types';

export const source = 'city-region-15';
export const target = 'city-region-7';

export function battlefield(defenders = 0) {
    const core = setRegionCavalry(clearRuntimeBattleFixture(mingTurn()),source,'ming',2,3);
    core.actionWheelPosition='wheel-military-farm';
    core.selectedRegionId=source;
    const land=core.regions.find(r=>r.id===target)!;
    if(defenders) {
        land.controller='jin';
        land.controlLabel='后金';
        land.troops=defenders;
        land.specialTroops=[buildRegularTroopStack('jin','test-guard',defenders,1)];
    }
    return core;
}
export function siegeBoard() {
    const core = battlefield();
    const town=core.regions.find(r=>r.id==='jinzhou')!;
    town.controller='jin';
    town.cityState={troops:1,population:1,specialTroops:[buildRegularTroopStack('jin','inside',1,1)]};
    town.siegeState={attackerFactionId:'ming',attackerTroops:2,sourceRegionId:source,
        attackerSpecialTroops:[buildRegularTroopStack('ming','outside',1,3), buildArtilleryTroopStack('ming','outside',1,2)]};
    return core;
}
export function dispatchStart(core:QidahenCore) {
    const paid = choose(move(start(syncQidahenCorePieceCollections(core))), 'dispatch');
    expect(frame(paid)?.step).toBe('dispatch-payment');
    return choose(paid,ids(paid)[0]);
}
export function dispatch(core= battlefield(), from=source, to=target, count=2) {
    const state=choose(dispatchStart(core),from,to);
    const pieces=getQidahenDispatchSourcePieces(state.core,'ming',from).slice(0,count).map(piece=>piece.id);
    expect(pieces).toHaveLength(count);
    return choose(state,pieces);
}
export function fight(state: ReturnType<typeof dispatch>) {
    if(state.core.pendingTargetAction?.battleStep==='defender-declaration') state=choose(state,'defender-fight');
    if(state.core.pendingTargetAction?.battleStep==='tactics') state=choose(state,'fight');
    if(state.core.pendingTargetAction?.battleStep==='retreat') state=choose(state,'rear-guard');
    return state;
}
