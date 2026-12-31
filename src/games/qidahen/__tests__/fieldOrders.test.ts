import { it, expect } from 'vitest';
import { QidahenDomain } from '../domain';
import { playerView } from '../domain/view';
import { syncQidahenRuntimeInteractionState } from '../domain/runtimeInteractions';
import { buildRegularTroopStack, buildSecondaryTroopStack } from '../domain/troopStacks';
import { random } from './helpers/paymentSelectionHarness';
import { start, choose, ids, respond } from './helpers/turnPipeline';
import { hasQidahenHorseSymbol } from '../domain/populationRules';
import { stageBeile } from '../domain/characterConflictState';
import { fieldOptions, prepareFieldOrder, resolveFieldOrder } from '../domain/fieldOrders';

const setup=()=>QidahenDomain.setup(['0','1','2'],random);

it('朝鲜动乱占领后放正面控制标记并建立雇佣军',()=>{
    const core=setup();
    core.fieldOrder=prepareFieldOrder(core,'jin','qidahen-korea-1700');
    const place=fieldOptions(core,core.fieldOrder!).options[0].id;
    let next=resolveFieldOrder(core,place,1);
    if(next.fieldOrder?.kind==='retreat')next=resolveFieldOrder(next,fieldOptions(next,next.fieldOrder).options[0].id,2);
    const end=resolveFieldOrder(next,'infantry',3);
    expect(end.regions.find(r=>r.id===place)).toMatchObject({
        controller:'jin',diplomacyMarkerSide:'vassal',diplomacyMarkerFaction:'jin',troops:1,
    });
});

it('贝勒冲突必须由后金席在对局交互中指定留场者',()=>{
    const core=setup();
    for(const c of core.factions.jin.characters)c.inPlay=['jin-daisan','jin-huangtaiji'].includes(c.id);
    const state=syncQidahenRuntimeInteractionState(start(stageBeile(core)));
    expect(respond(state,'jin-huangtaiji','0').success).toBe(false);
    const end=choose(state,'jin-huangtaiji').core;
    expect(end.fieldOrder).toBeUndefined();
    expect(end.factions.jin.characters.find(c=>c.id==='jin-daisan')).toMatchObject({inPlay:false,removedFromGame:false});
    expect(end.factions.jin.characters.find(c=>c.id==='jin-huangtaiji')?.inPlay).toBe(true);
});

it.each([1,2,3,9,10])('贝勒冲突，后金留代善，阿敏掷 %i，只有冲突点数等待裁定',roll=>{
    const core=setup();
    for(const c of core.factions.jin.characters)c.inPlay=['jin-amin','jin-daisan','jin-huangtaiji'].includes(c.id);
    const ask=stageBeile(core);
    const dice={d:(sides:number)=>{expect(sides).toBe(10);return roll;}};
    let next=resolveFieldOrder(ask,'jin-daisan',1,dice);
    if(roll===3||roll>8) {
        expect(next.fieldOrder?.kind).toBe('beile-ruling');
        next=resolveFieldOrder(next,roll===3?'ming':'down',2,dice);
    }
    expect(next.fieldOrder).toBeUndefined();
    expect(next.factions.jin.characters.find(c=>c.id==='jin-daisan')?.inPlay).toBe(true);
    expect(next.factions.jin.characters.find(c=>c.id==='jin-huangtaiji')?.removedFromGame).toBe(true);
    expect(next.factions[roll<=3?'ming':'jin'].characters.find(c=>c.id==='jin-amin')?.inPlay).toBe(false);
});

it('莽古尔泰在冲突中仅判叛逃，不按年中表移出',()=>{
    const core=setup();
    for(const c of core.factions.jin.characters)c.inPlay=['jin-manggultai','jin-daisan'].includes(c.id);
    for(const roll of [1,2,4]){
        const result=resolveFieldOrder(stageBeile(core),'jin-daisan',1,{d:()=>roll});
        const c=result.factions[roll===2?'mongol':'jin'].characters.find(c=>c.id==='jin-manggultai');
        expect(c).toMatchObject({inPlay:false,removedFromGame:false});
    }
});

