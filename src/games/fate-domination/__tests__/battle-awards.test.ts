import { lockFateFixtureMasters } from './fixtures/openingIdentities';
import { describe, expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { createInitialSystemState, executePipeline } from '../../../engine';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { getEventStreamEntries } from '../../../engine/systems/EventStreamSystem';
import { FateDominationDomain } from '../domain';
import { execute } from '../domain/reducer';
import type { RandomFn } from '../../../engine/types';
import { engineConfig } from '../game';
import type { BattleResolvedEvent, LocationResolvedEvent } from '../domain/types';

const random: RandomFn = { random: () => .5, d: () => 1, range: min => min, shuffle: cards => [...cards] };
const fixture = (ids = ['0']) => {
    const state = createReplayAdapter(FateDominationDomain, 'battle-awards').setup(['0', '1', '2']);
    state.core = lockFateFixtureMasters(state.core);
    state.core.phase = 'battle';
    state.core.currentPlayerId = '0';
    for (const id of state.core.playerIds) Object.assign(state.core.players[id], { locationId: ids.includes(id) ? 'miyama' : 'workshop', deploymentSlot: null, activeAttackIds: [], activeSkills: [], victoryPoints: 0 });
    state.core.battlefield.miyama.playerIds = ids;
    state.core.battlefield.miyama.eventCards = [{ ...state.core.currentEvents.miyama[0], victoryPoints: 5 }];
    return state;
};
const resolve = (state: ReturnType<typeof fixture>, locationId: 'miyama' | 'recon' = 'miyama') => execute(state, { type: 'RESOLVE_LOCATION', playerId: '0', payload: { locationId } }, random);

describe('CHM 战果和圣杯终局', () => {
    it('地点到换轮的公开事件保留参战牌面、并列胜者与实际到账分数', () => {
        let state = fixture(['0', '1']);
        const ids = state.core.playerIds;
        state.sys = createInitialSystemState(ids, engineConfig.systems);
        state.core.phaseCompletedPlayerIds = ['1', '2'];
        state.core.players['0'].victoryPoints = 7;
        state.core.players['1'].victoryPoints = 2;
        const open = { id: 'public-card', definitionId: 'cardB1' };
        const secondOpen = { id: 'second-public-card', definitionId: 'cardB1' };
        const hidden = { id: '1:private-card-instance', definitionId: 'cardB2' };
        Object.assign(state.core.players['0'], { hand: [open], activeAttackIds: [open.id] });
        Object.assign(state.core.players['1'], { hand: [hidden, secondOpen], activeAttackIds: [hidden.id, secondOpen.id], faceDownAttackIds: [hidden.id] });
        const send = (type: string, payload: unknown) => {
            const step = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
                { type, playerId: '0', payload }, random, ids);
            expect(step.success, step.error).toBe(true);
            state = step.state;
        };
        send('ADVANCE_PHASE', {});
        expect(state.core.round).toBe(2);
        expect(state.core.battlefield.miyama.playerIds).toEqual([]);
        const entries = getEventStreamEntries(applyPlayerViewToState(engineConfig, state, '2'));
        const locations = entries.flatMap(({ event }) => event.type === 'LOCATION_RESOLVED' ? [event as LocationResolvedEvent] : []);
        const summary = entries.find(({ event }) => event.type === 'BATTLE_RESOLVED')?.event as BattleResolvedEvent;
        expect(locations.map(({ payload }) => payload.locationId)).toEqual(['miyama', 'shinto', 'recon']);
        const miyama = locations[0].payload;
        expect(miyama.snapshot).toMatchObject({
            outcome: 'tie', winnerPlayerIds: ['0', '1'],
            participants: [
                { playerId: '0', playedCards: [open], power: miyama.results[0].power },
                { playerId: '1', playedCards: [{ definitionId: 'hidden' }, secondOpen], power: miyama.results[1].power },
            ],
        });
        expect(JSON.stringify(miyama.snapshot)).not.toContain(hidden.id);
        expect(summary.payload).toMatchObject({
            round: 1, nextRound: 2, frameId: miyama.frameId, locationIds: ['miyama', 'shinto', 'recon'],
            results: miyama.results,
            scoreChanges: {
                '0': { previousTotal: 7, locationDelta: 4, adjustmentDelta: 0, delta: 4, total: 11 },
                '1': { previousTotal: 2, locationDelta: 4, adjustmentDelta: 0, delta: 4, total: 6 },
                '2': { previousTotal: 0, locationDelta: 0, adjustmentDelta: 0, delta: 0, total: 0 },
            },
        });
        expect(summary.payload).not.toHaveProperty('eventDraw');
    });

    it('无人争夺只得事件分，不得竞争分', () => {
        const event = resolve(fixture()).find(e => e.type === 'LOCATION_RESOLVED')!;
        expect(event.payload.results[0]).toMatchObject({ eventVictoryPoints: 5, competitionVictoryPoints: 0, totalVictoryPoints: 5 });
    });
    it('并列胜者平分事件加竞争的总和并向上取整', () => {
        const event = resolve(fixture(['0', '1'])).find(e => e.type === 'LOCATION_RESOLVED')!;
        expect(event.payload.results.map(r => r.totalVictoryPoints)).toEqual([4, 4]);
    });
    it('侦察获得固定两分', () => {
        const state = fixture([]);
        state.core.players['0'].locationId = 'recon';
        state.core.battlefield.recon.playerIds = ['0'];
        state.core.players['0'].defeatMarkers = [{ id: 'defeat', sourceId: 'test' } as never];
        const event = resolve(state, 'recon').find(e => e.type === 'LOCATION_RESOLVED')!;
        expect(event.payload.results[0]).toMatchObject({ status: 'recon', totalVictoryPoints: 2 });
    });
    it('最终平分由深山町唯一获胜者破平，否则全员失败', () => {
        const state = fixture(['1']);
        state.core.round = 11;
        state.core.players['0'].victoryPoints = 5;
        state.core.resolvedLocations = ['shinto', 'recon'];
        const result = resolve(state).find(e => e.type === 'BATTLE_RESOLVED')!;
        expect(result.payload.gameResult).toMatchObject({ winner: '1', victoryCondition: 'miyama-tiebreak' });
        state.core.players['0'].victoryPoints = 0;
        state.core.battlefield.miyama.playerIds = ['0', '1'];
        state.core.players['0'].locationId = 'miyama';
        const tied = resolve(state).find(e => e.type === 'BATTLE_RESOLVED')!;
        expect(tied.payload.gameResult).toMatchObject({ winners: [], draw: false });
        expect(tied.payload.gameResult?.victoryCondition).toBeUndefined();
        expect(tied.payload.gameResult?.winner).toBeUndefined();
    });
});

it('空战不能重复发放上一轮的战果', () => {
    const state = fixture([]);
    state.core.battleResolution = { frameId: 'empty', round: 1, locationIds: ['miyama','shinto','recon'], resolvedLocationIds: ['miyama','shinto','recon'], step: 'awards' };
    state.core.battleResult = { playerId:'0', locationId:'miyama', power:9, eventVictoryPoints:5, competitionVictoryPoints:2, totalVictoryPoints:7, status:'representative-win' };
    const events=execute(state,{type:'ADVANCE_PHASE',playerId:'0',payload:{}},random);
    const next=events.reduce(FateDominationDomain.reduce,state.core);
    expect(next.players['0'].victoryPoints).toBe(0);
});
it('运行中的命运之战战果按CHM锁定值两分，不沿用demo三分',async()=>{
 const {FATE_EVENTS}=await import('../data');expect(FATE_EVENTS.find(event=>event.id==='fuyuki_E6')?.victoryPoints).toBe(2);
});
