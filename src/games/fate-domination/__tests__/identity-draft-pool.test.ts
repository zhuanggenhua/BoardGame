import { describe, expect, it } from 'vitest';
import { createSeededRandom, executePipeline } from '../../../engine';
import { createReplayAdapter } from '../../../engine/adapter';
import { setUndoAiSeatIds } from '../../../engine/systems/UndoSystem';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { projectFatePlayerView } from '../domain/playerView';
import { FATE_DOMINATION_MANIFEST } from '../manifest';

const adapter = createReplayAdapter(FateDominationDomain, 'identity-draft-pool');

describe('Fate 随机御主/从者候选池房间设置', () => {
    it('manifest 声明随机御主/从者开关与数量步进器，默认关闭并渐进披露', () => {
        const setupOptions = FATE_DOMINATION_MANIFEST.setupOptions;
        expect(setupOptions?.randomMasterPool).toMatchObject({ type: 'boolean', default: false });
        expect(setupOptions?.masterDraftCount).toMatchObject({
            type: 'stepper',
            min: 2,
            max: 13,
            default: 3,
            visibleWhen: { field: 'randomMasterPool', equals: true },
        });
        expect(setupOptions?.randomServantPool).toMatchObject({ type: 'boolean', default: false });
        expect(setupOptions?.servantDraftCount).toMatchObject({
            type: 'stepper',
            min: 2,
            max: 5,
            default: 3,
            visibleWhen: { field: 'randomServantPool', equals: true },
        });
    });

    it('开关关闭或未配置时不限制候选池（即使残留数量值也不启用）', () => {
        const ids = ['0', '1', '2'];
        const core = FateDominationDomain.setup(ids, createSeededRandom('draft-all'), {
            randomMasterPool: 'false',
            masterDraftCount: '3',
            randomServantPool: 'false',
            servantDraftCount: '2',
        });
        for (const id of ids) {
            expect(core.players[id].masterDraftPool).toBeUndefined();
            expect(core.players[id].servantDraftPool).toBeUndefined();
        }
    });

    it('配置随机候选数时，每名玩家获得独立候选池，且仅包含已实现角色；人数*数量不超过总数时互不重复', () => {
        const ids = ['0', '1', '2', '3'];
        const core = FateDominationDomain.setup(ids, createSeededRandom('draft-unique-masters'), {
            masterDraftCount: '3',
            servantDraftCount: '2',
        });

        const allMasterPoolIds: string[] = [];
        for (const id of ids) {
            const player = core.players[id];
            expect(player.masterDraftPool).toHaveLength(3);
            expect(player.servantDraftPool).toHaveLength(2);
            expect(new Set(player.masterDraftPool).size).toBe(3);
            expect(new Set(player.servantDraftPool).size).toBe(2);
            // 仅从已实现角色中抽取
            expect(player.masterDraftPool?.every(masterId => FATE_MASTER_BY_ID[masterId]?.implementationStatus === undefined)).toBe(true);
            expect(player.servantDraftPool?.every(servantId => FATE_SERVANT_BY_ID[servantId]?.implementationStatus === undefined)).toBe(true);
            // 初始预览身份必须来自各自的候选池
            expect(player.masterDraftPool).toContain(player.masterId);
            expect(player.servantDraftPool).toContain(player.servantId);
            allMasterPoolIds.push(...(player.masterDraftPool ?? []));
        }

        // 4 人 × 3 御主 = 12 <= 13 已实现御主，每人候选池应完全互不重复
        expect(new Set(allMasterPoolIds).size).toBe(12);
    });

    it('支持从 setupSelections 嵌套结构读取房主配置，并拒绝选择池外角色', () => {
        const ids = ['0', '1', '2'];
        const core = FateDominationDomain.setup(ids, createSeededRandom('draft-validate'), {
            setupSelections: {
                masterDraftCount: '2',
                servantDraftCount: '2',
            },
        });
        const state = { ...adapter.setup(ids), core };
        const p0 = core.players['0'];
        const outsideMaster = Object.keys(FATE_MASTER_BY_ID).find(id => !p0.masterDraftPool?.includes(id))!;
        const outsideServant = Object.keys(FATE_SERVANT_BY_ID).find(id => !p0.servantDraftPool?.includes(id))!;

        expect(FateDominationDomain.validate(state, {
            type: 'SELECT_MASTER',
            playerId: '0',
            payload: { masterId: outsideMaster },
        })).toEqual({ valid: false, error: 'masterNotInDraftPool' });

        expect(FateDominationDomain.validate(state, {
            type: 'SELECT_SERVANT',
            playerId: '0',
            payload: { servantId: outsideServant },
        })).toEqual({ valid: false, error: 'servantNotInDraftPool' });

        expect(FateDominationDomain.validate(state, {
            type: 'ADVANCE_PHASE',
            playerId: '0',
            payload: { identities: { masterId: outsideMaster, servantId: p0.servantDraftPool![0] } },
        })).toEqual({ valid: false, error: 'masterNotInDraftPool' });

        expect(FateDominationDomain.validate(state, {
            type: 'ADVANCE_PHASE',
            playerId: '0',
            payload: { identities: { masterId: p0.masterDraftPool![1], servantId: p0.servantDraftPool![1] } },
        })).toEqual({ valid: true });
    });

    it('已实现从者数量小于人数*候选数时，仍保证全员（含 AI）不冲突完成选角', () => {
        const ids = ['0', '1', '2', '3', '4'];
        const random = createSeededRandom('draft-5p-servants');
        const seatControllers = {
            '0': { type: 'human' },
            '1': { type: 'local-ai' },
            '2': { type: 'local-ai' },
            '3': { type: 'local-ai' },
            '4': { type: 'local-ai' },
        };
        const core = FateDominationDomain.setup(ids, random, {
            seatControllers,
            masterDraftCount: '2',
            servantDraftCount: '3',
        });
        let state = setUndoAiSeatIds({ ...adapter.setup(ids), core }, ['1', '2', '3', '4']);

        for (const id of ids) {
            const player = state.core.players[id];
            const payload = id === '0'
                ? { identities: { masterId: player.masterDraftPool![0], servantId: player.servantDraftPool![0] } }
                : {};
            const result = executePipeline({ domain: FateDominationDomain, systems: [] }, state, {
                type: 'ADVANCE_PHASE',
                playerId: id,
                payload,
            }, random, ids);
            expect(result.success, result.error).toBe(true);
            state = result.state;
        }

        expect(state.core.phase).toBe('outpost');
        expect(new Set(ids.map(id => state.core.players[id].masterId)).size).toBe(5);
        expect(new Set(ids.map(id => state.core.players[id].servantId)).size).toBe(5);
        for (const id of ids) {
            expect(state.core.players[id].masterDraftPool).toContain(state.core.players[id].masterId);
            expect(state.core.players[id].servantDraftPool).toContain(state.core.players[id].servantId);
        }
    });

    it('playerView 仅对本人暴露随机候选池，对其他玩家隐藏', () => {
        const ids = ['0', '1', '2'];
        const core = FateDominationDomain.setup(ids, createSeededRandom('draft-privacy'), {
            masterDraftCount: '3',
            servantDraftCount: '2',
        });
        const view0 = projectFatePlayerView(core, '0');
        expect(view0.players['0'].masterDraftPool).toHaveLength(3);
        expect(view0.players['0'].servantDraftPool).toHaveLength(2);
        expect(view0.players['0'].masterDraftPool).toEqual(core.players['0'].masterDraftPool);
        expect(view0.players['0'].servantDraftPool).toEqual(core.players['0'].servantDraftPool);
        expect(view0.players['1'].masterDraftPool).toBeUndefined();
        expect(view0.players['1'].servantDraftPool).toBeUndefined();
        expect(view0.players['2'].masterDraftPool).toBeUndefined();
        expect(view0.players['2'].servantDraftPool).toBeUndefined();
    });

    it('6 人局开启随机从者池时，即使 5 名已实现从者被前 5 人选完也不会卡死', () => {
        const ids = ['0', '1', '2', '3', '4', '5'];
        const random = createSeededRandom('draft-6p-fallback');
        const core = FateDominationDomain.setup(ids, random, {
            masterDraftCount: '2',
            servantDraftCount: '2',
        });
        let state = setUndoAiSeatIds({ ...adapter.setup(ids), core }, ids.slice(1));
        for (const id of ids) {
            const result = executePipeline({ domain: FateDominationDomain, systems: [] }, state, {
                type: 'ADVANCE_PHASE',
                playerId: id,
                payload: {},
            }, random, ids);
            expect(result.success, result.error).toBe(true);
            state = result.state;
        }
        expect(state.core.phase).toBe('outpost');
        expect(new Set(ids.map(id => state.core.players[id].masterId)).size).toBe(6);
        expect(new Set(ids.map(id => state.core.players[id].servantId)).size).toBe(6);
    });
});
