import { fateSituationEventCounts, distributeFateRoundEvents } from './environmentRules';
import { capFateMana } from './rules';
import { getAiSeatIds } from '../../../engine/ai/seatControllers';
import type { RandomFn, PlayerId } from '../../../engine/types';
import { FATE_ATTACK_CARDS, FATE_EVENTS, FATE_SERVANTS, FATE_SITUATIONS, FATE_MASTERS } from '../data';
import type { BattlefieldState, CardInstance, FateDominationCore, LocationId, PlayerState } from './types';
import { createInitialFateRuleState } from './mechanics';

const implementedMasters = FATE_MASTERS.filter(master => master.implementationStatus === undefined);
const implementedServants = FATE_SERVANTS.filter(servant => servant.implementationStatus === undefined);

export const createFateAttackDeck = (playerId: PlayerId, servantId: string, masterId?: string): CardInstance[] => {
    const servant = FATE_SERVANTS.find((item) => item.id === servantId);
    const ids = servant?.deck?.length ? servant.deck : FATE_ATTACK_CARDS.filter((card) => card.basePower > 0).slice(0, 12).map((card) => card.id);
    return ids.map((printedId, index) => {
        const definitionId = masterId === 'm_kiritsugu' && index === 0 ? 'Card_Origin' : printedId;
        return { id: `${playerId}:${definitionId}:${index}`, definitionId };
    });
};

export const createFateMercuryDeck = (playerId: PlayerId): CardInstance[] =>
    ['Card_Volumen_Slash', 'Card_Volumen_Slash', 'Card_Volumen_Slash', 'Card_Volumen_Track', 'Card_Volumen_Track', 'Card_Volumen_Boil']
        .map((definitionId, index) => ({ id: `${playerId}:mercury:${index}`, definitionId }));

/** 只有完成选角的座位占用实体角色，开局预览身份不占用。 */
export function fateIdentityTaken(core: FateDominationCore, playerId: PlayerId, kind: 'masterId' | 'servantId', identityId: string): boolean {
    return core.playerIds.some(id => id !== playerId && core.players[id][kind] === identityId
        && (core.initialAttackHandDealtPlayerIds?.includes(id) || core.phaseCompletedPlayerIds?.includes(id)));
}

function availableFateIdentityIds(core: FateDominationCore, playerId: PlayerId, kind: 'masterId' | 'servantId') {
    const catalog = kind === 'masterId' ? FATE_MASTERS : FATE_SERVANTS;
    const ordered = [...catalog.filter(identity => !identity.implementationStatus), ...catalog.filter(identity => identity.implementationStatus)];
    return ordered.map(identity => identity.id).filter(id => !fateIdentityTaken(core, playerId, kind, id));
}

export function resolveAvailableFateIdentities(core: FateDominationCore, playerId: PlayerId, aiSeatIds: readonly PlayerId[] = []) {
    const { masterId, servantId, manualIdentitySelection } = core.players[playerId];
    const masters = availableFateIdentityIds(core, playerId, 'masterId');
    const servants = availableFateIdentityIds(core, playerId, 'servantId');
    const isAi = aiSeatIds.includes(playerId);
    const manualChoice = isAi ? undefined : manualIdentitySelection;
    const choose = (available: string[], current: string, manual: boolean | undefined, implemented: { id: string }[]) => {
        if (manual && available.includes(current)) return current;
        if (available.includes(current) && (!isAi || implemented.some(identity => identity.id === current))) return current;
        return available[0];
    };
    return {
        masterId: choose(masters, masterId, manualChoice?.masterId, implementedMasters),
        servantId: choose(servants, servantId, manualChoice?.servantId, implementedServants),
    };
}

/** 自动选择时确认仍有可用身份。 */
export function getFateIdentityCapacityError(
    identities: { masterId?: string; servantId?: string },
) {
    if (!identities.masterId) return 'implementedMasterUnavailable';
    if (!identities.servantId) return 'implementedServantUnavailable';
    return undefined;
}

const createBattlefield = (): Record<LocationId, BattlefieldState> => ({
    workshop: { id: 'workshop', label: '魔术工房', movementCost: 0, terrainPower: 0, competitionVictoryPoints: 0, capacity: 4, playerIds: [], eventCards: [] },
    miyama: { id: 'miyama', label: '深山町', movementCost: 1, terrainPower: 0, competitionVictoryPoints: 2, capacity: null, playerIds: [], eventCards: [] },
    shinto: { id: 'shinto', label: '新都', movementCost: 2, terrainPower: 0, competitionVictoryPoints: 3, capacity: null, playerIds: [], eventCards: [] },
    recon: { id: 'recon', label: '侦察', movementCost: 0, terrainPower: 0, competitionVictoryPoints: 0, capacity: 1, playerIds: [], eventCards: [] },
});

const createPlayer = (
    playerId: PlayerId,
    index: number,
    master = implementedMasters[index % implementedMasters.length],
    servant = implementedServants[index % implementedServants.length],
): PlayerState => {
    const deck = createFateAttackDeck(playerId, servant.id);
    return {
        id: playerId,
        masterId: master.id,
        servantId: servant.id,
        locationId: null,
        deploymentSlot: null,
        mana: master.initMana ?? 4,
        victoryPoints: 0,
        commandSpells: master.initialCommandSpells ?? 3,
        ...(master.id === 'm_rin' ? { rinGems: 10 } : {}),
        hand: [],
        selectedAttackIds: [], selectedFaceDownIds: [], faceDownAttackIds: [], forcedRevealedHand: [],
        activeAttackIds: [],
        temporaryAttackIds: [],
        discard: [],
        deck,
        hasPassedAction: false,
        eliminated: false,
        defeatMarkers: [],
        eliminationProtectionUsed: false,
        isRevealed: false,
        activeSkills: [],
        usedAbilityIds: [],
        revealedSkillIds: [],
        normalAttackPlayed: false,
        normalMoveCompleted: false,
        playedSpecialAttackThisRound: false,
        playedFaceUpAttackThisRound: false,
        skills: [
            ...(master.skills ?? []),
            ...(servant.skillCards ?? []),
        ].map((skill, skillIndex) => ({ ...skill, id: `${skill.id ?? skill.name}:${skillIndex}` })),
    };
};

