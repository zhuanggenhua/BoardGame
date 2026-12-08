import { scenarioData } from './scenario-data.mjs';
import { phase3Truth } from './phase3-truth.mjs';
import { getAttr, setAttr, moveEntity, playerDeck, playerHand, playerHero, playerFighters, playerActiveFighters, isSidekick, fighterSpace } from './queries.mjs';
export const tutorialConfig = Object.freeze({ boardId: 'Sarpedon', decks: ['AliceDeck','MedusaDeck'], bot: true, seed: 1, tutorial: true });

// 对白断点与真实引擎输入交织；确认对白不会代替任何机动、出牌或战斗结算。
export function tutorialScript() {
  const steps = [];
  let turn = 0;
  const say = (...numbers) => steps.push(...numbers.map(n => ({ type: 'say', turn, key: turn ? `tutorial.turn${turn}.${n}` : `tutorial.setup${n}` })));
  const input = (kind, data = {}) => steps.push({ type: 'input', turn, kind, ...data });
  const wait = (event, timing = null) => steps.push({ type: 'wait', turn, event, timing });
  const begin = n => { turn = n; wait('TurnStarted'); };
  const move = (fighter, spaceIndex, ordinal = 0) => input('move', { fighter, spaceIndex, ordinal });
  const attack = (card, fighter, target, ordinal = 0) => input('attack', { card, fighter, target, ordinal });
  const defend = card => input('defend', { card });
  const end = () => { wait('CombatCompleted'); input('endTurn'); };
  say(2,3,4,5,6);
  begin(1);say(1,2);input('maneuver');say(3,4,5);move('TheJabberwock',19);say(6);move('Alice',27);input('confirmManeuver');
  say(7);attack('JawsThatBite','TheJabberwock','Medusa');say(8,9);defend('Dash_Medusa');say(10,11,12,14);wait('CombatDamageResolved');
  say(15,16,17);move('Medusa',24);say(18);wait('CombatCompleted');say(19);input('endTurn');
  begin(2);input('gaze',{target:null});say(1,2,3);attack('Snipe','Medusa','TheJabberwock');say(4,5);defend('Feint_Alice');say(6);wait('CombatWindowResolved','Immediate');say(7,8);wait('CombatDamageResolved');say(9,10);wait('CombatCompleted');
  input('maneuver');move('Harpy',21,0);move('Harpy',26,1);move('Harpy',13,2);input('confirmManeuver');input('endTurn');
  begin(3);say(1,2);input('scheme',{card:'DrinkMe'});wait('PostChangeSize');say(3,4,5,6,7,8);
  attack('ImLateImLate','Alice','Harpy',1);say(9);defend(null);wait('CombatDamageResolved');say(10,11);move('Alice',25);wait('CombatCompleted');say(12);input('endTurn');
  begin(4);say(1);input('gaze',{target:'Alice'});wait('PostDamage');say(2,3);attack('ClutchingClaws','Harpy','TheJabberwock',0);say(4);defend(null);wait('CombatDamageResolved');say(5,6);input('discard',{card:'LookingGlass'});wait('CombatCompleted');say(7);
  input('maneuver');move('Medusa',12);move('Harpy',11,0);move('Harpy',14,2);input('confirmManeuver');input('endTurn');
  begin(5);say(1,2,3);input('maneuver');input('boost',{card:'Skirmish_Alice'});move('Alice',13);input('confirmManeuver');say(4,5,6);
  attack('MomentousShift_Alice','Alice','Medusa');defend('HissandSlither');wait('CombatWindowResolved','DuringCombat');say(8,9);wait('CombatDamageResolved');say(10,11);input('discard',{card:'ManxomeFoe'});end();
  begin(6);input('gaze',{target:null});say(1);input('scheme',{card:'WingedFrenzy'});move('Medusa',10);move('Harpy',24,0);input('confirmMove');input('resurrect');
  say(3);attack('GazeofStone','Medusa','Alice');say(4);defend('MomentousShift_Alice');wait('CombatDamageResolved');say(5,6,7);wait('CombatCompleted');say(8,9);input('endTurn');
  steps.push({type:'complete',turn:6,key:'tutorial.complete'});
  for (const step of steps.filter(s=>s.type==='say')) {
    const states = phase3Truth.tutorialStates[step.turn ? `TutorialTurn${step.turn}States` : 'TutorialSetupStates'];
    step.sourceState = step.turn ? `Say${step.key.split('.').at(-1)}` : `SaySetup${step.key.replace('tutorial.setup','')}`;
    if (!states.includes(step.sourceState)) {
      const literal = `StringLiteral:${step.key}`;
      if (!phase3Truth.tutorialTurnsClean[`turn${step.turn}`]?.includes(literal)) throw new Error(`原版教程状态缺失：${step.key}`);
      step.sourceState = literal;
    }
  }
  return steps;
}