it('逃人归还只有出牌者可看牌，占汉城可放弃第二张',()=>{
    const core=setup();
    const [a,b]=core.handCards.filter(c=>c.faction==='ming');
    for(const c of [a,b]) Object.assign(c,{originDeck:'korea'});
    core.regions.find(r=>r.id==='city-region-29')!.controller='jin';
    core.fieldOrder=prepareFieldOrder(core,'jin','qidahen-korea-1703');
    const state=choose(syncQidahenRuntimeInteractionState(start(core)),'ming');
    expect(ids(state)).toEqual(expect.arrayContaining([a.id,b.id]));
    expect(playerView(state.core,'0').fieldOrder).toBeUndefined();
    expect(respond(state,b.id,'0').success).toBe(false);
    const end=choose(state,b.id,'skip').core;
    expect(end.handCards.find(c=>c.id===b.id)?.faction).toBe('jin');
    expect(end.handCards.find(c=>c.id===a.id)?.faction).toBe('ming');
    expect(end.fieldOrder).toBeUndefined();
});

it('八旗可放弃一地，另一有马地区建立次级骑兵',()=>{
    const core=setup();
    const places=[false,true].map(h=>core.regions.find(r=>!r.isLogicalRegion && hasQidahenHorseSymbol(r.id)===h)!);
    core.supplyQueue=places.map(r=>({regionId:r.id,stack:buildSecondaryTroopStack('jin','han-banners-'+r.id,1),originalIds:[],chooseBanner:true}));
    const initial=syncQidahenRuntimeInteractionState(start(core));
    expect(ids(initial)).not.toContain('cavalry');
    const state=choose(initial,'skip','cavalry');
    expect(state.core.regions.find(r=>r.id===places[0].id)?.troops).toBe(places[0].troops);
    expect(state.core.regions.find(r=>r.id===places[1].id)?.specialTroops).toContainEqual(expect.objectContaining({
        troopKind:'cavalry',troopClass:'secondary',level:2,id:expect.stringContaining('secondary-cavalry')}));
});

it('七大恨两支分配到两个本土并放弃可选增援',()=>{
    const core=setup();
    core.supplyQueue=(['base','base','bonus'] as const).map(homeland=>({homeland,regionId:'',originalIds:[],stack:buildRegularTroopStack('jin','seven-grievances',1)}));
    const state=syncQidahenRuntimeInteractionState(start(core));
    expect(ids(state)).not.toContain('skip');
    const [a,b]=ids(state);
    expect(b).toBeTruthy();
    let step=state;
    for(const site of [a,b]) {
        step=choose(step,site);
        if (!step.core.supplyQueue?.[0]?.homeland) step=choose(step,ids(step)[0]);
    }
    const end=choose(step,'skip').core;
    for(const id of [a,b]) expect(end.regions.find(r=>r.id===id)?.troops).toBe(core.regions.find(r=>r.id===id)!.troops+1);
    expect(end.supplyQueue).toBeUndefined();
});

it('火炮技术大明不另选，后金可以改建炮兵',()=>{
    const core=setup();
    core.selectedHandActionCardId='cannon';
    const def='qidahen-atlas05-1626-artillery-tech';
    expect(prepareFieldOrder(core,'ming',def)).toBeUndefined();
    const {options}=fieldOptions(core,prepareFieldOrder(core,'jin',def)!);
    expect(options[0].id).toBe('tech');
    expect(options.length).toBeGreaterThan(1);
});

it('朝鲜水师：汉城水路与蓟镇陆路分别选择一支合攻东江，不能用一支重复出兵',()=>{
    const core=setup();
    for(const id of ['city-region-29','city-region-28-jizhen'])
        Object.assign(core.regions.find(r=>r.id===id)!,{controller:'jin',troops:2,specialTroops:[buildRegularTroopStack('jin',id,2)]});
    core.currentPlayer=core.factions.jin.playerId;
    core.fieldOrder={kind:'navy',actor:'jin'};
    const water=resolveFieldOrder(core,'assault:city-region-22',1);
    expect(water.fieldOrder?.kind).toBe('water-force');
    const piece=fieldOptions(water,water.fieldOrder!).options[0].id;
    expect(resolveFieldOrder(water,'back',2).fieldOrder?.kind).toBe('navy');
    const land=resolveFieldOrder(water,piece,3);
    expect(land.fieldOrder?.kind).toBe('land-force');
    expect(resolveFieldOrder(land,piece,4)).toBe(land);
    const other=fieldOptions(land,land.fieldOrder!).options.find(o=>o.label.includes('蓟镇'))!;
    const end=resolveFieldOrder(land,other.id,5);
    expect(end.fieldOrder).toBeUndefined();
    expect(end.navy).toBeUndefined();
    expect(end.pendingTargetAction).toMatchObject({battleWidth:2,committedTroops:2,waterRaid:true,forceCommitments:[
        {sourceRegionId:'city-region-29',selectedSpecialPieceIds:[piece],committedTroops:1},
        {sourceRegionId:'city-region-28-jizhen',selectedSpecialPieceIds:[other.id],committedTroops:1},
    ]});
});
