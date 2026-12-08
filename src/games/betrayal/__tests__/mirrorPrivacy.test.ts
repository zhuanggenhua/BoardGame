import { describe, expect, it } from 'vitest';
import { createInitialSystemState } from '../../../engine';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { engineConfig } from '../game';
import { triggerUponReflectionHaunt } from './helpers/firstScenarioRuntimeHarness';

describe('镜中秘密的客户端投影', () => {
  it('英雄和旁观者的事件流及撤回快照不包含秘密，揭秘者仍能读取', () => {
    const core = triggerUponReflectionHaunt();
    const secret = core.scenarioRuntime.uponReflection!.secretCombination!;
    const sys = createInitialSystemState(core.playerIds, engineConfig.systems, engineConfig.systemsConfig);
    sys.eventStream.entries = [{ id: 1, event: { type: 'EVENT_CHOICE_RESOLVED', payload: { uponReflectionSetup: core.scenarioRuntime.uponReflection }, timestamp: 1 } }];
    sys.undo.snapshots = [{ core, sys: { undo: { snapshots: [] } } }];
    const state = { core, sys };
    const hero = applyPlayerViewToState(engineConfig, state, '1');
    const revealer = applyPlayerViewToState(engineConfig, state, '0');
    const spectator = applyPlayerViewToState(engineConfig, state, null);
    const secretText = JSON.stringify(secret);
    expect(JSON.stringify(hero)).not.toContain(secretText);
    expect(JSON.stringify(spectator)).not.toContain(secretText);
    expect(JSON.stringify(revealer)).toContain(secretText);
    expect(sys.eventStream.entries[0].event.payload).toMatchObject({ uponReflectionSetup: { secretCombination: secret } });
  });
});
