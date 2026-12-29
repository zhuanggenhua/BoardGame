import { isAiActionOutcomeNoBenefit } from '../../engine/ai';
import type { AiDecisionContext, AiLegalAction } from '../../engine/ai';
import type { AiActionOutcome } from '../../engine/ai/actionOutcome';
import type { MatchState } from '../../engine/types';
import { createSeededRandom } from '../../engine/pipeline';
import { FateDominationDomain } from './domain';
import type { FateDominationCommand, FateDominationCore } from './domain';
import { FATE_LOCATION_ORDER } from './domain';
import { fateDeploymentTerrain } from './domain/deployment';
import { fateRoundEndManaRewards, resolveFateAbilityDefinition, resolveFatePlayerAbility } from './domain/abilityRegistry';
import { applyFateBattleScoreAdjustment, fateBattleOpponents, fateLocationResults, fatePostBattleScoreEvents } from './domain/battleAwards';
import { canSufferFateDefeat, hasFateDefeat } from './domain/mechanics';
import { capFateMana } from './domain/rules';
import { fatePreBattleDefeatEvents } from './domain/preBattleEffects';
import { visibleFatePower } from './domain/playerView';
import { calculateFateRidingSelectionCost, fateRidingCandidates, isFateRidingChoice } from './domain/ridingChoice';
import { isFateArtOfDeathChoice } from './domain/artOfDeathChoice';
import { isFateChariotChoice } from './domain/chariotChoice';
import { buildArmyTemporaryCards, isFateArmyChoice } from './domain/armyChoice';
import { isFateInvestigationChoice, FATE_INVESTIGATION_KEEP } from './domain/investigationChoice';
import { FATE_ATTACK_BY_ID, FATE_SERVANTS } from './data';
import type { FateDefeatDeclaredEvent, FateDominationEvent } from './domain/types';
import { canPlanFateFinalBattle, fatePenultimateBattleUtility } from './aiEndgame';
import { canPayFateMana } from './domain/mana';
import { buildFateAiLegalActions, fateAiAction as action, subsets } from './aiLegalActions';

type State = MatchState<FateDominationCore>;

function visibleOppositionPower(core: FateDominationCore, playerId: string, floor = 0): number {
    const location = core.players[playerId].locationId;
    return Math.max(floor, ...Object.values(core.players)
        .filter(other => other.id !== playerId && other.locationId === location && !other.eliminated && !hasFateDefeat(core,other.id))
        .map(other => other.publicView?.power ?? visibleFatePower(core, other.id, playerId)));
}

function shownRivalAttacks(player: FateDominationCore['players'][string]) {
    const { playedCards, playedSkills } = player.publicView!;
    const hand = playedCards.filter(card => card.definitionId !== 'hidden');
    const servant = FATE_SERVANTS.find(item => playedSkills.some(card => item.skillCards?.some(skill => skill.id === card.id.split(':')[0])));
    const skills = playedSkills.flatMap(card => {
        const definition = servant?.skillCards?.find(skill => skill.id === card.id.split(':')[0]);
        return definition ? [{ ...definition, id: card.id }] : [];
    });
    const activeAttackIds = hand.map(card => card.id);
    return { hand, activeAttackIds, skills, activeSkills: skills.map(skill => skill.id), servantId: servant?.id ?? player.servantId };
}

function visibleRivalPowerDelta(before: FateDominationCore, after: FateDominationCore, rivalId: string, viewerId: string): number {
    const shown = shownRivalAttacks(after.players[rivalId]);
    const calculate = (core: FateDominationCore) => visibleFatePower({ ...core, players: { ...core.players,
        [rivalId]: { ...core.players[rivalId], ...shown },
    } }, rivalId, viewerId);
    // 增量沿用战斗计算。对手只重建已明置的牌，不读取手牌或暗置实例。
    return calculate(after) - calculate(before);
}

// 并列首位的玩家平分战果，单改事件战果不会拉开并列双方差距。
function chariotRewardDirection(core: FateDominationCore, playerId: string): number {
    return Math.sign(visibleFatePower(core, playerId, playerId) - visibleOppositionPower(core, playerId, -Infinity));
}

