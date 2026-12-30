import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { fixedRandom, runCommand } from './helpers/domainFlowHarness';
import { place, prepared, respond } from './helpers/cardScenario';

it.each([false,true])('FAQ 16 攻击逆转由原攻击者吸血，受到致死伤害时不能自救 %s', lethal => {
    const s = prepared(1700);
    const mage = s.core.players['0'];
    mage.baseMeleeDice = 6;
    if (lethal) mage.damage = mage.life - 6;
    place(s,'blood',1910,'0',{anchoredToPlayerId:'0',revealed:true});
    place(s,'reverse',1904,'1',{anchoredToPlayerId:'1',revealed:false});
    const a = runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
    expect(a.success,a.error).toBe(true);
    const r = respond(a.state,'reveal');
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0'].damage).toBe(lethal ? mage.life : 3);
    expect(r.state.core.players['1'].damage).toBe(0);
    if (lethal) expect(r.state.sys.gameover?.winner).toBe('1');
});

it.each([6,7,10,11])('闪电之环保护法师，武器攻击时反伤和效果骰 %i 作用于装备者', roll => {
    const s = prepared(1700);
    place(s,'staff',3704,'0',{combatProfilesSource:'config'});
    place(s,'ring',1810,'1',{anchoredToPlayerId:'1',revealed:true});
    const a = runCommand(s,{type:C.DECLARE_EQUIPMENT_ATTACK,playerId:'0',payload:{
        equipmentObjectId:'staff',attackProfileId:'attack-0',targetPlayerId:'1',
    }},{...fixedRandom,d:n=>n===12?roll:3});
    expect(a.success,a.error).toBe(true);
    const {objects,players} = a.state.core;
    expect(a.events.find(e=>e.type===E.DAMAGE_BARRIER_TRIGGERED)?.payload).toMatchObject({attackerId:'0',effectDieResult:roll});
    expect(players['0'].damage).toBe(2);
    expect(objects.staff.damage).toBe(0);
    expect(players['0'].statusTokens.daze ?? 0).toBe(roll>=7 && roll<=10 ? 1 : 0);
    expect(players['0'].statusTokens.stun ?? 0).toBe(roll>=11 ? 1 : 0);
    expect(objects.ring.damageBarrierAttackerIdsThisRound).toEqual(['0']);
});
