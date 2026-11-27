import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { buildActionPlayedEvent } from '../../domain/actionPlayEvent';
import { reduce } from '../../domain/reduce';
import { expectNoPrompt, getFirstPrompt, getPromptOptions, invokeRegisteredAbilityContract, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('结绳文字重打的行动先开放对手反制，再附着和执行正文', () => {
    const core = makeState({
        players: {
            '0': makePlayer('0', {
                deck: [makeCard('draw', 'ancient_incas_llama', 'minion', '0'), makeCard('draw-base', 'wizard_neophyte', 'minion', '0')],
                discard: [makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '0')],
            }),
            '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
        },
        bases: [makeBase('base_machu_picchu')],
    });
    const result = invokeRegisteredAbilityContract('ancient_incas_quipu_strings', 'onPlay', {
        state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'quipu',
        defId: 'ancient_incas_quipu_strings', baseIndex: 0, random: defaultTestRandom, now: 10,
    });
    const selected = respondToPromptOption(result.matchState!, option => option.value?.cardUid === 'temple' && option.value?.baseIndex === 0, '选择太阳神庙', '0');
    expect(selected.success, selected.error).toBe(true);
    expect(selected.finalState.core.bases[0].ongoingActions.map(action => action.uid)).not.toContain('temple');
    const prompt = getFirstPrompt(selected.finalState);
    expect(prompt.playerId).toBe('1');
    expect(getPromptOptions(prompt).some(option => option.value?.cardUid === 'counter')).toBe(true);
    expect(selected.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN)).toEqual([]);
    expect(selected.finalState.core.players['0'].hand.map(card => card.uid)).not.toContain('draw');
    const passed = respondToPromptOption(selected.finalState, option => option.value?.pass, '让过反制', '1');
    expect(passed.success, passed.error).toBe(true);
    const drawn = passed.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN);
    expect(drawn.map(event => event.payload.cardUids)).toEqual([['draw'], ['draw-base']]);
});

it('反制窗口结束后才结算基地触发，被反制的持续行动正文不会抽牌', () => {
    const core = makeState({
        players: {
            '0': makePlayer('0', { deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0'),
                makeCard('second', 'ancient_incas_llama', 'minion', '0')],
                discard: [makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('wil', 'geeks_wil_wheaton', 'minion', '1')] }),
        },
        bases: [makeBase('base_machu_picchu')],
    });
    const result = invokeRegisteredAbilityContract('ancient_incas_quipu_strings', 'onPlay', {
        state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'quipu',
        defId: 'ancient_incas_quipu_strings', baseIndex: 0, random: defaultTestRandom, now: 10,
    });
    const selected = respondToPromptOption(result.matchState!, option => option.value?.cardUid === 'temple', '选择太阳神庙', '0');
    expect(selected.success, selected.error).toBe(true);
    expect(selected.events.some(event => event.type === SU_EVENTS.CARDS_DRAWN)).toBe(false);
    const wil = respondToPromptOption(selected.finalState, option => option.value?.cardUid === 'wil', '使用维尔反制', '1');
    const countered = respondToPromptOption(wil.finalState, option => option.value?.baseIndex === 0, '选择基地', '1');
    expect(countered.success, countered.error).toBe(true);
    const counterIndex = countered.events.findIndex(event => event.type === SU_EVENTS.ACTION_COUNTERED);
    const draws = countered.events.filter(event => event.type === SU_EVENTS.CARDS_DRAWN);
    expect(counterIndex).toBeGreaterThanOrEqual(0);
    expect(draws.map(event => event.payload.cardUids)).toEqual([['draw']]);
    expect(countered.events.findIndex(event => event === draws[0])).toBeGreaterThan(counterIndex);
    expect(countered.finalState.core.bases[0].ongoingActions.some(card => card.uid === 'temple')).toBe(false);
    expect(countered.finalState.core.players['0'].discard.filter(card => card.uid === 'temple')).toHaveLength(1);
});

