import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../engine/systems/FlowSystem';
import { MAGE_IDS } from '../domain/ids';
import { MAGE_WARS_EVENTS as E } from '../domain/events';
import { cast, place, prepared } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';

it.each([3402,3405,3408,3423])('1902 不允许 %i 移除伤害，但群体治疗仍治疗其余友军',card=>{
    const s=prepared(card,MAGE_IDS.PRIESTESS_APPRENTICE);
    s.core.players['0'].damage=5;
    place(s,'wolf',2819,'0',{life:12,damage:5});
    place(s,'poison',1902,'1',{revealed:true,anchoredToObjectId:'wolf'});
    const hit=cast(s,card===3405?{targetZoneId:'a3'}:{targetObjectId:'wolf'});
    expect(hit.success,hit.error).toBe(true);
    expect(hit.events).toContainEqual(expect.objectContaining({type:E.SPELL_HEALING_ROLLED,
        payload:expect.objectContaining({targetObjectId:'wolf',actualHealing:0})}));
    expect(hit.state.core.objects.wolf.damage).toBe(5);
    if(card===3405) expect(hit.state.core.players['0'].damage).toBeLessThan(5);
});
it('生命汲取对敌人造成伤害，有限生命的施法者不能回血',()=>{
    const s=prepared(3400,MAGE_IDS.WARLOCK_APPRENTICE);
    s.core.players['0'].damage=5;
    place(s,'poison',1902,'1',{revealed:true,anchoredToPlayerId:'0'});
    const r=cast(s,{targetPlayerId:'1'});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['1'].damage).toBeGreaterThan(0);
    expect(r.state.core.players['0'].damage).toBe(5);
});
it('有限生命阻止生物重生，死亡链接的法师没治疗就不转移伤害',()=>{
    const s=prepared(1801,MAGE_IDS.WARLOCK_APPRENTICE);
    s.core.players['0'].damage=5;
    place(s,'wolf',2819,'1',{damage:4,life:12});
    place(s,'poison',1902,'1',{revealed:true,anchoredToPlayerId:'0'});
    for(const id of [1801,1902,1916]) place(s,'e'+id,id,'0',{revealed:true,anchoredToObjectId:'wolf'});
    const r=runCommand({...s,sys:{...s.sys,phase:'channel'}},{type:FLOW_COMMANDS.ADVANCE_PHASE,playerId:'0',payload:{}});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0'].damage).toBe(5);
    expect(r.state.core.objects.wolf.damage).toBe(4);
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
});
