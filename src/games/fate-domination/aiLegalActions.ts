import { createAiPayloadActionId } from '../../engine/ai';
import type { AiLegalAction } from '../../engine/ai';
import type { Command, MatchState } from '../../engine/types';
import { FateDominationDomain } from './domain';
import type { FateDominationCommand, FateDominationCore } from './domain';
import { FATE_LOCATION_ORDER } from './domain';
import { legalFateDeploymentSlots } from './domain/deployment';
import { resolveFatePlayerAbility } from './domain/abilityRegistry';
import { isFateBasicAttackDefinition, isFateRidingChoice, validateFateRidingChoiceCommand } from './domain/ridingChoice';
import { isFateAngraDiscardChoice, isFateAngraStealChoice, isFatePostBattleChoice, isFateZoukenDrainChoice, isValidFatePostBattleResponse } from './domain/postBattleChoice';
import { isFateArtOfDeathChoice, validFateArtOfDeathResponse } from './domain/artOfDeathChoice';
import { isFateChariotChoice, validFateChariotResponse } from './domain/chariotChoice';
import { isFateFieldAttackChoice, validFateFieldAttackResponse } from './domain/battlefieldAttacks';
import { fateChariotTargets } from './domain/chariotEvents';
import { isFateArmyChoice, validFateArmyResponse } from './domain/armyChoice';
import { fateCopyCandidates } from './domain/copyEffects';
import { isFateInvestigationChoice, validFateInvestigationResponse } from './domain/investigationChoice';
import { FATE_ATTACK_BY_ID } from './data';
import { GATE_TRAITS, isBabylonGate, fateNormalAttackRange, isFateAdditionalAttack, resolveFateAttack, canSelectFateAttack, fateAttackManaCost } from './domain/attackSelection';
import { isFateBlackMudChoice, validFateBlackMudResponse } from './domain/blackMudChoice';
import { FATE_TOKIOMI_ITEMS, fateTokiomiMeterSlots, fateTokiomiSwordCards } from './domain/tokiomiItems';
import { isFateGrimoireChoice, validFateGrimoireResponse } from './domain/tokiomiGrimoireChoice';
import { calculateFateAttackCardPower } from './domain/power';
import { canPayFateMana } from './domain/mana';
import { fateFirstStrikeTargets } from './domain/firstStrike';

type State = MatchState<FateDominationCore>;
export const fateAiAction = (type: string, payload: object, label: string, kind = type.toLowerCase()): AiLegalAction => ({
    actionId: createAiPayloadActionId(kind, payload), kind, label, commands: [{ type, payload }],
});

/** 枚举组合，不截掉策略不喜欢的合法候选；上限来自骑乘正式规则。 */
export function subsets(ids: string[], max: number): string[][] {
    const result: string[][] = [[]];
    for (const id of ids) for (const prior of [...result]) if (prior.length < max) result.push([...prior, id]);
    return result;
}

