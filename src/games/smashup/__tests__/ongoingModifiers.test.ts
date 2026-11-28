/**
 * 大杀四方 - 持续力量修正系统测试
 *
 * 覆盖：
 * - 基础设施（getEffectivePower / getPlayerEffectivePowerOnBase / getTotalEffectivePowerOnBase）
 * - 恐龙：dino_armor_stego（重装剑龙 +2 非己方回合）
 * - 恐龙：dino_war_raptor（战争猛禽 同基地猛禽数 +1）
 * - 机器人：robot_microbot_alpha（微型机阿尔法号 +其他己方随从数）
 * - 机器人：robot_microbot_fixer（微型机修理者 己方随从 +1）
 * - 幽灵：ghost_haunting（不散阴魂 手牌≤2 时 +3）
 */

import { describe, it, expect, beforeAll } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../abilities';
import { clearRegistry } from '../domain/abilityRegistry';
import { clearBaseAbilityRegistry } from '../domain/baseAbilities';
import {
    getEffectivePower,
    getPlayerEffectivePowerOnBase,
    getTotalEffectivePowerOnBase,
    clearPowerModifierRegistry,
} from '../domain/ongoingModifiers';
import { reduce } from '../domain/reduce';
import { SU_EVENTS } from '../domain/types';
import { makeMinion, makeCard, makePlayer, makeState } from './helpers';

beforeAll(() => {
    clearRegistry();
    clearBaseAbilityRegistry();
    clearPowerModifierRegistry();
    resetAbilityInit();
    initAllAbilities();
});

// ============================================================================
// 辅助函数
// ============================================================================





// ============================================================================
// 基础设施
// ============================================================================

