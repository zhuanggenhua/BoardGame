import { expect, it } from 'vitest';
import { prepared, place, cast } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { MAGE_WARS_OBJECT_ABILITY_IDS as A, MAGE_IDS } from '../domain/ids';
import { resolveMageWarsObjectEffectiveArmor } from '../domain/spellRules';
import { resolveMageWarsMageEquipmentArmor } from '../domain/damageRules';

it('3712 皇冠不给佩戴者护甲，支付两点法力给活体生物放可叠加的永久护甲记号',()=>{
    const s=prepared(3712,MAGE_IDS.PRIESTESS_APPRENTICE);
    place(s,'cat',2906,'0',{armor:0});
    const r=cast(s,{targetPlayerId:'0'});
    const state=r.state;
    const crown=Object.values(state.core.objects).find(o=>o.sourceSpellCardId===3712)!;
    expect(resolveMageWarsMageEquipmentArmor(state.core,'0')).toBe(0);
    const cmd={type:C.USE_ARENA_OBJECT_ABILITY,playerId:'0',payload:{objectId:crown.id,abilityId:A.GUARDIAN_CROWN,targetObjectId:'cat',manaCost:2}} as const;
    for(const round of [1,2]){
        state.core.turnNumber=round;
        state.core.players['0'].actionReady=true;
        state.core.activeCreatureAction=undefined;
        const next=runCommand(state,cmd);
        expect(next.success,next.error).toBe(true);
        state.core=next.state.core;
        expect(resolveMageWarsObjectEffectiveArmor(state.core,state.core.objects.cat)).toBe(round);
        expect(state.core.players['0'].mana).toBe(59-2*round);
        expect(state.core.players['0'].actionReady).toBe(false);
        state.core.players['0'].actionReady=true;
        expect(runCommand(state,cmd).success).toBe(false);
    }
});
it('2224 束缚法师、提供稳固，原地传送摧毁藤蔓，移动恢复',()=>{
    const s=prepared(2224);
    const r=cast(s,{targetPlayerId:'0'});
    expect(r.success,r.error).toBe(true);
    const state=r.state;
    const vine=Object.values(state.core.objects).find(o=>o.sourceSpellCardId===2224)!;
    expect(vine.anchoredToPlayerId).toBe('0');
    const move={type:C.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}} as const;
    const reset=(id:number)=>{
        Object.assign(state.core.players['0'],{actionReady:true,quickcastReady:true,preparedSpellCardIds:[id],spellbookEntries:[{spellCardId:id,count:1}]});
        state.core.activeCreatureAction=undefined;
    };
    reset(3425);
    expect(runCommand(state,move).error).toBe('objectCrippled');
    expect(cast(state,{targetPlayerId:'0',pushToZoneId:'a2'}).error).toBe('targetUnmovable');
    reset(3424);
    expect(cast(state,{targetPlayerId:'0'}).error).toBe('targetStable');
    reset(3410);
    const escaped=cast(state,{targetPlayerId:'0',targetZoneId:'a3',manaCost:3});
    expect(escaped.success,escaped.error).toBe(true);
    expect(escaped.state.core.objects[vine.id]).toBeUndefined();
    expect(runCommand(escaped.state,move).success).toBe(true);
});
