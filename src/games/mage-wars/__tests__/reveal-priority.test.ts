import { getCurrentPrompt } from './helpers/domainFlowHarness';
import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { INTERACTION_COMMANDS } from '../../../engine/systems/InteractionSystem';
import { fixedRandom, getPromptOptions, runCommand } from './helpers/domainFlowHarness';
import { place, prepared, respond, cast } from './helpers/cardScenario';

it('先手后放的结界优先，对方展示后可以重新考虑，最后只攻击一次', () => {
    const s = prepared(1700);
    place(s,'hide',1917,'1',{anchoredToPlayerId:'1',revealed:false});
    place(s,'endurance',1808,'0',{anchoredToPlayerId:'0',revealed:false});
    const a = runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    expect(getCurrentPrompt(a.state)?.playerId).toBe('0');
    const b = respond(a.state,'pass','0');
    expect(getCurrentPrompt(b.state)?.playerId).toBe('1');
    const c = respond(b.state,'reveal');
    expect(getCurrentPrompt(c.state)?.playerId).toBe('0');
    const r = respond(c.state,'reveal','0');
    expect(r.success,r.error).toBe(true);
    expect(getCurrentPrompt(r.state)).toBeFalsy();
    expect(r.state.core.players['1'].damage).toBe(1);
    expect(r.state.core.objects.endurance.revealed).toBe(true);
    expect(r.state.core.objects.hide.revealed).toBe(true);
    expect(r.events.filter(e=>e.type===E.ATTACK_DECLARED)).toHaveLength(1);
});

it('间歇喷泉先触发无法回避的格挡，再以移除全部燃烧替代掷骰', () => {
    const s = prepared(1710);
    s.core.players['1'].statusTokens.burn = 3;
    place(s,'block',1806,'1',{anchoredToPlayerId:'1',revealed:false});
    const r = cast(s,{targetPlayerId:'1'});
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.objects.block).toBeUndefined();
    expect(r.state.core.players['1'].damage).toBe(0);
    expect(r.state.core.players['1'].statusTokens.burn ?? 0).toBe(0);
    expect(r.state.core.players['1'].discardSpellCardIds).toContain(1806);
    expect(r.events.some(e=>e.type===E.SPELL_ATTACK_ROLLED)).toBe(false);
});

it('恶魔胸甲和闪电之环不能同时保护同一法师', () => {
    const s = prepared(1700);
    place(s,'cuirass',3700,'0',{combatTraitsSource:'config'});
    place(s,'ring',1810,'0',{anchoredToPlayerId:'0',revealed:false});
    const r = runCommand(s,{type:C.REVEAL_ENCHANTMENT,playerId:'0',payload:{objectId:'ring'}});
    expect(r.success).toBe(false);
    expect(r.error).toBe('damageBarrierOccupied');
    expect(r.state.core.players['0'].mana).toBe(60);
});

it.each(['basic', 'object', 'spell'])('%s 回避失败后仍可展示犀牛兽皮，不能再次防御或扣施法费', kind => {
    const s = prepared(1700);
    place(s,'def',kind === 'spell' ? 1819 : 1818,'1',{anchoredToPlayerId:'1',revealed:true,combatProfilesSource:'config'});
    place(s,'hide',1917,'1',{anchoredToPlayerId:'1',revealed:false});
    place(s,'cat',2819,'0',{combatProfilesSource:'config'});
    const first = kind === 'basic' ? runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}})
        : kind === 'spell' ? cast(s,{targetPlayerId:'1'})
        : runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{attackerObjectId:'cat',attackProfileId:'attack-0',targetPlayerId:'1'}});
    expect(first.success,first.error).toBe(true);
    const declined = respond(first.state, 'pass');
    const defense = getPromptOptions(declined.state).find(o=>o.id.startsWith('defend-'));
    expect(defense, JSON.stringify(getPromptOptions(declined.state))).toBeDefined();
    const missed = respond(declined.state, defense!.id);
    expect(missed.success,missed.error).toBe(true);
    expect(missed.state.core.players['1'].damage).toBe(0);
    expect(getPromptOptions(missed.state).map(o=>o.id)).toContain('reveal');
    const end = respond(JSON.parse(JSON.stringify(missed.state)), 'reveal');
    expect(end.success,end.error).toBe(true);
    expect(getCurrentPrompt(end.state)).toBeFalsy();
    expect(end.state.core.objects.hide.revealed).toBe(true);
    expect(end.state.core.players['0'].mana).toBe(first.state.core.players['0'].mana);
    expect(end.state.core.players['1'].damage).toBe(kind === 'basic' ? 1 : kind === 'spell' ? 4 : 2);
});