describe('持续力量修正基础设施', () => {
    it('无修正时 getEffectivePower 等于 basePower + powerModifier', () => {
        const minion = makeMinion('m1', 'test_minion', '0', 3, { powerModifier: 0 });
        minion.powerModifier = 2;
        const state = makeState({
            bases: [{ defId: 'base_a', minions: [minion], ongoingActions: [] }],
        });
        expect(getEffectivePower(state, minion, 0)).toBe(5); // 3 + 2
    });

    it('getPlayerEffectivePowerOnBase 正确累加', () => {
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const m2 = makeMinion('m2', 'test_b', '0', 3, { powerModifier: 0 });
        const m3 = makeMinion('m3', 'test_c', '1', 5, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [m1, m2, m3], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(5); // 2 + 3
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(5);
    });

    it('getTotalEffectivePowerOnBase 正确累加所有随从', () => {
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const m2 = makeMinion('m2', 'test_b', '1', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [m1, m2], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(5);
    });

    it('mermaids_siren 只减少控制者总力量，不改变基地总力量', () => {
        const siren = makeMinion('siren-1', 'mermaids_siren', '0', 2, { powerModifier: 0 });
        const victim = makeMinion('victim-1', 'test_minion', '1', 4, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [siren, victim], ongoingActions: [] };
        const state = makeState({ currentPlayerIndex: 0, bases: [base] });

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(3);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(6);
    });

    it('mermaids_siren 会让同一玩家在这里的每个随从都各减 1 点总力量贡献', () => {
        const siren = makeMinion('siren-1', 'mermaids_siren', '0', 2, { powerModifier: 0 });
        const victimA = makeMinion('victim-1', 'test_minion', '1', 4, { powerModifier: 0 });
        const victimB = makeMinion('victim-2', 'test_minion', '1', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [siren, victimA, victimB], ongoingActions: [] };
        const state = makeState({ currentPlayerIndex: 0, bases: [base] });

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(5);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(9);
    });

    it('base_mermaid_reef 只在当前玩家回合压低其他玩家总力量，不改变基地总力量', () => {
        const mine = makeMinion('m1', 'test_minion', '0', 2, { powerModifier: 0 });
        const theirs = makeMinion('m2', 'test_minion', '1', 4, { powerModifier: 0 });
        const base = { defId: 'base_mermaid_reef', minions: [mine, theirs], ongoingActions: [] };
        const state = makeState({ currentPlayerIndex: 0, bases: [base] });

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(2);
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(3);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(6);
    });

    it('base_mermaid_reef 会让同一玩家在这里的每个随从都各减 1 点总力量贡献', () => {
        const mine = makeMinion('m1', 'test_minion', '0', 2, { powerModifier: 0 });
        const theirsA = makeMinion('m2', 'test_minion', '1', 4, { powerModifier: 0 });
        const theirsB = makeMinion('m3', 'test_minion', '1', 3, { powerModifier: 0 });
        const base = { defId: 'base_mermaid_reef', minions: [mine, theirsA, theirsB], ongoingActions: [] };
        const state = makeState({ currentPlayerIndex: 0, bases: [base] });

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(5);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(9);
    });

    it('mermaids_siren 与 base_mermaid_reef 会按随从逐个叠加压低控制者总力量', () => {
        const siren = makeMinion('siren-1', 'mermaids_siren', '0', 2, { powerModifier: 0 });
        const victimA = makeMinion('victim-1', 'test_minion', '1', 4, { powerModifier: 0 });
        const victimB = makeMinion('victim-2', 'test_minion', '1', 3, { powerModifier: 0 });
        const base = { defId: 'base_mermaid_reef', minions: [siren, victimA, victimB], ongoingActions: [] };
        const state = makeState({ currentPlayerIndex: 0, bases: [base] });

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(3);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(9);
    });

    it('mermaids_desert_island 会压制这里所有随从对各自控制者总力量的贡献，但不改变基地总力量', () => {
        const m1 = makeMinion('m1', 'test_minion', '0', 3, { powerModifier: 0 });
        const m2 = makeMinion('m2', 'test_minion', '1', 4, { powerModifier: 0 });
        const base = {
            defId: 'base_a',
            minions: [m1, m2],
            ongoingActions: [{ uid: 'desert-1', defId: 'mermaids_desert_island', ownerId: '0' }],
        };
        const state = makeState({ bases: [base] });

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(0);
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(0);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(7);
    });

    it('mermaids_charmed 通过 metadata 压制总力量贡献，不直接改爆点用力量', () => {
        const target = makeMinion('target-1', 'test_minion', '1', 3, {
            powerModifier: 0,
            metadata: { mermaidsCharmedSuppressedTurn: 1 },
        });
        const base = { defId: 'base_a', minions: [target], ongoingActions: [] };
        const state = makeState({ turnNumber: 1, bases: [base] });

        expect(getEffectivePower(state, target, 0)).toBe(3);
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(0);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(3);
    });

    it.each([
        'mermaids_temptress',
        'mermaids_temptress_pod',
    ])('%s 在其他玩家自己的回合把自己的随从移动到这里时仍应 +2', (temptressDefId) => {
        const enemy = makeMinion('enemy-1', 'test_minion', '1', 3, { powerModifier: 0 });
        const temptress = makeMinion('temptress-1', temptressDefId, '0', 4, { powerModifier: 0 });
        const state = makeState({
            turnOrder: ['0', '1'],
            currentPlayerIndex: 1,
            bases: [
                { defId: 'base_a', minions: [enemy], ongoingActions: [] },
                { defId: 'base_b', minions: [temptress], ongoingActions: [] },
            ],
        });

        const moved = reduce(state, {
            type: SU_EVENTS.MINION_MOVED,
            payload: {
                minionUid: 'enemy-1',
                minionDefId: 'test_minion',
                fromBaseIndex: 0,
                toBaseIndex: 1,
                reason: 'test_move',
            },
        });
        const movedTemptress = moved.bases[1].minions.find(minion => minion.uid === 'temptress-1');

        expect(moved.minionsMovedToBaseThisTurn?.['1']?.[1]).toBe(1);
        expect(moved.movedToBasesThisTurn?.[1] ?? false).toBe(false);
        expect(movedTemptress).toBeTruthy();
        expect(getEffectivePower(moved, movedTemptress!, 1)).toBe(6);
    });

    it('当前玩家把对手随从移动到基地时，应按当前玩家维度记录 bearing_down_pod 的对手移动状态', () => {
        const enemy = makeMinion('enemy-1', 'test_minion', '1', 4, { powerModifier: 0 });
        const mover = makeMinion('mover-1', 'test_minion', '0', 4, { powerModifier: 0 });
        const state = makeState({
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            bases: [
                { defId: 'base_a', minions: [enemy], ongoingActions: [] },
                { defId: 'base_b', minions: [mover], ongoingActions: [] },
            ],
        });

        const moved = reduce(state, {
            type: SU_EVENTS.MINION_MOVED,
            payload: {
                minionUid: 'enemy-1',
                minionDefId: 'test_minion',
                fromBaseIndex: 0,
                toBaseIndex: 1,
                reason: 'test_move',
            },
        });

        expect(moved.movedToBasesThisTurn?.[1]?.['0']).toBe(true);
        expect(moved.movedToBasesThisTurn?.[1]?.['1']).toBeUndefined();
    });
});

describe('suppressed source modifiers', () => {
    it('suppressed steampunk_aggromotive should not grant base power bonus', () => {
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const base = {
            defId: 'base_a',
            minions: [m1],
            ongoingActions: [{ uid: 'ag1', defId: 'steampunk_aggromotive', ownerId: '0' }],
        };
        const state = makeState({
            bases: [base],
            suppressedCardsUntilTurnStart: [{
                cardUid: 'ag1',
                baseIndex: 0,
                suppressorPlayerId: '0',
                cardType: 'ongoing',
            }],
        } as any);

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(2);
    });

    it('suppressed dino_upgrade should not grant attached +2 power', () => {
        const minion = makeMinion('m1', 'test_minion', '0', 3, {
            attachedActions: [{ uid: 'up-1', defId: 'dino_upgrade', ownerId: '0' }],
        });
        const base = { defId: 'base_a', minions: [minion], ongoingActions: [] };
        const state = makeState({
            bases: [base],
            suppressedCardsUntilTurnStart: [{
                cardUid: 'up-1',
                baseIndex: 0,
                suppressorPlayerId: '0',
                cardType: 'attached',
            }],
        } as any);

        expect(getEffectivePower(state, minion, 0)).toBe(3);
    });

    it('suppressed mermaids_siren 不应继续压低对手总力量', () => {
        const siren = makeMinion('siren-1', 'mermaids_siren', '0', 2, { powerModifier: 0 });
        const victim = makeMinion('victim-1', 'test_minion', '1', 4, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [siren, victim], ongoingActions: [] };
        const state = makeState({
            currentPlayerIndex: 0,
            bases: [base],
            suppressedCardsUntilTurnStart: [{
                cardUid: 'siren-1',
                baseIndex: 0,
                suppressorPlayerId: '1',
                cardType: 'minion',
            }],
        } as any);

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(4);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(6);
    });

    it('suppressed base_mermaid_reef 不应继续压低其他玩家总力量', () => {
        const mine = makeMinion('m1', 'test_minion', '0', 2, { powerModifier: 0 });
        const theirs = makeMinion('m2', 'test_minion', '1', 4, { powerModifier: 0 });
        const base = { defId: 'base_mermaid_reef', minions: [mine, theirs], ongoingActions: [] };
        const state = makeState({
            currentPlayerIndex: 0,
            bases: [base],
            suppressedBasesUntilTurnStart: [{
                baseIndex: 0,
                suppressorPlayerId: '1',
            }],
        } as any);

        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(4);
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(6);
    });
});

describe('steampunk_steam_man borrowed action controller seam', () => {
    it('borrowed 基地 ongoing 应按控制者而不是真实 owner 给 steampunk_steam_man +1 力量', () => {
        const steamMan = makeMinion('steam-1', 'steampunk_steam_man', '0', 3, { powerModifier: 0, powerCounters: 0 });
        const base = {
            defId: 'base_a',
            minions: [steamMan],
            ongoingActions: [{
                uid: 'borrowed-base-action',
                defId: 'test_action',
                ownerId: '1',
                metadata: { sourceControllerId: '0' },
            } as any],
        };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, steamMan, 0)).toBe(4);
    });

    it('borrowed 附着行动应按控制者而不是真实 owner 给 steampunk_steam_man +1 力量', () => {
        const host = makeMinion('host-1', 'test_minion', '1', 3, {
            powerModifier: 0,
            attachedActions: [{
                uid: 'borrowed-attached-action',
                defId: 'test_action',
                ownerId: '1',
                metadata: { sourceControllerId: '0' },
            } as any],
        });
        const steamMan = makeMinion('steam-1', 'steampunk_steam_man', '0', 3, { powerModifier: 0, powerCounters: 0 });
        const base = {
            defId: 'base_a',
            minions: [steamMan, host],
            ongoingActions: [],
        };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, steamMan, 0)).toBe(4);
    });
});

