import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities, resetAbilityInit } from '../../abilities';
import { SU_COMMANDS } from '../../domain/types';
import { getReactionPrompt, getReactionPromptOptionBySourceDefId, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPrompt, respondToPromptOption } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';

beforeAll(() => { resetAbilityInit(); initAllAbilities(); });

it('阿南西之网跨 JSON 恢复后赠送正在结算的原牌且不产生同 UID 副本', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('action', 'wizard_mystic_studies', 'action', '0')], deck: [], discard: [] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_anansis_web', [makeMinion('ally', 'anansi_tales_akye_the_turtle', '0', 3)])] }));
    const played = runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'action' } }, defaultTestRandom);
    expect(played.success, played.error).toBe(true);
    const restored = JSON.parse(JSON.stringify(played.finalState));
    expect(restored.core.resolvingActions.map((entry: any) => entry.card.uid)).toContain('action');
    const prompt = getReactionPrompt(restored);
    const web = getReactionPromptOptionBySourceDefId(restored, prompt, 'base_anansis_web');
    const activated = respondToPrompt(restored, web.id, '0', defaultTestRandom);
    expect(activated.success, activated.error).toBe(true);
    const gifted = respondToPromptOption(activated.finalState, option => option.value?.targetPlayerId === '1', '赠送行动', '0', defaultTestRandom);
    expect(gifted.success, gifted.error).toBe(true);
    const core = gifted.finalState.core;
    const copies = [
        ...Object.values(core.players).flatMap(player => [...player.hand, ...player.deck, ...player.discard]),
        ...(core.resolvingActions ?? []).map(entry => entry.card),
    ].filter(card => card.uid === 'action');
    expect(copies).toHaveLength(1);
    expect(core.players['1'].hand.some(card => card.uid === 'action')).toBe(true);
    expect(core.players['1'].hand.find(card => card.uid === 'action')?.owner).toBe('0');
    expect(core.players['0'].discard.some(card => card.uid === 'action')).toBe(false);
});

it('阿南西之网不接管沉默小丑已经指定放牌库底的行动', () => {
    const state = makeMatchState(makeState({ players: {
        '0': makePlayer('0', { hand: [makeCard('silent', 'diy_clowns_silent_clown', 'minion', '0')],
            discard: [makeCard('scarf', 'diy_clowns_colorful_scarf', 'action', '0')],
            deck: [makeCard('draw', 'wizard_neophyte', 'minion', '0')] }),
        '1': makePlayer('1'),
    }, bases: [makeBase('base_anansis_web')] }));
    const entered = runCommand(state, { type: SU_COMMANDS.PLAY_MINION, playerId: '0', payload: { cardUid: 'silent', baseIndex: 0 } });
    expect(entered.success, entered.error).toBe(true);
    const played = respondToPromptOption(entered.finalState, option => option.value?.cardUid === 'scarf', '沉默小丑打出围巾', '0');
    expect(played.success, played.error).toBe(true);
    const finished = respondToPromptOption(JSON.parse(JSON.stringify(played.finalState)), option => option.value?.skip === true, '围巾跳过弃牌', '0');
    expect(finished.success, finished.error).toBe(true);
    expect(finished.finalState.core.players['0'].deck.at(-1)?.uid).toBe('scarf');
    expect(finished.finalState.core.players['1'].hand.some(card => card.uid === 'scarf')).toBe(false);
    expect(finished.finalState.sys.interaction?.current).toBeUndefined();
});
