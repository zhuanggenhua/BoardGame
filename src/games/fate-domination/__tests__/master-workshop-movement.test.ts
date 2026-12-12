import { describe, expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { resolveFateMovement } from '../domain/movement';
import { buildFateAiLegalActions } from '../ai';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { engineConfig } from '../game';
import { FATE_SITUATIONS } from '../data';

describe('御主的工房与移动规则', () => {
    it('慎二效果移动离开深山町后再次进入时获得魔力', () => {
        const ids = ['0', '1'];
        const random = createSeededRandom('shinji-effect-return');
        let state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'shinji-effect-return') };
        state.core.phase = 'action'; state.core.currentPlayerId = '0';
        Object.assign(state.core.players['0'], { masterId: 'm_shinji', locationId: 'miyama', mana: 4, commandSpells: 3 });
        state.core.battlefield.miyama.playerIds = ['0'];
        state.core.currentEvents = { miyama: [], shinto: [] };
        state.core.battlefield.miyama.eventCards = []; state.core.battlefield.shinto.eventCards = [];
        state.core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
        for (const targetLocationId of ['shinto', 'miyama'] as const) {
            const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
                { type: 'USE_COMMAND_SPELL', playerId: '0', payload: { effect: 'move', targetLocationId } }, random, ids);
            expect(result.success, String(result.error)).toBe(true);
            state = result.state;
        }
        expect(state.core.players['0']).toMatchObject({ locationId: 'miyama', mana: 5, commandSpells: 1 });
    });
    it('慎二部署或移动进入深山町时获得魔力，经过深山町不算进入', () => {
        const adapter = createReplayAdapter(FateDominationDomain, 'shinji-movement');
        const state = adapter.setup(['0', '1']);
        state.core.phase = 'outpost';
        state.core.currentPlayerId = '0';
        state.core.players['0'].masterId = 'm_shinji';
        state.core.players['0'].mana = 4;
        const deployed = adapter.execute(state, { type: 'DEPLOY_MASTER', playerId: '0', payload: { locationId: 'miyama' }, timestamp: 1 });
        expect(deployed.state.core.players['0'].mana).toBe(5);

        const moving = adapter.setup(['0', '1']);
        moving.core.phase = 'action';
        moving.core.currentPlayerId = '0';
        moving.core.currentEvents = { miyama: [], shinto: [] };
        moving.core.players['0'].masterId = 'm_shinji';
        moving.core.players['0'].mana = 10;
        moving.core.players['0'].locationId = 'workshop';
        moving.core.battlefield.workshop.playerIds = ['0'];
        const ids = ['0', '1'];
        const run = (locationId: 'miyama' | 'shinto') => executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems },
            { core: moving.core, sys: createInitialSystemState(ids, engineConfig.systems, 'shinji-move') },
            { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId } }, createSeededRandom('shinji-move'), ids);
        const entered = run('miyama');
        expect(entered.state.core.players['0'].mana).toBe(10);
        const passed = run('shinto');
        expect(passed.state.core.players['0'].mana).toBe(7);
    });
    it.each([
        ['m_kariya', 4],
        ['m_ryuunosuke', 0],
        ['m_waver', 2],
    ])('%s 部署工房时按御主规则获得魔力', (masterId, gain) => {
        const adapter = createReplayAdapter(FateDominationDomain, 'master-workshop-test');
        const state = adapter.setup(['0', '1']);
        state.core.phase = 'outpost';
        state.core.currentPlayerId = '0';
        state.core.players['0'].masterId = masterId;
        state.core.players['0'].mana = 4;
        const result = adapter.execute(state, { type: 'DEPLOY_MASTER', playerId: '0', payload: { locationId: 'workshop' }, timestamp: 1 });
        expect(result.state.core.players['0'].mana).toBe(4 + gain);
    });

    it('雁夜常规移动每步额外耗魔，效果移动不加费', () => {
        const adapter = createReplayAdapter(FateDominationDomain, 'master-movement-test');
        const state = adapter.setup(['0', '1']);
        state.core.players['0'].masterId = 'm_kariya';
        state.core.players['0'].locationId = 'workshop';
        state.core.players['0'].mana = 10;
        state.core.battlefield.workshop.playerIds = ['0'];
        state.core.currentEvents = { miyama: [], shinto: [] };
        expect(resolveFateMovement(state.core, '0', 'shinto', 'normal').cost).toBe(5);
        expect(resolveFateMovement(state.core, '0', 'shinto', 'effect').cost).toBe(0);
        state.core.players['0'].mana = 4;
        expect(resolveFateMovement(state.core, '0', 'shinto', 'normal').valid).toBe(false);
        state.core.phase = 'action';
        state.core.currentPlayerId = '0';
        const actions = buildFateAiLegalActions({ state, playerId: '0' });
        expect(actions.some(action => action.commands.some(command => command.type === 'MOVE_PLAYER' && (command.payload as { locationId: string }).locationId === 'shinto'))).toBe(false);
    });

    it('部署奖励按上限结算，日志记录部署操作', () => {
        const ids = ['0', '1'];
        const random = createSeededRandom('kariya-deployment-log');
        const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'master-workshop-log') };
        state.core.phase = 'outpost';
        state.core.currentPlayerId = '0';
        state.core.players['0'].masterId = 'm_kariya';
        state.core.players['0'].mana = 11;
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
            { type: 'DEPLOY_MASTER', playerId: '0', payload: { locationId: 'workshop' } }, random, ids);
        expect(result.success, String(result.error)).toBe(true);
        expect(result.state.core.players['0'].mana).toBe(12);
        expect(result.state.sys.actionLog.entries.some(entry => entry.kind === 'DEPLOY_MASTER')).toBe(true);
        expect(result.state.sys.actionLog.entries.some(entry => entry.kind === 'MASTER_DEPLOYED')).toBe(false);
    });

    it('常规移动结算包括刻印虫在内的费用，日志记录移动操作', () => {
        const ids = ['0', '1'];
        const random = createSeededRandom('kariya-move-log');
        const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'master-move-log') };
        state.core.phase = 'action';
        state.core.currentPlayerId = '0';
        const player = state.core.players['0'];
        player.masterId = 'm_kariya';
        player.mana = 10;
        player.locationId = 'workshop';
        state.core.battlefield.workshop.playerIds = ['0'];
        state.core.currentEvents = { miyama: [], shinto: [] };
        const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state,
            { type: 'MOVE_PLAYER', playerId: '0', payload: { locationId: 'shinto' } }, random, ids);
        expect(result.success, String(result.error)).toBe(true);
        expect(result.state.core.players['0'].mana).toBe(5);
        expect(result.state.sys.actionLog.entries.some(entry => entry.kind === 'MOVE_PLAYER')).toBe(true);
        expect(result.state.sys.actionLog.entries.some(entry => entry.kind === 'PLAYER_MOVED')).toBe(false);
    });
});
