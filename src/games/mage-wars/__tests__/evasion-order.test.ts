import { getCurrentPrompt } from './helpers/domainFlowHarness';
import { it,expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { prepared,place,cast,respond } from './helpers/cardScenario';
import { runCommand,getPromptOptions } from './helpers/domainFlowHarness';

function attack(kind:string, mana=20){
    const s=prepared(1700);
    s.core.players['1'].mana=mana;
    for(const [id,card] of [['block',1806],['reverse',1904]] as const){
        place(s,id,card,'1',{anchoredToPlayerId:'1',revealed:false,combatProfilesSource:'config'});
    }
    place(s,'wolf',2819,'0',{life:10,armor:0,combatProfilesSource:'config'});
    const targetPlayerId='1';
    const r=kind==='spell'?cast(s,{targetPlayerId}):kind==='mage'?
        runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId}}):
        runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
            payload:{attackerObjectId:'wolf',attackProfileId:'attack-0',targetPlayerId}});
    expect(r.success,r.error).toBe(true);
    expect(getPromptOptions(r.state).map(o=>o.id).sort()).toEqual(['first:block','first:reverse']);
    return JSON.parse(JSON.stringify(r.state)) as typeof s;
}
it.each(['spell','mage','wolf'])('%s 同时触发逆转和格挡，先选择付费格挡，只消耗一次防御',kind=>{
    const a=respond(attack(kind),'first:block');
    const b=respond(a.state,'reveal');
    const c=respond(b.state,getPromptOptions(b.state)[0].id);
    expect(c.success,c.error).toBe(true);
    expect(c.state.core.players['1']).toMatchObject({mana:18,damage:0});
    expect(c.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1806,1904]);
    expect(getCurrentPrompt(c.state)).toBeFalsy();
});
it.each(['spell','mage','wolf'])('%s 先拒付逆转，再拒付格挡，伤害和费用各一次',kind=>{
    const a=respond(attack(kind),'first:reverse');
    const b=respond(a.state,'decline-payment');
    const c=respond(b.state,'pass');
    expect(c.success,c.error).toBe(true);
    expect(c.state.core.players['1']).toMatchObject({mana:20,damage:kind==='spell'?6:kind==='mage'?3:4});
    expect(c.state.core.players['0'].mana).toBe(kind==='spell'?52:60);
    expect(c.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1806,1904]);
    expect(getCurrentPrompt(c.state)).toBeFalsy();
});
it.each(['spell','mage','wolf'])('%s 先支付逆转，格挡随之失去目标，不能重复回避',kind=>{
    const a=respond(attack(kind),'first:reverse');
    const b=respond(a.state,'reveal');
    expect(b.success,b.error).toBe(true);
    expect(b.state.core.players['1']).toMatchObject({mana:15,damage:0});
    expect(b.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1806,1904]);
    expect(getCurrentPrompt(b.state)).toBeFalsy();
});

it.each(['mage','wolf','spell'])('瘫痪法师不能使用格挡和逆转，%s 只造成一次伤害',kind=>{
    const s=prepared(1700);
    s.core.players['1'].statusTokens.stun=1;
    s.core.players['1'].mana=20;
    for (const card of [1806,1904]) place(s,'hidden'+card,card,'1',{anchoredToPlayerId:'1',revealed:false});
    place(s,'wolf',2819,'0',{life:10,armor:0,combatProfilesSource:'config'});
    const targetPlayerId='1';
    const hit=kind==='spell'?cast(s,{targetPlayerId}):kind==='mage'?
        runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId}}):
        runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
            payload:{attackerObjectId:'wolf',attackProfileId:'attack-0',targetPlayerId}});
    expect(hit.success,hit.error).toBe(true);
    expect(getCurrentPrompt(hit.state)).toBeFalsy();
    const target=hit.state.core.players['1'];
    expect(target.discardSpellCardIds.sort()).toEqual([1806,1904]);
    expect(target).toMatchObject({mana:20,damage:kind==='spell'?6:kind==='mage'?3:4});
});

it.each(['mage','wolf','spell'])('%s 法力不足以逆转时仍能使用格挡',kind=>{
    const a=respond(attack(kind,2),'first:reverse');
    // 攻击法术直接处理不能支付的逆转，近战仍须确认展示。
    const b=kind==='spell'?a:respond(a.state,getPromptOptions(a.state)[0].id);
    expect(b.state.core.objects.block).toBeDefined();
    expect(b.state.core.objects.reverse).toBeUndefined();
    const c=respond(b.state,'reveal');
    expect(c.success,c.error).toBe(true);
    const end=respond(c.state,getPromptOptions(c.state)[0].id);
    expect(end.success,end.error).toBe(true);
    expect(getCurrentPrompt(end.state)).toBeFalsy();
    expect(end.state.core.players['1']).toMatchObject({mana:0,damage:0});
    expect(end.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1806,1904]);
});
