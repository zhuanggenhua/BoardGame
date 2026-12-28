import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { fireTriggers } from '../../domain/ongoingEffects';
import { makeBase, makeMinion, makeState, makeCard, makePlayer, makeMatchState, getSimpleChoicePrompt, getPromptOption, respondToPrompt } from '../helpers';
import { defaultTestRandom } from '../testRunner';

beforeAll(() => initAllAbilities());

it('对手只查看牌库中另一张牌时，可从手牌响应，未展示的牌库副本不可使用', () => {
    for (const id of ['cowboys_dynamite_surprise', 'cowboys_dynamite_surprise_pod']) {
        const core = makeState({
            players: {
                '0': makePlayer('0', { hand: [makeCard('hand', id, 'action', '0')], deck: [
                    makeCard('seen', 'robot_warbot', 'minion', '0'), makeCard('hidden', id, 'action', '0'),
                ] }),
                '1': makePlayer('1'),
            },
            bases: [makeBase('base_the_jungle', [makeMinion('enemy', 'robot_zapbot', '1', 2)])],
        });
        const trigger = fireTriggers(core, 'onDeckInspected', {
            state: core, matchState: makeMatchState(core), playerId: '1', reason: 'test_inspection',
            inspectionCards: [{ uid: 'seen', defId: 'robot_warbot' }], inspectionZone: 'deck',
            inspectionTargetPlayerIds: ['0'], inspectionCausePlayerId: '1', random: defaultTestRandom, now: 100,
        });
        const prompt = getSimpleChoicePrompt(trigger.matchState!, 'cowboys_dynamite_surprise_seen');
        const selected = getPromptOption(prompt, o => o.value?.minionUid === 'enemy', id);
        const result = respondToPrompt(trigger.matchState!, selected.id, '0');
        expect(result.success, result.error).toBe(true);
        const after = result.finalState.core;
        expect(after.players['0'].discard.map(c => c.uid)).toEqual(['hand']);
        expect(after.players['0'].deck.map(c => c.uid)).toEqual(['seen', 'hidden']);
        expect(after.bases[0].minions).toHaveLength(0);
    }
});

it('未赢得计分时可选择从弃牌堆拿回凶恶百倍，并列赢家不可拿回', () => {
    for (const mode of ['recover', 'skip', 'tie']) {
        const id = 'vigilantes_a_whole_lot_meaner_pod';
        const core = makeState({
            players: { '0': makePlayer('0', { discard: [makeCard('played', id, 'action', '0')] }), '1': makePlayer('1') },
            bases: [makeBase('base_the_jungle', [])],
        });
        const trigger = fireTriggers(core, 'afterScoring', {
            state: core, matchState: makeMatchState(core), playerId: '1', baseIndex: 0,
            rankings: [{ playerId: '1', power: 8, vp: 3 }, { playerId: '0', power: mode === 'tie' ? 8 : 5, vp: 2 }],
            random: defaultTestRandom, now: 100,
        });
        if (mode === 'tie') {
            expect(trigger.matchState?.sys.interaction?.current).toBeFalsy();
            continue;
        }
        const prompt = getSimpleChoicePrompt(trigger.matchState!, 'vigilantes_meaner_recover');
        expect(prompt.playerId).toBe('0');
        const selected = getPromptOption(prompt, o => mode === 'skip' ? !!o.value?.skip : o.id === 'recover', id);
        const result = respondToPrompt(trigger.matchState!, selected.id, '0');
        expect(result.success, result.error).toBe(true);
        const p = result.finalState.core.players['0'];
        expect(p.hand.map(c => c.uid)).toEqual(mode === 'skip' ? [] : ['played']);
        expect(p.discard.map(c => c.uid)).toEqual(mode === 'skip' ? ['played'] : []);
    }
});
