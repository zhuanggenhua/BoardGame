import { beforeEach, describe, expect, it } from 'vitest';
import { FLOW_COMMANDS } from '../../../../engine/systems/FlowSystem';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS } from '../../domain/types';
import { fireTriggers } from '../../domain/ongoingEffects';
import { reduce } from '../../domain/reduce';
import { getFirstPrompt, getPromptOptions, getSimpleChoicePrompt, makeBase, makeCard, makeMatchState, makeMinion, makeMinionDestroyedEvent, makePlayer, makeState, respondToPromptOption, scoreBaseViaFlow } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

function setup() {
    return makeMatchState(makeState({
        players: {
            '0': makePlayer('0', {
                hand: [makeCard('action', 'wizard_mystic_studies', 'action', '0')],
                deck: Array.from({ length: 5 }, (_, index) => makeCard(`deck-${index}`, 'wizard_neophyte', 'minion', '0')),
            }),
            '1': makePlayer('1'),
        },
        bases: [makeBase('base_a', [makeMinion('van-gogh', 'geckos_van_gogh', '0', 4)])],
    }));
}

describe('梵高存放行动', () => {
    beforeEach(() => { resetAbilityInit(); initAllAbilities(); });

    it('爆炸新闻经共享适配器保留选择续接并在选择后关闭该工作', () => {
        const initial = setup();
        const state = { ...initial, core: { ...initial.core, bases: [makeBase('base_a', [])], players: { ...initial.core.players,
            '0': { ...initial.core.players['0'],
                hand: [makeCard('news', 'geckos_breaking_news', 'action', '0')],
                deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0'), makeCard('other', 'wizard_neophyte', 'minion', '0')],
            },
        } } };
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'news' } });
        expect(played.success, played.error).toBe(true);
        const entry = played.finalState.core.resolvingActions?.find(item => item.card.uid === 'news');
        expect(entry).toBeDefined();
        expect(played.finalState.sys.resolution?.frames.find(frame => frame.id === entry?.instanceId)?.metadata?.actionWork)
            .toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'continuation' })]));
        const picked = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.cardUid === 'draw', '选择抽取牌', '0');
        expect(picked.success, picked.error).toBe(true);
        expect(picked.finalState.core.players['0'].hand.some(card => card.uid === 'draw')).toBe(true);
        expect(picked.finalState.sys.resolution?.frames.some(frame => frame.id === entry?.instanceId) ?? false).toBe(false);
        expect(picked.finalState.core.resolvingActions?.some(action => action.instanceId === entry?.instanceId) ?? false).toBe(false);
        expect(picked.finalState.core.players['0'].discard.filter(card => card.uid === 'news')).toHaveLength(1);
    });

    it('标准行动完成正文后可存放原牌，恢复后选择不复制牌', () => {
        const played = runCommand(setup(), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        expect(played.success, played.error).toBe(true);
        const restored = JSON.parse(JSON.stringify(played.finalState));
        expect(getPromptOptions(getFirstPrompt(restored)).some(option => String(option.value?.triggerId).includes('geckos_van_gogh'))).toBe(true);
        const selected = respondToPromptOption(restored,
            option => String(option.value?.triggerId).includes('geckos_van_gogh'), '发动梵高', '0');
        expect(selected.success, selected.error).toBe(true);
        const player = selected.finalState.core.players['0'];
        expect(player.storedCards?.filter(card => card.uid === 'action')).toMatchObject([{ uid: 'action', storedUnderUid: 'van-gogh' }]);
        expect(player.hand.some(card => card.uid === 'action')).toBe(false);
        expect(player.discard.some(card => card.uid === 'action')).toBe(false);
        expect(selected.finalState.core.resolvingActions?.some(entry => entry.card.uid === 'action') ?? false).toBe(false);
    });

    it('让过存放后，该行动最终进入拥有者弃牌堆', () => {
        const played = runCommand(setup(), { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        expect(played.success, played.error).toBe(true);
        const passed = respondToPromptOption(played.finalState, option => option.value?.kind === 'pass', '让过梵高', '0');
        expect(passed.success, passed.error).toBe(true);
        expect(passed.finalState.core.players['0'].discard.filter(card => card.uid === 'action')).toHaveLength(1);
        expect(passed.finalState.core.players['0'].storedCards?.some(card => card.uid === 'action') ?? false).toBe(false);
    });

    it('先完成行动自己的选择，再提供梵高存放机会', () => {
        const initial = setup();
        const state = { ...initial, core: { ...initial.core, players: { ...initial.core.players,
            '0': { ...initial.core.players['0'],
                hand: [makeCard('news', 'geckos_breaking_news', 'action', '0')],
                deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0'), makeCard('other', 'wizard_neophyte', 'minion', '0')],
            },
        } } };
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'news' } });
        expect(played.success, played.error).toBe(true);
        expect(getSimpleChoicePrompt(played.finalState, 'geckos_breaking_news_pick')).toBeDefined();
        const picked = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'draw', '选择抽取牌', '0');
        expect(picked.success, picked.error).toBe(true);
        expect(picked.finalState.core.players['0'].hand.some(card => card.uid === 'draw')).toBe(true);
        expect(getPromptOptions(getFirstPrompt(picked.finalState)).some(option => String(option.value?.triggerId).includes('geckos_van_gogh'))).toBe(true);
    });

    it('对手打出标准行动不会给梵高的控制者提供存放机会', () => {
        const state = makeMatchState(makeState({
            currentPlayerIndex: 1,
            players: {
                '0': makePlayer('0'),
                '1': makePlayer('1', {
                    hand: [makeCard('enemy-action', 'wizard_mystic_studies', 'action', '1')],
                    deck: [makeCard('enemy-draw', 'wizard_neophyte', 'minion', '1')],
                }),
            },
            bases: [makeBase('base_a', [makeMinion('van-gogh', 'geckos_van_gogh', '0', 4)])],
        }));
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '1', payload: { cardUid: 'enemy-action' } });
        expect(played.success, played.error).toBe(true);
        expect(getPromptOptions(getFirstPrompt(played.finalState)).some(option => String(option.value?.triggerId).includes('geckos_van_gogh'))).toBe(false);
        expect(played.finalState.core.players['0'].storedCards?.some(card => card.uid === 'enemy-action') ?? false).toBe(false);
    });

    it('标准行动被反制后不能存放该行动', () => {
        const initial = setup();
        const state = { ...initial, core: { ...initial.core, players: { ...initial.core.players,
            '1': { ...initial.core.players['1'], hand: [makeCard('counter', 'geeks_force_of_wil', 'action', '1')] },
        } } };
        const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } });
        expect(played.success, played.error).toBe(true);
        const countered = respondToPromptOption(played.finalState, option => option.value?.cardUid === 'counter', '反制行动', '1');
        expect(countered.success, countered.error).toBe(true);
        expect(getPromptOptions(getFirstPrompt(countered.finalState)).some(option => String(option.value?.triggerId).includes('geckos_van_gogh'))).toBe(false);
        expect(countered.finalState.core.players['0'].storedCards?.some(card => card.uid === 'action') ?? false).toBe(false);
    });

    it.each(['onTurnStart', 'afterScoring'] as const)('符合 %s 条件时将存放牌洗回拥有者牌库', timing => {
        const initial = setup().core;
        const core = { ...initial, players: { ...initial.players, '0': {
            ...initial.players['0'], storedCards: [{
                ...makeCard('stored', 'wizard_mystic_studies', 'action', '0'),
                storedByPlayerId: '0', storedUnderUid: 'van-gogh', reason: 'geckos_van_gogh',
            }],
        } } };
        const triggered = fireTriggers(core, timing, {
            state: core, matchState: makeMatchState(core), playerId: '0', baseIndex: 0,
            rankings: [{ playerId: '0', power: 4, vp: 3 }, { playerId: '1', power: 2, vp: 1 }],
            random: defaultTestRandom, now: 12,
        });
        const finalCore = triggered.events.reduce((current, event) => reduce(current, event), core);
        expect(finalCore.players['0'].storedCards?.some(card => card.uid === 'stored') ?? false).toBe(false);
        expect(finalCore.players['0'].deck.filter(card => card.uid === 'stored')).toHaveLength(1);
    });

    it('前一位玩家结束回合后，梵高控制者的回合开始会洗回存放牌', () => {
        const initial = setup().core;
        const core = { ...initial, currentPlayerIndex: 1, turnNumber: 1, players: { ...initial.players, '0': {
            ...initial.players['0'], storedCards: [{
                ...makeCard('stored', 'wizard_mystic_studies', 'action', '0'),
                storedByPlayerId: '0', storedUnderUid: 'van-gogh', reason: 'geckos_van_gogh',
            }],
        } } };
        const result = runCommand(makeMatchState(core), { type: FLOW_COMMANDS.ADVANCE_PHASE, playerId: '1', payload: undefined } as any);
        expect(result.success, result.error).toBe(true);
        expect(result.finalState.core.currentPlayerIndex).toBe(0);
        expect(result.finalState.core.players['0'].storedCards?.some(card => card.uid === 'stored') ?? false).toBe(false);
        expect(result.finalState.core.players['0'].deck.filter(card => card.uid === 'stored')).toHaveLength(1);
    });

    it('通过正式基地计分流程获胜后，在基地清场前洗回存放牌', () => {
        const initial = setup().core;
        const core = { ...initial, players: { ...initial.players, '0': {
            ...initial.players['0'], storedCards: [{
                ...makeCard('stored', 'wizard_mystic_studies', 'action', '0'),
                storedByPlayerId: '0', storedUnderUid: 'van-gogh', reason: 'geckos_van_gogh',
            }],
        } }, bases: [makeBase('base_tar_pits', [
            makeMinion('van-gogh', 'geckos_van_gogh', '0', 4),
            makeMinion('enemy', 'robot_microbot_alpha', '1', 1),
        ])] };
        const result = scoreBaseViaFlow(core, 0, core.baseDeck, '0', 10, defaultTestRandom, makeMatchState(core));
        expect(result.matchState).toBeDefined();
        const state = result.matchState!;
        expect(state.core.players['0'].storedCards?.some(card => card.uid === 'stored') ?? false).toBe(false);
        expect(state.core.players['0'].deck.filter(card => card.uid === 'stored')).toHaveLength(1);
    });

    it('基地失利并清场时，梵高离场且其下的牌进入拥有者弃牌堆', () => {
        const initial = setup().core;
        const core = { ...initial, players: { ...initial.players, '0': {
            ...initial.players['0'], storedCards: [{
                ...makeCard('stored', 'wizard_mystic_studies', 'action', '0'),
                storedByPlayerId: '0', storedUnderUid: 'van-gogh', reason: 'geckos_van_gogh',
            }],
        } }, bases: [makeBase('base_tar_pits', [
            makeMinion('van-gogh', 'geckos_van_gogh', '0', 4),
            makeMinion('enemy', 'robot_microbot_alpha', '1', 8),
        ])] };
        const result = scoreBaseViaFlow(core, 0, core.baseDeck, '0', 10, defaultTestRandom, makeMatchState(core));
        expect(result.matchState).toBeDefined();
        expect(result.events.some(event => event.type === SU_EVENTS.BASE_CLEARED)).toBe(true);
        const player = result.matchState!.core.players['0'];
        expect(player.storedCards?.some(card => card.uid === 'stored') ?? false).toBe(false);
        expect(player.discard.filter(card => card.uid === 'stored')).toHaveLength(1);
    });

    it('基地失利时不提前取回，胜利时将可见的借用牌洗回原拥有者牌库', () => {
        const initial = setup().core;
        const core = { ...initial, players: { ...initial.players, '0': {
            ...initial.players['0'], storedCards: [{
                ...makeCard('borrowed', 'wizard_mystic_studies', 'action', '1'),
                storedByPlayerId: '0', storedUnderUid: 'van-gogh', reason: 'geckos_van_gogh',
            }],
        } } };
        const context = {
            state: core, matchState: makeMatchState(core), playerId: '0', baseIndex: 0,
            rankings: [{ playerId: '1', power: 5, vp: 3 }, { playerId: '0', power: 4, vp: 1 }],
            random: defaultTestRandom, now: 12,
        };
        const lost = fireTriggers(core, 'afterScoring', context);
        expect(lost.events).toHaveLength(0);
        const won = fireTriggers(core, 'afterScoring', { ...context, rankings: [
            { playerId: '0', power: 5, vp: 3 }, { playerId: '1', power: 4, vp: 1 },
        ] });
        const finalCore = won.events.reduce((current, event) => reduce(current, event), core);
        expect(finalCore.players['0'].storedCards?.some(card => card.uid === 'borrowed') ?? false).toBe(false);
        expect(finalCore.players['0'].deck.some(card => card.uid === 'borrowed')).toBe(false);
        expect(finalCore.players['1'].deck.filter(card => card.uid === 'borrowed')).toHaveLength(1);
    });

    it.each([
        { kind: 'destroy' as const },
        { type: SU_EVENTS.MINION_RETURNED, payload: { minionUid: 'van-gogh', minionDefId: 'geckos_van_gogh', fromBaseIndex: 0, toPlayerId: '0', reason: 'test' } },
        { type: SU_EVENTS.CARD_TO_DECK_TOP, payload: { cardUid: 'van-gogh', defId: 'geckos_van_gogh', ownerId: '0', reason: 'test' } },
        { type: SU_EVENTS.CARD_TO_DECK_BOTTOM, payload: { cardUid: 'van-gogh', defId: 'geckos_van_gogh', ownerId: '0', reason: 'test' } },
        { type: SU_EVENTS.CARD_TRANSFERRED, payload: { cardUid: 'van-gogh', defId: 'geckos_van_gogh', ownerId: '0', fromPlayerId: '0', toPlayerId: '1', reason: 'test' } },
        { type: SU_EVENTS.CARD_BURIED, payload: { cardUid: 'van-gogh', defId: 'geckos_van_gogh', trueOwnerId: '0', playerId: '0', baseIndex: 0, buriedFrom: 'play', reason: 'test' } },
        { type: SU_EVENTS.CARD_STORED, payload: { cardUid: 'van-gogh', defId: 'geckos_van_gogh', ownerId: '0', playerId: '0', from: 'play', sourceBaseIndex: 0, sourceCardKind: 'minion', storedUnderUid: 'another-host', reason: 'test' } },
        { type: SU_EVENTS.MINION_SWAPPED, payload: { playerId: '0', sourceMinionUid: 'van-gogh', sourceMinionDefId: 'geckos_van_gogh', sourceOwnerId: '0', sourceBaseIndex: 0, candidateCardUid: 'candidate', candidateDefId: 'robot_microbot_alpha', candidateOwnerId: '0', candidateZone: 'hand', reason: 'test' } },
    ])('宿主通过 $type 离场时弃置其下的存放牌', event => {
        const initial = setup().core;
        const core = { ...initial, players: { ...initial.players, '0': {
            ...initial.players['0'], hand: [...initial.players['0'].hand, makeCard('candidate', 'robot_microbot_alpha', 'minion', '0')], storedCards: [{
                ...makeCard('stored', 'wizard_mystic_studies', 'action', '0'),
                storedByPlayerId: '0', storedUnderUid: 'van-gogh', reason: 'geckos_van_gogh',
            }],
        } } };
        const resolvedEvent = 'kind' in event ? makeMinionDestroyedEvent({ minionUid: 'van-gogh', reason: 'test', timestamp: 1 }, core)
            : { ...event, timestamp: 1 };
        const next = reduce(core, resolvedEvent as any);
        expect(next.bases[0].minions.some(minion => minion.uid === 'van-gogh')).toBe(false);
        expect(next.players['0'].storedCards?.some(card => card.uid === 'stored') ?? false).toBe(false);
        expect(next.players['0'].discard.filter(card => card.uid === 'stored')).toHaveLength(1);
    });
});
