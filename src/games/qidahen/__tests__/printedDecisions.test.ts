import { describe, expect, it } from 'vitest';
import { battlefield, dispatch } from './helpers/dispatchPipeline';
import { start, choose, ids, respond } from './helpers/turnPipeline';
import { applyPipeline } from './helpers/paymentSelectionHarness';
import { playerView } from '../domain/view';
import { syncQidahenCorePieceCollections } from '../domain/coreDerivedState';
import { buildRegularTroopStack, buildSecondaryTroopStack } from '../domain/troopStacks';
import { refreshRuntimeRegionRules } from '../domain/runtimeRegionRules';
import { getQidahenRuleRegionController } from '../domain/specialRuleState';
import { gate, liaoxi, zunhua } from '../domain/passBoundary';
import { stageEventSupply } from '../domain/eventSupply';
import { shelterChoices, shelterInPass } from '../domain/passDefense';
import { troopStock } from '../domain/troopSupply';
import { QidahenDomain } from '../domain';
import { random } from './helpers/paymentSelectionHarness';
import { syncQidahenRuntimeInteractionState } from '../domain/runtimeInteractions';

function openBattle() {
    const core = battlefield(1);
    for (const faction of ['ming','jin'] as const) {
        const card = core.handCards.filter(c => c.faction === faction).at(-1)!;
        Object.assign(card, {id:'secret-'+faction, cardKind:'tactic', status:'payable', label:'密令'+faction,
            cardDefId:faction === 'ming' ? 'qidahen-atlas05-1618-cavalry-charge' : 'qidahen-atlas05-1602-bayara', rulesSummary:''});
    }
    return choose(dispatch(core), 'defender-fight');
}

describe('规则第6页 暗置与同时翻开', () => {
    it.each(['reveal','conceal'] as const)('守方先暗置，攻方先决定，守方%s', decision => {
        let state = openBattle();
        const play = (playerId:string, cardId:string, decision?:string) =>
            applyPipeline(state, { type:'PLAY_TACTIC_CARD', playerId, payload:{cardId,decision} });
        expect(ids(state)).toEqual(['tactic-pass']);
        expect(play('1','secret-jin').success).toBe(false);
        const first = play('2','secret-jin');
        expect(first.success, first.error).toBe(true);
        state = first.state;
        expect(play('2','secret-jin').success).toBe(false);
        expect(play('2','','reveal').success).toBe(false);
        expect(JSON.stringify(playerView(state.core,'0'))).not.toContain('secret-jin');
        expect(JSON.stringify(playerView(state.core,'spectator'))).not.toContain('secret-jin');
        expect(state.core.pendingTargetAction?.tacticModifiers ?? []).toHaveLength(0);
        expect(respond(state,'fight').success).toBe(false);
        state = play('0','secret-ming').state;
        expect(ids(state)).toEqual(['tactic-reveal','tactic-conceal']);
        state = choose(state,'tactic-reveal');
        expect(state.core.pendingTargetAction?.tacticModifiers ?? []).toHaveLength(0);
        expect(state.core.handCards.some(c=>c.id==='secret-ming')).toBe(true);
        state = play('2','',decision).state;
        expect(ids(state)).toContain('fight');
        expect(state.core.pendingTargetAction?.tacticModifiers?.some(m => m.label === '密令ming')).toBe(true);
        expect(state.core.pendingTargetAction?.tacticModifiers?.some(m => m.label === '密令jin')).toBe(decision==='reveal');
        expect(play('0','secret-ming').success).toBe(false);
        expect(state.core.handCards.some(c=>c.id==='secret-jin')).toBe(decision==='conceal');
        state = choose(state,'fight');
        if (ids(state).includes('rout')) state = choose(state, 'rout');
        expect(state.core.factions.jin.discardPile.filter(c=>c.id==='secret-jin')).toHaveLength(1);
        expect(state.core.battleOrders).toBeUndefined();
    });
});

it('山海关控制权、辽西避战容量和修复通路', () => {
    const core = battlefield(1);
    const get = (id:string) => core.regions.find(r=>r.id===id)!;
    const refresh = () => { core.regions = refreshRuntimeRegionRules(core.regions,core.fortifications); };
    const fort = core.fortifications.find(f=>f.id==='shanhaiguan')!;
    Object.assign(get(gate), {controller:'jin',troops:0,specialTroops:[],population:0});
    get(zunhua).controller = 'ming';
    fort.ruined = false;
    refresh();
    expect(getQidahenRuleRegionController(core,'ji-zhen')).toBe('neutral');
    expect(get('ji-zhen').controller).toBe('neutral');
    expect(get(liaoxi).adjacentRegionIds).not.toContain(zunhua);
    expect(get(liaoxi).boundaryTypeByRegionId[gate]).toBe('city');
    expect(get(gate).movementCostByRegionId[zunhua]).toBe(3);
    get(zunhua).controller = 'jin';
    expect(getQidahenRuleRegionController(core,'ji-zhen')).toBe('jin');
    Object.assign(get(liaoxi),{controller:'jin',population:2,troops:2,specialTroops:[buildRegularTroopStack('jin','shelter',2)]});
    const p = { ...openBattle().core.pendingTargetAction!, targetRuntimeRegionId:liaoxi, battleMode:'field' as const, battleStep:'defender-declaration' as const };
    const saved = shelterInPass(syncQidahenCorePieceCollections(core),p,'population')!;
    const piece = shelterChoices(saved,p).find(o=>o.key!=='population')!;
    const moved = shelterInPass(saved,p,piece.key)!;
    expect(moved.regions.find(r=>r.id===gate)).toMatchObject({troops:1,population:1});
    expect(moved.regions.find(r=>r.id===liaoxi)).toMatchObject({troops:1,population:1});
    fort.ruined = true;
    refresh();
    expect(get(liaoxi).boundaryTypeByRegionId[zunhua]).toBe('plain');
    expect(shelterChoices(core,p)).toHaveLength(0);
    fort.ruined = false;
    refresh();
    expect(get(liaoxi).adjacentRegionIds).not.toContain(zunhua);
});

it.each([false,true])('七大恨及八旗新兵不得突破对应实体数量，次级=%s', hire => {
    let core = QidahenDomain.setup(['0','1','2'],random);
    const stock = troopStock(core,'jin','infantry',hire,0);
    const rear = core.regions.find(r=>r.id==='city-region-13')!;
    const build = hire ? buildSecondaryTroopStack : buildRegularTroopStack;
    const count = stock.capacity - stock.candidates.length;
    if (count>0) { rear.specialTroops.push(build('jin','reserve',count)); rear.troops+=count; }
    core = syncQidahenCorePieceCollections(core);
    const region = 'city-region-15';
    const added = build('jin',hire?'han-banners':'seven-grievances',2);
    const staged = stageEventSupply(core,{...core,regions:core.regions.map(r=>r.id!==region?r:
        {...r,troops:r.troops+2,specialTroops:[...r.specialTroops,added]})});
    expect(staged.supplyQueue).toHaveLength(2);
    let state = syncQidahenRuntimeInteractionState(start(staged));
    for(let i=0;i<2;i++) {
        const selected = ids(state).at(-1)!;
        expect(respond(state,selected,'0').success).toBe(false);
        state = choose(state,selected);
        expect(state.core.pieces.find(p=>p.id===selected),JSON.stringify([i,selected,ids(state),state.core.supplyQueue?.length])).toBeUndefined();
        expect(troopStock(state.core,'jin','infantry',hire,0).candidates).toHaveLength(stock.capacity);
    }
    expect(state.core.supplyQueue).toBeUndefined();
});
