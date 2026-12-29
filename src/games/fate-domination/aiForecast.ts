import { FATE_ATTACK_BY_ID, FATE_EVENTS, FATE_SERVANT_BY_ID, FATE_SERVANTS } from './data';
import { fateFinalResult, fateBattleOpponents } from './domain/battleAwards';
import { projectFateLocation } from './domain/reducer';
import { FATE_BATTLE_LOCATION_ORDER } from './domain/types';
import { eliminationLimitForCompletedRound, fateEliminationCandidatesForRound, projectFateRoundScore, nextFateSituation } from './domain/roundLifecycle';
import { visibleFatePower } from './domain/playerView';
import { calculateFateAttackCardPower } from './domain/power';
import { fateAfterBattleManaAwards } from './domain/environmentRules';
import { FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK, canSelectFateAttack, fateAttackManaCost, resolveFateAttack, isFateAdditionalAttack } from './domain/attackSelection';
import { canPayFateMana } from './domain/mana';
import { resolveFateMovement } from './domain/movement';
import { capFateMana } from './domain/rules';
import { fateEliminationOutcome } from './domain/mechanics';
import type { FateDominationCore, PlayerState } from './domain/types';

const publicDeck = FATE_SERVANTS.filter(s => s.implementationStatus === undefined).flatMap(s => s.deck ?? []);
const eventRewards = FATE_EVENTS.map(event => event.victoryPoints).sort((a, b) => a - b);
const meta = { timestamp: 0 };
const quantile = (values: number[], fraction: number) => values[Math.floor(fraction * values.length)] ?? 0;

/** 按公开牌库构成分层取样。未公开身份使用可选池，只推测可能增加的战力。 */
function threat(core: FateDominationCore, other: PlayerState, fraction: number, expert: boolean) {
    if (other.eliminated || other.hasPassedAction || core.phase === 'battle') return 0;
    const handSize = other.publicView?.handCount ?? 0;
    const count = Math.min(2, handSize);
    const deck = FATE_SERVANT_BY_ID[other.servantId]?.deck ?? publicDeck;
    const seals = Math.floor(fraction * (other.commandSpells + 1));
    if (other.normalAttackPlayed) return seals * 2;
    if (expert) {
        // 将公共牌库分层为可能的手牌，再假设对手会择优组合两张，不能把整手都当作同一档。
        const pool = deck.flatMap(id => {
            const card = FATE_ATTACK_BY_ID[id];
            return card ? [{ power: calculateFateAttackCardPower(core, other.id, card), cost: card.manaCost }] : [];
        }).sort((a, b) => a.power - b.power);
        const cards = pool.length ? Array.from({ length: handSize }, (_, i) =>
            pool[Math.floor((i + fraction) * pool.length / handSize)]) : [];
        const skills = other.skills.flatMap(({ id }) => {
            if (isFateAdditionalAttack(id) || !canSelectFateAttack(core, other.id, id).valid) return [];
            const attack = resolveFateAttack(other, id);
            return attack ? [{ cost: fateAttackManaCost(other, id, false, core.round) ?? Infinity,
                power: calculateFateAttackCardPower(core, other.id, attack.definition) }] : [];
        });
        return bestPair(other, [...cards, ...skills]) + seals * 2;
    }
    const powers = !count ? [] : deck.flatMap(id => {
        const card = FATE_ATTACK_BY_ID[id];
        return card && card.manaCost <= other.mana / count ? [calculateFateAttackCardPower(core, other.id, card)] : [];
    }).sort((a,b) => a - b);
    const skill = other.mana >= FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK && !other.normalAttackPlayed && fraction > .65
        ? Math.max(0, ...other.skills.map(s => (s.cost ?? 0) <= other.mana ? s.power ?? 0 : 0)) : 0;
    return Math.max(count * quantile(powers, fraction), skill) + seals * 2;
}

/** 前哨只估算常规两张牌的威力，落位后再按完整的合法组合与技能推演。 */
function deploymentPower(core: FateDominationCore, player: PlayerState): number {
    if (core.phase !== 'outpost' || (player.locationId !== 'miyama' && player.locationId !== 'shinto')) return 0;
    const cards = [...player.hand, ...player.skills].flatMap(({ id }) => {
        if (isFateAdditionalAttack(id) || !canSelectFateAttack(core, player.id, id).valid) return [];
        const attack = resolveFateAttack(player, id);
        if (!attack) return [];
        return [{ cost: fateAttackManaCost(player, id, false, core.round) ?? Infinity,
            power: calculateFateAttackCardPower(core, player.id, attack.definition) }];
    });
    return bestPair(player, cards);
}