export function createInitialFateDominationCore(playerIds: PlayerId[], random: RandomFn, setupData?: unknown): FateDominationCore {
    const normalizedPlayerIds = playerIds.length > 0 ? playerIds : ['0', '1', '2'];
    const setupRecord = setupData && typeof setupData === 'object' && !Array.isArray(setupData)
        ? setupData as { firstPlayerId?: unknown; turnOrder?: unknown; enableAi?: unknown; seatControllers?: unknown }
        : undefined;
    const requestedTurnOrder = Array.isArray(setupRecord?.turnOrder)
        && setupRecord.turnOrder.length === normalizedPlayerIds.length
        && setupRecord.turnOrder.every((playerId): playerId is string => typeof playerId === 'string' && normalizedPlayerIds.includes(playerId))
        && new Set(setupRecord.turnOrder).size === normalizedPlayerIds.length
        ? setupRecord.turnOrder
        : undefined;
    const requestedFirstPlayerId = setupRecord?.firstPlayerId;
    const firstPlayerIndex = typeof requestedFirstPlayerId === 'string'
        ? normalizedPlayerIds.indexOf(requestedFirstPlayerId)
        : -1;
    const turnOrder = requestedTurnOrder
        ? [...requestedTurnOrder]
        : firstPlayerIndex > 0
        ? [...normalizedPlayerIds.slice(firstPlayerIndex), ...normalizedPlayerIds.slice(0, firstPlayerIndex)]
        : [...normalizedPlayerIds];
    const eventDeck = random.shuffle(FATE_EVENTS.map((event) => ({ ...event })));
    // CHM setup: shuffle ten ordinary situations, burn two, then reveal round one.
    const ordinarySituations = random.shuffle(FATE_SITUATIONS.filter(card => !card.climax));
    const [situation, ...situationDeck] = ordinarySituations.slice(2);
    const counts=fateSituationEventCounts(situation);
    const currentEvents=distributeFateRoundEvents(eventDeck.splice(0,counts.miyama+counts.shinto),situation);
    const battlefield=createBattlefield();battlefield.miyama.eventCards=currentEvents.miyama;battlefield.shinto.eventCards=currentEvents.shinto;
    const seatControllers = setupRecord?.seatControllers;
    const configuredAiSeats = setupRecord?.enableAi !== false && seatControllers && typeof seatControllers === 'object' && !Array.isArray(seatControllers)
        ? getAiSeatIds(seatControllers as Record<string, { type?: unknown } | undefined>) : [];
    const aiSeats = normalizedPlayerIds.filter(id => configuredAiSeats.includes(id));
    // 在游戏服用同一随机源挑选 AI 初始候选；先确认的座位仍由正式准备命令锁定。
    const aiMasters = aiSeats.length ? [...random.shuffle([...implementedMasters]), ...random.shuffle(FATE_MASTERS.filter(item => item.implementationStatus))] : [];
    const aiServants = aiSeats.length ? [...random.shuffle([...implementedServants]), ...random.shuffle(FATE_SERVANTS.filter(item => item.implementationStatus))] : [];
    const players = Object.fromEntries(normalizedPlayerIds.map((playerId, index) => {
        const aiIndex = aiSeats.indexOf(playerId);
        return [playerId, createPlayer(playerId, index, aiMasters[aiIndex], aiServants[aiIndex])];
    }));
    for (const player of Object.values(players)) {
        const initialMana = player.mana;
        player.mana = capFateMana(player.masterId, player.mana + situation.printedMana);
        if (player.masterId === 'm_zouken') player.manaGainedThisRound = player.mana - initialMana;
        if (player.masterId === 'm_kariya') player.nemesisPlayerId = normalizedPlayerIds[(normalizedPlayerIds.indexOf(player.id) + 1) % normalizedPlayerIds.length];
    }
    return {
        gameId: 'fate-domination',
        round: 1,
        phase: 'preparation',
        currentPlayerId: turnOrder[0],
        playerIds: normalizedPlayerIds,
        players,
        battlefield,
        situation,
        situationDeck,
        miyamaEvent: currentEvents.miyama[0] ?? FATE_EVENTS[0],
        shintoEventFaceDown: true,
        situationDeckCount: situationDeck.length,
        eventDeckCount: eventDeck.length,
        eventDiscardCount: 0,
        pendingChoice: { kind: 'identity', playerId: turnOrder[0] },
        battleResult: null,
        actionNotice: '准备阶段：局势牌与事件牌已翻开。',
        turnOrder,
        phaseCompletedPlayerIds: [],
        initialAttackHandDealtPlayerIds: [],
        currentTurnIndex: 0,
        actionLimit: 2,
        actionCount: 0,
        resolvedLocations: [],
        resolvedResults: [],
        eventDeck,
        eventDiscard: [],
        currentEvents,
        ruleState: createInitialFateRuleState(),
    };
}