function stackDeck(deck, top, bottom = []) {
  const remaining = [...deck.children];
  const take = id => { const i = remaining.findIndex(c => c.cardId === id); if (i < 0) throw new Error(`教程牌序缺少 ${id}`); return remaining.splice(i,1)[0]; };
  const first = top.map(take), last = bottom.map(take);
  deck.children = [...first, ...remaining, ...last];
}

export function initializeTutorial(match, api) {
  const t = phase3Truth.tutorialSetupTruth;
  if (match.board.id !== t.battlefield || getAttr(match.players[0], 'DeckID') !== 'AliceDeck' || getAttr(match.players[1], 'DeckID') !== 'MedusaDeck') throw new Error('教程必须使用 Sarpedon / Alice / Medusa');
  for (const p of match.players) api.shuffle(p);
  stackDeck(playerDeck(match.players[0]),t.humanDeckTopOrder);
  stackDeck(playerDeck(match.players[1]),t.aiDeckTopOrder,t.aiDeckBottomOrder);
  const [human, ai] = match.players, alice = playerHero(match,human), medusa = playerHero(match,ai);
  moveEntity(alice,match.spacesByIndex.get(t.humanHero.spaceIndex));setAttr(alice,'Big',false);
  moveEntity(playerFighters(match,human).find(isSidekick),match.spacesByIndex.get(t.humanSidekick.spaceIndex));
  moveEntity(medusa,match.spacesByIndex.get(t.aiHero.spaceIndex));
  playerFighters(match,ai).filter(isSidekick).forEach((f,i)=>moveEntity(f,match.spacesByIndex.get(t.aiSidekicks[i].spaceIndex)));
  for(const p of match.players){api.draw(p,t.startingHandSize);setAttr(p,'CompletedSetup',true);}
  match.setupQueue = [];
  match.tutorial = { steps:tutorialScript(), index:0, history:[], seenFTT:[], firstTimeQueue:[], turnStarts:{}, lastInputSeq:0, completed:false, summaryClosed:false, suspended:null };
}

export function initializeTutorialHints(match) {
  match.tutorial = { steps:[], index:0, history:[], seenFTT:[], firstTimeQueue:[], turnStarts:{}, lastInputSeq:0, completed:true, summaryClosed:true, suspended:null };
}

function currentStep(match) { return match.tutorial?.steps[match.tutorial.index]; }
function consume(match) { const t=match.tutorial;t.history.push({index:t.index,...t.steps[t.index]});t.index++; }
export function tutorialEvent(match, event) {
  const t=match.tutorial;if(!t)return;
  if(event.event==='TurnStarted')t.turnStarts[event.turn]=event.seq;
  const once = (...keys) => { for(const key of keys)if(!t.seenFTT.includes(key)){t.seenFTT.push(key);t.firstTimeQueue.push(key);} };
  if(event.event==='PostDefeat'){
    const f=match.entitiesById.get(event.fighterId);
    if(f?.ownerId===match.players[0].id && isSidekick(f) && !playerActiveFighters(match,match.players[0]).some(isSidekick))once('ftt.lastsidekick');
  }
  if(event.event==='TutorialExhaustion' && event.playerId===match.players[0].id)once('ftt.exhaust');
  if(event.event==='TutorialHandLimit' && event.playerId===match.players[0].id)once('ftt.hand.limit');
  if(event.event==='TutorialDoor')once('ftt.doors.1','ftt.doors.2','ftt.doors.3','ftt.doors.4');
  if(event.event==='TutorialSecretPassage')once('ftt.secretpassage');
  // 原版 Turn6 安装的三个后续提示，只在脚本结束后的自由对局中触发。
  if(t.steps.length && t.summaryClosed){
    if(event.event==='PreManeuver' && event.playerId===match.players[0].id)once('tutorial.trigger.maneuver');
    if(event.event==='PostDamage' && !event.isCombatDamage && match.entitiesById.get(event.sourceId)?.archId.endsWith('.Medusa') && match.entitiesById.get(event.fighterId)?.ownerId===match.players[0].id)once('tutorial.trigger.medusa');
    if(event.event==='CardMoz' && match.entitiesById.get(event.cardId)?.cardId==='Regroup_Alice' && match.entitiesById.get(event.cardId)?.ownerId===match.players[0].id)once('tutorial.trigger.regroup');
  }
}