it('结绳文字从弃牌堆重打的行动被反制后，原牌只存在一次', () => {
    const core = makeState({ players: {
        '0': makePlayer('0', { discard: [makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_a')] });
    const result = invokeRegisteredAbilityContract('ancient_incas_quipu_strings', 'onPlay', {
        state: core, matchState: makeMatchState(core), playerId: '0', cardUid: 'quipu',
        defId: 'ancient_incas_quipu_strings', baseIndex: 0, random: defaultTestRandom, now: 10,
    });
    const selected = respondToPromptOption(result.matchState!, option => option.value?.cardUid === 'temple', '选择太阳神庙', '0');
    expect(selected.success, selected.error).toBe(true);
    const countered = respondToPromptOption(JSON.parse(JSON.stringify(selected.finalState)), option => option.value?.cardUid === 'counter', '使用反制', '1');
    expect(countered.success, countered.error).toBe(true);
    const final = countered.finalState.core;
    const copies = [
        ...Object.values(final.players).flatMap(player => [...player.hand, ...player.deck, ...player.discard]),
        ...(final.resolvingActions ?? []).map(entry => entry.card),
        ...final.bases.flatMap(base => base.ongoingActions.map(action => ({ uid: action.uid }))),
    ].filter(card => card.uid === 'temple');
    expect(copies).toHaveLength(1);
    expect(final.players['0'].discard.some(card => card.uid === 'temple')).toBe(true);
});

it('结绳文字正常重打弃牌堆持续行动后只附着原牌一次', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', {
            hand: [makeCard('quipu', 'ancient_incas_quipu_strings', 'action', '0')],
            discard: [makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '0')],
            deck: [makeCard('draw', 'ancient_incas_llama', 'minion', '0')],
        }), '1': makePlayer('1'),
    }, bases: [makeBase('base_a')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'quipu' } });
    expect(played.success, played.error).toBe(true);
    const selected = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'temple', '选择太阳神庙', '0');
    expect(selected.success, selected.error).toBe(true);
    const core = selected.finalState.core;
    expect(core.bases[0].ongoingActions.filter(action => action.uid === 'temple')).toHaveLength(1);
    expect(core.players['0'].discard.some(card => card.uid === 'temple')).toBe(false);
    expect(core.resolvingActions?.some(entry => entry.card.uid === 'temple') ?? false).toBe(false);
    expect(core.players['0'].hand.some(card => card.uid === 'draw')).toBe(true);
});

it('羊驼从另一基地重打持续行动时，反制窗口只持有一张原牌', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('llama', 'ancient_incas_llama', 'minion', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [
        makeBase({ defId: 'base_a', ongoingActions: [{ uid: 'temple', defId: 'ancient_incas_temple_of_the_sun', ownerId: '0' }] }),
        makeBase('base_b'),
    ] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'llama', baseIndex: 1 } });
    expect(played.success, played.error).toBe(true);
    const selected = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'temple', '选择太阳神庙', '0');
    expect(selected.success, selected.error).toBe(true);
    expect(getFirstPrompt(selected.finalState).playerId).toBe('1');
    const core = selected.finalState.core;
    const locations = [
        ...Object.values(core.players).flatMap(player => [...player.hand, ...player.deck, ...player.discard]),
        ...(core.resolvingActions ?? []).map(entry => entry.card),
        ...core.bases.flatMap(base => base.ongoingActions.map(action => ({ uid: action.uid }))),
    ].filter(card => card.uid === 'temple');
    expect(locations).toHaveLength(1);
    expect(core.resolvingActions?.some(entry => entry.card.uid === 'temple')).toBe(true);
});

