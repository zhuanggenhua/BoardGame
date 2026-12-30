import { expect, it } from 'vitest';
import { prepared, place, cast } from './helpers/cardScenario';
import { moveArenaOccupant } from '../domain/utils';
import { buildMageWarsSpellCastOpportunity } from '../domain/spellCastRuntime';
import { buildMageWarsAiLegalActions } from '../ai';

it.each([1823,1907])('后手施放陷阱 %i 按实际控制者判断敌方，迁移同样生效',id=>{
    const s=prepared(id);
    s.core.currentPlayerId='1';
    s.core.phaseActorId='0';
    s.core=moveArenaOccupant(s.core,'1','a3','a2');
    s.core.players['1'].mageZoneId='a2';
    expect(cast(s,{manaCost:2,targetZoneId:'a2'}).error).toBe('invalidTargetZone');
    const ok=cast(s,{manaCost:2,targetZoneId:'a3'});
    expect(ok.success,ok.error).toBe(true);
    const other=prepared(3412);
    place(other,'trap',id,'0',{anchoredToZoneId:'a2',zoneId:'a2',revealed:false});
    const result=cast(other,{targetObjectId:'trap',newTargetZoneId:'a3',manaCost:1});
    expect(result.error).toBe('invalidNewTarget');
});

it.each([1811,1821])('%i 可随结界迁移改附法师，棋盘和 AI 都有该目标', id=>{
    const state=prepared(3412);
    place(state,'ward',id,'0',{anchoredToPlayerId:'1',revealed:false});
    const args={state,playerId:'0',spellCardId:3412};
    const payload={targetObjectId:'ward',newTargetPlayerId:'0',manaCost:1};
    expect(buildMageWarsSpellCastOpportunity(args)?.choice?.candidates.some(c=>!c.disabled
        && c.value?.newTargetPlayerId==='0' && c.value?.targetObjectId==='ward')).toBe(true);
    expect(buildMageWarsAiLegalActions(args).flatMap(a=>a.commands).map(c=>c.payload)).toContainEqual(expect.objectContaining(payload));
    const result=cast(state,payload);
    expect(result.success,result.error).toBe(true);
    expect(result.state.core.objects.ward.anchoredToPlayerId).toBe('0');
});

it.each([3409,3412])('%i 不能把闪电之环叠到已有屏障的宿主',id=>{
    const s=prepared(id);
    place(s,'barrier',3700,'1',{combatTraitsSource:'config'});
    place(s,'ring',1810,'0',{anchoredToPlayerId:'0',revealed:true});
    expect(cast(s,{targetObjectId:'ring',newTargetPlayerId:'1',manaCost:id===3409?16:2}).error).toBe('invalidNewTarget');
});
