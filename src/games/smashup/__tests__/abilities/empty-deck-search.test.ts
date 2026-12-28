import { beforeAll, expect, it } from 'vitest';
import { initAllAbilities } from '../../abilities';
import { SU_COMMANDS, SU_EVENTS, type SmashUpCore, type SmashUpEvent } from '../../domain/types';
import { createEffectProgram, createAbilityRuntimeContinuation } from '../../domain/abilityRuntime';
import { reduceSmashUpMatchState } from '../../domain/actionResolutionFrame';
import { getFirstPrompt, getPromptSourceId, getPromptOptions, makeBase, makeCard, makeMatchState, makeMinion, makePlayer, makeState, respondToPromptOption } from '../helpers';
import { defaultTestRandom, runCommand } from '../testRunner';
beforeAll(() => initAllAbilities());

it.each([
    ['grimms_fairy_tales_fairy_godmothers_blessing','action','diy_konoha_ninken','fusion'],
    ['grimms_fairy_tales_basket_of_goodies','action','diy_konoha_ninken','fusion'],
    ['grimms_fairy_tales_rumpelstiltskin','minion','diy_konoha_ninken','fusion'],
    ['anansi_tales_the_perfect_gift','action','wizard_mystic_studies','action'],
    ['anansi_tales_anansi_the_spider','minion','wizard_mystic_studies','action'],
    ['diy_konoha_naruto','minion','diy_konoha_naruto','minion'],
] as const)('%s 的显式牌库搜索在空库时先洗入弃牌', (source,type,target,targetType) => {
    const state=makeMatchState(makeState({players:{
        '0':makePlayer('0',{hand:[makeCard('source',source,type,'0'),makeCard('spare','dino_king_rex','minion','0')],
            deck:[],discard:[makeCard('target',target,targetType,'0')]}),'1':makePlayer('1')},bases:[makeBase('base_the_factory')]}));
    let result=runCommand(state,{type:type==='minion'?SU_COMMANDS.PLAY_MINION:SU_COMMANDS.PLAY_ACTION,
        playerId:'0',payload:{cardUid:'source',baseIndex:0}} as any);
    expect(result.success,result.error).toBe(true);
    if(source==='anansi_tales_anansi_the_spider') result=runCommand(result.finalState,{type:SU_COMMANDS.USE_TALENT,playerId:'0',payload:{minionUid:'source',baseIndex:0}});
    expect(result.success,result.error).toBe(true);
    expect(result.events.some(e=>e.type===SU_EVENTS.DECK_REORDERED)).toBe(true);
    if(source==='diy_konoha_naruto') expect(result.finalState.core.bases[0].minions.map(m=>m.uid)).toContain('target');
    else expect(getPromptOptions(getFirstPrompt(result.finalState)).some(o=>o.value?.cardUid==='target')).toBe(true);
    expect(result.finalState.core.players['0'].discard.map(c=>c.uid)).not.toContain('target');
});

it('团队合作明确选择搜索空牌库后，可找到洗入的搭档',()=>{
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source','grimms_fairy_tales_teamwork','action','0')],
        deck:[],discard:[makeCard('target','grimms_fairy_tales_gretel','minion','0')]}),'1':makePlayer('1')},
        bases:[makeBase('base_the_factory',[makeMinion('hansel','grimms_fairy_tales_hansel','0',3)])]}));
    const played=runCommand(state,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'source'}});
    const minion=respondToPromptOption(played.finalState,o=>o.value?.minionUid==='hansel','选择汉塞尔');
    const zone=respondToPromptOption(minion.finalState,o=>o.value?.zones?.length===1&&o.value.zones[0]==='deck','搜索牌库');
    expect(zone.success,zone.error).toBe(true);
    const chosen=respondToPromptOption(zone.finalState,o=>o.value?.cardUid==='target'&&o.value?.mode==='toHand','找到格蕾特');
    expect(chosen.success,chosen.error).toBe(true);
    expect(chosen.finalState.core.players['0'].hand.map(c=>c.uid)).toContain('target');
});

