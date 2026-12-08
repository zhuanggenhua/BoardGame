import type {MatchState,Command} from '../../../engine/types';
import type {FateDominationCore} from '../domain';
import {resolveFateAttack} from '../domain/attackSelection';
import {fateTutorialText} from '../tutorialText';
import {fateLessonCopy,type FateLessonId} from '../tutorialLessons';
import {isFateInvestigationChoice, FATE_INVESTIGATION_KEEP} from '../domain/investigationChoice';
import {isFateChariotChoice} from '../domain/chariotChoice';
import {FATE_ATTACK_BY_ID} from '../data';

const cardIdsKind = (player: FateDominationCore['players'][string], ids: string[]) => {
    const kinds = new Set(ids.map(id => resolveFateAttack(player, id)?.kind));
    return kinds.size > 1 ? 'mixed' : kinds.has('skill') ? 'skills' : 'ordinary';
};

export function describeFateTutorialAction(state: MatchState<FateDominationCore>, command: Command) {
    const { core } = state;
    const payload = command.payload as Record<string, unknown>;
    const player = core.players[command.playerId];
    const place = String(payload.locationId ?? payload.targetLocationId ?? '');
    const location = core.battlefield[place as keyof typeof core.battlefield]?.label ?? '';
    const base = { target: 'fate-phase', family: `${core.phase}-${command.type}` };
    const lesson = (goal:FateLessonId, input?: string, target = base.target) => {
        const fateCopy = fateLessonCopy(goal,input && command.playerId==='0'?{text:input,owner:command.type}:undefined);
        return { ...base, target, fateCopy, content: fateTutorialText(fateCopy) };
    };
    switch (command.type) {
        case 'ADVANCE_PHASE': {
            if (core.phase === 'outpost' && command.playerId === '0') {
                return lesson('phaseOrder', '手牌已经准备好。接下来前往战场争夺事件战果。');
            }
            if (core.phase === 'battle') {
                const isLastBattlePlayer = !core.turnOrder.some(
                    (id) => !core.players[id].eliminated && id !== command.playerId && !(core.phaseCompletedPlayerIds ?? []).includes(id),
                );
                return isLastBattlePlayer
                    ? { ...lesson('settlement', command.playerId === '0' ? '结束战斗阶段后，将按深山町、新都、侦察顺序自动结算战力与战果。' : undefined), family: `${base.family}-settlement` }
                    : lesson('battle');
            }
            return lesson(core.phase === 'preparation' ? 'preparation' : 'phaseOrder');
        }
        case 'SELECT_MASTER':
        case 'SELECT_SERVANT': return lesson('phaseOrder');
        case 'DEPLOY_MASTER': return {...lesson(place==='workshop'?'deployment':'battleDeployment', place==='miyama'?'深山町的地利可在战斗结算时增加威力。':`这次选择${location}的空位。`, `fate-deployment-${place}`),family:`${base.family}-${place==='workshop'?'workshop':'battlefield'}`};
        case 'MOVE_PLAYER': return lesson('movement', `常规移动不可拆分，须一次选定起终点并支付沿途魔力。点击韦伯再点${location}，或直接拖到${location}。`, 'fate-pawn-0');
        case 'CONFIRM_ATTACK': {
            const mixed = cardIdsKind(player, payload.cardIds as string[]) !== 'ordinary';
            const faceDown = (payload.faceDownIds as string[]).length > 0;
            const battleLocation = player.locationId === 'miyama' || player.locationId === 'shinto';
            const darkNames=(payload.faceDownIds as string[]).map(id=>resolveFateAttack(player,id)?.definition.name).join('、');
            const faceUpNames=(payload.cardIds as string[]).filter(id=>!(payload.faceDownIds as string[]).includes(id)).map(id=>resolveFateAttack(player,id)?.definition.name).join('、');
            return { ...lesson(faceDown ? battleLocation ? 'battlefieldDarkAttack' : 'darkAttack' : mixed ? 'mixedAttack' : 'normalAttack', faceDown?`${faceUpNames?`先明置选择${faceUpNames}，再点`:'点击'}“暗置选牌”选择${darkNames}以保留魔力。`:'从手牌区点选翻弄、从技能区点选骑乘明置打出（再点已选牌可撤回），选齐后确认攻击。', 'fate-hand'),
                family: `${base.family}-${faceDown ? battleLocation ? 'battlefield-dark' : 'dark' : 'face-up'}` };
        }
        case 'PLAY_SKILL': {
            const skill = player.skills.find(skill => skill.id === payload.skillId);
            const attack = player.hand.find(card=>card.id===payload.skillId);
            const goal:FateLessonId = skill?.isMasterSkill ? 'masterAbility' : payload.targetCardId ? 'chariotTarget'
                : String(payload.skillId).startsWith('sc_iskandar_1') ? 'riding' : 'actionAbility';
            const masterInput=player.masterId==='m_waver' && String(payload.skillId).split(':')[0]==='s3' ? `点击“调查”，再点亮起的玩家 ${Number(payload.targetPlayerId)+1} 头像。` : `点击“${skill?.name}”，为本轮攻击补充手牌。`;
            const input = payload.targetCardId && skill ? `点击已打出的“${skill.name}”上方的「发动」，再选地图上亮起的事件牌。`
                : skill?.isMasterSkill ? masterInput : goal === 'riding' ? '点击已打出的“骑乘”上方的「发动」，发动坐骑召唤。'
                    : attack && location ? `点击已打出的“${resolveFateAttack(player,attack.id)?.definition.name}”上方的「发动」，前往${location}。` : undefined;
            const described=lesson(goal, input, skill?.isMasterSkill ? `fate-master-ability-${String(payload.skillId)}` : `fate-card-${String(payload.skillId)}`);
            // 行动能力不一定涉及移动，移动成本只属于急行这张卡的课程。
            if (goal === 'actionAbility' && attack?.definitionId !== 'cardSurveil') described.fateCopy.passages = [];
            if (goal === 'riding') described.fateCopy.lead = '与基础攻击同出时已触发抽 1 张牌。';
            described.fateCopy.ability={...(skill?.isMasterSkill?{masterId:player.masterId}:attack?{attackId:attack.definitionId}:{servantId:player.servantId}),skillId:attack?.definitionId??String(payload.skillId).split(':')[0],...(goal==='riding'?{clause:'action' as const}:{})};
            described.content=fateTutorialText(described.fateCopy);
            return { ...described,
                family: `${base.family}-${String(payload.skillId).split(':')[0]}` };
        }
        case 'USE_COMMAND_SPELL': return { ...lesson(payload.effect==='mana'?'sealMana':payload.effect==='battle'?'sealBattle':'sealMove', payload.effect === 'move' ? `使用令咒移动至${location}。` : payload.effect==='mana'?'点令咒选择“恢复魔力”并确认，为打出“骑乘”补足魔力。':'使用一枚令咒强化本轮战斗。', 'fate-self-seals'), family: `${base.family}-${payload.effect}` };
        case 'SYS_INTERACTION_CANCEL': return lesson('ridingChoice', undefined, 'fate-hand');
        case 'SYS_INTERACTION_RESPOND': {
            const choice=state.sys.interaction.current;
            if(isFateInvestigationChoice(choice)){
                const keep=payload.optionId===FATE_INVESTIGATION_KEEP;
                const offered=choice.data.fateContext.offered.find(card=>card.id===payload.optionId);
                const card=offered && FATE_ATTACK_BY_ID[offered.definitionId];
                const input=keep?'这次保留原样，下回合仍可调查。':`这次选亮起的「${card?.name ?? '攻击牌'}」。`;
                return {...lesson('investigationChoice',input,'fate-investigation-choice'),family:`choice-investigation-${keep?'keep':'card'}`};
            }
            if(isFateChariotChoice(choice))return {...lesson('chariotChoice','选择一张事件牌放入战场。','fate-chariot-choice'),family:'choice-chariot'};
            return {
            ...lesson(Array.isArray(payload.optionIds) ? 'ridingChoice' : 'postBattle', Array.isArray(payload.optionIds)?'这次用'+(payload.optionIds as string[]).map(id=>resolveFateAttack(player,id)?.definition.name).join('、')+'追加攻击。':undefined,
                Array.isArray(payload.optionIds) ? 'fate-hand' : 'fate-post-battle'),
            family: Array.isArray(payload.optionIds) ? 'choice-riding' : `choice-${String((state.sys.interaction.current?.data as { sourceId?: string })?.sourceId)}-${payload.optionId}` };
        }
        case 'PASS_ACTION': return lesson('endAction');
        case 'RESOLVE_LOCATION': return lesson('settlement');
        default: return lesson(core.phase === 'preparation' ? 'preparation' : core.phase === 'battle' ? 'battle' : 'phaseOrder');
    }
}
