import { beforeEach, describe, expect, it } from 'vitest';

import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { postProcessSystemEvents, SmashUpDomain, SU_EVENTS } from '../../domain';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { applyPlayerViewToState } from '../../../../engine/ai/playerView';
import { clearRegistry } from '../../domain/abilityRegistry';
import { buildMinionTargetOptions } from '../../domain/abilityHelpers';
import { clearBaseAbilityRegistry } from '../../domain/baseAbilities';
import { interceptEvent, isMinionProtected } from '../../domain/ongoingEffects';
import { getEffectivePower } from '../../domain/ongoingModifiers';
import { hasCardActivatableAbility } from '../../domain/activationMetadata';
import { SU_COMMANDS } from '../../domain/types';
import { readActionEffectOrigin, readActionResolutionOrigin } from '../../domain/actionEffectProvenance';
import { isAbilityRuntimeContinuationEvent, resumeAbilityRuntimeContinuationEvent } from '../../domain/abilityRuntime';
import { createSmashUpEventSystem } from '../../domain/systems';
import {
    applyEvents,
    getFirstPrompt,
    getPromptHandlerData,
    getPromptMulti,
    getPromptOptionsGenerator,
    getPromptOptions,
    getPromptsBySourceId,
    getReactionPrompt,
    getReactionPromptOptionBySourceDefId,
    getPromptTitle,
    getSimpleChoicePrompt,
    makeBase,
    makeCard,
    makeMatchState,
    makeMinion,
    makePlayer,
    makeState,
    respondToPrompt,
    respondToPromptOptions,
    triggerBaseAbilityWithMS,
} from '../helpers';
import { runCommand, smashUpTestSystems } from '../testRunner';

const fixedRandom = {
    random: () => 0.5,
    shuffle: <T>(items: T[]) => [...items],
    d: () => 1,
    range: (min: number) => min,
};

beforeEach(() => {
    clearRegistry();
    clearBaseAbilityRegistry();
    resetAbilityInit();
    initAllAbilities();
});

function chooseMinMaxingOpponentPrompt(state: any, targetPlayerId = '1') {
    const opponentPrompt = getSimpleChoicePrompt(state, 'geeks_min_maxing_opponent');
    expect(opponentPrompt?.autoResolveIfSingle).toBe(false);
    const opponentOption = getPromptOptions(opponentPrompt).find((option: any) => option.value?.targetPlayerId === targetPlayerId);
    expect(opponentOption).toBeTruthy();
    return respondToPrompt(state, opponentOption.id, '0', fixedRandom as any);
}

function resumeTableTopAfterDraw(triggered: any, core: any, events = triggered.events) {
    const committed = { ...triggered.matchState, core: applyEvents(core, events as any) };
    const continuation = events.find(isAbilityRuntimeContinuationEvent);
    expect(continuation).toBeTruthy();
    return resumeAbilityRuntimeContinuationEvent(committed, continuation, fixedRandom as any)!.state;
}

