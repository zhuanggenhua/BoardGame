import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { FATE_TUTORIAL_PASSAGES, fateTutorialText } from '../tutorialText';
import { buildFateTutorialPlan } from '../tutorial';
import {FATE_TUTORIAL_LESSONS} from '../tutorialLessons';
import {FATE_ATTACK_BY_ID} from '../data';
import {FATE_TUTORIAL_MAP_PROTECTION} from '../ui/tutorialPresentation';

const normalize = (text:string) => text.replace(/\s+/g,'');
it('首个规则行动之前先说明战争、战果和四阶段，不把终局判定当成开场',()=>{
    const steps=buildFateTutorialPlan().steps;
    const opening=steps.find(step=>step.id==='intro')!;
    const overview=steps.find(step=>step.id==='overview')!;
    const preparation=steps.findIndex(step=>step.fateCopy?.lessonId==='preparation');
    expect(opening.content).toContain(FATE_TUTORIAL_PASSAGES.duration.quote);
    expect(opening.content).toContain(FATE_TUTORIAL_PASSAGES.overviewBattle.quote);
    expect(overview.content).toContain(FATE_TUTORIAL_PASSAGES.overviewPoints.quote);
    expect(overview.content).toContain('准备、前哨、行动和战斗');
    expect(opening.content).not.toContain(FATE_TUTORIAL_PASSAGES.victory.quote);
    expect(steps.indexOf(opening)).toBeLessThan(steps.indexOf(overview));
    expect(steps.indexOf(overview)).toBeLessThan(preparation);
});
it('手牌课程始终保护实际卡牌、威力、身份和席位；地图关系课程另保护印刷读数',()=>{
    const steps=buildFateTutorialPlan().steps;
    const dark=steps.find(step=>step.fateCopy?.lessonId==='battlefieldDarkAttack')!;
    for(const selector of ['.fd-runtime-card','.fd-play-summary','.fd-self-dock','.fd-master-abilities','.fd-runtime-seat','.fd-runtime-map-card-hit','.fd-runtime-pawn'])expect(dark.avoidOverlapSelectors).toContain(selector);
    const movement=steps.find(step=>step.fateCopy?.lessonId==='movement')!;
    const source=steps.find(step=>step.fateCopy?.lessonId==='actionAbility')!;
    expect(FATE_TUTORIAL_MAP_PROTECTION.length).toBeGreaterThan(0);
    for(const selector of FATE_TUTORIAL_MAP_PROTECTION){
        expect(dark.avoidOverlapSelectors).not.toContain(selector);
        expect(movement.avoidOverlapSelectors).toContain(selector);
        expect(source.avoidOverlapSelectors).toContain(selector);
    }
});
it('中文规则摘句能逐项在指定CHM原文转写中找到，不能以改写文案冒充摘句',()=>{
    for(const [id,passage] of Object.entries(FATE_TUTORIAL_PASSAGES)){
        if(!passage.source.startsWith('intake/'))continue;
        const source=readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'..',passage.source),'utf8');
        const raw='sourceQuote' in passage ? passage.sourceQuote : passage.quote;
        expect(normalize(source),id).toContain(normalize(raw));
        if('transcription' in passage)expect(normalize(passage.quote)).toBe(normalize(passage.transcription==='normalize-punctuation' ? raw.replace('则不抽。）。','则不抽）。') : raw.replace(/\s*[（(][CDJK][）)]/g,'')));
    }
});

it('追加的普通攻击能力在移动选择前呈现实际卡文与目的地，不能按从者技能查成空白',()=>{
    const plan=buildFateTutorialPlan();
    const step=plan.steps.find(step=>step.fateCopy?.ability?.attackId==='cardSurveil');
    expect(step?.fateCommand?.type).toBe('PLAY_SKILL');
    expect(step?.fateCommand?.payload.targetLocationId).toBe('shinto');
    expect(step?.fateCopy?.passages).toContain('effectMovementCost');
    expect(step?.fateCopy?.passages).not.toContain('effectMovementEngagement');
    expect(step?.content).toContain(FATE_ATTACK_BY_ID.cardSurveil.desc);
    expect(step!.content.indexOf(FATE_ATTACK_BY_ID.cardSurveil.desc)).toBeLessThan(step!.content.indexOf(FATE_TUTORIAL_PASSAGES.effectMovementCost.quote));
    expect(step?.fateCopy?.input?.text).toContain('新都');
    expect(step?.fateCopy?.input?.text).toContain('点击已打出');
    expect(step?.hideOverlay).toBe(false);
    for (const other of plan.steps.filter(item => item.fateCopy?.lessonId === 'actionAbility' && item !== step)) {
        expect(other.fateCopy?.passages, other.id).not.toContain('effectMovementCost');
    }
});

it('首次骑乘教学说明如何发动已打出的牌',()=>{
    const step=buildFateTutorialPlan().steps.find(item=>item.fateCopy?.lessonId==='riding');
    expect(step?.fateCommand?.type).toBe('PLAY_SKILL');
    expect(step?.content).toContain('点击已打出的“骑乘”，发动坐骑召唤。');
});

it('每张可见课程来自登记摘句与必要功能说明，首课不要求选角，读卡只服务实际能力',()=>{
    const plan=buildFateTutorialPlan();
    expect(plan.steps[0].hiddenAutomation?.kind).toBe('setup-precondition');
    const visible=plan.steps.filter(step=>!step.hiddenAutomation);
    expect(visible[0].id).toBe('intro');
    expect(visible.some(step=>['SELECT_MASTER','SELECT_SERVANT'].includes(step.fateCommand?.type??''))).toBe(false);
    const reading=visible.filter(step=>step.id.startsWith('ui-detail'));
    expect(reading).toHaveLength(0);
    for(const step of visible){
        expect(step.fateCopy,step.id).toBeDefined();
        expect(step.fateCopy?.lessonId,step.id).toBeDefined();
        const goal=FATE_TUTORIAL_LESSONS[step.fateCopy!.lessonId!];
        expect(goal.goal&&goal.when&&goal.why,step.id).toBeTruthy();
        expect(step.content,step.id).toBe(fateTutorialText(step.fateCopy!));
        expect(step.content,step.id).not.toMatch(/上排|下排|右下|2\.5|宽限|本教程|已学过的重复|先选择御主/);
        if(step.fateCopy?.input)expect(step.fateCopy.input.owner,step.id).toBeTruthy();
    }
});

it('教程开局提供全部合法部署；同一规则摘句只在一个真实用途处教学',()=>{
    const plan=buildFateTutorialPlan();
    const passages=plan.steps.flatMap(step=>step.fateCopy?.passages??[]);
    expect(new Set(passages).size).toBe(passages.length);
    const firstAttack=plan.steps.find(step=>step.fateCopy?.passages.includes('attack'))!;
    expect(firstAttack.fateCommand?.type).toBe('CONFIRM_ATTACK');
    const learnerAttacks=plan.steps.filter(step=>step.fateCommand?.type==='CONFIRM_ATTACK' && !(step.fateCommand.payload.faceDownIds as string[]).length);
    expect(learnerAttacks).toHaveLength(1);
    expect(plan.steps.some(step=>step.id==='first-deployment-result'||step.id==='map-camera')).toBe(false);
    const opening=plan.steps.find(step=>step.fateCommandOptions?.some(option=>option.type==='DEPLOY_MASTER'))!;
    expect(opening.fateCommandOptions?.filter(option=>option.type==='DEPLOY_MASTER').map(option=>option.payload.locationId)).toEqual(['workshop','workshop','workshop','miyama','shinto']);
});