function bestPair(player: PlayerState, cards: { cost: number; power: number }[]) {
    let best = 0;
    for (const card of cards) {
        if (!canPayFateMana(player, card.cost)) continue;
        best = Math.max(best, card.power);
        for (const other of cards) {
            if (card !== other && canPayFateMana(player, card.cost + other.cost)) best = Math.max(best, card.power + other.power);
        }
    }
    return best;
}

function finalBattleReserve(core: FateDominationCore, player: PlayerState, protectedCut: boolean) {
    // 战场回魔先于淘汰，士郎触发保护后只能带着下一轮的印刷魔力进入末日。
    const gains = fateAfterBattleManaAwards(core).filter(a => a.playerId === player.id);
    const carry = protectedCut ? 0 : player.mana + gains.reduce((n, a) => n + a.amount, 0);
    const mana = capFateMana(player.masterId, carry + nextFateSituation(core).printedMana);
    const best = Math.max(0, ...player.skills.map(skill =>
        Math.max(FATE_MIN_MANA_TO_PLAY_SKILL_ATTACK, skill.cost ?? 0) <= mana ? skill.power ?? 0 : 0));
    return best * 1.8;
}

export function fateForecasts(root: FateDominationCore, playerId: string, count: number, expert: boolean) {
    const rivals = root.playerIds.filter(id => id !== playerId && !root.players[id].eliminated);
    // 淘汰前要比较的是挤掉本席的那名对手。两人决赛时只看胜负。
    const limit = expert ? eliminationLimitForCompletedRound(root.round) : undefined;
    const crowd = Math.max(0, rivals.length - 2);
    const contested = (['shinto', 'miyama'] as const).filter(location => rivals.some(id =>
        !root.players[id].hasPassedAction && (root.players[id].locationId === location
            || (expert && resolveFateMovement(root, id, location).valid))));
    const hiddenEvent = root.shintoEventFaceDown && !root.publicView?.canViewHiddenShinto;
    const knownSkills = rivals.flatMap(id => {
        const rival = root.players[id];
        const shown = rival.publicView?.playedSkills.map(skill => skill.id).filter(key => !rival.activeSkills.includes(key)) ?? [];
        return shown.length ? [{ id, shown }] : [];
    });
    const samples = Array.from({ length: count }, (_, i) => {
        const fraction = (i + .5) / count;
        return {
            // 每位对手都覆盖低、中、高档手牌，但不会和其余所有人、暗置事件同时抽强或抽弱。
            extraPower: Object.fromEntries(rivals.map((id, seat) => {
                const quantile = expert ? ((i + seat + 1) % count + .5) / count : fraction;
                return [id, threat(root, root.players[id], quantile, expert)];
            })),
            eventReward: hiddenEvent ? quantile(eventRewards, fraction) : 0,
        };
    });

    // 同一局面下所有候选复用相同假设，未揭示的新都事件不作为零分事件。
    // 对手已过或战场已公开时，相同假设只结算一次，保持原取样权重。
    const representatives = (withEvent: boolean) => samples.map(({ extraPower, eventReward }) => samples.findIndex(s =>
        (!withEvent || s.eventReward === eventReward) && rivals.every(id => extraPower[id] === s.extraPower[id])));
    const withEvent = representatives(true);
    const withoutEvent = hiddenEvent ? representatives(false) : withEvent;
    return (core: FateDominationCore) => {
        if (knownSkills.length) {
            const players = { ...core.players };
            for (const { id, shown } of knownSkills) {
                players[id] = { ...players[id], activeSkills: [...players[id].activeSkills, ...shown] };
            }
            core = { ...core, players };
        }
        const actor = core.players[playerId];
        const location = actor.locationId;
        const visiblePower = visibleFatePower(core, playerId, playerId) + deploymentPower(core, actor);
        const opposition = fateBattleOpponents(core, playerId);
        const indices = core.battlefield.shinto.playerIds.length ? withEvent : withoutEvent;
        const scores: number[] = [];
        for (const index of indices) {
            if (index < scores.length) { scores.push(scores[index]); continue; }
            const { extraPower, eventReward } = samples[index];
            const power = (id: string) => id === playerId ? visiblePower
                : (core.players[id].publicView?.power ?? visibleFatePower(core, id, playerId)) + extraPower[id];
            const shinto = core.battlefield.shinto;
            const forecast = core.shintoEventFaceDown && !core.publicView?.canViewHiddenShinto
                ? { ...core, battlefield: { ...core.battlefield, shinto: { ...shinto,
                    eventCards: shinto.eventCards.map(event => event.id === 'hidden-shinto-event'
                        ? { ...event, victoryPoints: eventReward } : event) } } } : core;
            let settled = forecast;
            const results = FATE_BATTLE_LOCATION_ORDER.flatMap(id => {
                const outcome = projectFateLocation(settled, id, meta, power);
                settled = outcome.postPowerCore;
                return outcome.results;
            });
            const { finalScoreCore, awards } = projectFateRoundScore({ ...settled, resolvedResults: results }, results, meta);
            const player = finalScoreCore.players[playerId];
            const standings = rivals.map(id => finalScoreCore.players[id].victoryPoints);
            const leadingRival = Math.max(0, ...standings);
            const cutoff = limit && standings.length >= limit ? standings.sort((a, b) => b - a)[limit - 1] : undefined;
            const safety = cutoff === undefined ? 0 : Math.max(-6, Math.min(6, player.victoryPoints - cutoff));
            const isFinal = core.round === 11;
            const win = isFinal && fateFinalResult(finalScoreCore, awards.map(a => ({ ...a, totalVictoryPoints: 0 }))).winner === playerId;
            const cut = fateEliminationCandidatesForRound(finalScoreCore, []).includes(playerId);
            const protectedCut = cut && fateEliminationOutcome(finalScoreCore, playerId) === 'prevent';
            const margin = opposition.length ? visiblePower - Math.max(...opposition.map(power)) : 0;
            // 以战果差为主。仍有其他玩家可以回应时保留安全余量，独占不为过量战力付费。
            // 预演战斗增益会把快照切到战斗阶段，对手能否回应须按根局面判断。
            const open = root.phase === 'action' && (location === 'miyama' || location === 'shinto') && contested.includes(location);
            const pressure = open && (isFinal || (expert && core.round >= 9)) ? visiblePower * 6
                : open && expert ? (crowd ? 3 : 5) * Math.max(-6, Math.min(7, margin))
                : (open ? 3 : .15) * Math.max(-10, Math.min(open ? 8 : 0, margin));
            // 最后一枚令咒可以在末日跨过宝具门槛或改变胜负，前中期不拿它换一场小胜。
            const seals = player.commandSpells;
            // 多人争夺少数战场时，及早拿分的机会更稀缺，尤其是淘汰线附近。
            const urgency = Math.min(30, crowd * 9 + (cutoff !== undefined && safety <= 0 ? 10 : 0));
            const sealValue = expert ? seals * (95 - urgency) + Math.min(seals, 1) * 50
                : seals * (core.round < 9 ? 60 : 48);
            const mana = protectedCut ? 0 : player.mana;
            const reserve = isFinal ? 0 : mana * (expert ? 3 : 1.6) + sealValue;
            const initiative = core.phase === 'outpost' && (location === 'miyama' || location === 'shinto')
                ? visiblePower * (isFinal ? 5 : 1.5) : 0;
            const tomorrow = core.round === 10 ? finalBattleReserve(core, player, protectedCut) : 0;
            scores.push((win ? 20000 : protectedCut ? -60 : cut ? -2500 : 0) + player.victoryPoints * 20 - leadingRival * 9
                + safety * 5 + pressure + reserve + initiative + tomorrow);
        }
        if (expert && core.round < 11) {
            // 同样的战果下，留下高威力、低费用手牌，把稀缺资源用于下轮。
            const retained = actor.hand.reduce((sum, card) => {
                const def = FATE_ATTACK_BY_ID[card.definitionId];
                return !def || actor.activeAttackIds.includes(card.id) ? sum : sum + def.basePower - def.manaCost * .6 - 3;
            }, 0);
            for (let i = 0; i < scores.length; i++) scores[i] += retained * (core.round >= 9 ? 3 : 1);
        }
        return scores;
    };
}
