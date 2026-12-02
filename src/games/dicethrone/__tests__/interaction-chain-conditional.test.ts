/**
 * DiceThrone 条件触发交互链测试
 *
 * 覆盖"条件满足时自动触发"的交互链路径，并断言最终状态：
 * 1. 晕眩（Daze）额外攻击链
 * 2. 致盲（Blinded）攻击判定链
 * 3. 不可防御攻击链
 * 4. 终极技能链
 * 5. 治疗技能链
 * 6. Token 响应链
 * 7. 压制奖励骰链
 * 8. card-dizzy afterAttackResolved 响应窗口链
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { fixedRandom, createQueuedRandom, createRunner, cmd, createHeroMatchup, getSimpleChoicePrompt, respondToPrompt, testSystems } from './test-utils';
import { initializeCustomActions } from '../domain/customActions';
import { registerDiceThroneConditions } from '../conditions';
import { STATUS_IDS, TOKEN_IDS } from '../domain/ids';
import { DAZE_EXTRA_ATTACK_CHOICE_SOURCE_ID, DAZE_EXTRA_ATTACK_CONTINUE_CUSTOM_ID, DAZE_EXTRA_ATTACK_USE_PURIFY_CUSTOM_ID } from '../domain/dazeExtraAttackChoice';
import { INITIAL_HEALTH } from '../domain/types';
import { RESOURCE_IDS } from '../domain/resources';
import { BARBARIAN_CARDS } from '../heroes/barbarian/cards';
import { checkPlayCard, getPlayableCardsInResponseWindow, isCardPlayableInResponseWindow } from '../domain/rules';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import { GameTestRunner } from '../../../engine/testing/GameTestRunner';
import { DiceThroneDomain } from '../domain';
import { deferAttackDebuffFollowups } from '../domain/deferredAttackDebuff';
import { ALL_TOKEN_DEFINITIONS } from '../domain/characters';

beforeAll(() => {
    registerDiceThroneConditions();
    initializeCustomActions();
});

describe('晕眩（Daze）额外攻击链', () => {
    const createIncomingDazeAttack = () => {
        const state = createHeroMatchup('barbarian', 'monk')(['0', '1'], fixedRandom);
        state.sys.phase = 'offensiveRoll';
        state.core.activePlayerId = '0';
        state.core.rollCount = 1;
        state.core.rollConfirmed = true;
        state.core.pendingAttack = {
            attackerId: '0',
            defenderId: '1',
            sourceAbilityId: 'violent-assault',
            isDefendable: false,
            damage: 5,
        };
        state.core.players['1'].tokens[TOKEN_IDS.PURIFY] = 1;
        return state;
    };

    it('施加恍惚时先询问防守方是否用净化抵消', () => {
        const state = createIncomingDazeAttack();
        const defenderHp = state.core.players['1'].resources[RESOURCE_IDS.HP];
        const advanced = executePipeline(
            { domain: DiceThroneDomain, systems: testSystems },
            state,
            cmd('ADVANCE_PHASE', '0'),
            fixedRandom,
            ['0', '1'],
        );
        expect(advanced.success).toBe(true);
        expect(advanced.state.sys.phase).toBe('offensiveRoll');
        expect(advanced.state.core.players['1'].statusEffects[STATUS_IDS.DAZE] ?? 0).toBe(0);
        expect(advanced.state.core.players['1'].tokens[TOKEN_IDS.PURIFY]).toBe(1);
        expect(advanced.state.core.players['1'].resources[RESOURCE_IDS.HP]).toBe(defenderHp);

        const prompt = getSimpleChoicePrompt(advanced.state, DAZE_EXTRA_ATTACK_CHOICE_SOURCE_ID);
        const usePurify = prompt.options.find(option => (
            (option.value as { customId?: string }).customId === DAZE_EXTRA_ATTACK_USE_PURIFY_CUSTOM_ID
        ));
        expect(usePurify).toBeDefined();
        const resolved = respondToPrompt(advanced.state, usePurify!.id, '1', fixedRandom, ['0', '1']);
        expect(resolved.success).toBe(true);
        expect(resolved.state.core.players['1'].tokens[TOKEN_IDS.PURIFY]).toBe(0);
        expect(resolved.state.core.players['1'].statusEffects[STATUS_IDS.DAZE] ?? 0).toBe(0);
        expect(resolved.state.core.players['1'].resources[RESOURCE_IDS.HP]).toBe(defenderHp - 5);
        expect(resolved.state.core.extraAttackInProgress).toBeUndefined();
    });

    it('防守方选择承受恍惚后仍按规则触发追加攻击', () => {
        const state = createIncomingDazeAttack();
        const advanced = executePipeline(
            { domain: DiceThroneDomain, systems: testSystems },
            state,
            cmd('ADVANCE_PHASE', '0'),
            fixedRandom,
            ['0', '1'],
        );
        const prompt = getSimpleChoicePrompt(advanced.state, DAZE_EXTRA_ATTACK_CHOICE_SOURCE_ID);
        const continueWithDaze = prompt.options.find(option => (
            (option.value as { customId?: string }).customId === DAZE_EXTRA_ATTACK_CONTINUE_CUSTOM_ID
        ));
        expect(continueWithDaze).toBeDefined();
        const resolved = respondToPrompt(advanced.state, continueWithDaze!.id, '1', fixedRandom, ['0', '1']);
        expect(resolved.success).toBe(true);
        expect(resolved.state.sys.phase).toBe('offensiveRoll');
        expect(resolved.state.core.players['1'].statusEffects[STATUS_IDS.DAZE] ?? 0).toBe(0);
        expect(resolved.state.core.extraAttackInProgress?.attackerId).toBe('0');
    });

    it('防御方有 daze → 攻击结算后立即移除眩晕 + 攻击方获得额外攻击', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'daze extra attack',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                // ✅ 正确：给防御方（Player 1）添加眩晕
                core.players['1'].statusEffects[STATUS_IDS.DAZE] = 1;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    // 攻击结算后，眩晕被移除，Player 0 获得额外攻击 → offensiveRoll
                    cmd('ADVANCE_PHASE', '1'),
            ],
            expect: {
                turnPhase: 'offensiveRoll',  // 进入额外攻击阶段
                activePlayerId: '0',  // 攻击方（Player 0）获得额外攻击
                players: { '1': { statusEffects: { [STATUS_IDS.DAZE]: 0 } } },  // 眩晕已移除
            },
        });
        expect(result.passed).toBe(true);
    });

    it('攻击方无 daze  正常结算无额外攻击', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'no daze',
            setup: createHeroMatchup('barbarian', 'monk'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
            ],
            expect: { turnPhase: 'main2', activePlayerId: '0' },
        });
        expect(result.passed).toBe(true);
    });
});

describe('攻击后续中的通用净化时点', () => {
    it('除恍惚外，也会在施加其它可净化负面 Token 前询问', () => {
        const state = createHeroMatchup('barbarian', 'monk')(['0', '1'], fixedRandom);
        state.sys.phase = 'offensiveRoll';
        state.core.activePlayerId = '0';
        state.core.tokenDefinitions = ALL_TOKEN_DEFINITIONS;
        state.core.pendingAttack = {
            attackerId: '0',
            defenderId: '1',
            sourceAbilityId: 'violent-assault',
            isDefendable: false,
            damage: 5,
        };
        state.core.players['1'].tokens[TOKEN_IDS.PURIFY] = 1;

        const pendingConcussion = {
            type: 'TOKEN_GRANTED',
            payload: {
                targetId: '1',
                tokenId: STATUS_IDS.CONCUSSION,
                amount: 1,
                newTotal: 1,
                sourceAbilityId: 'violent-assault',
            },
            sourceCommandType: 'ABILITY_EFFECT',
            timestamp: 123,
        } as const;
        const deferred = deferAttackDebuffFollowups(state, [pendingConcussion], 123);

        expect(deferred.events).toEqual([expect.objectContaining({
            type: 'CHOICE_REQUESTED',
            payload: expect.objectContaining({
                playerId: '1',
                titleKey: 'choices.purifyIncomingDebuff.title',
                options: expect.arrayContaining([
                    expect.objectContaining({ labelKey: 'choices.purifyIncomingDebuff.usePurify' }),
                    expect.objectContaining({ labelKey: 'choices.purifyIncomingDebuff.decline' }),
                ]),
            }),
        })]);
        expect(deferred.state.core.players['1'].tokens[TOKEN_IDS.PURIFY]).toBe(1);
    });
});

describe('致盲（Blinded）攻击判定链', () => {
    it('d6=1  确认后攻击失败，跳过攻击进入 main2', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'blinded d6=1',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].statusEffects[STATUS_IDS.BLINDED] = 1;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('SKIP_BONUS_DICE_REROLL', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '0': { statusEffects: { [STATUS_IDS.BLINDED]: 0 } },
                    '1': { hp: INITIAL_HEALTH },
                },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('d6=2  确认后攻击失败（边界值）', () => {
        const values = Array(15).fill(1).concat([2]);
        const runner = createRunner(createQueuedRandom(values));
        const result = runner.run({
            name: 'blinded d6=2',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].statusEffects[STATUS_IDS.BLINDED] = 1;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('SKIP_BONUS_DICE_REROLL', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '0': { statusEffects: { [STATUS_IDS.BLINDED]: 0 } },
                    '1': { hp: INITIAL_HEALTH },
                },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('d6=3  确认后攻击成功（边界值），进入防御并结算', () => {
        const values = Array(5).fill(1).concat([3]).concat(Array(4).fill(1));
        const runner = createRunner(createQueuedRandom(values));
        const result = runner.run({
            name: 'blinded d6=3',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].statusEffects[STATUS_IDS.BLINDED] = 1;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('SKIP_BONUS_DICE_REROLL', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
            ],
            expect: {
                turnPhase: 'main2',
                players: { '0': { statusEffects: { [STATUS_IDS.BLINDED]: 0 } } },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('完成进攻投掷但没有投出技能时，仍进行致盲判定并移除致盲', () => {
        const runner = createRunner(createQueuedRandom([1, 1, 4, 4, 6, 3]));
        const result = runner.run({
            name: 'blinded no offensive ability after roll',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].statusEffects[STATUS_IDS.BLINDED] = 1;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('ADVANCE_PHASE', '0'),
                cmd('SKIP_BONUS_DICE_REROLL', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '0': { statusEffects: { [STATUS_IDS.BLINDED]: 0 } },
                    '1': { hp: INITIAL_HEALTH },
                },
            },
        });
        expect(result.passed).toBe(true);
    });
});

describe('不可防御攻击链', () => {
    it('violent-assault 不可防御  跳过防御后立即触发额外攻击', () => {
        const runner = createRunner(createQueuedRandom([6, 6, 6, 6, 1]));
        const result = runner.run({
            name: 'violent-assault',
            setup: createHeroMatchup('barbarian', 'monk'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'violent-assault' }),
                cmd('ADVANCE_PHASE', '0'),
            ],
            expect: {
                turnPhase: 'offensiveRoll',
                players: {
                    '0': { statusEffects: { [STATUS_IDS.DAZE]: 0 } },
                    '1': { hp: INITIAL_HEALTH - 5 },  // 防御方受到伤害
                },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('all-out-strike 不可防御  跳过防御', () => {
        const runner = createRunner(createQueuedRandom([1, 1, 6, 6, 4]));
        const result = runner.run({
            name: 'all-out-strike',
            setup: createHeroMatchup('barbarian', 'monk'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'all-out-strike' }),
                cmd('ADVANCE_PHASE', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: { '1': { hp: INITIAL_HEALTH - 4 } },
            },
        });
        expect(result.passed).toBe(true);
    });
});

describe('终极技能链', () => {
    it('rage 5个力量面 → 眩晕 + 15 伤害 → 立即触发额外攻击', () => {
        // 5个力量面: [6,6,6,6,6]
        const runner = createRunner(createQueuedRandom([6, 6, 6, 6, 6]));
        const result = runner.run({
            name: 'rage',
            setup: createHeroMatchup('barbarian', 'monk'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'rage' }),
                // 终极技能不可防御，施加眩晕后立即触发额外攻击 → offensiveRoll
                cmd('ADVANCE_PHASE', '0'),
            ],
            expect: {
                turnPhase: 'offensiveRoll',  // 进入额外攻击阶段
                players: {
                    '0': { hp: INITIAL_HEALTH },  // 无自伤
                    '1': { hp: INITIAL_HEALTH - 15, statusEffects: { [STATUS_IDS.DAZE]: 0 } },  // 受伤，眩晕已移除
                },
            },
        });
        expect(result.passed).toBe(true);
    });
});

describe('治疗技能链', () => {
    it('steadfast-3 治疗  跳过防御 + HP 恢复', () => {
        const runner = createRunner(createQueuedRandom([4, 4, 4, 1, 1]));
        const result = runner.run({
            name: 'steadfast heal',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].resources[RESOURCE_IDS.HP] = INITIAL_HEALTH - 10;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'steadfast-3' }),
                cmd('ADVANCE_PHASE', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '0': { hp: INITIAL_HEALTH - 10 + 4 },
                    '1': { hp: INITIAL_HEALTH },
                },
            },
        });
        expect(result.passed).toBe(true);
    });
});

describe('Token 响应链', () => {
    it('防御方跳过 token 响应  正常进入 main2', () => {
        const runner = createRunner(fixedRandom, false); // silent=false 打印步骤
        const result = runner.run({
            name: 'token response - defender skip',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['1'].tokens[TOKEN_IDS.TAIJI] = 2;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('SKIP_TOKEN_RESPONSE', '1'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '1': { tokens: { [TOKEN_IDS.TAIJI]: 2 } },
                },
            },
        });
        // 调试：打印每步结果
        console.log('=== Token响应测试步骤 ===');
        result.steps.forEach(s => console.log(`Step ${s.step} ${s.command} [${s.playerId}]: ${s.success ? 'OK' : 'FAIL:'+s.error} events=[${s.events.join(',')}]`));
        console.log('finalPhase:', result.finalState.sys.phase);
        console.log('interaction.current:', JSON.stringify(result.finalState.sys.interaction?.current?.kind));
        expect(result.passed).toBe(true);
    });

    it('攻击方跳过 token 响应  正常进入 main2', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'token response - attacker skip',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].tokens[TOKEN_IDS.TAIJI] = 2;
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('SKIP_TOKEN_RESPONSE', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '0': { tokens: { [TOKEN_IDS.TAIJI]: 2 } },
                },
            },
        });
        expect(result.passed).toBe(true);
    });
});

describe('压制奖励骰链', () => {
    it('suppress  投掷3奖励骰  造成总和伤害', () => {
        const values = [1, 1, 1, 6, 6, 1, 1, 1, 3, 4, 5];
        const runner = createRunner(createQueuedRandom(values));
        const result = runner.run({
            name: 'suppress bonus dice',
            setup: createHeroMatchup('barbarian', 'barbarian'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'suppress' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('SKIP_BONUS_DICE_REROLL', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: { '1': { hp: INITIAL_HEALTH - 12 } },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('suppress 奖励骰总和>14  额外施加脑震荡', () => {
        const values = [1, 1, 1, 6, 6, 1, 1, 1, 5, 5, 6];
        const runner = createRunner(createQueuedRandom(values));
        const result = runner.run({
            name: 'suppress concussion',
            setup: createHeroMatchup('barbarian', 'barbarian'),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'suppress' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('SKIP_BONUS_DICE_REROLL', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '1': {
                        hp: INITIAL_HEALTH - 16,
                        statusEffects: { [STATUS_IDS.CONCUSSION]: 1 },
                    },
                },
            },
        });
        expect(result.passed).toBe(true);
    });
});

describe('card-dizzy afterAttackResolved 响应窗口链', () => {
    const cardDizzy = BARBARIAN_CARDS.find(c => c.id === 'card-dizzy')!;
    const cardHeadBlow = BARBARIAN_CARDS.find(c => c.id === 'card-head-blow')!;

    it('afterAttackResolved 响应窗口进入 main2 后，card-dizzy 仍应可打出', () => {
        const state = createHeroMatchup('barbarian', 'barbarian', (draft) => {
            draft.players['0'].hand = [{ ...cardDizzy }, { ...cardHeadBlow }];
            draft.lastResolvedAttackDamage = 13;
        })(['0', '1'], fixedRandom);
        const core = state.core;
        const playableCardIds = getPlayableCardsInResponseWindow(core, '0', 'afterAttackResolved', 'main2')
            .map((card) => card.id);

        expect(checkPlayCard(core, '0', cardDizzy, 'main2').ok).toBe(false);
        expect(checkPlayCard(core, '0', cardDizzy, 'main2', 'afterAttackResolved').ok).toBe(true);
        expect(checkPlayCard(core, '0', cardHeadBlow, 'main2', 'afterAttackResolved').ok).toBe(false);
        expect(isCardPlayableInResponseWindow(core, '0', cardDizzy, 'afterAttackResolved', 'main2')).toBe(true);
        expect(playableCardIds).toEqual(['card-dizzy']);
    });

    it('伤害>=8 + 手牌有 card-dizzy  打出  施加脑震荡', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'card-dizzy play',
            setup: createHeroMatchup('barbarian', 'barbarian', (core) => {
                core.players['0'].hand = [{ ...cardDizzy }];
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('PLAY_CARD', '0', { cardId: 'card-dizzy' }),
                cmd('RESPONSE_PASS', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '1': {
                        hp: INITIAL_HEALTH - 8,
                        statusEffects: { [STATUS_IDS.CONCUSSION]: 1 },
                    },
                },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('伤害>=8 + 手牌有 card-dizzy  跳过  不施加脑震荡', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'card-dizzy skip',
            setup: createHeroMatchup('barbarian', 'barbarian', (core) => {
                core.players['0'].hand = [{ ...cardDizzy }];
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('RESPONSE_PASS', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '1': {
                        hp: INITIAL_HEALTH - 8,
                        statusEffects: { [STATUS_IDS.CONCUSSION]: 0 },
                    },
                },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('跳过后不应重复触发 afterAttackResolved 响应窗口', () => {
        const runner = createRunner(fixedRandom);
        const result = runner.run({
            name: 'card-dizzy skip no reopen',
            setup: createHeroMatchup('barbarian', 'barbarian', (core) => {
                core.players['0'].hand = [{ ...cardDizzy }];
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'), cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-5' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
                cmd('RESPONSE_PASS', '0'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '1': {
                        hp: INITIAL_HEALTH - 8,
                        statusEffects: { [STATUS_IDS.CONCUSSION]: 0 },
                    },
                },
            },
        });

        const passIndex = result.steps.findIndex(step => step.commandType === 'RESPONSE_PASS');
        const eventsAfterPass = passIndex >= 0
            ? result.steps.slice(passIndex).flatMap(step => step.events)
            : [];
        expect(eventsAfterPass.filter(e => e === 'RESPONSE_WINDOW_OPENED').length).toBe(0);
        expect(result.finalState.sys.responseWindow?.current).toBeUndefined();
        expect(result.passed).toBe(true);
    });

    it('伤害<8  不触发 afterAttackResolved 窗口', () => {
        const runner = createRunner(createQueuedRandom([1, 1, 1, 4, 4, 1, 1, 1]));
        const result = runner.run({
            name: 'card-dizzy insufficient damage',
            setup: createHeroMatchup('barbarian', 'barbarian', (core) => {
                core.players['0'].hand = [{ ...cardDizzy }];
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'), cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'slap-3' }),
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '1'), cmd('CONFIRM_ROLL', '1'),
                    cmd('SELECT_ABILITY', '1', { abilityId: 'meditation' }),
                    cmd('ADVANCE_PHASE', '1'),
            ],
            expect: {
                turnPhase: 'main2',
                players: {
                    '1': {
                        hp: INITIAL_HEALTH - 4,
                        statusEffects: { [STATUS_IDS.CONCUSSION]: 0 },
                    },
                },
            },
        });
        expect(result.passed).toBe(true);
    });

    it('rage 触发额外攻击后退出空 offensiveRoll 时，应补开 afterAttackResolved 响应窗口', () => {
        const runner = createRunner(createQueuedRandom([6, 6, 6, 6, 6]));
        const result = runner.run({
            name: 'rage deferred card-dizzy window',
            setup: createHeroMatchup('barbarian', 'monk', (core) => {
                core.players['0'].hand = [{ ...cardDizzy }];
            }),
            commands: [
                cmd('ADVANCE_PHASE', '0'),
                cmd('ROLL_DICE', '0'),
                cmd('CONFIRM_ROLL', '0'),
                cmd('SELECT_ABILITY', '0', { abilityId: 'rage' }),
                cmd('ADVANCE_PHASE', '0'), // 第一次攻击结算 → daze 额外攻击 → offensiveRoll
                cmd('ADVANCE_PHASE', '0'), // 空壳 offensiveRoll 收口 → 应补开 afterAttackResolved
            ],
            expect: {
                activePlayerId: '0',
                players: {
                    '1': {
                        hp: INITIAL_HEALTH - 15,
                        statusEffects: { [STATUS_IDS.DAZE]: 0 },
                    },
                },
            },
        });

        expect(result.finalState.sys.responseWindow?.current?.windowType).toBe('afterAttackResolved');
        expect(result.finalState.sys.responseWindow?.current?.responderQueue).toEqual(['0']);
        expect(result.finalState.core.players['0'].hand.map((card) => card.id)).toContain(cardDizzy.id);
        expect(result.finalState.core.afterAttackResponseWindowSequence).toBe(result.finalState.core.attackResolvedSequence);
        expect(result.passed).toBe(true);
    });

    it('四人模式 afterAttackResolved 窗口打出 card-dizzy 并选定目标后，应解锁并关闭响应窗口且施加脑震荡', () => {
        const random = createQueuedRandom([1, 1, 1, 1, 1]);
        const runner = new GameTestRunner({ domain: DiceThroneDomain, systems: testSystems, playerIds: ['0', '1', '2', '3'], random, silent: true });
        const result = runner.run({
            name: '4p card-dizzy afterAttackResolved unlock',
            setup: (playerIds, rng) => {
                const core = DiceThroneDomain.setup(playerIds, rng);
                const sys = createInitialSystemState(playerIds, testSystems, undefined);
                let state: any = { sys, core };
                for (const c of [
                    { type: 'SELECT_CHARACTER', playerId: '0', payload: { characterId: 'pyromancer' } },
                    { type: 'SELECT_CHARACTER', playerId: '1', payload: { characterId: 'zhizhuxia' } },
                    { type: 'SELECT_CHARACTER', playerId: '2', payload: { characterId: 'tianshi' } },
                    { type: 'SELECT_CHARACTER', playerId: '3', payload: { characterId: 'barbarian' } },
                    { type: 'PLAYER_READY', playerId: '1', payload: {} },
                    { type: 'PLAYER_READY', playerId: '2', payload: {} },
                    { type: 'PLAYER_READY', playerId: '3', payload: {} },
                    { type: 'HOST_START_GAME', playerId: '0', payload: {} },
                ]) {
                    state = executePipeline({ domain: DiceThroneDomain, systems: testSystems }, state, { ...c, timestamp: 1 } as any, rng, playerIds).state;
                }
                state.core.players['0'].hand = [];
                state.core.players['1'].hand = [];
                state.core.players['2'].hand = [];
                state.core.players['3'].hand = [{ ...cardDizzy }];
                state.core.activePlayerId = '3';
                state.sys.phase = 'defensiveRoll';
                state.sys.flowHalted = true;
                state.core.lastResolvedAttackDamage = 8;
                state.core.attackResolvedSequence = 1;
                state.sys.responseWindow = {
                    current: {
                        id: 'afterAttackResolved-1',
                        windowType: 'afterAttackResolved',
                        responderQueue: ['3'],
                        currentResponderIndex: 0,
                        passedPlayers: [],
                    },
                };
                return state;
            },
            commands: [
                cmd('PLAY_CARD', '3', { cardId: 'card-dizzy' }),
                cmd('RESOLVE_INTERACTION', '3', { selectedPlayerIds: ['0'] }),
            ],
        });

        expect(result.finalState.core.players['0'].statusEffects[STATUS_IDS.CONCUSSION]).toBe(1);
        expect(result.finalState.sys.interaction?.current).toBeUndefined();
        expect(result.finalState.sys.responseWindow?.current).toBeUndefined();
        expect(result.finalState.sys.phase).toBe('main2');
        expect(result.finalState.sys.flowHalted).toBe(false);
    });
});