it('林中小屋的检索可先洗空库的弃牌，再回收力量不超过3的随从',()=>{
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source','dino_king_rex','minion','0')],deck:[],discard:[makeCard('target','robot_zapbot','minion','0')]}),'1':makePlayer('1')},
        bases:[makeBase('base_woodland_cottage')]}));
    const played=runCommand(state,{type:SU_COMMANDS.PLAY_MINION,playerId:'0',payload:{cardUid:'source',baseIndex:0}});
    const reaction=respondToPromptOption(played.finalState,o=>String(o.value?.triggerId).includes('base_woodland_cottage'),'接受林中小屋');
    expect(reaction.success,reaction.error).toBe(true);
    const chosen=respondToPromptOption(reaction.finalState,o=>o.value?.cardUid==='target','检索小随从');
    expect(chosen.success,chosen.error).toBe(true);
    expect(chosen.finalState.core.players['0'].hand.map(c=>c.uid)).toContain('target');
});

it('樵夫斧头先实际摧毁大灰狼，再从空库重建后的牌库额外打出随从',()=>{
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source','grimms_fairy_tales_the_woodsmans_axe','action','0')],deck:[],discard:[makeCard('target','robot_zapbot','minion','0')]}),'1':makePlayer('1')},
        bases:[makeBase('base_the_factory',[makeMinion('wolf','grimms_fairy_tales_big_bad_wolf','0',6)])]}));
    const played=runCommand(state,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'source'}});
    const wolf=respondToPromptOption(played.finalState,o=>o.value?.minionUid==='wolf','摧毁大灰狼');
    expect(wolf.success,wolf.error).toBe(true);
    const chosen=respondToPromptOption(wolf.finalState,o=>o.value?.cardUid==='target','额外打出随从');
    expect(chosen.success,chosen.error).toBe(true);
    expect(chosen.finalState.core.bases[0].minions.map(m=>m.uid)).toContain('target');
});

it.each(['grimms_fairy_tales_fairy_godmothers_blessing','grimms_fairy_tales_basket_of_goodies','grimms_fairy_tales_rumpelstiltskin'])('%s 检索置顶前洗切其余牌并公开所选牌',source=>{
    const minion=source.endsWith('rumpelstiltskin');
    const actionTarget=source.endsWith('basket_of_goodies');
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source',source,minion?'minion':'action','0')],
        deck:[makeCard('target',actionTarget?'wizard_mystic_studies':'robot_zapbot',actionTarget?'action':'minion','0'),
            makeCard('b','dino_king_rex','minion','0'),makeCard('c','dino_king_rex','minion','0')]}),'1':makePlayer('1')},bases:[makeBase('base_the_factory')]}));
    const random={...defaultTestRandom,shuffle:<T>(cards:T[])=>[...cards].reverse()};
    const played=runCommand(state,{type:minion?SU_COMMANDS.PLAY_MINION:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'source',baseIndex:0}} as any,random);
    const found=respondToPromptOption(played.finalState,o=>o.value?.cardUid==='target','置顶检索到的牌','0',random);
    expect(found.success,found.error).toBe(true);
    expect(found.finalState.core.players['0'].deck.map(c=>c.uid)).toEqual(['target','c','b']);
    expect(found.events.find(e=>e.type===SU_EVENTS.REVEAL_DECK_TOP)?.payload).toMatchObject({viewerPlayerId:'all',cards:[{uid:'target'}]});
});

it.each([
    ['grimms_fairy_tales_fairy_godmothers_blessing','wizard_mystic_studies','action'],
    ['grimms_fairy_tales_basket_of_goodies','dino_king_rex','minion'],
] as const)('%s 搜索后确无合格牌也完成检索和洗牌', (source,defId,type)=>{
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source',source,'action','0')],deck:[makeCard('a',defId,type,'0'),makeCard('b',defId,type,'0')]}),'1':makePlayer('1')},bases:[makeBase('base_the_factory')]}));
    const result=runCommand(state,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'source'}},
        {...defaultTestRandom,shuffle:<T>(cards:T[])=>[...cards].reverse()});
    expect(result.success,result.error).toBe(true);
    expect(result.events.some(e=>e.type===SU_EVENTS.DECK_INSPECTED)).toBe(true);
    expect(result.finalState.core.players['0'].deck.map(c=>c.uid)).toEqual(['b','a']);
    expect(getFirstPrompt(result.finalState)).toBeFalsy();
});

