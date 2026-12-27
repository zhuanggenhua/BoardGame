/**
 * 审计测试：ongoingTarget: 'minion' 的牌的 trigger 必须能从 attachedActions 中找到自己
 *
 * 防止的 bug：trigger 回调错误地在 base.ongoingActions 中查找，
 * 但 ongoingTarget: 'minion' 的牌实际存放在 minion.attachedActions 上。
 *
 * 对每个 ongoingTarget: 'minion' 且注册了 onTurnStart/onTurnEnd trigger 的牌，
 * 构造一个状态（牌在 attachedActions 上），调用 fireTriggers，验证产生了事件。
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { getPromptOptions, getPromptPlayerId, getSimpleChoicePrompt, makeMatchState, makePlayer, makeState as makeCore, respondToPromptOption, makeCard } from './helpers';
import { defaultTestRandom } from './testRunner';
import { SU_EVENTS } from '../domain/types';
import { getAllCardDefs } from '../data/cards';
import { initAllAbilities, resetAbilityInit } from '../abilities';
import { clearRegistry } from '../domain/abilityRegistry';
import { clearBaseAbilityRegistry } from '../domain/baseAbilities';
import {
    clearOngoingEffectRegistry,
    getRegisteredOngoingEffectIds,
    fireTriggers,
} from '../domain/ongoingEffects';
import { clearPowerModifierRegistry } from '../domain/ongoingModifiers';
import type { SmashUpCore, ActionCardDef, MinionOnBase, BaseInPlay } from '../domain/types';
import type { TriggerTiming } from '../domain/ongoingEffects';

// ============================================================================
// 辅助函数
// ============================================================================

function makeMinion(overrides: Partial<MinionOnBase> = {}): MinionOnBase {
    return {
        uid: 'test-minion-1',
        defId: 'test_minion',
        controller: '0',
        owner: '0',
        basePower: 3,
        powerCounters: 0,
        powerModifier: 0,
        tempPowerModifier: 0,
        talentUsed: false,
        attachedActions: [],
        ...overrides,
    };
}

function makeBase(overrides: Partial<BaseInPlay> = {}): BaseInPlay {
    return {
        defId: 'test_base',
        minions: [],
        ongoingActions: [],
        ...overrides,
    };
}

function makeState(bases: BaseInPlay[]): SmashUpCore {
    return {
        players: {
            '0': {
                hand: [], discard: [], deck: [],
                vp: 0, extraMinions: 0, extraActions: 0,
                minionPlayed: false, actionPlayed: false,
            } as any,
            '1': {
                hand: [], discard: [], deck: [],
                vp: 0, extraMinions: 0, extraActions: 0,
                minionPlayed: false, actionPlayed: false,
            } as any,
        },
        bases,
        turnOrder: ['0', '1'],
        currentPlayerIndex: 0,
        turnNumber: 2,
        baseDeck: [],
    } as SmashUpCore;
}

function buildMinionAuditOverrides(cardDefId: string, cardUid: string, timing: TriggerTiming, state: SmashUpCore): Partial<MinionOnBase> {
    if (cardDefId === 'shapeshifters_cellular_bonding' && timing === 'onTurnEnd') {
        return {
            metadata: {
                cellularBondingCardUid: cardUid,
                cellularBondingCopiedActionDefId: 'cyborg_apes_missing_uplink',
            },
        };
    }

    if (cardDefId === 'diy_killers_machete' && timing === 'onTurnEnd') {
        return { destroyedMinionThisTurn: true };
    }

    if (cardDefId === 'musketeers_all_for_one' && timing === 'onTurnEnd') {
        return {
            metadata: {
                internationalIncidentAllForOneDestroyAtTurnEnd: [
                    { cardUid, sourcePlayerId: '0', turnNumber: state.turnNumber },
                ],
            },
        };
    }

    return {};
}

// ============================================================================
// 测试
// ============================================================================

describe('审计：ongoingTarget=minion 的牌的 trigger 必须从 attachedActions 查找', () => {
    beforeAll(() => {
        clearRegistry();
        clearOngoingEffectRegistry();
        clearBaseAbilityRegistry();
        clearPowerModifierRegistry();
        resetAbilityInit();
        initAllAbilities();
    });

    // 收集所有 ongoingTarget: 'minion' 的行动卡
    const allDefs = getAllCardDefs();
    const minionOngoingCards = allDefs.filter(
        (d): d is ActionCardDef =>
            d.type === 'action' &&
            (d as ActionCardDef).subtype === 'ongoing' &&
            (d as ActionCardDef).ongoingTarget === 'minion',
    );

    // 需要测试的时机
    const timingsToTest: TriggerTiming[] = ['onTurnStart', 'onTurnEnd'];

    for (const cardDef of minionOngoingCards) {
        for (const timing of timingsToTest) {
            it(`[${cardDef.id}] ${timing} trigger 应能从 attachedActions 中找到自己并产生事件`, () => {
                // 跳过 POD 占位符（它们是故意返回空事件的）
                if (cardDef.id.endsWith('_pod')) {
                    return;
                }
                
                // 先检查这张牌是否注册了该时机的 trigger
                const { triggerIds } = getRegisteredOngoingEffectIds();
                const registeredTimings = triggerIds.get(cardDef.id);
                if (!registeredTimings || !registeredTimings.includes(timing)) {
                    // 没注册该时机的 trigger，跳过
                    return;
                }

                const cardUid = `${cardDef.id}-uid`;
                const state = makeState([makeBase()]);

                // 构造状态：牌在随从的 attachedActions 上（正确位置）
                const minion = makeMinion({
                    uid: 'target-minion',
                    defId: 'test_carrier',
                    controller: '0',
                    owner: '0',
                    attachedActions: [
                        { uid: cardUid, defId: cardDef.id, ownerId: '0' },
                    ],
                    ...buildMinionAuditOverrides(cardDef.id, cardUid, timing, state),
                });
                const base = makeBase({ minions: [minion] });
                state.bases = [base];

                if (cardDef.id === 'rulers_cosmos_mystic_transference' && timing === 'onTurnStart') {
                    // 神秘转移在另一玩家回合开始时由附着牌控制者选择，不会直接返回效果事件。
                    const core = makeCore({
                        bases: [base, makeBase({ defId: 'other', minions: [makeMinion({
                            uid: 'ally', attachedActions: [{ uid: 'weapon', defId: 'rulers_cosmos_magic_weapon', ownerId: '0' }],
                        })] })],
                        players: {
                            '0': makePlayer('0', { deck: [makeCard('top', 'test_minion', 'minion', '0')] }),
                            '1': makePlayer('1'),
                        },
                        currentPlayerIndex: 1,
                    });
                    const response = fireTriggers(core, timing, {
                        state: core, matchState: makeMatchState(core), playerId: '1', random: defaultTestRandom, now: 1,
                    });
                    const prompt = getSimpleChoicePrompt(response.matchState!, 'rulers_cosmos_mystic_transference_copy_talent');
                    expect(getPromptPlayerId(prompt)).toBe('0');
                    expect(getPromptOptions(prompt).map(option => option.value.cardUid)).toContain('weapon');
                    const select = respondToPromptOption(response.matchState!, opt => opt.value?.cardUid === 'weapon',
                        '选择魔法武器', '0', defaultTestRandom);
                    expect(select.success, select.error).toBe(true);
                    const draw = respondToPromptOption(select.finalState, opt => opt.value?.choice === 'draw',
                        '发动复制的抽牌天赋', '0', defaultTestRandom);
                    expect(draw.success, draw.error).toBe(true);
                    expect(draw.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['top']);
                    return;
                }

                if (cardDef.id === 'diy_konoha_explosive_tag' && timing === 'onTurnEnd') {
                    // 默认宿主力量 3，减 2 后仍有 1。先验证不误杀，再让同一宿主恰好降至 0。
                    const positive = fireTriggers(state, timing, { state, playerId: '0', random: defaultTestRandom, now: 1 });
                    expect(positive.events).toHaveLength(0);
                    minion.basePower = 2;
                }

                // 调用 fireTriggers
                const result = fireTriggers(state, timing, {
                    state,
                    playerId: '0',
                    random: () => 0.5,
                    now: Date.now(),
                });

                if (cardDef.id === 'diy_konoha_explosive_tag' && timing === 'onTurnEnd') {
                    expect(result.events).toContainEqual(expect.objectContaining({
                        type: SU_EVENTS.MINION_DESTROYED,
                        payload: expect.objectContaining({ minionUid: minion.uid, reason: cardDef.id }),
                    }));
                }
                // 必须产生至少一个事件（说明 trigger 找到了牌）
                expect(
                    result.events.length,
                    `[${cardDef.id}] 注册了 ${timing} trigger，但牌在 attachedActions 上时未产生事件。` +
                    `可能是 trigger 回调错误地在 base.ongoingActions 中查找。`,
                ).toBeGreaterThan(0);
            });
        }
    }
});
