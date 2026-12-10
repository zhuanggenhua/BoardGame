import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { projectFatePlayerView } from '../domain/playerView';
import { calculateFatePower } from '../domain/power';
import { FATE_MASTER_BY_ID } from '../data';
import { hasFateDefeat } from '../domain/mechanics';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { buildFateAiLegalActions } from '../ai';
import { engineConfig } from '../game';
import { prepareFateDeckRecycling, reduceFateRound } from '../domain/roundLifecycle';
import { emptyFateBattleResult } from '../domain/battleAwards';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { projectFateEvent } from '../domain/privacySystem';
import { formatFateActionLog } from '../actionLog';
import type { FateDominationCommand } from '../domain';

const adapter = createReplayAdapter(FateDominationDomain, 'master-sprint-c');
const command = (type: string, payload: unknown): FateDominationCommand => ({type, playerId:'0', payload, timestamp:1} as FateDominationCommand);

it('肯尼斯开局构建六张独立牌库，抽牌隐藏牌序且每回合只能使用一次', () => {
 let state = adapter.setup(['0','1']);
 const prepare = command('ADVANCE_PHASE',{identities:{masterId:'m_kayneth',servantId:'servant-saber'}});
 expect(FateDominationDomain.validate(state,prepare).valid).toBe(true);
 state = adapter.execute(state,prepare).state;
 const player = state.core.players['0'];
 expect(player.mercuryDeck?.map(card=>card.definitionId).sort()).toEqual([
  'Card_Volumen_Boil','Card_Volumen_Slash','Card_Volumen_Slash','Card_Volumen_Slash','Card_Volumen_Track','Card_Volumen_Track',
 ]);
 for (const viewer of ['0','1']) {
  const view=projectFatePlayerView(state.core,viewer).players['0'];
  expect(view.mercuryDeck).toEqual([]);
  expect(view.mercuryDeckCount).toBe(6);
 }
 state.core.phase='action'; state.core.currentPlayerId='0';
 const skill=player.skills.find(item=>item.isMasterSkill && item.id.startsWith('s2:'))!;
 const draw=command('PLAY_SKILL',{skillId:skill.id});
 expect(FateDominationDomain.validate(state,draw).valid).toBe(true);
 const result=adapter.execute(state,draw).state;
 expect(result.core.players['0'].hand).toHaveLength(player.hand.length+1);
 expect(result.core.players['0'].mercuryDeck).toHaveLength(5);
 expect(FateDominationDomain.validate(result,draw).valid).toBe(false);
});

it('切嗣开局用起源弹替换一张从者牌，牌库总数不变', () => {
 let state=adapter.setup(['0','1']);
 const prepare=command('ADVANCE_PHASE',{identities:{masterId:'m_kiritsugu',servantId:'servant-saber'}});
 expect(FateDominationDomain.validate(state,prepare).valid).toBe(true);
 state=adapter.execute(state,prepare).state;
 const player=state.core.players['0'];
 const all=[...player.hand,...player.deck];
 expect(all).toHaveLength(12);
 expect(all.filter(card=>card.definitionId==='Card_Origin')).toHaveLength(1);
 expect(projectFatePlayerView(state.core,'1').players['0'].hand).toEqual([]);
});

it('倨傲只允许部署到战果更低的单独对手所在战场，无法进入时可跳过', () => {
 const state=adapter.setup(['0','1','2']);
 const core=state.core;
 core.phase='outpost'; core.currentPlayerId='0';
 core.players['0'].masterId='m_kayneth'; core.players['0'].victoryPoints=3;
 core.players['1'].victoryPoints=2; core.players['1'].locationId='miyama';
 core.battlefield.miyama.playerIds=['1'];
 const deploy=(locationId:string)=>command('DEPLOY_MASTER',{locationId});
 expect(FateDominationDomain.validate(state,deploy('miyama')).valid).toBe(true);
 expect(FateDominationDomain.validate(state,deploy('workshop')).valid).toBe(false);
 core.battlefield.miyama.capacity=1;
 expect(FateDominationDomain.validate(state,deploy('workshop')).valid).toBe(false);
 expect(FateDominationDomain.validate(state,command('ADVANCE_PHASE',{})).valid).toBe(true);
 core.players['1'].victoryPoints=3;
 expect(FateDominationDomain.validate(state,deploy('workshop')).valid).toBe(true);
});