it('林中小屋接受搜索后必须取合格牌，洗切其余牌并消费本次检索',()=>{
    const state=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('source','dino_king_rex','minion','0')],deck:[makeCard('target','robot_zapbot','minion','0'),
            makeCard('b','wizard_mystic_studies','action','0'),makeCard('c','wizard_mystic_studies','action','0')]}),'1':makePlayer('1')},bases:[makeBase('base_woodland_cottage')]}));
    const random={...defaultTestRandom,shuffle:<T>(cards:T[])=>[...cards].reverse()};
    const played=runCommand(state,{type:SU_COMMANDS.PLAY_MINION,playerId:'0',payload:{cardUid:'source',baseIndex:0}},random);
    const start=respondToPromptOption(played.finalState,o=>String(o.value?.triggerId).includes('base_woodland_cottage'),'发动检索','0',random);
    expect(getPromptOptions(getFirstPrompt(start.finalState)).some(o=>o.value?.skip===true)).toBe(false);
    const result=respondToPromptOption(start.finalState,o=>o.value?.cardUid==='target','完成林中小屋检索','0',random);
    expect(result.success,result.error).toBe(true);
    expect(result.finalState.core.players['0'].deck.map(c=>c.uid)).toEqual(['c','b']);
    expect(result.finalState.core.bases[0].metadata?.woodlandCottageUsedTurn_0).toBe(state.core.turnNumber);
});


const outerAfterAxe = createEffectProgram<Record<string, never>, SmashUpCore, SmashUpEvent>(() => ({
    events:[{type:SU_EVENTS.VP_AWARDED,payload:{playerId:'0',amount:1,reason:'测试外层行动续接'},timestamp:100}],
}),{stableId:'test:axe-outer-body'});

it.each([false,true])('樵夫斧头等待九命之家选择，救下=%s 后仅按实际摧毁事实检索，外层续接顺序正确',save=>{
    const initial=makeMatchState(makeState({players:{'0':makePlayer('0',{
        hand:[makeCard('axe','grimms_fairy_tales_the_woodsmans_axe','action','0')],
        deck:[makeCard('target','robot_zapbot','minion','0')]}),'1':makePlayer('1')},
        bases:[makeBase('base_the_factory',[makeMinion('wolf','grimms_fairy_tales_big_bad_wolf','1',6)]),makeBase('base_house_of_nine_lives')]}));
    const played=runCommand(initial,{type:SU_COMMANDS.PLAY_ACTION,playerId:'0',payload:{cardUid:'axe'}});
    expect(played.success,played.error).toBe(true);
    const actionFrame=played.finalState.sys.resolution!.frames.find(f=>f.kind==='smashup-action-resolution'&&f.metadata?.cardUid==='axe')!;
    const withOuter=reduceSmashUpMatchState(played.finalState,{type:SU_EVENTS.ACTION_BODY_CONTINUATION_REGISTERED,
        payload:{instanceId:actionFrame.id,continuation:createAbilityRuntimeContinuation({},outerAfterAxe).createEvent(100)},timestamp:100});
    const chosen=respondToPromptOption(withOuter,o=>o.value?.minionUid==='wolf','选择大灰狼');
    expect(chosen.success,chosen.error).toBe(true);
    expect(getPromptSourceId(getFirstPrompt(chosen.finalState))).toBe('base_nine_lives_intercept');
    expect(chosen.finalState.core.players['0'].vp).toBe(0);
    const answered=respondToPromptOption(chosen.finalState,o=>o.value?.move===save,'决定是否救下','1');
    expect(answered.success,answered.error).toBe(true);
    if(save){
        expect(answered.finalState.core.bases[1].minions.map(m=>m.uid)).toContain('wolf');
        expect(getFirstPrompt(answered.finalState)).toBeFalsy();
        expect(answered.finalState.core.players['0'].vp).toBe(1);
    } else {
        expect(answered.finalState.core.players['1'].discard.map(c=>c.uid)).toContain('wolf');
        expect(answered.finalState.core.players['0'].vp).toBe(0);
        expect(getPromptSourceId(getFirstPrompt(answered.finalState))).toBe('grimms_fairy_tales_the_woodsmans_axe_deck');
        const searched=respondToPromptOption(answered.finalState,o=>o.value?.cardUid==='target','检索并额外打出');
        expect(searched.success,searched.error).toBe(true);
        expect(searched.finalState.core.bases[0].minions.map(m=>m.uid)).toContain('target');
        expect(searched.finalState.core.players['0'].vp).toBe(1);
        expect(getFirstPrompt(searched.finalState)).toBeFalsy();
    }
    const events=[...chosen.events,...answered.events];
    const releases=events.filter(e=>e.type===SU_EVENTS.ACTION_BODY_CONTINUATION_RELEASED);
    expect(new Set(releases.map(e=>(e.payload as {continuationId:string}).continuationId)).size).toBe(releases.length);
});