describe('fairies_daisy_chain borrowed action controller seam', () => {
    it('POD 雏菊花环应按附着行动控制者修正宿主力量', () => {
        const host = makeMinion('host-pod', 'test_minion', '0', 3, {
            powerModifier: 0,
            attachedActions: [{
                uid: 'daisy-pod-plus',
                defId: 'fairies_daisy_chain_pod',
                ownerId: '1',
            } as any],
        });
        const state = makeState({ bases: [{ defId: 'base_a', minions: [host], ongoingActions: [] }] });

        expect(getEffectivePower(state, host, 0)).toBe(1);
    });

    it('borrowed 雏菊花环应按控制者而不是真实 owner 给宿主 +2 力量', () => {
        const host = makeMinion('host-1', 'test_minion', '0', 3, {
            powerModifier: 0,
            attachedActions: [{
                uid: 'borrowed-daisy-plus',
                defId: 'fairies_daisy_chain',
                ownerId: '1',
                metadata: { sourceControllerId: '0' },
            } as any],
        });
        const state = makeState({
            bases: [{ defId: 'base_a', minions: [host], ongoingActions: [] }],
        });

        expect(getEffectivePower(state, host, 0)).toBe(5);
    });

    it('控制权不在宿主玩家手里的 borrowed 雏菊花环应给宿主 -2 力量', () => {
        const host = makeMinion('host-1', 'test_minion', '0', 3, {
            powerModifier: 0,
            attachedActions: [{
                uid: 'borrowed-daisy-minus',
                defId: 'fairies_daisy_chain',
                ownerId: '0',
                metadata: { sourceControllerId: '1' },
            } as any],
        });
        const state = makeState({
            bases: [{ defId: 'base_a', minions: [host], ongoingActions: [] }],
        });

        expect(getEffectivePower(state, host, 0)).toBe(1);
    });
});

describe('migrated ongoing authoring seams', () => {
    it('fairies_enchantment 应同时识别基础版与 POD 版 metadata 模式并按配置累计力量', () => {
        const host = makeMinion('host-1', 'test_minion', '0', 3, { powerModifier: 0 });
        const state = makeState({
            bases: [{
                defId: 'base_a',
                minions: [host],
                ongoingActions: [
                    { uid: 'enchant-plus', defId: 'fairies_enchantment', ownerId: '0', metadata: { fairiesEnchantmentMode: 'plus' } },
                    { uid: 'enchant-minus-pod', defId: 'fairies_enchantment_pod', ownerId: '1', metadata: { fairiesEnchantmentMode: 'minus' } },
                ] as any,
            }],
        });

        expect(getEffectivePower(state, host, 0)).toBe(3);
    });

    it('cyborg_apes_juiced_up_pod 应按宿主全部附着行动数量给力量且不双算', () => {
        const host = makeMinion('host-1', 'test_minion', '0', 2, {
            powerModifier: 0,
            attachedActions: [
                { uid: 'juice-pod', defId: 'cyborg_apes_juiced_up_pod', ownerId: '1' },
                { uid: 'shield-a', defId: 'cyborg_apes_shielding', ownerId: '0' },
                { uid: 'uplink-a', defId: 'cyborg_apes_missing_uplink', ownerId: '0' },
            ],
        });
        const state = makeState({
            bases: [{ defId: 'base_monkey_lab', minions: [host], ongoingActions: [] }],
        });

        expect(getEffectivePower(state, host, 0)).toBe(11);
    });
});

// ============================================================================
// 恐龙：重装剑龙
// ============================================================================