function forecastFateBattleResults(core: FateDominationCore, playerId: string) {
    const location = core.players[playerId].locationId;
    if (location !== 'miyama' && location !== 'shinto') return [];
    return fateLocationResults(core, location, id =>
        (id === playerId ? undefined : core.players[id].publicView?.power) ?? visibleFatePower(core, id, playerId));
}

export function fateAiResourceUtility(core: FateDominationCore, playerId: string) {
    const player = core.players[playerId];
    const pending = core.round < 11 ? fateRoundEndManaRewards(core, playerId).reduce((sum, reward) => sum + reward.amount, 0) : 0;
    const pendingMana = capFateMana(player.masterId, player.mana + pending) - player.mana;
    return (player.mana + pendingMana) * .8 + player.commandSpells * 6 + (player.hand.length - player.activeAttackIds.length) * 1.2;
}

/** 基础策略只读取当前席可见状态。 */
function utility(core: FateDominationCore, playerId: string): number {
    const player = core.players[playerId];
    const competing = player.locationId === 'miyama' || player.locationId === 'shinto';
    const power = competing ? visibleFatePower(core, playerId, playerId) : 0;
    const opposition = competing ? visibleOppositionPower(core, playerId) : 0;
    return player.victoryPoints * 100 + fateAiResourceUtility(core, playerId) + power * 2
        + (competing ? Math.max(-8, Math.min(8, power - opposition)) * 2 + 8 : 0);
}

export function previewFateRiding(core: FateDominationCore, playerId: string, skillId: string, cardIds: string[]) {
    const manaSpent = calculateFateRidingSelectionCost(core, playerId, cardIds);
    if (manaSpent === undefined || !canPayFateMana(core.players[playerId], manaSpent)) return;
    return FateDominationDomain.reduce(core, {
        type: 'FATE_RIDING_CARDS_PLAYED', timestamp: 0,
        payload: { playerId, skillId, cardIds, manaSpent },
    });
}

function ridingAttackUtility(context: AiDecisionContext, core: FateDominationCore, skillId: string, cardIds: string[]): number {
    const { playerId } = context;
    const after = previewFateRiding(core, playerId, skillId, cardIds);
    if (!after) return -Infinity;
    return utility(after, playerId) - utility(core, playerId) + bestAttackMovementUtility(context, after, cardIds);
}

export function previewFateArmy(core: FateDominationCore, playerId: string, skillId: string, strengthCount: number, generation: string) {
    const cards = buildArmyTemporaryCards(skillId, generation, strengthCount);
    return FateDominationDomain.reduce(core, {
        type: 'FATE_TEMPORARY_ATTACKS_CREATED',
        timestamp: 0,
        payload: { playerId, skillId, cards },
    });
}

function armyChoiceUtility(core: FateDominationCore, playerId: string, skillId: string, strengthCount: number): number {
    const after = previewFateArmy(core, playerId, skillId, strengthCount, 'e0-u0');
    return utility(after, playerId) - utility(core, playerId);
}

function bestRidingAttackUtility(context: AiDecisionContext, core: FateDominationCore, skillId: string): number {
    const selectable = fateRidingCandidates(core, context.playerId).map(card => card.id);
    return subsets(selectable, 3).reduce((best, cardIds) => Math.max(best, ridingAttackUtility(context, core, skillId, cardIds)), 0);
}

function bestAttackMovementUtility(context: AiDecisionContext, next: FateDominationCore, cardIds: string[]): number {
    const { playerId } = context;
    const location = next.players[playerId].locationId;
    // 工房和侦察不按攻击威力结算，只为能合法进入战斗的后续移动计分。
    if (location !== 'workshop' && location !== 'recon') return 0;
    const visibleState = { ...context.visibleState, core: next };
    let best = 0;
    for (const skillId of cardIds) {
        const ability = resolveFatePlayerAbility(next, playerId, skillId);
        if (!ability?.effects.some(effect => effect.type === 'movement')) continue;
        for (const targetLocationId of FATE_LOCATION_ORDER) {
            const candidate = action('PLAY_SKILL', { skillId, targetLocationId }, '发动移动能力');
            const outcome = projectFateAiActionOutcome({ context: { ...context, visibleState }, action: candidate });
            if (outcome?.status === 'succeeded') best = Math.max(best, outcome.utilityDelta ?? 0);
        }
    }
    return best;
}

