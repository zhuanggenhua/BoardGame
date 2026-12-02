import { FATE_ATTACK_BY_ID, FATE_MASTERS, FATE_SERVANTS } from './data';
import type {FateLessonId} from './tutorialLessons';

const play = 'intake/rules/chm-进行一场圣杯战争.md';
const introduction = 'intake/rules/chm-前情提要与内容物介绍.md';
const excerpt = (source: string, section: string, quote: string) => ({ source, section, quote });
const paperExcerpt = (source:string,section:string,sourceQuote:string) => ({...excerpt(source,section,sourceQuote.replace(/\s*[（(][C-EJK][）)]\s*/g,'')),sourceQuote,transcription:'omit-paper-figure-labels' as const});
const sentenceExcerpt = (source:string,section:string,sourceQuote:string) => ({...excerpt(source,section,`${sourceQuote.replace(/([。！？]|）)$/,'$1')}。`.replace(/。。$/,'。')),sourceQuote,transcription:'append-period' as const});
const paperSentenceExcerpt = (source:string,section:string,sourceQuote:string) => ({...excerpt(source,section,`${sourceQuote.replace(/\s*[（(][C-EJK][）)]\s*/g,'')}。`.replace(/。。$/,'。')),sourceQuote,transcription:'omit-paper-and-append-period' as const});
const punctuationExcerpt = (source:string,section:string,sourceQuote:string) => ({...excerpt(source,section,sourceQuote.replace('则不抽。）。','则不抽）。')),sourceQuote,transcription:'normalize-punctuation' as const});

