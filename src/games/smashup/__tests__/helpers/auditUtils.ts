/**
 * 大杀四方 - 审计工具函数模块
 *
 * 提供审计测试所需的数据访问、注册表检查、关键词→行为映射等工具函数。
 * 所有函数均为纯查询，不修改任何注册表状态。
 *
 * Requirements: 10.1, 10.2, 10.3
 */

import { __getDiscardPlayProviderIdsForTest } from '../../domain/discardPlayability';
import { getRegisteredActionCounter } from '../../domain/actionCounter';
import { isDeputyDefId } from '../../domain/duel';
import { extraPlayLimitSources } from '../../domain/commands';
import { isWraith } from '../../abilities/excellent_movies_teens';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { CardDef, BaseCardDef, ActionCardDef, FactionId } from '../../domain/types';
import { getCardDef, getFactionCards, getAllCardDefs as _getAllCardDefs, getAllBaseDefs as _getAllBaseDefs } from '../../data/cards';
import { hasAbility, getRegisteredAbilityKeys } from '../../domain/abilityRegistry';
import { getRegisteredOngoingEffectIds } from '../../domain/ongoingEffects';
import type { TriggerTiming } from '../../domain/ongoingEffects';
import { getRegisteredModifierIds } from '../../domain/ongoingModifiers';
import { hasBaseAbility } from '../../domain/baseAbilities';
import type { RegisteredBaseTriggerTiming } from '../../domain/baseAbilities';
import { getRegisteredInteractionHandlerIds } from '../../domain/abilityInteractionHandlers';
import { getCardDefActivatableAbilities } from '../../domain/activationMetadata';
import { getActionLikeResponseWindowTiming, isMinionLikeRespondableInWindow } from '../../domain/utils';

// ============================================================================
// 重新导出测试辅助函数
// ============================================================================

export {
    makeMinion,
    makeMinionFromOverrides,
    makePlayer,
    makePlayerWithFactions,
    makeCard,
    makeBase,
    makeState,
    makeStateWithBases,
    makeStateWithMadness,
    makeMatchState,
    applyEvents,
    triggerBaseAbilityWithMS,
    getInteractionsFromResult,
} from '../helpers';

// ============================================================================
// i18n 数据缓存
// ============================================================================

let _zhCNCache: Record<string, unknown> | null = null;

/** 获取中文 i18n 数据（懒加载 + 缓存） */
function getZhCN(): Record<string, unknown> {
    if (!_zhCNCache) {
        _zhCNCache = JSON.parse(
            readFileSync(
                resolve(__dirname, '../../../../../public/locales/zh-CN/game-smashup.json'),
                'utf-8',
            ),
        );
    }
    return _zhCNCache!;
}

// ============================================================================
// 卡牌定义查询
// ============================================================================

/** 获取指定派系的所有卡牌定义 */
export function getAllCardDefs(factionId?: FactionId): CardDef[] {
    if (factionId) {
        return getFactionCards(factionId);
    }
    return _getAllCardDefs();
}

/** 获取所有基地定义 */
export function getAllBaseDefs(): BaseCardDef[] {
    return _getAllBaseDefs();
}

// ============================================================================
// i18n 描述文本查询
// ============================================================================

/** i18n 卡牌描述信息 */
export interface CardI18nDescription {
    name: string;
    /** 随从卡的能力描述 */
    abilityText: string;
    /** 行动卡的效果描述 */
    effectText: string;
}

/** 读取指定 defId 的 i18n 描述文本 */
export function getCardI18nDescription(defId: string): CardI18nDescription {
    const zhCN = getZhCN();
    const cards = zhCN.cards as Record<string, Record<string, string>> | undefined;
    const entry = cards?.[defId];
    return {
        name: entry?.name ?? '',
        abilityText: entry?.abilityText ?? '',
        effectText: entry?.effectText ?? '',
    };
}

/**
 * 获取卡牌的描述文本（根据类型自动选择 abilityText 或 effectText）
 * - 随从卡 → abilityText
 * - 行动卡 → effectText
 */
export function getCardDescriptionText(defId: string, cardType: 'minion' | 'action'): string {
    const desc = getCardI18nDescription(defId);
    return cardType === 'minion' ? desc.abilityText : desc.effectText;
}

