import { beforeEach, describe, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { getSmashUpReactionSession } from '../../domain/reactionSession';
import { getFirstPrompt, getPromptHandlerData, getPromptOption, getPromptOptions, getSimpleChoicePrompt, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt, respondToPromptOption, respondToPromptOptions } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';
import { processAffectTriggers } from '../../domain/reducer';
import { isRulesStandardAction } from '../../domain/standardAction';
import { getCardDef } from '../../data/cards';
import { replayMatchStateEvents } from '../../../../engine/pipeline';
import { SmashUpDomain } from '../../domain';
import { readActionEffectOrigin, readActionResolutionOrigin } from '../../domain/actionEffectProvenance';

describe('火枪手行动结算时序', () => {
    beforeEach(() => {
        resetAbilityInit();
        initAllAbilities();
    });

    it('逆转在计分前夺控后须先完成摧毁选择，再结算年轻火枪手等响应和基地计分', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('rev', 'luchadors_reversal', 'action', '0')],
                    deck: ['a', 'b', 'c', 'd'].map(uid => makeCard(uid, 'luchadors_yellow_demon', 'minion', '0')),
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_ringside', [
                makeMinion('ally', 'luchadors_yellow_demon', '0', 9),
                makeMinion('target', 'musketeers_young_musketeer', '1', 12, { attachedActions: [
                    { uid: 'quick', defId: 'luchadors_quick_set_up', ownerId: '0' },
                    { uid: 'smart', defId: 'luchadors_smart_set_up', ownerId: '0' },
                    { uid: 'enemy', defId: 'musketeers_all_for_one', ownerId: '1' },
                ] }),
            ])],
            baseDeck: ['base_the_homeworld'],
        }));
        const advance = runCommand(state, { type: 'ADVANCE_PHASE', playerId: '0', payload: {} }, defaultTestRandom);
        expect(advance.success, advance.error).toBe(true);
        expect(getSmashUpReactionSession(advance.finalState)?.responseWindowType).toBe('meFirst');
        const played = respondToPromptOption(advance.finalState,
            option => option.value?.kind === 'play_action' && option.value?.cardUid === 'rev',
            '计分前从手牌响应逆转', '0', defaultTestRandom);
        expect(played.success, played.error).toBe(true);
        getSimpleChoicePrompt(played.finalState, 'luchadors_reversal_target');
        const selected = respondToPromptOption(played.finalState, option => option.value?.minionUid === 'target',
            '逆转选择年轻火枪手', '0', defaultTestRandom);
        expect(selected.success, selected.error).toBe(true);
        const choices = getPromptOptions(getSimpleChoicePrompt(selected.finalState, 'luchadors_reversal_destroy_actions'));
        const target = selected.finalState.core.bases[0].minions.find(m => m.uid === 'target')!;
        expect(target.controller).toBe('0');
        expect(target.tempPowerModifier ?? 0).toBe(0);
        const ids = choices.filter(o => ['quick', 'smart'].includes(o.value?.cardUid)).map(o => o.id);
        expect(ids).toHaveLength(2);
        expect(choices.some(o => o.value?.cardUid === 'enemy')).toBe(false);
        const result = respondToPromptOptions(selected.finalState, ids, '0', defaultTestRandom);
        expect(result.success, result.error).toBe(true);
        const boosts = result.events.filter(e => e.type === SU_EVENTS.TEMP_POWER_ADDED
            && e.payload.minionUid === 'target');
        expect(boosts).toMatchObject([{ payload: { reason: 'musketeers_young_musketeer', amount: 1 } }]);
        const scored = result.events.findIndex(e => e.type === SU_EVENTS.BASE_SCORED);
        expect(scored).toBeGreaterThan(result.events.indexOf(boosts[0]));
        const end = result.finalState;
        const idsToDiscard = ['quick', 'smart'];
        expect(end.core.players['0'].vp).toBe(4);
        expect(end.core.players['1'].vp).toBe(0);
        expect(end.core.players['0'].discard.map(c => c.uid).filter(uid => idsToDiscard.includes(uid))).toEqual(idsToDiscard);
        expect(end.core.bases.flatMap(base => base.minions.flatMap(m => m.attachedActions)).some(a => idsToDiscard.includes(a.uid))).toBe(false);
        expect(getSmashUpReactionSession(end)).toBeFalsy();
        expect(end.core.triggerQueue ?? []).toHaveLength(0);
        expect(getFirstPrompt(end)).toBeFalsy();
    });

    it('特殊时机不会让本不留场的行动失去标准行动身份', () => {
        expect(isRulesStandardAction(getCardDef('disco_dancers_i_will_survive'))).toBe(true);
        expect(isRulesStandardAction(getCardDef('musketeers_en_garde'))).toBe(true);
        expect(isRulesStandardAction(getCardDef('musketeers_all_for_one'))).toBe(false);
        expect(isRulesStandardAction(getCardDef('ancient_egyptians_tomb_trap'))).toBe(false);
    });

    it('达达尼昂因行动抽牌时，正在结算的行动不能提前进入弃牌堆并被洗回抽取', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('biding', 'musketeers_biding_time', 'action', '0')],
                    deck: [], discard: [],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('dartagnan', 'musketeers_dartagnan', '0', 4)])],
        }));
        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'biding', targetBaseIndex: 0, targetMinionUid: 'dartagnan' },
        });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('biding');
    });

    it('普通行动的领域事件回放能重建该行动的事务帧', () => {
        const initial = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('biding', 'musketeers_biding_time', 'action', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_a', [makeMinion('target', 'wizard_neophyte', '0', 2)])],
        }));
        const played = runCommand(initial, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
            payload: { cardUid: 'biding', targetBaseIndex: 0, targetMinionUid: 'target' } });
        expect(played.success, played.error).toBe(true);
        const playedIndex = played.events.findIndex(event => event.type === SU_EVENTS.ACTION_PLAYED);
        expect(playedIndex).toBeGreaterThanOrEqual(0);
        const replayed = replayMatchStateEvents(SmashUpDomain, initial, played.events.slice(0, playedIndex + 1) as any);
        const entry = replayed.core.resolvingActions?.find(item => item.card.uid === 'biding');
        expect(entry).toBeDefined();
        expect(replayed.sys.resolution?.frames.find(frame => frame.id === entry?.instanceId)?.kind).toBe('smashup-action-resolution');
        const completed = replayMatchStateEvents(SmashUpDomain, initial, played.events as any);
        expect(completed.core.resolvingActions?.some(item => item.card.uid === 'biding') ?? false).toBe(false);
        expect(completed.core.players['0'].discard.some(card => card.uid === 'biding')).toBe(true);
    });

    it('同步行动的正文完成事件在抽牌事件提交后产生', () => {
        const initial = makeMatchState(makeState({
            players: { '0': makePlayer('0', {
                hand: [makeCard('study', 'wizard_mystic_studies', 'action', '0')],
                deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')],
            }), '1': makePlayer('1') },
            bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(initial, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'study' } });
        expect(played.success, played.error).toBe(true);
        const instanceId = 'study:0:0:1';
        const drawIndex = played.events.findIndex(event => event.type === SU_EVENTS.CARDS_DRAWN);
        const bodyIndex = played.events.findIndex(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.instanceId === instanceId && event.payload.completed.includes('body'));
        expect(drawIndex).toBeGreaterThanOrEqual(0);
        expect(bodyIndex).toBeGreaterThan(drawIndex);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).toContain('draw');
        expect(played.finalState.sys.resolution?.frames.some(frame => frame.id === instanceId) ?? false).toBe(false);
        expect(played.finalState.core.players['0'].discard.some(card => card.uid === 'study')).toBe(true);
    });

    it('没有出牌能力的持续行动在附着后完成正文且可回放事务', () => {
        const initial = makeMatchState(makeState({
            players: { '0': makePlayer('0', {
                hand: [makeCard('moon', 'all_stars_full_moon_pod', 'action', '0')],
            }), '1': makePlayer('1') }, bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(initial, {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'moon', targetBaseIndex: 0 },
        });
        expect(played.success, played.error).toBe(true);
        const instanceId = 'moon:0:0:1';
        const attachIndex = played.events.findIndex(event => event.type === SU_EVENTS.ONGOING_ATTACHED);
        const bodyIndex = played.events.findIndex(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.instanceId === instanceId && event.payload.completed.includes('body'));
        expect(attachIndex).toBeGreaterThanOrEqual(0);
        expect(bodyIndex).toBeGreaterThan(attachIndex);
        const replayed = replayMatchStateEvents(SmashUpDomain, initial, played.events as any);
        expect(replayed.sys.resolution?.frames.some(frame => frame.id === instanceId) ?? false).toBe(false);
        expect(replayed.core.bases[0].ongoingActions.some(action => action.uid === 'moon')).toBe(true);
    });

    it('旧持续行动反制快照没有行动帧时仍可让过并附着', () => {
        const initial = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('moon', 'all_stars_full_moon_pod', 'action', '0')] }),
                '1': makePlayer('1', { hand: [makeCard('force', 'geeks_force_of_wil', 'action', '1')] }),
            }, bases: [makeBase('base_a', [])],
        }));
        const played = runCommand(initial, {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'moon', targetBaseIndex: 0 },
        });
        expect(played.success, played.error).toBe(true);
        getSimpleChoicePrompt(played.finalState, 'smashup_action_counter_choose');
        const snapshot = JSON.parse(JSON.stringify(played.finalState));
        const counter = snapshot.sys.resolution.frames.find((frame: any) => frame.kind === 'smashup-action-counter');
        snapshot.sys.resolution = undefined;
        const legacyPrompt = getFirstPrompt(snapshot);
        legacyPrompt.resolutionFrameId = undefined;
        getPromptHandlerData(legacyPrompt).continuationContext = { stack: [counter.metadata.pending] };
        const passed = respondToPrompt(snapshot, 'pass', '1', defaultTestRandom);
        expect(passed.success, passed.error).toBe(true);
        expect(passed.finalState.core.bases[0].ongoingActions?.some(card => card.uid === 'moon')).toBe(true);
    });

    it('行动结算中抽牌仍可洗回原有弃牌，但不能洗回正在结算的行动', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('biding', 'musketeers_biding_time', 'action', '0')],
                    deck: [], discard: [makeCard('old', 'wizard_neophyte', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('dartagnan', 'musketeers_dartagnan', '0', 4)])],
        }));
        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION, playerId: '0',
            payload: { cardUid: 'biding', targetBaseIndex: 0, targetMinionUid: 'dartagnan' },
        });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['old']);
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).toEqual(['biding']);
        expect(played.events.find(event => event.type === SU_EVENTS.DECK_RESHUFFLED)?.payload.deckUids).toEqual(['old']);
    });

    it('预备姿势先给予目标力量，再抽一张牌', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')],
                    deck: [makeCard('draw', 'sumo_wrestlers_rookie_sumo', 'minion', '0')],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('own', 'sumo_wrestlers_rookie_sumo', '0', 2)])],
        }));
        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'en-garde', targetBaseIndex: 0, targetMinionUid: 'own' },
        });
        expect(played.success, played.error).toBe(true);
        const powerIndex = played.events.findIndex(event => event.type === SU_EVENTS.TEMP_POWER_ADDED);
        const drawIndex = played.events.findIndex(event => event.type === SU_EVENTS.CARDS_DRAWN);
        expect(powerIndex).toBeGreaterThanOrEqual(0);
        expect(drawIndex).toBeGreaterThan(powerIndex);
    });

    it('预备姿势影响摇摆仙境的随从时，行动与基地分别抽一张', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')], deck: [
                    makeCard('draw-1', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
                    makeCard('draw-2', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_boogie_wonderland', [makeMinion('own', 'sumo_wrestlers_rookie_sumo', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'en-garde', targetBaseIndex: 0, targetMinionUid: 'own' } });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid).sort()).toEqual(['draw-1', 'draw-2']);
    });

    it('行动引发的基地触发和其抽牌保留同一行动实例来源', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')], deck: [
                    makeCard('draw-1', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
                    makeCard('draw-2', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_boogie_wonderland', [makeMinion('own', 'sumo_wrestlers_rookie_sumo', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'en-garde', targetBaseIndex: 0, targetMinionUid: 'own' } });
        expect(played.success, played.error).toBe(true);
        const draws = played.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN);
        expect(draws).toHaveLength(2);
        expect(readActionEffectOrigin(draws[0])?.cardUid).toBe('en-garde');
        expect(readActionResolutionOrigin(draws[1])).toEqual(readActionEffectOrigin(draws[0]));
        expect(readActionEffectOrigin(draws[1])).toBeUndefined();
    });

    it('行动影响随从后引发的触发保留该行动实例来源', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('biding', 'musketeers_biding_time', 'action', '0')],
                    deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_a', [makeMinion('dartagnan', 'musketeers_dartagnan', '0', 4)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: {
            cardUid: 'biding', targetBaseIndex: 0, targetMinionUid: 'dartagnan',
        } });
        expect(played.success, played.error).toBe(true);
        const actionEffect = played.events.find(event => event.type === SU_EVENTS.TEMP_POWER_ADDED);
        const draw = played.events.find(event => event.type === SU_EVENTS.CARDS_DRAWN);
        expect(readActionEffectOrigin(actionEffect)?.cardUid).toBe('biding');
        expect(readActionResolutionOrigin(draw)).toEqual(readActionEffectOrigin(actionEffect));
    });

    it('打出行动触发的基地效果保留该行动实例来源', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('biding', 'musketeers_biding_time', 'action', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_funky_town', [makeMinion('own', 'wizard_neophyte', '0', 2), makeMinion('copy', 'wizard_neophyte', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: {
            cardUid: 'biding', targetBaseIndex: 0, targetMinionUid: 'own',
        } });
        expect(played.success, played.error).toBe(true);
        const effect = played.events.find(event => event.type === SU_EVENTS.TEMP_POWER_ADDED);
        expect(readActionEffectOrigin(effect)?.cardUid).toBe('biding');
        const copied = respondToPromptOption(played.finalState, o => o.value?.minionUid === 'copy', '时髦镇复制', '0', defaultTestRandom);
        expect(copied.success, copied.error).toBe(true);
        const mirror = copied.events.find(e => e.type === SU_EVENTS.TEMP_POWER_ADDED && e.payload.minionUid === 'copy');
        expect(mirror).toBeDefined();
        expect(readActionResolutionOrigin(mirror)).toEqual(readActionEffectOrigin(effect));
    });

    it('行动触发的随从自身增力不算行动直接影响摇摆仙境', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('b', 'musketeers_biding_time', 'action', '0')],
                deck: [makeCard('d', 'wizard_neophyte', 'minion', '0')] }), '1': makePlayer('1') },
            bases: [
                makeBase('base_boogie_wonderland', [makeMinion('h', 'mythic_greeks_heracles', '0', 5)]),
                makeBase('base_a', [makeMinion('x', 'wizard_neophyte', '0', 2)]),
            ],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: {
            cardUid: 'b', targetBaseIndex: 1, targetMinionUid: 'x',
        } });
        expect(played.success, played.error).toBe(true);
        expect(played.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN)).toHaveLength(0);
        expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['d']);
    });

    it('行动弃牌引发的随从触发保留行动事务来源', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [
                makeCard('action', 'sumo_wrestlers_chikara_mizu', 'action', '0'),
                makeCard('fodder', 'sumo_wrestlers_grasp_the_belt', 'action', '0'),
            ] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_dohyo', [
                makeMinion('target', 'sumo_wrestlers_rookie_sumo', '0', 2),
                makeMinion('top', 'sumo_wrestlers_top_tier', '0', 4),
            ])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        expect(played.success, played.error).toBe(true);
        const target = respondToPromptOption(played.finalState, option => option.value?.minionUid === 'target', '目标', '0', defaultTestRandom);
        const mode = respondToPromptOption(target.finalState, option => option.value?.mode === 'discardPower4', '弃牌模式', '0', defaultTestRandom);
        const discarded = respondToPromptOption(mode.finalState, option => option.value?.cardUid === 'fodder', '选择弃牌', '0', defaultTestRandom);
        expect(discarded.success, discarded.error).toBe(true);
        const discard = discarded.events.find(event => event.type === SU_EVENTS.CARDS_DISCARDED);
        const counter = discarded.events.find(event => event.type === SU_EVENTS.POWER_COUNTER_ADDED && event.payload.minionUid === 'top');
        expect(discard).toBeDefined();
        expect(counter).toBeDefined();
        expect(readActionEffectOrigin(discard)?.cardUid).toBe('action');
        expect(readActionResolutionOrigin(counter)).toEqual(readActionEffectOrigin(discard));
        expect(readActionEffectOrigin(counter)).toBeUndefined();
    });

    it('行动产生的立即额外随从交互保留行动来源', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [
                makeCard('action', 'musketeers_to_battle', 'action', '0'),
                makeCard('extra', 'alien_invader', 'minion', '0'),
            ] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_golden_lily')],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        expect(played.success, played.error).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState);
        expect(prompt.options.some((option: any) => option.value?.cardUid === 'extra')).toBe(true);
        expect(readActionResolutionOrigin(getPromptHandlerData(getFirstPrompt(played.finalState)))?.cardUid).toBe('action');
        expect(readActionEffectOrigin(getPromptHandlerData(getFirstPrompt(played.finalState)))).toBeUndefined();
        const restored = JSON.parse(JSON.stringify(played.finalState));
        const chosen = respondToPromptOption(restored, option => option.value?.cardUid === 'extra', '选择额外随从', '0', defaultTestRandom);
        const placed = respondToPromptOption(chosen.finalState, option => option.value?.baseIndex === 0, '选择基地', '0', defaultTestRandom);
        expect(placed.success, placed.error).toBe(true);
        const minionPlayed = placed.events.find(event => event.type === SU_EVENTS.MINION_PLAYED && event.payload.cardUid === 'extra');
        expect(minionPlayed).toBeDefined();
        expect(readActionResolutionOrigin(minionPlayed)?.cardUid).toBe('action');
        expect(readActionEffectOrigin(minionPlayed)).toBeUndefined();
        const vp = placed.events.find(event => event.type === SU_EVENTS.VP_AWARDED && event.payload.reason === 'alien_invader');
        expect(vp).toBeDefined();
        expect(readActionResolutionOrigin(vp)?.cardUid).toBe('action');
        expect(readActionEffectOrigin(vp)).toBeUndefined();
    });

    it('摇摆仙境抽牌时不能把正在结算的预备姿势洗回手牌', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')], deck: [], discard: [] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_boogie_wonderland', [makeMinion('own', 'sumo_wrestlers_rookie_sumo', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'en-garde', targetBaseIndex: 0, targetMinionUid: 'own' } });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('en-garde');
        expect(played.finalState.core.players['0'].discard.map(card => card.uid)).toContain('en-garde');
    });

    it('预备姿势影响其他基地的随从时，摇摆仙境不额外抽牌', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')], deck: [
                makeCard('draw-1', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
                makeCard('draw-2', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
            ] }), '1': makePlayer('1') },
            bases: [makeBase('base_boogie_wonderland'), makeBase('base_the_jungle', [makeMinion('own', 'sumo_wrestlers_rookie_sumo', '0', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'en-garde', targetBaseIndex: 1, targetMinionUid: 'own' } });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1']);
    });

    it('预备姿势影响这里的对手随从时，摇摆仙境不额外抽牌', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0', { hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')], deck: [
                makeCard('draw-1', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
                makeCard('draw-2', 'sumo_wrestlers_rookie_sumo', 'minion', '0'),
            ] }), '1': makePlayer('1') },
            bases: [makeBase('base_boogie_wonderland', [makeMinion('opponent', 'sumo_wrestlers_rookie_sumo', '1', 2)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'en-garde', targetBaseIndex: 0, targetMinionUid: 'opponent' } });
        expect(played.success, played.error).toBe(true);
        expect(played.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1']);
    });

    it('一张行动影响摇摆仙境的两个己方随从时，基地只抽一次', () => {
        const state = makeMatchState(makeState({
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('spirit', 'sumo_wrestlers_fighting_spirit_prize', 'action', '0')],
                    deck: [1, 2, 3, 4].map(n => makeCard(`draw-${n}`, 'sumo_wrestlers_rookie_sumo', 'minion', '0')),
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_boogie_wonderland', [
                makeMinion('first', 'sumo_wrestlers_rookie_sumo', '0', 2),
                makeMinion('second', 'sumo_wrestlers_rookie_sumo', '0', 2),
            ])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'spirit' } });
        expect(played.success, played.error).toBe(true);
        const prompt = getSimpleChoicePrompt(played.finalState, 'sumo_wrestlers_fighting_spirit_prize');
        const ids = ['first', 'second'].map(uid => getPromptOption(prompt, option => option.value?.minionUid === uid, `选择 ${uid}`).id);
        const resolved = respondToPromptOptions(played.finalState, ids, '0');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2', 'draw-3']);
    });

    it('先前行动留下的延迟回手效果不会再次触发摇摆仙境', () => {
        const state = makeMatchState(makeState({
            players: { '0': makePlayer('0'), '1': makePlayer('1') },
            bases: [makeBase('base_boogie_wonderland', [makeMinion('target', 'truckers_good_buddy', '0', 2)])],
        }));
        const processed = processAffectTriggers([{
            type: SU_EVENTS.MINION_RETURNED,
            payload: {
                minionUid: 'target', minionDefId: 'truckers_good_buddy', fromBaseIndex: 0,
                toPlayerId: '0', reason: 'kung_fu_fighters_fast_as_lightning',
                sourcePlayerId: '0', sourceDefId: 'kung_fu_fighters_fast_as_lightning',
            },
            timestamp: 123,
        }], state, '0', defaultTestRandom, 123);
        expect(processed.events.filter(event => event.type === SU_EVENTS.TRIGGER_QUEUED)
            .flatMap(event => event.payload.triggers)
            .some(trigger => trigger.sourceDefId === 'base_boogie_wonderland')).toBe(false);
    });

    it('线上反馈 6b03a606：预备姿势在摇摆仙境配合多名舞娘触发时，仍能正常抽足两张牌', () => {
        const state = makeMatchState(makeState({
            turnOrder: ['0', '1'],
            currentPlayerIndex: 0,
            turnNumber: 2,
            players: {
                '0': makePlayer('0', {
                    hand: [makeCard('en-garde', 'musketeers_en_garde', 'action', '0')],
                    deck: [
                        makeCard('draw-1', 'musketeers_porthos', 'minion', '0'),
                        makeCard('draw-2', 'disco_dancers_stayin_alive', 'action', '0'),
                    ],
                }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_boogie_wonderland', [
                makeMinion('roller-a', 'disco_dancers_roller', '0', 2),
                makeMinion('diva', 'disco_dancers_diva', '0', 3),
                makeMinion('roller-b', 'disco_dancers_roller', '0', 2),
            ])],
        }));
        const played = runCommand(state, {
            type: SU_COMMANDS.PLAY_ACTION,
            playerId: '0',
            payload: { cardUid: 'en-garde', targetBaseIndex: 0, targetMinionUid: 'roller-b' },
        });
        expect(played.success, played.error).toBe(true);

        let cur = played.finalState;
        let guard = 0;
        while (guard < 12) {
            const prompt = getFirstPrompt(cur);
            if (!prompt) break;
            const options = getPromptOptions(prompt);
            const boogieFirst = options.find((opt: any) => opt.value?.triggerId?.includes('base_boogie_wonderland')) ?? options[0];
            const res = respondToPromptOption(cur, opt => opt.id === boogieFirst.id, '结算反应触发', '0', defaultTestRandom);
            expect(res.success, res.error).toBe(true);
            cur = res.finalState;
            guard += 1;
        }
        expect(getFirstPrompt(cur)).toBeUndefined();
        expect(cur.core.players['0'].hand.map(card => card.uid)).toEqual(['draw-1', 'draw-2']);
    });
});
