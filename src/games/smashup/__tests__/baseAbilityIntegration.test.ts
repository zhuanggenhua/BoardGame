import { makeMinionDestroyedEvent } from './helpers';
/**
 * 大杀四方 - 具体基地能力集成测试
 *
 * 覆盖：
 * - base_rhodes_plaza: whenScoring 每位玩家每个随从 1VP
 * - base_castle_blood: onTurnStart 有随从则抽牌
 * - base_central_brain: onMinionPlayed +1 力量指示物
 * - base_the_factory: whenScoring 冠军每5力量1VP
 * - base_cave_of_shinies: onMinionDestroyed 拥有者获得1VP（扩展时机）
 * - Property 17: 基地能力事件顺序
 */

import { describe, expect, it, beforeAll } from 'vitest';
import { GameTestRunner } from '../../../engine/testing';
import { SmashUpDomain } from '../domain';
import { smashUpFlowHooks } from '../domain/index';
import { createFlowSystem, createBaseSystems } from '../../../engine';
import type { SmashUpCore, SmashUpEvent } from '../domain/types';
import { SU_COMMANDS, SU_EVENTS } from '../domain/types';
import { initAllAbilities } from '../abilities';
import { SMASHUP_FACTION_IDS } from '../domain/ids';
import {
    triggerBaseAbility,
    triggerExtendedBaseAbility,
} from '../domain/baseAbilities';
import type { BaseAbilityContext } from '../domain/baseAbilities';
import { getEffectivePower } from '../domain/ongoingModifiers';
import {
    getPromptOption,
    respondToPromptOption,
    getSimpleChoicePrompt,
    triggerBaseAbilityWithMS,
    getInteractionsFromResult,
    makeMatchState,
} from './helpers';
import { reduce } from '../domain/reduce';
import type { RandomFn } from '../../../engine/types';

const PLAYER_IDS = ['0', '1'];
const dummyRandom: RandomFn = {
    shuffle: (arr: any[]) => [...arr],
    random: () => 0.5,
    d: (_max: number) => 1,
    range: (_min: number, _max: number) => _min,
};

beforeAll(() => {
    initAllAbilities();
});

// ============================================================================
// base_central_brain: 中央大脑 - 持续被动 +1 力量（power modifier）
// ============================================================================