describe('dino_armor_stego（重装剑龙 ongoing）', () => {
    it('非己方回合时 +2 力量', () => {
        const stego = makeMinion('stego', 'dino_armor_stego', '1', 3, { powerModifier: 0 });
        const state = makeState({
            currentPlayerIndex: 0, // 玩家0的回合
            bases: [{ defId: 'base_a', minions: [stego], ongoingActions: [] }],
        });
        // 剑龙属于玩家1，当前是玩家0的回合 → +2
        expect(getEffectivePower(state, stego, 0)).toBe(5); // 3 + 2
    });

    it('己方回合时无修正', () => {
        const stego = makeMinion('stego', 'dino_armor_stego', '0', 3, { powerModifier: 0 });
        const state = makeState({
            currentPlayerIndex: 0, // 玩家0的回合
            bases: [{ defId: 'base_a', minions: [stego], ongoingActions: [] }],
        });
        // 剑龙属于玩家0，当前也是玩家0的回合 → 无修正
        expect(getEffectivePower(state, stego, 0)).toBe(3);
    });

    it('多个剑龙各自独立计算', () => {
        const stego0 = makeMinion('s0', 'dino_armor_stego', '0', 3, { powerModifier: 0 });
        const stego1 = makeMinion('s1', 'dino_armor_stego', '1', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [stego0, stego1], ongoingActions: [] };
        const state = makeState({
            currentPlayerIndex: 0,
            bases: [base],
        });
        // 玩家0的回合：stego0 无修正，stego1 +2
        expect(getEffectivePower(state, stego0, 0)).toBe(3);
        expect(getEffectivePower(state, stego1, 0)).toBe(5);
    });

    it('不影响其他随从', () => {
        const stego = makeMinion('stego', 'dino_armor_stego', '1', 3, { powerModifier: 0 });
        const other = makeMinion('other', 'test_minion', '1', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [stego, other], ongoingActions: [] };
        const state = makeState({
            currentPlayerIndex: 0,
            bases: [base],
        });
        // other 不是剑龙，不受剑龙修正影响
        expect(getEffectivePower(state, other, 0)).toBe(2);
    });
});

// ============================================================================
// 恐龙：战争猛禽
// ============================================================================

describe('dino_war_raptor（战争猛禽 ongoing）', () => {
    it('单个猛禽 +1（含自身）', () => {
        const raptor = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [raptor], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, raptor, 0)).toBe(3); // 2 + 1
    });

    it('两个猛禽各 +2', () => {
        const r1 = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r2 = makeMinion('r2', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [r1, r2], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, r1, 0)).toBe(4); // 2 + 2
        expect(getEffectivePower(state, r2, 0)).toBe(4);
    });

    it('三个猛禽各 +3', () => {
        const r1 = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r2 = makeMinion('r2', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r3 = makeMinion('r3', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [r1, r2, r3], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, r1, 0)).toBe(5); // 2 + 3
    });

    it('不同基地的猛禽不互相加成', () => {
        const r1 = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r2 = makeMinion('r2', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const base0 = { defId: 'base_a', minions: [r1], ongoingActions: [] };
        const base1 = { defId: 'base_b', minions: [r2], ongoingActions: [] };
        const state = makeState({ bases: [base0, base1] });
        expect(getEffectivePower(state, r1, 0)).toBe(3); // 2 + 1（只有自己）
        expect(getEffectivePower(state, r2, 1)).toBe(3);
    });

    it('不同控制者的猛禽不互相加成', () => {
        const r0 = makeMinion('r0', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r1 = makeMinion('r1', 'dino_war_raptor', '1', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [r0, r1], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, r0, 0)).toBe(3); // 2 + 1（只有自己）
        expect(getEffectivePower(state, r1, 0)).toBe(3);
    });

    it('不影响非猛禽随从', () => {
        const raptor = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const other = makeMinion('other', 'test_minion', '0', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [raptor, other], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, other, 0)).toBe(3); // 不受猛禽影响
    });
});

// ============================================================================
// 机器人：微型机阿尔法号
// ============================================================================

describe('robot_microbot_alpha（微型机阿尔法号 ongoing）', () => {
    it('场上无其他己方随从时无修正', () => {
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [alpha], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, alpha, 0)).toBe(1);
    });

    it('同基地有2个其他己方随从时 +2', () => {
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const m2 = makeMinion('m2', 'test_b', '0', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [alpha, m1, m2], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, alpha, 0)).toBe(3); // 1 + 2
    });

    it('跨基地计算所有己方随从', () => {
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const m2 = makeMinion('m2', 'test_b', '0', 3, { powerModifier: 0 });
        const base0 = { defId: 'base_a', minions: [alpha, m1], ongoingActions: [] };
        const base1 = { defId: 'base_b', minions: [m2], ongoingActions: [] };
        const state = makeState({ bases: [base0, base1] });
        expect(getEffectivePower(state, alpha, 0)).toBe(3); // 1 + 2（m1 + m2）
    });

    it('不计算对手随从', () => {
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const enemy = makeMinion('e1', 'test_enemy', '1', 5, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [alpha, enemy], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, alpha, 0)).toBe(1); // 对手随从不计
    });

    it('不影响其他随从', () => {
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const other = makeMinion('other', 'test_minion', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [alpha, other], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, other, 0)).toBe(2); // 阿尔法号只加自身
    });
});

// ============================================================================
// 机器人：微型机修理者
// ============================================================================

describe('robot_microbot_fixer（微型机修理者 ongoing）', () => {
    it('修理者在场时己方微型机 +1（非微型机不受益）', () => {
        const fixer = makeMinion('fixer', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 }); // 非微型机
        const guard = makeMinion('guard', 'robot_microbot_guard', '0', 1, { powerModifier: 0 }); // 微型机
        const base = { defId: 'base_a', minions: [fixer, m1, guard], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, fixer, 0)).toBe(2); // 1 + 1（修理者自身是微型机，受益）
        expect(getEffectivePower(state, guard, 0)).toBe(2); // 1 + 1（微型机受益）
        expect(getEffectivePower(state, m1, 0)).toBe(2); // 非微型机不受益
    });

    it('两个修理者叠加 +2（仅微型机受益）', () => {
        const f1 = makeMinion('f1', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const f2 = makeMinion('f2', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 }); // 非微型机
        const base = { defId: 'base_a', minions: [f1, f2, m1], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, m1, 0)).toBe(2); // 非微型机不受益
        expect(getEffectivePower(state, f1, 0)).toBe(3); // 1 + 2（两个修理者各 +1）
    });

    it('不影响对手随从', () => {
        const fixer = makeMinion('fixer', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const enemy = makeMinion('e1', 'test_enemy', '1', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [fixer, enemy], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, enemy, 0)).toBe(3); // 不受修理者影响
    });

    it('跨基地生效（仅微型机受益）', () => {
        const fixer = makeMinion('fixer', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 }); // 非微型机
        const guard = makeMinion('guard', 'robot_microbot_guard', '0', 1, { powerModifier: 0 }); // 微型机
        const base0 = { defId: 'base_a', minions: [fixer], ongoingActions: [] };
        const base1 = { defId: 'base_b', minions: [m1, guard], ongoingActions: [] };
        const state = makeState({ bases: [base0, base1] });
        expect(getEffectivePower(state, m1, 1)).toBe(2); // 非微型机不受益
        expect(getEffectivePower(state, guard, 1)).toBe(2); // 1 + 1（微型机跨基地受益）
    });

    it('alpha 在场时所有己方随从视为微型机均受益', () => {
        const fixer = makeMinion('fixer', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 }); // alpha 在场时视为微型机
        const base = { defId: 'base_a', minions: [fixer, alpha, m1], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, m1, 0)).toBe(3); // 2 + 1（alpha 在场，视为微型机）
    });

    it('无修理者时无修正', () => {
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [m1], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        expect(getEffectivePower(state, m1, 0)).toBe(2);
    });
});

