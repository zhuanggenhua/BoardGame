import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { place, prepared, respond } from './helpers/cardScenario';
import { getPromptOptions, runCommand, validateCommand } from './helpers/domainFlowHarness';

const roll = {
    random: () => 0.5, d: (sides: number) => sides === 12 ? 9 : 3,
    range: (min: number) => min, shuffle: <T,>(array: T[]) => [...array],
};
const basic = { type: C.DECLARE_ATTACK, playerId:'0', payload: { targetPlayerId:'1' } } as const;
const whip = { type: C.DECLARE_EQUIPMENT_ATTACK, playerId:'0',
    payload: { equipmentObjectId:'whip', attackProfileId:'attack-0', targetPlayerId:'1' } } as const;
function setup() {
    const s = prepared(3720);
    place(s, 'helm', 3720, '1');
    place(s, 'whip', 3701, '0', {combatProfilesSource:'config'});
    for (const id of ['a','b']) place(s,id,2819,'1',{ life:16, armor:0 });
    return s;
}
it.each([basic,whip])('法师的徒手和装备共用恐惧记录，改守卫不返还行动 $type', cmd=>{
    const hit = runCommand(setup(), cmd, roll);
    expect(hit.success, hit.error).toBe(true);
    const guarded = respond(hit.state, 'guard', '0');
    expect(guarded.success, guarded.error).toBe(true);
    const p = guarded.state.core.players['0'];
    expect(p).toMatchObject({actionReady:false,guarding:true});
    p.actionReady = true;
    guarded.state.core.currentPlayerId = '0';
    for (const attack of [basic,whip]) expect(validateCommand(guarded.state,attack)).toBe('fearHelmetBlocksAttacker');
});
it('徒手可改打场上目标，只扣一次行动',()=>{
    const hit = runCommand(setup(),basic,roll);
    const retry = respond(hit.state,'retarget:object:a','0');
    expect(retry.success,retry.error).toBe(true);
    expect(retry.state.core.objects.a.damage).toBe(3);
    expect(retry.state.core.players['0'].actionReady).toBe(false);
});
function first(target: {targetPlayerId:string} | {targetObjectId:string}) {
    const s=setup();
    place(s,'lord',2818,'0',{combatProfilesSource:'config',life:14});
    const hit = runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
        payload:{attackerObjectId:'lord', attackProfileId:'attack-1', ...target}},roll);
    expect(hit.success,hit.error).toBe(true);
    return hit.state;
}
it('FAQ 14 首击改打 a，第二击不能再打 a 或法师',()=>{
    const r=respond(first({targetPlayerId:'1'}),'retarget:object:a','0');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.a.damage).toBe(4);
    const ids=getPromptOptions(r.state).map(o=>o.id);
    expect(ids).toContain('sweep:b');
    expect(ids).not.toContain('sweep:a');
    expect(ids).not.toContain('sweep:1');
});
it('FAQ 14 首击改守卫，整个横扫结束',()=>{
    const r=respond(first({targetPlayerId:'1'}),'guard','0');
    expect(r.state.core.objects.lord.guarding).toBe(true);
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
});
it('FAQ 14 第二击触发时不能改守卫或选择首击目标',()=>{
    const s=first({targetObjectId:'a'});
    const hit=runCommand(s,{type:INTERACTION_COMMANDS.RESPOND,playerId:'0',
        payload:{interactionId:readCurrentMageWarsPrompt(s)!.id,optionId:'sweep:1'}},roll);
    expect(hit.success,hit.error).toBe(true);
    const ids=getPromptOptions(hit.state).map(o=>o.id);
    expect(ids).toContain('retarget:object:b');
    expect(ids).not.toContain('retarget:object:a');
    expect(ids).not.toContain('guard');
});
