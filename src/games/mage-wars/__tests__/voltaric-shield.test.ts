import { expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { cast, place, prepared, respond } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { MAGE_IDS } from '../domain/ids';

it.each(['shield','skip'])('巫师维持阶段开始可支付 2，决定后才执行毒伤且直接伤害不耗盾 %s',choice=>{
    const s=prepared(1700);
    place(s,'cloud',2208,'1',{anchoredToZoneId:'a3'});
    const upkeep=runCommand({...s,sys:{...s.sys,phase:'channel'}},{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}});
    expect(upkeep.state.core.players['0'].damage).toBe(0);
    const result=respond(upkeep.state,choice,'0');
    expect(result.success,result.error).toBe(true);
    const mage=result.state.core.players['0'];
    expect(mage.damage).toBe(2);
    expect(mage.mana).toBe(choice==='shield'?58:60);
    expect(mage.shieldRound).toBe(choice==='shield'?s.core.turnNumber:undefined);
});

it('首次致命攻击经护盾减伤后存活，闪电按剩余伤害继续',()=>{
    const s=prepared(1703);
    Object.assign(s.core.players['1'],{mageId:MAGE_IDS.WIZARD_APPRENTICE,shieldRound:s.core.turnNumber,life:4});
    const result=cast(s,{targetPlayerId:'1'});
    expect(result.success,result.error).toBe(true);
    expect(result.state.core.players['1'].damage).toBe(2);
    expect(result.state.core.players['1'].shieldRound).toBeUndefined();
    expect(result.state.core.gameResult).toBeFalsy();
    expect(respond(result.state,'stop','0').success).toBe(true);
});

it('护甲先吸收，零伤害不耗盾。两连击第二击不复用护盾',()=>{
    const s=prepared(1703);
    Object.assign(s.core.players['1'],{mageId:MAGE_IDS.WIZARD_APPRENTICE,shieldRound:s.core.turnNumber});
    place(s,'thick',3702,'1',{armor:20,attackOrTraitLine:'护甲+20'});
    const hit=cast(s,{targetPlayerId:'1'});
    expect(hit.success,hit.error).toBe(true);
    expect(hit.state.core.players['1'].damage).toBe(0);
    expect(hit.state.core.players['1'].shieldRound).toBe(s.core.turnNumber);
    const melee=prepared(2804);
    melee.core.players['1'].shieldRound=melee.core.turnNumber;
    place(melee,'goran',2804,'0',{combatProfilesSource:'config'});
    const double=runCommand(melee,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
        payload:{attackerObjectId:'goran',targetPlayerId:'1',attackProfileId:'attack-1'}});
    expect(double.success,double.error).toBe(true);
    expect(double.state.core.players['1'].damage).toBe(3);
    expect(double.state.core.players['1'].shieldRound).toBeUndefined();
});
