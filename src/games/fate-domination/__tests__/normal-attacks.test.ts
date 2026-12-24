import {expect,it} from 'vitest';
import {createReplayAdapter} from '../../../engine/adapter';
import {FateDominationDomain} from '../domain';
import {FATE_EVENTS,FATE_SERVANTS,FATE_SITUATIONS} from '../data';
import {calculateFatePower} from '../domain/power';
import {fateAttackManaCost,fateNormalAttackRange} from '../domain/attackSelection';
import {projectFateEvent} from '../domain/privacySystem';
import type {FateDominationCommand} from '../domain';
const adapter=createReplayAdapter(FateDominationDomain,'normal-attack-contract');
const fixture=()=>{
 const state=adapter.setup(['0','1','2']);
 state.core.phase='action';state.core.currentPlayerId='0';
 state.core.situation=FATE_SITUATIONS.find(item=>item.id==='sit1')!;
 state.core.currentEvents={miyama:[],shinto:[]};
 state.core.battlefield.miyama.eventCards=[];
 state.core.battlefield.shinto.eventCards=[];
 const player=state.core.players['0'];player.locationId='miyama';player.mana=12;
 state.core.battlefield.miyama.playerIds=['0'];state.core.battlefield.miyama.terrainPower=0;
 const servant=FATE_SERVANTS.find(s=>(s.skillCards??[]).some(c=>c.id==='sc_cu_2'))!;
 player.servantId=servant.id;player.skills=servant.skillCards!.map(s=>({...s}));
 player.hand=[{id:'basic','definitionId':'cardB1'},{id:'other','definitionId':'cardB2'}];
 return state;
};
const command=(type:string,payload:unknown):FateDominationCommand=>({type,playerId:'0',payload,timestamp:1} as FateDominationCommand);
it('公开出牌事件保留普通牌和技能牌的原始卡面，暗置牌不进入公开快照',()=>{
 const state=fixture();
 const confirmed=adapter.execute(state,command('CONFIRM_ATTACK',{cardIds:['basic','sc_cu_2'],faceDownIds:[],round:state.core.round}));
 const event=confirmed.events.find(item=>item.type==='ATTACKS_CONFIRMED')!;
 const payload=event.payload as {publicCards:{id:string;name:string;assetPath:string}[]};
 expect(payload.publicCards.map(card=>card.id)).toEqual(['basic','sc_cu_2']);
 expect(payload.publicCards.every(card=>card.name.length>0&&card.assetPath.length>0)).toBe(true);
 // 离场后仍从事件读取同一公开卡面，不依赖当前手牌或技能列表。
 const after=structuredClone(confirmed.state.core);after.players['0'].hand=[];after.players['0'].activeSkills=[];
 expect(projectFateEvent(event,after,'1').payload).toMatchObject({publicCards:payload.publicCards});
 const hidden=adapter.execute(fixture(),command('CONFIRM_ATTACK',{cardIds:['basic','other'],faceDownIds:['other'],round:state.core.round}));
 const hiddenEvent=hidden.events.find(item=>item.type==='ATTACKS_CONFIRMED')!;
 const publicPayload=projectFateEvent(hiddenEvent,hidden.state.core,'1').payload;
 expect(publicPayload).toMatchObject({publicCards:[{id:'basic'}]});
 expect(JSON.stringify(publicPayload)).not.toContain('other');
});
it('被污染的圣杯允许两张常规攻击，并可选追加第三张',()=>{
 const state=fixture();
 const player=state.core.players['0'];
 player.masterId='m_sakura';player.corruptedGrailActive=true;
 player.hand=[{id:'basic',definitionId:'cardB1'},{id:'other',definitionId:'cardB2'},{id:'third',definitionId:'cardB3'}];
 expect(fateNormalAttackRange(player)).toEqual({minimum:2,maximum:3});
 const two=command('CONFIRM_ATTACK',{cardIds:['basic','other'],faceDownIds:[],round:state.core.round});
 expect(FateDominationDomain.validate(state,two).valid).toBe(true);
 const three=command('CONFIRM_ATTACK',{cardIds:['basic','other','third'],faceDownIds:[],round:state.core.round});
 expect(FateDominationDomain.validate(state,three).valid).toBe(true);
 expect(adapter.execute(state,three).state.core.players['0'].activeAttackIds).toEqual(['basic','other','third']);
});
it('普通攻击与技能攻击共同占常规两张，激活不自动发动阶段能力或结束行动',()=>{
 let state=fixture();
 state=adapter.execute(state,command('SELECT_ATTACK_CARD',{cardId:'basic'})).state;
 const select=command('SELECT_ATTACK_CARD',{cardId:'sc_cu_2'});
 expect(FateDominationDomain.validate(state,select).valid).toBe(true);
 state=adapter.execute(state,select).state;
 const before=state.core.players['0'].mana;
 state=adapter.execute(state,command('CONFIRM_ATTACK',{})).state;
 expect(state.core.players['0'].activeSkills).toContain('sc_cu_2');
 expect(state.core.players['0'].activeAttackIds).toEqual(['basic']);
 expect(state.core.players['0'].mana).toBe(before-3);
 expect(state.core.players['0'].locationId).toBe('miyama');
 expect(state.core.currentPlayerId).toBe('0');expect(state.core.phase).toBe('action');
 const use=command('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId:'shinto'});
 expect(FateDominationDomain.validate(state,use).valid).toBe(true);
 const moved=adapter.execute(state,use).state;
 expect(moved.core.players['0'].locationId).toBe('shinto');
 expect(moved.core.players['0'].mana).toBe(before-3);
 expect(FateDominationDomain.validate(moved,command('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId:'recon'})).valid).toBe(false);
});
it('未激活的非被动技能不能直接发动，技能区攻击要求出牌前至少八魔力',()=>{
 const state=fixture();
 expect(FateDominationDomain.validate(state,command('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId:'shinto'})).valid).toBe(false);
 state.core.players['0'].mana=7;
 expect(FateDominationDomain.validate(state,command('SELECT_ATTACK_CARD',{cardId:'sc_cu_2'})).valid).toBe(false);
});
it('肯尼斯低于八魔力仍可打出技能牌，但仍需支付实际费用',()=>{
 const state=fixture();
 const player=state.core.players['0'];
 player.masterId='m_kayneth'; player.mana=3;
 const confirm=command('CONFIRM_ATTACK',{cardIds:['sc_cu_2','basic'],faceDownIds:['basic'],round:state.core.round});
 expect(FateDominationDomain.validate(state,confirm).valid).toBe(true);
 expect(adapter.execute(state,confirm).state.core.players['0'].mana).toBe(0);
 player.mana=2;
 expect(FateDominationDomain.validate(state,confirm).valid).toBe(false);
});
it('战斗续行可离开交战，但仍禁止工房及已满的侦察',()=>{
 const initial=fixture();
 initial.core.players['1'].locationId='miyama';
 initial.core.battlefield.miyama.playerIds=['0','1'];
 initial.core.players['2'].locationId='recon';
 initial.core.battlefield.recon.playerIds=['2'];
 expect(FateDominationDomain.validate(initial,command('MOVE_PLAYER',{locationId:'shinto'}))).toMatchObject({valid:false,error:'engaged'});
 const confirm=command('CONFIRM_ATTACK',{cardIds:['basic','sc_cu_2'],faceDownIds:[],round:initial.core.round});
 expect(FateDominationDomain.validate(initial,confirm).valid).toBe(true);
 const active=adapter.execute(initial,confirm).state;
 const moveWithSkill=(targetLocationId:string)=>command('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId});
 expect(FateDominationDomain.validate(active,moveWithSkill('workshop')).valid).toBe(false);
 expect(FateDominationDomain.validate(active,moveWithSkill('recon'))).toMatchObject({valid:false,error:'locationFull'});
 active.core.battlefield.recon.playerIds=[];
 active.core.players['2'].locationId=null;
 const move=moveWithSkill('recon');
 expect(FateDominationDomain.validate(active,move).valid).toBe(true);
 const after=adapter.execute(active,move).state;
 expect(after.core.players['0']).toMatchObject({locationId:'recon',mana:active.core.players['0'].mana});
 expect(after.core.battlefield.miyama.playerIds).toEqual(['1']);
});
it.each([
 {origin:'miyama',destination:'shinto',before:7,after:9},
 {origin:'shinto',destination:'miyama',before:9,after:7},
] as const)('战斗续行从 $origin 移到 $destination 后按新战场事件重算迅捷威力',({origin,destination,before,after})=>{
 const initial=fixture();
 initial.core.players['0'].locationId=origin;
 initial.core.players['0'].deploymentSlot=null;
 initial.core.battlefield.miyama.playerIds=origin==='miyama'?['0']:[];
 initial.core.battlefield.shinto.playerIds=origin==='shinto'?['0']:[];
 initial.core.battlefield.shinto.eventCards=[FATE_EVENTS.find(event=>event.id==='fuyuki_E11')!];
 const confirm=command('CONFIRM_ATTACK',{cardIds:['basic','sc_cu_2'],faceDownIds:[],round:initial.core.round});
 expect(FateDominationDomain.validate(initial,confirm).valid).toBe(true);
 const active=adapter.execute(initial,confirm).state;
 expect(calculateFatePower(active.core,'0',active.core.players['0'].activeAttackIds)).toBe(before);
 const move=command('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId:destination});
 expect(FateDominationDomain.validate(active,move).valid).toBe(true);
 const moved=adapter.execute(active,move).state;
 expect(moved.core.players['0'].locationId).toBe(destination);
 expect(calculateFatePower(moved.core,'0',moved.core.players['0'].activeAttackIds)).toBe(after);
});
it('狂化兰斯洛特的被动允许低于8魔力打出从者技能，但仍须支付牌面魔耗',()=>{
 const state=fixture();const player=state.core.players['0'];const berserker=FATE_SERVANTS.find(servant=>servant.id==='servant-berserker')!;
 player.servantId=berserker.id;player.skills=berserker.skillCards!.map(skill=>({...skill}));player.mana=7;
 const select=command('SELECT_ATTACK_CARD',{cardId:'sc_lance_1'});
 expect(FateDominationDomain.validate(state,select).valid).toBe(true);
 expect(FateDominationDomain.validate(state,command('SELECT_ATTACK_CARD',{cardId:'sc_lance_2'}))).toMatchObject({valid:false,error:'staleCard'});
 player.mana=3;
 expect(FateDominationDomain.validate(state,select)).toMatchObject({valid:false,error:'notEnoughMana'});
 player.mana=8;
 expect(FateDominationDomain.validate(state,command('SELECT_ATTACK_CARD',{cardId:'sc_lance_2'}))).toMatchObject({valid:false,error:'staleCard'});
});
it('激活技能的印刷威力计入合计威力',()=>{
 const state=fixture();const before=calculateFatePower(state.core,'0',[]);
 state.core.players['0'].activeSkills=['sc_cu_2'];
 expect(calculateFatePower(state.core,'0',[])-before).toBe(5);
});
it('有合法常规两张时不能直接结束行动；打出后由玩家主动结束',()=>{
 let state=fixture();
 expect(FateDominationDomain.validate(state,command('PASS_ACTION',{})).valid).toBe(false);
 state=adapter.execute(state,command('SELECT_ATTACK_CARD',{cardId:'basic'})).state;
 state=adapter.execute(state,command('SELECT_ATTACK_CARD',{cardId:'other'})).state;
 state=adapter.execute(state,command('CONFIRM_ATTACK',{})).state;
 expect(FateDominationDomain.validate(state,command('PASS_ACTION',{})).valid).toBe(true);
});
it('历史技能事件仍按原合同扣费并激活，旧快照不会重复发动已用能力',()=>{
 const state=fixture();state.core.players['0'].mana=12;
 const core=FateDominationDomain.reduce(state.core,{type:'SKILL_PLAYED',payload:{playerId:'0',skillId:'sc_cu_2',manaSpent:3},timestamp:1});
 expect(core.players['0'].mana).toBe(9);expect(core.players['0'].activeSkills).toContain('sc_cu_2');
 const old=structuredClone({...state,core});delete (old.core.players['0'] as Partial<typeof old.core.players['0']>).usedAbilityIds;
 const migrated=FateDominationDomain.normalizeRuntimeState!(old);
 expect(migrated.core.players['0'].usedAbilityIds).toContain('sc_cu_2');
 expect(FateDominationDomain.validate(migrated,command('PLAY_SKILL',{skillId:'sc_cu_2',targetLocationId:'shinto'})).valid).toBe(false);
});

it('客户端一次确认提交两张实例，无需提前写入选择事件',()=>{
 const state=fixture();const before=structuredClone(state);
 const confirm=command('CONFIRM_ATTACK',{cardIds:['basic','other'],faceDownIds:[],round:state.core.round});
 expect(FateDominationDomain.validate(state,confirm).valid).toBe(true);
 const result=adapter.execute(state,confirm);
 expect(result.events.filter(event=>event.type==='ATTACK_CARD_SELECTED')).toHaveLength(0);
 expect(result.events.filter(event=>event.type==='ATTACKS_CONFIRMED')).toHaveLength(1);
 expect(result.state.core.players['0'].activeAttackIds).toEqual(['basic','other']);
 expect(result.state.core.players['0'].normalAttackPlayed).toBe(true);
 expect(state).toEqual(before);
 expect(FateDominationDomain.validate(result.state,confirm).valid).toBe(false);
});
it('原子确认拒绝重复实例、越界暗置和过期回合，不能回退到旧选择',()=>{
 let state=fixture();
 state=adapter.execute(state,command('SELECT_ATTACK_CARD',{cardId:'basic'})).state;
 state=adapter.execute(state,command('SELECT_ATTACK_CARD',{cardId:'other'})).state;
 for(const payload of [
  {cardIds:['basic','basic'],faceDownIds:[],round:state.core.round},
  {cardIds:['basic','other'],faceDownIds:['missing'],round:state.core.round},
  {cardIds:['basic','other'],faceDownIds:['basic','basic'],round:state.core.round},
  {cardIds:['basic','other'],faceDownIds:[],round:state.core.round+1},
  {cardIds:['basic','other']},
 ]) expect(FateDominationDomain.validate(state,command('CONFIRM_ATTACK',payload)).valid,JSON.stringify(payload)).toBe(false);
 expect(FateDominationDomain.validate(state,command('CONFIRM_ATTACK',{})).valid).toBe(true);
});
it('原子混合出牌与旧选择路径等价，费用变化后重验，旧失效选择不会阻止结束',()=>{
 const initial=fixture();
 const atomic=command('CONFIRM_ATTACK',{cardIds:['basic','sc_cu_2'],faceDownIds:[],round:initial.core.round});
 expect(FateDominationDomain.validate(initial,atomic).valid).toBe(true);
 const direct=adapter.execute(initial,atomic).state;
 let legacy=adapter.execute(initial,command('SELECT_ATTACK_CARD',{cardId:'basic'})).state;
 legacy=adapter.execute(legacy,command('SELECT_ATTACK_CARD',{cardId:'sc_cu_2'})).state;
 legacy=adapter.execute(legacy,command('CONFIRM_ATTACK',{})).state;
 expect(direct.core).toEqual(legacy.core);
 const changed=structuredClone(initial);changed.core.players['0'].mana=0;
 expect(FateDominationDomain.validate(changed,atomic).valid).toBe(false);
 // Old saved drafts are UI intent, not a reason to trap a player with no legal normal play.
 changed.core.players['0'].hand=[];changed.core.players['0'].skills=[];
 changed.core.players['0'].selectedAttackIds=['removed'];
 changed.core.players['0'].selectedFaceDownIds=['removed'];
 const pass=command('PASS_ACTION',{});
 expect(FateDominationDomain.validate(changed,pass).valid).toBe(true);
 const passed=adapter.execute(changed,pass).state;
 expect(passed.core.players['0'].selectedAttackIds).toEqual([]);
 expect(passed.core.players['0'].selectedFaceDownIds).toEqual([]);
});

it('小圣杯与风王结界的减费共同影响实付，暗置免费，真名解放后恢复对应费用', () => {
 const state=fixture();
 const player=state.core.players['0'];
 const saber=FATE_SERVANTS.find(servant=>servant.id==='servant-saber')!;
 player.masterId='m_iliya';
 player.servantId=saber.id;
 player.skills=saber.skillCards!;
 player.isRevealed=false;
 expect(fateAttackManaCost(player,'sc_saber_2')).toBe(1);
 expect(fateAttackManaCost(player,'basic')).toBe(0);
 const confirm=command('CONFIRM_ATTACK',{cardIds:['sc_saber_2','other'],faceDownIds:['other'],round:state.core.round});
 const result=adapter.execute(state,confirm);
 expect(result.state.core.players['0'].mana).toBe(11);
 expect(fateAttackManaCost({...player,isRevealed:true},'sc_saber_2')).toBe(3);
 player.mana=7;
 expect(FateDominationDomain.validate(state,confirm)).toMatchObject({valid:false,error:'skillAttackUnavailable'});
});

it('穿刺死棘之枪按打出前的费用扣款，打出后才叠加，下次仍要用新费用验证', () => {
 const state=fixture();
 const player=state.core.players['0'];
 const first=command('CONFIRM_ATTACK',{cardIds:['sc_cu_1','basic'],faceDownIds:['basic'],round:state.core.round});
 const result=adapter.execute(state,first);
 const after=result.state.core.players['0'];
 const printed=fateAttackManaCost(player,'sc_cu_1')!;
 expect(after.mana).toBe(12-printed);
 expect(after.piercingSpearPlays).toBe(1);
 expect(fateAttackManaCost(after,'sc_cu_1')).toBe(printed+2);
 after.activeSkills=[];
 after.activeAttackIds=[];
 after.faceDownAttackIds=[];
 after.normalAttackPlayed=false;
 after.mana=8;
 const second=adapter.execute(result.state,first);
 expect(second.state.core.players['0'].mana).toBe(8-printed-2);
 expect(fateAttackManaCost(second.state.core.players['0'],'sc_cu_1')).toBe(printed+4);
});
