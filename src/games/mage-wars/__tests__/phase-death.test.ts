import { MAGE_WARS_COMMANDS as C } from '../domain';
import { respond } from './helpers/cardScenario';
import { expect,it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { MAGE_IDS, STATUS_TOKEN_IDS as S } from '../domain/ids';
import { MAGE_WARS_EVENTS as E } from '../domain/events';
import { prepared,cast,place } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';

it('FAQ 第5页 致命法术和法师祸咒同一阶段杀死双方，移除法师附件并判和',()=>{
    const s=prepared(1700);
    for(const mage of Object.values(s.core.players)) mage.damage=mage.life-1;
    place(s,'curse',1804,'1',{anchoredToPlayerId:'0',revealed:true});
    place(s,'gloves',3702,'1',{anchoredToPlayerId:'1'});
    place(s,'wolf',2819,'0');
    const r=cast(s,{targetPlayerId:'1'});
    expect(r.success,r.error).toBe(true);
    expect(r.events.filter(e=>e.type===E.MAGE_DEFEATED),r.events.map(e=>e.type).join(',')).toHaveLength(2);
    expect(r.state.core.gameResult).toEqual({draw:true});
    expect(r.state.sys.gameover).toEqual({draw:true});
    expect(Object.keys(r.state.core.objects)).toEqual(['wolf']);
    expect(r.state.core.players['1'].discardSpellCardIds).toEqual(expect.arrayContaining([1804,3702]));
});

it('维持阶段腐化分别杀死两位法师时为平局',()=>{
    const s=prepared(3402,MAGE_IDS.BEASTMASTER_APPRENTICE);
    for(const mage of Object.values(s.core.players)) {
        mage.damage=mage.life-1;
        mage.statusTokens={[S.ROT]:1};
    }
    const r=runCommand({...s,sys:{...s.sys,phase:'channel'}},{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.gameResult).toEqual({draw:true});
    expect(r.state.sys.gameover).toEqual({draw:true});
});

it('FAQ 第5页 横扫杀死敌方法师后先结算本次行动，第二击允许造成平局',()=>{
    const s=prepared(2818);
    for(const mage of Object.values(s.core.players)) mage.damage=mage.life-1;
    place(s,'lord',2818,'0',{combatProfilesSource:'config',life:14});
    const hit=runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
        payload:{attackerObjectId:'lord',attackProfileId:'attack-1',targetPlayerId:'1'}});
    expect(hit.success,hit.error).toBe(true);
    expect(hit.state.core.players['1'].defeated).toBe(true);
    expect(hit.state.sys.gameover).toBeFalsy();
    const second=respond(hit.state,'sweep:0','0');
    expect(second.success,second.error).toBe(true);
    expect(second.state.sys.gameover).toEqual({draw:true});
    expect(respond(hit.state,'stop','0').state.sys.gameover).toEqual({winner:'0'});
});