function bestFateAttackUtility(context: AiDecisionContext): number {
    let best = 0;
    for (const action of context.legalActions) {
        if (action.commands[0].type !== 'CONFIRM_ATTACK') continue;
        const outcome = projectFateAiActionOutcome({ context, action });
        if (outcome?.status === 'succeeded') best = Math.max(best, outcome.utilityDelta ?? 0);
    }
    return best;
}

function fateAiDefeatCanResolve(core: FateDominationCore, { payload }: FateDefeatDeclaredEvent) {
    return canSufferFateDefeat(core, payload.playerId, payload.sourceId, payload.direct, payload.unpreventable).allowed;
}

export function applyFateAiPreview(before: FateDominationCore, events: readonly FateDominationEvent[], playerId: string) {
    const next = events.reduce((core, event) => event.type === 'FATE_DEFEAT_DECLARED' && !fateAiDefeatCanResolve(core, event)
        ? core : FateDominationDomain.reduce(core, event), before);
    const affectsRivalPower = events.some(event =>
        event.type === 'FATE_SASAKI_FIRST_STRIKE_RESOLVED'
        || (event.type === 'PLAYER_MOVED' && event.payload.claimBattlefieldTerrain)
        || (event.type === 'FATE_RULE_MODIFIER_ATTACHED' && event.payload.modifier.kind === 'power-transform'
            && event.payload.modifier.target === 'opponents-at-location'));
    if (!affectsRivalPower) return next;

    const players = { ...next.players };
    for (const rivalId of fateBattleOpponents(next, playerId)) {
        const rival = players[rivalId];
        if (!rival.publicView) continue;
        const delta = visibleRivalPowerDelta(before, next, rivalId, playerId);
        players[rivalId] = { ...rival, publicView: { ...rival.publicView, power: rival.publicView.power + delta } };
    }
    return { ...next, players };
}

function fateAiProtectionBlocksVisibleDefeat(state: State, protectedCore: FateDominationCore, playerId: string) {
    if (hasFateDefeat(state.core, playerId)) return false;
    const random = createSeededRandom('fate-ai-defeat-preview');
    // 只预演本席已知的明置来源，并用正式校验排除已经发动或失去目标的能力。
    return fateBattleOpponents(state.core, playerId).some(rivalId => state.core.players[rivalId].activeSkills.some(skillId => {
        const ability = resolveFatePlayerAbility(state.core, rivalId, skillId);
        if (!ability?.effects.some(effect => effect.type === 'direct-defeat-sole-opponent')) return false;
        const command = { type: 'PLAY_SKILL' as const, playerId: rivalId, payload: { skillId } };
        if (!FateDominationDomain.validate(state, command).valid) return false;
        return FateDominationDomain.execute(state, command, random).some(event => event.type === 'FATE_DEFEAT_DECLARED'
            && event.payload.playerId === playerId && fateAiDefeatCanResolve(state.core, event)
            && !fateAiDefeatCanResolve(protectedCore, event));
    }));
}