it.each([{mana:8,infinite:false,lost:3},{mana:8,infinite:true,lost:0}])('起源弹按实际失去魔力增加威力（无限魔力：$infinite）', ({mana,infinite,lost}) => {
 let state=adapter.setup(['0','1']);
 const core=state.core, player=core.players['0'], target=core.players['1'];
 core.phase='battle'; player.masterId='m_kiritsugu'; player.locationId='miyama';
 target.locationId='miyama'; target.mana=mana;
 if(infinite){target.masterId='m_sakura';target.corruptedGrailActive=true;}
 core.battlefield.miyama.playerIds=['0','1'];
 player.hand=[{id:'origin',definitionId:'Card_Origin'}]; player.activeAttackIds=['origin']; player.faceDownAttackIds=[];
 const hit=command('PLAY_SKILL',{skillId:'origin',targetPlayerId:'1'});
 expect(FateDominationDomain.validate(state,hit).valid).toBe(true);
 const before=calculateFatePower(core,'0',player.activeAttackIds);
 state=adapter.execute(state,hit).state;
 expect(state.core.players['1'].mana).toBe(mana-lost);
 expect(calculateFatePower(state.core,'0',state.core.players['0'].activeAttackIds)).toBe(before+lost*2);
 expect(FateDominationDomain.validate(state,hit).valid).toBe(false);
});

it('固有时制御暗置手牌并抽牌，四倍速关闭攻击并翻起源弹', () => {
 let state=adapter.setup(['0','1']);
 const core=state.core, player=core.players['0'];
 player.masterId='m_kiritsugu';
 player.skills=FATE_MASTER_BY_ID.m_kiritsugu.skills!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 player.hand=[{id:'origin',definitionId:'Card_Origin'},{id:'basic',definitionId:'cardB1'}];
 player.deck=[{id:'draw',definitionId:'cardB2'}]; player.discard=[];
 core.phase='action';core.currentPlayerId='0';player.locationId='miyama';
 const time=command('PLAY_SKILL',{skillId:player.skills.find(skill=>skill.id.startsWith('s2:'))!.id,targetCardId:'origin'});
 expect(FateDominationDomain.validate(state,time).valid).toBe(true);
 state=adapter.execute(state,time).state;
 expect(state.core.players['0'].faceDownAttackIds).toContain('origin');
 expect(state.core.players['0'].hand.map(card=>card.id)).toContain('draw');
 expect(FateDominationDomain.validate(state,time).valid).toBe(false);
 state.core.phase='battle';state.core.players['0'].activeAttackIds.push('basic');
 const speed=command('PLAY_SKILL',{skillId:player.skills.find(skill=>skill.id.startsWith('s3:'))!.id,targetCardId:'basic',replacementCardId:'origin'});
 expect(FateDominationDomain.validate(state,speed).valid).toBe(true);
 state=adapter.execute(state,speed).state;
 expect(state.core.players['0'].faceDownAttackIds).toContain('basic');
 expect(state.core.players['0'].faceDownAttackIds).not.toContain('origin');
 expect(FateDominationDomain.validate(state,speed).valid).toBe(false);
});

it('月灵髓液战斗阶段支付两点魔力追加打出，斩击只增加自身威力', () => {
 let state=adapter.setup(['0','1']);
 const player=state.core.players['0']; player.masterId='m_kayneth';player.locationId='miyama';player.mana=5;
 player.hand=[{id:'slash',definitionId:'Card_Volumen_Slash'}];
 state.core.phase='battle';state.core.battlefield.miyama.playerIds=['0','1'];
 const play=command('PLAY_SKILL',{skillId:'slash',playMercury:true});
 expect(FateDominationDomain.validate(state,play).valid).toBe(true);
 state=adapter.execute(state,play).state;
 expect(state.core.players['0'].mana).toBe(3);
 expect(state.core.players['0'].activeAttackIds).toContain('slash');
 state.core.phase='action';state.core.currentPlayerId='0';
 const slash=command('PLAY_SKILL',{skillId:'slash'});
 const before=calculateFatePower(state.core,'0',['slash']);
 expect(FateDominationDomain.validate(state,slash).valid).toBe(true);
 state=adapter.execute(state,slash).state;
 expect(calculateFatePower(state.core,'0',['slash'])).toBe(before+2);
});