function message(match,key,complete=false) {
  const t=match.tutorial;
  if(match.pendingSelection?.type==='TutorialMessage')return true;
  t.suspended=match.pendingSelection;
  match.pendingSelection={id:`tutorial_${t.index}_${key}`,type:'TutorialMessage',playerId:match.players[0].id,key,complete};
  return true;
}
export function pauseTutorial(match) {
  const t=match.tutorial;if(!t || match.pendingSelection?.type==='TutorialMessage')return Boolean(t && match.pendingSelection?.type==='TutorialMessage');
  if(match.gameOver && !t.completed){t.completed=true;return message(match,match.winnerPlayerIds.includes(match.players[0].id)?'tutorial.trigger.win':'tutorial.trigger.lose',true);}
  if(t.completed && t.summaryClosed)return t.firstTimeQueue.length ? message(match,t.firstTimeQueue[0]) : false;
  while(currentStep(match)?.type==='wait'){
    const step=currentStep(match),start=step.event==='TurnStarted' ? 0 : Math.max(t.lastInputSeq,t.turnStarts[step.turn]??0);
    const found=match.events.some(e=>e.event===step.event && e.seq>start && (!step.timing||e.timing===step.timing) && (step.event!=='TurnStarted'||e.turn===step.turn));
    if(!found)return false;consume(match);
  }
  if(t.firstTimeQueue.length)return message(match,t.firstTimeQueue[0]);
  const step=currentStep(match);
  if(step?.type==='say')return message(match,step.key);
  if(step?.type==='complete'){t.completed=true;return message(match,step.key,true);}
  return false;
}

export function acknowledgeTutorial(match) {
  const t=match.tutorial,p=match.pendingSelection;
  if(p?.type!=='TutorialMessage')throw new Error('当前没有教程对白');
  if(t.firstTimeQueue[0]===p.key)t.firstTimeQueue.shift();
  else if(p.complete){if(currentStep(match)?.type==='complete')consume(match);t.summaryClosed=true;if(match.gameOver)t.suspended=null;}
  else consume(match);
  match.pendingSelection=t.suspended;t.suspended=null;
}

function fighter(match, name, ordinal = 0) { return match.players.flatMap(p=>playerFighters(match,p)).filter(f=>f.archId.endsWith(`.${name}`))[ordinal]; }
function findCard(match, pending, id) {
  const options=pending.options??pending.boostCards??[];
  return options.find(o=>match.entitiesById.get(o.cardId??o.id)?.cardId===id);
}

export function tutorialRecommendedChoice(match, pending = match.pendingSelection) {
  const t=match.tutorial;if(!t || !pending)return null;
  if(pending.type==='TutorialMessage')return {tutorialNext:true};
  if(t.completed)return null;
  const s=currentStep(match);if(s?.type!=='input')return null;
  const actor=fighter(match,s.fighter,s.fighter==='Harpy'?s.ordinal:0),target=fighter(match,s.target,s.kind==='attack'&&s.target==='Harpy'?s.ordinal:0);
  if(s.kind==='gaze' && pending.type==='SelectEntities' && pending.promptKey==='KillerGaze')return s.target ? {selectedIds:[target.id]} : {selectedIds:[],skip:true};
  if(s.kind==='maneuver'&&pending.type==='ChooseAction')return pending.options.some(o=>o.kind==='maneuver')?{kind:'maneuver'}:null;
  if(['attack','scheme'].includes(s.kind)&&pending.type==='ChooseAction'){
    const o=findCard(match,pending,s.card);if(!o)return null;
    if(s.kind==='scheme')return {kind:'scheme',cardId:o.cardId,casterId:o.casterIds[0]};
    const g=o.targets.find(g=>g.defenderId===target?.id&&g.attackerIds.includes(actor?.id));
    return g?{kind:'attack',cardId:o.cardId,attackerId:actor.id,defenderId:target.id}:null;
  }
  if(s.kind==='defend'&&pending.type==='ChooseDefense'){
    if(s.card===null)return {cardId:null};const o=findCard(match,pending,s.card);return o?{cardId:o.cardId}:null;
  }
  if(s.kind==='move'&&['ManeuverStep','FreeMoveStep'].includes(pending.type)){
    const f=pending.movableFighters.find(f=>f.fighterId===actor?.id),space=match.spacesByIndex.get(s.spaceIndex);
    return f?.spaceIds.includes(space?.id)?{kind:'moveFighter',fighterId:actor.id,spaceId:space.id,spaceIndex:s.spaceIndex}:null;
  }
  if(s.kind==='boost'&&pending.type==='ManeuverStep'){
    const o=(pending.boostCards??[]).find(o=>match.entitiesById.get(o.cardId)?.cardId===s.card);return o?{kind:'boostCard',cardId:o.cardId}:null;
  }
  if(s.kind==='confirmManeuver'&&pending.type==='ManeuverStep')return {kind:'confirmManeuver'};
  if(s.kind==='confirmMove'&&pending.type==='FreeMoveStep'&&pending.canConfirm)return {kind:'confirmMove'};
  if(s.kind==='endTurn'&&pending.type==='ConfirmEndTurn')return {confirm:true};
  if(s.kind==='discard'&&pending.type==='SelectEntities'){
    const o=findCard(match,pending,s.card);return o?{selectedIds:[o.id]}:null;
  }
  if(s.kind==='resurrect'&&pending.type==='SelectEntities'){
    const o=pending.options.find(o=>o.spaceIndex===12)??pending.options.find(o=>match.entitiesById.get(o.id)?.archId?.endsWith('.Harpy'));
    return o?{selectedIds:[o.id]}:null;
  }
  return null;
}

