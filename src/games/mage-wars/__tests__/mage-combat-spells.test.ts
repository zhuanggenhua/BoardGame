import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, describe, it } from 'vitest';
import { prepared, cast, place, respond } from './helpers/cardScenario';
import { runCommand } from './helpers/domainFlowHarness';
import { MAGE_WARS_COMMANDS as CMD, MAGE_WARS_EVENTS as EVT } from '../domain';
import { isMageWarsIncapacitated } from '../domain/spellRules';
import { reduceEvent } from '../domain/reducer';

describe('法师也是生物 · 战斗咒语', () => {
    it.each([
        [3404, {vampiricNextMelee:true,nextMeleePierceModifier:1}],
        [3407, {swift:true, chargeDiceModifier:1}],
        [3421, {nextMeleePierceModifier:3}],
        [3422, {nextMeleeUnavoidable:true}],
        [3426, {elusive:true}],
    ] as const)('%i 可指定法师，不能指定装备，回合结束移除', (id, expected) => {
        const s = prepared(id);
        place(s,'armor',3703);
        expect(cast(s,{targetObjectId:'armor'}).error).toBe('invalidTargetObject');
        const result = cast(s,{targetPlayerId:'0'});
        expect(result.success,result.error).toBe(true);
        expect(result.state.core.players['0'].temporaryTraits).toMatchObject(expected);
        const next = reduceEvent(result.state.core, {type:EVT.ACTION_READINESS_RESET,payload:{playerId:'0',objectIds:[]},timestamp:1});
        expect(next.players['0'].temporaryTraits).toBeUndefined();
    });
    it('汲血之击用于本次近战，治疗法师后耗尽', () => {
        const s = prepared(3404);
        s.core.players['0'].damage = 5;
        const r = cast(s,{targetPlayerId:'0'});
        expect(r.success,r.error).toBe(true);
        const a = runCommand(r.state,{type:CMD.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
        expect(a.success,a.error).toBe(true);
        expect(a.state.core.players['0'].damage).toBe(5 - Math.ceil(a.state.core.players['1'].damage / 2));
        expect(a.state.core.players['0'].temporaryTraits?.vampiricNextMelee).toBeUndefined();
    });
    it('法师使用战斗怒火后可追加一次快速近战，不能循环', () => {
        const s = prepared(3416);
        const r = cast(s,{targetPlayerId:'0'});
        expect(r.success,r.error).toBe(true);
        const a = runCommand(r.state,{type:CMD.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}});
        expect(a.success,a.error).toBe(true);
        expect(readCurrentMageWarsPrompt(a.state)?.playerId).toBe('0');
        const b = respond(a.state, 'attack:mage-basic-melee:player:1', '0');
        expect(b.success,b.error).toBe(true);
        expect(b.state.core.players['1'].damage).toBeGreaterThan(a.state.core.players['1'].damage);
        expect(readCurrentMageWarsPrompt(b.state)).toBeFalsy();
    });
    it('击倒只持续到目标下次开始行动，不会让其丢失这一整次行动', () => {
        const s = prepared(3424);
        s.core.players['1'].guarding = true;
        const r = cast(s,{targetPlayerId:'1'});
        expect(r.success,r.error).toBe(true);
        expect(isMageWarsIncapacitated(r.state.core.players['1'])).toBe(true);
        expect(r.state.core.players['1'].guarding).toBe(false);
        const a = runCommand({...r.state,core:{...r.state.core,phaseActorId:'1',currentPlayerId:'1'}},
            {type:CMD.DECLARE_ATTACK,playerId:'1',payload:{targetPlayerId:'0'}});
        expect(a.success,a.error).toBe(true);
        expect(isMageWarsIncapacitated(a.state.core.players['1'])).toBe(false);
    });
});