/** 读取基地卡的 i18n 描述文本（基地卡与普通卡共用 cards 命名空间） */
export function getBaseI18nDescription(baseDefId: string): { name: string; abilityText: string } {
    const zhCN = getZhCN();
    const cards = zhCN.cards as Record<string, Record<string, string>> | undefined;
    const entry = cards?.[baseDefId];
    return {
        name: entry?.name ?? '',
        abilityText: entry?.abilityText ?? '',
    };
}


// ============================================================================
// 注册表覆盖检查
// ============================================================================

/** 能力注册检查结果 */
export interface AbilityRegistrationResult {
    registered: boolean;
    key: string; // defId::tag
}

/** 检查能力注册表中是否有指定 defId + tag 的执行器 */
export function checkAbilityRegistration(defId: string, tag: string): AbilityRegistrationResult {
    const key = `${defId}::${tag}`;
    return {
        registered: hasAbility(defId, tag as import('../../domain/types').AbilityTag),
        key,
    };
}

/** 持续效果注册检查结果 */
export interface OngoingRegistrationResult {
    /** 是否在任一 ongoing 注册表中有注册 */
    registered: boolean;
    /** 具体注册位置 */
    registries: {
        protection: boolean;
        restriction: boolean;
        trigger: boolean;
        triggerTimings: TriggerTiming[];
        interceptor: boolean;
        baseAbilitySuppression: boolean;
        baseScoringSuppression: boolean;
        baseVpModifier: boolean;
        cardAbilitySuppression: boolean;
        powerModifier: boolean;
        breakpointModifier: boolean;
    };
}

/** 检查持续效果注册表中是否有指定 defId 的注册 */
export function checkOngoingRegistration(defId: string): OngoingRegistrationResult {
    const {
        protectionIds,
        restrictionIds,
        triggerIds,
        interceptorIds,
        baseAbilitySuppressionIds,
        baseScoringSuppressionIds,
        baseVpModifierIds,
        cardAbilitySuppressionIds,
    } =
        getRegisteredOngoingEffectIds();
    const { powerModifierIds, breakpointModifierIds } = getRegisteredModifierIds();

    const registries = {
        protection: protectionIds.has(defId),
        restriction: restrictionIds.has(defId),
        trigger: triggerIds.has(defId),
        triggerTimings: triggerIds.get(defId) ?? [],
        interceptor: interceptorIds.has(defId),
        baseAbilitySuppression: baseAbilitySuppressionIds.has(defId),
        baseScoringSuppression: baseScoringSuppressionIds.has(defId),
        baseVpModifier: baseVpModifierIds.has(defId),
        cardAbilitySuppression: cardAbilitySuppressionIds.has(defId),
        powerModifier: powerModifierIds.has(defId),
        breakpointModifier: breakpointModifierIds.has(defId),
    };

    const registered =
        registries.protection ||
        registries.restriction ||
        registries.trigger ||
        registries.interceptor ||
        registries.baseAbilitySuppression ||
        registries.baseScoringSuppression ||
        registries.baseVpModifier ||
        registries.cardAbilitySuppression ||
        registries.powerModifier ||
        registries.breakpointModifier;

    if (!registered && defId.endsWith('_pod')) {
        const baseDefId = defId.slice(0, -4);
        if (getCardDef(defId) && getCardDef(baseDefId)) {
            return checkOngoingRegistration(baseDefId);
        }
    }

    return { registered, registries };
}

/** 基地能力注册检查结果 */
export interface BaseAbilityRegistrationResult {
    /** 是否在任一时机有注册 */
    registered: boolean;
    /** 各时机的注册状态 */
    timings: Record<RegisteredBaseTriggerTiming, boolean>;
}

/** 所有基地能力触发时机 */
const ALL_BASE_TIMINGS: RegisteredBaseTriggerTiming[] = [
    'onMinionPlayed',
    'beforeScoring',
    'whenScoring',
    'afterScoring',
    'onTurnStart',
    'onActionPlayed',
];