it('追踪抹杀令交战对手失去地利，沸腾使本回合战败不生效', () => {
 let state=adapter.setup(['0','1']);
 const core=state.core, player=core.players['0'], target=core.players['1'];
 core.phase='battle';player.locationId='miyama';target.locationId='miyama';target.deploymentSlot=0;
 core.battlefield.miyama.playerIds=['0','1'];
 player.hand=[{id:'track',definitionId:'Card_Volumen_Track'},{id:'boil',definitionId:'Card_Volumen_Boil'}];
 player.activeAttackIds=['track','boil'];
 const before=calculateFatePower(core,'1',[]);
 const track=command('PLAY_SKILL',{skillId:'track'});
 expect(FateDominationDomain.validate(state,track).valid).toBe(true);
 state=adapter.execute(state,track).state;
 expect(calculateFatePower(state.core,'1',[])).toBeLessThan(before);
 state.core.players['0'].defeatMarkers=[{id:'defeat',direct:true}];
 const boil=command('PLAY_SKILL',{skillId:'boil'});
 expect(FateDominationDomain.validate(state,boil).valid).toBe(true);
 state=adapter.execute(state,boil).state;
 expect(hasFateDefeat(state.core,'0')).toBe(false);
 expect(state.core.players['0'].defeatMarkers).toHaveLength(1);
});

it('AI 从自己的隐私视角可以选择炼金术师，执行后重新计算合法动作', () => {
 let state=adapter.setup(['0','1']);
 state=adapter.execute(state,command('ADVANCE_PHASE',{identities:{masterId:'m_kayneth',servantId:'servant-saber'}})).state;
 state.core.phase='action';state.core.currentPlayerId='0';
 const view=applyPlayerViewToState(engineConfig,state,'0');
 const actions=buildFateAiLegalActions({state:view,playerId:'0'});
 const draw=actions.find(action=>action.commands[0].type==='PLAY_SKILL' && (action.commands[0].payload as {skillId:string}).skillId.startsWith('s2:'));
 expect(draw).toBeDefined();
 const drawCommand={...draw!.commands[0],playerId:'0'} as FateDominationCommand;
 expect(FateDominationDomain.validate(state,drawCommand).valid).toBe(true);
 state=adapter.execute(state,drawCommand).state;
 const next=buildFateAiLegalActions({state:applyPlayerViewToState(engineConfig,state,'0'),playerId:'0'});
 expect(next.some(action=>action.commands[0].type==='PLAY_SKILL' && (action.commands[0].payload as {skillId:string}).skillId===(drawCommand.payload as {skillId:string}).skillId)).toBe(false);
});

it('用过的月灵髓液进入普通弃牌堆并可与从者牌一起洗回牌库', () => {
 const state=adapter.setup(['0','1']);
 const player=state.core.players['0'];
 player.hand=[{id:'mercury',definitionId:'Card_Volumen_Slash'}];player.activeAttackIds=['mercury'];
 player.deck=[{id:'ordinary',definitionId:'cardB1'}];player.discard=[];
 const recycled=prepareFateDeckRecycling(state.core,createSeededRandom('mercury-recycle'));
 const next=reduceFateRound(state.core,{type:'BATTLE_RESOLVED',timestamp:0,payload:{result:emptyFateBattleResult('0'),nextRound:2,...recycled}});
 const all=[...next.players['0'].hand,...next.players['0'].deck,...next.players['0'].discard];
 expect(all.map(card=>card.id).sort()).toEqual(['mercury','ordinary']);
 expect(next.players['0'].mercuryDeck ?? []).toEqual([]);
});

it('AI 能从可见状态枚举四倍速与起源弹目标，并通过权威校验', () => {
 let state=adapter.setup(['0','1']);
 const core=state.core, player=core.players['0'];
 player.masterId='m_kiritsugu';player.skills=FATE_MASTER_BY_ID.m_kiritsugu.skills!.map((skill,index)=>({...skill,id:`${skill.id}:${index}`}));
 player.locationId='miyama';core.players['1'].locationId='miyama';core.battlefield.miyama.playerIds=['0','1'];core.phase='battle';
 player.hand=[{id:'origin',definitionId:'Card_Origin'},{id:'basic',definitionId:'cardB1'}];
 player.activeAttackIds=['origin','basic'];player.faceDownAttackIds=['origin'];
 const actions=()=>buildFateAiLegalActions({state:applyPlayerViewToState(engineConfig,state,'0'),playerId:'0'});
 const speed=actions().find(action=>action.commands[0].type==='PLAY_SKILL' && (action.commands[0].payload as {replacementCardId?:string}).replacementCardId==='origin');
 expect(speed).toBeDefined();
 const speedCommand={...speed!.commands[0],playerId:'0'} as FateDominationCommand;
 expect(FateDominationDomain.validate(state,speedCommand).valid).toBe(true);
 state=adapter.execute(state,speedCommand).state;
 const bullet=actions().find(action=>action.commands[0].type==='PLAY_SKILL' && (action.commands[0].payload as {skillId?:string;targetPlayerId?:string}).skillId==='origin' && (action.commands[0].payload as {targetPlayerId?:string}).targetPlayerId==='1');
 expect(bullet).toBeDefined();
 expect(FateDominationDomain.validate(state,{...bullet!.commands[0],playerId:'0'} as FateDominationCommand).valid).toBe(true);
});