/** 只预演已经明置且无需目标、费用或私有选择的战斗效果。用正式校验排除压制及用过的技能。 */
function previewPublicResponses(state: State, core: FateDominationCore, viewerId: string) {
    const random = createSeededRandom('fate-ai-public-battle');
    for (const id of fateBattleOpponents(core, viewerId)) {
        const rival = core.players[id];
        const view = rival.publicView;
        if (!view || (!view.playedSkills.length && !view.playedCards.some(card =>
            resolveFateAbilityDefinition(card.definitionId, 'battle')?.trigger === 'battle'))) continue;
        const shown = { ...rival, ...shownRivalAttacks(rival) };
        let next = { ...core, players: { ...core.players, [id]: shown } };
        for (const skillId of [...shown.activeSkills, ...shown.activeAttackIds]) {
            const ability = resolveFatePlayerAbility(next, id, skillId);
            if (ability?.trigger !== 'battle' || ability.activationCost || !ability.effects.every(effect =>
                effect.type === 'power-transform' || effect.type === 'battle-win-reward'
                || effect.type === 'defeat-special-noble-phantasms')) continue;
            const command = { type: 'PLAY_SKILL' as const, playerId: id, payload: { skillId } };
            const snapshot = { ...state, core: next };
            if (!FateDominationDomain.validate(snapshot, command).valid) continue;
            next = applyFateAiPreview(next, FateDominationDomain.execute(snapshot, command, random), id);
        }
        if (next.players[id] === shown) continue;
        const power = view.power + visibleRivalPowerDelta(core, next, id, viewerId);
        core = { ...next, players: { ...next.players, [id]: { ...rival, publicView: { ...view, power },
            usedAbilityIds: next.players[id].usedAbilityIds } } };
    }
    return core;
}

export function previewFateBattleBuffs(state: State, core: FateDominationCore, playerId: string, includeRivals = false) {
    const player = core.players[playerId];
    const defeats = fatePreBattleDefeatEvents(core, { timestamp: 0, sourceCommandType: 'PASS_ACTION' });
    let battle: FateDominationCore = { ...applyFateAiPreview(core, defeats, playerId), phase: 'battle' };
    const random = createSeededRandom('fate-ai-battle-preview');
    for (const skillId of [...player.activeSkills, ...player.activeAttackIds]) {
        const ability = resolveFatePlayerAbility(battle, playerId, skillId);
        if (ability?.trigger !== 'battle' || ability.activationCost || !ability.effects.every(effect =>
            effect.type === 'power-transform' || effect.type === 'battle-win-reward')) continue;
        const command = { type: 'PLAY_SKILL' as const, playerId, payload: { skillId } };
        const snapshot = { ...state, core: battle };
        if (!FateDominationDomain.validate(snapshot, command).valid) continue;
        battle = applyFateAiPreview(battle, FateDominationDomain.execute(snapshot, command, random), playerId);
    }
    return includeRivals ? previewPublicResponses(state, battle, playerId) : battle;
}