it.each(['basic','object','spell','area'])('%s 掷骰后再展示，恢复不重投且不重复命中', kind=>{
    const s=prepared(kind==='area'?1707:1700);
    place(s,'wolf',2819,'0',{combatProfilesSource:'config',life:15,armor:0});
    const area=kind==='area';
    place(s,'hide',1917,'1',{revealed:false,...(area?{anchoredToObjectId:'wolf'}:{anchoredToPlayerId:'1'})});
    const first=kind==='basic'?runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}})
        :kind==='object'?runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{
            attackerObjectId:'wolf',attackProfileId:'attack-0',targetPlayerId:'1'}})
        :cast(s,area?{targetZoneId:'a3'}:{targetPlayerId:'1'});
    expect(first.success,first.error).toBe(true);
    const rolled=respond(first.state,'pass');
    expect(rolled.success,rolled.error).toBe(true);
    const saved=JSON.parse(JSON.stringify(rolled.state));
    const prompt=getCurrentPrompt(saved)!;
    expect(prompt?.id).toContain('-rolled');
    expect(area?saved.core.objects.wolf.damage:saved.core.players['1'].damage).toBe(0);
    const end=runCommand(saved,{type:INTERACTION_COMMANDS.RESPOND,playerId:'1',payload:{
        interactionId:prompt.id,optionId:'reveal'}},{...fixedRandom,d:()=>{throw Error('重掷')}});
    expect(end.success,end.error).toBe(true);
    expect(getCurrentPrompt(end.state)).toBeFalsy();
    expect(end.state.core.players['1'].damage).toBe(area?5:kind==='spell'?4:kind==='object'?2:1);
    if(area) {
        expect(end.state.core.objects.wolf.damage).toBe(3);
        expect([...first.events,...rolled.events,...end.events].filter(e=>e.type===E.SPELL_ATTACK_ROLLED)).toHaveLength(2);
    }
});

it.each([['reveal',false],['pass',true]] as const)('本应致死时公牛耐力在投骰后 %s，生命与胜负重新判断', (choice, lethal)=>{
    const s=prepared(1700);
    const target=s.core.players['1'];
    target.damage=target.life-1;
    place(s,'life',1808,'1',{revealed:false,anchoredToPlayerId:'1'});
    const first=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    const rolled=respond(first.state,'pass');
    expect(getCurrentPrompt(rolled.state)?.id).toContain('-rolled');
    expect(rolled.state.sys.gameover).toBeFalsy();
    const r=respond(rolled.state,choice);
    expect(r.success,r.error).toBe(true);
    expect(Boolean(r.state.core.players['1'].defeated)).toBe(lethal);
    expect(Boolean(r.state.sys.gameover)).toBe(lethal);
    expect(r.events.filter(e=>e.type===E.ATTACK_DECLARED)).toHaveLength(1);
});

it('掷骰后犀牛兽皮只挡普通伤害，致命骰面保留',()=>{
    const s=prepared(1700);
    place(s,'hide',1917,'1',{revealed:false,anchoredToPlayerId:'1'});
    const a=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    const rolls=[3,4,6];
    const b=runCommand(a.state,{type:INTERACTION_COMMANDS.RESPOND,playerId:'1',
        payload:{interactionId:getCurrentPrompt(a.state)!.id,optionId:'pass'}},
        {...fixedRandom,d:()=>rolls.shift()!});
    expect(rolls).toHaveLength(0);
    const r=respond(b.state,'reveal');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['1'].damage).toBe(3);
    expect(r.events.find(e=>e.type===E.ATTACK_DECLARED)?.payload).toMatchObject({
        diceResults:[1,1,2], diceCritical:[false,true,true],
    });
});
