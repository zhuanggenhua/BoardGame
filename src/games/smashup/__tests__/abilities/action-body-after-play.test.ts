import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { makeBase, makeCard, makeMatchState, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('行动正文计算手牌数时，刚打出的牌已经离开手牌', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('square', 'all_stars_square_deal', 'action', '0')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_stadium')] }));
    const result = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'square' } });
    expect(result.success, result.error).toBe(true);
    expect(result.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw']);
    expect(result.finalState.core.players['0'].discard.filter(card => card.uid === 'square')).toHaveLength(1);
    expect(result.events.findIndex(event => event.type === SU_EVENTS.CARDS_DRAWN))
        .toBeGreaterThan(result.events.findIndex(event => event.type === SU_EVENTS.ACTION_PLAYED));
});

it('反制让过和 JSON 恢复后，正文同样基于出牌后的手牌计算', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('square', 'all_stars_square_deal', 'action', '0')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'square' } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.players['0'].hand).toHaveLength(0);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.pass, '让过', '1');
    expect(passed.success, passed.error).toBe(true);
    // 对手仍有一张反制牌，所以需抽到手牌数超过对手；牌库只有一张。
    expect(passed.finalState.core.players['0'].hand.map(card => card.uid)).toEqual(['draw']);
    expect(passed.finalState.core.players['0'].discard.filter(card => card.uid === 'square')).toHaveLength(1);
});

it('自身改放牌库底的行动在其他玩家触发完成前仍由事务持有', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('grandpa', 'huluwawa_release_my_grandpa', 'action', '0')],
            deck: [makeCard('bottom', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('dolly', 'sheep_hello_dolly', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'grandpa' } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'grandpa')?.finalDestination).toBe('deckBottom');
    expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['bottom']);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.kind === 'pass', '放弃多莉触发', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['bottom', 'grandpa']);
    expect(passed.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'grandpa') ?? false).toBe(false);
});

it('时间旅行先抽牌，其他玩家触发结束后才将原牌放到牌库底', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('walk', 'time_travelers_time_walk', 'action', '0')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0'), makeCard('bottom', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('dolly', 'sheep_hello_dolly', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'walk' } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'walk')?.finalDestination).toBe('deckBottom');
    expect(played.finalState.core.players['0'].deck).toHaveLength(0);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.kind === 'pass', '放弃多莉触发', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['walk']);
    expect(passed.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'walk') ?? false).toBe(false);
});

it('神灯无可检索目标时，在其他玩家触发结束后放到牌库底', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('lamp', 'aladdin_the_lamp', 'action', '0')],
            deck: [makeCard('bottom', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('dolly', 'sheep_hello_dolly', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'lamp' } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'lamp')?.finalDestination).toBe('deckBottom');
    expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['bottom']);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.kind === 'pass', '放弃多莉触发', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['bottom', 'lamp']);
});

it('冬季惊喜在其他玩家触发结束后才将原牌洗入牌库', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('winter', 'nightmare_before_christmas_winter_surprise', 'action', '0')],
            deck: [makeCard('deck', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('dolly', 'sheep_hello_dolly', 'action', '1')] }),
    }, bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'winter' } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'winter')?.finalDestination).toBe('shuffleDeck');
    expect(played.finalState.core.players['0'].deck.map(card => card.uid)).toEqual(['deck']);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.kind === 'pass', '放弃多莉触发', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.players['0'].deck.map(card => card.uid).sort()).toEqual(['deck', 'winter']);
    expect(passed.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'winter') ?? false).toBe(false);
});

it.each([
    ['munchkin_treasure_wishing_ring', 'treasureBottom'],
    ['munchkin_treasure_treasure_finder', 'treasureShuffle'],
] as const)('宝藏行动 %s 在触发结束后才回公共宝藏牌库', (defId, destination) => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('treasure', defId, 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('dolly', 'sheep_hello_dolly', 'action', '1')] }),
    }, treasureDeck: ['munchkin_treasure_dwarf_hireling', 'munchkin_treasure_crossbow'],
    bases: [makeBase('base_stadium')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'treasure' } });
    expect(played.success, played.error).toBe(true);
    expect(played.finalState.core.resolvingActions?.find(entry => entry.card.uid === 'treasure')?.finalDestination).toBe(destination);
    expect(played.finalState.core.treasureDeck).not.toContain(defId);
    const passed = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.kind === 'pass', '放弃多莉触发', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.treasureDeck?.filter(card => card === defId)).toHaveLength(1);
    expect(passed.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'treasure') ?? false).toBe(false);
});
