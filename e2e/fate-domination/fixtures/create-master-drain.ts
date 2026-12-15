import { readFileSync } from 'node:fs';
import { createSeededRandom, executePipeline } from '../../../src/engine';
import { FateDominationDomain } from '../../../src/games/fate-domination/domain';
import { FATE_SITUATIONS } from '../../../src/games/fate-domination/data';
import { engineConfig } from '../../../src/games/fate-domination/game';
import type { FateState } from '../onlineRepresentativeBoard';

const ids = ['0', '1', '2'];
const random = createSeededRandom('fate-drain-ui');
let state = JSON.parse(readFileSync(0, 'utf8')) as FateState;
state.core.phase = 'battle'; state.core.round = 3; state.core.currentPlayerId = '0';
state.core.turnOrder = ids; state.core.currentTurnIndex = 0; state.core.phaseCompletedPlayerIds = [];
state.core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
for (const id of ids) Object.assign(state.core.players[id], { locationId: 'miyama', mana: id === '1' ? 1 : 5 });
state.core.players['0'].masterId = 'm_zouken';
state.core.battlefield.miyama.playerIds = ids; state.core.battlefield.miyama.eventCards = [];
state.core.currentEvents = { miyama: [], shinto: [] };
state.core.ruleState.modifiers.push({ id: 'drain-test-power', source: { sourceId: 'test', sourceKind: 'rule', ownerId: '0', controllerId: '0' }, kind: 'power-transform', selector: 'total', target: 'self', operation: 'add', value: 100 });
const apply = (type: string, playerId: string, payload: Record<string, unknown>) => {
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type, playerId, payload }, random, ids);
    if (!result.success) throw new Error(`${type}: ${result.error ?? ''}`);
    state = result.state;
};
for (const id of ids) apply('ADVANCE_PHASE', id, {});
for (const locationId of ['miyama', 'shinto', 'recon']) {
    if (state.sys.interaction.current) break;
    apply('RESOLVE_LOCATION', state.core.currentPlayerId, { locationId });
}
if (state.sys.interaction.current?.data.sourceId !== 'fate:zouken-drain') throw new Error('汲魔交互未产生');
process.stdout.write(JSON.stringify(state));
