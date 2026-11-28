import { test, expect } from '../framework';

type InteractionOption = {
    value?: {
        cardUid?: string;
        minionUid?: string;
    };
};

test.describe('狮子王已完成审计对象补充核验', () => {
    test('牛羚踩踏从真实手牌入口完成牺牲、牌库公开与额外打出', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', {
            p0: 'lion_king,frozen',
            p1: 'pirates,ninjas',
            skipFactionSelect: true,
            skipInitialization: false,
        }, 45000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                factions: ['lion_king', 'frozen'],
                hand: [{ uid: 'stampede-action', defId: 'lion_king_wildebeest_stampede', type: 'action', owner: '0' }],
                deck: [
                    { uid: 'searched-character', defId: 'lion_king_lion_cub', type: 'minion', owner: '0' },
                    { uid: 'remaining-action', defId: 'lion_king_hakuna_matata', type: 'action', owner: '0' },
                ],
                discard: [],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            player1: {
                factions: ['pirates', 'ninjas'],
                hand: [], deck: [], discard: [],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_jungle_paradise',
                minions: [{ uid: 'stampede-sacrifice', defId: 'lion_king_rafiki', owner: '0', controller: '0', basePower: 3 }],
                ongoingActions: [],
            }],
        });

        await expect(page.locator('[data-card-uid="stampede-action"]')).toBeVisible({ timeout: 15000 });
        await expect(page.locator('[data-minion-uid="stampede-sacrifice"]')).toBeVisible({ timeout: 15000 });
        await game.screenshot('牛羚踩踏-真实手牌与牺牲角色', testInfo);

        await game.playCard('lion_king_wildebeest_stampede');
        await game.waitForInteraction('disney_four_factions_prompt', 10000);
        const sacrificeOptions = await game.getInteractionOptions() as InteractionOption[];
        expect(sacrificeOptions.map(option => option.value?.minionUid)).toContain('stampede-sacrifice');
        await game.screenshot('牛羚踩踏-选择己方牺牲角色', testInfo);
        await game.selectInteractionOptionBy(
            option => option.value?.minionUid === 'stampede-sacrifice',
            '牛羚踩踏选择己方角色',
        );

        await game.waitForInteraction('disney_four_factions_prompt', 10000);
        const deckOptions = await game.getInteractionOptions() as InteractionOption[];
        expect(deckOptions.map(option => option.value?.cardUid)).toEqual(['searched-character']);
        await game.screenshot('牛羚踩踏-公开选择牌库角色', testInfo);
        await game.selectInteractionOptionBy(
            option => option.value?.cardUid === 'searched-character',
            '牛羚踩踏公开并打出牌库角色',
        );
        await game.waitForNoInteraction(10000);

        await expect.poll(async () => {
            const state = await game.getState();
            return {
                sacrificeDiscarded: state.core.players['0'].discard.some((card: { uid?: string }) => card.uid === 'stampede-sacrifice'),
                searchedMinionOnBase: state.core.bases[0].minions.some((minion: { uid?: string }) => minion.uid === 'searched-character'),
                searchedMinionStillInDeck: state.core.players['0'].deck.some((card: { uid?: string }) => card.uid === 'searched-character'),
                remainingDeckUids: state.core.players['0'].deck.map((card: { uid: string }) => card.uid),
                interactionOpen: Boolean(state.sys?.interaction?.current),
            };
        }, { timeout: 10000 }).toEqual({
            sacrificeDiscarded: true,
            searchedMinionOnBase: true,
            searchedMinionStillInDeck: false,
            remainingDeckUids: ['remaining-action'],
            interactionOpen: false,
        });
        const eventTypes = (await game.getState()).sys?.eventStream?.entries?.map((entry: any) => entry.event?.type) ?? [];
        expect(eventTypes).toContain('su:reveal_deck_top');
        expect(eventTypes).toContain('su:deck_reshuffled');
        await expect(page.locator('[data-minion-uid="searched-character"]')).toBeVisible();
        await game.screenshot('牛羚踩踏-角色额外打出后收口', testInfo);
    });

    test('鬣狗在摧毁后抽牌并提供可用的额外行动，不留下空交互', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', {
            p0: 'lion_king,frozen',
            p1: 'pirates,ninjas',
            skipFactionSelect: true,
            skipInitialization: false,
        }, 45000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                factions: ['lion_king', 'frozen'],
                hand: [{ uid: 'hyenas-action', defId: 'lion_king_the_hyenas', type: 'action', owner: '0' }],
                deck: [
                    { uid: 'extra-action', defId: 'lion_king_hakuna_matata', type: 'action', owner: '0' },
                    { uid: 'draw-one', defId: 'frozen_snowgie', type: 'minion', owner: '0' },
                    { uid: 'draw-two', defId: 'lion_king_lion_cub', type: 'minion', owner: '0' },
                ],
                discard: [{ uid: 'mufasa-discard', defId: 'lion_king_mufasa', type: 'minion', owner: '0' }],
                minionsPlayed: 0,
                minionLimit: 1,
                actionsPlayed: 0,
                actionLimit: 1,
            },
            player1: {
                factions: ['pirates', 'ninjas'],
                hand: [], deck: [], discard: [],
                minionsPlayed: 0, minionLimit: 1, actionsPlayed: 0, actionLimit: 1,
            },
            bases: [{
                defId: 'base_jungle_paradise',
                minions: [
                    { uid: 'hyenas-weak-target', defId: 'ninja_shinobi', owner: '1', controller: '1', basePower: 3 },
                    { uid: 'hyenas-strong-target', defId: 'lion_king_mufasa', owner: '1', controller: '1', basePower: 4 },
                ],
                ongoingActions: [],
            }],
        });

        await game.screenshot('鬣狗-木法沙在弃牌堆且力量目标可见', testInfo);
        await game.playCard('lion_king_the_hyenas');
        await game.waitForInteraction('disney_four_factions_prompt', 10000);
        const choices = await game.getInteractionOptions() as InteractionOption[];
        expect(choices.map(option => option.value?.minionUid)).toEqual(['hyenas-weak-target']);
        await game.screenshot('鬣狗-只能选择力量三或更低角色', testInfo);
        await game.selectInteractionOptionBy(
            option => option.value?.minionUid === 'hyenas-weak-target',
            '鬣狗摧毁合格角色',
        );
        await game.waitForNoInteraction(10000);

        let state = await game.getState();
        expect(state.core.bases[0].minions.some((minion: { uid?: string }) => minion.uid === 'hyenas-weak-target')).toBe(false);
        expect(state.core.players['0'].hand.map((card: { uid: string }) => card.uid)).toContain('extra-action');
        expect(state.core.players['0']).toMatchObject({ actionsPlayed: 1, actionLimit: 2 });
        expect(state.sys?.interaction?.current).toBeUndefined();
        await expect(page.locator('[data-card-uid="extra-action"]')).toBeVisible();
        await game.screenshot('鬣狗-摧毁后抽到额外行动且状态收口', testInfo);

        await game.playCard('lion_king_hakuna_matata');
        await game.waitForNoInteraction(10000);
        state = await game.getState();
        expect(state.core.players['0']).toMatchObject({ actionsPlayed: 2, actionLimit: 2 });
        expect(state.core.players['0'].hand.some((card: { uid?: string }) => card.uid === 'extra-action')).toBe(false);
        await game.screenshot('鬣狗-额外行动真实打出后收口', testInfo);
    });

    test('荣耀石真实计分后只让赢家取回自己的角色', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', {
            p0: 'lion_king,frozen',
            p1: 'pirates,ninjas',
            skipFactionSelect: true,
            skipInitialization: false,
        }, 45000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                factions: ['lion_king', 'frozen'],
                hand: [], deck: [],
                discard: [{ uid: 'pride-discard-character', defId: 'lion_king_lion_cub', type: 'minion', owner: '0' }],
                vp: 0,
            },
            player1: { factions: ['pirates', 'ninjas'], hand: [], deck: [], discard: [], vp: 0 },
            bases: [{
                defId: 'base_pride_rock',
                minions: [
                    { uid: 'pride-winner-character', defId: 'lion_king_nala', owner: '0', controller: '0', basePower: 11 },
                    { uid: 'pride-loser-character', defId: 'ninja_shinobi', owner: '1', controller: '1', basePower: 9 },
                ],
                ongoingActions: [],
            }],
            extra: { core: { scoringEligibleBaseIndices: [0] } },
        });

        await game.screenshot('荣耀石-临界点满足且赢家角色在场', testInfo);
        await game.advancePhase();
        await game.waitForInteraction('smashup_reaction_choose', 15000);
        const stateBeforeTrigger = await game.getState();
        const prideRockTriggerId = stateBeforeTrigger.core?.triggerQueue?.find((trigger: { sourceDefId?: string; timing?: string }) => (
            trigger.sourceDefId === 'base_pride_rock' && trigger.timing === 'afterScoring'
        ))?.id;
        expect(prideRockTriggerId, '荣耀石应进入真实 afterScoring 响应队列').toBeTruthy();
        await game.screenshot('荣耀石-选择计分后可选触发', testInfo);
        await game.selectInteractionOptionBy(
            (option: InteractionOption) => option.value?.triggerId === prideRockTriggerId,
            '选择荣耀石计分后效果',
        );
        await game.waitForInteraction('disney_four_factions_prompt', 15000);
        await expect(page.getByText('荣耀石：赢家可以选择一名己方角色回手')).toBeVisible({ timeout: 10000 });
        const stateBeforeChoice = await game.getState();
        expect(stateBeforeChoice.sys?.interaction?.current?.playerId).toBe('0');
        const recoveryOptions = await game.getInteractionOptions() as InteractionOption[];
        expect(recoveryOptions.map(option => option.value?.cardUid)).toEqual(expect.arrayContaining([
            'pride-winner-character',
            'pride-discard-character',
        ]));
        expect(recoveryOptions.some(option => option.value?.cardUid === 'pride-loser-character')).toBe(false);
        await game.screenshot('荣耀石-计分后赢家选择自己的角色', testInfo);
        await game.selectInteractionOptionBy(
            option => option.value?.cardUid === 'pride-discard-character',
            '荣耀石赢家取回弃牌堆角色',
        );
        await game.waitForNoInteraction(10000);

        const stateAfterChoice = await game.getState();
        expect(stateAfterChoice.core.players['0'].hand.map((card: { uid: string }) => card.uid)).toContain('pride-discard-character');
        expect(stateAfterChoice.core.players['0'].discard.some((card: { uid?: string }) => card.uid === 'pride-discard-character')).toBe(false);
        expect(stateAfterChoice.sys?.interaction?.current).toBeUndefined();
        await game.screenshot('荣耀石-赢家取回角色后状态收口', testInfo);
    });

    test('他活在你心中在真实牌桌逐个强化己方角色，不强化对手角色', async ({ page, game }, testInfo) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await game.openTestGame('smashup', {
            p0: 'lion_king,frozen',
            p1: 'pirates,ninjas',
            skipFactionSelect: true,
            skipInitialization: false,
        }, 45000);
        await game.setupScene({
            gameId: 'smashup',
            currentPlayer: '0',
            phase: 'playCards',
            player0: {
                factions: ['lion_king', 'frozen'],
                hand: [], deck: [],
                discard: [{ uid: 'he-lives-mufasa-discard', defId: 'lion_king_mufasa', type: 'minion', owner: '0' }],
            },
            player1: { factions: ['pirates', 'ninjas'], hand: [], deck: [], discard: [] },
            bases: [{
                defId: 'base_jungle_paradise',
                minions: [
                    { uid: 'he-lives-ally', defId: 'lion_king_nala', owner: '0', controller: '0', basePower: 4 },
                    { uid: 'he-lives-opponent', defId: 'lion_king_lion_cub', owner: '1', controller: '1', basePower: 2 },
                ],
                ongoingActions: [{ uid: 'he-lives-action', defId: 'lion_king_he_lives_in_you', ownerId: '0' }],
            }],
        });

        const allyBadge = page.getByTestId('su-minion-power-badge-he-lives-ally');
        await expect(allyBadge).toHaveText('+2', { timeout: 15000 });
        await expect(allyBadge).toHaveAttribute('title', /基础: 4[\s\S]*他活在你心中: \+2[\s\S]*= 6/);
        await expect(page.getByTestId('su-minion-power-badge-he-lives-opponent')).toHaveCount(0);
        await game.screenshot('他活在你心中-仅己方角色显示加二力量', testInfo);
    });
});
