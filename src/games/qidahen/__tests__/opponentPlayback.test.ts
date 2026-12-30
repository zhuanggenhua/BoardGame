import { act, renderHook, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatchState } from '../../../engine/types';
import { createInitialCore } from '../domain/initialCoreSetup';
import type { QidahenCore } from '../domain/types';
import { describeOpponentSteps, useOpponentPlayback } from '../ui/opponentPlayback';

const start = ():QidahenCore => {
    const core = createInitialCore(['0','1','2']);
    return {...core, currentPlayer:core.factions.jin.playerId, actionWheelPosition:'wheel-new-year',
        factionSelection:null, scenarioVote:null, pendingScenarioCharacterChoices:[], pendingScenarioArmamentChoices:[]};
};
const board = (core:QidahenCore)=>({core,sys:{}} as MatchState<QidahenCore>);
afterEach(()=>{cleanup();vi.useRealTimers();});

describe('对手回合旁观',()=>{
    it('只使用公开结果，选择手牌和暗兵细节不构成行动',()=>{
        const core=start();
        const viewer=core.factions.ming.playerId;
        const hidden={...core,selectedPaymentCardIds:['秘密支付'],actionLog:[{id:'new',text:'暗兵炮兵4级',faction:'jin' as const}]};
        expect(describeOpponentSteps(core,hidden,viewer)).toEqual([]);
        const next={...hidden,actionWheelPosition:'wheel-reclaim'};
        const steps=describeOpponentSteps(core,next,viewer);
        expect(steps[0].text).toContain('开垦');
        expect(JSON.stringify(steps)).not.toMatch(/秘密|暗兵|炮兵/);
        expect(describeOpponentSteps(core,next,core.currentPlayer)).toEqual([]);
    });
    it('合并同步的宣战排在区域变化之后，并使用实际进攻方',()=>{
        const core=start(),viewer=core.factions.ming.playerId;
        const before={...core,currentPlayer:core.factions.mongol.playerId};
        const pendingTargetAction={sourceRegionId:'from',sourceRegionName:'建州',targetRuntimeRegionId:'to',
            targetRegionName:'辽东',battleStep:'defender-declaration',attackerFactionId:'jin'} as QidahenCore['pendingTargetAction'];
        const next={...core,pendingTargetAction,regions:core.regions.map(r=>({...r,troops:r.troops+1}))};
        const steps=describeOpponentSteps(before,next,viewer);
        expect(steps[0].actor).toBe('mongol');
        expect(steps.at(-1)).toMatchObject({actor:'jin',route:['from','to']});
        expect(describeOpponentSteps(next,{...next},viewer)).toEqual([]);
        const hook=renderHook(s=>useOpponentPlayback(s,viewer,false,false),{initialProps:board(next)});
        expect(hook.result.current.frame?.route).toEqual(['from','to']);
        act(()=>hook.result.current.skip());
        hook.rerender(board({...next}));
        expect(hook.result.current.frame).toBeUndefined();
    });
    it('分批到达的行动依次显示，暂停不跳帧，加速和接手不修改对局状态',()=>{
        vi.useFakeTimers();
        const core=start(),viewer=core.factions.ming.playerId;
        const first={...core,actionWheelPosition:'wheel-reclaim'};
        const place=core.regions.find(r=>!r.isLogicalRegion)!;
        const next={...first,currentPlayer:viewer,regions:first.regions.map(r=>r.id===place.id?{...r,population:r.population+1}:r)};
        const hook=renderHook((s)=>useOpponentPlayback(s,viewer,false,false),{initialProps:board(core)});
        hook.rerender(board(first));
        act(()=>hook.result.current.setSpeed(0));
        hook.rerender(board(next));
        act(()=>vi.advanceTimersByTime(8000));
        expect(hook.result.current.remaining).toBe(2);
        expect(hook.result.current.frame?.snapshot).toBe(first);
        act(()=>hook.result.current.setSpeed(4));
        act(()=>vi.advanceTimersByTime(500));
        expect(hook.result.current.frame?.places).toEqual([place.id]);
        expect(hook.result.current.waiting).toBe(true);
        act(()=>hook.result.current.skip());
        expect(hook.result.current.frame).toBeUndefined();
        expect(next.currentPlayer).toBe(viewer);
        expect(hook.result.current.handoff).toMatchObject({text:'轮到你行动',faction:{id:'ming'}});
        act(()=>{window.dispatchEvent(new Event('pointerdown'));});
        expect(hook.result.current.handoff).toBeNull();
    });
    it('轮盘行动完整播完才移交，开局和后续同步不重复提示',()=>{
        vi.useFakeTimers();
        const core=start(),viewer=core.factions.ming.playerId;
        const next={...core,currentPlayer:viewer,actionWheelPosition:'wheel-reclaim'};
        const hook=renderHook(s=>useOpponentPlayback(s,viewer,false,false),{initialProps:board(core)});
        expect(hook.result.current.handoff).toBeNull();
        hook.rerender(board(next));
        expect(hook.result.current.handoff).toBeNull();
        act(()=>vi.advanceTimersByTime(1950));
        expect(hook.result.current.handoff?.text).toBe('轮到你行动');
        act(()=>vi.advanceTimersByTime(2200));
        hook.rerender(board({...next}));
        expect(hook.result.current.handoff).toBeNull();
    });
    it('上一帧已经消耗的阅读时间不会扣掉下一帧的停留时间',()=>{
        vi.useFakeTimers();
        const core=start(),viewer=core.factions.ming.playerId;
        const hook=renderHook((s)=>useOpponentPlayback(s,viewer,false,false),{initialProps:board(core)});
        hook.rerender(board({...core,actionWheelPosition:'wheel-reclaim'}));
        hook.rerender(board({...core,actionWheelPosition:'wheel-recruit-train'}));
        act(()=>vi.advanceTimersByTime(1850));
        expect(hook.result.current.remaining).toBe(1);
        act(()=>vi.advanceTimersByTime(1750));
        expect(hook.result.current.frame?.text).toContain('征兵');
        act(()=>vi.advanceTimersByTime(100));
        expect(hook.result.current.remaining).toBe(0);
    });
    it('跳过持续到交还操作，下一轮恢复播放，战斗交由战场接管',()=>{
        vi.useFakeTimers();
        const core=start(),viewer=core.factions.ming.playerId;
        const hook=renderHook(({state,battle})=>useOpponentPlayback(state,viewer,battle,false),
            {initialProps:{state:board(core),battle:false}});
        const move=(id:string,player=core.currentPlayer,battle=false)=>hook.rerender({state:board({...core,actionWheelPosition:id,currentPlayer:player}),battle});
        move('wheel-reclaim');
        act(()=>hook.result.current.skip());
        move('wheel-recruit-train');
        expect(hook.result.current.frame).toBeUndefined();
        move('wheel-recruit-train',viewer);
        move('wheel-recruit-train');
        move('wheel-military-farm');
        expect(hook.result.current.frame?.text).toContain('军屯');
        move('wheel-military-farm',core.currentPlayer,true);
        expect(hook.result.current.remaining).toBe(1);
        act(()=>vi.advanceTimersByTime(3000));
        expect(hook.result.current.remaining).toBe(0);
    });
});
