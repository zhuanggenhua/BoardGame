import { act, renderHook, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatchState } from '../../../engine/types';
import { createInitialCore } from '../domain/initialCoreSetup';
import type { QidahenCore } from '../domain/types';
import { placementChanges, blockOrders, describeOpponentSteps, useOpponentPlayback } from '../ui/opponentPlayback';
import { QIDAHEN_SOUNDS } from '../audio.config';

const playSound = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/audio/useGameAudio', () => ({ playSound }));

const start = ():QidahenCore => {
    const core = createInitialCore(['0','1','2']);
    return {...core, currentPlayer:core.factions.jin.playerId, actionWheelPosition:'wheel-new-year',
        factionSelection:null, scenarioVote:null, pendingScenarioCharacterChoices:[], pendingScenarioArmamentChoices:[]};
};
const board = (core:QidahenCore)=>({core,sys:{}} as MatchState<QidahenCore>);
afterEach(()=>{cleanup();vi.useRealTimers();});

describe('本方建设反馈', () => {
    it('同一地区增兵、开垦按真实增量入场，同状态重绘不重播', () => {
        const before = start();
        const r = before.regions.find(region => !region.isLogicalRegion)!;
        const after = { ...before, regions: before.regions.map(region => region === r ? { ...region, population: region.population + 2 } : region),
            mapTokens: [...before.mapTokens, { id: 'new', regionId: r.id, x: 0, y: 0, faction: 'ming' as const, type: 'army' as const }] };
        expect(placementChanges(before, after)).toMatchObject({ census: { [r.id]: 2 }, blocks: [{ to: r.id, count: 1 }] });
        expect(placementChanges(after, structuredClone(after))).toBeUndefined();
    });
});

describe('对手回合旁观',()=>{
    it('暗兵调令关联真实起终点，同量异地增减不能猜成调兵',()=>{
        const core=start();
        const back=(id:string,regionId:string)=>({id,regionId,x:0,y:0,faction:'jin' as const,type:'army' as const});
        const before={...core,mapTokens:[back('back-a','a'),back('back-b','b')]};
        const next={...core,mapTokens:[back('back-b','b'),back('back-b2','b')]};
        expect(blockOrders(before,next)).toEqual([
            {from:'a',count:1,faction:'jin'},{to:'b',count:1,faction:'jin'},
        ]);
        const moved={...next,actionLog:[{id:'march',faction:'jin' as const,text:'',march:{from:'a',to:'b'}}]};
        expect(blockOrders(before,moved)).toEqual([{from:'a',to:'b',count:1,faction:'jin'}]);
        const trained={...next,actionLog:[{id:'train',faction:'jin' as const,text:'',trainedRegions:['b']}]};
        expect(blockOrders(next,trained)).toEqual([{from:'b',to:'b',count:1,faction:'jin',turns:1}]);
        expect(blockOrders(trained,{...trained})).toEqual([]);
    });
    it('攻方看得到守方实际撤退路线，征兵收回兵牌不连行军线',()=>{
        const core=start(),viewer=core.factions.jin.playerId;
        const token={id:'hidden',regionId:'a',type:'army' as const,faction:'mongol' as const,x:0,y:0};
        const before={...core,mapTokens:[token]};
        const after={...before,mapTokens:[{...token,id:'other',regionId:'b'}],actionLog:[{id:'e',faction:token.faction,text:'撤至乙',
            march:{from:'a',to:'b',reason:'evasion' as const}}]};
        expect(describeOpponentSteps(before,after,viewer)[0]).toMatchObject({actor:'mongol',route:['a','b'],blocks:[{from:'a',to:'b',count:1}]});
        const [a,b]=core.regions.filter(r=>!r.isLogicalRegion);
        const from={...core,mapTokens:[{...token,regionId:a.id}]};
        const to={...core,mapTokens:[{...token,id:'new',regionId:b.id}],actionLog:[{id:'r',text:'征兵',recruitedAt:b.id}]};
        const [step]=describeOpponentSteps(from,to,core.factions.ming.playerId);
        expect(step.text).toBe(a.name+' 收回兵牌1　'+b.name+' 征兵1');
        expect(step.blocks?.some(order=>order.from&&order.to)).toBe(false);
    });
    it('同地增兵和附庸合为一句，不重复地名或兵力',()=>{
        const before=start(), place=before.regions.find(r=>!r.isLogicalRegion)!;
        const next:QidahenCore={...before,
            mapTokens:[...before.mapTokens,{id:'new-guard',regionId:place.id,type:'army',x:0,y:0,faction:'jin'}],
            regions:before.regions.map(r=>r===place?{...r,troops:r.troops+1,diplomacyMarkerFaction:'jin',diplomacyMarkerSide:'vassal'}:r)};
        const steps=describeOpponentSteps(before,next,before.factions.ming.playerId);
        expect(steps.map(s=>s.text)).toEqual([place.name+' 增兵1、建立附庸']);
    });
    it('同一条命令的轮盘、手牌和外交标记都能回放，暗牌只显示数量',()=>{
        const before=start(),viewer=before.factions.ming.playerId;
        const place=before.regions.find(r=>!r.isLogicalRegion)!;
        const next:QidahenCore={...before,actionWheelPosition:'wheel-reclaim',
            factions:{...before.factions,ming:{...before.factions.ming,handCount:before.factions.ming.handCount+2}},
            mapTokens:[...before.mapTokens,{id:'diplomacy-marker-'+place.id,regionId:place.id,type:'control',x:0,y:0,
                imageSrc:'qidahen/markers/jin-control-diplomacy-marker-b',faction:'jin'}],
            regions:before.regions.map(r=>r===place?{...r,diplomacyMarkerFaction:'jin',diplomacyMarkerSide:'friendly'}:r)};
        const steps=describeOpponentSteps(before,next,viewer);
        expect(steps[0].text).toContain('大明手牌 +2');
        expect(steps[0].hands).toEqual({ming:2});
        expect(steps[1].stamps).toContainEqual({region:place.id,src:'qidahen/markers/jin-control-diplomacy-marker-b',remove:false});
        expect(steps[1].text).toContain('与后金建立友好，可通行和驻守');
    });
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
        playSound.mockClear();
        const core=start(),viewer=core.factions.ming.playerId;
        const first={...core,actionWheelPosition:'wheel-reclaim'};
        const place=core.regions.find(r=>!r.isLogicalRegion)!;
        const next={...first,currentPlayer:viewer,regions:first.regions.map(r=>r.id===place.id?{...r,population:r.population+1}:r)};
        const hook=renderHook((s)=>useOpponentPlayback(s,viewer,false,false),{initialProps:board(core)});
        hook.rerender(board(first));
        act(()=>hook.result.current.setSpeed(0));
        hook.rerender(board(next));
        act(()=>vi.advanceTimersByTime(8000));
        expect(playSound).not.toHaveBeenCalled();
        expect(hook.result.current.remaining).toBe(2);
        expect(hook.result.current.frame?.snapshot).toBe(first);
        act(()=>hook.result.current.setSpeed(4));
        act(()=>vi.advanceTimersByTime(500));
        expect(playSound).toHaveBeenCalledExactlyOnceWith(QIDAHEN_SOUNDS.place);
        expect(hook.result.current.frame?.places).toEqual([place.id]);
        expect(hook.result.current.waiting).toBe(true);
        act(()=>hook.result.current.skip());
        act(()=>vi.advanceTimersByTime(900));
        expect(playSound).not.toHaveBeenCalledWith(QIDAHEN_SOUNDS.wood);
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