export function buildFateAiLegalActions({ playerId, state: raw }: { playerId: string; state: MatchState<unknown> }): AiLegalAction[] {
    const state = raw as State;
    const { core } = state;
    const player = core.players[playerId];
    if (!player || player.eliminated || state.sys.gameover || core.phase === 'complete') return [];
    const current = state.sys.interaction.current;
    if (current) {
        if (current.playerId !== playerId) return [];
        if (isFateGrimoireChoice(current)) {
            const ids=current.data.options.filter(option=>!option.disabled).map(option=>option.id);
            const count=current.data.fateContext.stage==='discard'?2:1;
            return subsets(ids,count).filter(selected=>selected.length===count).map(selected=>fateAiAction('SYS_INTERACTION_RESPOND',selected.length===1?{interactionId:current.id,optionId:selected[0]}:{interactionId:current.id,optionIds:selected},'魔导书选牌','grimoire-choice')).filter(candidate=>validFateGrimoireResponse(state,{...candidate.commands[0],playerId} as Command));
        }
        if (isFateBlackMudChoice(current)) return current.data.options.filter(option => !option.disabled).map(option =>
            fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionId: option.id }, option.label, 'black-mud-choice'),
        ).filter(candidate => validFateBlackMudResponse(state, { ...candidate.commands[0], playerId } as Command));
        if (isFateFieldAttackChoice(current)) return current.data.options.map(option =>
            fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionId: option.id }, option.label, 'field-attack-choice'),
        ).filter(candidate => validFateFieldAttackResponse(state, { ...candidate.commands[0], playerId } as Command));
        if(isFateInvestigationChoice(current))return current.data.options.filter(option=>!option.disabled).map(option=>
            fateAiAction('SYS_INTERACTION_RESPOND',{interactionId:current.id,optionId:option.id},option.label,'investigation-choice')
        ).filter(candidate=>validFateInvestigationResponse(state,{...candidate.commands[0],playerId} as Command));
        if (isFateChariotChoice(current)) return current.data.options.filter(option=>!option.disabled).map(option=>
            fateAiAction('SYS_INTERACTION_RESPOND',{interactionId:current.id,optionId:option.id},`选择事件：${option.label}`,'chariot-choice')
        ).filter(candidate=>validFateChariotResponse(state,{...candidate.commands[0],playerId} as Command));
        if (isFateRidingChoice(current)) {
            const ids = current.data.options.filter(option => !option.disabled).map(option => option.id);
            const choices = subsets(ids, 3).map(optionIds => fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionIds }, `骑乘打出${optionIds.length}张`, 'riding-confirm'));
            choices.push(fateAiAction('SYS_INTERACTION_CANCEL', { interactionId: current.id }, '取消骑乘', 'riding-cancel'));
            return choices.filter(candidate => !validateFateRidingChoiceCommand(state, { ...candidate.commands[0], playerId } as Command));
        }
        if (isFateArmyChoice(current)) {
            const choices = current.data.options.filter(option => !option.disabled).map(option =>
                fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionId: option.id }, `王之军势：${option.label}`, 'army-choice'),
            );
            choices.push(fateAiAction('SYS_INTERACTION_CANCEL', { interactionId: current.id }, '取消王之军势', 'army-cancel'));
            return choices.filter(candidate => validFateArmyResponse(state, { ...candidate.commands[0], playerId } as Command));
        }
        if (isFateArtOfDeathChoice(current)) return current.data.options.filter(option => !option.disabled).map(option =>
            fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionId: option.id }, option.label, 'art-of-death-choice'),
        ).filter(candidate => validFateArtOfDeathResponse(state, { ...candidate.commands[0], playerId } as Command));
        if (isFateAngraDiscardChoice(current)) {
            const ids = current.data.options.filter(option => !option.disabled).map(option => option.id);
            const count = current.data.multi?.min ?? 1;
            return subsets(ids, count).filter(optionIds => optionIds.length === count).map(optionIds =>
                fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionIds }, `伪写记载之万象：弃置 ${optionIds.length} 张`, 'angra-curse-discard'),
            ).filter(candidate => isValidFatePostBattleResponse(state, { ...candidate.commands[0], playerId } as Command));
        }
        if (isFatePostBattleChoice(current) || isFateZoukenDrainChoice(current) || isFateAngraStealChoice(current)) return current.data.options.filter(option => !option.disabled).map(option =>
            fateAiAction('SYS_INTERACTION_RESPOND', { interactionId: current.id, optionId: option.id }, option.label, isFateZoukenDrainChoice(current) ? 'zouken-drain-choice' : 'post-battle-choice'),
        ).filter(candidate => isValidFatePostBattleResponse(state, { ...candidate.commands[0], playerId } as Command));
        return [];
    }
    if (state.sys.interaction.queue.length || core.battleResolution?.step === 'after-battle') return [];
    const candidates: AiLegalAction[] = [];
    const add = (type: FateDominationCommand['type'], payload: object, label: string, kind?: string) => {
        if (FateDominationDomain.validate(state, { type, payload, playerId } as FateDominationCommand).valid) {
            candidates.push(fateAiAction(type, payload, label, kind));
        }
    };
    // 电脑沿用开局分配的身份，等轮到自己时再完成准备。
    add('ADVANCE_PHASE', {}, '推进阶段', 'advance-phase');
    add('PASS_ACTION', {}, '结束行动');
    if (player.masterId === 'm_rin') {
        add('USE_RIN_GEM', { option:'mana' }, '宝石：魔力', 'rin-gem');
        add('USE_RIN_GEM', { option:'gandr' }, '宝石：阴炁弹', 'rin-gem');
        const available = player.hand.filter(card => !player.activeAttackIds.includes(card.id) && !player.selectedAttackIds.includes(card.id)).map(card => card.id);
        for (const cardIds of subsets(available, 3).filter(ids => ids.length > 0)) add('USE_RIN_GEM', { option:'redraw', cardIds }, '宝石：换牌', 'rin-gem');
    }
    for (const ownerId of core.playerIds.filter(id=>core.players[id].masterId==='m_tokiomi'&&!core.players[id].eliminated)) {
        for (const item of FATE_TOKIOMI_ITEMS) {
            const extras = item==='mercury-sword' ? fateTokiomiSwordCards(core,playerId).map(card=>({cardId:card.id})) : item==='mana-meter' ? fateTokiomiMeterSlots(core,playerId).map(deploymentSlot=>({deploymentSlot})) : [{}];
            for(const extra of extras) add('USE_TOKIOMI_ITEM',{ownerId,item,...extra},'使用道具','tokiomi-item');
        }
    }
    for (const locationId of FATE_LOCATION_ORDER) {
        for(const deploymentSlot of legalFateDeploymentSlots(core,locationId))add('DEPLOY_MASTER', { locationId, deploymentSlot }, `部署至${core.battlefield[locationId].label}`);
        add('MOVE_PLAYER', { locationId }, `移动至${core.battlefield[locationId].label}`);
        add('USE_COMMAND_SPELL', { effect: 'move', targetLocationId: locationId }, '令咒移动');
    }
    for (const effect of ['mana', 'battle']) add('USE_COMMAND_SPELL', { effect }, effect === 'mana' ? '令咒恢复魔力' : '令咒强化战斗');
    const ids = [...player.hand.map(card => card.id), ...player.skills.map(skill => skill.id)];
    for (const card of player.hand) add('PLAY_SKILL',{skillId:card.id,playMercury:true},'打出月灵髓液');
    if (core.phase === 'action' && core.currentPlayerId === playerId && !player.normalAttackPlayed) {
        const range = fateNormalAttackRange(player);
        const handIds = new Set(player.hand.map(card => card.id));
        const extras = ids.filter(id => isFateAdditionalAttack(id) || id.split(':')[0] === 'sc_sasaki_3');
        const normalSelections: string[][] = [];
        if (range.minimum === 2 && range.maximum === 2) {
            // 保持既有候选顺序，固定种子 AI 对相同评分的选择依赖该顺序。
            for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) normalSelections.push([ids[i], ids[j]]);
        } else {
            const normalIds = ids.filter(id => !isFateAdditionalAttack(id) &&
                (handIds.has(id) || isBabylonGate(id) || canSelectFateAttack(core, playerId, id).valid));
            const groups = Array.from({ length: range.maximum + 1 }, () => [] as string[][]);
            for (const cards of subsets(normalIds, range.maximum)) {
                if (cards.length >= range.minimum) groups[cards.length].push(cards);
            }
            if (range.maximum === 4) {
                // 无限剑制可同时拥有整副牌。按张数交错，避免时限内只能看到零至两张的组合。
                const value = new Map(normalIds.map(id => {
                    const attack = resolveFateAttack(player, id);
                    return [id, attack ? calculateFateAttackCardPower(core, playerId, attack.definition) : 0];
                }));
                const cost = new Map(normalIds.map(id => [id, fateAttackManaCost(player, id, false, core.round) ?? 0]));
                const potential = (cards: string[]) => cards.reduce((n, id) => n + value.get(id)!, 0)
                    - (canPayFateMana(player, cards.reduce((n, id) => n + cost.get(id)!, 0)) ? 0 : 100);
                for (const group of groups) group.sort((a,b) => potential(b) - potential(a));
                const size = Math.max(...groups.map(group => group.length));
                for (let i = 0; i < size; i++) for (const group of groups) if (group[i]) normalSelections.push(group[i]);
            } else {
                for (const group of groups) normalSelections.push(...group);
            }
        }
        for (const cardIds of normalSelections) {
            const flippable = cardIds.filter(id => handIds.has(id));
            const additions = [[], ...extras.filter(id => !cardIds.includes(id)).map(id => [id])];
            const choices = cardIds.some(isBabylonGate) ? subsets([...GATE_TRAITS], GATE_TRAITS.length) : [[]];
            for (const gateTraits of choices) for (let mask = 0; mask < 2 ** flippable.length; mask++) {
                const faceDownIds = flippable.filter((_, index) => Boolean(mask & (1 << index)));
                for (const additional of additions) add('CONFIRM_ATTACK', {
                    ...(gateTraits.length ? { gateTraits } : {}),
                    cardIds: additional.length ? [...cardIds, ...additional] : cardIds, faceDownIds, round: core.round,
                    ...((player.burnMarkers ?? 0) > 0 && faceDownIds.length >= 2 ? { removeBurn: true } : {}),
                }, '原子确认攻击');
            }
        }
    }
    const sources = [...player.skills.map(skill => skill.id), ...player.activeAttackIds];
    for (const skillId of new Set(sources)) {
        const ability = resolveFatePlayerAbility(core, playerId, skillId);
        add('PLAY_SKILL', { skillId }, '发动能力');
        if (skillId.split(':')[0] === 'sc_diarmuid_2') {
            add('PLAY_SKILL', { skillId, abilityMode: 'yellow-rose' }, '红蔷薇换黄蔷薇', 'yellow-rose-exchange');
        }
        if (ability?.effects.some(effect => effect.type === 'gilles-water')) {
            const magic = player.hand.filter(card => !player.activeAttackIds.includes(card.id) && ['魔法', '魔术'].includes(FATE_ATTACK_BY_ID[card.definitionId]?.type ?? '')).map(card => card.id);
            for (const chosen of subsets(magic, 3)) for (let mask = 0; mask < 2 ** chosen.length; mask++) {
                const waterCards = chosen.map((cardId, index) => ({ cardId, type: mask & (1 << index) ? '迅捷' : '力量' }));
                add('PLAY_SKILL', { skillId, waterCards }, '水魔追加攻击');
            }
        }
        if (ability?.effects.some(effect => effect.type === 'rule-breaker'))
            for (const targetPlayerId of core.playerIds) add('PLAY_SKILL', { skillId, targetPlayerId }, '万符必应破戒');
        if (ability?.effects.some(effect => effect.type === 'sasaki-first-strike')) {
            const powerCards = player.hand.filter(card => {
                const attack = resolveFateAttack(player, card.id);
                return attack?.kind === 'hand' && isFateBasicAttackDefinition(attack.definition)
                    && attack.definition.type?.split('/').includes('力量');
            });
            const targetCardIds = fateFirstStrikeTargets(core, playerId).map(card => card.id);
            for (const powerCard of powerCards) {
                add('PLAY_SKILL', { skillId, powerCardId: powerCard.id }, '一之太刀追加力量基础攻击');
                for (const targetCardId of targetCardIds)
                    add('PLAY_SKILL', { skillId, powerCardId: powerCard.id, targetCardId }, '一之太刀关闭对手基础攻击');
            }
        }
        if (ability?.effects.some(effect => effect.type === 'zouken-creator'))
            for (let amount = 1; amount <= Math.floor(player.mana / 2); amount++) add('PLAY_SKILL', { skillId, amount }, `创造者投入 ${amount}`);
        if (ability?.effects.some(effect => effect.type === 'movement'))
            for (const targetLocationId of FATE_LOCATION_ORDER) add('PLAY_SKILL', { skillId, targetLocationId }, '发动移动能力');
        if (ability?.effects.some(effect => effect.type === 'replace-event'))
            for (const targetCardId of fateChariotTargets(core,playerId)) add('PLAY_SKILL',{skillId,targetCardId},'替换事件牌');
        if (ability?.effects.some(effect => effect.type === 'investigate-hand'))
            for (const targetPlayerId of core.playerIds) add('PLAY_SKILL',{skillId,targetPlayerId},'调查手牌');
        if (ability?.effects.some(effect => effect.type === 'time-control'))
            for (const card of player.hand.filter(card=>!player.activeAttackIds.includes(card.id))) add('PLAY_SKILL',{skillId,targetCardId:card.id},'固有时制御');
        if (ability?.effects.some(effect => effect.type === 'origin-bullet'))
            for (const targetPlayerId of core.playerIds) add('PLAY_SKILL',{skillId,targetPlayerId},'起源弹');
        if (ability?.effects.some(effect => effect.type === 'quadruple-speed'))
            for (const targetCardId of [...player.activeAttackIds,...player.activeSkills]) for (const card of player.hand)
                add('PLAY_SKILL',{skillId,targetCardId,replacementCardId:card.id},'四倍速');
        if (ability?.effects.some(effect => effect.type === 'copy-proxy'))
            for (const candidate of fateCopyCandidates(core, playerId, skillId))
                if (candidate.affordable) add('PLAY_SKILL', { skillId, targetCardId: candidate.cardId }, `复制：${candidate.printed.name}`);
    }
    return candidates;
}
