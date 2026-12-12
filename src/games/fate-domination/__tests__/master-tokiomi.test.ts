import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FateDominationDomain } from '../domain';
import { calculateFatePower } from '../domain/power';

it('火炎弹追加支付、战斗阶段施加可叠加燃烧并减少合计威力', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'fireball');
    let state = adapter.setup(['0', '1']);
    state = adapter.execute(state, { type: 'SELECT_MASTER', playerId: '0', payload: { masterId: 'm_tokiomi' } }).state;
    const player = state.core.players['0'];
    const fireball = player.skills.find(skill => skill.id.startsWith('fireball:'))!;
    expect(fireball).toBeDefined();
    state.core.phase = 'action'; state.core.currentPlayerId = '0';
    player.locationId = 'workshop'; player.mana = 8; player.hand = player.deck.slice(0, 2);
    state.core.players['1'].locationId = 'miyama';
    state.core.battlefield.miyama.playerIds = ['0', '1'];
    const cards = player.hand.map(card => card.id);
    const payload = { cardIds: [...cards, fireball.id], faceDownIds: cards, round: state.core.round };
    expect(FateDominationDomain.validate(state, { type: 'CONFIRM_ATTACK', playerId: '0', payload }).valid).toBe(true);
    state = adapter.execute(state, { type: 'CONFIRM_ATTACK', playerId: '0', payload }).state;
    expect(state.core.players['0'].mana).toBe(6);
    state.core.players['0'].locationId = 'miyama';
    state.core.phase = 'battle';
    const before = calculateFatePower(state.core, '1', []);
    state = adapter.execute(state, { type: 'PLAY_SKILL', playerId: '0', payload: { skillId: fireball.id } }).state;
    expect(state.core.players['1'].burnMarkers).toBe(1);
    expect(calculateFatePower(state.core, '1', [])).toBe(before - 2);
    const stacked = FateDominationDomain.reduce(state.core, { type: 'FATE_FIREBALL_RESOLVED', payload: { playerId: '0', targetPlayerIds: ['1'] }, timestamp: 1 });
    expect(stacked.players['1'].burnMarkers).toBe(2);
});

import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { createRespondToPromptCommand, getCurrentInteractionSummary } from '../../../engine/testing/interactionTestFacade';
import { engineConfig } from '../game';
import { fateAttackManaCost } from '../domain/attackSelection';
import { changeFateMana } from '../domain/mana';
import { fateTokiomiMeterSlots, fateTokiomiSwordCards } from '../domain/tokiomiItems';
import { buildFateAiLegalActions } from '../ai';
import type { FateDominationCore } from '../domain';
import type { MatchState } from '../../../engine/types';

function tokiomiState() {
    const ids=['0','1','2'];
    const random=createSeededRandom('tokiomi-items');
    const state:MatchState<FateDominationCore>={core:FateDominationDomain.setup(ids,random),sys:createInitialSystemState(ids,engineConfig.systems,'tokiomi-items')};
    state.core.turnOrder=ids;state.core.phase='action';state.core.currentPlayerId='1';
    state.core.players['0'].masterId='m_tokiomi';
    for(const id of ids) {
        const p=state.core.players[id];p.hand=p.deck.slice(0,4);p.deck=p.deck.slice(4);p.locationId='miyama';p.deploymentSlot=id==='0'?0:null;
    }
    state.core.battlefield.miyama.playerIds=ids;
    const run=(s:MatchState<FateDominationCore>,command:Parameters<typeof executePipeline>[2])=>executePipeline({domain:FateDominationDomain,systems:engineConfig.systems},s,command,random,ids);
    return {state,run};
}

it('共享道具权限、每轮次数和时臣本人禁获战果',()=>{
    const {state,run}=tokiomiState();
    const gem={type:'USE_TOKIOMI_ITEM' as const,playerId:'1',payload:{ownerId:'0',item:'gem' as const}};
    expect(FateDominationDomain.validate(state,{...gem,playerId:'0'}).valid).toBe(false);
    const result=run(state,gem);expect(result.success).toBe(true);
    expect(result.state.core.players['0'].victoryPoints).toBe(state.core.players['0'].victoryPoints+1);
    expect(result.state.core.players['0'].mana).toBe(Math.max(0,state.core.players['0'].mana-1));
    expect(FateDominationDomain.validate(result.state,{...gem,payload:{...gem.payload,item:'grimoire'}}).valid).toBe(false);
    result.state.core.currentPlayerId='2';
    expect(FateDominationDomain.validate(result.state,{...gem,playerId:'2'}).valid).toBe(false);
    const own=tokiomiState();own.state.core.currentPlayerId='0';own.state.core.turnOrder=['1','2','0'];
    const self=own.run(own.state,{...gem,playerId:'0'});expect(self.success).toBe(true);
    expect(self.state.core.players['0'].victoryPoints).toBe(own.state.core.players['0'].victoryPoints);
});