it('羊驼重打持续行动时转牌前缀和附着消费同一个实体', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('llama', 'ancient_incas_llama', 'minion', '0')] }), '1': makePlayer('1'),
    }, bases: [
        makeBase({ defId: 'base_a', ongoingActions: [{ uid: 'temple', defId: 'ancient_incas_temple_of_the_sun', ownerId: '0' }] }),
        makeBase('base_b'),
    ] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'llama', baseIndex: 1 } });
    expect(played.success, played.error).toBe(true);
    const selected = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.cardUid === 'temple', '重打太阳神庙', '0');
    expect(selected.success, selected.error).toBe(true);
    const transferIndex = selected.events.findIndex(event => event.type === SU_EVENTS.CARD_TRANSFERRED && event.payload.cardUid === 'temple');
    const actionIndex = selected.events.findIndex(event => event.type === SU_EVENTS.ACTION_PLAYED && event.payload.cardUid === 'temple');
    expect(transferIndex).toBeGreaterThanOrEqual(0);
    expect(actionIndex).toBeGreaterThan(transferIndex);
    const core = selected.finalState.core;
    expect(core.bases[0].ongoingActions.some(action => action.uid === 'temple')).toBe(false);
    expect(core.bases[1].ongoingActions.filter(action => action.uid === 'temple')).toHaveLength(1);
    expect(core.players['0'].hand.some(card => card.uid === 'temple')).toBe(false);
    expect(core.players['0'].discard.some(card => card.uid === 'temple')).toBe(false);
    expect(core.resolvingActions?.some(entry => entry.card.uid === 'temple') ?? false).toBe(false);
});

it('普通持续行动等待反制时原牌保存在结算区并能通过 JSON 恢复', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('temple', 'ancient_incas_temple_of_the_sun', 'action', '0')] }),
        '1': makePlayer('1', { hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] }),
    }, bases: [makeBase('base_a')] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'temple', targetBaseIndex: 0 } });
    expect(played.success, played.error).toBe(true);
    const restored = JSON.parse(JSON.stringify(played.finalState));
    expect(getFirstPrompt(restored).playerId).toBe('1');
    expect(restored.core.resolvingActions.filter((entry: any) => entry.card.uid === 'temple')).toHaveLength(1);
    expect(restored.core.players['0'].hand.some((card: any) => card.uid === 'temple')).toBe(false);
    expect(restored.core.players['0'].discard.some((card: any) => card.uid === 'temple')).toBe(false);
    expect(restored.core.bases[0].ongoingActions.some((action: any) => action.uid === 'temple')).toBe(false);
    const passed = respondToPromptOption(restored, option => option.value?.pass === true, '让过反制', '1');
    expect(passed.success, passed.error).toBe(true);
    expect(passed.finalState.core.bases[0].ongoingActions.filter(action => action.uid === 'temple')).toHaveLength(1);
    expect(passed.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'temple') ?? false).toBe(false);
    expect(passed.finalState.sys.resolution?.frames.some(frame => frame.metadata?.cardUid === 'temple') ?? false).toBe(false);
});

it('太阳之子在该基地首次行动之后入场时，不把下一张行动当作首次', () => {
    const state = makeMatchState(makeState({
        players: {
            '0': makePlayer('0', { actionLimit: 2, hand: [
                makeCard('first', 'ancient_incas_armory', 'action', '0'),
                makeCard('child', 'ancient_incas_child_of_the_sun', 'minion', '0'),
                makeCard('second', 'ancient_incas_armory', 'action', '0'),
            ] }),
            '1': makePlayer('1'),
        },
        bases: [makeBase('base_a')],
    }));
    const first = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'first', targetBaseIndex: 0 } });
    expect(first.success, first.error).toBe(true);
    const restored = JSON.parse(JSON.stringify(first.finalState));
    const minion = runCommand(restored, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'child', baseIndex: 0 } });
    expect(minion.success, minion.error).toBe(true);
    const second = runCommand(minion.finalState, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'second', targetBaseIndex: 0 } });
    expect(second.success, second.error).toBe(true);
    expectNoPrompt(second.finalState);
});

