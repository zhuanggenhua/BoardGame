import { expect, it } from 'vitest';
import {
    acknowledgeRecentRollForAllPlayers,
    applyBetrayalCommand,
    BETRAYAL_COMMANDS,
    createBetrayalScriptedRandom,
    exploreConfiguredEventByName,
    setTestExplorerInventory,
    setTestTraitTrack,
} from './helpers/firstScenarioRuntimeHarness';

it('吊死鬼失败检定用兔脚改为成功后参与全通过奖励', () => {
    let core = exploreConfiguredEventByName('吊死鬼', [], (draft) => {
        setTestExplorerInventory(draft, '0', [{ id: 'rope', name: '兔脚', kind: 'item' }]);
        for (const trait of ['might', 'speed', 'knowledge', 'sanity'] as const) {
            setTestTraitTrack(draft, '0', trait, [1, 2, 2, 3, 4], 3);
        }
    });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait: 'might' }, 100,
        createBetrayalScriptedRandom(1, 1, 1), false);
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.USE_RABBIT_FOOT, '0', { cardId: 'rope', dieIndex: 0 }, 101,
        createBetrayalScriptedRandom(3));
    core = acknowledgeRecentRollForAllPlayers(core);
    for (const trait of ['speed', 'knowledge', 'sanity'] as const) {
        core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait }, 102,
            createBetrayalScriptedRandom(3, 3, 3));
        core = acknowledgeRecentRollForAllPlayers(core);
    }
    expect(core.pendingEventChoice?.effect.mode).toBe('chosenTrait');
    const before = core.currentExplorer.traitTracks.knowledge.position;
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait: 'knowledge' });
    expect(core.currentExplorer.traitTracks.knowledge.position).toBe(before + 1);
});

it('吊死鬼第四项检定从失败用兔脚改为通过后解锁全通过奖励', () => {
    let core = exploreConfiguredEventByName('吊死鬼', [], (draft) => {
        setTestExplorerInventory(draft, '0', [{ id: 'rope', name: '兔脚', kind: 'item' }]);
        for (const trait of ['might', 'speed', 'knowledge', 'sanity'] as const) {
            setTestTraitTrack(draft, '0', trait, [1, 2, 2, 3, 4], 3);
        }
    });
    for (const trait of ['might', 'speed', 'knowledge'] as const) {
        core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait }, 100,
            createBetrayalScriptedRandom(3, 3, 3));
        core = acknowledgeRecentRollForAllPlayers(core);
    }
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait: 'sanity' }, 104,
        createBetrayalScriptedRandom(1, 0, 0), false);
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.USE_RABBIT_FOOT, '0', { cardId: 'rope', dieIndex: 0 }, 105,
        createBetrayalScriptedRandom(3));
    core = acknowledgeRecentRollForAllPlayers(core);
    expect(core.pendingEventChoice?.effect.mode).toBe('chosenTrait');
    const before = core.currentExplorer.traitTracks.might.position;
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait: 'might' });
    expect(core.currentExplorer.traitTracks.might.position).toBe(before + 1);
});

it('吊死鬼第四项检定从通过用兔脚改为失败后正确扣减失败属性', () => {
    let core = exploreConfiguredEventByName('吊死鬼', [], (draft) => {
        setTestExplorerInventory(draft, '0', [{ id: 'rope', name: '兔脚', kind: 'item' }]);
        for (const trait of ['might', 'speed', 'knowledge', 'sanity'] as const) {
            setTestTraitTrack(draft, '0', trait, [1, 2, 2, 3, 4], 3);
        }
    });
    for (const trait of ['might', 'speed', 'knowledge'] as const) {
        core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait }, 200,
            createBetrayalScriptedRandom(3, 3, 3));
        core = acknowledgeRecentRollForAllPlayers(core);
    }
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait: 'sanity' }, 204,
        createBetrayalScriptedRandom(3, 1, 1), false);
    expect(core.pendingEventRollResolution?.nextPendingEventChoice?.effect.mode).toBe('chosenTrait');
    const sanityBefore = core.currentExplorer.traitTracks.sanity.position;
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.USE_RABBIT_FOOT, '0', { cardId: 'rope', dieIndex: 0 }, 205,
        createBetrayalScriptedRandom(1), false);
    expect(core.pendingEventRollResolution?.effect.mode).toBe('allTraitChecks');
    expect(core.pendingEventRollResolution?.nextPendingEventChoice).toBeUndefined();
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL, '0', {}, 206);
    expect(core.pendingEventChoice).toBeNull();
    expect(core.currentExplorer.traitTracks.sanity.position).toBe(sanityBefore - 1);
});

it('吊死鬼第四项检定在作祟阶段由通过重投为失败且降至骷髅格时触发死亡检定并可被骷髅护身符阻止', () => {
    let core = exploreConfiguredEventByName('吊死鬼', [], (draft) => {
        draft.phase = 'haunt';
        setTestExplorerInventory(draft, '0', [
            { id: 'rope', name: '兔脚', kind: 'item' },
            { id: 'skull', name: '骷髅', kind: 'omen' },
        ]);
        for (const trait of ['might', 'speed', 'knowledge'] as const) {
            setTestTraitTrack(draft, '0', trait, [0, 1, 2, 2, 3, 4], 4);
            draft.currentExplorer.traitTracks[trait].skullPosition = 0;
            draft.currentExplorer.traitTracks[trait].criticalPosition = 1;
        }
        setTestTraitTrack(draft, '0', 'sanity', [0, 2, 2, 3, 4], 1);
        draft.currentExplorer.traitTracks.sanity.skullPosition = 0;
        draft.currentExplorer.traitTracks.sanity.criticalPosition = 1;
    });
    for (const trait of ['might', 'speed', 'knowledge'] as const) {
        core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait }, 300,
            createBetrayalScriptedRandom(3, 3, 3));
        core = acknowledgeRecentRollForAllPlayers(core);
    }
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { trait: 'sanity' }, 304,
        createBetrayalScriptedRandom(3, 1), false);
    expect(core.pendingEventRollResolution?.nextPendingEventChoice?.effect.mode).toBe('chosenTrait');
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.USE_RABBIT_FOOT, '0', { cardId: 'rope', dieIndex: 0 }, 305,
        createBetrayalScriptedRandom(1), false);
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL, '0', {}, 306,
        createBetrayalScriptedRandom(3, 3, 1), false);
    expect(core.recentRoll?.kind).toBe('deathPrevention');
    expect(core.recentRoll?.latestLabel).toBe('阻止死亡');
    expect(core.currentExplorer.traitTracks.sanity.position).toBe(1);
    expect(core.scenarioRuntime.deadExplorerPlayerIds).not.toContain('0');
});