it('宝石折扣走统一攻击耗魔；无限魔力不受失魔影响',()=>{
    const {state,run}=tokiomiState();state.core.players['0'].masterId='m_sakura';state.core.players['0'].corruptedGrailActive=true;
    state.core.players['2'].masterId='m_tokiomi';state.core.players['2'].mana=4;
    const p=state.core.players['1'],card=p.hand[0];
    const before=fateAttackManaCost(p,card.id,false,state.core.round)!;
    const next=run(state,{type:'USE_TOKIOMI_ITEM',playerId:'1',payload:{ownerId:'2',item:'gem'}});expect(next.success).toBe(true);
    expect(fateAttackManaCost(next.state.core.players['1'],card.id,false,state.core.round)).toBe(Math.max(0,before-1));
    expect(changeFateMana(state.core.players['0'],-1).mana).toBe(state.core.players['0'].mana);
    expect(next.state.core.players['2'].mana).toBe(3);
});

it('水银剑指定基础攻击并削弱交战时臣，魔力计选择空地利',()=>{
    const {state,run}=tokiomiState();
    const card=fateTokiomiSwordCards(state.core,'1')[0];expect(card).toBeDefined();
    const sword=run(state,{type:'USE_TOKIOMI_ITEM',playerId:'1',payload:{ownerId:'0',item:'mercury-sword',cardId:card.id}});expect(sword.success).toBe(true);
    expect(sword.state.core.players['1'].attackPowerBonuses?.[card.id]).toBe(2);
    const noSword={...sword.state.core,tokiomiItems:{}};
    expect(calculateFatePower(sword.state.core,'0',[])).toBe(calculateFatePower(noSword,'0',[])-2);
    sword.state.core.currentPlayerId='2';const slots=fateTokiomiMeterSlots(sword.state.core,'2');expect(slots).toEqual([1]);
    const meter=run(sword.state,{type:'USE_TOKIOMI_ITEM',playerId:'2',payload:{ownerId:'0',item:'mana-meter',deploymentSlot:1}});expect(meter.success).toBe(true);
    expect(meter.state.core.players['2'].deploymentSlot).toBe(1);
});

it('魔导书依次由借用者弃两张、从牌库取一张，再交给时臣弃牌，私密选项不泄露',()=>{
    const {state,run}=tokiomiState();
    let result=run(state,{type:'USE_TOKIOMI_ITEM',playerId:'1',payload:{ownerId:'0',item:'grimoire'}});expect(result.success).toBe(true);
    let s=result.state;expect(getCurrentInteractionSummary(s).playerId).toBe('1');
    const other=applyPlayerViewToState(engineConfig,s,'0');expect(getCurrentInteractionSummary(other).id).toBeUndefined();
    const own=applyPlayerViewToState(engineConfig,s,'1');expect(getCurrentInteractionSummary(own).playerId).toBe('1');
    const discards=s.core.players['1'].hand.slice(0,2).map(c=>c.id);
    expect(run(s,createRespondToPromptCommand(s,{playerId:'0',optionIds:discards})).success).toBe(false);
    expect(run(s,createRespondToPromptCommand(s,{playerId:'1',optionIds:[discards[0],discards[0]]})).success).toBe(false);
    result=run(s,createRespondToPromptCommand(s,{playerId:'1',optionIds:discards}));expect(result.success).toBe(true);s=result.state;
    expect(getCurrentInteractionSummary(s).playerId).toBe('1');
    const deckCard=s.core.players['1'].deck[0].id;
    expect(JSON.stringify(applyPlayerViewToState(engineConfig,s,'0'))).not.toContain(deckCard);
    result=run(s,createRespondToPromptCommand(s,{playerId:'1',optionId:deckCard}));expect(result.success).toBe(true);s=result.state;
    expect(s.core.players['1'].hand.some(card=>card.id===deckCard)).toBe(true);
    expect(getCurrentInteractionSummary(s).playerId).toBe('0');
    expect(getCurrentInteractionSummary(applyPlayerViewToState(engineConfig,s,'1')).id).toBeUndefined();
    expect(run(s,createRespondToPromptCommand(s,{playerId:'1',optionId:s.core.players['0'].hand[0].id})).success).toBe(false);
    const ai=buildFateAiLegalActions({state:applyPlayerViewToState(engineConfig,s,'0'),playerId:'0'});expect(ai.length).toBeGreaterThan(0);
    const discard=s.core.players['0'].hand[0].id;
    result=run(s,createRespondToPromptCommand(s,{playerId:'0',optionId:discard}));expect(result.success).toBe(true);
    expect(getCurrentInteractionSummary(result.state).id).toBeUndefined();expect(result.state.core.players['0'].discard.some(card=>card.id===discard)).toBe(true);
});