// ============================================================================
// 幽灵：不散阴魂
// ============================================================================

describe('ghost_haunting（不散阴魂 ongoing）', () => {
    it('手牌≤2时 +3 力量', () => {
        const haunting = makeMinion('h1', 'ghost_haunting', '0', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [haunting], ongoingActions: [] };
        const state = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('c1', 'test', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [base],
        });
        expect(getEffectivePower(state, haunting, 0)).toBe(6); // 3 + 3
    });

    it('手牌为空时 +3 力量', () => {
        const haunting = makeMinion('h1', 'ghost_haunting', '0', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [haunting], ongoingActions: [] };
        const state = makeState({
            players: {
                '0': makePlayer('0', { hand: [] }),
                '1': makePlayer('1'),
            },
            bases: [base],
        });
        expect(getEffectivePower(state, haunting, 0)).toBe(6);
    });

    it('手牌恰好2张时 +3 力量', () => {
        const haunting = makeMinion('h1', 'ghost_haunting', '0', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [haunting], ongoingActions: [] };
        const state = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('c1', 'test', 'minion', '0'),
                        makeCard('c2', 'test', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [base],
        });
        expect(getEffectivePower(state, haunting, 0)).toBe(6);
    });

    it('手牌>2时无修正', () => {
        const haunting = makeMinion('h1', 'ghost_haunting', '0', 3, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [haunting], ongoingActions: [] };
        const state = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('c1', 'test', 'minion', '0'),
                        makeCard('c2', 'test', 'minion', '0'),
                        makeCard('c3', 'test', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [base],
        });
        expect(getEffectivePower(state, haunting, 0)).toBe(3);
    });

    it('不影响其他随从', () => {
        const haunting = makeMinion('h1', 'ghost_haunting', '0', 3, { powerModifier: 0 });
        const other = makeMinion('other', 'test_minion', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [haunting, other], ongoingActions: [] };
        const state = makeState({
            players: {
                '0': makePlayer('0', { hand: [] }),
                '1': makePlayer('1'),
            },
            bases: [base],
        });
        expect(getEffectivePower(state, other, 0)).toBe(2);
    });
});

// ============================================================================
// 组合场景
// ============================================================================

