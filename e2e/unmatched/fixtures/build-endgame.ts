import { readFileSync } from 'node:fs';
import { loadGameData } from '../../../src/games/unmatched/data/gameDataLoader';
import { createMatch, advanceMatch, submitChoice } from '../../../src/games/unmatched/domain/engine/engine/match.mjs';
import { replay } from '../../../src/games/unmatched/domain/replay';
import type { UnmatchedCore } from '../../../src/games/unmatched/domain/core-types';
export function buildEndgame() {
const fixture=JSON.parse(readFileSync('e2e/unmatched/fixtures/kill-replay.json','utf8'));
const players=[{id:'P1',deckId:'AliceDeck'},{id:'P2',deckId:'MedusaDeck'}];
const match=createMatch({gameData:loadGameData(),boardId:'Marmoreal',seed:fixture.seed,players});
advanceMatch(match);
const history: UnmatchedCore['commandHistory']=[];
function play(playerId: 'P1'|'P2',choice: Record<string,any>){
  submitChoice(match,{...choice,playerId});
  history.push({seatId:playerId==='P1'?'0':'1',type:'UNMATCHED_SUBMIT_CHOICE',payload:{choice}});
}
function place(){while(match.pendingSelection?.type==='PlaceSidekick'){const p=match.pendingSelection;play(p.playerId,{spaceId:p.options[0].spaceId});}}
for(const {playerId,choice} of fixture.history.slice(0,-1)){place();play(playerId,choice);}
const core={seed:fixture.seed,boardId:'Marmoreal',tutorial:false,firstTimeHints:false,challengeId:null,startingPlayer:'P1',seats:players.map((p,i)=>({playerId:p.id,seatId:String(i),hero:p.deckId,isBot:false,ready:true})),commandHistory:history} as UnmatchedCore;
const before=replay(core);
return { core, before };
}

console.log(JSON.stringify(buildEndgame()));
