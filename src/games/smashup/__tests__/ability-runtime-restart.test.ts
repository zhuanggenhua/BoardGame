import { describe, expect, it, vi } from 'vitest';

describe('行动运行时续接恢复', () => {
    it.each(['current', 'composed'] as const)('传送门待选状态经模块重载后可重建 %s 续接并完成选择', async (format) => {
        const abilities = await import('../abilities');
        const helpers = await import('./helpers');
        const runner = await import('./testRunner');
        const { SU_COMMANDS, SU_EVENTS } = await import('../domain/types');
        abilities.resetAbilityInit();
        abilities.initAllAbilities();
        const initial = helpers.makeMatchState(helpers.makeState({
            currentPlayerIndex: 0,
            players: {
                '0': helpers.makePlayer('0', { factions: ['wizards', 'dragons'],
                    hand: [helpers.makeCard('portal', 'wizard_portal', 'action', '0')],
                    deck: [helpers.makeCard('top', 'wizard_neophyte', 'minion', '0')] }),
                '1': helpers.makePlayer('1', { factions: ['aliens', 'robots'] }),
            },
            bases: [helpers.makeBase('base_a', [])],
        }));
        const played = runner.runCommand(initial, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'portal' } });
        expect(played.success, played.error).toBe(true);
        const instanceId = played.finalState.core.resolvingActions?.find(item => item.card.uid === 'portal')?.instanceId;
        expect(instanceId).toBeDefined();
        const option = helpers.getSimpleChoicePrompt(played.finalState, 'wizard_portal_pick').options
            .find((item: any) => item.value?.cardUid === 'top');
        expect(option).toBeTruthy();
        const snapshot = JSON.parse(JSON.stringify(played.finalState));
        if (format === 'composed') {
            const continuation = helpers.getPromptHandlerData(helpers.getFirstPrompt(snapshot)).runtimePrompt.continuation;
            const adapterId = `context-adapter-json:${encodeURIComponent(continuation.nextProgramId)}`;
            continuation.nextProgramId = `sequence-json:${encodeURIComponent(JSON.stringify([adapterId]))}`;
        }

        // 模块重载清空进程内程序表；新模块只能从启动注册和快照重建续接。
        vi.resetModules();
        const restartedAbilities = await import('../abilities');
        const restartedHelpers = await import('./helpers');
        restartedAbilities.resetAbilityInit();
        restartedAbilities.initAllAbilities();
        const resolved = restartedHelpers.respondToPromptOptions(snapshot, [option.id], '0');
        expect(resolved.success, resolved.error).toBe(true);
        expect(resolved.finalState.core.players['0'].hand.some(card => card.uid === 'top')).toBe(true);
        expect(resolved.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.completed.includes('runtime:body'))).toBe(true);
        expect(resolved.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_FINALIZED
            && event.payload.instanceId === instanceId)).toBe(true);
        expect(resolved.finalState.core.players['0'].discard.filter(card => card.uid === 'portal')).toHaveLength(1);
    });

    it('连续两次选择可分别在模块重载后恢复后续程序', async () => {
        const abilities = await import('../abilities');
        const helpers = await import('./helpers');
        const runner = await import('./testRunner');
        const { SU_COMMANDS, SU_EVENTS } = await import('../domain/types');
        abilities.resetAbilityInit();
        abilities.initAllAbilities();
        const initial = helpers.makeMatchState(helpers.makeState({
            currentPlayerIndex: 0,
            players: {
                '0': helpers.makePlayer('0', { factions: ['geeks', 'dragons'], hand: [helpers.makeCard('banned', 'geeks_banned_list', 'action', '0')] }),
                '1': helpers.makePlayer('1', { factions: ['wizards', 'aliens'], hand: [helpers.makeCard('target-1', 'wizard_neophyte', 'minion', '1')] }),
                '2': helpers.makePlayer('2', { factions: ['pirates', 'robots'], hand: [helpers.makeCard('target-2', 'pirate_first_mate', 'minion', '2')] }),
            },
            turnOrder: ['0', '1', '2'], bases: [helpers.makeBase('base_a', [])],
        }));
        const played = runner.runCommand(initial, { type: SU_COMMANDS.PLAY_ACTION, playerId: '0', payload: { cardUid: 'banned' } });
        expect(played.success, played.error).toBe(true);
        const firstOption = helpers.getSimpleChoicePrompt(played.finalState, 'geeks_banned_list').options
            .find((item: any) => item.value?.defId === 'wizard_neophyte');
        expect(firstOption).toBeTruthy();
        const firstSnapshot = JSON.parse(JSON.stringify(played.finalState));
        vi.resetModules();
        const firstAbilities = await import('../abilities');
        const firstHelpers = await import('./helpers');
        firstAbilities.resetAbilityInit();
        firstAbilities.initAllAbilities();
        const first = firstHelpers.respondToPrompt(firstSnapshot, firstOption.id, '0');
        expect(first.success, first.error).toBe(true);
        expect(first.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED && event.payload.completed.length)).toBe(false);
        const secondOption = firstHelpers.getSimpleChoicePrompt(first.finalState, 'geeks_banned_list').options
            .find((item: any) => item.value?.defId === 'pirate_first_mate');
        expect(secondOption).toBeTruthy();
        const secondSnapshot = JSON.parse(JSON.stringify(first.finalState));
        vi.resetModules();
        const secondAbilities = await import('../abilities');
        const secondHelpers = await import('./helpers');
        secondAbilities.resetAbilityInit();
        secondAbilities.initAllAbilities();
        const second = secondHelpers.respondToPrompt(secondSnapshot, secondOption.id, '0');
        expect(second.success, second.error).toBe(true);
        expect(second.events.some(event => event.type === SU_EVENTS.ACTION_RESOLUTION_WORK_UPDATED
            && event.payload.completed.includes('runtime:body'))).toBe(true);
    });
});