/** 同语种只摘取当前所需原句；定位与操作说明保留在作者数据，不进入玩家正文。 */
export const FATE_TUTORIAL_PASSAGES = {
    duration: excerpt(introduction, '如何进行游戏', '圣杯战争将持续11天【回合】。'),
    overviewBattle: excerpt(introduction, '如何进行游戏', '每个夜晚【战力结算】，玩家将有机会与其他玩家战斗，以便在冬木市各地占领不同的目标，从而获得超越对手的优势。'),
    overviewPoints: excerpt(introduction, '如何进行游戏', '他们在战斗中的取胜以及其他增加他们在圣杯战争中获胜机会的行动，如进行侦察，将具体地转化为战果点数 (VP) 用以衡量。'),
    victory: excerpt(introduction, '如何进行游戏', '在第 11 天【回合结束时】，拥有最多 VP 的玩家将获得圣杯并赢得游戏。'),
    order: excerpt(play, '游戏流程', '当所有玩家进行完了一个阶段后，进入下一阶段并重复上述过程。'),
    preparation: punctuationExcerpt(play, '准备阶段', '按回合顺位，所有玩家从他们的牌堆中抽牌，将他们的手牌补充到上限（通常为3，此时已经有3张以上则不抽。）。'),
    deployment: paperExcerpt(play, '前哨阶段（白天）', '按回合顺位，玩家们将自己的御主立牌部署于魔术工房或战场（不可部署于侦查），若部署于魔术工房，该玩家立即获得部署处所标注的魔力值（C）。'),
    deploymentPlaces: sentenceExcerpt(play, '前哨阶段（白天）', '按回合顺位，玩家们将自己的御主立牌部署于魔术工房或战场（不可部署于侦查）'),
    workshopOrder: sentenceExcerpt(play, '前哨阶段（白天）', '若部署于魔术工房，该玩家立即获得部署处所标注的魔力值'),
    terrainOrder: excerpt(introduction, 'D –地利区', '玩家若选择部署于此，由数字的由高到低依次部署并获得等于其数字的基础地利值，地利值将在计算战力时增加您的合计威力。'),
    terrain: paperSentenceExcerpt(play, '前哨阶段（白天）', '若部署于战场且位于地利位置（D），战力结算时，若该玩家仍位于此位置，获得等同于该地利位置标注的地利数的合计威力'),
    outpostAbility: excerpt(play, '前哨阶段（白天）', '玩家可以于自己的前哨阶段的任意时候（包括部署前和部署后）使用自己的“前哨阶段”能力。'),
    actionOrder: excerpt(play, '行动阶段（夜晚）', '1.进行常规移动。2.进行常规出牌。'),
    actionAbility: excerpt(play, '行动阶段（夜晚）', '玩家可以于自己的行动阶段的任意时刻使用自己的“行动阶段”能力。'),
    activatedAbility: excerpt(play, '行动阶段（夜晚）', '需要将此牌激活才可使用。（激活：明置于你的攻击区）'),
    movement: paperExcerpt(play, '常规移动', '你可以通过花费合计的移动成本（E），从一处地点移动至另一处。'),
    movementPayment: excerpt(play, '常规移动', '常规移动不可拆分，需一次决定起点与终点且一次性花费魔力。'),
    engagement: excerpt(play, '常规移动', '若你与至少一名对手（包括玩家和NPC）一起位于一处会发生战斗的战场，则你处于“交战状态”，此时你无法进行常规移动。'),
    effectMovement: excerpt(play, '效果移动', '一些效果记为“沿着/逆着箭头移动X步”“移动至XX地点”，使用这些效果移动时若无特别说明，无需花费移动成本，且默认无视交战状态。'),
    effectMovementCost: sentenceExcerpt(play, '效果移动', '使用这些效果移动时若无特别说明，无需花费移动成本'),
    effectMovementEngagement: excerpt(play, '效果移动', '默认无视交战状态'),
    battlefieldReward: sentenceExcerpt(play, '战力结算', '令胜利者（们）获得该战场事件牌的战果点数之和的战果'),
    attack: excerpt(play, '常规出牌', '打出正好两张攻击牌作为你本回合的常规出牌。'),
    mixedAttack: excerpt(play, '常规出牌', '它们可以是你手中的普通攻击牌（背面为深蓝色），或是你技能区的技能攻击（背面为红色且具有魔力消耗和威力）'),
    sealOverview: sentenceExcerpt(introduction, '令咒', '通常每名玩家在游戏开始时拥有 3 枚令咒；每枚令咒在每局游戏中都可以使用一次'),
    skillThreshold: excerpt(play, '常规出牌', '通常你必须在出牌前拥有8点及以上的魔力才可以从技能区打出攻击。'),
    attackFields: paperExcerpt(introduction,'攻击卡牌','攻击牌有魔力消耗 (J) 和基本威力 (K)。'),
    playTiming: excerpt(introduction,'能力卡牌','“打出时：”-可以理解为在您打出此牌时必须遵循的“被动：”能力。'),
    dark: excerpt(play, '常规出牌', '若你不位于战场，你可以打出两张暗置牌，暗置牌处于未被激活的状态，它们不消耗魔力，不计算威力，也不属于攻击且于回合结束时进入你的弃牌堆。通常而言，技能牌不能被暗置打出。'),
    battlefieldFaceUp: excerpt(play, '常规出牌', '若你位于战场，则你的常规出牌中必须要有一张明置牌。'),
    darkTraits: excerpt(play, '常规出牌', '暗置牌处于未被激活的状态，它们不消耗魔力，不计算威力，也不属于攻击且于回合结束时进入你的弃牌堆。'),
    power: excerpt(play, '常规出牌', '然后，计算你当前的合计威力并向其他玩家展示。'),
    additional: excerpt(play, '效果打出牌', '部分卡牌文字允许你打出额外的攻击，这些卡牌均不属于常规出牌。'),
    hidden: excerpt(play, '召唤从者', '因为圣杯战争是秘密进行的，从者的情报隐藏也是重要的一环，所以尽量不要在游戏前和开始时向其他玩家透露任何有关于你从者的信息。'),
    revelation: excerpt(play, '真名解放', '有些卡牌会拥有【真名解放】词条，当你使用这些卡牌后，立即展示你的从者概览卡与所有技能牌并处于【真名解放】状态。'),
    battle: excerpt(play, '战斗阶段（夜晚）', '然后，在所有玩家的战斗阶段结束后开始进行战力结算。'),
    settlement: excerpt(play, '战力结算', '以如下的方式计算每名玩家的合计威力：\n一名玩家激活的攻击威力+地利数+受到自己能力的影响以及局势牌和天气牌的影响。然后，分别结算每个战场中，合计威力最高的胜利者（们）。'),
    roundEndTiming: excerpt(play,'回合结束时','回合结束时'),
    roundReturn: sentenceExcerpt(play,'回合结束时','令技能牌明置返回其技能区并令非技能牌暗置进入其弃牌堆'),
    discardInspect: excerpt(play,'回合结束时','你可以于任何时候查看自己的弃牌堆。'),
    postBattleReward: excerpt('intake/catalog/events-fuyuki-ocr.md','E12 / 遏制第三方威胁','此战场的胜者可以恢复1枚令咒。'),
    afterBattle: excerpt(play, '回合结束时', '结算“战斗阶段后/战斗结束后/战斗后等类似描述”效果，“若你获胜/战败”亦于此时点结算。'),
    sealBattle: sentenceExcerpt(introduction,'令咒','获得2 点合计威力以及获胜后获得 2 点战果点数'),
    sealMana: excerpt(introduction,'令咒','4 点法力值'),
    sealMove: sentenceExcerpt(introduction,'令咒','在深山町或新都进行移动'),
    elimination: excerpt(introduction, '如何进行游戏', '在第 10 天【回合结束时】，除了 VP 的前 2 名的玩家外，所有玩家都被淘汰出局。'),
    masterDraw: excerpt('data/demo-data.ts#m_waver/s2', '战略部署', FATE_MASTERS.find(master => master.id === 'm_waver')!.skills!.find(skill => skill.name === '战略部署')!.desc!),
    riding: excerpt('data/demo-data.ts#sc_iskandar_1', '骑乘', FATE_SERVANTS.find(servant => servant.trueName === '伊斯坎达尔')!.skillCards!.find(skill => skill.id === 'sc_iskandar_1')!.desc!),
};