export function projectFateAiActionOutcome({ context, action: candidate }: { context: AiDecisionContext; action: AiLegalAction }): AiActionOutcome | undefined {
    const state = context.visibleState as State;
    const command = { ...candidate.commands[0], playerId: context.playerId } as FateDominationCommand;
    if (command.type.startsWith('SYS_')) return undefined;
    if (!FateDominationDomain.validate(state, command).valid) return { status: 'rejected' };
    if (command.type === 'USE_RIN_GEM' && command.payload.option === 'redraw') return {status:'succeeded', utilityDelta:0.2, hasMeaningfulEffect:true, eventTypes:['FATE_RIN_GEM_USED','FATE_CARDS_DRAWN']};
    const ability = command.type === 'PLAY_SKILL' ? resolveFatePlayerAbility(state.core, context.playerId, command.payload.skillId) : undefined;
    if(command.type==='PLAY_SKILL'){
        if (ability?.effects.some(effect => effect.type === 'angra-bite')) {
            const player = state.core.players[context.playerId];
            const onBattlefield = player.locationId === 'miyama' || player.locationId === 'shinto';
            if (!onBattlefield) return { status: 'succeeded', utilityDelta: 0, hasMeaningfulEffect: false, eventTypes: [] };
            if (fateBattleOpponents(state.core, context.playerId).length) {
                const drawable = (player.publicView?.deckCount ?? player.deck.length) + player.discard.length;
                const count = Math.min(2, drawable);
                return { status: 'succeeded', utilityDelta: count * 1.2, hasMeaningfulEffect: count > 0, eventTypes: ['FATE_CARDS_DRAWN'] };
            }
            const gain = capFateMana(player.masterId, player.mana + 4) - player.mana;
            return { status: 'succeeded', utilityDelta: gain * 0.8, hasMeaningfulEffect: gain > 0, eventTypes: ['FATE_MANA_GAINED'] };
        }
        if (ability?.effects.some(effect=>effect.type==='draw-mercury')) return {status:'succeeded',utilityDelta:1.2,hasMeaningfulEffect:true,eventTypes:['FATE_MERCURY_DRAWN']};
        if (ability?.effects.some(effect=>effect.type==='time-control')) return {status:'succeeded',utilityDelta:0.7,hasMeaningfulEffect:true,eventTypes:['FATE_TIME_CONTROL_PLAYED','FATE_CARDS_DRAWN']};
        if (ability?.effects.some(effect=>effect.type==='mercury-boil')) return {status:'succeeded',utilityDelta:hasFateDefeat(state.core,context.playerId)?4:0.3,hasMeaningfulEffect:true,eventTypes:['FATE_MERCURY_EFFECT']};
        if (ability?.effects.some(effect => effect.type === 'replace-event')) {
            const location = state.core.players[context.playerId].locationId;
            const discarded = location === 'miyama' || location === 'shinto'
                ? state.core.currentEvents[location].find(card => card.id === command.payload.targetCardId) : undefined;
            if (!discarded) return { status: 'rejected' };
            // 只按当前公开事件估值。实际抽取由权威端在提交后处理。
            const rewardDirection = chariotRewardDirection(state.core, context.playerId);
            return { status: 'succeeded', utilityDelta: rewardDirection * (3 - discarded.victoryPoints) - 3,
                hasOwnedFollowUp: true, eventTypes: ['FATE_CHARIOT_DRAWN'] };
        }
        const draw=ability?.effects.find(effect=>effect.type==='draw-cards');
        if(draw?.type==='draw-cards'){
            const player=state.core.players[context.playerId];
            const drawable=(player.publicView?.deckCount??player.deck.length)+player.discard.length;
            const count=Math.min(draw.count,drawable),cost=ability?.activationCost??0;
            return {status:'succeeded',utilityDelta:count*1.2-cost*.8,hasMeaningfulEffect:count>0,eventTypes:['FATE_CARDS_DRAWN']};
        }
    }
    if(command.type==='PLAY_SKILL' && ability?.effects.some(effect=>effect.type==='investigate-hand')){
        const target=command.payload.targetPlayerId ? state.core.players[command.payload.targetPlayerId] : undefined;
        const count=target?.publicView?.handCount ?? (target ? target.hand.length-target.activeAttackIds.length : 0);
        const useful=Boolean(target && target.id!==context.playerId && count>0);
        return {status:'succeeded',utilityDelta:useful?1:0,hasOwnedFollowUp:true,hasMeaningfulEffect:useful,eventTypes:['FATE_INVESTIGATION_VIEWED']};
    }
    if (command.type === 'PLAY_SKILL' && ability?.effects.some(effect => effect.type === 'art-of-death')) {
        const player = state.core.players[context.playerId];
        const terrain = fateDeploymentTerrain(player);
        const manaGain = capFateMana(player.masterId, player.mana + terrain + 2) - player.mana;
        return { status: 'succeeded', utilityDelta: Math.max(2, manaGain * 0.8) - terrain * 0.5,
            hasOwnedFollowUp: true, hasMeaningfulEffect: true, eventTypes: ['FATE_ART_OF_DEATH_REQUESTED'] };
    }
    const events = FateDominationDomain.execute(state, command, createSeededRandom('fate-ai-visible-preview'));
    const next = applyFateAiPreview(state.core, events, context.playerId);
    if (command.type === 'PLAY_SKILL' && ability) {
        const { playerId } = context;
        const { skillId } = command.payload;
        const meta = { timestamp: 0, sourceCommandType: command.type };
        if (ability.effects.some(effect => effect.type === 'direct-defeat-protection') && fateAiProtectionBlocksVisibleDefeat(state, next, playerId)) {
            return { status: 'succeeded', utilityDelta: 1, hasMeaningfulEffect: true, eventTypes: events.map(event => event.type) };
        }
        if (ability.effects.some(effect => effect.type === 'pre-battle-defeat-without-special')) {
            // 以已公开的特殊属性做当前局面预测。其他席还可能在行动结束前出牌或移动。
            const predictions = fatePreBattleDefeatEvents(next, meta).filter(event => event.payload.sourceId === skillId);
            const afterBattleStart = applyFateAiPreview(next, predictions, playerId);
            const newlyDefeated = Object.values(afterBattleStart.players).filter(player =>
                player.defeatMarkers.length > 0 && next.players[player.id].defeatMarkers.length === 0).length;
            return { status: 'succeeded', utilityDelta: utility(afterBattleStart, playerId) - utility(state.core, playerId) + newlyDefeated * 4,
                hasMeaningfulEffect: newlyDefeated > 0, eventTypes: events.map(event => event.type) };
        }
        if (ability.effects.some(effect => effect.type === 'battle-win-reward' || effect.type === 'post-battle-score-per-opponent')) {
            const before = forecastFateBattleResults(state.core, playerId).find(result => result.playerId === playerId);
            const results = forecastFateBattleResults(next, playerId);
            const after = results.find(result => result.playerId === playerId);
            const gain = (after?.totalVictoryPoints ?? 0) - (before?.totalVictoryPoints ?? 0);
            const predictions = fatePostBattleScoreEvents(next, results, meta)
                .filter(event => event.payload.sourceId === skillId);
            const afterBattle = predictions.reduce(applyFateBattleScoreAdjustment, next);
            const bestRivalScore = (core: FateDominationCore) => Math.max(0, ...Object.values(core.players)
                .filter(player => playerId !== player.id && !player.eliminated).map(player => player.victoryPoints));
            const rivalDelta = bestRivalScore(state.core) - bestRivalScore(afterBattle);
            return { status: 'succeeded', utilityDelta: utility(afterBattle, playerId) - utility(state.core, playerId) + (gain + rivalDelta) * 100,
                hasMeaningfulEffect: gain > 0 || predictions.length > 0, eventTypes: events.map(event => event.type) };
        }
    }
    const actingPlayer = state.core.players[context.playerId];
    const eventTypes = events.map(event => event.type);
    let utilityDelta = utility(next, context.playerId) - utility(state.core, context.playerId);
    // 简单看本次结算。普通开始比较出牌后的移动、骑乘，以及收官时的连续资源投入。
    const planFollowUp = context.difficulty?.level !== 'easy';
    if (!planFollowUp && command.type === 'CONFIRM_ATTACK') {
        const actor = next.players[context.playerId];
        const power = visibleFatePower(next, actor.id, actor.id) - visibleFatePower(state.core, actor.id, actor.id);
        const points = actor.victoryPoints - actingPlayer.victoryPoints;
        utilityDelta = power + points * 5 + (actor.mana - actingPlayer.mana) * 1.5;
    }
    const planFinalBattle = planFollowUp && (command.type === 'CONFIRM_ATTACK' || command.type === 'USE_COMMAND_SPELL')
        && canPlanFateFinalBattle(state.core, context.playerId);
    if (planFinalBattle) {
        const value = (core: FateDominationCore) => fatePenultimateBattleUtility(previewFateBattleBuffs(state, core, context.playerId), context.playerId)
            + fateAiResourceUtility(core, context.playerId);
        utilityDelta = value(next) - value(state.core);
    }
    if (planFollowUp && command.type === 'CONFIRM_ATTACK') {
        const confirmed = events.find(event => event.type === 'ATTACKS_CONFIRMED');
        const movement = confirmed ? bestAttackMovementUtility(context, next, confirmed.payload.cardIds) : 0;
        const rider = next.players[context.playerId];
        const riding = rider.activeSkills.find(skillId => !actingPlayer.activeSkills.includes(skillId)
            && resolveFatePlayerAbility(next, rider.id, skillId)?.effects.some(effect => effect.type === 'riding'));
        const canRide = riding && FateDominationDomain.validate({ ...state, core: next }, {
            type: 'PLAY_SKILL', playerId: rider.id, payload: { skillId: riding },
        }).valid;
        // 只估已看见且付得起的手牌，同一次入场收益不重复计入。
        utilityDelta += Math.max(movement, canRide ? bestRidingAttackUtility(context, next, riding) : 0);
    }
    if (command.type === 'PLAY_SKILL' && eventTypes.includes('FATE_RIDING_CHOICE_REQUESTED')) {
        const followUp = bestRidingAttackUtility(context, next, command.payload.skillId);
        return { status: 'succeeded', utilityDelta: utilityDelta + followUp,
            hasOwnedFollowUp: followUp > 0, hasMeaningfulEffect: followUp > 0, eventTypes };
    }
    if (command.type === 'PLAY_SKILL' && eventTypes.includes('FATE_ARMY_CHOICE_REQUESTED')) {
        const bestArmy = Math.max(0, ...[0, 1, 2, 3, 4, 5].map(strength =>
            armyChoiceUtility(next, context.playerId, command.payload.skillId, strength)));
        return { status: 'succeeded', utilityDelta: utilityDelta + bestArmy,
            hasOwnedFollowUp: bestArmy > 0, hasMeaningfulEffect: utilityDelta + bestArmy > 0, eventTypes };
    }
    if (planFollowUp && command.type === 'USE_COMMAND_SPELL' && command.payload.effect === 'mana'
        && (state.core.round === 11 || planFinalBattle) && !actingPlayer.normalAttackPlayed
        && (actingPlayer.locationId === 'miyama' || actingPlayer.locationId === 'shinto')
        && next.players[context.playerId].mana > actingPlayer.mana) {
        // 收官时把付出令咒与紧接着能打出的合法攻击一起估值。
        const visibleState = { ...state, core: next };
        const legalActions = buildFateAiLegalActions({ state: visibleState, playerId: context.playerId });
        const fundedUtility = utilityDelta + bestFateAttackUtility({ ...context, visibleState, legalActions });
        if (fundedUtility > bestFateAttackUtility(context)) {
            return { status: 'succeeded', utilityDelta: fundedUtility, hasMeaningfulEffect: true, eventTypes };
        }
    }
    // 使用次数本身不计收益，防止把空目标、无变化能力排在结束操作之前。
    const meaningful = events.some(event => event.type !== 'FATE_ABILITY_USED') && utilityDelta > 0;
    return { status: 'succeeded', utilityDelta, hasMeaningfulEffect: meaningful, eventTypes };
}

