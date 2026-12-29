import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { prepared, place, respond } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { MAGE_IDS } from '../domain/ids';

it.each([1,4])('3705 抑制斗篷对法师徒手和武器合计只收一次，剩余法力 %i',mana=>{
    const s=prepared(3410);
    s.core.players['0'].mana=mana;
    place(s,'cloak',3705,'1',{combatTraitsSource:'config'});
    place(s,'staff',3704,'0',{combatProfilesSource:'config'});
    const basic={type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}} as const;
    const armed={type:C.DECLARE_EQUIPMENT_ATTACK,playerId:'0',payload:{equipmentObjectId:'staff',attackProfileId:'attack-0',targetPlayerId:'1'}} as const;
    for(const [first,second] of [[basic,armed],[armed,basic]]){
        const r=runCommand(s,first);
        expect(r.success,r.error).toBe(true);
        expect(r.state.core.players['0'].mana).toBe(mana===1?1:2);
        expect(r.state.core.players['0'].actionReady).toBe(false);
        expect(r.state.core.players['1'].damage>0).toBe(mana!==1);
        expect(r.state.core.objects.cloak.meleeAttackManaTaxAttackerObjectIdsThisRound).toEqual(['0']);
        r.state.core.players['0'].actionReady=true;
        const next=runCommand(r.state,second);
        expect(next.success,next.error).toBe(true);
        expect(next.state.core.players['0'].mana).toBe(mana===1?1:2);
        expect(next.state.core.players['1'].damage).toBeGreaterThan(r.state.core.players['1'].damage);
    }
});
it.each(['pay','skip'])('3726 对有两张己方诅咒的法师只问一次 %s', option=>{
    const s=prepared(3410,MAGE_IDS.WARLOCK_APPRENTICE);
    place(s,'amulet',3726);
    for (const id of [1800,1807]) place(s,'curse'+id,id,'0',{revealed:true,anchoredToPlayerId:'1'});
    const upkeep=runCommand({...s,sys:{...s.sys,phase:'channel'}},{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}});
    expect(readCurrentMageWarsPrompt(upkeep.state)?.playerId).toBe('0');
    const r=respond(upkeep.state,option,'0');
    expect(r.success,r.error).toBe(true);
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
    expect(r.state.core.players['0'].mana).toBe(upkeep.state.core.players['0'].mana-(option==='pay'?1:0));
    expect(r.state.core.players['1'].damage).toBe(option==='pay'?1:0);
});
