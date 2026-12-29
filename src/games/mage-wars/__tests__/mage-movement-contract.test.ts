import { describe, expect, it } from 'vitest';
import { MAGE_WARS_COMMANDS as CMD } from '../domain';
import { prepared, cast } from './helpers/cardScenario';
import { runCommand, setupState } from './helpers/domainFlowHarness';
import { moveArenaOccupant } from '../domain/utils';
import { MAGE_IDS } from '../domain/ids';

const move = (state:ReturnType<typeof setupState>, toZoneId:'a1'|'a2'|'a3') =>
    runCommand(state,{type:CMD.MOVE_MAGE,playerId:'0',payload:{toZoneId}});

describe('法师移动后快速行动 · 规则书第11–14页', () => {
    it('普通法师可以走两步，不能走第三步或走两步再守卫', () => {
        const first = move(setupState('creatureAction'),'a2');
        const second = move(first.state,'a1');
        expect(second.success, second.error).toBe(true);
        expect(move(second.state,'a2').success).toBe(false);
        expect(runCommand(second.state,{type:CMD.GUARD,playerId:'0',payload:{}}).success).toBe(false);
    });
    it('进入敌人所在区域只能停止移动，仍能近战一次', () => {
        const s = setupState('creatureAction');
        s.core = moveArenaOccupant(s.core,'1',s.core.players['1'].mageZoneId,'a2');
        s.core.players['1'].mageZoneId = 'a2';
        const first = move(s,'a2');
        expect(move(first.state,'a1').success).toBe(false);
        const hit = {type:CMD.DECLARE_ATTACK,playerId:'0',payload:{targetPlayerId:'1'}} as const;
        const attack = runCommand(first.state, hit);
        expect(attack.success,attack.error).toBe(true);
        expect(runCommand(attack.state,hit).success).toBe(false);
    });
    it('走一步后可用剩余快速行动施法，不花独立快速施法标记', () => {
        const s = prepared(3702);
        const first = move(s,'a2');
        const equip = cast(first.state,{targetPlayerId:'0'});
        expect(equip.success,equip.error).toBe(true);
        expect(equip.state.core.players['0'].quickcastReady).toBe(true);
        expect(move(equip.state,'a1').success).toBe(false);
    });
    it('迅捷法师可移动两格后守卫，不能移动三格', () => {
        const s = prepared(3407,MAGE_IDS.BEASTMASTER_APPRENTICE);
        s.core = moveArenaOccupant(s.core,'1',s.core.players['1'].mageZoneId,'d1');
        s.core.players['1'].mageZoneId = 'd1';
        const r = cast(s,{targetPlayerId:'0'});
        const second = move(move(r.state,'a2').state,'a1');
        expect(second.success,second.error).toBe(true);
        expect(move(second.state,'a2').success).toBe(false);
        expect(runCommand(second.state,{type:CMD.GUARD,playerId:'0',payload:{}}).success).toBe(true);
    });
});