export function scoreFateAction(context: AiDecisionContext, candidate: AiLegalAction, attackRequired: boolean) {
    const actor = (context.visibleState as State).core.players[context.playerId];
    if (actor.masterId === 'm_rin' && (context.visibleState as State).core.round === 1 && !actor.rinFirstRoundSealUsed && candidate.commands[0]?.type === 'USE_COMMAND_SPELL') {
        const effect = (candidate.commands[0].payload as {effect:string}).effect;
        return 1_000_000 + (effect === 'battle' ? 2 : effect === 'mana' ? 1 : 0);
    }
    if (candidate.kind === 'rin-gem') {
        const option = (candidate.commands[0].payload as {option:string}).option;
        if (option === 'mana') return actor.mana < 12 ? 1 : -2;
        if (option === 'gandr') return 1;
        const ids = (candidate.commands[0].payload as {cardIds:string[]}).cardIds;
        const drawable = actor.publicView?.deckCount ?? actor.deck.length;
        if (actor.normalAttackPlayed || !drawable || ids.length !== 1) return -1;
        const card = actor.hand.find(item => item.id === ids[0]);
        const definition = card && FATE_ATTACK_BY_ID[card.definitionId];
        return definition && definition.manaCost > actor.mana && definition.basePower < 4 ? 0.3 : -1;
    }
    if (candidate.kind === 'grimoire-choice') return 10;
    if (candidate.kind === 'tokiomi-item') return 3;
    if (candidate.kind === 'riding-cancel') return -200;
    if (candidate.kind === 'army-cancel') return -200;
    if (candidate.kind === 'army-choice') {
        const { core, sys } = context.visibleState as State;
        const choice = sys.interaction.current;
        if (!isFateArmyChoice(choice)) return -120;
        const strength = Number((candidate.commands[0].payload as { optionId: string }).optionId);
        return armyChoiceUtility(core, context.playerId, choice.data.fateContext.skillId, strength);
    }
    if (candidate.kind === 'riding-confirm') {
        const payload = candidate.commands[0].payload as { optionIds: string[] };
        const { core, sys } = context.visibleState as State;
        const choice = sys.interaction.current;
        if (!isFateRidingChoice(choice)) return -120;
        return ridingAttackUtility(context, core, choice.data.fateContext.skillId, payload.optionIds);
    }
    if (candidate.kind === 'post-battle-choice') return (candidate.commands[0].payload as { optionId: string }).optionId === 'restore' ? 10 : 0;
    if (candidate.kind === 'zouken-drain-choice') {
        const option = (candidate.commands[0].payload as { optionId: string }).optionId;
        return option === 'skip' ? 0 : Number(option.split(':')[1]);
    }
    if (candidate.kind === 'angra-curse-choice') return (candidate.commands[0].payload as { optionId: string }).optionId === 'decline' ? 0 : 2;
    if (candidate.kind === 'black-mud-choice') {
        const player = (context.visibleState as State).core.players[context.playerId];
        return (candidate.commands[0].payload as { optionId: string }).optionId === 'use' ? (player.mana >= 6 ? 3 : 1) : 0;
    }
    if (candidate.kind === 'art-of-death-choice') {
        const { core, sys } = context.visibleState as State;
        const choice = sys.interaction.current;
        if (!isFateArtOfDeathChoice(choice)) return -120;
        const player = core.players[context.playerId];
        const manaGain = capFateMana(player.masterId, player.mana + choice.data.artContext.terrain + 2) - player.mana;
        return (candidate.commands[0].payload as { optionId: string }).optionId === 'score' ? 2 : manaGain * 0.8;
    }
    if (candidate.kind === 'field-attack-choice') return (candidate.commands[0].payload as { optionId: string }).optionId === 'place' ? 10 : 0;
    if (candidate.kind === 'chariot-choice') {
        const { core, sys } = context.visibleState as State;
        const choice = sys.interaction.current;
        if (!isFateChariotChoice(choice)) return -120;
        const { optionId } = candidate.commands[0].payload as { optionId: string };
        const card = choice.data.fateContext.offered.find(event => event.id === optionId);
        if (!card) return -120;
        return chariotRewardDirection(core, context.playerId) * card.victoryPoints;
    }
    if(candidate.kind==='investigation-choice'){
        const choice=(context.visibleState as State).sys.interaction.current;
        if(!isFateInvestigationChoice(choice))return -120;
        const selected=(candidate.commands[0].payload as {optionId:string}).optionId;
        return selected===FATE_INVESTIGATION_KEEP?0:choice.data.fateContext.targetPlayerId===context.playerId?-1:3;
    }
    if (['advance-phase', 'pass_action', 'resolve_location'].includes(candidate.kind)) return 0;
    const outcome = projectFateAiActionOutcome({ context, action: candidate });
    if (!outcome) return -120;
    if (attackRequired && candidate.kind === 'confirm_attack' && outcome.status === 'succeeded') {
        // 必须出牌且所有组合都消耗资源时，仍按实际代价在合法组合间比较。
        return outcome.utilityDelta ?? 0;
    }
    if (isAiActionOutcomeNoBenefit(outcome, { treatNonPositiveUtilityAsNoBenefit: true })) return -120;
    return (outcome.utilityDelta ?? 0) + (outcome.hasOwnedFollowUp ? 3 : 0);
}
