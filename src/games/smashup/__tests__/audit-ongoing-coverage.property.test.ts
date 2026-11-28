// Feature: smashup-full-faction-audit, Property 2: 持续效果注册覆盖
/**
 * 大杀四方 - 持续效果注册覆盖审计
 *
 * **Validates: Requirements 11.1, 11.2, 11.3**
 *
 * 穷举行动卡原始效果明确带有“持续 / Ongoing”语义的对象，再核对持续效果注册表或已审阅的替代运行时入口。
 * subtype === 'ongoing' 只说明卡牌留在场上；它本身不能证明卡面有持续规则效果。
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { getAllCardDefs, getCardI18nDescription, checkAbilityRegistration, checkOngoingRegistration } from './helpers/auditUtils';
import { initAllAbilities, resetAbilityInit } from '../abilities';
import type { ActionCardDef } from '../domain/types';

// ============================================================================
// 初始化：注册所有能力
// ============================================================================

beforeAll(() => {
    resetAbilityInit();
    initAllAbilities();
});

// ============================================================================
// 白名单：通过 abilityRegistry 或特殊机制实现的 ongoing 行动卡
// ============================================================================

/**
 * 以下 ongoing 行动卡的效果通过 abilityRegistry（talent 等标签）或特殊机制实现，
 * 不在 ongoingEffects/ongoingModifiers 注册表中注册。
 * 与 abilityBehaviorAudit.test.ts 中的白名单保持一致。
 */
const WHITELIST = new Set([
    'cthulhu_altar',              // 祭坛：天赋效果由 abilityRegistry 处理
    'cthulhu_complete_the_ritual', // 完成仪式：特殊效果
    'innsmouth_sacred_circle',    // 神圣之环：天赋效果
    'innsmouth_in_plain_sight',   // 众目睽睽：保护效果已注册
    'steampunk_zeppelin',         // 飞艇：天赋效果由 abilityRegistry 处理
    'ghost_make_contact',         // 交朋友：控制权转移由特殊逻辑处理
    'ghost_make_contact_pod',     // Make Contact Pod：由附着时控制权切换和离场还原逻辑处理
    'zombie_theyre_coming_to_get_you', // 它们为你而来：通过 DiscardPlayProvider 实现弃牌堆出牌
    'zombie_theyre_coming_to_get_you_pod', // POD 别名由同一 provider 按牌面 ID 匹配
    'goblins_recruiters', // 招募员：coin flip 消费入口扫描持续牌实例，并有结果集成测试
    'munchkin_clerics_curse_of_uselessness', // 无用诅咒：基地总力消费者置零宿主力量，并测试移除恢复
    'grimms_fairy_tales_grimms_blessing', // 格林祝福：cardNameTraits 处理名称特征和玩家视图投影
    'miskatonic_lost_knowledge',  // 通往超凡的门：天赋效果由 abilityRegistry 处理（talent）
    'miskatonic_eldritch_gate_pod', // Eldritch Gate：ongoing 是基地上的天赋宿主，效果由 abilityRegistry 处理（talent）
    'trickster_enshrouding_mist', // 隐蔽迷雾：回合开始时由共享回合入口发放基地限定额外随从额度
    'werewolf_leader_of_the_pack', // 狼群领袖：ongoing(minion)+talent 由 abilityRegistry 处理
    'werewolf_moontouched',       // 月之触：ongoing(minion)+talent 由 abilityRegistry 处理
    'munchkin_treasure_potion_of_duplication', // 复制药水：ongoing 是天赋宿主；效果由 abilityRegistry 的 talent 处理
]);

// ============================================================================
// 数据准备：收集卡面明确声明持续规则效果的 ongoing 行动卡
// ============================================================================

interface OngoingCard {
    defId: string;
    faction: string;
}

/**
 * 收集所有卡面效果明确声明“持续 / Ongoing”的 ongoing 行动卡。
 * 排除由已审阅的非 ongoing 注册链处理的对象。
 */
function collectOngoingActionCards(): OngoingCard[] {
    const allCards = getAllCardDefs();
    const cards: OngoingCard[] = [];

    for (const card of allCards) {
        if (card.type !== 'action') continue;
        const actionCard = card as ActionCardDef;
        if (actionCard.subtype !== 'ongoing') continue;
        if (WHITELIST.has(card.id)) continue;
        if (hasAttachedTalentRuntime(actionCard)) continue;
        const effectText = getCardI18nDescription(card.id).effectText;
        if (!/(?:持续|Ongoing)\s*[:：]/i.test(effectText)) continue;

        cards.push({
            defId: card.id,
            faction: card.faction,
        });
    }

    return cards;
}

function hasAttachedTalentRuntime(card: ActionCardDef): boolean {
    return card.ongoingTarget === 'minion'
        && checkAbilityRegistration(card.id, 'talent').registered;
}

// ============================================================================
// 属性测试
// ============================================================================

describe('持续效果注册覆盖', () => {
    it('逐一验证卡面持续效果存在注册或已审阅的替代运行时入口', () => {
        const ongoingCards = collectOngoingActionCards();

        // 确保有足够的测试数据
        expect(ongoingCards.length).toBeGreaterThan(0);

        const missingRegistrations: string[] = [];
        for (const card of ongoingCards) {
            const result = checkOngoingRegistration(card.defId);
            if (!result.registered) {
                missingRegistrations.push(
                    `ongoing 行动卡 [${card.defId}] (派系: ${card.faction}) 未在任何 ongoing 注册表中注册。` +
                    `\n  检查结果: protection=${result.registries.protection}, ` +
                    `restriction=${result.registries.restriction}, ` +
                    `trigger=${result.registries.trigger}, ` +
                    `interceptor=${result.registries.interceptor}, ` +
                    `baseAbilitySuppression=${result.registries.baseAbilitySuppression}, ` +
                    `baseScoringSuppression=${result.registries.baseScoringSuppression}, ` +
                    `baseVpModifier=${result.registries.baseVpModifier}, ` +
                    `cardAbilitySuppression=${result.registries.cardAbilitySuppression}, ` +
                    `powerModifier=${result.registries.powerModifier}, ` +
                    `breakpointModifier=${result.registries.breakpointModifier}`,
                );
            }
        }
        expect(missingRegistrations, missingRegistrations.join('\n')).toEqual([]);
    });
});
