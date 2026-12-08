import fs from 'node:fs';
import {loadGameData} from '../../../src/games/unmatched/data/gameDataLoader';
import {createMatch,advanceMatch,submitChoice,getMatchSnapshot} from '../../../src/games/unmatched/domain/engine/engine/match.mjs';
const replay=JSON.parse(fs.readFileSync('e2e/unmatched/fixtures/kill-replay.json','utf8'));
const m=createMatch({gameData:loadGameData(),boardId:'Marmoreal',seed:replay.seed,autoPlaceFighters:true,players:[{id:'P1',deckId:'AliceDeck'},{id:'P2',deckId:'MedusaDeck'}]});advanceMatch(m);
for(const step of replay.history)submitChoice(m,{...step.choice,playerId:step.playerId});
const snap=getMatchSnapshot(m,'P1');const stats=snap.stats.P1;
if(!m.gameOver)throw Error('replay did not finish');
console.log(JSON.stringify({steps:replay.history.length,gameOver:!!m.gameOver,cardsPlayed:stats.cardsPlayed,sidekicksDefeated:stats.sidekicksDefeated,heroesDefeated:stats.heroesDefeated}));
