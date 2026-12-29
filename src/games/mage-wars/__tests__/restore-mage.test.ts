import { expect, it } from 'vitest';
import { prepared } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { MAGE_IDS, MAGE_WARS_MAGE_ABILITY_IDS as A } from '../domain/ids';
import { buildMageWarsAiLegalActions } from '../ai';
import { buildMageWarsMageAbilityActivationOpportunity } from '../domain/mageAbilityRuntime';
const restore = (abilityId: typeof A[keyof typeof A]) => ({
    type:C.USE_MAGE_ABILITY,playerId:'0',payload:{abilityId,targetPlayerId:'0',manaCost:4,statusTokenIds:['burn' as const]},
});
it('女祭司可复原自己，候选可从棋盘和 AI 进入，移除同名全部标记',()=>{
    const s=prepared(3418,MAGE_IDS.PRIESTESS_APPRENTICE);
    s.core.players['0'].statusTokens={burn:2,weak:1};
    const action=restore(A.PRIESTESS_RESTORE_STANDARD);
    const opportunity=buildMageWarsMageAbilityActivationOpportunity({state:s,playerId:'0',abilityId:action.payload.abilityId});
    expect(opportunity?.choice?.candidates.some(c=>c.value?.targetPlayerId==='0' && !c.disabled)).toBe(true);
    expect(buildMageWarsAiLegalActions({state:s,playerId:'0'}).some(a=>a.commands[0]?.type===C.USE_MAGE_ABILITY)).toBe(true);
    expect(runCommand(s,{...action,payload:{...action.payload,manaCost:2}}).success).toBe(false);
    const r=runCommand(s,action);
    expect(r.success,r.error).toBe(true);
    expect(r.state.core.players['0']).toMatchObject({mana:56,actionReady:false,quickcastReady:true,statusTokens:{weak:1}});
    expect(r.state.core.players['0'].statusTokens.burn).toBeFalsy();
});
it('移动后只能用快速复原',()=>{
    const s=prepared(3418,MAGE_IDS.PRIESTESS_APPRENTICE);
    s.core.players['0'].statusTokens={burn:2};
    const moved=runCommand(s,{type:C.MOVE_MAGE,playerId:'0',payload:{toZoneId:'b3'}});
    expect(moved.success,moved.error).toBe(true);
    expect(runCommand(moved.state,restore(A.PRIESTESS_RESTORE_STANDARD)).success).toBe(false);
    const quick=runCommand(moved.state,restore(A.PRIESTESS_RESTORE_QUICK));
    expect(quick.success,quick.error).toBe(true);
    expect(quick.state.core.players['0'].statusTokens.burn).toBeFalsy();
    expect(runCommand(quick.state,{type:C.GUARD,playerId:'0',payload:{}}).success).toBe(false);
});