export function restrictTutorialSelection(match) {
  const t=match.tutorial,p=match.pendingSelection;if(!t||t.completed||!p||p.type==='TutorialMessage')return;
  const c=tutorialRecommendedChoice(match,p),step=currentStep(match);
  if(!c)throw new Error(`教程步骤 ${t.index} ${JSON.stringify(step)} 无法匹配 ${p.type}`);
  p.tutorialChoice=c;
  if(p.type==='ChooseAction')p.options=p.options.filter(o=>o.kind===c.kind&&(!c.cardId||o.cardId===c.cardId)).map(o=>o.kind!=='attack'?o:{...o,targets:o.targets.filter(g=>g.defenderId===c.defenderId).map(g=>({...g,attackerIds:[c.attackerId]}))});
  if(p.type==='ChooseDefense'){p.options=p.options.filter(o=>o.cardId===c.cardId);p.canPass=c.cardId===null;}
  if(['ManeuverStep','FreeMoveStep'].includes(p.type)){
    p.movableFighters=p.movableFighters.filter(f=>f.fighterId===c.fighterId).map(f=>({...f,spaceIds:[c.spaceId],spaceIndices:[c.spaceIndex]}));
    p.boostCards=(p.boostCards??[]).filter(o=>o.cardId===c.cardId);p.canConfirm=['confirmMove','confirmManeuver'].includes(c.kind);
  }
  if(p.type==='SelectEntities')p.options=p.options.filter(o=>c.selectedIds.includes(o.id));
}

export function validateTutorialChoice(match, choice) {
  const p=match.pendingSelection,t=match.tutorial;if(!t||t.completed||p?.type==='TutorialMessage')return;
  const c=p.tutorialChoice??tutorialRecommendedChoice(match,p);
  const actual={...choice};if(actual.spaceIndex&&!actual.spaceId)actual.spaceId=match.spacesByIndex.get(actual.spaceIndex)?.id;
  if(actual.selectedId&&!actual.selectedIds)actual.selectedIds=[actual.selectedId];
  if(!c || Object.entries(c).some(([k,v])=>k!=='spaceIndex'&&JSON.stringify(actual[k])!==JSON.stringify(v)))throw new Error('请完成当前高亮的教程步骤');
  // resurrection 可能先选战士，再选空格；两次选择都属于同一个剧本步骤。
  if(currentStep(match)?.kind!=='resurrect'||match.entitiesById.get(c.selectedIds?.[0])?.entityName==='Space')consume(match);
  t.lastInputSeq=match.events.length;
}
export function tutorialKeysForPhase(match) {
  if (match.phase === 'Setup') return ['tutorial.setup2','tutorial.setup3','tutorial.setup4','tutorial.setup5','tutorial.setup6'];
  if (match.gameOver) return [match.winnerPlayerIds.includes('p1') ? 'tutorial.trigger.win' : 'tutorial.trigger.lose'];
  const turn = Math.min(match.turnNumber, 6);
  return Object.keys(scenarioData.tutorialLocKeys).filter(k=> k.startsWith(`tutorial.turn${turn}.`) && !/gamepad|mobile/.test(k)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
export function createTutorialGuide() {
  let phase = '', index = 0;
  return {
    current(match) { const nextPhase = `${match.phase === 'Setup' ? 'setup' : match.turnNumber}:${match.gameOver}`; if (nextPhase !== phase) { phase = nextPhase; index = 0; } const keys = tutorialKeysForPhase(match); return keys[Math.min(index, keys.length - 1)]; },
    next(match) { index = Math.min(index + 1, tutorialKeysForPhase(match).length - 1); return this.current(match); },
  };
}
