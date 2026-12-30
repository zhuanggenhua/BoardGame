import { it, expect } from 'vitest';
import { MAGE_WARS_COMMANDS as C } from '../domain';
import { buildMageWarsAiLegalActions } from '../ai';
import { buildMageWarsSpellCastActions } from '../domain/spellCastRuntime';
import { runCommand, setupState } from './helpers/domainFlowHarness';
import { declineGift } from './helpers/cardScenario';

it.each([false,true])('规则第 33 页，移动后快速召唤使用剩余行动，标记可用为 %s', ready => {
    const s = setupState('creatureAction');
    Object.assign(s.core.players['0'],{mana:20,quickcastReady:ready,preparedSpellCardIds:[2812,2906],preparedSpellSlots:2});
    const moved = runCommand(s,{type:C.MOVE_MAGE,playerId:'0',payload:{toZoneId:'a2'}});
    expect(moved.success,moved.error).toBe(true);
    const first = runCommand(moved.state,{type:C.CAST_SPELL,playerId:'0',
        payload:{spellCardId:2812,manaCost:5,targetZoneId:'a2'}});
    expect(first.success,first.error).toBe(true);
    const after = declineGift(first);
    expect(after.state.core.players['0']).toMatchObject({quickSummonRound:s.core.turnNumber,
        quickcastReady:ready,actionReady:false,mana:15});
    expect(runCommand(after.state,{type:C.CAST_SPELL,playerId:'0',
        payload:{spellCardId:2906,manaCost:5,targetZoneId:'a2',useQuickSummon:true}}).success).toBe(false);
});

it.each([2812,3417,3702])('行动阶段 %i 的两种施法方式在棋盘、AI 和服务端一致', spellCardId => {
    const state = setupState('creatureAction');
    Object.assign(state.core.players['0'],{mana:20,spellbookEntries:[{spellCardId,count:1}],preparedSpellCardIds:[spellCardId],preparedSpellSlots:1});
    const args = {state,playerId:'0',spellCardId};
    const actions = buildMageWarsSpellCastActions(args);
    expect(actions.map(a=>a.mode)).toEqual(['default',spellCardId===2812?'quickSummon':'normal']);
    const ai = buildMageWarsAiLegalActions(args).flatMap(a=>a.commands).filter(c=>c.type===C.CAST_SPELL);
    for (const {mode,opportunity} of actions) {
        const cmd = opportunity.choice?.candidates.find(c=>!c.disabled && !c.stale)?.commands?.[0];
        expect(cmd).toBeDefined();
        expect(ai.map(c=>c.payload)).toContainEqual(cmd!.payload);
        const r = runCommand(state,{type:C.CAST_SPELL,playerId:'0',
            payload:cmd!.payload as import('../domain/commands').MageWarsCastSpellCommand['payload']});
        expect(r.success,r.error).toBe(true);
        const quick = mode==='quickSummon' || (mode==='default' && spellCardId!==2812);
        expect(r.state.core.players['0']).toMatchObject({actionReady:quick,quickcastReady:!quick});
    }
});
