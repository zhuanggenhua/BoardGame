import { expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { FATE_ATTACK_BY_ID, FATE_MASTERS } from '../data';
import { IMPLEMENTED_MASTER_IDS } from '../data/identityImplementation';
import { finishFateRoundEvents } from '../domain/roundLifecycle';
import { calculateFatePower } from '../domain/power';
import { buildFateAiLegalActions, chooseFateAiAction } from '../ai';
import type { FateDominationCommand } from '../domain/types';

function game() {
 const ids=['0','1','2'], random=createSeededRandom('rin');
 let state={core:FateDominationDomain.setup(ids,random),sys:createInitialSystemState(ids,engineConfig.systems,'rin')};
 const run=(command:FateDominationCommand)=>{const result=executePipeline({domain:FateDominationDomain,systems:engineConfig.systems},state,command,random,ids);expect(result.success,String(result.error)).toBe(true);state=result.state;return state;};
 run({type:'SELECT_MASTER',playerId:'0',payload:{masterId:'m_rin'}});
 state.core.phase='action';state.core.currentPlayerId='0';state.core.players['0'].locationId='miyama';
 state.core.battlefield.miyama.playerIds=['0'];
 const p=state.core.players['0'];p.hand=p.deck.slice(0,4);p.deck=p.deck.slice(4);
 return {get state(){return state},run,random};
}
const gem=(option:'mana'|'gandr'|'redraw',cardIds?:string[]):FateDominationCommand=>({type:'USE_RIN_GEM',playerId:'0',payload:{option,...(cardIds?{cardIds}:{})}});

it('十三名可选御主全部入榜且升华技未解锁',()=>{
 expect(FATE_ATTACK_BY_ID.Card_YinQi).toMatchObject({type:'魔术',manaCost:0,basePower:1});
 expect(FATE_MASTERS).toHaveLength(13);
 expect([...IMPLEMENTED_MASTER_IDS].sort()).toEqual(FATE_MASTERS.map(master=>master.id).sort());
 const {state}=game();expect(state.core.players['0'].skills.some(skill=>skill.id.startsWith('m_rin:ascension'))).toBe(false);
 expect(state.core.players['0'].rinGems).toBe(10);
});

it('宝石限制按普通及高潮回合计算，消耗不能恢复',()=>{
 const g=game();const before=g.state.core.players['0'].mana;
 g.run(gem('mana'));expect(g.state.core.players['0'].mana).toBe(before+1);
 expect(FateDominationDomain.validate(g.state,gem('mana')).valid).toBe(false);
 g.state.core.round=8;g.state.core.players['0'].rinGemUses={};
 for(let i=0;i<3;i++)g.run(gem('mana'));
 expect(FateDominationDomain.validate(g.state,gem('mana')).valid).toBe(false);
 expect(g.state.core.players['0'].rinGems).toBe(6);
 g.state.core.players['0'].rinGems=0;expect(FateDominationDomain.validate(g.state,gem('gandr')).valid).toBe(false);
});

it('阴炁弹从游戏外打出且计入威力，回合结束移出而非进入弃牌',()=>{
 const g=game(), p=g.state.core.players['0'];const before=calculateFatePower(g.state.core,'0',p.activeAttackIds);
 g.run(gem('gandr'));const after=g.state.core.players['0'];const shot=after.hand.find(card=>card.definitionId==='Card_YinQi')!;
 expect(shot).toBeDefined();expect(after.activeAttackIds).toContain(shot.id);
 expect(calculateFatePower(g.state.core,'0',after.activeAttackIds)).toBeGreaterThan(before);
 const view=applyPlayerViewToState(engineConfig,g.state,'1');expect(view.core.players['0'].publicView?.playedCards.some(card=>card.definitionId==='Card_YinQi')).toBe(true);
 const events=finishFateRoundEvents(g.state.core,[],g.random,{timestamp:1});
 const next=events.reduce((core,event)=>FateDominationDomain.reduce(core,event),g.state.core);
 expect([...next.players['0'].hand,...next.players['0'].deck,...next.players['0'].discard].some(card=>card.id===shot.id)).toBe(false);
});

it('弃 1–3 张再抽等量，拒绝非法选择并保护私密手牌',()=>{
 const g=game(), p=g.state.core.players['0'], ids=p.hand.slice(0,2).map(card=>card.id);
 expect(FateDominationDomain.validate(g.state,gem('redraw',[])).valid).toBe(false);
 expect(FateDominationDomain.validate(g.state,gem('redraw',[ids[0],ids[0]])).valid).toBe(false);
 const count=p.hand.length;g.run(gem('redraw',ids));expect(g.state.core.players['0'].hand).toHaveLength(count);
 const view=applyPlayerViewToState(engineConfig,g.state,'1');expect(view.core.players['0'].hand).toEqual([]);
 const event=view.sys.eventStream.entries.find(entry=>entry.event.type==='FATE_RIN_GEM_USED')?.event;
 expect(event?.payload).not.toHaveProperty('cardIds');
});

it('首回合不用令咒失一枚；使用多枚恢复魔力后战斗结算累计且不低于零',()=>{
 const no=game();const events=finishFateRoundEvents(no.state.core,[],no.random,{timestamp:1});
 const settled=events.reduce((core,event)=>FateDominationDomain.reduce(core,event),no.state.core);
 expect(settled.players['0'].commandSpells).toBe(2);
 const g=game();g.state.core.players['0'].mana=0;
 for(let i=0;i<2;i++)g.run({type:'USE_COMMAND_SPELL',playerId:'0',payload:{effect:'mana'}});
 g.state.core.players['0'].mana=3;
 const debt=finishFateRoundEvents(g.state.core,[],g.random,{timestamp:1});
 const penalty=debt.find(event=>event.type==='FATE_RIN_SEAL_SETTLED');
 expect(penalty?.payload).toMatchObject({manaLost:3,sealLost:0});
 expect(FateDominationDomain.reduce(g.state.core,penalty!).players['0'].mana).toBe(0);
});

it('AI 第一回合选择合法令咒，完成后不再因该义务重复使用',()=>{
 const g=game();const legalActions=buildFateAiLegalActions({state:g.state,playerId:'0'});
 const context={visibleState:g.state,playerId:'0',legalActions} as Parameters<typeof chooseFateAiAction>[0];
 const choice=chooseFateAiAction(context);const action=legalActions.find(a=>a.actionId===choice?.actionId)!;
 expect(action.commands[0].type).toBe('USE_COMMAND_SPELL');
 g.run({...action.commands[0],playerId:'0'} as FateDominationCommand);
 expect(g.state.core.players['0'].rinFirstRoundSealUsed).toBe(true);
 expect(buildFateAiLegalActions({state:g.state,playerId:'0'}).length).toBeGreaterThan(0);
});


it('同一回合可使用不同宝石选项，弃牌和魔力公开日志不泄露手牌',()=>{
 const g=game();const id=g.state.core.players['0'].hand[0].id;
 g.run(gem('mana'));g.run(gem('redraw',[id]));
 const entries=g.state.sys.actionLog.entries.filter(entry=>entry.kind==='FATE_RIN_GEM_USED');
 expect(entries).toHaveLength(2);
 expect(JSON.stringify(entries)).not.toContain(id);
 expect(g.state.core.players['0'].rinGems).toBe(8);
 expect(FateDominationDomain.validate(g.state,gem('redraw',[g.state.core.players['0'].hand[0].id])).valid).toBe(false);
});

it('非首回合的令咒恢复魔力不会产生凛的首回合惩罚',()=>{
 const g=game();g.state.core.round=2;g.state.core.players['0'].mana=0;
 g.run({type:'USE_COMMAND_SPELL',playerId:'0',payload:{effect:'mana'}});
 const events=finishFateRoundEvents(g.state.core,[],g.random,{timestamp:1});
 expect(events.some(event=>event.type==='FATE_RIN_SEAL_SETTLED')).toBe(false);
 expect(g.state.core.players['0'].mana).toBe(4);
});


it('阴炁弹离开本回合后回到游戏外，后续回合可再次由宝石打出',()=>{
 const g=game();g.run(gem('gandr'));
 const events=finishFateRoundEvents(g.state.core,[],g.random,{timestamp:1});
 g.state.core=events.reduce((core,event)=>FateDominationDomain.reduce(core,event),g.state.core);
 g.state.core.phase='action';g.state.core.currentPlayerId='0';g.state.core.players['0'].locationId='miyama';
 expect(FateDominationDomain.validate(g.state,gem('gandr')).valid).toBe(true);
 g.run(gem('gandr'));expect(g.state.core.players['0'].hand.filter(card=>card.definitionId==='Card_YinQi')).toHaveLength(1);
});
