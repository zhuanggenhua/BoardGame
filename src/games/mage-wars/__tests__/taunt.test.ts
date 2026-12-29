import { expect, it } from 'vitest';
import { MAGE_WARS_COMMANDS as C, MAGE_WARS_EVENTS as E } from '../domain';
import { reduceEvent } from '../domain/reducer';
import { prepared, place } from './helpers/cardScenario';
import { fixedRandom, runCommand } from './helpers/domainFlowHarness';

it.each([6,7])('索斯鲁柯噬咬效果骰 %i，7+ 嘲讽，不能误记为眩晕',roll=>{
    const s = prepared(2819);
    place(s,'ferret',2821,'0',{combatProfilesSource:'config'});
    const result = runCommand(s,{type:C.DECLARE_OBJECT_ATTACK,playerId:'0',payload:{
        attackerObjectId:'ferret',attackProfileId:'attack-0',targetPlayerId:'1',
    }},{...fixedRandom,d:sides=>sides===12?roll:3});
    expect(result.success,result.error).toBe(true);
    const p = result.state.core.players['1'];
    expect(p.tauntedBy).toBe(roll >= 7 ? 'ferret' : undefined);
    expect(p.statusTokens.daze).toBeFalsy();
});

it('嘲讽只强制同区合法近战，嘲讽来源激活或目标行动结束时移除',()=>{
    const s = prepared(2819);
    place(s,'ferret',2821,'1');
    s.core.players['0'].tauntedBy = 'ferret';
    expect(runCommand(s,{type:C.GUARD,playerId:'0',payload:{}}).error).toBe('tauntRequired');
    expect(runCommand(s,{type:C.DECLARE_ATTACK,playerId:'0',payload:{targetObjectId:'ferret'}}).success).toBe(true);
    const activated = reduceEvent(s.core,{type:E.CREATURE_ACTION_STARTED,payload:{playerId:'1',objectId:'ferret',deferredStatusTokenCounts:{}},timestamp:1});
    expect(activated.players['0'].tauntedBy).toBeUndefined();
    const ended = reduceEvent(s.core,{type:E.CREATURE_ACTION_ENDED,payload:{playerId:'0'},timestamp:2});
    expect(ended.players['0'].tauntedBy).toBeUndefined();
    s.core.objects.ferret.zoneId='b3';
    expect(runCommand(s,{type:C.GUARD,playerId:'0',payload:{}}).success).toBe(true);
});
