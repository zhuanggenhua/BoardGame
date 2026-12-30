import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { stripStateForTransport } from '../../../engine/transport/stateProjection';
import { engineConfig } from '../game';
import { resolveMageWarsEnchantmentRevealManaCost } from '../domain/spellRules';
import { expect, it } from 'vitest';
import { cast, place, prepared, respond } from './helpers/cardScenario';
import { getPromptOptions } from './helpers/domainFlowHarness';
import { MAGE_WARS_EVENTS as E } from '../domain';

function setup() {
    const s=prepared(1808);
    s.core.players['1'].mana=20;
    place(s,'target',2819,'1');
    place(s,'nullify',1901,'1',{anchoredToObjectId:'target',revealed:false});
    place(s,'redirect',1905,'1',{anchoredToObjectId:'target',revealed:false});
    return s;
}
it.each(['redirect','nullify'])('两张强制反制可先选 %s，均拒付后原法术只支付和生效一次',first=>{
    const r=cast(setup(),{targetObjectId:'target'});
    expect(r.success,r.error).toBe(true);
    expect(getPromptOptions(r.state).map(o=>o.id).sort()).toEqual(['first:nullify','first:redirect']);
    const a=respond(JSON.parse(JSON.stringify(r.state)),'first:'+first);
    expect(a.success,a.error).toBe(true);
    const b=respond(a.state,'decline-payment');
    expect(b.success,b.error).toBe(true);
    expect(b.state.core.objects[first]).toBeUndefined();
    expect(b.state.core.objects[first==='redirect'?'nullify':'redirect']).toBeDefined();
    expect(b.state.core.players['0'].mana).toBe(58);
    const end=respond(b.state,'decline-payment');
    expect(end.success,end.error).toBe(true);
    expect(end.state.core.players['0'].mana).toBe(58);
    expect(end.state.core.players['1'].mana).toBe(20);
    expect(end.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1901,1905]);
    expect(Object.values(end.state.core.objects).filter(o=>o.sourceSpellCardId===1808)).toHaveLength(1);
    expect([r,a,b,end].flatMap(x=>x.events).filter(e=>e.type===E.SPELL_CAST_STARTED)).toHaveLength(1);
    expect(readCurrentMageWarsPrompt(end.state)).toBeFalsy();
});
it('同时触发的三张反制中先结算厄运，退款回书仅一次',()=>{
    const s=setup();
    place(s,'jinx',1825,'1',{anchoredToPlayerId:'0',revealed:false});
    const r=cast(s,{targetObjectId:'target'});
    const end=respond(respond(r.state,'first:jinx').state,'reveal');
    expect(end.success,end.error).toBe(true);
    expect(end.state.core.players['0'].mana).toBe(60);
    expect(end.state.core.players['1'].mana).toBe(19);
    expect(end.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1825,1901,1905]);
    expect(Object.keys(end.state.core.objects)).toEqual(['target']);
    expect(readCurrentMageWarsPrompt(end.state)).toBeFalsy();
});
it('对友军施法仍会触发对方放置的法力失效',()=>{
    const s=prepared(1808);
    place(s,'target',2819);
    place(s,'counter',1901,'1',{anchoredToObjectId:'target',revealed:false});
    const r=respond(cast(s,{targetObjectId:'target'}).state,'reveal');
    expect(r.events.some(e=>e.type===E.SPELL_COUNTERED)).toBe(true);
    expect(r.state.core.players['0'].mana).toBe(58);
});

it('反制排序的恢复数据对双方和旁观者隐藏施法者的暗置结界',()=>{
    const r=cast(setup(),{targetObjectId:'target'});
    for(const viewer of ['0','1',null]){
        const view=stripStateForTransport(applyPlayerViewToState(engineConfig,r.state,viewer)) as typeof r.state;
        const sys=JSON.stringify(view.sys);
        if(viewer!=='0') expect(sys).not.toContain('"spellCardId":1808');
        if(viewer!=='1'){
            expect(sys).not.toContain('法力失效');
            expect(sys).not.toContain('魔法逆转');
        }
    }
});