it('事件流不泄露独立牌库、抽到的牌或对手暗置的牌', () => {
 const core=adapter.setup(['0','1']).core;
 const mercury={id:'secret-mercury',definitionId:'Card_Volumen_Boil'};
 const initialization=projectFateEvent({type:'INITIAL_ATTACK_HAND_DEALT',timestamp:0,payload:{playerId:'0',deck:[mercury],mercuryDeck:[mercury]}},core,'1');
 const draw=projectFateEvent({type:'FATE_MERCURY_DRAWN',timestamp:0,payload:{playerId:'0',drawn:mercury,deck:[]}},core,'1');
 const play=projectFateEvent({type:'FATE_TIME_CONTROL_PLAYED',timestamp:0,payload:{playerId:'0',cardId:'secret-mercury'}},core,'1');
 expect(JSON.stringify([initialization,draw,play])).not.toContain('secret-mercury');
 expect(JSON.stringify([initialization,draw,play])).not.toContain('Card_Volumen_Boil');
});

it('起源弹日志使用实际魔力损失与威力变化，且结果牌可预览', () => {
 const state=adapter.setup(['0','1']);
 const event={type:'FATE_ORIGIN_BULLET_HIT',timestamp:1,payload:{playerId:'0',targetPlayerId:'1',cardId:'origin',manaLost:3}};
 const entries=formatFateActionLog({state,command:command('PLAY_SKILL',{skillId:'origin',targetPlayerId:'1'}),events:[event],afterEventsRound:0});
 const entry=entries.find(item=>item.kind==='FATE_ORIGIN_BULLET_HIT');
 expect(JSON.stringify(entry)).toContain('"mana":"3"');
 expect(JSON.stringify(entry)).toContain('"power":"6"');
 expect(entry?.segments.some(item=>item.type==='card' && item.previewRef)).toBe(true);
 const later=formatFateActionLog({state,command:command('PLAY_SKILL',{skillId:'origin'}),events:[],afterEventsRound:1});
 expect(later).toHaveLength(0);
});

it('抽取独立牌库的新信息清除撤回快照', () => {
 const ids=['0','1','2'],random=createSeededRandom('mercury-undo');
 let state={core:FateDominationDomain.setup(ids,random),sys:createInitialSystemState(ids,engineConfig.systems,'mercury-undo')};
 for(const playerId of ids){
  const identities=playerId==='0'?{masterId:'m_kayneth',servantId:'servant-saber'}:undefined;
  const result=executePipeline({domain:FateDominationDomain,systems:engineConfig.systems},state,{type:'ADVANCE_PHASE',playerId,payload:identities?{identities}:{}},random,ids);
  expect(result.success).toBe(true);state=result.state;
 }
 const deploy=executePipeline({domain:FateDominationDomain,systems:engineConfig.systems},state,{type:'DEPLOY_MASTER',playerId:'0',payload:{locationId:'workshop'}},random,ids);
 expect(deploy.success).toBe(true);state=deploy.state;
 expect(state.sys.undo.snapshots.length).toBeGreaterThan(0);
 state.core.phase='action';state.core.currentPlayerId='0';
 const skill=state.core.players['0'].skills.find(item=>item.isMasterSkill && item.id.startsWith('s2:'))!;
 const draw=executePipeline({domain:FateDominationDomain,systems:engineConfig.systems},state,{type:'PLAY_SKILL',playerId:'0',payload:{skillId:skill.id}},random,ids);
 expect(draw.success,draw.error).toBe(true);
 expect(draw.state.sys.undo.snapshots).toHaveLength(0);
});