/** 检查基地能力注册表中是否有指定 baseDefId 的注册 */
export function checkBaseAbilityRegistration(baseDefId: string): BaseAbilityRegistrationResult {
    const timings = {} as Record<RegisteredBaseTriggerTiming, boolean>;
    let registered = false;

    for (const timing of ALL_BASE_TIMINGS) {
        const has = hasBaseAbility(baseDefId, timing);
        timings[timing] = has;
        if (has) registered = true;
    }

    return { registered, timings };
}

/** 检查交互处理函数注册表中是否有指定 sourceId 的 handler */
export function checkInteractionHandler(sourceId: string): boolean {
    const registeredIds = getRegisteredInteractionHandlerIds();
    return registeredIds.has(sourceId);
}

// ============================================================================
// 批量查询辅助
// ============================================================================

/** 获取所有已注册的能力键（defId::tag 格式） */
export function getAbilityKeys(): Set<string> {
    return getRegisteredAbilityKeys();
}

/** 获取所有已注册的交互处理函数 sourceId */
export function getInteractionHandlerIds(): Set<string> {
    return getRegisteredInteractionHandlerIds();
}

/**
 * 收集所有已注册的 ongoing 效果 ID（合并所有注册表）。
 * 用于快速判断某个 defId 是否在任一 ongoing 注册表中有注册。
 */
export function collectAllOngoingRegisteredIds(): Set<string> {
    const {
        protectionIds,
        restrictionIds,
        triggerIds,
        interceptorIds,
        baseAbilitySuppressionIds,
        baseScoringSuppressionIds,
        cardAbilitySuppressionIds,
    } =
        getRegisteredOngoingEffectIds();
    const { powerModifierIds, breakpointModifierIds } = getRegisteredModifierIds();
    const all = new Set<string>();
    for (const id of protectionIds) all.add(id);
    for (const id of restrictionIds) all.add(id);
    for (const id of triggerIds.keys()) all.add(id);
    for (const id of interceptorIds) all.add(id);
    for (const id of baseAbilitySuppressionIds) all.add(id);
    for (const id of baseScoringSuppressionIds) all.add(id);
    for (const id of cardAbilitySuppressionIds) all.add(id);
    for (const id of powerModifierIds) all.add(id);
    for (const id of breakpointModifierIds) all.add(id);
    return all;
}


// ============================================================================
// 关键词→行为映射表
// ============================================================================

/** 关键词行为映射条目 */
export interface KeywordBehaviorEntry {
    /** 匹配关键词列表（字符串或正则） */
    keywords: (string | RegExp)[];
    /** 预期注册表 */
    expectedRegistry: string;
    /** 预期能力标签（仅 abilityRegistry 类型） */
    expectedTag?: string;
    /** 预期触发时机（仅 ongoingEffects.trigger 类型） */
    expectedTiming?: TriggerTiming;
}

/**
 * 描述关键词 → 预期注册表条目的映射规则。
 *
 * 审计器使用此映射表来识别 i18n 描述中的能力语义，
 * 并验证对应的注册表条目是否存在。
 */
export const KEYWORD_BEHAVIOR_MAP: Record<string, KeywordBehaviorEntry> = {
    // ── 能力标签相关 ──
    onPlay: {
        keywords: ['打出时', '当你打出这张卡时'],
        expectedRegistry: 'abilityRegistry',
        expectedTag: 'onPlay',
    },
    talent: {
        keywords: [/(?:^|[。；\n])\s*(?:天赋|才能)(?:能力)?\s*[:：]/],
        expectedRegistry: 'abilityRegistry',
        expectedTag: 'talent',
    },
    onDestroy: {
        keywords: ['被消灭时', '被消灭后', '本随从被消灭'],
        expectedRegistry: 'abilityRegistry',
        expectedTag: 'onDestroy',
    },
    special: {
        keywords: [/(?:^|[。；\n])\s*特殊(?:能力)?\s*[:：]/, '基地计分前', '基地计分后'],
        expectedRegistry: 'specialSemantics',
    },

    // ── 持续效果相关 ──
    ongoingProtection: {
        keywords: ['不能被消灭', '不可被消灭', '不受影响'],
        expectedRegistry: 'ongoingEffects.protection',
    },
    ongoingRestriction: {
        keywords: ['不能打出', '不能移动到'],
        expectedRegistry: 'ongoingEffects.restriction',
    },
    ongoingTrigger_turnStart: {
        keywords: [/(?:^|[。；：:，\n])[^。；：:，\n直到]*回合开始时/],
        expectedRegistry: 'ongoingEffects.trigger',
        expectedTiming: 'onTurnStart',
    },
    ongoingTrigger_turnEnd: {
        keywords: ['回合结束时'],
        expectedRegistry: 'ongoingEffects.trigger',
        expectedTiming: 'onTurnEnd',
    },
    ongoingTrigger_minionPlayed: {
        keywords: [/当.*打出随从到此基地/],
        expectedRegistry: 'ongoingEffects.trigger',
        expectedTiming: 'onMinionPlayed',
    },
    ongoingTrigger_minionDestroyed: {
        keywords: ['随从被消灭后', /当.*随从被消灭/],
        expectedRegistry: 'ongoingEffects.trigger',
        expectedTiming: 'onMinionDestroyed',
    },

    // ── 力量修正相关 ──
    powerModifier: {
        keywords: [/[+＋]\d+力量/, /力量[+＋]\d+/, /-\d+力量/],
        expectedRegistry: 'ongoingModifiers.power',
    },
    breakpointModifier: {
        keywords: [/(?:临界点|爆破点)\s*(?:[+＋-]|降|增|减|提|变|改)/],
        expectedRegistry: 'ongoingModifiers.breakpoint',
    },
} as const;

