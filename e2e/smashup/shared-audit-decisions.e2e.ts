import { test, expect } from '../framework';

for (const branch of ['replace', 'add', 'draw', 'play'] as const) {
    test('共享选项与棋盘目标 ' + branch, async ({ game }, testInfo) => {
        test.setTimeout(80000);
        const volcano = branch === 'replace' || branch === 'add';
        const id = volcano ? 'polynesian_voyagers_volcanic_uprising' : 'vigilantes_who_loves_ya_baby_pod';
        await game.openTestGame('smashup');
        await game.setupScene({
            gameId: 'smashup', phase: 'playCards', currentPlayer: '0',
            player0: {
                hand: [{ uid: 'act', defId: id, type: 'action', owner: '0' }],
                deck: [{ uid: 'four', defId: 'robot_warbot', type: 'minion', owner: '0' }],
                discard: [], factions: ['polynesian_voyagers', 'vigilantes_pod'],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            player1: { factions: ['aliens', 'ninjas'] },
            bases: [
                { defId: 'base_island_chain', minions: [{ uid: 'own', defId: 'polynesian_voyagers_tiki', controller: '0', owner: '0', power: 2 }] },
                { defId: 'base_the_mothership', minions: [] },
                { defId: 'base_the_homeworld', minions: [{ uid: 'other', defId: 'alien_invader', controller: '1', owner: '1', power: 3 }] },
            ],
            extra: { core: { baseDeck: ['base_island_peak', 'base_tortuga', 'base_rhodes_plaza'] } },
        });
        await game.waitForPhase('playCards');
        await game.playCard(id);
        await game.waitForInteraction(volcano ? 'polynesian_voyagers_volcanic_uprising_mode' : 'vigilantes_reveal_four', 10000);
        await game.screenshot('shared-choice-' + branch, testInfo);
        await game.clickRenderedInteractionOptionBy(o => o.id === branch || o.value?.mode === branch, branch);
        if (branch === 'replace' || branch === 'play') {
            await game.waitForInteraction(volcano ? 'polynesian_voyagers_volcanic_uprising_replace' : 'robot_hoverbot_base', 10000);
            await game.selectBase(1);
        } else if (branch === 'add') {
            await game.clickRenderedInteractionOptionBy(o => o.value?.minionUid === 'own', '移动己方随从');
        }
        await game.waitForNoInteraction(10000);
        const { core } = await game.getState();
        if (branch === 'add') expect(core.bases[3].minions[0].uid).toBe('own');
        if (branch === 'replace') expect(core.bases.map((b: { defId: string }) => b.defId)).toEqual([
            'base_island_chain', 'base_island_peak', 'base_the_homeworld', 'base_tortuga',
        ]);
        if (branch === 'draw') expect(core.players['0'].hand[0].uid).toBe('four');
        if (branch === 'play') {
            expect(core.bases[1].minions[0].uid).toBe('four');
            expect(core.players['0'].minionsPlayed).toBe(0);
        }
        await game.screenshot('shared-result-' + branch, testInfo);
    });
}