describe('多个持续修正组合', () => {
    it('猛禽 + 修理者叠加', () => {
        // 猛禽属于玩家0，修理者也属于玩家0
        const raptor = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const fixer = makeMinion('fixer', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [raptor, fixer], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        // 猛禽不是微型机，不受修理者加成
        // 猛禽：basePower=2 + 猛禽修正=1（只有自己） = 3
        expect(getEffectivePower(state, raptor, 0)).toBe(3);
        // 修理者：basePower=1 + 修理者修正=1（自身是微型机） = 2
        expect(getEffectivePower(state, fixer, 0)).toBe(2);
    });

    it('阿尔法号 + 修理者叠加', () => {
        const alpha = makeMinion('alpha', 'robot_microbot_alpha', '0', 1, { powerModifier: 0 });
        const fixer = makeMinion('fixer', 'robot_microbot_fixer', '0', 1, { powerModifier: 0 });
        const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [alpha, fixer, m1], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        // 阿尔法号：basePower=1 + 阿尔法修正=2（fixer+m1） + 修理者修正=1 = 4
        expect(getEffectivePower(state, alpha, 0)).toBe(4);
        // m1：basePower=2 + 修理者修正=1 = 3
        expect(getEffectivePower(state, m1, 0)).toBe(3);
    });

    it('getPlayerEffectivePowerOnBase 含持续修正', () => {
        const r1 = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r2 = makeMinion('r2', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const enemy = makeMinion('e1', 'test_enemy', '1', 5, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [r1, r2, enemy], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        // 玩家0：r1=2+2=4, r2=2+2=4 → 总计 8
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(8);
        // 玩家1：enemy=5
        expect(getPlayerEffectivePowerOnBase(state, base, 0, '1')).toBe(5);
    });

    it('getTotalEffectivePowerOnBase 含持续修正', () => {
        const r1 = makeMinion('r1', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const r2 = makeMinion('r2', 'dino_war_raptor', '0', 2, { powerModifier: 0 });
        const enemy = makeMinion('e1', 'test_enemy', '1', 5, { powerModifier: 0 });
        const base = { defId: 'base_a', minions: [r1, r2, enemy], ongoingActions: [] };
        const state = makeState({ bases: [base] });
        // r1=4, r2=4, enemy=5 → 总计 13
        expect(getTotalEffectivePowerOnBase(state, base, 0)).toBe(13);
    });
});

// ============================================================================
// registerOngoingPowerModifier 声明式 API 通用测试
// ============================================================================

describe('registerOngoingPowerModifier 通用叠加', () => {
    // 辅助：创建基地 ongoing 行动卡
    function makeOngoing(defId: string, ownerId: string, uid?: string) {
        return { uid: uid ?? `ongoing_${defId}_${ownerId}`, defId, ownerId };
    }

    // --- opponentMinions：睡眠孢子 ---
    describe('opponentMinions（睡眠孢子 killer_plant_sleep_spores）', () => {
        it('单张对对手随从 -1', () => {
            const m1 = makeMinion('m1', 'test_a', '1', 5, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [makeOngoing('killer_plant_sleep_spores', '0')],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(4); // 5 - 1
        });

        it('两张叠加对对手随从 -2', () => {
            const m1 = makeMinion('m1', 'test_a', '1', 5, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [
                    makeOngoing('killer_plant_sleep_spores', '0', 'sp1'),
                    makeOngoing('killer_plant_sleep_spores', '0', 'sp2'),
                ],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(3); // 5 - 2
        });

        it('不影响 owner 自己的随从', () => {
            const own = makeMinion('own', 'test_a', '0', 5, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [own],
                ongoingActions: [makeOngoing('killer_plant_sleep_spores', '0')],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, own, 0)).toBe(5);
        });

        it('力量最低为 0', () => {
            const m1 = makeMinion('m1', 'test_a', '1', 1, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [
                    makeOngoing('killer_plant_sleep_spores', '0', 'sp1'),
                    makeOngoing('killer_plant_sleep_spores', '0', 'sp2'),
                    makeOngoing('killer_plant_sleep_spores', '0', 'sp3'),
                ],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(0); // max(0, 1-3)
        });

        it('borrowed 睡眠孢子应按控制者而不是真实 owner 压低对手随从', () => {
            const enemy = makeMinion('enemy-1', 'test_a', '1', 5, { powerModifier: 0 });
            const ally = makeMinion('ally-1', 'test_b', '0', 4, { powerModifier: 0 });
            const baseCore = makeState({
                bases: [{
                    defId: 'base_a',
                    minions: [ally, enemy],
                    ongoingActions: [],
                }],
            });
            const state = reduce(baseCore, {
                type: SU_EVENTS.ONGOING_ATTACHED,
                payload: {
                    cardUid: 'borrowed-spores-a',
                    defId: 'killer_plant_sleep_spores',
                    ownerId: '1',
                    sourcePlayerId: '0',
                    targetType: 'base',
                    targetBaseIndex: 0,
                },
                timestamp: 1,
            } as any);

            expect(getEffectivePower(state, state.bases[0].minions[0], 0)).toBe(4);
            expect(getEffectivePower(state, state.bases[0].minions[1], 0)).toBe(4);
        });
    });

    // --- ownerMinions：旋转弹头发射器 ---
    describe('ownerMinions（旋转弹头发射器 steampunk_rotary_slug_thrower）', () => {
        it('单张给己方随从 +2', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [makeOngoing('steampunk_rotary_slug_thrower', '0')],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(5); // 3 + 2
        });

        it('两张叠加给己方随从 +4', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [
                    makeOngoing('steampunk_rotary_slug_thrower', '0', 'rst1'),
                    makeOngoing('steampunk_rotary_slug_thrower', '0', 'rst2'),
                ],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(7); // 3 + 4
        });

        it('不影响对手随从', () => {
            const enemy = makeMinion('e1', 'test_a', '1', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [enemy],
                ongoingActions: [makeOngoing('steampunk_rotary_slug_thrower', '0')],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, enemy, 0)).toBe(3);
        });

        it('borrowed 旋转弹头发射器应按控制者而不是真实 owner 给控制者随从 +2', () => {
            const mine = makeMinion('m1', 'test_a', '0', 3, { powerModifier: 0 });
            const enemy = makeMinion('e1', 'test_b', '1', 4, { powerModifier: 0 });
            const baseCore = makeState({
                bases: [{
                    defId: 'base_a',
                    minions: [mine, enemy],
                    ongoingActions: [],
                }],
            });
            const state = reduce(baseCore, {
                type: SU_EVENTS.ONGOING_ATTACHED,
                payload: {
                    cardUid: 'borrowed-rotary-a',
                    defId: 'steampunk_rotary_slug_thrower',
                    ownerId: '1',
                    sourcePlayerId: '0',
                    targetType: 'base',
                    targetBaseIndex: 0,
                },
                timestamp: 1,
            } as any);

            expect(getEffectivePower(state, state.bases[0].minions[0], 0)).toBe(5);
            expect(getEffectivePower(state, state.bases[0].minions[1], 0)).toBe(4);
        });
    });

    // --- 基地级别力量修正：蒸汽机车 ---
    describe('基地级别力量修正（蒸汽机车 steampunk_aggromotive）', () => {
        it('给 owner 在基地的总力量 +5（不是给单个随从）', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
            const m2 = makeMinion('m2', 'test_b', '0', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1, m2],
                ongoingActions: [makeOngoing('steampunk_aggromotive', '0')],
            };
            const state = makeState({ bases: [base] });
            // 随从本身的力量不变
            expect(getEffectivePower(state, m1, 0)).toBe(2);
            expect(getEffectivePower(state, m2, 0)).toBe(3);
            // 但玩家在基地的总力量 = 2 + 3 + 5 = 10
            expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(10);
        });

        it('两张叠加给 owner 总力量 +10', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [
                    makeOngoing('steampunk_aggromotive', '0', 'ag1'),
                    makeOngoing('steampunk_aggromotive', '0', 'ag2'),
                ],
            };
            const state = makeState({ bases: [base] });
            // 随从本身的力量不变
            expect(getEffectivePower(state, m1, 0)).toBe(2);
            // 但玩家在基地的总力量 = 2 + 10 = 12
            expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(12);
        });

        it('owner 无随从时不生效', () => {
            const enemy = makeMinion('e1', 'test_a', '1', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [enemy],
                ongoingActions: [makeOngoing('steampunk_aggromotive', '0')],
            };
            const state = makeState({ bases: [base] });
            // 对手随从不受影响
            expect(getEffectivePower(state, enemy, 0)).toBe(3);
            // 玩家 0 没有随从，所以蒸汽机车不生效
            expect(getPlayerEffectivePowerOnBase(state, base, 0, '0')).toBe(0);
        });

        it('borrowed steampunk_aggromotive 应按控制者而不是真实 owner 给基地总力量 +5', () => {
            const mine = makeMinion('m1', 'test_a', '0', 2, { powerModifier: 0 });
            const baseCore = makeState({
                bases: [{
                    defId: 'base_a',
                    minions: [mine],
                    ongoingActions: [],
                }],
            });
            const state = reduce(baseCore, {
                type: SU_EVENTS.ONGOING_ATTACHED,
                payload: {
                    cardUid: 'agg-borrowed-a',
                    defId: 'steampunk_aggromotive',
                    ownerId: '1',
                    sourcePlayerId: '0',
                    targetType: 'base',
                    targetBaseIndex: 0,
                },
                timestamp: 1,
            } as any);

            expect(getPlayerEffectivePowerOnBase(state, state.bases[0], 0, '0')).toBe(7);
            expect(getPlayerEffectivePowerOnBase(state, state.bases[0], 0, '1')).toBe(0);
        });
    });

    // --- self (minion-attached)：升级 / 毒药 / 邓威奇恐怖 ---
    describe('self minion-attached（升级 / 毒药 / 邓威奇恐怖）', () => {
        it('升级：附着 1 张 +2', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, {
                attachedActions: [{ uid: 'u1', defId: 'dino_upgrade', ownerId: '0' }],
            });
            const base = { defId: 'base_a', minions: [m1], ongoingActions: [] };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(5); // 3 + 2
        });

        it('升级：附着 2 张叠加 +4', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, {
                attachedActions: [
                    { uid: 'u1', defId: 'dino_upgrade', ownerId: '0' },
                    { uid: 'u2', defId: 'dino_upgrade', ownerId: '0' },
                ],
            });
            const base = { defId: 'base_a', minions: [m1], ongoingActions: [] };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(7); // 3 + 4
        });

        it('毒药：附着 1 张 -4', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 5, {
                attachedActions: [{ uid: 'p1', defId: 'ninja_poison', ownerId: '1' }],
            });
            const base = { defId: 'base_a', minions: [m1], ongoingActions: [] };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(1); // 5 - 4
        });

        it('邓威奇恐怖：附着 1 张 +5', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, {
                attachedActions: [{ uid: 'dh1', defId: 'elder_thing_dunwich_horror', ownerId: '0' }],
            });
            const base = { defId: 'base_a', minions: [m1], ongoingActions: [] };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m1, 0)).toBe(8); // 3 + 5
        });

        it('不影响未附着的其他随从', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, {
                attachedActions: [{ uid: 'u1', defId: 'dino_upgrade', ownerId: '0' }],
            });
            const m2 = makeMinion('m2', 'test_b', '0', 4, { powerModifier: 0 });
            const base = { defId: 'base_a', minions: [m1, m2], ongoingActions: [] };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m2, 0)).toBe(4);
        });
    });

    // --- condition 参数：通灵之门 ---
    describe('condition 参数（通灵之门 ghost_door_to_the_beyond）', () => {
        it('手牌≤2 时己方随从 +2', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [makeOngoing('ghost_door_to_the_beyond', '0')],
            };
            const state = makeState({
                players: {
                    '0': makePlayer('0', { hand: [makeCard('c1', 'test', 'minion', '0')] }),
                    '1': makePlayer('1'),
                },
                bases: [base],
            });
            expect(getEffectivePower(state, m1, 0)).toBe(5); // 3 + 2
        });

        it('手牌>2 时不生效', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [makeOngoing('ghost_door_to_the_beyond', '0')],
            };
            const state = makeState({
                players: {
                    '0': makePlayer('0', {
                        hand: [
                            makeCard('c1', 'test', 'minion', '0'),
                            makeCard('c2', 'test', 'minion', '0'),
                            makeCard('c3', 'test', 'minion', '0'),
                        ],
                    }),
                    '1': makePlayer('1'),
                },
                bases: [base],
            });
            expect(getEffectivePower(state, m1, 0)).toBe(3);
        });

        it('条件满足时两张叠加 +4', () => {
            const m1 = makeMinion('m1', 'test_a', '0', 3, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m1],
                ongoingActions: [
                    makeOngoing('ghost_door_to_the_beyond', '0', 'gd1'),
                    makeOngoing('ghost_door_to_the_beyond', '0', 'gd2'),
                ],
            };
            const state = makeState({
                players: {
                    '0': makePlayer('0', { hand: [] }),
                    '1': makePlayer('1'),
                },
                bases: [base],
            });
            expect(getEffectivePower(state, m1, 0)).toBe(7); // 3 + 4
        });
    });

    // --- 混合场景：多种 ongoing 在同一基地 ---
    describe('多种 ongoing 在同一基地组合', () => {
        it('睡眠孢子 + 旋转弹头发射器同时生效', () => {
            const own = makeMinion('own', 'test_a', '0', 4, { powerModifier: 0 });
            const enemy = makeMinion('enemy', 'test_b', '1', 6, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [own, enemy],
                ongoingActions: [
                    makeOngoing('killer_plant_sleep_spores', '0'),
                    makeOngoing('steampunk_rotary_slug_thrower', '0'),
                ],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, own, 0)).toBe(6);   // 4 + 2（弹头）
            expect(getEffectivePower(state, enemy, 0)).toBe(5); // 6 - 1（孢子）
        });

        it('双方各打一张睡眠孢子互相减力', () => {
            const m0 = makeMinion('m0', 'test_a', '0', 5, { powerModifier: 0 });
            const m1 = makeMinion('m1', 'test_b', '1', 5, { powerModifier: 0 });
            const base = {
                defId: 'base_a',
                minions: [m0, m1],
                ongoingActions: [
                    makeOngoing('killer_plant_sleep_spores', '0', 'sp_p0'),
                    makeOngoing('killer_plant_sleep_spores', '1', 'sp_p1'),
                ],
            };
            const state = makeState({ bases: [base] });
            expect(getEffectivePower(state, m0, 0)).toBe(4); // 5 - 1（被玩家1的孢子影响）
            expect(getEffectivePower(state, m1, 0)).toBe(4); // 5 - 1（被玩家0的孢子影响）
        });
    });
});