// ============================================================================
// 关键词匹配工具
// ============================================================================

/** 关键词匹配结果 */
export interface KeywordMatchResult {
    /** 匹配到的行为类别 key */
    behaviorKey: string;
    /** 匹配到的具体关键词 */
    matchedKeyword: string | RegExp;
    /** 预期注册表 */
    expectedRegistry: string;
    /** 预期能力标签 */
    expectedTag?: string;
    /** 预期触发时机 */
    expectedTiming?: TriggerTiming;
}

/**
 * 从描述文本中匹配关键词，返回所有匹配到的行为映射。
 * 用于审计时自动检测描述中暗示的注册表条目。
 */
export function matchKeywordsInDescription(descriptionText: string): KeywordMatchResult[] {
    if (!descriptionText) return [];

    const results: KeywordMatchResult[] = [];

    for (const [behaviorKey, entry] of Object.entries(KEYWORD_BEHAVIOR_MAP)) {
        for (const keyword of entry.keywords) {
            const matched =
                typeof keyword === 'string'
                    ? descriptionText.includes(keyword)
                    : keyword.test(descriptionText);

            if (matched) {
                results.push({
                    behaviorKey,
                    matchedKeyword: keyword,
                    expectedRegistry: entry.expectedRegistry,
                    expectedTag: entry.expectedTag,
                    expectedTiming: entry.expectedTiming,
                });
                break; // 同一行为类别只记录第一个匹配
            }
        }
    }

    return results;
}

type ScoringWindow = 'beforeScoring' | 'afterScoring';

function inferSpecialWindowFromDescription(descriptionText: string): ScoringWindow | null {
    if (/基地计分后|在这个基地计分后|在一个基地计分后|计分后/.test(descriptionText)) {
        return 'afterScoring';
    }
    if (/基地计分前|在这个基地计分前|在一个基地计分前|计分前/.test(descriptionText)) {
        return 'beforeScoring';
    }
    return null;
}

function hasSpecialActivationForWindow(def: CardDef | undefined, window: ScoringWindow | null): boolean {
    if (!def) return false;
    const activations = getCardDefActivatableAbilities(def).filter(ability => ability.kind === 'special');
    if (!window) return activations.length > 0;
    return activations.some(ability => ability.window === undefined || ability.window === window);
}

function hasScoringWindowCardMetadata(def: CardDef | undefined, window: ScoringWindow | null): boolean {
    if (!def) return false;
    if (def.type === 'minion') {
        return window === 'beforeScoring' && isMinionLikeRespondableInWindow(def.id, 'meFirst');
    }
    if (def.type !== 'action') return false;
    const actionDef = def as ActionCardDef;
    const responseTiming = getActionLikeResponseWindowTiming(actionDef);
    if (!window) {
        return responseTiming !== undefined;
    }
    return responseTiming === window;
}

