import type { TutorialState } from '../../../engine/types';
import type { FateTutorialStep } from './tutorialContract';
import { fateTutorialText } from '../tutorialText';

interface VisibleTutorialUi {
    inspection: { name: string; source: string } | null;
    detail: string | null;
    masterAbilityTip?: boolean;
    viewerId?: string | null;
    detailEliminated?: boolean;
    seal: boolean;
    discard: boolean;
    deck?: boolean;
    postBattle?: boolean;
    chariotChoice?: boolean;
    chariotSelecting?: boolean;
    attackStaged?: boolean;
    ridingSelectionCount?: number;
    publicCards?: boolean;
    animationPlaying?: boolean;
    movement: boolean;
    identity: boolean;
}
export const FATE_TUTORIAL_TABLE_PROTECTION = ['.fd-play-summary','.fd-phase-control','.fd-self-dock','.fd-self-stats','.fd-self-pile-info','.fd-self-piles','.fd-master-abilities','.fd-event-deck-count','.fd-runtime-map-card-hit','.fd-runtime-deployment-slot:not(:disabled)','.fd-runtime-card','.fd-runtime-pawn','.fd-runtime-opponent-cards','.fd-runtime-seat','[data-tutorial-map-landmark="battle-track"]'];
// 路线课保护地点、地利与箭头。当前战果由常驻读数承载，未放置棋子的印刷积分轨道是底图。
export const FATE_TUTORIAL_MAP_PROTECTION = ['.fd-runtime-map-landmark:not([data-tutorial-map-landmark="battle-track"])'];

/** 教学中的发动来源由实际命令确定；只调整原牌排视野，不选择或提交卡牌。 */
export function fateTutorialAbilitySource(tutorial: TutorialState):string|undefined {
    const command=tutorial.active?(tutorial.step as FateTutorialStep|undefined)?.fateCommand:undefined;
    return command?.type==='PLAY_SKILL'?String(command.payload.skillId):undefined;
}

/** 正文消费同一摘句；可选检视时让阅读对象独占前景，不另写一套窗口讲解。 */
export function presentFateTutorial(tutorial: TutorialState, ui: VisibleTutorialUi): TutorialState {
    if (!tutorial.active || !tutorial.step) return tutorial;
    const step = tutorial.step as FateTutorialStep;
    const expected = step.fateCommand;
    const hide = () => ({ ...tutorial, step: { ...step, hideOverlay:true, highlightTarget:undefined } });
    // 演出期间暂停教程自动动作，结束后恢复当前步骤，不改写游戏服状态。
    if (ui.animationPlaying) return { ...hide(), pendingAnimationAdvance:true };
    if (ui.inspection || ui.detail || ui.seal || ui.discard || ui.deck || ui.postBattle || ui.chariotChoice || (ui.publicCards && step.id.startsWith('ui-public-cards')) || (ui.attackStaged && expected?.type==='CONFIRM_ATTACK')) return hide();
    if (ui.chariotSelecting && expected?.type === 'PLAY_SKILL' && expected.payload.targetCardId && step.fateCopy) {
        const fateCopy = { ...step.fateCopy, input: { text: '点击亮起的事件牌。', owner: 'PLAY_SKILL' } };
        return { ...tutorial, step: { ...step, content: fateTutorialText(fateCopy), highlightTarget: `fate-chariot-target-${String(expected.payload.targetCardId)}`, highlightFrame: 'none' } };
    }
    if (ui.movement && expected?.type==='MOVE_PLAYER') return {...tutorial,step:{...step,highlightTarget:`fate-location-${String(expected.payload.locationId)}`,highlightFrame:'none'}};
    if(expected?.type==='SYS_INTERACTION_RESPOND' && Array.isArray(expected.payload.optionIds) && (ui.ridingSelectionCount??0)>=expected.payload.optionIds.length)return hide();
    return tutorial;
}