describe('Pretty Pretty 猫咪与小马持续力量修正', () => {
    it('kitty_cats_grumpiness 只让附着随从 -2 力量', () => {
        const target = makeMinion('target', 'test_minion', '0', 3, {
            attachedActions: [{ uid: 'grumpy-1', defId: 'kitty_cats_grumpiness', ownerId: '1' }],
        });
        const other = makeMinion('other', 'test_minion', '0', 4);
        const base = { defId: 'base_a', minions: [target, other], ongoingActions: [] };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, target, 0)).toBe(1);
        expect(getEffectivePower(state, other, 0)).toBe(4);
    });

    it('kitty_cats_grumpiness 不会穿过行动保护继续降低目标力量', () => {
        const target = makeMinion('target', 'test_minion', '1', 3, {
            attachedActions: [{ uid: 'grumpy-1', defId: 'kitty_cats_grumpiness', ownerId: '0' }],
        });
        const base = {
            defId: 'base_a',
            minions: [target],
            ongoingActions: [{ uid: 'wild-1', defId: 'dino_wildlife_preserve', ownerId: '1' }],
        };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, target, 0)).toBe(3);
    });

    it('kitty_cats_hissy_fit 只让同基地其他玩家随从 -1 力量', () => {
        const ownerMinion = makeMinion('own', 'test_minion', '0', 3);
        const enemyMinion = makeMinion('enemy', 'test_minion', '1', 4);
        const base = {
            defId: 'base_a',
            minions: [ownerMinion, enemyMinion],
            ongoingActions: [{ uid: 'fit-1', defId: 'kitty_cats_hissy_fit', ownerId: '0' }],
        };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, ownerMinion, 0)).toBe(3);
        expect(getEffectivePower(state, enemyMinion, 0)).toBe(3);
    });

    it('kitty_cats_hissy_fit 不会穿过影响保护继续降低目标力量', () => {
        const ownerMinion = makeMinion('own', 'test_minion', '0', 3);
        const protectedEnemy = makeMinion('enemy', 'test_minion', '1', 4);
        const base = {
            defId: 'base_a',
            minions: [ownerMinion, protectedEnemy],
            ongoingActions: [
                { uid: 'fit-1', defId: 'kitty_cats_hissy_fit', ownerId: '0' },
                { uid: 'sup-1', defId: 'bear_cavalry_superiority', ownerId: '1' },
            ],
        };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, ownerMinion, 0)).toBe(3);
        expect(getEffectivePower(state, protectedEnemy, 0)).toBe(4);
    });

    it('mythic_horses_starlyte 按同基地其他己方随从数量给自己加力量', () => {
        const starlyte = makeMinion('starlyte', 'mythic_horses_starlyte', '0', 5);
        const friend = makeMinion('friend', 'test_minion', '0', 3);
        const enemy = makeMinion('enemy', 'test_minion', '1', 4);
        const base = { defId: 'base_a', minions: [starlyte, friend, enemy], ongoingActions: [] };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, starlyte, 0)).toBe(6);
        expect(getEffectivePower(state, friend, 0)).toBe(3);
        expect(getEffectivePower(state, enemy, 0)).toBe(4);
    });

    it('mythic_horses_pinkie 只在同基地有其他己方随从时自身 +1', () => {
        const pinkieWithFriend = makeMinion('pinkie-a', 'mythic_horses_pinkie', '0', 2);
        const friend = makeMinion('friend', 'test_minion', '0', 3);
        const pinkieAlone = makeMinion('pinkie-b', 'mythic_horses_pinkie', '0', 2);
        const state = makeState({
            bases: [
                { defId: 'base_a', minions: [pinkieWithFriend, friend], ongoingActions: [] },
                { defId: 'base_b', minions: [pinkieAlone], ongoingActions: [] },
            ],
        });

        expect(getEffectivePower(state, pinkieWithFriend, 0)).toBe(3);
        expect(getEffectivePower(state, pinkieAlone, 1)).toBe(2);
    });

    it('mythic_horses_encouragement_power 按每张附着牌 owner 逐个统计其他己方随从数量', () => {
        const target = makeMinion('target', 'test_minion', '1', 3, {
            attachedActions: [
                { uid: 'enc-0', defId: 'mythic_horses_encouragement_power', ownerId: '0' },
                { uid: 'enc-1', defId: 'mythic_horses_encouragement_power', ownerId: '1' },
            ],
        });
        const ownerZeroFriendA = makeMinion('friend-0a', 'test_minion', '0', 2);
        const ownerZeroFriendB = makeMinion('friend-0b', 'test_minion', '0', 2);
        const ownerOneFriend = makeMinion('friend-1', 'test_minion', '1', 2);
        const base = { defId: 'base_a', minions: [target, ownerZeroFriendA, ownerZeroFriendB, ownerOneFriend], ongoingActions: [] };
        const state = makeState({ bases: [base] });

        expect(getEffectivePower(state, target, 0)).toBe(6);
    });
});