export function hasSpecialSemanticsRegistration(
    defId: string,
    descriptionText: string,
): boolean {
    const def = getCardDef(defId);
    const ongoing = checkOngoingRegistration(defId);
    const window = inferSpecialWindowFromDescription(descriptionText);
    const hasSpecialExecutor = checkAbilityRegistration(defId, 'special').registered;
    const hasWindowTrigger = window
        ? ongoing.registries.triggerTimings.includes(window)
        : ongoing.registries.triggerTimings.includes('beforeScoring') || ongoing.registries.triggerTimings.includes('afterScoring');


    // Specials outside scoring use the normal triggered and uncover routes.
    if (!window) {
        const { triggerTimings, interceptor, baseVpModifier } = ongoing.registries;
        if (/弃牌堆/.test(descriptionText) && __getDiscardPlayProviderIdsForTest().includes(defId.replace(/_pod$/, ''))) return true;
        if (/取消|对手打出行动.*效果不生效/.test(descriptionText) && getRegisteredActionCounter(defId)) return true;
        if (/决斗/.test(descriptionText) && isDeputyDefId(defId)) return true;
        if (/发掘|挖掘/.test(descriptionText) && (checkAbilityRegistration(defId, 'onUncover').registered
            || triggerTimings.includes('onMinionPlayed'))) return true;
        if (def?.type === 'minion' && def.playAsAction && /打出行动/.test(descriptionText)) return true;
        if (/基地进场/.test(descriptionText) && triggerTimings.includes('onBaseRevealed')) return true;
        if (/进入弃牌堆/.test(descriptionText) && triggerTimings.includes('onMinionDiscardedFromBase')) return true;
        if (/弃掉|弃置/.test(descriptionText) && triggerTimings.includes('onCardsDiscarded')) return true;
        if (/打出第一个/.test(descriptionText) && triggerTimings.includes('onMinionPlayed')) return true;
        if (/消灭|摧毁/.test(descriptionText) && (triggerTimings.includes('onMinionDestroyed') || interceptor)) return true;
        if (/决斗/.test(descriptionText) && triggerTimings.includes('onDuelStarted')) return true;
        if (/回合开始/.test(descriptionText) && triggerTimings.includes('onTurnStart')) return true;
        if (/计分/.test(descriptionText) && baseVpModifier) return true;
    }
    return hasSpecialExecutor
        || hasSpecialActivationForWindow(def, window)
        || hasScoringWindowCardMetadata(def, window)
        || hasWindowTrigger;
}

/**
 * 验证描述中匹配到的关键词是否在对应注册表中有注册。
 * 返回未注册的匹配项列表（即"描述有但实现缺失"的偏差）。
 */
// Delayed returns are consumed by turn cleanup, outside the trigger registry.
// Check both ends of the corresponding metadata path as well as the card executor.
function hasTurnEndReturnPath(defId: string): boolean {
    const baseId = defId.replace(/_pod$/, '');
    const source = (file: string) => readFileSync(resolve(__dirname, '../../' + file + '.ts'), 'utf8');
    if (/^itty_critters_(i_select_you|recall_critter|critter_coach|critter_champion)$/.test(baseId)) {
        const tag = baseId.endsWith('_champion') ? 'talent' : 'onPlay';
        return checkAbilityRegistration(defId, tag).registered
            && source('abilities/itty_critters').includes('ittyCrittersReturnToDeckBottomPlayerId: playerId')
            && source('domain/reduce').includes('currentMetadata?.ittyCrittersReturnToDeckBottomPlayerId');
    }
    if (baseId === 'rulers_cosmos_gal_woman') {
        return checkAbilityRegistration(defId, 'talent').registered
            && source('abilities/half_the_battle').includes('halfTheBattleGalWomanTemporary: true')
            && source('domain/reduce').includes('halfTheBattleGalWomanControllerId === playerId');
    }
    if (baseId === 'nightmare_before_christmas_christmas_will_be_ours') {
        return checkAbilityRegistration(defId, 'onPlay').registered
            && source('abilities/nightmare_before_christmas').includes('borrowActionFromPlayerId: targetPlayerId')
            && source('domain/extraPlay').includes('returnToOwnerAtTurnEnd: extra.reason')
            && source('domain/index').includes('buildBorrowedActionReturnEvents(');
    }
    return false;
}

