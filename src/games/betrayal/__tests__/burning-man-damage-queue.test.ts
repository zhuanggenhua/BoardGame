import { expect, it } from 'vitest';
import {
    acknowledgeRecentRollForAllPlayers,
    applyBetrayalCommand,
    BETRAYAL_COMMANDS,
    createBetrayalScriptedRandom,
    exploreConfiguredEventByName,
    resolvePendingDamageForTest,
    setTestExplorerInventory,
    setTestTraitTrack,
} from './helpers/firstScenarioRuntimeHarness';

it('着火的人物理伤害触发头骨后，兔脚救回并确认才进入精神伤害', () => {
    let core = exploreConfiguredEventByName('着火的人', [1, 3, 2], (draft) => {
        draft.phase = 'haunt';
        draft.scenarioRuntime.hauntTriggered = true;
        draft.scenarioRuntime.hauntCardNumber = 1;
        draft.scenarioRuntime.hauntScenarioCardId = 'crimson-jack-returns';
        draft.scenarioRuntime.traitorPlayerId = '2';
        setTestTraitTrack(draft, '0', 'sanity', [1, 1, 1, 1, 1], 3, 3);
        setTestTraitTrack(draft, '0', 'might', [1], 0, 0);
        setTestExplorerInventory(draft, '0', [
            { id: 'armor', name: '盔甲', kind: 'omen' },
            { id: 'skull', name: '头骨', kind: 'omen' },
            { id: 'rope', name: '兔脚', kind: 'item' },
        ]);
    });
    expect(core.pendingDamageAllocation).toMatchObject({ damageKind: 'physical', originalAmount: 2, amount: 1 });
    core = resolvePendingDamageForTest(core, ['might'], 101, [3, 1, 1]);
    expect(core.recentRoll?.kind).toBe('deathPrevention');
    expect(core.pendingDamageAllocation).toBeNull();
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.USE_RABBIT_FOOT, '0',
        { cardId: 'rope', dieIndex: 1 }, 102, createBetrayalScriptedRandom(3));
    expect(core.scenarioRuntime.deadExplorerPlayerIds).not.toContain('0');
    expect(core.pendingDamageAllocation).toBeNull();
    core = acknowledgeRecentRollForAllPlayers(core);
    expect(core.pendingDamageAllocation).toMatchObject({ damageKind: 'mental', amount: 1 });
    core = resolvePendingDamageForTest(core, ['knowledge']);
    expect(core.pendingDamageAllocation).toBeNull();
});