describe('base_central_brain: 持续被动 +1 力量', () => {
    it('中央大脑基地上的随从 getEffectivePower 包含 +1 修正', () => {
        const minion = {
            uid: 'm1', defId: 'd1', controller: '0', owner: '0',
            basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
        };
        const state = {
            bases: [{
                defId: 'base_central_brain',
                minions: [minion],
                ongoingActions: [],
            }],
            players: { '0': { hand: [], deck: [], discard: [] } },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
        } as any;

        const effective = getEffectivePower(state, minion, 0);
        // basePower(3) + powerModifier(0) + ongoingModifier(+1 from central brain) = 4
        expect(effective).toBe(4);
    });

    it('非中央大脑基地上的随从不获得 +1 修正', () => {
        const minion = {
            uid: 'm1', defId: 'd1', controller: '0', owner: '0',
            basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
        };
        const state = {
            bases: [{
                defId: 'base_the_jungle',
                minions: [minion],
                ongoingActions: [],
            }],
            players: { '0': { hand: [], deck: [], discard: [] } },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
        } as any;

        const effective = getEffectivePower(state, minion, 0);
        expect(effective).toBe(3);
    });

    it('移动到中央大脑的随从也获得 +1（非仅入场时）', () => {
        const m1 = {
            uid: 'm1', defId: 'd1', controller: '0', owner: '0',
            basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
        };
        const m2 = {
            uid: 'm2', defId: 'd2', controller: '1', owner: '1',
            basePower: 2, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
        };
        const state = {
            bases: [{
                defId: 'base_central_brain',
                minions: [m1, m2],
                ongoingActions: [],
            }],
            players: {
                '0': { hand: [], deck: [], discard: [] },
                '1': { hand: [], deck: [], discard: [] },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
        } as any;

        expect(getEffectivePower(state, m1, 0)).toBe(6); // 5 + 0 + 1
        expect(getEffectivePower(state, m2, 0)).toBe(3); // 2 + 0 + 1
    });

    it('中央大脑被压制时，持续 +1 力量失效', () => {
        const minion = {
            uid: 'm1', defId: 'd1', controller: '0', owner: '0',
            basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [],
        };
        const state = {
            bases: [{
                defId: 'base_central_brain',
                minions: [minion],
                ongoingActions: [],
            }],
            suppressedBasesUntilTurnStart: [{ baseIndex: 0, suppressorPlayerId: '0' }],
            players: { '0': { hand: [], deck: [], discard: [] } },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
        } as any;

        expect(getEffectivePower(state, minion, 0)).toBe(3);
    });
});

// ============================================================================
// base_rhodes_plaza: 罗德百货商场 - whenScoring 每个随从 1VP
// ============================================================================

describe('base_rhodes_plaza: 计分时每个随从 1VP', () => {
    it('注册表中 whenScoring 能力正确触发', () => {
        // 直接测试 triggerBaseAbility
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_rhodes_plaza',
                    minions: [
                        { uid: 'm1', defId: 'd1', controller: '0', owner: '0', basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm2', defId: 'd2', controller: '0', owner: '0', basePower: 2, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm3', defId: 'd3', controller: '1', owner: '1', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_rhodes_plaza',
            playerId: '0',
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_rhodes_plaza', 'whenScoring' as any, ctx);
        expect(events.length).toBe(2); // P0 得 2VP，P1 得 1VP

        const p0Event = events.find((e) => e.type === SU_EVENTS.VP_AWARDED && (e as any).payload.playerId === '0');
        const p1Event = events.find((e) => e.type === SU_EVENTS.VP_AWARDED && (e as any).payload.playerId === '1');
        expect(p0Event).toBeDefined();
        expect(p1Event).toBeDefined();
        expect((p0Event as any).payload.amount).toBe(2);
        expect((p1Event as any).payload.amount).toBe(1);
    });
});

// ============================================================================
// base_the_factory: 工厂 - whenScoring 冠军每5力量1VP
// ============================================================================

describe('base_the_factory: 冠军每5力量1VP', () => {
    it('使用计分链锁定的冠军和力量，不重新读取已变化的基地状态', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_the_factory',
                    minions: [
                        { uid: 'm1', defId: 'd1', controller: '0', owner: '0', basePower: 1, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm2', defId: 'd2', controller: '1', owner: '1', basePower: 12, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_the_factory',
            playerId: '0',
            rankings: [
                { playerId: '0', power: 17, vp: 5 },
                { playerId: '1', power: 12, vp: 3 },
            ],
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_the_factory', 'whenScoring' as any, ctx);

        expect(events).toHaveLength(1);
        expect((events[0] as any).payload.playerId).toBe('0');
        expect((events[0] as any).payload.amount).toBe(3);
        expect((events[0] as any).payload.reason).toBe('工厂：每5力量1VP（17力量=3VP）');
    });

    it('冠军 10 力量获得 2VP', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_the_factory',
                    minions: [
                        { uid: 'm1', defId: 'd1', controller: '0', owner: '0', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm2', defId: 'd2', controller: '0', owner: '0', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm3', defId: 'd3', controller: '1', owner: '1', basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_the_factory',
            playerId: '0',
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_the_factory', 'whenScoring' as any, ctx);
        expect(events.length).toBe(1);
        expect((events[0] as any).payload.playerId).toBe('0');
        expect((events[0] as any).payload.amount).toBe(2); // 10 / 5 = 2
    });

    it('冠军 7 力量获得 1VP', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_the_factory',
                    minions: [
                        { uid: 'm1', defId: 'd1', controller: '0', owner: '0', basePower: 4, powerCounters: 0, powerModifier: 3, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm2', defId: 'd2', controller: '1', owner: '1', basePower: 2, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_the_factory',
            playerId: '0',
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_the_factory', 'whenScoring' as any, ctx);
        expect(events.length).toBe(1);
        expect((events[0] as any).payload.amount).toBe(1); // 7 / 5 = 1
    });

    it('无随从时不产生事件', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_the_factory',
                    minions: [],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_the_factory',
            playerId: '0',
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_the_factory', 'whenScoring' as any, ctx);
        expect(events.length).toBe(0);
    });
});


// ============================================================================
// base_castle_blood: 血堡 - onMinionPlayed 对手力量更大时放 +1 指示物
// ============================================================================

describe('base_castle_blood: 打出随从放指示物', () => {
    it('对手力量比自己大时，创建可选放 +1 指示物交互', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_castle_blood',
                    minions: [
                        { uid: 'm_me', defId: 'd1', controller: '0', owner: '0', basePower: 2, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm_op', defId: 'd2', controller: '1', owner: '1', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {
                    '0': { id: '0', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 1, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                    '1': { id: '1', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                },
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as unknown as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_castle_blood',
            playerId: '0',
            minionUid: 'm_me',
            now: 1000,
        };

        const result = triggerBaseAbilityWithMS('base_castle_blood', 'onMinionPlayed', ctx);
        expect(result.events.length).toBe(0);
        const interactions = getInteractionsFromResult(result);
        expect(interactions.length).toBe(1);
        expect((interactions[0]?.data as any)?.sourceId).toBe('base_castle_blood');
        expect(getPromptOption(interactions[0], option => option.id === 'apply')?.value).toMatchObject({
            apply: true,
            minionUid: 'm_me',
            baseIndex: 0,
        });
    });

    it('对手力量不比自己大时，不放指示物', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_castle_blood',
                    minions: [
                        { uid: 'm_me', defId: 'd1', controller: '0', owner: '0', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm_op', defId: 'd2', controller: '1', owner: '1', basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {
                    '0': { id: '0', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 1, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                    '1': { id: '1', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                },
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as unknown as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_castle_blood',
            playerId: '0',
            minionUid: 'm_me',
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_castle_blood', 'onMinionPlayed', ctx);
        expect(events.length).toBe(0);
    });

    it('borrowed Infiltrate 由控制者控制时，应阻止 Castle Blood 给控制者打出的随从放指示物', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_castle_blood',
                    minions: [
                        { uid: 'm_me', defId: 'd1', controller: '0', owner: '0', basePower: 2, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                        { uid: 'm_op', defId: 'd2', controller: '1', owner: '1', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [{ uid: 'inf-1', defId: 'ninja_infiltrate', ownerId: '1', metadata: { sourceControllerId: '0' } } as any],
                }],
                players: {
                    '0': { id: '0', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 1, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                    '1': { id: '1', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                },
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as unknown as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_castle_blood',
            playerId: '0',
            minionUid: 'm_me',
            now: 1001,
        };

        const { events } = triggerBaseAbility('base_castle_blood', 'onMinionPlayed', ctx);
        expect(events.length).toBe(0);
    });
});

// ============================================================================
// base_cave_of_shinies: 闪光洞穴 - onMinionDestroyed 拥有者获得1VP
// ============================================================================

describe('base_cave_of_shinies: 随从被消灭获得1VP', () => {
    it('扩展时机 onMinionDestroyed 正确触发', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_cave_of_shinies',
                    minions: [],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_cave_of_shinies',
            playerId: '0', // 被消灭随从的拥有者
            now: 1000,
        };

        const { events } = triggerExtendedBaseAbility('base_cave_of_shinies', 'onMinionDestroyed', ctx);
        expect(events.length).toBe(1);
        expect(events[0].type).toBe(SU_EVENTS.VP_AWARDED);
        expect((events[0] as any).payload.playerId).toBe('0');
        expect((events[0] as any).payload.amount).toBe(1);
    });

    it('其他基地不触发 onMinionDestroyed', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_the_jungle',
                    minions: [],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_the_jungle',
            playerId: '0',
            now: 1000,
        };

        const { events } = triggerExtendedBaseAbility('base_the_jungle', 'onMinionDestroyed', ctx);
        expect(events.length).toBe(0);
    });
});

// ============================================================================
// Property 17: 基地能力事件顺序
// ============================================================================

describe('Property 17: 基地能力事件顺序', () => {
    it('whenScoring 事件在 BASE_SCORED 之前（单元验证）', () => {
        // 模拟：先触发 whenScoring 基地能力，再记录 BASE_SCORED
        const triggered: string[] = [];

        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_rhodes_plaza',
                    minions: [
                        { uid: 'm1', defId: 'd1', controller: '0', owner: '0', basePower: 3, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {
                    '0': { id: '0', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                },
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as unknown as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_rhodes_plaza',
            playerId: '0',
            now: 1000,
        };

        const { events: baseEvents } = triggerBaseAbility('base_rhodes_plaza', 'whenScoring' as any, ctx);
        for (const e of baseEvents) triggered.push(e.type);
        triggered.push(SU_EVENTS.BASE_SCORED);

        // whenScoring VP 事件在 BASE_SCORED 之前
        const vpIdx = triggered.indexOf(SU_EVENTS.VP_AWARDED);
        const scoredIdx = triggered.indexOf(SU_EVENTS.BASE_SCORED);
        expect(vpIdx).toBeLessThan(scoredIdx);
    });

    it('whenScoring 事件在 BASE_SCORED 之前（通过 scoreBaseViaFlow 保证）', () => {
        // scoreBaseViaFlow 中：
        // 1. 先调用 triggerBaseAbility(whenScoring)
        // 2. 再生成 BASE_SCORED 事件
        // 此处验证注册表能正确返回 whenScoring 事件
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_rhodes_plaza',
                    minions: [
                        { uid: 'm1', defId: 'd1', controller: '0', owner: '0', basePower: 5, powerCounters: 0, powerModifier: 0, tempPowerModifier: 0, talentUsed: false, attachedActions: [] },
                    ],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_rhodes_plaza',
            playerId: '0',
            now: 1000,
        };

        const { events } = triggerBaseAbility('base_rhodes_plaza', 'whenScoring' as any, ctx);
        expect(events.length).toBe(1);
        expect(events[0].type).toBe(SU_EVENTS.VP_AWARDED);
        // 在实际 scoreBaseViaFlow 中，这些事件会在 BASE_SCORED 之前被 push
    });
});

// ============================================================================
// base_the_homeworld: 母星 - E2E Pipeline 测试
// ============================================================================

import type { MatchState } from '../../../engine/types';
import { createInitialSystemState } from '../../../engine/pipeline';
import { createSmashUpEventSystem } from '../domain/systems';

function makeFullMatchState(core: SmashUpCore): MatchState<SmashUpCore> {
    const allSystems = [
        createFlowSystem<SmashUpCore>({ hooks: smashUpFlowHooks }),
        ...createBaseSystems<SmashUpCore>(),
        createSmashUpEventSystem(),
    ];
    const sys = createInitialSystemState(PLAYER_IDS, allSystems);
    return { core, sys: { ...sys, phase: 'playCards' } } as MatchState<SmashUpCore>;
}

function createCustomRunner(customState: MatchState<SmashUpCore>) {
    const allSystems = [
        createFlowSystem<SmashUpCore>({ hooks: smashUpFlowHooks }),
        ...createBaseSystems<SmashUpCore>(),
        createSmashUpEventSystem(),
    ];
    return new GameTestRunner<SmashUpCore, any, SmashUpEvent>({
        domain: SmashUpDomain,
        systems: allSystems,
        playerIds: PLAYER_IDS,
        setup: () => customState,
        silent: true,
    });
}

describe('base_the_homeworld: 母星 E2E Pipeline 额外出牌', () => {
    it('打出随从到母星后 minionLimit 增加，可以打出第二个力量≤2的随从', () => {
        const core: SmashUpCore = {
            players: {
                '0': {
                    id: '0', vp: 0,
                    hand: [
                        { uid: 'c1', defId: 'alien_invader', type: 'minion', owner: '0' },
                        { uid: 'c2', defId: 'alien_collector', type: 'minion', owner: '0' },
                    ],
                    deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.ALIENS, SMASHUP_FACTION_IDS.DINOSAURS] as [string, string],
                },
                '1': {
                    id: '1', vp: 0,
                    hand: [], deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.PIRATES, SMASHUP_FACTION_IDS.NINJAS] as [string, string],
                },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            bases: [
                { defId: 'base_the_homeworld', minions: [], ongoingActions: [] },
                { defId: 'base_the_jungle', minions: [], ongoingActions: [] },
                { defId: 'base_tar_pits', minions: [], ongoingActions: [] },
            ],
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
        } as SmashUpCore;

        const fullState = makeFullMatchState(core);
        const runner = createCustomRunner(fullState);

        // 两个命令在同一个 run 中执行，确保状态连续
        const result = runner.run({
            name: '母星额外出牌完整流程',
            commands: [
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c1', baseIndex: 0 } },
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c2', baseIndex: 0 } },
            ],
        });

        // Step 1 应成功
        expect(result.steps[0]?.success).toBe(true);
        // Step 2 应成功（母星 LIMIT_MODIFIED 将 minionLimit 提升到 2）
        expect(result.steps[1]?.success).toBe(true);
        const finalCore = result.finalState.core;
        expect(finalCore.players['0'].minionsPlayed).toBe(2);
        expect(finalCore.bases[0].minions.length).toBe(2);
    });

    it('第一个随从打到非母星基地时，不获得额外出牌机会', () => {
        const core: SmashUpCore = {
            players: {
                '0': {
                    id: '0', vp: 0,
                    hand: [
                        { uid: 'c1', defId: 'alien_invader', type: 'minion', owner: '0' },
                        { uid: 'c2', defId: 'alien_collector', type: 'minion', owner: '0' },
                    ],
                    deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.ALIENS, SMASHUP_FACTION_IDS.DINOSAURS] as [string, string],
                },
                '1': {
                    id: '1', vp: 0,
                    hand: [], deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.PIRATES, SMASHUP_FACTION_IDS.NINJAS] as [string, string],
                },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            bases: [
                { defId: 'base_the_homeworld', minions: [], ongoingActions: [] },
                { defId: 'base_the_jungle', minions: [], ongoingActions: [] },
                { defId: 'base_tar_pits', minions: [], ongoingActions: [] },
            ],
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
        } as SmashUpCore;

        const fullState = makeFullMatchState(core);
        const runner = createCustomRunner(fullState);

        // 第一个随从打到 baseIndex=1（丛林，非母星），第二个尝试打到母星
        const result = runner.run({
            name: '非母星出牌不获得额外机会',
            commands: [
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c1', baseIndex: 1 } },
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c2', baseIndex: 0 } },
            ],
            expect: {
                expectError: { command: SU_COMMANDS.PLAY_MINION, error: '本回合随从额度已用完' },
            },
        });

        // Step 1 成功
        expect(result.steps[0]?.success).toBe(true);
        // Step 2 失败：minionLimit 仍为 1
        expect(result.steps[1]?.success).toBe(false);
        expect(result.steps[1]?.error).toBe('本回合随从额度已用完');
        // minionLimit 未增加
        expect(result.finalState.core.players['0'].minionLimit).toBe(1);
    });

    it('母星每回合只授予一次额外随从机会', () => {
        const core: SmashUpCore = {
            players: {
                '0': {
                    id: '0', vp: 0,
                    hand: [
                        { uid: 'c1', defId: 'pirate_first_mate', type: 'minion', owner: '0' },
                        { uid: 'c2', defId: 'pirate_first_mate', type: 'minion', owner: '0' },
                        { uid: 'c3', defId: 'pirate_first_mate', type: 'minion', owner: '0' },
                    ],
                    deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.ALIENS, SMASHUP_FACTION_IDS.DINOSAURS] as [string, string],
                },
                '1': {
                    id: '1', vp: 0,
                    hand: [], deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.PIRATES, SMASHUP_FACTION_IDS.NINJAS] as [string, string],
                },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            bases: [
                { defId: 'base_the_homeworld', minions: [], ongoingActions: [] },
                { defId: 'base_the_jungle', minions: [], ongoingActions: [] },
                { defId: 'base_tar_pits', minions: [], ongoingActions: [] },
            ],
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
        } as SmashUpCore;

        const runner = createCustomRunner(makeFullMatchState(core));
        const result = runner.run({
            name: '母星连续额外随从',
            commands: [
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c1', baseIndex: 0 } },
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c2', baseIndex: 0 } },
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c3', baseIndex: 0 } },
            ],
        });

        expect(result.steps[0]?.success).toBe(true);
        expect(result.steps[1]?.success).toBe(true);
        expect(result.steps[2]?.success).toBe(false);
        expect(result.steps[2]?.error).toBe('本回合随从额度已用完');
        expect(result.finalState.core.players['0'].minionsPlayed).toBe(2);
        expect(result.finalState.core.bases[0].minions.length).toBe(2);
    });

    it('POD 母星走完整 Pipeline 时也应授予一次额外随从额度', () => {
        const core: SmashUpCore = {
            players: {
                '0': {
                    id: '0', vp: 0,
                    hand: [
                        { uid: 'c1', defId: 'alien_invader_pod', type: 'minion', owner: '0' },
                        { uid: 'c2', defId: 'alien_collector_pod', type: 'minion', owner: '0' },
                    ],
                    deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.ALIENS_POD, SMASHUP_FACTION_IDS.DINOSAURS_POD] as [string, string],
                },
                '1': {
                    id: '1', vp: 0,
                    hand: [], deck: [], discard: [],
                    minionsPlayed: 0, minionLimit: 1,
                    actionsPlayed: 0, actionLimit: 1,
                    factions: [SMASHUP_FACTION_IDS.PIRATES, SMASHUP_FACTION_IDS.NINJAS] as [string, string],
                },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            bases: [
                { defId: 'base_the_homeworld_pod', minions: [], ongoingActions: [] },
                { defId: 'base_the_jungle_pod', minions: [], ongoingActions: [] },
                { defId: 'base_tar_pits_pod', minions: [], ongoingActions: [] },
            ],
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
        } as SmashUpCore;

        const runner = createCustomRunner(makeFullMatchState(core));
        const result = runner.run({
            name: 'POD 母星额外出牌',
            commands: [
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c1', baseIndex: 0 } },
                { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'c2', baseIndex: 0 } },
            ],
        });

        expect(result.steps[0]?.success).toBe(true);
        expect(result.steps[1]?.success).toBe(true);
        expect(result.finalState.core.bases[0].minions.length).toBe(2);
    });
});

describe('base_cave_of_shinies_pod: 每回合一次触发门槛', () => {
    it('本回合首次在该基地有己方随从被消灭时，获得 1VP', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_cave_of_shinies_pod',
                    minions: [],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
                turnDestroyedMinions: [],
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_cave_of_shinies_pod',
            playerId: '0',
            now: 2000,
        };

        const { events } = triggerExtendedBaseAbility('base_cave_of_shinies_pod', 'onMinionDestroyed', ctx);
        expect(events).toHaveLength(1);
        expect(events[0].type).toBe(SU_EVENTS.VP_AWARDED);
        expect((events[0] as any).payload.playerId).toBe('0');
        expect((events[0] as any).payload.amount).toBe(1);
    });

    it('本回合该基地已有消灭记录时，不再重复给 VP', () => {
        const ctx: BaseAbilityContext = {
            state: {
                bases: [{
                    defId: 'base_cave_of_shinies_pod',
                    minions: [],
                    ongoingActions: [],
                }],
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
                turnDestroyedMinions: [{ uid: 'm_prev', defId: 'd_prev', baseIndex: 0, owner: '0' }],
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_cave_of_shinies_pod',
            playerId: '0',
            now: 2001,
        };

        const { events } = triggerExtendedBaseAbility('base_cave_of_shinies_pod', 'onMinionDestroyed', ctx);
        expect(events).toHaveLength(0);
    });
});

describe('POD 基地专项行为', () => {
    const makeMinion = (uid: string, controller: string, power = 3, defId = 'd1') => ({
        uid,
        defId,
        controller,
        owner: controller,
        basePower: power,
        powerCounters: 0,
        powerModifier: 0,
        tempPowerModifier: 0,
        talentUsed: false,
        attachedActions: [],
    });

    const makeHand = (owner: string, count: number) =>
        Array.from({ length: count }, (_, i) => ({
            uid: `${owner}_h${i}`,
            defId: 'd1',
            type: 'minion' as const,
            owner,
        }));

    it('base_ninja_dojo_pod: afterScoring 为 no-op（无 Prompt）', () => {
        const { events } = triggerBaseAbility('base_ninja_dojo_pod', 'afterScoring', {
            state: {
                players: {},
                turnOrder: ['0', '1'],
                currentPlayerIndex: 0,
                baseDeck: [],
                turnNumber: 1,
                nextUid: 100,
                bases: [{
                    defId: 'base_ninja_dojo_pod',
                    minions: [makeMinion('m1', '0'), makeMinion('m2', '1')],
                    ongoingActions: [],
                }],
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_ninja_dojo_pod',
            playerId: '0',
            rankings: [{ playerId: '0', power: 3, vp: 2 }],
            now: 3000,
        });
        expect(events).toHaveLength(0);
    });

    it('base_temple_of_goju_pod: 同基地同回合已销毁过，也应继续置牌库底', () => {
        const state = {
            players: {
                '0': { id: '0', vp: 0, hand: [], discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
            },
            turnOrder: ['0'],
            currentPlayerIndex: 0,
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
            turnDestroyedMinions: [{ uid: 'm_prev', defId: 'd_prev', baseIndex: 0, owner: '0' }],
            bases: [{
                defId: 'base_temple_of_goju_pod',
                minions: [makeMinion('m4', '0', 3, 'test_minion')],
                ongoingActions: [],
            }],
        } as unknown as SmashUpCore;

        const next = reduce(state, makeMinionDestroyedEvent({minionUid: 'm4', minionDefId: 'test_minion', fromBaseIndex: 0, ownerId: '0', reason: 'test', timestamp: 3001 }) as any);

        expect(next.players['0'].discard).toHaveLength(0);
        expect(next.players['0'].deck.map((c: any) => c.uid)).toEqual(['m4']);
    });

    it('base_tar_pits: 同基地同回合第二次消灭仍放在已有牌的下方', () => {
        const state = {
            players: {
                '0': { id: '0', vp: 0, hand: [], discard: [], deck: [{ uid: "top" }], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
            },
            turnOrder: ['0'],
            currentPlayerIndex: 0,
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
            turnDestroyedMinions: [{ uid: 'm_prev', defId: 'd_prev', baseIndex: 0, owner: '0' }],
            bases: [{
                defId: 'base_tar_pits',
                minions: [makeMinion('m5', '0', 3, 'test_minion')],
                ongoingActions: [],
            }],
        } as unknown as SmashUpCore;
        const next = reduce(state, makeMinionDestroyedEvent({minionUid: 'm5', minionDefId: 'test_minion', fromBaseIndex: 0, ownerId: '0', reason: 'test', timestamp: 3002 }) as any);
        expect(next.players['0'].deck.map(c => c.uid)).toEqual(['top', 'm5']);
        expect(next.players['0'].discard).toHaveLength(0);
    });

    it('base_mushroom_kingdom_pod: 手牌严格大于对手时才触发', () => {
        const state = {
            players: {
                '0': { id: '0', vp: 0, hand: makeHand('0', 3), discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                '1': { id: '1', vp: 0, hand: makeHand('1', 2), discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
            bases: [
                { defId: 'base_mushroom_kingdom_pod', minions: [], ongoingActions: [] },
                { defId: 'base_other', minions: [makeMinion('m1', '1')], ongoingActions: [] },
            ],
        } as unknown as SmashUpCore;

        const yes = triggerBaseAbilityWithMS('base_mushroom_kingdom_pod', 'onTurnStart', {
            state,
            baseIndex: 0,
            baseDefId: 'base_mushroom_kingdom_pod',
            playerId: '0',
            now: 3002,
        });
        expect(getInteractionsFromResult(yes)).toHaveLength(1);

        const no = triggerBaseAbility('base_mushroom_kingdom_pod', 'onTurnStart', {
            state: {
                ...state,
                players: {
                    ...state.players,
                    '0': { ...state.players['0'], hand: makeHand('0', 2) },
                },
            } as SmashUpCore,
            baseIndex: 0,
            baseDefId: 'base_mushroom_kingdom_pod',
            playerId: '0',
            now: 3003,
        });
        expect(no.events).toHaveLength(0);
    });

    it('base_mushroom_kingdom_pod: 选中本基地随从时，应进入二段选基地并移出', () => {
        const state = {
            players: {
                '0': { id: '0', vp: 0, hand: makeHand('0', 3), discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
                '1': { id: '1', vp: 0, hand: makeHand('1', 1), discard: [], deck: [], minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1, factions: [] },
            },
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            baseDeck: [],
            turnNumber: 1,
            nextUid: 100,
            bases: [
                { defId: 'base_mushroom_kingdom_pod', minions: [makeMinion('m1', '0')], ongoingActions: [] },
                { defId: 'base_other_1', minions: [], ongoingActions: [] },
                { defId: 'base_other_2', minions: [], ongoingActions: [] },
            ],
        } as unknown as SmashUpCore;

        const result = triggerBaseAbilityWithMS('base_mushroom_kingdom_pod', 'onTurnStart', {
            state,
            matchState: makeMatchState(state),
            baseIndex: 0,
            baseDefId: 'base_mushroom_kingdom_pod',
            playerId: '0',
            now: 3004,
        });
        const interaction = getInteractionsFromResult(result)[0];
        const selected = getPromptOption(interaction, (o: any) => o.value?.minionUid === 'm1', 'mushroom kingdom minion option');
        const step1 = respondToPromptOption(
            result.matchState!,
            (o: any) => o.value?.minionUid === selected.value.minionUid,
            'mushroom kingdom minion option',
            '0',
            dummyRandom,
        );
        expect(step1.success, step1.error).toBe(true);
        const chooseBaseInteraction = getSimpleChoicePrompt(step1.finalState, 'base_mushroom_kingdom_pod_choose_base');
        const destinationOption = getPromptOption(chooseBaseInteraction, (o: any) => o.value?.baseIndex === 1, 'mushroom kingdom destination base option');

        const step2 = respondToPromptOption(
            step1.finalState,
            (o: any) => o.value?.baseIndex === destinationOption.value.baseIndex,
            'mushroom kingdom destination base option',
            '0',
            dummyRandom,
        );
        expect(step2.success, step2.error).toBe(true);
        const moveEvent = (step2.events ?? []).find((e: any) => e.type === SU_EVENTS.MINION_MOVED) as any;
        expect(moveEvent.payload.fromBaseIndex).toBe(0);
        expect(moveEvent.payload.toBaseIndex).toBe(1);
    });
});
