import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { fixedRandom, runCommand, getPromptOptions } from './helpers/domainFlowHarness';
import { place, prepared, respond } from './helpers/cardScenario';

it.each([6,7])('区域攻击法术有两枚眩晕时只做一次检定 %i，失手仍要支付法力',roll=>{
    const s=prepared(1707);
    s.core.players['0'].statusTokens.daze=2;
    for (const id of ['a','b']) place(s,id,2819,'1',{life:15});
    let rolls=0;
    const r=runCommand(s,{type:C.CAST_SPELL,playerId:'0',payload:{spellCardId:1707,manaCost:9,targetZoneId:'a3'}},
        {...fixedRandom,d:n=>n===12?(++rolls===1?roll:1):3});
    expect(r.success,r.error).toBe(true);
    expect(rolls).toBe(roll===6?1:4);
    const {objects,players}=r.state.core;
    expect(players['0'].mana).toBe(51);
    for (const o of [objects.a,objects.b,players['1']]) expect(o.damage).toBe(roll===6?0:5);
});
it('徒手眩晕先于格挡，不消耗格挡',()=>{
    const s=prepared(1707);
    s.core.players['0'].statusTokens.daze=1;
    place(s,'block',1806,'1',{revealed:false,anchoredToPlayerId:'1'});
    const r=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
    expect(r.state.core.objects.block.revealed).toBe(false);
    expect(r.events.some(e=>e.type===E.ATTACK_MISSED)).toBe(true);
});
it('支付抑制斗篷攻击费用后，受击法师仍可使用防御，恢复时不得重掷眩晕',()=>{
    const s=prepared(1707);
    s.core.players['0'].statusTokens.daze=1;
    place(s,'tax',3705,'1',{combatTraitsSource:'config'});
    place(s,'bracers',3715,'1',{combatProfilesSource:'config'});
    const hit=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}},
        {...fixedRandom,d:n=>n===12?7:3});
    expect(getPromptOptions(hit.state).some(o=>o.id.startsWith('defend-'))).toBe(true);
    const r=respond(hit.state,'pass');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['1'].damage).toBe(3);
    expect(r.state.core.players['0'].mana).toBe(58);
});
it('三连击三次独立检定，第一和末次失手',()=>{
    const s=prepared(2901);
    place(s,'hydra',2901,'0',{combatProfilesSource:'config',statusTokens:{daze:1}});
    const dice=[6,7,6];
    const r=runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
        payload:{attackerObjectId:'hydra',attackProfileId:'attack-1',targetPlayerId:'1'}},
        {...fixedRandom,d:n=>n===12?dice.shift()!:3});
    expect(dice).toHaveLength(0);
    expect(r.state.core.players['1'].damage).toBe(3);
    expect(r.events.filter(e=>e.type===E.ATTACK_MISSED)).toHaveLength(2);
});
