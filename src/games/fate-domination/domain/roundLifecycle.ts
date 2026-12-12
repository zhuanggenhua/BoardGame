import { fateRetainedBattlefieldAttacks, isFateResidualSkill } from './battlefieldAttacks';
import { changeFateMana } from './mana';
import { fateArtOfDeathId, fateHeavenDressId } from './masterState';
import { applyFateBattleScoreAdjustment, fateFinalResult, fatePostBattleScoreEvents, emptyFateBattleResult } from './battleAwards';
import type { BattleResult, FateDominationEvent } from './types';
import { drawFateCards } from './cardDraw';
import { fateSituationEventCounts, distributeFateRoundEvents } from './environmentRules';
import type { RandomFn } from '../../../engine/types';
import type { BattleResolvedEvent, FateDominationCore, CardInstance } from './types';
import { FATE_SITUATIONS, FATE_SERVANTS, FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID } from '../data';
import { IMPLEMENTED_SERVANT_IDS } from '../data/identityImplementation';
import { createFateAttackDeck } from './setup';
import { FATE_DEFAULT_HAND_LIMIT } from './rules';
import { fateRoundEndManaRewards } from './abilityRegistry';
import { FATE_LOCATION_ORDER } from './movement';
import { expireFateRuleModifiers, normalizeFateRuleState } from './mechanics';

function fateSakuraActivations(players: FateDominationCore['players'], ids: string[], round: number) {
    const highest = Math.max(...ids.map(id => players[id].victoryPoints));
    const shinjiFirst = ids.some(id => players[id].masterId === 'm_shinji' && players[id].victoryPoints === highest);
    return ids.flatMap(playerId => {
        const player = players[playerId];
        if (player.masterId !== 'm_sakura') return [];
        const blackMud = !player.blackMudActive && !shinjiFirst && ids.length > 1 && ids.every(id => id === playerId || player.victoryPoints < players[id].victoryPoints);
        const corruptedGrail = !player.corruptedGrailActive && round === 8 && player.victoryPoints < highest;
        return blackMud || corruptedGrail ? [{ playerId, blackMud, corruptedGrail }] : [];
    });
}

/** Random choices are event facts so replay and undo do not reshuffle. */
export function prepareFateDeckRecycling(core: FateDominationCore, random: RandomFn): Pick<BattleResolvedEvent['payload'], 'recycledAttackDecks' | 'eventDraw'> {
    if (core.round >= 11) return {};
    const recycledAttackDecks: Record<string, CardInstance[]> = {};
    for (const player of Object.values(core.players)) {
        if (player.eliminated) continue;
        const tempIds = new Set(player.temporaryAttackIds ?? []);
        const remaining = player.hand.filter(card => !tempIds.has(card.id) && !player.activeAttackIds.includes(card.id));
        if (remaining.length + player.deck.length >= FATE_DEFAULT_HAND_LIMIT) continue;
        const spent = player.hand.filter(card => !tempIds.has(card.id) && player.activeAttackIds.includes(card.id));
        recycledAttackDecks[player.id] = random.shuffle([...player.discard, ...spent]);
    }
    const counts=fateSituationEventCounts(nextFateSituation(core));
    const eventDraw=drawFateCards(core.eventDeck,[...core.eventDiscard,...core.currentEvents.miyama,...core.currentEvents.shinto],counts.miyama+counts.shinto,random);
    return { recycledAttackDecks, eventDraw };
}

