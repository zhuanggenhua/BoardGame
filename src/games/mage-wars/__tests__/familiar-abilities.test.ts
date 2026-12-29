import { it, expect } from 'vitest';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { stripStateForTransport } from '../../../engine/transport/stateProjection';
import { engineConfig } from '../game';
import { prepared, place } from './helpers/cardScenario';
import { runCommand, finishCreatureAction } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { MAGE_WARS_OBJECT_ABILITY_IDS as A } from '../domain/ids';
import { isMageWarsFlyingArenaObject } from '../domain/spellRules';

it('2902 激活时付一法力飞行，行动结束落地', () => {
    const s=prepared(3410);
    place(s,'bat',2902);
    const cmd={type:CMD.USE_ARENA_OBJECT_ABILITY,playerId:'0',payload:{
        objectId:'bat',abilityId:A.VAMPIRESS_FLIGHT,manaCost:1}} as const;
    const r=runCommand(s,cmd);
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0'].mana).toBe(59);
    expect(r.state.core.objects.bat.actionReady).toBe(true);
    expect(isMageWarsFlyingArenaObject(r.state.core.objects.bat,r.state.core)).toBe(true);
    expect(runCommand(r.state,cmd).success).toBe(false);
    const moved=runCommand(r.state,{type:CMD.MOVE_ARENA_OBJECT,playerId:'0',payload:{objectId:'bat',toZoneId:'a2'}});
    expect(moved.success,moved.error).toBe(true);
    const end=finishCreatureAction(moved.state,'0');
    expect(isMageWarsFlyingArenaObject(end.core.objects.bat,end.core)).toBe(false);
    expect(end.core.objects.bat.actionReady).toBe(false);
});

it('2908 窥视只向操作方展示目标，不公开或支付结界，不影响其他暗牌', () => {
    const s=prepared(3410);
    place(s,'raven',2908);
    for (const id of ['secret','other']) place(s,id,1807,'1',{revealed:false,anchoredToPlayerId:'0'});
    const view=(state:typeof s, viewer:string|null) =>
        (stripStateForTransport(applyPlayerViewToState(engineConfig,state,viewer)) as typeof s).core.objects;
    expect(view(s,'0').secret.sourceSpellCardId).toBe(0);
    const r=runCommand(s,{type:CMD.USE_ARENA_OBJECT_ABILITY,playerId:'0',payload:{
        objectId:'raven',abilityId:A.RAVEN_EYE,manaCost:0,targetObjectId:'secret'}});
    expect(r.success,r.error).toBe(true);
    expect(view(r.state,'0').secret).toMatchObject({sourceSpellCardId:1807,revealed:false});
    expect(view(r.state,'0').other.sourceSpellCardId).toBe(0);
    expect(view(r.state,null).secret.sourceSpellCardId).toBe(0);
    expect(r.state.core.players['1'].mana).toBe(s.core.players['1'].mana);
    expect(r.state.core.objects.raven.actionReady).toBe(false);
});