const prices = { jinx: 1, nullify: 2, redirect: 5 };
type Counter = keyof typeof prices;
const counters = Object.keys(prices) as Counter[];
// 三张同时触发。第一张成功、前一至两张拒付、全部拒付，共 21 个顺序用例。
const paths = counters.flatMap(first => [
    [first],
    ...counters.filter(second => second !== first).flatMap(second => {
        const third = counters.find(id => id !== first && id !== second)!;
        return [[first, second], [first, second, third], [first, second, third, 'pass' as const]];
    }),
]);
it.each(paths.map(path => ({path})))('多重反制按顺序处理 $path，每次选择后恢复快照', ({path}) => {
    const s = setup();
    place(s,'jinx',1825,'1',{anchoredToPlayerId:'0',revealed:false});
    let r = cast(s,{targetObjectId:'target'});
    const events = [...r.events];
    function answer(option: string) {
        r = respond(JSON.parse(JSON.stringify(r.state)),option);
        expect(r.success, r.error).toBe(true);
        events.push(...r.events);
    }
    const paid = path.at(-1)!;
    for (const [i, id] of path.entries()) {
        if (id === 'pass') break;
        if (i < 2) answer('first:' + id);
        answer(id === paid ? id === 'redirect' ? 'redirect' : 'reveal' : 'decline-payment');
    }
    const {players, objects} = r.state.core;
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
    expect(players['0'].mana).toBe(paid === 'jinx' ? 60 : 58);
    expect(players['1'].mana).toBe(20 - (paid === 'pass' ? 0 : prices[paid]));
    expect([...players['1'].discardSpellCardIds].sort()).toEqual([1825,1901,1905]);
    expect(events.filter(e=>e.type===E.SPELL_CAST_STARTED)).toHaveLength(1);
    expect(events.filter(e=>e.type===E.ENCHANTMENT_REVEALED)).toHaveLength(3);
    expect(events.filter(e=>e.type===E.SPELL_COUNTERED || e.type===E.SPELL_REDIRECTED)).toHaveLength(Number(paid !== 'pass'));
    const attached = Object.values(objects).filter(o=>o.sourceSpellCardId===1808);
    expect(attached).toHaveLength(Number(paid==='pass'||paid==='redirect'));
    if (paid==='redirect') expect(attached[0].anchoredToPlayerId).toBe('0');
    if (paid==='pass') expect(attached[0].anchoredToObjectId).toBe('target');
});

it('只有一点法力时先展示付不起的法力失效，仍可支付厄运',()=>{
    const s=setup();
    s.core.players['1'].mana=1;
    place(s,'jinx',1825,'1',{anchoredToPlayerId:'0',revealed:false});
    const start=cast(s,{targetObjectId:'target'});
    const first=respond(start.state,'first:nullify');
    const declined=respond(first.state,getPromptOptions(first.state)[0].id);
    expect(declined.state.core.objects.jinx).toBeDefined();
    const second=respond(declined.state,'first:jinx');
    const end=respond(second.state,'reveal');
    expect(end.success,end.error).toBe(true);
    expect(end.state.core.players['0'].mana).toBe(60);
    expect(end.state.core.players['1'].mana).toBe(0);
    expect(end.state.core.players['1'].discardSpellCardIds.sort()).toEqual([1825,1901,1905]);
});

it('奥术戒指抵扣法力失效时消耗本轮次数，后续另一张超魔结界不能再次减费',()=>{
    const s = setup();
    place(s,'ring',3713,'1',{combatTraitsSource:'config'});
    place(s,'next',1901,'1',{anchoredToPlayerId:'1',revealed:false});
    const start=cast(s,{targetObjectId:'target'});
    const a=respond(start.state,'first:nullify');
    const end=respond(a.state,'reveal');
    expect(end.success,end.error).toBe(true);
    expect(end.state.core.players['1'].mana).toBe(19);
    expect(end.events.filter(e=>e.type===E.SPELL_COST_REDUCTION_USED)).toHaveLength(1);
    expect(resolveMageWarsEnchantmentRevealManaCost(end.state.core,end.state.core.objects.next)).toBe(2);
});