export function reduceFateRound(state: FateDominationCore, event: BattleResolvedEvent): FateDominationCore {
    const result = event.payload.result;
    const nextRound = event.payload.nextRound;
    const isComplete = nextRound > 11;
    const turnOrder = [...state.turnOrder.slice(1), state.turnOrder[0]];
    const nextPlayerId = turnOrder.find(id => !state.players[id].eliminated) ?? turnOrder[0];
    const availableEvents = [...state.eventDeck, ...(event.payload.recycledEventDeck ?? [])];
    const nextEvents = isComplete ? [] : event.payload.eventDraw?.drawn ?? availableEvents.slice(0, 2);
    const eventDeck = isComplete ? state.eventDeck : event.payload.eventDraw?.deck ?? availableEvents.slice(2);
    const eventDiscard = event.payload.eventDraw?.discard ?? (event.payload.recycledEventDeck ? [] : [...state.eventDiscard, ...state.currentEvents.miyama, ...state.currentEvents.shinto]);
    const nextSituation = nextFateSituation(state);
    const currentEvents = distributeFateRoundEvents(nextEvents,nextSituation);
    const situationDeck = state.situationDeck?.slice(!isComplete && nextRound <= 8 ? 1 : 0);
    const battlefield = { ...state.battlefield };
    for (const id of FATE_LOCATION_ORDER) {
        battlefield[id] = { ...state.battlefield[id], playerIds: [], eventCards: id === 'miyama' ? currentEvents.miyama : id === 'shinto' ? currentEvents.shinto : [] };
    }
    const players = Object.fromEntries(state.playerIds.map(id => {
        const current = state.players[id];
        const tempIds = new Set(current.temporaryAttackIds ?? []);
        const spent = current.hand.filter(card => !tempIds.has(card.id) && current.activeAttackIds.includes(card.id));
        const recycled = event.payload.recycledAttackDecks?.[id];
        const discard = recycled ? [] : [...current.discard, ...spent];
        const deck = [...current.deck, ...(recycled ?? [])];
        const hand = current.hand.filter(card => !tempIds.has(card.id) && !current.activeAttackIds.includes(card.id));
        while (!isComplete && !current.eliminated && hand.length < FATE_DEFAULT_HAND_LIMIT && deck.length) hand.push(deck.shift()!);
        const skills = current.skills.filter(skill => !(skill.oncePerGame && current.activeSkills.includes(skill.id)));
        const heavenDress = !isComplete && !current.eliminated && nextRound >= 8 ? fateHeavenDressId(current) : undefined;
        return [id, {
            ...current, locationId: null, deploymentSlot: null, heavenDressMetPlayerIds: [],
            secondaryDeploymentSlot: undefined,
            skills,
            revealedSkillIds: current.revealedSkillIds.filter(id => skills.some(skill => skill.id === id)),
            activeAttackIds: [], temporaryAttackIds: [], selectedAttackIds: [], selectedFaceDownIds: [], faceDownAttackIds: [], attackPowerBonuses: {}, forcedRevealedHand: [], activeSkills: current.eliminated ? [] : [...current.activeSkills.filter(id => isFateResidualSkill(id) || id === fateArtOfDeathId(current)), ...(heavenDress ? [heavenDress] : [])], usedAbilityIds: [],
            normalAttackPlayed: false, normalMoveCompleted: false, defeatMarkers: [], ignoreDefeatThisRound: false, hasPassedAction: false,
            playedSpecialAttackThisRound: false,
            tokiomiGemActive: false, rinGemUses: undefined, rinManaSealDebt: 0,
            playedFaceUpAttackThisRound: false,
            collapseDraw: undefined,
            ...changeFateMana({ ...current, manaGainedThisRound: 0 }, isComplete || current.eliminated ? 0 : nextSituation.printedMana ?? 0),
            hand, deck, discard,
        }];
    })) as FateDominationCore['players'];
    const awardResults = state.resolvedResults.length ? state.resolvedResults.filter(item => item.status === 'representative-win' || item.status === 'recon') : [result];
    for (const award of awardResults) players[award.playerId] = { ...players[award.playerId], victoryPoints: players[award.playerId].victoryPoints + award.totalVictoryPoints };
    for (const id of state.playerIds) {
        const penalty = event.payload.scoreChanges?.[id]?.roundPenalty ?? 0;
        if (penalty) players[id] = { ...players[id], victoryPoints: Math.max(0, players[id].victoryPoints - penalty) };
    }
    for (const replacement of event.payload.shinjiReplacements ?? []) {
        const player = players[replacement.playerId];
        if (!player || player.masterId !== 'm_shinji') continue;
        if (replacement.sakura) {
            const master = FATE_MASTER_BY_ID.m_sakura;
            const servantSkills = player.skills.filter(skill => !skill.isMasterSkill);
            const skills = [...(master.skills ?? []).map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` })), ...servantSkills];
            players[player.id] = { ...player, masterId: 'm_sakura', mana: 4, manaGainedThisRound: undefined,
                commandSpells: 2, skills, blackMudActive: undefined, corruptedGrailActive: undefined,
                activeSkills: player.activeSkills.filter(id => servantSkills.some(skill => skill.id === id)),
                shinjiBookUsed: undefined };
        } else if (replacement.servantId && replacement.deck) {
            const masterSkills = player.skills.filter(skill => skill.isMasterSkill);
            const servant = FATE_SERVANT_BY_ID[replacement.servantId];
            const servantSkills = (servant.skillCards ?? []).map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${masterSkills.length + index}` }));
            players[player.id] = { ...player, servantId: replacement.servantId, skills: [...masterSkills, ...servantSkills],
                activeSkills: player.activeSkills.filter(id => masterSkills.some(skill => skill.id === id)),
                revealedSkillIds: player.revealedSkillIds.filter(id => masterSkills.some(skill => skill.id === id)),
                hand: replacement.deck.slice(0, FATE_DEFAULT_HAND_LIMIT), deck: replacement.deck.slice(FATE_DEFAULT_HAND_LIMIT),
                discard: [], isRevealed: true, commandSpells: 3, shinjiBookUsed: true };
        } else players[player.id] = { ...player, shinjiBookUsed: true };
    }
    const contestants = event.payload.rankingPlayerIds ?? state.playerIds.filter(id => !state.players[id].eliminated);
    for (const activation of event.payload.sakuraActivations ?? fateSakuraActivations(players, contestants, state.round)) {
        const id = activation.playerId;
        const player = players[id];
        players[id] = { ...player,
            blackMudActive: player.blackMudActive || activation.blackMud,
            corruptedGrailActive: player.corruptedGrailActive || activation.corruptedGrail,
            ...(activation.corruptedGrail ? { mana: state.players[id].masterId === 'm_shinji' && player.masterId === 'm_sakura' ? 4 : state.players[id].mana, manaGainedThisRound: 0 } : {}),
        };
    }
    return {
        ...state,
        tokiomiItems: {},
        battlefieldAttacks: fateRetainedBattlefieldAttacks(state.battlefieldAttacks, nextSituation),
        round: Math.min(nextRound, 11), phase: isComplete ? 'complete' : 'preparation', turnOrder, phaseCompletedPlayerIds: [], shintoEventFaceDown: !isComplete, currentPlayerId: nextPlayerId, currentTurnIndex: turnOrder.indexOf(nextPlayerId), battlefield, situation: nextSituation, miyamaEvent: currentEvents.miyama[0] ?? state.miyamaEvent, battleResult: result, battleResolution: undefined, resolvedLocations: [], resolvedResults: [], situationDeck, situationDeckCount: situationDeck?.length ?? Math.max(0, state.situationDeckCount - 1), eventDeckCount: eventDeck.length, eventDiscardCount: eventDiscard.length, eventDeck, eventDiscard, currentEvents, pendingChoice: { kind: null }, actionNotice: isComplete ? '第 11 回合结束，对局完成。' : `第 ${nextRound} 回合准备阶段已开始。`, gameResult: event.payload.gameResult, players, ruleState: expireFateRuleModifiers(expireFateRuleModifiers(normalizeFateRuleState(state.ruleState), 'turn-end'), 'round-end'),
    };
}

