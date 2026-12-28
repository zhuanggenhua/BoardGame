import { readFileSync } from 'node:fs';
import { loadGameData } from '../../../src/games/unmatched/data/gameDataLoader';
import { createMatch, advanceMatch, submitChoice } from '../../../src/games/unmatched/domain/engine/engine/match.mjs';
import { replay } from '../../../src/games/unmatched/domain/replay';
import type { UnmatchedCore } from '../../../src/games/unmatched/domain/core-types';

const fixture = JSON.parse(readFileSync('e2e/unmatched/fixtures/kill-replay.json', 'utf8'));
const players = [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }];
const gameData = loadGameData();

// Capture the engine's deterministic automatic setup so the replay includes the
// same legal sidekick placements as the existing fixed gameplay history.
const automaticSetup = createMatch({ gameData, boardId: 'Marmoreal', seed: fixture.seed, autoPlaceFighters: true, players });
advanceMatch(automaticSetup);
if (automaticSetup.pendingSelection?.type === 'ChoicePrompt') {
  submitChoice(automaticSetup, { ...fixture.history[0].choice, playerId: fixture.history[0].playerId });
}
const startingSpaceByFighter = new Map(
  [...automaticSetup.entitiesById.values()]
    .filter((entity: any) => entity.id.includes('_sk_'))
    .map((fighter: any) => [fighter.id, fighter.parent?.id]),
);

const match = createMatch({ gameData, boardId: 'Marmoreal', seed: fixture.seed, players });
advanceMatch(match);
const commandHistory: UnmatchedCore['commandHistory'] = [];
function play(playerId: 'P1' | 'P2', choice: Record<string, any>) {
  submitChoice(match, { ...choice, playerId });
  commandHistory.push({
    seatId: playerId === 'P1' ? '0' : '1',
    type: 'UNMATCHED_SUBMIT_CHOICE',
    payload: { choice },
  });
}

function placeSidekicks() {
  while (match.pendingSelection?.type === 'PlaceSidekick') {
    const pending = match.pendingSelection;
    const spaceId = startingSpaceByFighter.get(pending.fighterId);
    if (typeof spaceId !== 'string' || !pending.spaceIds.includes(spaceId)) {
      throw new Error(`Missing deterministic legal starting space for ${pending.fighterId}`);
    }
    play(pending.playerId, { spaceId });
  }
}

let prefixLength = 0;
for (const step of fixture.history.slice(0, 6)) {
  placeSidekicks();
  play(step.playerId, step.choice);
  prefixLength += 1;
  if (match.pendingSelection?.type === 'ChooseDefense') break;
}

const core = {
  seed: fixture.seed,
  boardId: 'Marmoreal',
  tutorial: false,
  firstTimeHints: false,
  challengeId: null,
  startingPlayer: 'P1',
  seats: players.map((player, index) => ({ playerId: player.id, seatId: String(index), hero: player.deckId, isBot: false, ready: true })),
  commandHistory,
} as UnmatchedCore;
const projection = replay(core);
if (match.pendingSelection?.type !== 'ChooseDefense' || projection.views['1']?.pendingSelection?.type !== 'ChooseDefense') {
  throw new Error('Fixed replay prefix did not reach defense for both live match and replay projection');
}
console.log(JSON.stringify({ core, projection, prefixLength, pending: match.pendingSelection }));