export type FatePassageId = keyof typeof FATE_TUTORIAL_PASSAGES;
export interface FateTutorialCopy {
    lessonId?: FateLessonId;
    passages: FatePassageId[];
    /** 连接上一动作或补足未教术语的前提导语；不脱离真实局面虚构规则。 */
    lead?: string;
    /** 仅限来源未描述的电子版输入；不得填入界面布局、验收或设计说明。 */
    input?: { text: string; owner: string };
    /** 当前实际能力卡的身份；正文直接取正式卡文，不能套用其他角色能力。 */
    ability?: { masterId?: string; servantId?: string; attackId?: string; skillId: string; clause?: 'action' };
    /** 观察他席新后果时标明归属，避免卡文的“你”被误认为当前学员。 */
    observer?: { playerId: string; masterId?: string; abilityName?: string };
}

export function fateTutorialText(copy: FateTutorialCopy): string {
    const source = copy.ability;
    const owner = source?.masterId ? FATE_MASTERS.find(master=>master.id===source.masterId) : FATE_SERVANTS.find(servant=>servant.id===source?.servantId);
    const skills = owner && ('skills' in owner ? owner.skills : 'skillCards' in owner ? owner.skillCards : undefined);
    const description = source?.attackId ? FATE_ATTACK_BY_ID[source.attackId]?.desc : source ? skills?.find(skill=>skill.id===source.skillId)?.desc : undefined;
    const ability = source?.clause==='action' ? description?.split('\n').filter(line=>line.includes('行动阶段：')).join('\n') : description;
    const observedMaster=copy.observer?.masterId?FATE_MASTERS.find(master=>master.id===copy.observer!.masterId):undefined;
    const observer = copy.observer ? `玩家 ${Number(copy.observer.playerId)+1}${observedMaster?`（${observedMaster.name}）`:''}` : '';
    const observedEvent = copy.lessonId === 'revelation' ? `${observer}已公开从者与技能牌。`
        : copy.observer?.abilityName === '令咒·强化战斗' ? `${observer}发动「令咒·强化战斗」：本轮获得 2 点合计威力，若获胜再获得 2 点战果点数。`
        : copy.observer?.abilityName === '令咒·移动' ? `${observer}发动「令咒·移动」：默认无视交战状态，在深山町或新都之间进行移动。`
        : copy.observer?.abilityName ? `${observer}发动「${copy.observer.abilityName}」。${ability?.includes('你')?'以下能力中的“你”指该玩家。':''}` : observer;
    const passages = copy.passages.map(id => FATE_TUTORIAL_PASSAGES[id].quote);
    // 先读急行卡面，再读“这些效果”的通则，避免摘句失去指代。
    const ruleAndAbility = source?.attackId === 'cardSurveil' && ability ? [ability, ...passages] : [...passages, ...(ability ? [ability] : [])];
    return [...(observedEvent?[observedEvent]:[]), ...(copy.lead?[copy.lead]:[]), ...ruleAndAbility, ...(copy.input ? [copy.input.text] : [])].join('\n\n');
}
