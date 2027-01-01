import { describe, expect, it } from 'vitest';
import { executePipeline } from '../../../engine/pipeline';
import { DiceThroneDomain } from '../domain';
import type { SpellProgram } from '../domain/doctorStrange/types';
import { DOCTOR_STRANGE_SPELLS } from '../heroes/doctor_strange/cards';
import { checkPlayCard } from '../domain/rules';
import { cmd, createHeroMatchup, createQueuedRandom, fixedRandom, getSimpleChoicePrompt,
    expectNoPrompt, interactionRespondCommandType, testSystems } from './test-utils';

const winds = DOCTOR_STRANGE_SPELLS[4];
const fortune = 'card-one-throw-fortune';

function startBonusRoll() {
    const initial = createHeroMatchup('doctor_strange', 'ninja')(['0', '1'], fixedRandom);
    const player = initial.core.players['0'];
    const cards = [...player.hand, ...player.deck, ...player.discard];
    const handIds = [fortune, winds.id, DOCTOR_STRANGE_SPELLS[3].id, 'card-surprise'];
    player.hand = handIds.map(id => {
        const card = cards.find(item => item.id === id);
        if (!card) throw new Error('起始牌组缺少 ' + id);
        return card;
    });
    player.deck = cards.filter(card => !handIds.includes(card.id));
    player.discard = [];
    player.resources.cp = 10;
    initial.core.activePlayerId = '0';
    initial.sys.phase = 'main1';
    const random = createQueuedRandom([4, 1, 1, 1, 1]);
    let state = initial;
    let timestamp = 1;
    const dispatch = (type: string, payload: Record<string, unknown> = {}) => {
        const result = executePipeline(
            { domain: DiceThroneDomain, systems: testSystems }, state,
            { ...cmd(type, '0', payload), timestamp: timestamp++ } as never, random, ['0', '1'],
        );
        if (result.success) state = result.state;
        return result;
    };
    const rolled = dispatch('PLAY_CARD', { cardId: fortune });
    expect(rolled.success, rolled.error).toBe(true);
    expect(state.core.pendingBonusDiceSettlement?.sourceAbilityId).toBe(fortune);
    return { dispatch, current: () => state };
}

describe('维山帝之书在奖励骰结算前后的手牌准备', () => {
    it('旧存档中已经准备的同一张法术不再从手牌重取，跳过时保留后续效果', () => {
        const { dispatch, current } = startBonusRoll();
        expect(dispatch('CONFIRM_ROLL').success).toBe(true);
        expect(dispatch('PLAY_CARD', { cardId: winds.id }).success).toBe(true);
        const state = current();
        const prompt = getSimpleChoicePrompt(state);
        const frame = state.sys.resolution?.frames.find(f => f.kind === 'dicethrone:doctor-strange-spell');
        if (!frame?.metadata?.program) throw new Error('准备选择缺少结算帧');
        const program = frame.metadata.program as unknown as SpellProgram;
        expect(program.sourceId).toBe(winds.id);
        expect(state.core.players['0'].spellPreparedTurn).toBe(state.core.turnNumber);
        // 旧服务在骰子待确认期间接受两次出牌，第一张已经移入准备区，第二项仍未展开。
        program.tasks.push({ kind: 'operation', operation: 'prepare-card' }, { kind: 'draw', amount: 1 });
        const handCount = state.core.players['0'].hand.length;
        expect(dispatch(interactionRespondCommandType, { optionId: prompt.options[0].id }).success).toBe(true);
        const { core, sys } = current();
        expect(core.players['0'].hand).toHaveLength(handCount + 1);
        expect(core.players['0'].preparedSpells?.filter(card => card.id === winds.id)).toHaveLength(1);
        expectNoPrompt(current());
        expect(sys.resolution?.frames.some(f => f.kind === 'dicethrone:doctor-strange-spell') ?? false).toBe(false);
    });

    it('确认奖励骰前不接受法术准备，确认后只准备一次，跳过可选移除后可继续游戏', () => {
        const { dispatch, current } = startBonusRoll();
        const first = dispatch('PLAY_CARD', { cardId: winds.id });
        expect(first.success).toBe(false);
        expect(dispatch('PLAY_CARD', { cardId: winds.id }).success).toBe(false);
        expect(dispatch('PLAY_CARD', { cardId: DOCTOR_STRANGE_SPELLS[3].id }).success).toBe(false);
        expect(checkPlayCard(current().core, '0', winds, 'main1').ok).toBe(false);
        expect(current().core.players['0'].spellPreparedTurn).toBeUndefined();
        expect(current().sys.resolution?.frames.some(f => f.kind === 'dicethrone:doctor-strange-spell') ?? false).toBe(false);

        expect(dispatch('CONFIRM_ROLL').success).toBe(true);
        expect(current().core.pendingBonusDiceSettlement).toBeUndefined();
        expect(dispatch('PLAY_CARD', { cardId: winds.id }).success).toBe(true);
        const prompt = getSimpleChoicePrompt(current());
        expect(prompt.options).toHaveLength(1);
        expect(dispatch(interactionRespondCommandType, { optionId: prompt.options[0].id }).success).toBe(true);
        const { core, sys } = current();
        expect(core.players['0'].preparedSpells?.filter(card => card.id === winds.id)).toHaveLength(1);
        expect(core.players['0'].spellPreparedTurn).toBe(core.turnNumber);
        expectNoPrompt(current());
        expect(sys.resolution?.frames.some(f => f.kind === 'dicethrone:doctor-strange-spell') ?? false).toBe(false);
        expect(dispatch('ADVANCE_PHASE').success).toBe(true);
    });
});