export function nextFateSituation(state:FateDominationCore):FateDominationCore['situation'] {
    const nextRound=state.round+1;
    return nextRound >= 11 ? FATE_SITUATIONS.find((situation) => situation.name === '天之杯') ?? state.situation : nextRound === 10 ? FATE_SITUATIONS.find((situation) => situation.name === '身处地狱之门') ?? state.situation : nextRound === 9 ? FATE_SITUATIONS.find((situation) => situation.name === '命运之夜') ?? state.situation : state.situationDeck?.[0] ?? state.situation;
}

const eliminationLimitForCompletedRound = (round: number): number | undefined => {
    if (round === 8) return 4;
    if (round === 9) return 3;
    if (round === 10) return 2;
    return undefined;
};

export const fateEliminationCandidatesForRound = (
    core: FateDominationCore,
    results: BattleResult[],
): string[] => {
    const limit = eliminationLimitForCompletedRound(core.round);
    if (!limit) return [];
    const scores = Object.fromEntries(core.playerIds.map((id) => [
        id,
        core.players[id].victoryPoints + results
            .filter((result) => result.playerId === id)
            .reduce((sum, result) => sum + result.totalVictoryPoints, 0),
    ]));
    const ranked = core.playerIds
        .filter((id) => !core.players[id].eliminated)
        .map((id) => ({ id, score: scores[id] ?? 0 }))
        .sort((left, right) => right.score - left.score);
    const cutoff = ranked[limit - 1]?.score;
    if (cutoff === undefined) return [];
    return ranked.filter((entry) => entry.score < cutoff).map((entry) => entry.id);
};

