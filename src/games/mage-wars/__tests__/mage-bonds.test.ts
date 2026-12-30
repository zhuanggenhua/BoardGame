import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { MAGE_IDS } from '../domain/ids';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { getMageWarsObjectAttackProfiles, resolveMageWarsObjectEffectiveLife, resolveMageWarsObjectEffectiveArmor,
    resolveMageWarsObjectMeleeDiceModifier } from '../domain/spellRules';
import { cast, place, prepared, respond } from './helpers/cardScenario';
import { runCommand, getPromptOptions } from './helpers/domainFlowHarness';

const summon = (id: number, mage = MAGE_IDS.BEASTMASTER_APPRENTICE as typeof MAGE_IDS[keyof typeof MAGE_IDS]) => {
    const result = cast(prepared(id, mage), {targetZoneId:'a3'});
    expect(result.success,result.error).toBe(true);
    return result;
};

it('兽王召唤狼时可付等级加一。宠物同格近战额外加一，离开后仍保留基础奖励', () => {
    const wolf = summon(2819);
    const result = respond(wolf.state,'pet','0');
    expect(result.success,result.error).toBe(true);
    const {core} = result.state;
    const pet = Object.values(core.objects)[0];
    expect(core.players['0'].mana).toBe(wolf.state.core.players['0'].mana - 3);
    expect(resolveMageWarsObjectEffectiveLife(core,pet)).toBe(pet.life + 3);
    expect(resolveMageWarsObjectEffectiveArmor(core,pet)).toBe(pet.armor + 1);
    const melee = getMageWarsObjectAttackProfiles(pet)[0];
    expect(resolveMageWarsObjectMeleeDiceModifier(core,pet,melee)).toBe(2);
    core.players['0'].mageZoneId = 'b3';
    expect(resolveMageWarsObjectMeleeDiceModifier(core,pet,melee)).toBe(1);
    expect(readCurrentMageWarsPrompt(summon(2806).state)).toBeFalsy();
    expect(readCurrentMageWarsPrompt(summon(2818,MAGE_IDS.WARLOCK_APPRENTICE).state)).toBeFalsy();
});

it('血腥收割者消耗生命，嗜血强制攻击受伤活体，第一次造成伤害可选治疗量', () => {
    const demon = summon(2800, MAGE_IDS.WARLOCK_APPRENTICE);
    const result = respond(demon.state,'reaper','0');
    expect(result.success,result.error).toBe(true);
    const {core} = result.state;
    const reaper = Object.values(core.objects)[0];
    expect(core.players['0']).toMatchObject({life:34,damage:0});
    const state = prepared(2800,MAGE_IDS.WARLOCK_APPRENTICE);
    state.core.objects[reaper.id] = {...reaper,actionReady:true};
    state.core.players['0'] = {...core.players['0'],damage:5};
    state.core.players['1'].damage = 1;
    place(state,'decoy',2819,'1');
    expect(runCommand(state,{type:C.GUARD,playerId:'0',payload:{objectId:reaper.id}}).error).toBe('bloodthirstRequired');
    const payload = {attackerObjectId:reaper.id,attackProfileId:getMageWarsObjectAttackProfiles(reaper)[0].id};
    expect(runCommand(state,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{...payload,targetObjectId:'decoy'}}).error).toBe('bloodthirstRequired');
    const hit = runCommand(state,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{...payload,targetPlayerId:'1'}});
    expect(hit.success,hit.error).toBe(true);
    expect(hit.state.core.players['1'].damage).toBe(1 + getMageWarsObjectAttackProfiles(reaper)[0].diceCount + 2);
    expect(getPromptOptions(hit.state).map(o=>o.id)).toEqual(['heal:2','heal:1','skip']);
    const healed = respond(hit.state,'heal:1','0');
    expect(healed.success,healed.error).toBe(true);
    expect(healed.state.core.players['0']).toMatchObject({life:34,damage:4});
});

it('诅咒之网只取回选择的一张，死亡生物和其他诅咒照常弃置',()=>{
    const s = prepared(1700,MAGE_IDS.WARLOCK_APPRENTICE);
    place(s,'doomed',2819,'1',{life:2,armor:0});
    for (const card of [1800,1804]) place(s,'curse'+card,card,'0',{anchoredToObjectId:'doomed',revealed:true});
    const hit = cast(s,{targetObjectId:'doomed'});
    expect(hit.success,hit.error).toBe(true);
    const result=respond(hit.state,'curse:1804','0');
    expect(result.success,result.error).toBe(true);
    expect(result.state.core.players['0'].discardSpellCardIds.sort()).toEqual([1700,1800]);
    expect(result.state.core.players['1'].discardSpellCardIds).toContain(2819);
});

it.each(['curse:1800','curse:1804','skip'])('同一区域两名受诅咒的生物一起死亡，合并成一次回收选择 %s', choice => {
    const s = prepared(1707,MAGE_IDS.WARLOCK_APPRENTICE);
    for (const card of [1800,1804]) {
        const victim = place(s,'cat'+card,2906,'1',{life:2,armor:0});
        place(s,'curse'+card,card,'0',{anchoredToObjectId:victim.id,revealed:true});
    }
    const hit = cast(s,{targetZoneId:'a3'});
    expect(hit.success, hit.error).toBe(true);
    expect(getPromptOptions(hit.state).map(o=>o.id).sort()).toEqual(['curse:1800','curse:1804','skip']);
    const result = respond(hit.state,choice,'0');
    expect(result.success,result.error).toBe(true);
    expect(readCurrentMageWarsPrompt(result.state)).toBeFalsy();
    const mage = result.state.core.players['0'];
    expect(mage.curseweaveRound).toBe(choice==='skip'?undefined:s.core.turnNumber);
    expect(mage.discardSpellCardIds.sort()).toEqual([1707,1800,1804].filter(id=>'curse:'+id!==choice));
});
