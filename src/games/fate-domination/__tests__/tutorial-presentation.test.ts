import { expect, it } from 'vitest';
import { DEFAULT_TUTORIAL_STATE } from '../../../engine/types';
import { FATE_TUTORIAL_TABLE_PROTECTION, presentFateTutorial } from '../ui/tutorialPresentation';
import { fateTutorialText, type FateTutorialCopy } from '../tutorialText';

const closed = { inspection:null,detail:null,seal:false,discard:false,deck:false,movement:false,identity:false };
const copy:FateTutorialCopy={passages:['masterDraw'],input:{text:'发动战略部署。',owner:'PLAY_SKILL'}};
const tutorial={...DEFAULT_TUTORIAL_STATE,active:true,step:{id:'play-master',fateCopy:copy,content:fateTutorialText(copy),highlightTarget:'fate-self',avoidOverlapSelectors:FATE_TUTORIAL_TABLE_PROTECTION}};
it('演出期间隐藏教学并暂停自动步骤，退场后恢复同一步',()=>{
    const playing=presentFateTutorial(tutorial,{...closed,animationPlaying:true});
    expect(playing.pendingAnimationAdvance).toBe(true);
    expect(playing.step?.hideOverlay).toBe(true);
    expect(playing.step?.id).toBe(tutorial.step.id);
    const resumed=presentFateTutorial(tutorial,{...closed,animationPlaying:false});
    expect(resumed.pendingAnimationAdvance).toBeFalsy();
    expect(resumed.step).toBe(tutorial.step);
});
it('本人能力使用同一摘句，对手详情不显示本人的操作教学',()=>{
    const command={...tutorial,step:{...tutorial.step,fateCommand:{type:'PLAY_SKILL',payload:{skillId:'m_waver_s2:1'}}}};
    expect(presentFateTutorial(command,{...closed,detail:'1',viewerId:'0'}).step?.hideOverlay).toBe(true);
    const own=presentFateTutorial(command,{...closed,detail:'0',viewerId:'0'});
    expect(own.step?.hideOverlay).toBe(true);
    expect(own.step?.highlightTarget).toBeUndefined();
});
it('可选完整卡面检视隐藏教学浮层，返回后恢复同一规则步骤，不另写窗口布局说明',()=>{
    const inspection=presentFateTutorial(tutorial,{...closed,inspection:{name:'韦伯',source:'detail'}});
    expect(inspection.step?.hideOverlay).toBe(true);
    expect(inspection.step?.highlightTarget).toBeUndefined();
    expect(inspection.step?.id).toBe(tutorial.step.id);
    expect(presentFateTutorial(tutorial,closed).step?.content).toBe(tutorial.step.content);
});
it('令咒和弃牌面板独占当前决定，不在已选效果旁重复选择与确认',()=>{
    const seal={...tutorial,step:{...tutorial.step,fateCommand:{type:'USE_COMMAND_SPELL',payload:{effect:'mana'}}}};
    expect(presentFateTutorial(seal,{...closed,seal:true}).step?.hideOverlay).toBe(true);
    expect(presentFateTutorial(tutorial,{...closed,seal:true}).step?.hideOverlay).toBe(true);
    const discard={...tutorial,step:{...tutorial.step,id:'ui-pile-1'}};
    expect(presentFateTutorial(discard,{...closed,discard:true}).step?.hideOverlay).toBe(true);
    expect(presentFateTutorial(tutorial,{...closed,deck:true}).step?.hideOverlay).toBe(true);
    expect(presentFateTutorial(discard,{...closed,postBattle:true}).step?.hideOverlay).toBe(true);
    const publicCards={...tutorial,step:{...tutorial.step,id:'ui-public-cards-1'}};
    expect(presentFateTutorial(publicCards,{...closed,publicCards:true}).step?.hideOverlay).toBe(true);
    expect(presentFateTutorial(tutorial,{...closed,publicCards:true}).step?.hideOverlay).not.toBe(true);
});
it('地图动作选择来源时保留当前提示，地点没有额外待确认投影',()=>{
    const choosing=presentFateTutorial(tutorial,{...closed,movement:true});
    expect(choosing.step?.content).toBe(tutorial.step.content);
    expect(choosing.step?.hideOverlay).not.toBe(true);
    expect(choosing.step?.avoidOverlapSelectors).toContain('.fd-runtime-seat');
});
it('神威车轮已激活后只提示选择事件，不再要求重复点击牌',()=>{
    const copy:FateTutorialCopy={lessonId:'chariotTarget',passages:[],ability:{servantId:'servant-rider',skillId:'sc_iskandar_2'},input:{text:'点击已打出的“神威车轮”，再选地图上亮起的事件牌。',owner:'PLAY_SKILL'}};
    const step={...tutorial.step,fateCopy:copy,content:fateTutorialText(copy),fateCommand:{type:'PLAY_SKILL',payload:{skillId:'sc_iskandar_2:4',targetCardId:'event'}}};
    const shown=presentFateTutorial({...tutorial,step},{...closed,chariotSelecting:true});
    expect(shown.step?.content).toContain('点击亮起的事件牌。');
    expect(shown.step?.content).not.toContain('点击已打出的');
    expect(step.content).toContain('点击已打出的');
});
it('普通草稿和骑乘选择完成后由正式所选卡与确认承接，不再重复目标名单',()=>{
    const attack={...tutorial,step:{...tutorial.step,fateCommand:{type:'CONFIRM_ATTACK',payload:{}}}};
    expect(presentFateTutorial(attack,{...closed,attackStaged:true}).step?.hideOverlay).toBe(true);
    const riding={...tutorial,step:{...tutorial.step,fateCommand:{type:'SYS_INTERACTION_RESPOND',payload:{optionIds:['a','b','c']}}}};
    expect(presentFateTutorial(riding,{...closed,ridingSelectionCount:2}).step?.hideOverlay).not.toBe(true);
    expect(presentFateTutorial(riding,{...closed,ridingSelectionCount:3}).step?.hideOverlay).toBe(true);
});