describe('极客派系隐藏实现批', () => {
    it('粉丝会暴露为仅限出牌阶段的手牌 special 入口', () => {
        expect(hasCardActivatableAbility('geeks_fan', {
            kind: 'special',
            zone: 'hand',
            window: 'playCards',
        })).toBe(true);
        expect(hasCardActivatableAbility('geeks_fan', {
            kind: 'special',
            zone: 'hand',
            window: 'beforeScoring',
        })).toBe(false);
    });

    it('粉丝可在你的回合从手牌弃掉并摸 1 张牌', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('fan-1', 'geeks_fan', 'minion', '0')],
                    deck: [makeCard('draw-1', 'wizard_zap', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [])],
        }));

        const activated = runCommand(state, {
            type: SU_COMMANDS.ACTIVATE_SPECIAL,
            playerId: '0',
            payload: { handCardUid: 'fan-1', baseIndex: 0 },
        });

        expect(activated.success).toBe(true);
        expect(activated.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual(['draw-1']);
        expect(activated.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['fan-1']);
        expect(activated.finalState.core.players['0'].minionsPlayed).toBe(0);
        expect(activated.finalState.core.players['0'].actionsPlayed).toBe(0);
    });

    it('菲丽希亚会把其他基地上的所有随从同时移动到自己这里', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('felicia-1', 'geeks_felicia_day', 'minion', '0')],
                }),
                '1': makePlayer('1'),
                '2': makePlayer('2'),
            },
            turnOrder: ['0', '1', '2'],
            bases: [
                makeBase('base_a', []),
                makeBase('base_b', [
                    makeMinion('enemy-1', 'alien_invader', '1', 3),
                ]),
                makeBase('base_c', [
                    makeMinion('ally-1', 'pirate_first_mate', '0', 2),
                    makeMinion('enemy-2', 'wizard_apprentice', '2', 2),
                ]),
            ],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'felicia-1', baseIndex: 0 },
        });

        expect(played.success).toBe(true);
        expect(played.finalState.core.bases[0].minions.map((minion) => minion.uid)).toEqual([
            'felicia-1',
            'enemy-1',
            'ally-1',
            'enemy-2',
        ]);
        expect(played.finalState.core.bases[1].minions).toHaveLength(0);
        expect(played.finalState.core.bases[2].minions).toHaveLength(0);
    });

    it('菲丽希亚的同批移动不会让组内的幼熊斥候去消灭同批移入的弱随从', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('felicia-1', 'geeks_felicia_day', 'minion', '0')],
                }),
                '1': makePlayer('1'),
                '2': makePlayer('2'),
            },
            turnOrder: ['0', '1', '2'],
            bases: [
                makeBase('base_a', []),
                makeBase('base_b', [
                    makeMinion('scout-1', 'bear_cavalry_cub_scout', '1', 3),
                ]),
                makeBase('base_c', [
                    makeMinion('weak-1', 'geeks_fan', '2', 2),
                ]),
            ],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'felicia-1', baseIndex: 0 },
        });

        expect(played.success).toBe(true);
        expect(played.finalState.core.bases[0].minions.map((minion) => minion.uid)).toEqual([
            'felicia-1',
            'scout-1',
            'weak-1',
        ]);
        expect(played.finalState.core.players['2'].discard.map((card) => card.uid)).not.toContain('weak-1');
    });

    it('菲丽希亚把敌方帝国龙一起移走时，帝国龙只会因自己的那次移动摸 1 张牌', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('felicia-1', 'geeks_felicia_day', 'minion', '0')],
                }),
                '1': makePlayer('1', {
                    deck: [
                        makeCard('draw-1', 'wizard_zap', 'action', '1'),
                        makeCard('draw-2', 'pirate_broadside', 'action', '1'),
                    ],
                }),
                '2': makePlayer('2'),
            },
            turnOrder: ['0', '1', '2'],
            bases: [
                makeBase('base_a', []),
                makeBase('base_b', [
                    makeMinion('dragon-1', 'dragons_imperial_dragon', '1', 5),
                ]),
                makeBase('base_c', [
                    makeMinion('other-1', 'alien_invader', '2', 3),
                ]),
            ],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'felicia-1', baseIndex: 0 },
        });

        expect(played.success).toBe(true);
        expect(played.finalState.core.players['1'].hand.map((card) => card.uid)).toEqual(['draw-1']);
        expect(played.finalState.core.players['1'].deck.map((card) => card.uid)).toEqual(['draw-2']);
    });

    it('禁卡表会先命名再看手牌，并把该玩家手里的所有同名牌放到底牌', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    factions: ['geeks', 'wizards'],
                    hand: [makeCard('banned-1', 'geeks_banned_list', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    factions: ['aliens', 'pirates'],
                    hand: [
                        makeCard('collector-a', 'alien_collector', 'minion', '1'),
                        makeCard('collector-b', 'alien_collector_pod', 'minion', '1'),
                        makeCard('other-a', 'wizard_zap', 'action', '1'),
                    ],
                    deck: [makeCard('p1-deck-1', 'pirate_first_mate', 'minion', '1')],
                }),
                '2': makePlayer('2', {
                    hand: [makeCard('p2-hand-1', 'pirate_broadside', 'action', '2')],
                }),
            },
            turnOrder: ['0', '1', '2'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'banned-1' },
        });

        const firstPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_banned_list');
        expect(getPromptTitle(firstPrompt)).toContain('玩家二');
        const collectorOption = firstPrompt.options.find((option: any) => option.value?.defId === 'alien_collector');
        expect(collectorOption).toBeTruthy();

        const afterFirstResolve = respondToPrompt(played.finalState, collectorOption.id, '0', fixedRandom as any);
        expect(afterFirstResolve.events.some((event: any) => event.type === SU_EVENTS.REVEAL_HAND)).toBe(true);
        expect(afterFirstResolve.finalState.core.players['1'].hand.map((card) => card.uid)).toEqual(['other-a']);
        expect(afterFirstResolve.finalState.core.players['1'].deck.map((card) => card.uid)).toEqual([
            'p1-deck-1',
            'collector-a',
            'collector-b',
        ]);

        const secondPrompt = getSimpleChoicePrompt(afterFirstResolve.finalState, 'geeks_banned_list');
        expect(getPromptTitle(secondPrompt)).toContain('玩家三');
        const missOption = secondPrompt.options.find((option: any) => option.value?.defId && option.value.defId !== 'pirate_broadside');
        expect(missOption).toBeTruthy();

        const resolved = respondToPrompt(afterFirstResolve.finalState, missOption.id, '0', fixedRandom as any);
        expect(resolved.events.some((event: any) => event.type === SU_EVENTS.REVEAL_HAND)).toBe(true);
        expect(resolved.finalState.core.players['2'].hand.map((card) => card.uid)).toEqual(['p2-hand-1']);
        expect(resolved.finalState.core.players['2'].deck).toHaveLength(0);
    });

    it('禁卡表只提供当前对局已选派系的卡牌候选，并使用卡图模式', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    factions: ['geeks', 'wizards'],
                    hand: [makeCard('banned-1', 'geeks_banned_list', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    factions: ['aliens', 'pirates'],
                    hand: [makeCard('collector-a', 'alien_collector', 'minion', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'banned-1' },
        });

        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_banned_list');
        expect(prompt?.targetType).toBe('generic');

        const optionValues = (prompt?.options ?? []).map((option: any) => option.value?.defId).filter(Boolean);
        expect(optionValues).toContain('alien_collector');
        expect(optionValues).toContain('pirate_first_mate');
        expect(optionValues).toContain('wizard_scry');
        expect(optionValues).toContain('geeks_banned_list');
        expect(optionValues).not.toContain('zombie_walker');

        const collectorOption = prompt?.options.find((option: any) => option.value?.defId === 'alien_collector');
        expect(collectorOption?.displayMode).toBe('card');
    });

    it('禁卡表会跳过手牌为空的对手，直接处理下一位', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('banned-1', 'geeks_banned_list', 'action', '0')],
                }),
                '1': makePlayer('1'),
                '2': makePlayer('2', {
                    hand: [makeCard('p2-hand-1', 'wizard_zap', 'action', '2')],
                }),
            },
            turnOrder: ['0', '1', '2'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'banned-1' },
        });

        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_banned_list');
        expect(getPromptTitle(prompt)).toContain('玩家三');
    });

    it('平衡可以查看对手手牌后选择跳过，跳过后不会转移或打出任何牌', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('minmax-1', 'geeks_min_maxing', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('justice-1', 'superheroes_justice_friends', 'action', '1')],
                }),
            },
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'minmax-1' },
        });

        const afterOpponentChoice = chooseMinMaxingOpponentPrompt(played.finalState);
        const prompt = getSimpleChoicePrompt(afterOpponentChoice.finalState, 'geeks_min_maxing_action');
        expect(prompt).toBeTruthy();
        expect(prompt?.targetType).toBe('generic');
        const resolved = respondToPrompt(afterOpponentChoice.finalState, 'skip', '0', fixedRandom as any);

        expect(resolved.finalState.core.players['1'].hand.map((card) => card.uid)).toEqual(['justice-1']);
        expect(resolved.finalState.core.players['0'].hand).toHaveLength(0);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['minmax-1']);
        expect(resolved.finalState.core.players['1'].discard).toHaveLength(0);
    });

    it('平衡可从对手手牌额外打出无目标行动，并在结算后进入拥有者弃牌堆', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('minmax-1', 'geeks_min_maxing', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('justice-1', 'superheroes_justice_friends', 'action', '1')],
                }),
            },
            bases: [makeBase('base_a', [
                makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'minmax-1' },
        });

        const afterOpponentChoice = chooseMinMaxingOpponentPrompt(played.finalState);
        const prompt = getSimpleChoicePrompt(afterOpponentChoice.finalState, 'geeks_min_maxing_action');
        expect(prompt?.targetType).toBe('generic');
        const justiceOption = prompt.options.find((option: any) => option.value?.cardUid === 'justice-1');
        expect(justiceOption).toBeTruthy();

        const resolved = respondToPrompt(afterOpponentChoice.finalState, justiceOption.id, '0', fixedRandom as any);
        const dragon = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'dragon-1')!;

        expect(getEffectivePower(resolved.finalState.core, dragon, 0)).toBe(7);
        expect(resolved.finalState.core.players['1'].hand).toHaveLength(0);
        expect(resolved.finalState.core.players['1'].discard.map((card) => card.uid)).toEqual(['justice-1']);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['minmax-1']);
    });

    it('平衡可从对手手牌额外打出附着到随从的行动，并按当前玩家身份生效', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('minmax-1', 'geeks_min_maxing', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('expand-1', 'superheroes_expanded_power', 'action', '1')],
                }),
            },
            bases: [makeBase('base_a', [
                makeMinion('fan-1', 'geeks_fan', '0', 2),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'minmax-1' },
        });

        const afterOpponentChoice = chooseMinMaxingOpponentPrompt(played.finalState);
        const actionPrompt = getSimpleChoicePrompt(afterOpponentChoice.finalState, 'geeks_min_maxing_action');
        expect(actionPrompt?.targetType).toBe('generic');
        const expandOption = actionPrompt.options.find((option: any) => option.value?.cardUid === 'expand-1');
        expect(expandOption).toBeTruthy();

        const afterActionChoice = respondToPrompt(afterOpponentChoice.finalState, expandOption.id, '0', fixedRandom as any);
        const minionPrompt = getSimpleChoicePrompt(afterActionChoice.finalState, 'geeks_min_maxing_minion');
        const fanOption = minionPrompt.options.find((option: any) => option.value?.minionUid === 'fan-1' || option.value?.uid === 'fan-1');
        expect(fanOption).toBeTruthy();

        const resolved = respondToPrompt(afterActionChoice.finalState, fanOption.id, '0', fixedRandom as any);
        const fan = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'fan-1')!;

        expect(getEffectivePower(resolved.finalState.core, fan, 0)).toBe(3);
        expect(fan.attachedActions.map((action) => action.uid)).toEqual(['expand-1']);
        expect(isMinionProtected(resolved.finalState.core, fan, 0, '1', 'destroy')).toBe(true);
        expect(resolved.finalState.core.players['1'].hand).toHaveLength(0);
        expect(resolved.finalState.core.players['1'].discard).toHaveLength(0);
    });

    it('平衡借用行动时先完成子牌正文，再结算该行动的基地触发', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('minmax', 'geeks_min_maxing', 'action', '0')],
                    deck: [makeCard('body-draw', 'wizard_neophyte', 'minion', '0'),
                        makeCard('base-draw', 'pirate_first_mate', 'minion', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '1')] }),
            },
            bases: [makeBase('base_machu_picchu', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'minmax' } });
        const opponent = chooseMinMaxingOpponentPrompt(played.finalState);
        const action = getSimpleChoicePrompt(opponent.finalState, 'geeks_min_maxing_action').options
            .find((option: any) => option.value?.cardUid === 'temple');
        const chosen = respondToPrompt(opponent.finalState, action.id, '0', fixedRandom as any);
        const base = getSimpleChoicePrompt(chosen.finalState, 'geeks_min_maxing_base').options
            .find((option: any) => option.value?.baseIndex === 0);
        const resolved = respondToPrompt(chosen.finalState, base.id, '0', fixedRandom as any);
        expect(resolved.success, resolved.error).toBe(true);
        const draws = resolved.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN);
        expect(draws.map(event => event.payload.cardUids)).toEqual([['body-draw'], ['base-draw']]);
        expect(draws.map(event => ({ effect: readActionEffectOrigin(event)?.cardUid,
            resolution: readActionResolutionOrigin(event)?.cardUid }))).toEqual([
            { effect: 'temple', resolution: 'temple' }, { effect: undefined, resolution: 'temple' },
        ]);
        expect(resolved.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'temple')).toBe(true);
    });

    it('无限循环可额外打出无目标标准行动，并在结算后再选择是否收入手牌', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('loop-1', 'geeks_non_infinite_loop', 'action', '0'),
                        makeCard('justice-1', 'superheroes_justice_friends', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [
                makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'loop-1' },
        });

        const actionPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_non_infinite_loop_action');
        const justiceOption = actionPrompt.options.find((option: any) => option.value?.cardUid === 'justice-1');
        expect(justiceOption).toBeTruthy();

        // 线上状态持久化会经过 JSON；上一条命令的临时去重集合不能跨命令使用。
        const restored = JSON.parse(JSON.stringify(played.finalState));
        const afterPlay = respondToPrompt(restored, justiceOption.id, '0', fixedRandom as any);
        expect(afterPlay.success).toBe(true);
        // 子行动仍在选择去向，父行动也未完成；两张牌都不属于弃牌堆。
        expect(afterPlay.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual([]);
        const pendingParent = afterPlay.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'loop-1');
        const pendingChild = afterPlay.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'justice-1');
        expect(pendingParent).toBeDefined();
        expect(afterPlay.finalState.sys.resolution?.frames.find(frame => frame.id === pendingParent?.instanceId)?.metadata?.actionWork)
            .toEqual([{ id: 'body', kind: 'body' }, { id: 'runtime:children', kind: 'child-body' }]);
        const childPlayedEvent = afterPlay.events.find(event => event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === 'justice-1');
        expect(readActionResolutionOrigin(childPlayedEvent)?.instanceId).toBe(pendingParent?.instanceId);
        expect(pendingChild?.parentInstanceId).toBe(pendingParent?.instanceId);
        expect(afterPlay.finalState.sys.resolution?.frames.find(frame => frame.id === pendingChild?.instanceId)?.parentFrameId)
            .toBe(pendingParent?.instanceId);

        const returnPrompt = getSimpleChoicePrompt(afterPlay.finalState, 'geeks_non_infinite_loop_return');
        expect(returnPrompt).toMatchObject({ targetType: 'button', buttonIntent: 'known-card-action' });
        expect(returnPrompt.options.map(option => option.displayMode)).toEqual(['button', 'button']);
        expect(getPromptTitle(returnPrompt)).toBe('ui.geeks_non_infinite_loop_return_title');
        expect(returnPrompt.titleKey).toBe('ui.geeks_non_infinite_loop_return_title');
        expect(returnPrompt.titleParams).toEqual(expect.objectContaining({ actionName: expect.any(String) }));

        const returned = respondToPrompt(afterPlay.finalState, 'return', '0', fixedRandom as any);
        expect(returned.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual(['justice-1']);
        expect(returned.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['loop-1']);
    });

    it('维尔反制事件携带被反制的行动实例，避免同一张牌重打时指错目标', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('action', 'wizard_mystic_studies', 'action', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('wil', 'geeks_wil_wheaton', 'minion', '1')] }),
            },
            bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' }, timestamp: 12 });
        expect(played.success, played.error).toBe(true);
        const openedFact = played.finalState.sys.eventStream?.entries.find(entry => entry.event.type === SU_EVENTS.ACTION_COUNTER_WINDOW_OPENED);
        expect((openedFact?.event.payload as any)?.pending?.cardUid).toBe('action');
        for (const viewer of ['0', '1', null] as const) {
            const view = applyPlayerViewToState({ domain: SmashUpDomain, systems: smashUpTestSystems } as any,
                played.finalState as any, viewer);
            expect(view.sys.eventStream?.entries.find(entry => entry.event.type === SU_EVENTS.ACTION_COUNTER_WINDOW_OPENED)?.event.payload).toEqual({});
        }
        const instanceId = played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'action')?.instanceId;
        expect(instanceId).toBeTruthy();
        const counterPrompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const wil = counterPrompt.options.find((option: any) => option.value?.cardUid === 'wil');
        const chosen = respondToPrompt(played.finalState, wil.id, '1', fixedRandom as any);
        const selectedFact = chosen.finalState.sys.eventStream?.entries.find(entry => entry.event.type === SU_EVENTS.ACTION_COUNTER_MINION_SELECTED);
        expect((selectedFact?.event.payload as any)?.cardUid).toBe('wil');
        for (const viewer of ['0', '1', null] as const) {
            const view = applyPlayerViewToState({ domain: SmashUpDomain, systems: smashUpTestSystems } as any,
                chosen.finalState as any, viewer);
            const projected = view.sys.eventStream?.entries.find(entry => entry.event.type === SU_EVENTS.ACTION_COUNTER_MINION_SELECTED);
            expect(projected?.event.payload).toEqual({});
        }
        const basePrompt = getSimpleChoicePrompt(chosen.finalState, 'smashup_action_counter_wil_base');
        const chosenReplay = replayMatchStateEvents(SmashUpDomain, state, [...played.events, ...chosen.events] as any);
        expect(getSimpleChoicePrompt(chosenReplay, 'smashup_action_counter_wil_base').playerId).toBe('1');
        const base = basePrompt.options.find((option: any) => option.value?.baseIndex === 0);
        const countered = respondToPrompt(chosen.finalState, base.id, '1', fixedRandom as any);
        expect(countered.success, countered.error).toBe(true);
        for (const viewer of ['0', '1', null] as const) {
            const view = applyPlayerViewToState({ domain: SmashUpDomain, systems: smashUpTestSystems } as any,
                countered.finalState as any, viewer);
            for (const entry of view.sys.eventStream?.entries ?? []) {
                if (entry.event.type === SU_EVENTS.ACTION_COUNTER_WINDOW_OPENED || entry.event.type === SU_EVENTS.ACTION_COUNTER_MINION_SELECTED) {
                    expect(entry.event.payload).toEqual({});
                }
            }
        }
        const restored = respondToPrompt(JSON.parse(JSON.stringify(chosenReplay)), base.id, '1', fixedRandom as any);
        expect(restored.success, restored.error).toBe(true);
        expect(restored.finalState.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
        expect(countered.events).toContainEqual(expect.objectContaining({ type: SU_EVENTS.ACTION_COUNTERED,
            payload: expect.objectContaining({ cardUid: 'action', actionResolutionInstanceId: instanceId }) }));
        const counterIndex = countered.events.findIndex(event => event.type === SU_EVENTS.ACTION_COUNTERED);
        const readyIndex = countered.events.findIndex(event => event.type === SU_EVENTS.ACTION_RESOLUTION_READY);
        const finalIndex = countered.events.findIndex(event => event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED);
        expect(readyIndex).toBeGreaterThan(counterIndex);
        expect(finalIndex).toBeGreaterThan(readyIndex);
        expect(countered.finalState.sys.resolution?.frames.some(frame => frame.id === instanceId) ?? false).toBe(false);
        expect(countered.finalState.core.resolvingActions?.some(entry => entry.instanceId === instanceId) ?? false).toBe(false);
        expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
    });

    it('无限循环额外打出的行动若被反制，不应结算该行动或弹出回手提示', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('loop-1', 'geeks_non_infinite_loop', 'action', '0'),
                        makeCard('justice-1', 'superheroes_justice_friends', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('force-1', 'geeks_force_of_wil', 'action', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [
                makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'loop-1' },
        });

        const loopCounterPrompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const afterLoopPass = respondToPrompt(played.finalState, 'pass', '1', fixedRandom as any);

        const actionPrompt = getSimpleChoicePrompt(afterLoopPass.finalState, 'geeks_non_infinite_loop_action');
        const justiceOption = actionPrompt.options.find((option: any) => option.value?.cardUid === 'justice-1');
        expect(justiceOption).toBeTruthy();

        expect(loopCounterPrompt).toBeTruthy();
        const afterActionChoice = respondToPrompt(afterLoopPass.finalState, justiceOption.id, '0', fixedRandom as any);
        const counterPrompt = getSimpleChoicePrompt(afterActionChoice.finalState, 'smashup_action_counter_choose');
        const forceOption = counterPrompt.options.find((option: any) => option.value?.cardUid === 'force-1');
        expect(forceOption).toBeTruthy();

        const countered = respondToPrompt(afterActionChoice.finalState, forceOption.id, '1', fixedRandom as any);
        const dragon = countered.finalState.core.bases[0].minions.find((minion) => minion.uid === 'dragon-1')!;

        expect(getEffectivePower(countered.finalState.core, dragon, 0)).toBe(5);
        expect(getPromptsBySourceId(countered.finalState, 'geeks_non_infinite_loop_return')).toHaveLength(0);
        expect(countered.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['justice-1', 'loop-1']);
        expect(countered.finalState.core.players['1'].discard.map((card) => card.uid)).toEqual(['force-1']);
    });

    it('运行时行动完成真实选择与后续事件后才关闭该续接工作', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', { factions: ['geeks', 'dragons'], hand: [makeCard('banned-1', 'geeks_banned_list', 'action', '0')] }),
                '1': makePlayer('1', { factions: ['wizards', 'aliens'], hand: [makeCard('target-1', 'wizard_neophyte', 'minion', '1')] }),
            },
            turnOrder: ['0', '1'], bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'banned-1' } });
        expect(played.success, played.error).toBe(true);
        const entry = played.finalState.core.resolvingActions?.find(item => item.card.uid === 'banned-1');
        expect(entry).toBeDefined();
        expect(played.finalState.sys.resolution?.frames.find(frame => frame.id === entry?.instanceId)?.metadata?.actionWork)
            .toEqual(expect.arrayContaining([{ id: 'body', kind: 'body' }, expect.objectContaining({ kind: 'continuation' })]));
        expect(played.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED && event.payload.completed.length)).toBe(false);

        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_banned_list');
        const choice = prompt.options.find((option: any) => option.value?.defId === 'wizard_neophyte');
        expect(choice).toBeTruthy();
        const resolved = respondToPrompt(JSON.parse(JSON.stringify(played.finalState)), choice.id, '0', fixedRandom as any);
        expect(resolved.success, resolved.error).toBe(true);
        const cardMovedIndex = resolved.events.findIndex(event => event.type === SU_EVENTS.CARD_TO_DECK_BOTTOM);
        const bodyDoneIndex = resolved.events.findIndex(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.instanceId === entry?.instanceId && event.payload.completed.some(id => id.startsWith('runtime:')));
        expect(cardMovedIndex).toBeGreaterThanOrEqual(0);
        expect(bodyDoneIndex).toBeGreaterThan(cardMovedIndex);
        expect(resolved.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED
            && event.payload.instanceId === entry?.instanceId)).toBe(true);
        expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid === 'banned-1')).toHaveLength(1);
    });

    it('行动正文仍在选择时，基地的打出行动触发应等待正文结束', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { factions: ['geeks', 'dragons'],
                    hand: [makeCard('banned', 'geeks_banned_list', 'action', '0')],
                    deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
                '1': makePlayer('1', { factions: ['wizards', 'aliens'],
                    hand: [makeCard('target', 'wizard_neophyte', 'minion', '1')] }),
            },
            bases: [makeBase('base_machu_picchu', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
            payload: { cardUid: 'banned', targetBaseIndex: 0 } });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.some(card => card.uid === 'draw')).toBe(false);
        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_banned_list');
        const option = prompt.options.find((item: any) => item.value?.defId === 'wizard_neophyte');
        expect(option).toBeTruthy();
        const resolved = respondToPrompt(played.finalState, option.id, '0', fixedRandom as any);
        expect(resolved.success, resolved.error).toBe(true);
        const moveIndex = resolved.events.findIndex(event => event.type === SU_EVENTS.CARD_TO_DECK_BOTTOM);
        const drawIndex = resolved.events.findIndex(event => event.type === SU_EVENTS.CARDS_DRAWN);
        expect(moveIndex).toBeGreaterThanOrEqual(0);
        expect(drawIndex).toBeGreaterThan(moveIndex);
        expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid === 'banned')).toHaveLength(1);
    });

    it('先提交领域事件的行动续接也登记工作并等待后续选择', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', { factions: ['wizards', 'dragons'],
                    hand: [makeCard('portal', 'wizard_portal', 'action', '0')],
                    deck: [makeCard('top', 'wizard_neophyte', 'minion', '0')] }),
                '1': makePlayer('1', { factions: ['aliens', 'robots'] }),
            },
            bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'portal' } });
        expect(played.success, played.error).toBe(true);
        const entry = played.finalState.core.resolvingActions?.find(item => item.card.uid === 'portal');
        expect(entry).toBeDefined();
        expect(played.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.opened.some(item => item.kind === 'continuation'))).toBe(true);
        expect(played.finalState.sys.resolution?.frames.find(frame => frame.id === entry?.instanceId)?.metadata?.actionWork)
            .toEqual(expect.arrayContaining([{ id: 'body', kind: 'body' }, expect.objectContaining({ kind: 'continuation' })]));
        const prompt = getSimpleChoicePrompt(played.finalState, 'wizard_portal_pick');
        const option = prompt.options.find((item: any) => item.value?.cardUid === 'top');
        expect(option).toBeTruthy();
        const picked = respondToPromptOptions(JSON.parse(JSON.stringify(played.finalState)), [option.id], '0', fixedRandom as any);
        expect(picked.success, picked.error).toBe(true);
        expect(picked.finalState.core.players['0'].hand.some(card => card.uid === 'top')).toBe(true);
        expect(picked.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.completed.includes('runtime:body'))).toBe(true);
        expect(picked.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED
            && event.payload.instanceId === entry?.instanceId)).toBe(true);
        expect(picked.finalState.core.players['0'].discard.filter(card => card.uid === 'portal')).toHaveLength(1);
    });

    it('多位对手依次选择时，续接工作只在最后一次选择之后关闭', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', { factions: ['geeks', 'dragons'], hand: [makeCard('banned-1', 'geeks_banned_list', 'action', '0')] }),
                '1': makePlayer('1', { factions: ['wizards', 'aliens'], hand: [makeCard('target-1', 'wizard_neophyte', 'minion', '1')] }),
                '2': makePlayer('2', { factions: ['pirates', 'robots'], hand: [makeCard('target-2', 'pirate_first_mate', 'minion', '2')] }),
            },
            turnOrder: ['0', '1', '2'], bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'banned-1' } });
        const entry = played.finalState.core.resolvingActions?.find(item => item.card.uid === 'banned-1');
        expect(entry).toBeDefined();
        const firstPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_banned_list');
        const firstChoice = firstPrompt.options.find((option: any) => option.value?.defId === 'wizard_neophyte');
        expect(firstChoice).toBeTruthy();
        const first = respondToPrompt(JSON.parse(JSON.stringify(played.finalState)), firstChoice.id, '0', fixedRandom as any);
        expect(first.success, first.error).toBe(true);
        expect(first.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED && event.payload.completed.length)).toBe(false);
        expect(first.finalState.sys.resolution?.frames.find(frame => frame.id === entry?.instanceId)?.metadata?.actionWork)
            .toEqual(expect.arrayContaining([{ id: 'body', kind: 'body' }, expect.objectContaining({ kind: 'continuation' })]));
        const secondPrompt = getSimpleChoicePrompt(first.finalState, 'geeks_banned_list');
        const secondChoice = secondPrompt.options.find((option: any) => option.value?.defId === 'pirate_first_mate');
        expect(secondChoice).toBeTruthy();
        const second = respondToPrompt(JSON.parse(JSON.stringify(first.finalState)), secondChoice.id, '0', fixedRandom as any);
        expect(second.success, second.error).toBe(true);
        expect(second.events.filter(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.instanceId === entry?.instanceId && event.payload.completed.some(id => id.startsWith('runtime:')))).toHaveLength(1);
        expect(second.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED
            && event.payload.instanceId === entry?.instanceId)).toBe(true);
        expect(second.finalState.core.players['0'].discard.filter(card => card.uid === 'banned-1')).toHaveLength(1);
    });

    it('无限循环打出会自己创建 prompt 的标准行动时，会先完成该行动交互再出现回手提示', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('loop-1', 'geeks_non_infinite_loop', 'action', '0'),
                        makeCard('banned-1', 'geeks_banned_list', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('target-1', 'wizard_zap', 'action', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'loop-1' },
        });

        const actionPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_non_infinite_loop_action');
        const bannedOption = actionPrompt.options.find((option: any) => option.value?.cardUid === 'banned-1');
        expect(bannedOption).toBeTruthy();

        const afterPlay = respondToPrompt(played.finalState, bannedOption.id, '0', fixedRandom as any);
        expect(getSimpleChoicePrompt(afterPlay.finalState, 'geeks_banned_list')).toBeTruthy();
        expect(getPromptsBySourceId(afterPlay.finalState, 'geeks_non_infinite_loop_return')).toHaveLength(0);

        const bannedPrompt = getSimpleChoicePrompt(afterPlay.finalState, 'geeks_banned_list');
        const missOption = bannedPrompt.options.find((option: any) => option.value?.defId && option.value.defId !== 'wizard_zap');
        expect(missOption).toBeTruthy();

        const afterBannedResolve = respondToPrompt(afterPlay.finalState, missOption.id, '0', fixedRandom as any);
        expect(afterBannedResolve.finalState.core.players['1'].hand.map((card) => card.uid)).toEqual(['target-1']);

        const returnPrompt = getSimpleChoicePrompt(afterBannedResolve.finalState, 'geeks_non_infinite_loop_return');
        expect(returnPrompt).toBeTruthy();

        const returned = respondToPrompt(afterBannedResolve.finalState, 'return', '0', fixedRandom as any);
        expect(returned.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual(['banned-1']);
        expect(returned.finalState.sys.resolution?.frames ?? []).toEqual([]);
        expect(returned.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['loop-1']);
    });

    it('无限循环重放禁卡表时，当前交互先停在禁卡表命名，再进入回手提示', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    factions: ['geeks', 'dragons'],
                    hand: [
                        makeCard('loop-1', 'geeks_non_infinite_loop', 'action', '0'),
                        makeCard('banned-1', 'geeks_banned_list', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1', {
                    factions: ['geeks', 'aliens'],
                    hand: [
                        makeCard('enemy-fan', 'geeks_fan', 'minion', '1'),
                        makeCard('enemy-guru', 'geeks_game_guru', 'minion', '1'),
                    ],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'loop-1' },
        });

        const actionPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_non_infinite_loop_action');
        const bannedOption = actionPrompt.options.find((option: any) => option.value?.cardUid === 'banned-1');
        expect(bannedOption).toBeTruthy();

        const afterPlay = respondToPrompt(played.finalState, bannedOption.id, '0', fixedRandom as any);
        expect(getPromptsBySourceId(afterPlay.finalState, 'geeks_non_infinite_loop_return')).toHaveLength(0);

        const bannedPrompt = getSimpleChoicePrompt(afterPlay.finalState, 'geeks_banned_list');
        const fanOption = bannedPrompt.options.find((option: any) => option.value?.defId === 'geeks_fan');
        expect(fanOption).toBeTruthy();

        const afterBannedResolve = respondToPrompt(afterPlay.finalState, fanOption.id, '0', fixedRandom as any);
        expect(afterBannedResolve.finalState.core.players['1'].deck.at(-1)?.uid).toBe('enemy-fan');
        getSimpleChoicePrompt(afterBannedResolve.finalState, 'geeks_non_infinite_loop_return');

        const returned = respondToPrompt(afterBannedResolve.finalState, 'return', '0', fixedRandom as any);
        expect(returned.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual(['banned-1']);
        expect(returned.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['loop-1']);
    });

    it('控制仆从正常打出后会取得目标随从控制权，并在回合结束恢复', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('control-1', 'geeks_control_minion', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [
                makeMinion('enemy-1', 'alien_invader', '1', 3),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'control-1', targetBaseIndex: 0, targetMinionUid: 'enemy-1' },
        });

        expect(played.success).toBe(true);
        expect(played.finalState.core.bases[0].minions.find((minion) => minion.uid === 'enemy-1')?.controller).toBe('0');
        expect(played.finalState.core.players['0'].discard.map((card) => card.uid)).toContain('control-1');

        const restoredCore = applyEvents(played.finalState.core, [{
            type: SU_EVENTS.TURN_ENDED,
            payload: { playerId: '0', nextPlayerIndex: 1 },
            timestamp: 1200,
        } as any]);

        expect(restoredCore.bases[0].minions.find((minion) => minion.uid === 'enemy-1')?.controller).toBe('1');
    });

    it('控制仆从会在其他玩家打出随从后作为手牌 special 触发，并在该回合结束时归还控制权', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 1,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('control-1', 'geeks_control_minion', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('fan-1', 'geeks_fan', 'minion', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [])],
        }));

        const playedMinion = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '1',
            payload: { cardUid: 'fan-1', baseIndex: 0 },
        });

        expect(playedMinion.success).toBe(true);
        const reactionPrompt = getReactionPrompt(playedMinion.finalState);
        const reactionOption = getReactionPromptOptionBySourceDefId(playedMinion.finalState, reactionPrompt, 'geeks_control_minion');
        const reactionResolved = respondToPrompt(playedMinion.finalState, reactionOption.id, '0', fixedRandom as any);

        const prompt = getSimpleChoicePrompt(reactionResolved.finalState, 'geeks_control_minion_triggered');
        expect(prompt).toBeTruthy();

        const resolved = respondToPrompt(reactionResolved.finalState, 'play', '0', fixedRandom as any);
        expect(resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'fan-1')?.controller).toBe('0');
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toContain('control-1');

        const restoredCore = applyEvents(resolved.finalState.core, [{
            type: SU_EVENTS.TURN_ENDED,
            payload: { playerId: '1', nextPlayerIndex: 0 },
            timestamp: 1300,
        } as any]);

        expect(restoredCore.bases[0].minions.find((minion) => minion.uid === 'fan-1')?.controller).toBe('1');
    });

    it('维尔的力量会在对手打出标准行动时作为 special 使其无效', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('justice-1', 'superheroes_justice_friends', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('force-1', 'geeks_force_of_wil', 'action', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [
                makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'justice-1' },
        });

        const counterPrompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const forceOption = counterPrompt.options.find((option: any) => option.value?.cardUid === 'force-1');
        expect(forceOption).toBeTruthy();
        const actionFrame = played.finalState.sys.resolution?.frames.find(frame => frame.kind === 'smashup-action-resolution');
        const counterFrame = played.finalState.sys.resolution?.frames.find(frame => frame.kind === 'smashup-action-counter');
        expect(actionFrame).toBeDefined();
        expect(counterFrame?.parentFrameId).toBe(actionFrame?.id);
        expect(played.finalState.sys.resolution?.activeFrameId).toBe(counterFrame?.id);
        // 对手尚可反制时，原行动仍在结算，不可被弃牌堆效果消费。
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).not.toContain('justice-1');

        const resolved = respondToPrompt(played.finalState, forceOption.id, '1', fixedRandom as any);
        const targetInstanceId = played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'justice-1')?.instanceId;
        const counterPlayed = resolved.events.find(event => event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === 'force-1');
        expect(readActionResolutionOrigin(counterPlayed)?.instanceId).toBe(targetInstanceId);
        const dragon = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'dragon-1')!;

        expect(getEffectivePower(resolved.finalState.core, dragon, 0)).toBe(5);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['justice-1']);
        expect(resolved.finalState.core.players['1'].discard.map((card) => card.uid)).toEqual(['force-1']);
        const replayed = replayMatchStateEvents(SmashUpDomain, state, [...played.events, ...resolved.events] as any);
        expect(replayed.core.players['0'].discard.map(card => card.uid)).toEqual(['justice-1']);
        expect(replayed.core.players['1'].discard.map(card => card.uid)).toEqual(['force-1']);
        expect(replayed.sys.resolution?.frames ?? []).toEqual([]);
        expect(replayed.sys.interaction?.current).toBeUndefined();
        const waitingReplay = replayMatchStateEvents(SmashUpDomain, state, played.events as any);
        expect(waitingReplay.sys.resolution?.frames.some(frame => frame.kind === 'smashup-action-counter')).toBe(true);
        expect((waitingReplay.sys.interaction?.current?.data as any)?.sourceId).toBe('smashup_action_counter_choose');
        const continuedReplay = respondToPrompt(JSON.parse(JSON.stringify(waitingReplay)), forceOption.id, '1', fixedRandom as any);
        expect(continuedReplay.success, continuedReplay.error).toBe(true);
        expect(continuedReplay.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['justice-1']);
        expect(continuedReplay.finalState.core.players['1'].discard.map(card => card.uid)).toEqual(['force-1']);
    });

    it('维尔的力量使 ongoing 行动无效时，会阻止附着并把该行动送入拥有者弃牌堆', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('expand-1', 'superheroes_expanded_power', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('force-1', 'geeks_force_of_wil', 'action', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [makeBase('base_a', [
                makeMinion('fan-1', 'geeks_fan', '0', 2),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'expand-1', targetBaseIndex: 0, targetMinionUid: 'fan-1' },
        });

        const counterPrompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const forceOption = counterPrompt.options.find((option: any) => option.value?.cardUid === 'force-1');
        expect(forceOption).toBeTruthy();

        const resolved = respondToPrompt(played.finalState, forceOption.id, '1', fixedRandom as any);
        const fan = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'fan-1')!;

        expect(getEffectivePower(resolved.finalState.core, fan, 0)).toBe(2);
        expect(fan.attachedActions).toHaveLength(0);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['expand-1']);
        expect(resolved.finalState.core.players['1'].discard.map((card) => card.uid)).toEqual(['force-1']);
    });

    it.each(['pass', 'counter'])('基地出牌触发与反制并存时结算帧不悬空（%s）', (response) => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('stasis', 'time_travelers_stasis_field', 'action', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('force', 'geeks_force_of_wil', 'action', '1')] }),
            },
            bases: [makeBase('base_the_workshop')],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'stasis', targetBaseIndex: 0 } });
        expect(played.success, played.error).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const option = prompt.options.find((item: any) => response === 'pass' ? item.value?.pass : item.value?.cardUid === 'force');
        expect(option).toBeDefined();
        const resolved = respondToPrompt(played.finalState, option.id, '1', fixedRandom as any);
        expect(resolved.success, resolved.error).toBe(true);
        const frames = resolved.finalState.sys.resolution?.frames ?? [];
        const ids = new Set(frames.map(frame => frame.id));
        expect(frames.filter(frame => frame.parentFrameId && !ids.has(frame.parentFrameId))).toEqual([]);
        expect(frames.some(frame => frame.kind === 'smashup-action-counter')).toBe(false);
        expect(resolved.finalState.core.bases[0].ongoingActions.some(action => action.uid === 'stasis')).toBe(response === 'pass');
        const replayed = replayMatchStateEvents(SmashUpDomain, state, [...played.events, ...resolved.events] as any);
        expect(replayed.core.bases[0].ongoingActions.some(action => action.uid === 'stasis')).toBe(response === 'pass');
        expect(replayed.sys.resolution?.frames.some(frame => frame.kind === 'smashup-action-counter') ?? false).toBe(false);
        expect(replayed.sys.interaction?.current).toBeUndefined();
    });

    it('维尔会在对手打出行动时作为手牌 special 打到你选的基地，并让该行动无效', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('justice-1', 'superheroes_justice_friends', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('wil-1', 'geeks_wil_wheaton', 'minion', '1')],
                }),
            },
            turnOrder: ['0', '1'],
            bases: [
                makeBase('base_a', [
                    makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5),
                ]),
                makeBase('base_b', []),
            ],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'justice-1' },
        });

        const counterPrompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const wilOption = counterPrompt.options.find((option: any) => option.value?.cardUid === 'wil-1');
        expect(wilOption).toBeTruthy();

        const afterWilChoice = respondToPrompt(played.finalState, wilOption.id, '1', fixedRandom as any);
        const basePrompt = getSimpleChoicePrompt(afterWilChoice.finalState, 'smashup_action_counter_wil_base');
        const baseOption = basePrompt.options.find((option: any) => option.value?.baseIndex === 1);
        expect(baseOption).toBeTruthy();

        const resolved = respondToPrompt(afterWilChoice.finalState, baseOption.id, '1', fixedRandom as any);
        const dragon = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'dragon-1')!;

        expect(getEffectivePower(resolved.finalState.core, dragon, 0)).toBe(5);
        expect(resolved.finalState.core.bases[1].minions.map((minion) => minion.uid)).toEqual(['wil-1']);
        expect(resolved.finalState.core.players['1'].minionsPlayed).toBe(0);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['justice-1']);
    });

    it('旧反制交互恢复时先重建已有结算中牌的行动帧', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', { hand: [makeCard('justice-1', 'superheroes_justice_friends', 'action', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('force-1', 'geeks_force_of_wil', 'action', '1')] }),
                '2': makePlayer('2', { hand: [makeCard('force-2', 'geeks_force_of_wil', 'action', '2')] }),
            },
            turnOrder: ['0', '1', '2'],
            bases: [makeBase('base_a', [makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'justice-1' } });
        const choice = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose').options
            .find((option: any) => option.value?.cardUid === 'force-1');
        expect(choice).toBeTruthy();
        const snapshot = JSON.parse(JSON.stringify(played.finalState));
        const legacyFrame = snapshot.sys.resolution.frames.find((frame: any) => frame.kind === 'smashup-action-counter');
        snapshot.sys.resolution = undefined;
        const legacyPrompt = getFirstPrompt(snapshot);
        legacyPrompt.resolutionFrameId = undefined;
        getPromptHandlerData(legacyPrompt).continuationContext = { stack: [legacyFrame.metadata.pending] };

        const resumed = respondToPrompt(snapshot, choice.id, '1', fixedRandom as any);
        expect(resumed.success, resumed.error).toBe(true);
        const original = resumed.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'justice-1');
        const window = resumed.finalState.sys.resolution?.frames.find(frame =>
            frame.kind === 'smashup-action-counter' && (frame.metadata?.pending as any)?.cardUid === 'justice-1');
        expect(original).toBeDefined();
        expect(resumed.finalState.sys.resolution?.frames.find(frame => frame.id === original?.instanceId)?.kind)
            .toBe('smashup-action-resolution');
        expect(window?.parentFrameId).toBe(original?.instanceId);
        expect(getSimpleChoicePrompt(resumed.finalState, 'smashup_action_counter_choose').options
            .some((option: any) => option.value?.cardUid === 'force-2')).toBe(true);
    });

    it('维尔的力量可以反制另一张维尔的力量，被反制后的原行动会继续正常结算', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('justice-1', 'superheroes_justice_friends', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [makeCard('force-1', 'geeks_force_of_wil', 'action', '1')],
                }),
                '2': makePlayer('2', {
                    hand: [makeCard('force-2', 'geeks_force_of_wil', 'action', '2')],
                }),
            },
            turnOrder: ['0', '1', '2'],
            bases: [makeBase('base_a', [
                makeMinion('dragon-1', 'dragons_imperial_dragon', '0', 5),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'justice-1' },
        });

        const firstCounterPrompt = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const forceOneOption = firstCounterPrompt.options.find((option: any) => option.value?.cardUid === 'force-1');
        expect(forceOneOption).toBeTruthy();
        const publicSys = createSmashUpEventSystem().playerView!(played.finalState, '2');
        expect(publicSys.resolution?.frames.find(frame => frame.kind === 'smashup-action-counter')?.metadata).toBeUndefined();
        const responderSys = createSmashUpEventSystem().playerView!(played.finalState, '1');
        expect(responderSys.resolution?.frames.find(frame => frame.kind === 'smashup-action-counter')?.metadata).toBeDefined();
        expect(played.finalState.sys.resolution?.frames.find(frame => frame.kind === 'smashup-action-counter')?.metadata).toBeDefined();

        // 旧线上对局的反制栈保存在交互中；恢复时迁入正式结算帧。
        const oldSnapshot = JSON.parse(JSON.stringify(played.finalState));
        const legacyFrame = oldSnapshot.sys.resolution.frames.find((frame: any) => frame.kind === 'smashup-action-counter');
        oldSnapshot.sys.resolution = undefined;
        const oldPrompt = getFirstPrompt(oldSnapshot);
        oldPrompt.resolutionFrameId = undefined;
        getPromptHandlerData(oldPrompt).continuationContext = { stack: [legacyFrame.metadata.pending] };
        const afterForceOne = respondToPrompt(oldSnapshot, forceOneOption.id, '1', fixedRandom as any);
        const secondCounterPrompt = getSimpleChoicePrompt(afterForceOne.finalState, 'smashup_action_counter_choose');
        const forceTwoOption = secondCounterPrompt.options.find((option: any) => option.value?.cardUid === 'force-2');
        expect(forceTwoOption).toBeTruthy();
        const midwayReplay = replayMatchStateEvents(SmashUpDomain, state, [...played.events, ...afterForceOne.events] as any);
        const replayPrompt = getSimpleChoicePrompt(midwayReplay, 'smashup_action_counter_choose');
        expect(replayPrompt.playerId).toBe('2');
        expect(replayPrompt.options.some((option: any) => option.value?.cardUid === 'force-2')).toBe(true);
        const resumedMidway = respondToPrompt(JSON.parse(JSON.stringify(midwayReplay)), forceTwoOption.id, '2', fixedRandom as any);
        expect(resumedMidway.success, resumedMidway.error).toBe(true);
        expect(resumedMidway.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['justice-1']);

        const forceOne = afterForceOne.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'force-1');
        const forceFrame = afterForceOne.finalState.sys.resolution?.frames.find(frame => frame.id === forceOne?.instanceId);
        const forceCounter = afterForceOne.finalState.sys.resolution?.frames.find(frame =>
            frame.kind === 'smashup-action-counter' && (frame.metadata?.pending as any)?.cardUid === 'force-1');
        const originalAction = afterForceOne.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'justice-1');
        const originalWindow = afterForceOne.finalState.sys.resolution?.frames.find(frame =>
            frame.kind === 'smashup-action-counter' && (frame.metadata?.pending as any)?.cardUid === 'justice-1');
        expect(originalWindow?.parentFrameId).toBe(originalAction?.instanceId);
        expect(forceFrame?.kind).toBe('smashup-action-resolution');
        expect(forceCounter?.parentFrameId).toBe(forceFrame?.id);

        expect(afterForceOne.finalState.sys.resolution?.frames.filter(frame => frame.kind === 'smashup-action-counter')).toHaveLength(2);
        expect((secondCounterPrompt.continuationContext as any).stack).toBeUndefined();
        const counterView = createSmashUpEventSystem().playerView!(afterForceOne.finalState, '2');
        expect(counterView.resolution?.frames.filter(frame => frame.kind === 'smashup-action-counter' && frame.metadata)).toHaveLength(2);
        const unrelated = JSON.parse(JSON.stringify(afterForceOne.finalState));
        const unrelatedPrompt = getFirstPrompt(unrelated);
        unrelatedPrompt.playerId = '2';
        unrelatedPrompt.resolutionFrameId = 'independent-frame';
        unrelated.sys.resolution.frames.push({ id: 'independent-frame', kind: 'independent', ordering: 'explicit', status: 'running' });
        const unrelatedView = createSmashUpEventSystem().playerView!(unrelated, '2');
        expect(unrelatedView.resolution?.frames.filter(frame => frame.kind === 'smashup-action-counter' && frame.metadata)).toHaveLength(0);
        const restored = JSON.parse(JSON.stringify(afterForceOne.finalState));
        const resolved = respondToPrompt(restored, forceTwoOption.id, '2', fixedRandom as any);
        const nestedLegacy = JSON.parse(JSON.stringify(afterForceOne.finalState));
        const oldStack = nestedLegacy.sys.resolution.frames
            .filter((frame: any) => frame.kind === 'smashup-action-counter')
            .map((frame: any) => frame.metadata.pending);
        nestedLegacy.sys.resolution = { activeFrameId: 'existing-parent', frames: [{
            id: 'existing-parent', kind: 'existing-parent', ordering: 'explicit', status: 'running',
        }] };
        const nestedLegacyPrompt = getFirstPrompt(nestedLegacy);
        nestedLegacyPrompt.resolutionFrameId = undefined;
        getPromptHandlerData(nestedLegacyPrompt).continuationContext = { stack: oldStack };
        const migratedNested = respondToPrompt(nestedLegacy, forceTwoOption.id, '2', fixedRandom as any);
        expect(migratedNested.success, migratedNested.error).toBe(true);
        expect(migratedNested.finalState.sys.resolution?.frames.some(frame => frame.id === 'existing-parent')).toBe(true);
        expect(migratedNested.finalState.sys.resolution?.frames.some(frame => frame.kind === 'smashup-action-counter')).toBe(false);
        const dragon = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'dragon-1')!;

        expect(getEffectivePower(resolved.finalState.core, dragon, 0)).toBe(7);
        expect(resolved.finalState.sys.resolution?.frames ?? []).toEqual([]);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['justice-1']);
        expect(resolved.finalState.core.players['1'].discard.map((card) => card.uid)).toEqual(['force-1']);
        expect(resolved.finalState.core.players['2'].discard.map((card) => card.uid)).toEqual(['force-2']);
        const replayed = replayMatchStateEvents(SmashUpDomain, state,
            [...played.events, ...afterForceOne.events, ...resolved.events] as any);
        expect(replayed.core.players['0'].discard.map(card => card.uid)).toEqual(['justice-1']);
        expect(replayed.core.players['1'].discard.map(card => card.uid)).toEqual(['force-1']);
        expect(replayed.core.players['2'].discard.map(card => card.uid)).toEqual(['force-2']);
        expect(replayed.sys.resolution?.frames ?? []).toEqual([]);
        expect(replayed.sys.interaction?.current).toBeUndefined();
    });

    it('多人反制窗口中首位玩家让过后，事件回放恢复下一位响应者', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('justice', 'superheroes_justice_friends', 'action', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('force-1', 'geeks_force_of_wil', 'action', '1')] }),
                '2': makePlayer('2', { hand: [makeCard('force-2', 'geeks_force_of_wil', 'action', '2')] }),
            },
            turnOrder: ['0', '1', '2'], bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'justice' } });
        const first = getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        expect(first.playerId).toBe('1');
        const passed = respondToPrompt(played.finalState, 'pass', '1', fixedRandom as any);
        expect(passed.success, passed.error).toBe(true);
        expect(getSimpleChoicePrompt(passed.finalState, 'smashup_action_counter_choose').playerId).toBe('2');
        const replayed = replayMatchStateEvents(SmashUpDomain, state, [...played.events, ...passed.events] as any);
        const replayPrompt = getSimpleChoicePrompt(replayed, 'smashup_action_counter_choose');
        expect(replayPrompt.playerId).toBe('2');
        const option = replayPrompt.options.find((entry: any) => entry.value?.cardUid === 'force-2');
        expect(option).toBeTruthy();
        const restored = respondToPrompt(JSON.parse(JSON.stringify(replayed)), option.id, '2', fixedRandom as any);
        expect(restored.success, restored.error).toBe(true);
        const counterResponse = getSimpleChoicePrompt(restored.finalState, 'smashup_action_counter_choose');
        expect(counterResponse.playerId).toBe('1');
        const settled = respondToPrompt(restored.finalState, 'pass', '1', fixedRandom as any);
        expect(settled.success, settled.error).toBe(true);
        expect(settled.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['justice']);
        expect(settled.finalState.core.players['2'].discard.map(card => card.uid)).toEqual(['force-2']);
    });

    it('规则咬定者可以把基地上的持续行动移到另一基地，并保留原控制者语义', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('lawyer-1', 'geeks_rules_lawyer', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase({
                    defId: 'base_a',
                    minions: [makeMinion('minion-a', 'geeks_fan', '1', 2)],
                    ongoingActions: [{
                        uid: 'lands-1',
                        defId: 'dragons_dragon_lands',
                        ownerId: '0',
                        talentUsed: true,
                        metadata: { sourceControllerId: '1' },
                    } as any],
                }),
                makeBase('base_b', [
                    makeMinion('minion-b', 'geeks_fan', '1', 2),
                ]),
            ],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'lawyer-1' },
        });

        const actionPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_rules_lawyer_action');
        expect(actionPrompt.targetType).toBe('ongoing');
        const movedAction = actionPrompt.options.find((option: any) => option.value?.cardUid === 'lands-1');
        expect(movedAction).toBeTruthy();

        const afterActionChoice = respondToPrompt(played.finalState, movedAction.id, '0', fixedRandom as any);
        const basePrompt = getSimpleChoicePrompt(afterActionChoice.finalState, 'geeks_rules_lawyer_target_base');
        const baseOption = basePrompt.options.find((option: any) => option.value?.baseIndex === 1);
        expect(baseOption).toBeTruthy();

        const resolved = respondToPrompt(afterActionChoice.finalState, baseOption.id, '0', fixedRandom as any);
        expect(getEffectivePower(resolved.finalState.core, resolved.finalState.core.bases[0].minions[0], 0)).toBe(2);
        expect(getEffectivePower(resolved.finalState.core, resolved.finalState.core.bases[1].minions[0], 1)).toBe(3);
        expect(resolved.finalState.core.bases[0].ongoingActions).toHaveLength(0);
        expect(resolved.finalState.core.bases[1].ongoingActions.map((action) => action.uid)).toEqual(['lands-1']);
        expect((resolved.finalState.core.bases[1].ongoingActions[0] as any).metadata?.sourceControllerId).toBe('1');
        expect(resolved.finalState.core.bases[1].ongoingActions[0].talentUsed).toBe(true);
    });

    it('规则咬定者可以把附着在随从上的行动移到另一随从，且效果跟着转移', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('lawyer-1', 'geeks_rules_lawyer', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [
                makeMinion('host-a', 'geeks_fan', '0', 2, {
                    attachedActions: [{ uid: 'expand-1', defId: 'superheroes_expanded_power', ownerId: '0', talentUsed: true } as any],
                }),
                makeMinion('host-b', 'wizard_apprentice', '0', 2),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'lawyer-1' },
        });

        const actionPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_rules_lawyer_action');
        expect(actionPrompt.targetType).toBe('ongoing');
        const movedAction = actionPrompt.options.find((option: any) => option.value?.cardUid === 'expand-1');
        expect(movedAction).toBeTruthy();

        const afterActionChoice = respondToPrompt(played.finalState, movedAction.id, '0', fixedRandom as any);
        const minionPrompt = getSimpleChoicePrompt(afterActionChoice.finalState, 'geeks_rules_lawyer_target_minion');
        const hostBOption = minionPrompt.options.find((option: any) => option.value?.minionUid === 'host-b' || option.value?.uid === 'host-b');
        expect(hostBOption).toBeTruthy();

        const resolved = respondToPrompt(afterActionChoice.finalState, hostBOption.id, '0', fixedRandom as any);
        const hostA = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'host-a')!;
        const hostB = resolved.finalState.core.bases[0].minions.find((minion) => minion.uid === 'host-b')!;

        expect(getEffectivePower(resolved.finalState.core, hostA, 0)).toBe(2);
        expect(getEffectivePower(resolved.finalState.core, hostB, 0)).toBe(3);
        expect(hostA.attachedActions).toHaveLength(0);
        expect(hostB.attachedActions.map((action) => action.uid)).toEqual(['expand-1']);
        expect(hostB.attachedActions[0].talentUsed).toBe(true);
    });

    it('游戏专家只会阻止其他玩家的能力影响，不会阻止其他玩家的行动牌影响', () => {
        const core = makeState({
            bases: [makeBase('base_a', [
                makeMinion('guru-1', 'geeks_game_guru', '0', 3),
            ])],
        });
        const guru = core.bases[0].minions[0];

        expect(isMinionProtected(core, guru, 0, '1', 'affect', { sourceKind: 'nonAction' })).toBe(true);
        expect(isMinionProtected(core, guru, 0, '1', 'affect', { sourceKind: 'action' })).toBe(false);

        const abilityTargets = buildMinionTargetOptions([{
            uid: guru.uid,
            defId: guru.defId,
            baseIndex: 0,
            label: '游戏专家',
        }], {
            state: core,
            sourcePlayerId: '1',
            sourceKind: 'nonAction',
            effectType: 'affect',
        });
        const actionTargets = buildMinionTargetOptions([{
            uid: guru.uid,
            defId: guru.defId,
            baseIndex: 0,
            label: '游戏专家',
        }], {
            state: core,
            sourcePlayerId: '1',
            sourceKind: 'action',
            effectType: 'affect',
        });

        expect(abilityTargets).toHaveLength(0);
        expect(actionTargets).toHaveLength(1);
    });

    it('角色扮演在你获得 VP 后会给出可选打出提示，打出后额外获得 1 VP 并进入弃牌堆', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('cosplay-1', 'geeks_cosplay', 'action', '0')],
                    vp: 0,
                }),
                '1': makePlayer('1'),
            },
        });
        const matchState = makeMatchState(core);
        const result = postProcessSystemEvents(core, [{
            type: SU_EVENTS.VP_AWARDED,
            payload: {
                playerId: '0',
                amount: 2,
                reason: 'test_vp',
            },
            timestamp: 1000,
        } as any], fixedRandom as any, matchState);

        const reactionPrompt = getReactionPrompt(result.matchState!);
        const reactionOption = getReactionPromptOptionBySourceDefId(result.matchState!, reactionPrompt, 'geeks_cosplay');
        const reactionResolved = respondToPrompt(result.matchState!, reactionOption.id, '0', fixedRandom as any);

        const prompt = getSimpleChoicePrompt(reactionResolved.finalState, 'geeks_cosplay');
        const playOption = prompt.options.find((option: any) => option.value?.cardUid === 'cosplay-1');
        expect(playOption).toBeTruthy();

        const resolved = respondToPrompt(reactionResolved.finalState, playOption.id, '0', fixedRandom as any);
        const actionEvents = resolved.events.filter((event: any) => event.type === SU_EVENTS.ACTION_PLAYED);
        const vpEvents = resolved.events.filter((event: any) => event.type === SU_EVENTS.VP_AWARDED);
        expect(actionEvents).toHaveLength(1);
        expect(vpEvents).toHaveLength(1);
        expect(vpEvents[0].payload.amount).toBe(1);
        expect(vpEvents[0].payload.reason).toBe('geeks_cosplay');
        expect(resolved.finalState.core.players['0'].vp).toBe(3);
        expect(resolved.finalState.core.players['0'].hand).toHaveLength(0);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toContain('cosplay-1');
    });

    it('角色扮演会响应基地计分获得的 VP', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('cosplay-1', 'geeks_cosplay', 'action', '0')],
                    vp: 0,
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [])],
        });
        const matchState = makeMatchState(core);
        const result = postProcessSystemEvents(core, [{
            type: SU_EVENTS.BASE_SCORED,
            payload: {
                baseIndex: 0,
                baseDefId: 'base_a',
                rankings: [{ playerId: '0', power: 5, vp: 2 }],
            },
            timestamp: 1000,
        } as any], fixedRandom as any, matchState);

        const reactionPrompt = getReactionPrompt(result.matchState!);
        const reactionOption = getReactionPromptOptionBySourceDefId(result.matchState!, reactionPrompt, 'geeks_cosplay');
        const reactionResolved = respondToPrompt(result.matchState!, reactionOption.id, '0', fixedRandom as any);
        const prompt = getSimpleChoicePrompt(reactionResolved.finalState, 'geeks_cosplay');
        const resolved = respondToPrompt(reactionResolved.finalState, getPromptOptions(prompt)[0].id, '0', fixedRandom as any);

        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.VP_AWARDED,
            payload: expect.objectContaining({ playerId: '0', amount: 1, reason: 'geeks_cosplay' }),
        }));
        expect(resolved.finalState.core.players['0'].vp).toBe(3);
    });

    it('角色扮演在你获得 VP 后可以选择跳过，跳过后不会额外加分且仍留在手里', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('cosplay-1', 'geeks_cosplay', 'action', '0')],
                    vp: 0,
                }),
                '1': makePlayer('1'),
            },
        });
        const matchState = makeMatchState(core);
        const result = postProcessSystemEvents(core, [{
            type: SU_EVENTS.VP_AWARDED,
            payload: {
                playerId: '0',
                amount: 1,
                reason: 'test_vp',
            },
            timestamp: 1000,
        } as any], fixedRandom as any, matchState);

        const reactionPrompt = getReactionPrompt(result.matchState!);
        const reactionOption = getReactionPromptOptionBySourceDefId(result.matchState!, reactionPrompt, 'geeks_cosplay');
        const reactionResolved = respondToPrompt(result.matchState!, reactionOption.id, '0', fixedRandom as any);

        const resolved = respondToPrompt(reactionResolved.finalState, 'skip', '0', fixedRandom as any);
        expect(resolved.finalState.core.players['0'].vp).toBe(1);
        expect(resolved.finalState.core.players['0'].hand.map((card) => card.uid)).toContain('cosplay-1');
        expect(resolved.finalState.core.players['0'].discard).toHaveLength(0);
    });

    it('展会会让这里其他同派系随从本回合 +1 力量，不影响不同派系和刚打出的随从', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('fan-1', 'geeks_fan', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [
                makeBase('base_the_con', [
                    makeMinion('guru-1', 'geeks_game_guru', '0', 3),
                    makeMinion('wil-1', 'geeks_wil_wheaton', '1', 4),
                    makeMinion('alien-1', 'alien_invader', '1', 3),
                ]),
            ],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_MINION,
            playerId: '0',
            payload: { cardUid: 'fan-1', baseIndex: 0 },
        });

        expect(played.success).toBe(true);
        const base = played.finalState.core.bases[0];
        const guru = base.minions.find((minion) => minion.uid === 'guru-1')!;
        const wil = base.minions.find((minion) => minion.uid === 'wil-1')!;
        const alien = base.minions.find((minion) => minion.uid === 'alien-1')!;
        const fan = base.minions.find((minion) => minion.uid === 'fan-1')!;

        expect(getEffectivePower(played.finalState.core, guru, 0)).toBe(4);
        expect(getEffectivePower(played.finalState.core, wil, 0)).toBe(5);
        expect(getEffectivePower(played.finalState.core, alien, 0)).toBe(3);
        expect(getEffectivePower(played.finalState.core, fan, 0)).toBe(2);
    });

    it('桌游桌在计分后会让冠军抽 3 张牌，再从更新后的手牌中选择 2 张弃掉', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('hand-0', 'wizard_zap', 'action', '0')],
                    deck: [
                        makeCard('deck-1', 'pirate_first_mate', 'minion', '0'),
                        makeCard('deck-2', 'alien_invader', 'minion', '0'),
                        makeCard('deck-3', 'sharks_mako', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_tabletop', [])],
        });

        const triggered = triggerBaseAbilityWithMS('base_tabletop', 'afterScoring', {
            state: core,
            baseIndex: 0,
            baseDefId: 'base_tabletop',
            playerId: '0',
            rankings: [{ playerId: '0', power: 10, vp: 4 }],
            random: fixedRandom as any,
            now: 1000,
        });

        const afterDrawState = resumeTableTopAfterDraw(triggered, core);

        const prompt = getSimpleChoicePrompt(afterDrawState, 'base_tabletop');
        const liveOptions = getPromptOptionsGenerator(prompt)?.(afterDrawState, prompt.data) ?? [];
        const optionUids = liveOptions
            .map((option) => option.value?.cardUid)
            .filter(Boolean);
        expect(optionUids).toEqual(expect.arrayContaining(['hand-0', 'deck-1', 'deck-2', 'deck-3']));

        const handOption = liveOptions.find((option) => option.value?.cardUid === 'hand-0');
        const deckOption = liveOptions.find((option) => option.value?.cardUid === 'deck-2');
        expect(handOption).toBeTruthy();
        expect(deckOption).toBeTruthy();

        const resolved = respondToPromptOptions(afterDrawState, [handOption!.id, deckOption!.id], '0', fixedRandom as any);

        expect(resolved.success).toBe(true);
        expect(resolved.finalState.core.players['0'].hand.map((card) => card.uid).sort()).toEqual(['deck-1', 'deck-3']);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid).sort()).toEqual(['deck-2', 'hand-0']);
    });

    it('桌游桌抽牌被南瓜灯改投弃牌时，只要求弃掉实际手牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('existing', 'wizard_zap', 'action', '0')],
                    deck: [makeCard('drawn', 'pirate_first_mate', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_tabletop', [makeMinion('host', 'nightmare_before_christmas_sally', '0', 3, {
                attachedActions: [{ uid: 'jack', defId: 'nightmare_before_christmas_jack_o_lantern_in_the_box', ownerId: '1' }],
            })])],
        });
        const triggered = triggerBaseAbilityWithMS('base_tabletop', 'afterScoring', {
            state: core, baseIndex: 0, baseDefId: 'base_tabletop', playerId: '0',
            rankings: [{ playerId: '0', power: 10, vp: 4 }], random: fixedRandom as any, now: 1000,
        });
        const committedEvents = triggered.events.map(event => interceptEvent(core, event as any) ?? event);
        const afterDrawState = resumeTableTopAfterDraw(triggered, core, committedEvents);
        expect(afterDrawState.core.players['0'].hand.map(card => card.uid)).toEqual(['existing']);
        const prompt = getSimpleChoicePrompt(afterDrawState, 'base_tabletop');
        expect(getPromptMulti(prompt)).toEqual({ min: 1, max: 1 });
        const options = getPromptOptionsGenerator(prompt)?.(afterDrawState, prompt.data) ?? [];
        const resolved = respondToPromptOptions(afterDrawState, [options[0].id], '0', fixedRandom as any);
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['0'].discard.map(card => card.uid).sort()).toEqual(['drawn', 'existing']);
    });

    it('桌游桌抽牌被改投弃牌且没有原手牌时不创建弃牌选择', () => {
        const core = makeState({
            players: { '0': makePlayer('0', { deck: [makeCard('drawn', 'wizard_zap', 'action', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_tabletop', [makeMinion('host', 'nightmare_before_christmas_sally', '0', 3, {
                attachedActions: [{ uid: 'jack', defId: 'nightmare_before_christmas_jack_o_lantern_in_the_box', ownerId: '1' }],
            })])],
        });
        const triggered = triggerBaseAbilityWithMS('base_tabletop', 'afterScoring', {
            state: core, baseIndex: 0, baseDefId: 'base_tabletop', playerId: '0',
            rankings: [{ playerId: '0', power: 10, vp: 4 }], random: fixedRandom as any, now: 1000,
        });
        const committed = triggered.events.map(event => interceptEvent(core, event as any) ?? event);
        const afterDraw = resumeTableTopAfterDraw(triggered, core, committed);
        expect(afterDraw.core.players['0'].discard.map(card => card.uid)).toEqual(['drawn']);
        expect(getPromptsBySourceId(afterDraw, 'base_tabletop')).toHaveLength(0);
    });

    it('真实计分流程中桌游桌按南瓜灯替代后的手牌数要求弃牌', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('existing', 'wizard_zap', 'action', '0')],
                    deck: [makeCard('drawn', 'pirate_first_mate', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_tabletop', [makeMinion('winner', 'wizard_neophyte', '0', 30)]),
                makeBase('base_a', [makeMinion('host', 'nightmare_before_christmas_sally', '0', 3, {
                    attachedActions: [{ uid: 'jack', defId: 'nightmare_before_christmas_jack_o_lantern_in_the_box', ownerId: '1' }],
                })])],
        });
        const scored = runCommand(makeMatchState(core), { type: 'ADVANCE_PHASE', playerId: '0', payload: undefined } as any, fixedRandom as any);
        expect(scored.success, scored.error).toBe(true);
        const prompt = getSimpleChoicePrompt(scored.finalState, 'base_tabletop');
        expect(getPromptMulti(prompt)).toEqual({ min: 1, max: 1 });
        expect(scored.finalState.core.players['0'].discard.map(card => card.uid)).toContain('drawn');
        const options = getPromptOptionsGenerator(prompt)?.(scored.finalState, prompt.data) ?? [];
        const resolved = respondToPromptOptions(scored.finalState, [options[0].id], '0', fixedRandom as any);
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.CARDS_DISCARDED,
            payload: expect.objectContaining({ playerId: '0', cardUids: ['existing'] }),
        }));
    });

    it('桌游桌在抽牌后只有 1 张手牌时也必须由玩家选择弃牌，不能自动弃掉', () => {
        const core = makeState({
            players: {
                '0': makePlayer('0', {
                    deck: [makeCard('deck-1', 'pirate_first_mate', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_tabletop', [])],
        });

        const triggered = triggerBaseAbilityWithMS('base_tabletop', 'afterScoring', {
            state: core,
            baseIndex: 0,
            baseDefId: 'base_tabletop',
            playerId: '0',
            rankings: [{ playerId: '0', power: 10, vp: 4 }],
            random: fixedRandom as any,
            now: 1000,
        });

        const afterDrawState = resumeTableTopAfterDraw(triggered, core);
        const prompt = getSimpleChoicePrompt(afterDrawState, 'base_tabletop');
        const liveOptions = getPromptOptionsGenerator(prompt)?.(afterDrawState, prompt.data) ?? [];
        expect(liveOptions.map((option) => option.value?.cardUid)).toEqual(['deck-1']);
        expect(getPromptMulti(prompt)).toEqual({ min: 1, max: 1 });

        const resolved = respondToPromptOptions(afterDrawState, [liveOptions[0].id], '0', fixedRandom as any);
        expect(resolved.success).toBe(true);
        expect(resolved.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual([]);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['deck-1']);
    });

    it('嘲讽会按顺序处理多个对手，并分别执行所选效果', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('griefer-1', 'geeks_griefer', 'action', '0')],
                }),
                '1': makePlayer('1', {
                    hand: [
                        makeCard('p1-hand-a', 'wizard_zap', 'action', '1'),
                        makeCard('p1-hand-b', 'pirate_broadside', 'action', '1'),
                    ],
                    discard: [makeCard('p1-discard-1', 'alien_invader', 'minion', '1')],
                }),
                '2': makePlayer('2', {
                    hand: [makeCard('p2-hand-a', 'wizard_zap', 'action', '2')],
                    deck: [makeCard('p2-deck-1', 'pirate_first_mate', 'minion', '2')],
                    discard: [makeCard('p2-discard-1', 'alien_invader', 'minion', '2')],
                }),
            },
            turnOrder: ['0', '1', '2'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'griefer-1' },
        });

        const firstPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_griefer');
        expect(getPromptTitle(firstPrompt)).toContain('玩家二');
        const firstDiscardOption = firstPrompt.options.find((option: any) => option.value?.mode === 'discard');
        expect(firstDiscardOption).toBeTruthy();

        const afterFirstResolve = respondToPrompt(played.finalState, firstDiscardOption.id, '0', fixedRandom as any);
        expect(afterFirstResolve.finalState.core.players['1'].hand.map((card) => card.uid)).toEqual(['p1-hand-a']);
        expect(afterFirstResolve.finalState.core.players['1'].discard.map((card) => card.uid).sort()).toEqual(['p1-discard-1', 'p1-hand-b']);

        const secondPrompt = getSimpleChoicePrompt(afterFirstResolve.finalState, 'geeks_griefer');
        expect(getPromptTitle(secondPrompt)).toContain('玩家三');
        const secondShuffleOption = secondPrompt.options.find((option: any) => option.value?.mode === 'shuffle');
        expect(secondShuffleOption).toBeTruthy();

        const resolved = respondToPrompt(afterFirstResolve.finalState, secondShuffleOption.id, '0', fixedRandom as any);
        expect(resolved.finalState.core.players['2'].deck.map((card) => card.uid)).toEqual(['p2-deck-1', 'p2-discard-1']);
        expect(resolved.finalState.core.players['2'].discard).toHaveLength(0);
    });

    it('嘲讽在只有“消灭一个自己的随从”可用时，会直接进入目标选择并按目标玩家自己的身份消灭', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('griefer-1', 'geeks_griefer', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [
                makeMinion('awesome-1', 'superheroes_awesome_guy', '1', 5),
                makeMinion('fan-1', 'geeks_fan', '1', 2),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'griefer-1' },
        });

        const destroyPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_griefer_destroy');
        const fanOption = destroyPrompt.options.find((option: any) => option.value?.minionUid === 'fan-1' || option.value?.uid === 'fan-1');
        expect(fanOption).toBeTruthy();

        const resolved = respondToPrompt(played.finalState, fanOption.id, '0', fixedRandom as any);
        const destroyEvent = resolved.events.find((event: any) => event.type === SU_EVENTS.MINION_DESTROYED);

        expect(destroyEvent?.payload?.destroyerId).toBe('1');
        expect(resolved.finalState.core.bases[0].minions.map((minion) => minion.uid)).toEqual(['awesome-1']);
        expect(resolved.finalState.core.players['1'].discard.map((card) => card.uid)).toContain('fan-1');
    });

    it('嘲讽只有一个可消灭随从时也必须先保留目标选择', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('griefer-1', 'geeks_griefer', 'action', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [
                makeMinion('only-target', 'geeks_fan', '1', 2),
            ])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'griefer-1' },
        });

        expect(played.events.some((event: any) => event.type === SU_EVENTS.MINION_DESTROYED)).toBe(false);
        const destroyPrompt = getSimpleChoicePrompt(played.finalState, 'geeks_griefer_destroy');
        expect(destroyPrompt.autoResolveIfSingle).toBe(false);
        const targetOption = destroyPrompt.options.find((option: any) =>
            option.value?.minionUid === 'only-target' || option.value?.uid === 'only-target');
        expect(targetOption).toBeTruthy();

        const resolved = respondToPrompt(played.finalState, targetOption.id, '0', fixedRandom as any);
        expect(resolved.events).toContainEqual(expect.objectContaining({
            type: SU_EVENTS.MINION_DESTROYED,
            payload: expect.objectContaining({ minionUid: 'only-target', destroyerId: '1' }),
        }));
    });

    it('嘲讽会跳过没有任何合法效果的对手，直接处理下一位', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('griefer-1', 'geeks_griefer', 'action', '0')],
                }),
                '1': makePlayer('1'),
                '2': makePlayer('2', {
                    hand: [makeCard('p2-hand-a', 'wizard_zap', 'action', '2')],
                    discard: [makeCard('p2-discard-1', 'alien_invader', 'minion', '2')],
                }),
            },
            turnOrder: ['0', '1', '2'],
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'griefer-1' },
        });

        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_griefer');
        expect(getPromptTitle(prompt)).toContain('玩家三');
    });

    it('Mulligan 选择全部加入手牌时，会拿走顶五张并把其余手牌洗回牌库', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('mulligan-1', 'geeks_mulligan', 'action', '0'),
                        makeCard('hand-a', 'wizard_zap', 'action', '0'),
                        makeCard('hand-b', 'alien_invader', 'minion', '0'),
                    ],
                    deck: [
                        makeCard('top-1', 'pirate_first_mate', 'minion', '0'),
                        makeCard('top-2', 'pirate_broadside', 'action', '0'),
                        makeCard('top-3', 'geeks_fan', 'minion', '0'),
                        makeCard('top-4', 'wizard_summon', 'action', '0'),
                        makeCard('top-5', 'superheroes_sidekick', 'minion', '0'),
                        makeCard('rest-1', 'sharks_mako', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'mulligan-1' },
        });

        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_mulligan');
        expect(prompt.titleKey).toBe('ui.geeks_mulligan_title');
        expect(prompt.titleParams).toEqual({ count: 5 });

        const resolved = respondToPrompt(played.finalState, 'draw', '0', fixedRandom as any);
        expect(resolved.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual([
            'top-1',
            'top-2',
            'top-3',
            'top-4',
            'top-5',
        ]);
        expect(resolved.finalState.core.players['0'].deck.map((card) => card.uid)).toEqual([
            'rest-1',
            'hand-a',
            'hand-b',
        ]);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toContain('mulligan-1');
    });

    it('Mulligan 选择保持原样时，不会改动顶牌顺序或当前手牌', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('mulligan-1', 'geeks_mulligan', 'action', '0'),
                        makeCard('hand-a', 'wizard_zap', 'action', '0'),
                    ],
                    deck: [
                        makeCard('top-1', 'pirate_first_mate', 'minion', '0'),
                        makeCard('top-2', 'pirate_broadside', 'action', '0'),
                        makeCard('top-3', 'geeks_fan', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'mulligan-1' },
        });

        const resolved = respondToPrompt(played.finalState, 'keep', '0', fixedRandom as any);
        expect(resolved.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual(['hand-a']);
        expect(resolved.finalState.core.players['0'].deck.map((card) => card.uid)).toEqual(['top-1', 'top-2', 'top-3']);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toContain('mulligan-1');
    });

    it('Mulligan 在牌库不足 5 张时会先把弃牌堆洗回牌库，再查看并拿走补足后的顶五张', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 0,
            players: {
                '0': makePlayer('0', {
                    hand: [
                        makeCard('mulligan-1', 'geeks_mulligan', 'action', '0'),
                        makeCard('hand-a', 'wizard_zap', 'action', '0'),
                    ],
                    deck: [
                        makeCard('deck-1', 'pirate_first_mate', 'minion', '0'),
                        makeCard('deck-2', 'pirate_broadside', 'action', '0'),
                    ],
                    discard: [
                        makeCard('discard-1', 'geeks_fan', 'minion', '0'),
                        makeCard('discard-2', 'wizard_summon', 'action', '0'),
                        makeCard('discard-3', 'superheroes_sidekick', 'minion', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [])],
        }));

        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'mulligan-1' },
        });

        const prompt = getSimpleChoicePrompt(played.finalState, 'geeks_mulligan');
        expect(prompt.titleKey).toBe('ui.geeks_mulligan_title');
        expect(prompt.titleParams).toEqual({ count: 5 });

        const resolved = respondToPrompt(played.finalState, 'draw', '0', fixedRandom as any);
        expect(resolved.finalState.core.players['0'].hand.map((card) => card.uid)).toEqual([
            'deck-1',
            'deck-2',
            'discard-1',
            'discard-2',
            'discard-3',
        ]);
        expect(resolved.finalState.core.players['0'].deck.map((card) => card.uid)).toEqual(['hand-a']);
        expect(resolved.finalState.core.players['0'].discard.map((card) => card.uid)).toEqual(['mulligan-1']);
    });
});
