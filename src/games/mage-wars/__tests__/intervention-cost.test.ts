import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, it } from 'vitest';
import { prepared, place, cast, respond } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';

function intervention(id: number) {
    const s=prepared(id);
    s.core.players['1'].mana=20;
    place(s,'divine',1812,'1',{revealed:false,anchoredToPlayerId:'1'});
    return s;
}

it.each(['a3','a2','d1'] as const)('1812 目标传送到 %s，法术仍扣费弃置，原目标不受影响',zone=>{
    const s=intervention(1700);
    const pending=cast(s,{targetPlayerId:'1'});
    expect(pending.state.core.players['0'].mana).toBe(52);
    const revealed=respond(pending.state,'reveal');
    const r=respond(revealed.state,'teleport:'+zone);
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['1']).toMatchObject({mageZoneId:zone,damage:0});
    expect(r.state.core.players['0']).toMatchObject({mana:52,preparedSpellCardIds:[],discardSpellCardIds:[1700],quickcastReady:false});
    expect(r.events.some(e=>e.type===E.SPELL_ATTACK_ROLLED)).toBe(false);
});
it('1812 原地传送令近战失手，移除守卫并消耗攻击行动',()=>{
    const s=intervention(3410);
    s.core.players['1'].guarding=true;
    const pending=runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    const revealed=respond(pending.state,'reveal');
    const r=respond(revealed.state,'teleport:a3');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['1']).toMatchObject({damage:0,guarding:false});
    expect(r.state.core.players['0'].actionReady).toBe(false);
    expect(r.events.some(e=>e.type===E.ATTACK_MISSED)).toBe(true);
});
it('施法先支付，剩余法力不足时不可再揭示自己的干涉',()=>{
    const s=prepared(1700);
    s.core.players['0'].mana=10;
    place(s,'divine',1812,'0',{revealed:false,anchoredToPlayerId:'0'});
    const r=cast(s,{targetPlayerId:'1'});
    expect(readCurrentMageWarsPrompt(r.state)).toBeFalsy();
    expect(r.state.core.players['1'].damage).toBe(6);
});