import { finishFateRoundEvents, reduceFateRound } from '../domain/roundLifecycle';
import { projectFateEvent } from '../domain/privacySystem';

it('道具资格按存活顺位末两位计算，轮末刷新共享次数与宝石效果',()=>{
    const {state,run}=tokiomiState();
    const gem={type:'USE_TOKIOMI_ITEM' as const,playerId:'1',payload:{ownerId:'0',item:'gem' as const}};
    state.core.players['2'].eliminated=true;
    state.core.currentPlayerId='0';
    expect(FateDominationDomain.validate(state,{...gem,playerId:'0'}).valid).toBe(true);
    state.core.currentPlayerId='1';
    const used=run(state,gem);expect(used.success).toBe(true);
    const event=finishFateRoundEvents(used.state.core,[],createSeededRandom('round'),{timestamp:1}).find(e=>e.type==='BATTLE_RESOLVED');
    expect(event?.type).toBe('BATTLE_RESOLVED');
    if(!event || event.type!=='BATTLE_RESOLVED')throw new Error('missing round event');
    const next=reduceFateRound(used.state.core,event);
    expect(next.tokiomiItems).toEqual({});expect(next.players['1'].tokiomiGemActive).toBe(false);
});

it('道具日志包含可预览的道具，私密牌实例不进入其他玩家事件',()=>{
    const {state,run}=tokiomiState();const card=fateTokiomiSwordCards(state.core,'1')[0];
    const used=run(state,{type:'USE_TOKIOMI_ITEM',playerId:'1',payload:{ownerId:'0',item:'mercury-sword',cardId:card.id}});
    expect(used.success).toBe(true);
    const entries=used.state.sys.actionLog.entries.filter(entry=>entry.kind==='FATE_TOKIOMI_ITEM_USED');
    expect(entries.filter(entry=>entry.segments.some(segment=>segment.type==='card'&&segment.cardId==='mercury-sword'))).toHaveLength(1);
    const event=used.events.find(e=>e.type==='FATE_TOKIOMI_ITEM_USED');expect(event).toBeDefined();
    expect(JSON.stringify(projectFateEvent(event!,used.state.core,'2'))).not.toContain(card.id);
    expect(JSON.stringify(projectFateEvent(event!,used.state.core,'1'))).toContain(card.id);
});

it('AI 列举可借用道具并能提交合法动作',()=>{
    const {state,run}=tokiomiState();
    const visible=applyPlayerViewToState(engineConfig,state,'1');
    const actions=buildFateAiLegalActions({state:visible,playerId:'1'}).filter(action=>action.kind==='tokiomi-item');
    expect(actions.some(action=>(action.commands[0].payload as {item:string}).item==='grimoire')).toBe(true);
    const gem=actions.find(action=>(action.commands[0].payload as {item:string}).item==='gem');expect(gem).toBeDefined();
    expect(run(state,{...gem!.commands[0],playerId:'1'}).success).toBe(true);
});

it('时臣自己借用魔导书时仍完成三次选择但不获得战果',()=>{
    const {state,run}=tokiomiState();state.core.turnOrder=['1','2','0'];state.core.currentPlayerId='0';
    const vp=state.core.players['0'].victoryPoints;
    let result=run(state,{type:'USE_TOKIOMI_ITEM',playerId:'0',payload:{ownerId:'0',item:'grimoire'}});expect(result.success).toBe(true);
    let s=result.state;
    result=run(s,createRespondToPromptCommand(s,{playerId:'0',optionIds:s.core.players['0'].hand.slice(0,2).map(card=>card.id)}));expect(result.success).toBe(true);s=result.state;
    result=run(s,createRespondToPromptCommand(s,{playerId:'0',optionId:s.core.players['0'].deck[0].id}));expect(result.success).toBe(true);s=result.state;
    result=run(s,createRespondToPromptCommand(s,{playerId:'0',optionId:s.core.players['0'].hand[0].id}));expect(result.success).toBe(true);
    expect(result.state.core.players['0'].victoryPoints).toBe(vp);expect(result.state.core.players['0'].hand).toHaveLength(2);
    expect(getCurrentInteractionSummary(result.state).id).toBeUndefined();
});