it('基地首次行动事实在新回合重新记录，基地替换后不沿用旧实例', () => {
    const initial = makeState({
        turnNumber: 1,
        players: { '0': makePlayer('0', { hand: [
            makeCard('first', 'ancient_incas_armory', 'action', '0'),
            makeCard('next-turn', 'ancient_incas_armory', 'action', '0'),
        ] }), '1': makePlayer('1') },
        bases: [makeBase('base_a')],
    });
    const first = reduce(initial, buildActionPlayedEvent({ playerId: '0', cardUid: 'first', defId: 'ancient_incas_armory', ownerId: '0', targetBaseIndex: 0, actionPlayOrdinal: 1, timestamp: 1 }));
    expect(first.bases[0].firstActionPlayedHere?.['0']).toEqual({ turnNumber: 1, actionOrdinal: 1 });
    const nextTurn = reduce({ ...first, turnNumber: 2 }, buildActionPlayedEvent({ playerId: '0', cardUid: 'next-turn', defId: 'ancient_incas_armory', ownerId: '0', targetBaseIndex: 0, actionPlayOrdinal: 1, timestamp: 2 }));
    expect(nextTurn.bases[0].firstActionPlayedHere?.['0']).toEqual({ turnNumber: 2, actionOrdinal: 1 });
    const replaced = reduce(nextTurn, { type: SU_EVENTS.BASE_REPLACED, payload: { baseIndex: 0, oldBaseDefId: 'base_a', newBaseDefId: 'base_b', keepCards: true, allowMissingFromBaseDeck: true }, timestamp: 3 });
    expect(replaced.bases[0].firstActionPlayedHere).toBeUndefined();
});

it('仅选择基地为目标的标准行动不算打到该基地的持续行动', () => {
    const initial = makeState({
        players: { '0': makePlayer('0', { hand: [makeCard('targeted', 'musketeers_one_for_all', 'action', '0')] }), '1': makePlayer('1') },
        bases: [makeBase('base_a')],
    });
    const played = reduce(initial, buildActionPlayedEvent({ playerId: '0', cardUid: 'targeted', defId: 'musketeers_one_for_all', ownerId: '0', targetBaseIndex: 0, actionPlayOrdinal: 1, timestamp: 1 }));
    expect(played.bases[0].firstActionPlayedHere).toBeUndefined();
});

it('附着到随从的行动不占用基地上的首次行动机会', () => {
    const initial = makeState({
        players: { '0': makePlayer('0', { hand: [makeCard('attachment', 'superheroes_expanded_power', 'action', '0')] }), '1': makePlayer('1') },
        bases: [makeBase('base_a', [makeMinion('host', 'robot_warbot', '0', 1)])],
    });
    const played = reduce(initial, buildActionPlayedEvent({ playerId: '0', cardUid: 'attachment', defId: 'superheroes_expanded_power', ownerId: '0', targetBaseIndex: 0, targetMinionUid: 'host', actionPlayOrdinal: 1, timestamp: 1 }));
    expect(played.bases[0].firstActionPlayedHere).toBeUndefined();
});

it('同一基地分别记录每位玩家的首次行动', () => {
    const initial = makeState({
        turnNumber: 3,
        players: {
            '0': makePlayer('0', { hand: [makeCard('p0-action', 'ancient_incas_armory', 'action', '0')] }),
            '1': makePlayer('1', { hand: [makeCard('p1-action', 'ancient_incas_armory', 'action', '1')] }),
        },
        bases: [makeBase('base_a')],
    });
    const first = reduce(initial, buildActionPlayedEvent({ playerId: '0', cardUid: 'p0-action', defId: 'ancient_incas_armory', ownerId: '0', targetBaseIndex: 0, actionPlayOrdinal: 1, timestamp: 1 }));
    const second = reduce(first, buildActionPlayedEvent({ playerId: '1', cardUid: 'p1-action', defId: 'ancient_incas_armory', ownerId: '1', targetBaseIndex: 0, actionPlayOrdinal: 1, timestamp: 2 }));
    expect(second.bases[0].firstActionPlayedHere).toEqual({
        '0': { turnNumber: 3, actionOrdinal: 1 },
        '1': { turnNumber: 3, actionOrdinal: 1 },
    });
});
