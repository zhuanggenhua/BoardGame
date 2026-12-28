import { readFileSync, writeFileSync } from 'node:fs';
import { loadGameData } from '../../../src/games/unmatched/data/gameDataLoader';
import { createMatch, advanceMatch, submitChoice } from '../../../src/games/unmatched/domain/engine/engine/match.mjs';

const replay = JSON.parse(readFileSync('e2e/unmatched/fixtures/kill-replay.json', 'utf8'));
const match = createMatch({ gameData: loadGameData(), boardId: 'Marmoreal', seed: replay.seed, autoPlaceFighters: true, players: [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }] });
advanceMatch(match);
for (let index = 0; index < replay.history.length; index += 1) {
  const step = replay.history[index];
  submitChoice(match, { ...step.choice, playerId: step.playerId });
  if (match.pendingSelection?.type === 'ChooseDefense') {
    const result = { prefix: index + 1, playerId: match.pendingSelection.playerId, pending: match.pendingSelection };
    writeFileSync('temp/unmatched-defense-prefix.json', JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ prefix: result.prefix, playerId: result.playerId, pending: result.pending }));
    process.exit(0);
  }
}
throw new Error('replay has no defense prefix');
