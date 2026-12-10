import { describe, expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { resolveFateMovement } from '../domain/movement';
import { buildFateAiLegalActions } from '../ai';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { engineConfig } from '../game';

describe('御主的工房与移动规则', () => {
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

    it('部署奖励按上限记录实际取得的魔力', () => {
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
        expect(result.state.sys.actionLog.entries.find(entry => entry.kind === 'MASTER_DEPLOYED')?.segments[0]).toMatchObject({ key: 'log.deploymentMana', params: { amount: '1' } });
    });

    it('常规移动的日志记录包括刻印虫在内的实际费用', () => {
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
        expect(result.state.sys.actionLog.entries.find(entry => entry.kind === 'PLAYER_MOVED')?.segments[0]).toMatchObject({ key: 'log.movementMana', params: { amount: '5' } });
    });
});
