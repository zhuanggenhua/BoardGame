import { expect, it, vi } from 'vitest';

it('千层饼派对额外随从选择经进程模块重载及 JSON 恢复后继续正文', async () => {
    const abilities = await import('../../abilities');
    const helpers = await import('../helpers');
    const runner = await import('../testRunner');
    const { SU_COMMANDS } = await import('../../domain/types');
    abilities.resetAbilityInit();
    abilities.initAllAbilities();
    const state = helpers.makeMatchState(helpers.makeState({ players: {
        '0': helpers.makePlayer('0', { actionsPlayed: 1, actionCardsPlayedThisTurn: 1, actionLimit: 2, hand: [
            helpers.makeCard('party', 'geckos_lasagna_party', 'action', '0'),
            helpers.makeCard('extra', 'geckos_june', 'minion', '0'),
        ] }), '1': helpers.makePlayer('1'),
    }, bases: [helpers.makeBase('base_a', [])] }));
    const played = runner.runCommand(state, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'party' } });
    expect(played.success, played.error).toBe(true);
    const snapshot = JSON.parse(JSON.stringify(played.finalState));
    vi.resetModules();
    const restartedAbilities = await import('../../abilities');
    const restartedHelpers = await import('../helpers');
    restartedAbilities.resetAbilityInit();
    restartedAbilities.initAllAbilities();
    const selected = restartedHelpers.respondToPromptOption(snapshot, option => option.value?.cardUid === 'extra', '选择随从', '0');
    expect(selected.success, selected.error).toBe(true);
    const placed = restartedHelpers.respondToPromptOption(selected.finalState, option => option.value?.baseIndex === 0, '选择基地', '0');
    expect(placed.success, placed.error).toBe(true);
    const marked = restartedHelpers.respondToPromptOption(placed.finalState, option => option.value?.minionUid === 'extra', '放置标记', '0');
    expect(marked.success, marked.error).toBe(true);
    expect(marked.finalState.core.bases[0].minions.find(minion => minion.uid === 'extra')?.powerCounters).toBe(2);
});
