import { createSeededRandom, executeAutomaticSystemFlow, executePipeline } from '../../src/engine/pipeline';
import { createMatchSetupState } from '../../src/engine/transport/matchSetupStateFactory';
import { FLOW_COMMANDS } from '../../src/engine/systems/FlowSystem';
import { engineConfig } from '../../src/games/mage-wars/game';
import { MAGE_WARS_COMMANDS, type MageWarsCommand } from '../../src/games/mage-wars/domain';
import { buildMageWarsTutorialSetupData } from '../../src/games/mage-wars/tutorialStart';

const playerIds = ['0', '1'];
const initial = createMatchSetupState({
    engineConfig,
    matchID: 'mage-wars:tutorial-opening-chain',
    playerIds,
    seed: 'mage-wars:tutorial-opening-chain',
    setupData: buildMageWarsTutorialSetupData(),
}).state;
const random = createSeededRandom('mage-wars-tutorial-opening');
let state = executeAutomaticSystemFlow(engineConfig, initial, random, playerIds, { maxRounds: 10 }).state;

function run(type: string, playerId: string, payload: Record<string, unknown> = {}) {
    const result = executePipeline(engineConfig, state, { type, playerId, payload } as MageWarsCommand, random, playerIds);
    if (!result.success) throw new Error(`${type} by ${playerId}: ${result.error}`);
    state = result.state;
    console.log(JSON.stringify({ round: state.core.turnNumber, phase: state.sys.phase, actor: state.core.phaseActorId, type, playerId, payload, events: result.events.map(event => event.type) }));
}

console.log(JSON.stringify({ round: state.core.turnNumber, phase: state.sys.phase, players: state.core.players }));
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '0', { spellCardIds: [2819] });
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '1', { spellCardIds: [2814] });
for (let i = 0; i < 8 && state.sys.phase !== 'creatureAction'; i += 1) {
    run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
}
if (state.sys.phase !== 'creatureAction') throw new Error('First creature action was not reached');
run(MAGE_WARS_COMMANDS.CAST_SPELL, '0', { spellCardId: 2819, manaCost: 9, targetZoneId: 'a3' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '0');
run(MAGE_WARS_COMMANDS.CAST_SPELL, '1', { spellCardId: 2814, manaCost: 13, targetZoneId: 'd1' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '1');
while (state.sys.phase !== 'planning') {
    run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
}
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '0', { spellCardIds: [] });
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '1', { spellCardIds: [] });
while (state.sys.phase !== 'creatureAction') {
    run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
}
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '1', { objectId: 'mwobj-1-2814-1', toZoneId: 'c1' });
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '1', { objectId: 'mwobj-1-2814-1', toZoneId: 'b1' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '1');
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '0', { objectId: 'mwobj-0-2819-1', toZoneId: 'a2' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '0');
while (state.sys.phase === 'creatureAction') {
    const actor = state.core.phaseActorId ?? state.core.currentPlayerId;
    run(MAGE_WARS_COMMANDS.CREATURE_NO_ACTION, actor);
    run(FLOW_COMMANDS.ADVANCE_PHASE, actor);
}
while (state.sys.phase !== 'planning') {
    run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
}
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '0', { spellCardIds: [] });
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '1', { spellCardIds: [] });
while (state.sys.phase !== 'creatureAction') {
    run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
}
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '0', { objectId: 'mwobj-0-2819-1', toZoneId: 'a3' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '0');
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '1', { objectId: 'mwobj-1-2814-1', toZoneId: 'a1' });
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '1', { objectId: 'mwobj-1-2814-1', toZoneId: 'a2' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '1');
while (state.sys.phase === 'creatureAction') {
    const actor = state.core.phaseActorId ?? state.core.currentPlayerId;
    run(MAGE_WARS_COMMANDS.CREATURE_NO_ACTION, actor);
    run(FLOW_COMMANDS.ADVANCE_PHASE, actor);
}
while (state.sys.phase !== 'planning') run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '0', { spellCardIds: [] });
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '1', { spellCardIds: [] });
while (state.sys.phase !== 'creatureAction') run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
run(MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT, '1', { objectId: 'mwobj-1-2814-1', toZoneId: 'a3' });
run(MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, '1', { attackerObjectId: 'mwobj-1-2814-1', attackProfileId: 'attack-0', targetObjectId: 'mwobj-0-2819-1' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '1');
run(MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK, '0', { attackerObjectId: 'mwobj-0-2819-1', attackProfileId: 'attack-0', targetObjectId: 'mwobj-1-2814-1' });
run(FLOW_COMMANDS.ADVANCE_PHASE, '0');
while (state.sys.phase === 'creatureAction') {
    const actor = state.core.phaseActorId ?? state.core.currentPlayerId;
    run(MAGE_WARS_COMMANDS.CREATURE_NO_ACTION, actor);
    run(FLOW_COMMANDS.ADVANCE_PHASE, actor);
}
while (state.sys.phase !== 'planning') run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '0', { spellCardIds: [3402] });
run(MAGE_WARS_COMMANDS.PLAN_SPELLS, '1', { spellCardIds: [] });
while (state.sys.phase !== 'creatureAction') run(FLOW_COMMANDS.ADVANCE_PHASE, state.core.phaseActorId ?? state.core.currentPlayerId);
run(MAGE_WARS_COMMANDS.CREATURE_NO_ACTION, '0');
run(FLOW_COMMANDS.ADVANCE_PHASE, '0');
run(MAGE_WARS_COMMANDS.CREATURE_NO_ACTION, '1');
run(FLOW_COMMANDS.ADVANCE_PHASE, '1');
console.log('GUARD_STATE ' + JSON.stringify({ wolf: state.core.objects['mwobj-0-2819-1'], unicorn: state.core.objects['mwobj-1-2814-1'] }));
run(MAGE_WARS_COMMANDS.GUARD, '0', { objectId: 'mwobj-0-2819-1' });
run(MAGE_WARS_COMMANDS.CAST_SPELL, '0', { spellCardId: 3402, manaCost: 5, targetObjectId: 'mwobj-0-2819-1' });