export function validateKeywordRegistration(
    defId: string,
    descriptionText: string,
): KeywordMatchResult[] {
    const matches = matchKeywordsInDescription(descriptionText);
    const missing: KeywordMatchResult[] = [];

    for (const match of matches) {
        let registered = false;

        switch (match.expectedRegistry) {
            case 'abilityRegistry': {
                if (match.expectedTag) {
                    registered = checkAbilityRegistration(defId, match.expectedTag).registered;
                    if (match.expectedTag === 'onDestroy' && /每当/.test(descriptionText)) registered ||= checkOngoingRegistration(defId).registries.triggerTimings.includes('onMinionDestroyed');
                }
                break;
            }
            case 'specialSemantics': {
                registered = hasSpecialSemanticsRegistration(defId, descriptionText);
                break;
            }
            case 'ongoingEffects.protection': {
                const result = checkOngoingRegistration(defId);
                registered = result.registries.protection
                    || (descriptionText.includes('直到回合结束') && checkAbilityRegistration(defId, 'onPlay').registered);
                break;
            }
            case 'ongoingEffects.restriction': {
                const result = checkOngoingRegistration(defId);
                registered = result.registries.restriction || extraPlayLimitSources.has(defId);
                if (/直到你.*回合开始/.test(descriptionText)) {
                    registered ||= descriptionText.includes('天赋')
                        ? checkAbilityRegistration(defId, 'talent').registered
                        : checkAbilityRegistration(defId, 'onPlay').registered;
                }
                break;
            }
            case 'ongoingEffects.trigger': {
                const result = checkOngoingRegistration(defId);
                if (match.expectedTiming) {
                    registered = result.registries.triggerTimings.includes(match.expectedTiming);
                    if (!registered && match.expectedTiming === 'onTurnEnd') registered = hasTurnEndReturnPath(defId);
                    if (match.expectedTiming === 'onTurnStart' && /本回合开始时(?:位于|此牌在)/.test(descriptionText) && checkAbilityRegistration(defId, 'talent').registered) registered = true;
                    if (match.expectedTiming === 'onTurnStart' && result.registries.breakpointModifier && /临界点|爆破点/.test(descriptionText)) registered = true;
                    if (match.expectedTiming === 'onMinionDestroyed' && /该随从被消灭/.test(descriptionText)) registered ||= checkAbilityRegistration(defId, 'onDestroy').registered;
                } else {
                    registered = result.registries.trigger;
                }
                break;
            }
            case 'ongoingModifiers.power': {
                const result = checkOngoingRegistration(defId);
                registered = result.registries.powerModifier;
                const powerClauses = descriptionText.split(/[。；\n]/)
                    .filter(text => /[+＋-]\d+力量|力量[+＋-]\d+/.test(text));
                if (!registered && powerClauses.length > 0) {
                    registered = powerClauses.every(text => {
                        if (/直到.{0,8}回合(?:结束|开始)|本回合/.test(text) || (/直到回合结束/.test(descriptionText) && /改为|代替/.test(text))) {
                            return checkAbilityRegistration(defId, 'onPlay').registered
                                || checkAbilityRegistration(defId, 'talent').registered
                                || hasSpecialSemanticsRegistration(defId, descriptionText) || result.registries.trigger;
                        }
                        return /力量(?:指示物|指示器|标记)/.test(text)
                            && (result.registries.trigger || checkAbilityRegistration(defId, 'onPlay').registered
                                || (text.includes('投掷') && checkAbilityRegistration(defId, 'ongoing').registered));
                    });
                }
                break;
            }
            case 'ongoingModifiers.breakpoint': {
                const result = checkOngoingRegistration(defId);

                registered = result.registries.breakpointModifier
                    || (isWraith(defId) && getRegisteredModifierIds().breakpointModifierIds.has('wraithrustlers_wraith_breakpoint'))
                    || (descriptionText.includes('回合开始') && result.registries.triggerTimings.includes('onTurnStart'))
                    || (descriptionText.includes('天赋') && checkAbilityRegistration(defId, 'talent').registered)
                    || (descriptionText.includes('直到回合结束') && checkAbilityRegistration(defId, 'onPlay').registered);
                break;
            }
        }

        if (!registered) {
            missing.push(match);
        }
    }

    return missing;
}
