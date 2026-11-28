// Feature: smashup-full-faction-audit, Property 1: 能力标签执行器全覆盖
/**
 * 大杀四方 - 能力标签执行器全覆盖审计
 *
 * **Validates: Requirements 1.1-1.8, 2.1-2.4, 3.1-3.4, 4.1-4.4**
 *
 * 穷举所有普通 minion/action 定义的非豁免标签，核对其 abilityRegistry 注册或标签对应的替代运行时入口。
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { getAllCardDefs, checkAbilityRegistration } from './helpers/auditUtils';
import { initAllAbilities, resetAbilityInit } from '../abilities';
import type { CardDef, AbilityTag } from '../domain/types';
import { getOngoingRuntimeRegistrationShape } from '../domain/ongoingEffects';

// ============================================================================
// 初始化：注册所有能力
// ============================================================================

beforeAll(() => {
    resetAbilityInit();
    initAllAbilities();
});

// ============================================================================
// 常量
// ============================================================================

/**
 * 豁免标签集合：这些标签由其他系统处理，不需要 abilityRegistry 执行器。
 * - ongoing: 由 ongoingEffects / ongoingModifiers 注册表处理
 * - extra: 由出牌限制系统处理（额外出牌次数），不需要独立执行器
 */
const EXEMPT_TAGS = new Set<AbilityTag>(['ongoing', 'extra']);

/**
 * 特定 (defId, tag) 豁免集合：这些卡牌的特定标签通过字段元数据和共享窗口实现，不需要 abilityRegistry 执行器。
 * - ninja_shinobi::special: 通过 beforeScoringPlayable 标记在 Me First! 窗口中打出，
 *   不再使用 beforeScoring 触发器和传统 abilityRegistry 执行器。
 */
const EXEMPT_CARD_TAGS = new Set<string>([
    'ninja_shinobi::special',
]);

function hasSpecialRuntimeRoute(defId: string): boolean {
    const card = getAllCardDefs().find((candidate): candidate is CardDef => candidate.id === defId);
    if (!card) return false;
    if ('specialTiming' in card && card.specialTiming) return true;
    if ('responseWindowTiming' in card && card.responseWindowTiming) return true;
    if ('beforeScoringPlayable' in card && card.beforeScoringPlayable) return true;
    if (card.type === 'minion' && card.playAsAction) return true;
    const runtimeRegistration = getOngoingRuntimeRegistrationShape(defId);
    return runtimeRegistration.triggerTimings.size > 0 || runtimeRegistration.hasBaseVpModifier;
}

// ============================================================================
// 数据准备：收集所有声明了非豁免 abilityTags 的卡牌
// ============================================================================

interface CardWithTag {
    defId: string;
    tag: AbilityTag;
    faction: string;
    cardType: 'minion' | 'action';
}

/**
 * 收集所有需要检查的 (卡牌, 标签) 对。
 * 排除泰坦定义：泰坦由单独的激活窗口和泰坦天赋校验链处理，不属于普通卡牌 abilityRegistry 覆盖。
 */
function collectCardTagPairs(): CardWithTag[] {
    const allCards = getAllCardDefs();
    const pairs: CardWithTag[] = [];

    for (const card of allCards) {
        if (card.type !== 'minion' && card.type !== 'action') continue;
        if (!card.abilityTags || card.abilityTags.length === 0) continue;

        for (const tag of card.abilityTags) {
            if (EXEMPT_TAGS.has(tag)) continue;
            if (EXEMPT_CARD_TAGS.has(`${card.id}::${tag}`)) continue;
            pairs.push({
                defId: card.id,
                tag,
                faction: card.faction,
                cardType: card.type,
            });
        }
    }

    return pairs;
}

// ============================================================================
// 属性测试
// ============================================================================

describe('能力标签执行器全覆盖', () => {
    it('逐一验证声明了非豁免 abilityTags 的卡牌存在对应执行器或替代运行时入口', () => {
        const pairs = collectCardTagPairs();

        // 确保有足够的测试数据
        expect(pairs.length).toBeGreaterThan(0);

        const missingRegistrations: string[] = [];
        for (const pair of pairs) {
            const result = checkAbilityRegistration(pair.defId, pair.tag);
            const coveredBySpecialRuntime = pair.tag === 'special' && hasSpecialRuntimeRoute(pair.defId);
            if (!result.registered && !coveredBySpecialRuntime) {
                missingRegistrations.push(
                    `卡牌 [${pair.defId}] (派系: ${pair.faction}, 类型: ${pair.cardType}) ` +
                    `的标签 "${pair.tag}" 未在 abilityRegistry 中注册 (key: ${result.key})`,
                );
            }
        }
        expect(missingRegistrations, missingRegistrations.join('\n')).toEqual([]);
    });
});