/** Single end-of-round event writer, called after all committed choices have landed. */
export function finishFateRoundEvents(core:FateDominationCore,results:BattleResult[],random:RandomFn,meta:{timestamp:number;sourceCommandType?:string}):FateDominationEvent[] {
    const awards=results.filter(result=>result.status==='representative-win'||result.status==='recon');
    const nextRound=core.round+1;
    const scoreEvents = fatePostBattleScoreEvents(core, results, meta);
    const withScoreEffects = scoreEvents.reduce(applyFateBattleScoreAdjustment, core);
    const rinSettlements: FateDominationEvent[] = core.round === 1 ? core.turnOrder.flatMap(playerId => {
        const player = core.players[playerId];
        if (player.masterId !== 'm_rin' || player.eliminated) return [];
        const manaLost = Math.min(player.mana, player.rinManaSealDebt ?? 0);
        const sealLost = !player.rinFirstRoundSealUsed && player.commandSpells > 0 ? 1 : 0;
        return manaLost || sealLost ? [{ type: 'FATE_RIN_SEAL_SETTLED' as const, payload: { playerId, manaLost, sealLost }, ...meta }] : [];
    }) : [];
    const roundEndManaGains = core.turnOrder.flatMap(playerId => fateRoundEndManaRewards(core, playerId)
        .map(reward => ({ type: 'FATE_MANA_GAINED' as const, payload: { playerId, ...reward }, ...meta })));
    const projectedPlayers = { ...withScoreEffects.players };
    for (const gain of roundEndManaGains) {
        const player = projectedPlayers[gain.payload.playerId];
        projectedPlayers[player.id] = { ...player, ...changeFateMana(player, gain.payload.amount) };
    }
    const scoreChanges = Object.fromEntries(core.playerIds.map(playerId => {
        const previousTotal = core.players[playerId].victoryPoints;
        const adjustedTotal = withScoreEffects.players[playerId].victoryPoints;
        const locationDelta = awards.filter(award => award.playerId === playerId)
            .reduce((sum, award) => sum + award.totalVictoryPoints, 0);
        const player = projectedPlayers[playerId];
        const penalty = player.masterId === 'm_zouken' && !player.eliminated && (player.manaGainedThisRound ?? 0) < 3 ? 2 : 0;
        const total = Math.max(0, adjustedTotal + locationDelta - penalty);
        projectedPlayers[playerId] = { ...player, victoryPoints: total };
        return [playerId, { previousTotal, locationDelta, adjustmentDelta: total - previousTotal - locationDelta, delta: total - previousTotal, total, ...(penalty ? { roundPenalty: penalty } : {}) }];
    }));
    const finalScoreCore = { ...withScoreEffects, players: projectedPlayers };
    const rankingPlayerIds = core.playerIds.filter(id => !core.players[id].eliminated);
    const sakuraActivations = fateSakuraActivations(projectedPlayers, rankingPlayerIds, core.round);
    const occupied = new Set(core.playerIds.filter(id => !core.players[id].eliminated).map(id => core.players[id].servantId));
    const sakuraPresent = core.playerIds.some(id => !core.players[id].eliminated && core.players[id].masterId === 'm_sakura');
    const shinjiReplacements: NonNullable<BattleResolvedEvent['payload']['shinjiReplacements']> = [];
    for (const playerId of core.turnOrder) {
        const player = core.players[playerId];
        if (player.eliminated || player.masterId !== 'm_shinji' || player.shinjiBookUsed || player.commandSpells !== 0) continue;
        if (!sakuraPresent) { shinjiReplacements.push({ playerId, sakura: true }); continue; }
        const candidates = FATE_SERVANTS.filter(servant => IMPLEMENTED_SERVANT_IDS.has(servant.id) && !occupied.has(servant.id));
        const servant = random.shuffle(candidates)[0];
        if (!servant) { shinjiReplacements.push({ playerId }); continue; }
        occupied.add(servant.id);
        shinjiReplacements.push({ playerId, servantId: servant.id, deck: random.shuffle(createFateAttackDeck(playerId, servant.id, player.masterId)) });
    }
    return [
        ...scoreEvents,
        ...fateEliminationCandidatesForRound(finalScoreCore,[]).map(playerId=>({type:'FATE_ELIMINATION_REQUESTED' as const,payload:{playerId,reason:'round-cut' as const},...meta})),
        ...rinSettlements,
        ...roundEndManaGains,
        {
            type: 'BATTLE_RESOLVED',
            payload: {
                result: awards[0] ?? emptyFateBattleResult(core.currentPlayerId),
                round: core.round,
                nextRound,
                frameId: core.battleResolution?.frameId,
                locationIds: core.battleResolution?.locationIds ?? core.resolvedLocations,
                results,
                scoreChanges,
                rankingPlayerIds,
                sakuraActivations,
                shinjiReplacements,
                ...prepareFateDeckRecycling(core, random),
                gameResult: nextRound > 11 ? fateFinalResult(finalScoreCore, awards.map(award => ({ ...award, totalVictoryPoints: 0 }))) : undefined,
            },
            ...meta,
        },
        ...core.playerIds.filter(id => core.players[id].masterId === 'm_iliya').map(playerId => ({ type: 'FATE_HEAVEN_DRESS_CHECKED' as const, payload: { playerId, amount: 0 }, ...meta })),
    ];
}
