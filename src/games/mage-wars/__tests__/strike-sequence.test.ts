import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { place, prepared, respond } from './helpers/cardScenario';
import { fixedRandom, getPromptOptions, runCommand } from './helpers/domainFlowHarness';

function setup(card=2901,defender=2821){
    const s=prepared(1700);
    s.core.players['1'].mana=30;
    place(s,'attacker',card,'0',{combatProfilesSource:'config',life:16,armor:0});
    place(s,'victim',defender,'1',{combatProfilesSource:'config',life:18,armor:0});
    return s;
}
const attack={type:C.DECLARE_OBJECT_ATTACK,playerId:'0',
    payload:{attackerObjectId:'attacker',attackProfileId:'attack-1',targetObjectId:'victim'}} as const;
function defend(s:ReturnType<typeof setup>,roll:number) {
    const options=getPromptOptions(s);
    const option=options.find(o=>o.id.startsWith('defend-'));
    expect(option,JSON.stringify(options)).toBeDefined();
    const result=runCommand(s,{type:INTERACTION_COMMANDS.RESPOND,playerId:'1',
        payload:{interactionId:readCurrentMageWarsPrompt(s)!.id,optionId:option!.id}},
        {...fixedRandom,d:n=>n===12?roll:3});
    expect(result.success,result.error).toBe(true);
    return result;
}
it('三连击逐击防御，第二击命中，最后只触发一次反伤和一次守卫反击',()=>{
    const s=setup();
    s.core.objects.victim.guarding=true;
    place(s,'barrier',1810,'1',{anchoredToObjectId:'victim',revealed:true});
    const first=runCommand(s,attack);
    const second=defend(first.state,12);
    expect(second.state.core.objects.victim.damage).toBe(0);
    const third=defend(JSON.parse(JSON.stringify(second.state)),1);
    expect(third.state.core.objects.victim.damage).toBe(3);
    expect(third.state.core.objects.attacker.damage).toBe(0);
    const end=defend(third.state,12);
    expect(end.state.core.objects.victim.damage).toBe(3);
    expect(end.events.filter(e=>e.type===E.DAMAGE_BARRIER_TRIGGERED)).toHaveLength(1);
    expect(end.events.filter(e=>e.type===E.COUNTERSTRIKE_AVAILABLE)).toHaveLength(1);
    expect(end.state.core.objects.attacker.actionReady).toBe(false);
    expect(respond(end.state,'pass').state.core.objects.victim.guarding).toBe(false);
});
it('一次性防御避开首击，余下两击照常结算',()=>{
    const r=defend(runCommand(setup(2901,2906),attack).state,12);
    expect(r.state.core.objects.victim.damage).toBe(6);
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
});
it.each([2804,2901])('FAQ 16 攻击逆转仅反射 %i 的第一击，之后返回原目标',card=>{
    const s=setup(card,2819);
    place(s,'reverse',1904,'1',{anchoredToObjectId:'victim',revealed:false});
    const r=respond(runCommand(s,attack).state,'reveal');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.attacker.damage).toBe(3);
    expect(r.state.core.objects.victim.damage).toBe(card===2804?3:6);
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
});
it('逆转击杀原攻击者后没有剩余打击',()=>{
    const s=setup(2901,2819);
    s.core.objects.attacker.life=2;
    place(s,'reverse',1904,'1',{anchoredToObjectId:'victim',revealed:false});
    const r=respond(runCommand(s,attack).state,'reveal');
    expect(r.state.core.objects.attacker).toBeUndefined();
    expect(r.state.core.objects.victim.damage).toBe(0);
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
});
