import type {
    ActionLogEntry,
    ActionLogInteractiveParam,
    ActionLogSegment,
    Command,
    GameEvent,
    MatchState,
} from '../../engine/types';
import { BETRAYAL_COMMANDS } from './commands';
import type { BetrayalCore, BetrayalTraitKey } from './game';
import {
    getBetrayalEventPreviewRef,
    getBetrayalPossessionPreviewRef,
    getBetrayalRoomPreviewRef,
} from './cardPreviewRef';
import { EVENT_FRONT_FRAME_BY_TITLE } from './discoveryAtlas';
import { resolvePossessionAtlasVisual } from './possessionAtlas';

export const BETRAYAL_ACTION_LOG_ALLOWLIST = [
    BETRAYAL_COMMANDS.SELECT_EXPLORER,
    BETRAYAL_COMMANDS.CONFIRM_EXPLORER,
    BETRAYAL_COMMANDS.MOVE_TO_ROOM,
    BETRAYAL_COMMANDS.EXPLORE_ROOM,
    BETRAYAL_COMMANDS.USE_POSSESSION,
    BETRAYAL_COMMANDS.USE_RABBIT_FOOT,
    BETRAYAL_COMMANDS.USE_ROLL_REROLL_ITEM,
    BETRAYAL_COMMANDS.ROLL_EVENT,
    BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL,
    BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE,
    BETRAYAL_COMMANDS.USE_ROOM_EFFECT,
    BETRAYAL_COMMANDS.TRADE_POSSESSION,
    BETRAYAL_COMMANDS.RESOLVE_TRADE_AGREEMENT,
    BETRAYAL_COMMANDS.LOOT_CORPSE,
    BETRAYAL_COMMANDS.END_TURN,
    BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION,
    BETRAYAL_COMMANDS.HAUNT_ATTACK,
    BETRAYAL_COMMANDS.RESOLVE_MONSTER_DAMAGE,
    BETRAYAL_COMMANDS.RESOLVE_MONSTER_TURN_START,
    BETRAYAL_COMMANDS.ROLL_MONSTER_MOVEMENT_GROUP,
    BETRAYAL_COMMANDS.MOVE_MONSTER_TO_ROOM,
    BETRAYAL_COMMANDS.MONSTER_ATTACK_HERO,
    BETRAYAL_COMMANDS.END_BLOOD_FROM_STONE_MONSTER_TURN,
    BETRAYAL_COMMANDS.PLACE_BLOOD_FROM_STONE_EXTRA_STONE_CHERUBS,
    BETRAYAL_COMMANDS.BREAK_MIRROR_CURSE,
    BETRAYAL_COMMANDS.GIVE_MIRROR_HINT,
    BETRAYAL_COMMANDS.RESOLVE_HELPING_HANDS_ATTACK_REWARD,
    BETRAYAL_COMMANDS.MOVE_HELPING_HANDS_TROLL_HAND,
    BETRAYAL_COMMANDS.HELPING_HANDS_TROLL_HAND_ATTACK,
    BETRAYAL_COMMANDS.END_HELPING_HANDS_MONSTER_TURN,
    BETRAYAL_COMMANDS.LEARN_ABOUT_JACK,
    BETRAYAL_COMMANDS.STUDY_EXORCISM,
    BETRAYAL_COMMANDS.EXORCISE_JACK,
    BETRAYAL_COMMANDS.STUDY_MUMMY_NAME,
    BETRAYAL_COMMANDS.LEARN_MUMMY_BANISHMENT,
    BETRAYAL_COMMANDS.BANISH_MUMMY,
    BETRAYAL_COMMANDS.PICK_UP_MUMMY_GIRL,
    BETRAYAL_COMMANDS.GIVE_GIRL_TO_MUMMY,
    BETRAYAL_COMMANDS.GIVE_OMEN_TO_MUMMY,
    BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD,
    BETRAYAL_COMMANDS.SEARCH_FOR_CURE,
    BETRAYAL_COMMANDS.CURE_THE_DUST,
    BETRAYAL_COMMANDS.REQUEST_SICKNESS_EXCHANGE,
    BETRAYAL_COMMANDS.RESOLVE_SICKNESS_EXCHANGE,
    BETRAYAL_COMMANDS.TAKE_PHOTO,
    BETRAYAL_COMMANDS.SMASH_MAGIC_CAMERA,
    BETRAYAL_COMMANDS.PHANTOM_PHOTOGRAPHER_ATTACK,
    BETRAYAL_COMMANDS.PLAY_PEEKABOO,
    BETRAYAL_COMMANDS.COMPLETE_SCENARIO,
] as const;
export const BETRAYAL_UNDO_ALLOWLIST = [
    BETRAYAL_COMMANDS.SELECT_EXPLORER,
    BETRAYAL_COMMANDS.CONFIRM_EXPLORER,
    BETRAYAL_COMMANDS.PROPOSE_SCENARIO_CARD,
    BETRAYAL_COMMANDS.CONFIRM_SCENARIO_CARD,
    BETRAYAL_COMMANDS.START_SCENARIO,
    BETRAYAL_COMMANDS.MOVE_TO_ROOM,
    BETRAYAL_COMMANDS.EXPLORE_ROOM,
    BETRAYAL_COMMANDS.USE_POSSESSION,
    BETRAYAL_COMMANDS.USE_RABBIT_FOOT,
    BETRAYAL_COMMANDS.USE_ROLL_REROLL_ITEM,
    BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE,
    BETRAYAL_COMMANDS.USE_ROOM_EFFECT,
    BETRAYAL_COMMANDS.TRADE_POSSESSION,
    BETRAYAL_COMMANDS.RESOLVE_TRADE_AGREEMENT,
    BETRAYAL_COMMANDS.LOOT_CORPSE,
    BETRAYAL_COMMANDS.END_TURN,
    BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION,
    BETRAYAL_COMMANDS.HAUNT_ATTACK,
    BETRAYAL_COMMANDS.RESOLVE_MONSTER_DAMAGE,
    BETRAYAL_COMMANDS.RESOLVE_MONSTER_TURN_START,
    BETRAYAL_COMMANDS.ROLL_MONSTER_MOVEMENT_GROUP,
    BETRAYAL_COMMANDS.MOVE_MONSTER_TO_ROOM,
    BETRAYAL_COMMANDS.MONSTER_ATTACK_HERO,
    BETRAYAL_COMMANDS.END_BLOOD_FROM_STONE_MONSTER_TURN,
    BETRAYAL_COMMANDS.PLACE_BLOOD_FROM_STONE_EXTRA_STONE_CHERUBS,
    BETRAYAL_COMMANDS.BREAK_MIRROR_CURSE,
    BETRAYAL_COMMANDS.GIVE_MIRROR_HINT,
    BETRAYAL_COMMANDS.RESOLVE_HELPING_HANDS_ATTACK_REWARD,
    BETRAYAL_COMMANDS.MOVE_HELPING_HANDS_TROLL_HAND,
    BETRAYAL_COMMANDS.HELPING_HANDS_TROLL_HAND_ATTACK,
    BETRAYAL_COMMANDS.END_HELPING_HANDS_MONSTER_TURN,
    BETRAYAL_COMMANDS.LEARN_ABOUT_JACK,
    BETRAYAL_COMMANDS.STUDY_EXORCISM,
    BETRAYAL_COMMANDS.EXORCISE_JACK,
    BETRAYAL_COMMANDS.STUDY_MUMMY_NAME,
    BETRAYAL_COMMANDS.LEARN_MUMMY_BANISHMENT,
    BETRAYAL_COMMANDS.BANISH_MUMMY,
    BETRAYAL_COMMANDS.PICK_UP_MUMMY_GIRL,
    BETRAYAL_COMMANDS.GIVE_GIRL_TO_MUMMY,
    BETRAYAL_COMMANDS.GIVE_OMEN_TO_MUMMY,
    BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD,
    BETRAYAL_COMMANDS.SEARCH_FOR_CURE,
    BETRAYAL_COMMANDS.CURE_THE_DUST,
    BETRAYAL_COMMANDS.REQUEST_SICKNESS_EXCHANGE,
    BETRAYAL_COMMANDS.RESOLVE_SICKNESS_EXCHANGE,
    BETRAYAL_COMMANDS.TAKE_PHOTO,
    BETRAYAL_COMMANDS.SMASH_MAGIC_CAMERA,
    BETRAYAL_COMMANDS.PHANTOM_PHOTOGRAPHER_ATTACK,
    BETRAYAL_COMMANDS.PLAY_PEEKABOO,
    BETRAYAL_COMMANDS.COMPLETE_SCENARIO,
] as const;

const NS = 'game-betrayal';

const i18nSeg = (
    key: string,
    params?: Record<string, string | number>,
    paramI18nKeys?: string[],
    interactiveParams?: Record<string, ActionLogInteractiveParam>,
): ActionLogSegment => ({
    type: 'i18n',
    ns: NS,
    key,
    ...(params ? { params } : {}),
    ...(paramI18nKeys ? { paramI18nKeys } : {}),
    ...(interactiveParams ? { interactiveParams } : {}),
});

const resolveRoomPreviewVisualId = (
    roomId: unknown,
    visualId: unknown,
): string | undefined => {
    if (typeof visualId !== 'string' || !visualId) {
        return undefined;
    }
    if (visualId === 'startTriple') {
        if (roomId === 'entrance-hall') {
            return 'startEntranceHall';
        }
        if (roomId === 'grand-staircase') {
            return 'startGroundFloorStaircase';
        }
    }
    return visualId;
};

const roomNameOf = (core: BetrayalCore, roomId: unknown) => (
    typeof roomId === 'string'
        ? core.rooms.find((room) => room.id === roomId)?.name
        : undefined
);

const roomVisualIdOf = (core: BetrayalCore, roomId: unknown) => {
    if (typeof roomId !== 'string') {
        return undefined;
    }
    const room = core.rooms.find((candidate) => candidate.id === roomId);
    return resolveRoomPreviewVisualId(room?.id, room?.visualId);
};

const explorerRoomIdOf = (core: BetrayalCore, playerId: string): string | undefined => (
    [core.currentExplorer, ...core.otherExplorers]
        .find((explorer) => explorer.playerId === playerId)
        ?.roomId ?? core.currentExplorer.roomId
);

const roomInteractiveParam = (
    roomName: string,
    visualId?: string,
): Record<string, ActionLogInteractiveParam> => ({
    room: {
        text: roomName,
        tooltip: `房间：${roomName}`,
        ...(visualId ? { previewRef: getBetrayalRoomPreviewRef(visualId) } : {}),
    },
});

const possessionInteractiveParam = (
    cardId: string,
    cardName: string,
): ActionLogInteractiveParam => ({
    text: cardName,
    tooltip: `卡牌：${cardName}`,
    previewRef: getBetrayalPossessionPreviewRef(cardId),
});

const eventInteractiveParam = (
    eventName: string,
): ActionLogInteractiveParam => ({
    text: eventName,
    tooltip: `事件牌：${eventName}`,
    previewRef: getBetrayalEventPreviewRef(eventName),
});

const isPreviewableEventTitle = (title: string | undefined): title is string => (
    Boolean(title && typeof EVENT_FRONT_FRAME_BY_TITLE[title] === 'number')
);

const optionalEventInteractiveParams = (
    eventTitle: string | undefined,
    paramKey = 'event',
): Record<string, ActionLogInteractiveParam> | undefined => (
    isPreviewableEventTitle(eventTitle)
        ? { [paramKey]: eventInteractiveParam(eventTitle) }
        : undefined
);

const isPreviewablePossessionId = (cardId: string | undefined, cardName = ''): cardId is string => (
    Boolean(cardId && resolvePossessionAtlasVisual({ id: cardId, name: cardName || cardId, kind: 'item' }))
);

const allKnownCardsOf = (core: BetrayalCore) => [
    ...[core.currentExplorer, ...core.otherExplorers].flatMap((explorer) => explorer.inventory),
    ...(core.scenarioRuntime?.mummy?.mummyCarriedCards ?? []),
    ...(core.possessionOrderByKind?.item ?? []),
    ...(core.possessionOrderByKind?.omen ?? []),
];

const resolveKnownCardName = (core: BetrayalCore, cardId: string): string | undefined => (
    allKnownCardsOf(core).find((card) => card.id === cardId)?.name
);

const resolveSourceInteractiveParams = (
    core: BetrayalCore,
    source: string,
): Record<string, ActionLogInteractiveParam> | undefined => {
    if (isPreviewableEventTitle(source)) {
        return { source: eventInteractiveParam(source) };
    }
    const matchingRoom = core.rooms.find((candidate) => candidate.name === source && candidate.visualId);
    const matchingRoomVisualId = resolveRoomPreviewVisualId(matchingRoom?.id, matchingRoom?.visualId);
    if (matchingRoomVisualId) {
        return { source: roomInteractiveParam(source, matchingRoomVisualId).room };
    }
    const matchingCard = allKnownCardsOf(core).find((card) => card.name === source);
    if (matchingCard && isPreviewablePossessionId(matchingCard.id, matchingCard.name)) {
        return { source: possessionInteractiveParam(matchingCard.id, source) };
    }
    return undefined;
};

const stringArrayValue = (value: unknown): string[] => (
    Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string' && Boolean(item))
        : []
);

const buildCardListInteractive = (
    core: BetrayalCore,
    cardIds: string[],
    paramKey: string,
): {
    label?: string;
    interactive?: Record<string, ActionLogInteractiveParam>;
} => {
    const resolved = cardIds
        .map((id) => ({ id, name: resolveKnownCardName(core, id) }))
        .filter((item): item is { id: string; name: string } => Boolean(item.name));
    if (resolved.length === 0) {
        return {};
    }
    const label = resolved.map((item) => item.name).join('、');
    const interactiveEntries = resolved
        .filter((item) => isPreviewablePossessionId(item.id, item.name))
        .map((item) => [
            item.name === label ? paramKey : item.name,
            possessionInteractiveParam(item.id, item.name),
        ] as const);
    return {
        label,
        interactive: interactiveEntries.length > 0 ? Object.fromEntries(interactiveEntries) : undefined,
    };
};

const buildAttackStealRewardEntry = (
    command: Command,
    state: MatchState<unknown>,
    events: GameEvent[],
    eventType: string,
    detailKey: string,
    fallbackKey: string,
): ActionLogEntry => {
    const rewardEvent = events.find((event) => event.type === eventType);
    const rewardPayload = asRecord(rewardEvent?.payload);
    const cardId = stringValue(rewardPayload?.stolenCardId);
    const cardName = stringValue(rewardPayload?.stolenCardName);
    if (cardId && cardName) {
        return entry(command, state, [i18nSeg(
            detailKey,
            playerParams(command.playerId, { card: cardName }),
            undefined,
            isPreviewablePossessionId(cardId, cardName)
                ? { card: possessionInteractiveParam(cardId, cardName) }
                : undefined,
        )]);
    }
    return entry(command, state, [i18nSeg(fallbackKey, playerParams(command.playerId))]);
};

const numberArrayValue = (value: unknown): number[] => (
    Array.isArray(value)
        ? value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
        : []
);

const formatDiceFaces = (dice: readonly number[], passiveBonus = 0): string => {
    const faces = dice.join(' / ');
    if (!passiveBonus) {
        return faces;
    }
    const signedBonus = passiveBonus > 0 ? `+${passiveBonus}` : String(passiveBonus);
    return `${faces} (${signedBonus})`;
};

const buildHauntRollLogSegment = (
    playerId: string,
    hauntRoll: Record<string, unknown> | null,
): ActionLogSegment | null => {
    if (!hauntRoll) {
        return null;
    }
    const dice = numberArrayValue(hauntRoll.dice);
    const total = numberValue(hauntRoll.total) ?? dice.reduce((sum, pip) => sum + pip, 0);
    const threshold = numberValue(hauntRoll.threshold);
    if (dice.length === 0 || threshold === undefined) {
        return null;
    }
    return i18nSeg(
        hauntRoll.triggered === true ? 'actionLog.hauntRollTriggered' : 'actionLog.hauntRollSafe',
        playerParams(playerId, {
            dice: formatDiceFaces(dice),
            total,
            threshold,
        }),
    );
};

const playerParams = (
    playerId: string,
    params: Record<string, string | number> = {},
): Record<string, string | number> => ({
    playerId,
    ...params,
});

const asRecord = (value: unknown): Record<string, unknown> | null => (
    value && typeof value === 'object' ? value as Record<string, unknown> : null
);

const stringValue = (value: unknown): string | undefined => (
    typeof value === 'string' && value ? value : undefined
);

const numberValue = (value: unknown): number | undefined => (
    typeof value === 'number' && Number.isFinite(value) ? value : undefined
);

const BETRAYAL_TRAIT_LABEL: Record<BetrayalTraitKey, string> = {
    might: '力量',
    speed: '速度',
    knowledge: '知识',
    sanity: '神志',
};

const isBetrayalTraitKey = (value: unknown): value is BetrayalTraitKey => (
    value === 'might' || value === 'speed' || value === 'knowledge' || value === 'sanity'
);

const formatTraitList = (traits: BetrayalTraitKey[]): string => (
    traits.map((trait) => BETRAYAL_TRAIT_LABEL[trait]).join('、')
);

const entry = (
    command: Command,
    state: MatchState<unknown>,
    segments: ActionLogSegment[],
    suffix?: string,
): ActionLogEntry => {
    const timestamp = typeof command.timestamp === 'number' ? command.timestamp : 0;
    const suffixPart = suffix ? `-${suffix}` : '';
    return {
        id: `betrayal-${command.type}-${command.playerId}-${timestamp}${suffixPart}-${state.sys.actionLog.entries.length}`,
        timestamp,
        actorId: command.playerId,
        kind: command.type,
        segments,
    };
};

const eventEntry = (
    command: Command,
    state: MatchState<unknown>,
    event: GameEvent,
    suffix: string,
    segments: ActionLogSegment[],
): ActionLogEntry => {
    const timestamp = typeof event.timestamp === 'number'
        ? event.timestamp
        : typeof command.timestamp === 'number'
            ? command.timestamp
            : 0;
    return {
        id: `betrayal-${event.type}-${command.playerId}-${timestamp}-${suffix}-${state.sys.actionLog.entries.length}`,
        timestamp,
        actorId: command.playerId,
        kind: event.type,
        segments,
    };
};

const isGenericEventDiscoveryTitle = (title: string | undefined): boolean => (
    !title || title === '事件符号' || title === '跳过事件'
);

const buildRoomExploredEventEntries = (
    command: Command,
    state: MatchState<unknown>,
    event: GameEvent,
): ActionLogEntry[] => {
    if (event.type !== 'ROOM_EXPLORED') {
        return [];
    }

    const payload = asRecord(event.payload);
    if (!payload) {
        return [];
    }

    const room = asRecord(payload.room);
    const roomName = stringValue(room?.name);
    const roomVisualId = resolveRoomPreviewVisualId(room?.id ?? payload.roomId, stringValue(room?.visualId));
    const roomParams: Record<string, string | number> = roomName ? { room: roomName } : {};
    const roomInteractive = roomName ? roomInteractiveParam(roomName, roomVisualId) : undefined;
    const discovery = asRecord(payload.discovery);
    const eventTitle = stringValue(discovery?.title) ?? '事件';
    const entries: ActionLogEntry[] = [];

    if (payload.deckKind === 'event') {
        if (!isGenericEventDiscoveryTitle(eventTitle)) {
            entries.push(eventEntry(command, state, event, 'event-trigger', [i18nSeg(
                roomName ? 'actionLog.exploreRoomEvent' : 'actionLog.exploreEvent',
                roomName
                    ? playerParams(command.playerId, { ...roomParams, event: eventTitle })
                    : playerParams(command.playerId, { event: eventTitle }),
                undefined,
                {
                    ...(roomInteractive ?? {}),
                    event: eventInteractiveParam(eventTitle),
                },
            )]));
        }
    }

    const appendGainedCardEntry = (card: Record<string, unknown>, suffix: string, key: string) => {
        const cardId = stringValue(card.id);
        const cardName = stringValue(card.name);
        if (!cardId || !cardName) return;
        entries.push(eventEntry(command, state, event, suffix, [i18nSeg(
            key,
            playerParams(command.playerId, {
                ...roomParams,
                card: cardName,
            }),
            undefined,
            {
                ...(roomInteractive ?? {}),
                card: possessionInteractiveParam(cardId, cardName),
            },
        )]));
    };

    const roomDiscoveryCards = Array.isArray(payload.roomDiscoveryCards)
        ? payload.roomDiscoveryCards.map(asRecord).filter((card): card is Record<string, unknown> => Boolean(card))
        : [];
    roomDiscoveryCards.forEach((card, index) => appendGainedCardEntry(card, `room-reward-${index}`, 'actionLog.exploreRoomCard'));
    const buriedRoomDiscoveryCards = Array.isArray(payload.buriedRoomDiscoveryCards)
        ? payload.buriedRoomDiscoveryCards.map(asRecord).filter((card): card is Record<string, unknown> => Boolean(card))
        : [];
    buriedRoomDiscoveryCards.forEach((card, index) => appendGainedCardEntry(card, `room-buried-${index}`, 'actionLog.exploreRoomCardBuried'));

    const drawnCard = asRecord(payload.drawnCard);
    if (drawnCard && payload.deckKind !== 'event') {
        appendGainedCardEntry(drawnCard, 'drawn-card', 'actionLog.exploreRoomCard');
    }

    const eventRoll = asRecord(payload.eventRoll);
    const rollLabel = stringValue(eventRoll?.rollLabel);
    const total = numberValue(eventRoll?.total);
    const result = stringValue(eventRoll?.label);
    const eventDice = numberArrayValue(eventRoll?.dice);
    const eventPassiveBonus = numberValue(eventRoll?.passiveBonus) ?? 0;
    if (rollLabel && total !== undefined && result) {
        entries.push(eventEntry(command, state, event, 'event-roll-result', [i18nSeg(
            eventDice.length > 0 ? 'actionLog.eventRollResult' : 'actionLog.eventRollResultSummary',
            playerParams(command.playerId, {
                event: eventTitle,
                roll: rollLabel,
                ...(eventDice.length > 0 ? { dice: formatDiceFaces(eventDice, eventPassiveBonus) } : {}),
                total,
                result,
            }),
            undefined,
            optionalEventInteractiveParams(eventTitle),
        )]));
    }

    const hauntRollSegment = buildHauntRollLogSegment(command.playerId, asRecord(payload.hauntRoll));
    if (hauntRollSegment) {
        entries.push(eventEntry(command, state, event, 'haunt-roll', [hauntRollSegment]));
    }

    return entries;
};

const formatDamageRolls = (rolls: number[]): string => rolls.join(' / ');

const buildEventRolledDamageEntries = (
    command: Command,
    state: MatchState<unknown>,
    core: BetrayalCore,
): ActionLogEntry[] => {
    const recentRoll = core.recentRoll;
    const rolledDamageResults = recentRoll?.kind === 'eventRolledDamage'
        ? recentRoll.eventRolledDamageResults ?? []
        : recentRoll?.eventEffectSnapshot?.rolledDamageResults ?? [];
    if (
        !recentRoll
        || (
            recentRoll.kind !== 'eventRolledDamage'
            && recentRoll.kind !== 'eventTraitCheck'
            && recentRoll.kind !== 'eventDiceRoll'
        )
        || rolledDamageResults.length === 0
    ) {
        return [];
    }

    const eventInteractive = optionalEventInteractiveParams(recentRoll.sourceTitle);
    return rolledDamageResults.map((damage, index) => entry(command, state, [i18nSeg(
        damage.damageKind === 'physical'
            ? 'actionLog.eventRolledPhysicalDamageResult'
            : 'actionLog.eventRolledMentalDamageResult',
        playerParams(recentRoll.playerId, {
            event: recentRoll.sourceTitle,
            diceCount: damage.rolls.length,
            damageRolls: formatDamageRolls(damage.rolls),
            damageTotal: damage.total,
            appliedDamage: damage.appliedAmount,
        }),
        undefined,
        eventInteractive,
    )], `event-rolled-damage-${index}`));
};

const buildDamageAllocationEntry = (
    command: Command,
    state: MatchState<unknown>,
    events: GameEvent[],
): ActionLogEntry | null => {
    const damageEvent = events.find((event) => event.type === 'DAMAGE_ALLOCATION_RESOLVED');
    const eventPayload = asRecord(damageEvent?.payload);
    if (!eventPayload) {
        return null;
    }

    const core = state.core as BetrayalCore;
    const damageKind = stringValue(eventPayload.damageKind);
    const key = damageKind === 'physical'
        ? 'actionLog.resolvePhysicalDamageAllocationDetail'
        : damageKind === 'mental'
            ? 'actionLog.resolveMentalDamageAllocationDetail'
            : 'actionLog.resolveGeneralDamageAllocationDetail';
    const traits = Array.isArray(eventPayload.traits)
        ? eventPayload.traits.filter(isBetrayalTraitKey)
        : [];
    const source = stringValue(eventPayload.sourceTitle) ?? '伤害';
    const amount = numberValue(eventPayload.amount) ?? traits.length;
    const playerId = stringValue(eventPayload.playerId) ?? command.playerId;

    return entry(command, state, [i18nSeg(key, playerParams(playerId, {
        source,
        amount,
        traits: formatTraitList(traits),
    }), undefined, resolveSourceInteractiveParams(core, source))]);
};

export function formatBetrayalActionEntry({
    command,
    state,
    events,
    afterEventsRound,
}: {
    command: Command;
    state: MatchState<unknown>;
    events: GameEvent[];
    afterEventsRound?: number;
}): ActionLogEntry | ActionLogEntry[] | null {
    if ((afterEventsRound ?? 0) > 0) {
        return null;
    }

    const core = state.core as BetrayalCore;
    const payload = command.payload as Record<string, unknown>;

    switch (command.type) {
        case BETRAYAL_COMMANDS.SELECT_EXPLORER:
            return entry(command, state, [i18nSeg('actionLog.selectExplorer', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.CONFIRM_EXPLORER:
            return entry(command, state, [i18nSeg('actionLog.confirmExplorer', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.MOVE_TO_ROOM: {
            const room = roomNameOf(core, payload.roomId);
            const roomVisualId = roomVisualIdOf(core, payload.roomId);
            return entry(command, state, [i18nSeg(
                room ? 'actionLog.moveToRoom' : 'actionLog.move',
                room ? playerParams(command.playerId, { room }) : playerParams(command.playerId),
                undefined,
                room ? roomInteractiveParam(room, roomVisualId) : undefined,
            )]);
        }
        case BETRAYAL_COMMANDS.EXPLORE_ROOM: {
            const roomId = typeof payload.roomId === 'string'
                ? payload.roomId
                : explorerRoomIdOf(core, command.playerId);
            const exploredEvent = events.find((event) => event.type === 'ROOM_EXPLORED');
            const exploredRoom = asRecord(asRecord(exploredEvent?.payload)?.room);
            const room = stringValue(exploredRoom?.name) ?? roomNameOf(core, roomId);
            const roomVisualId = resolveRoomPreviewVisualId(
                roomId,
                stringValue(exploredRoom?.visualId) ?? roomVisualIdOf(core, roomId),
            );
            return [
                entry(command, state, [i18nSeg(
                    room ? 'actionLog.exploreRoom' : 'actionLog.explore',
                    room ? playerParams(command.playerId, { room }) : playerParams(command.playerId),
                    undefined,
                    room ? roomInteractiveParam(room, roomVisualId) : undefined,
                )]),
                ...events.flatMap((event) => buildRoomExploredEventEntries(
                    command,
                    state,
                    event,
                )),
            ];
        }
        case BETRAYAL_COMMANDS.USE_POSSESSION: {
            const possessionEvent = events.find((event) => event.type === 'POSSESSION_USED');
            const eventPayload = asRecord(possessionEvent?.payload);
            const cardId = stringValue(eventPayload?.cardId);
            const cardName = stringValue(eventPayload?.cardName);
            if (cardId && cardName) {
                return entry(command, state, [i18nSeg(
                    'actionLog.usePossessionDetail',
                    playerParams(command.playerId, { card: cardName }),
                    undefined,
                    isPreviewablePossessionId(cardId, cardName)
                        ? { card: possessionInteractiveParam(cardId, cardName) }
                        : undefined,
                )]);
            }
            return entry(command, state, [i18nSeg('actionLog.usePossession', playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.USE_RABBIT_FOOT:
        case BETRAYAL_COMMANDS.USE_ROLL_REROLL_ITEM: {
            const rerollEvent = events.find((event) => event.type === 'RABBIT_FOOT_USED');
            const eventPayload = asRecord(rerollEvent?.payload);
            const cardId = stringValue(eventPayload?.cardId);
            const cardName = stringValue(eventPayload?.cardName);
            const newPips = numberArrayValue(eventPayload?.newPips);
            const recentRoll = core.recentRoll;
            if (cardName && recentRoll && recentRoll.dice.length > 0 && newPips.length > 0) {
                const total = recentRoll.dice.reduce((sum, pip) => sum + pip, 0) + recentRoll.passiveBonus;
                return entry(command, state, [i18nSeg(
                    'actionLog.useRerollDetail',
                    playerParams(command.playerId, {
                        card: cardName,
                        newDice: formatDiceFaces(newPips),
                        dice: formatDiceFaces(recentRoll.dice, recentRoll.passiveBonus),
                        total,
                    }),
                    undefined,
                    isPreviewablePossessionId(cardId, cardName)
                        ? { card: possessionInteractiveParam(cardId, cardName) }
                        : undefined,
                )]);
            }
            return entry(command, state, [i18nSeg(
                command.type === BETRAYAL_COMMANDS.USE_RABBIT_FOOT
                    ? 'actionLog.useRabbitFoot'
                    : 'actionLog.useRollRerollItem',
                playerParams(command.playerId),
            )]);
        }
        case BETRAYAL_COMMANDS.ROLL_EVENT: {
            const recentRoll = core.recentRoll;
            const sourceTitle = stringValue(payload.sourceTitle);
            if (
                !recentRoll
                || recentRoll.kind !== 'eventDiceRoll'
                || (sourceTitle && recentRoll.sourceTitle !== sourceTitle)
            ) {
                return null;
            }
            const total = recentRoll.dice.reduce((sum, value) => sum + value, 0)
                + recentRoll.passiveBonus;
            const rollLabel = recentRoll.rollLabel
                || `投 ${recentRoll.dice.length} 颗骰子`;
            return entry(command, state, [i18nSeg(
                recentRoll.dice.length > 0 ? 'actionLog.eventRollResult' : 'actionLog.eventRollResultSummary',
                playerParams(command.playerId, {
                    event: recentRoll.sourceTitle,
                    roll: rollLabel,
                    ...(recentRoll.dice.length > 0
                        ? { dice: formatDiceFaces(recentRoll.dice, recentRoll.passiveBonus) }
                        : {}),
                    total,
                    result: recentRoll.latestLabel,
                }),
                undefined,
                optionalEventInteractiveParams(recentRoll.sourceTitle),
            )]);
        }
        case BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE: {
            const eventChoice = events.find((event) => event.type === 'EVENT_CHOICE_RESOLVED');
            const choicePayload = asRecord(eventChoice?.payload);
            const eventTitle = stringValue(choicePayload?.sourceTitle);
            const eventRoll = asRecord(choicePayload?.eventRoll);
            const rollLabel = stringValue(eventRoll?.rollLabel);
            const total = numberValue(eventRoll?.total);
            const result = stringValue(eventRoll?.label);
            const eventDice = numberArrayValue(eventRoll?.dice);
            const passiveBonus = numberValue(eventRoll?.passiveBonus) ?? 0;
            const entries: ActionLogEntry[] = [
                entry(
                    command,
                    state,
                    [i18nSeg(
                        eventTitle ? 'actionLog.resolveEventChoiceDetail' : 'actionLog.resolveEventChoice',
                        eventTitle
                            ? playerParams(command.playerId, { event: eventTitle })
                            : playerParams(command.playerId),
                        undefined,
                        optionalEventInteractiveParams(eventTitle),
                    )],
                ),
            ];
            if (eventTitle && rollLabel && total !== undefined && result) {
                entries.push(eventEntry(command, state, eventChoice!, 'choice-roll-result', [i18nSeg(
                    eventDice.length > 0 ? 'actionLog.eventRollResult' : 'actionLog.eventRollResultSummary',
                    playerParams(command.playerId, {
                        event: eventTitle,
                        roll: rollLabel,
                        ...(eventDice.length > 0 ? { dice: formatDiceFaces(eventDice, passiveBonus) } : {}),
                        total,
                        result,
                    }),
                    undefined,
                    optionalEventInteractiveParams(eventTitle),
                )]));
            }
            const hauntRollSegment = buildHauntRollLogSegment(command.playerId, asRecord(choicePayload?.hauntRoll));
            if (hauntRollSegment && eventChoice) {
                entries.push(eventEntry(command, state, eventChoice, 'choice-haunt-roll', [hauntRollSegment]));
            }
            return entries.length === 1 ? entries[0] : entries;
        }
        case BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL: {
            const finalizedEvent = events.find((event) => event.type === 'EVENT_ROLL_FINALIZED');
            const finalizedPayload = asRecord(finalizedEvent?.payload);
            const damageEntries = buildEventRolledDamageEntries(command, state, core);
            const hauntRollSegment = buildHauntRollLogSegment(command.playerId, asRecord(finalizedPayload?.hauntRoll));
            const allEntries = [
                ...damageEntries,
                ...(hauntRollSegment && finalizedEvent
                    ? [eventEntry(command, state, finalizedEvent, 'finalized-haunt-roll', [hauntRollSegment])]
                    : []),
            ];
            return allEntries.length > 0 ? allEntries : null;
        }
        case BETRAYAL_COMMANDS.ACKNOWLEDGE_CARD_RESOLUTION:
        case BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL:
            return null;
        case BETRAYAL_COMMANDS.USE_ROOM_EFFECT: {
            const actorRoomId = explorerRoomIdOf(core, command.playerId);
            const room = roomNameOf(core, actorRoomId);
            return entry(command, state, [i18nSeg(
                room ? 'actionLog.useRoomEffectAt' : 'actionLog.useRoomEffect',
                room ? playerParams(command.playerId, { room }) : playerParams(command.playerId),
                undefined,
                room ? roomInteractiveParam(room, roomVisualIdOf(core, actorRoomId)) : undefined,
            )]);
        }
        case BETRAYAL_COMMANDS.TRADE_POSSESSION: {
            const tradeEvent = events.find((event) => event.type === 'POSSESSION_TRADE_REQUESTED');
            const tradePayload = asRecord(tradeEvent?.payload);
            const targetPlayerId = stringValue(tradePayload?.targetPlayerId)
                ?? (typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '?');
            const giveCardIds = stringArrayValue(tradePayload?.cardIds);
            const takeCardIds = stringArrayValue(tradePayload?.targetCardIds);
            const give = buildCardListInteractive(core, giveCardIds, 'giveCards');
            const take = buildCardListInteractive(core, takeCardIds, 'takeCards');
            if (give.label && take.label) {
                return entry(command, state, [i18nSeg(
                    'actionLog.tradeRequestExchange',
                    playerParams(command.playerId, {
                        targetPlayerId,
                        giveCards: give.label,
                        takeCards: take.label,
                    }),
                    undefined,
                    { ...(give.interactive ?? {}), ...(take.interactive ?? {}) },
                )]);
            }
            if (give.label) {
                return entry(command, state, [i18nSeg(
                    'actionLog.tradeRequestCard',
                    playerParams(command.playerId, { targetPlayerId, giveCards: give.label }),
                    undefined,
                    give.interactive,
                )]);
            }
            if (take.label) {
                return entry(command, state, [i18nSeg(
                    'actionLog.tradeRequestForTargetCard',
                    playerParams(command.playerId, { targetPlayerId, takeCards: take.label }),
                    undefined,
                    take.interactive,
                )]);
            }
            return entry(command, state, [i18nSeg('actionLog.tradeRequest', playerParams(command.playerId, {
                targetPlayerId,
            }))]);
        }
        case BETRAYAL_COMMANDS.RESOLVE_TRADE_AGREEMENT: {
            if (payload.accept === false) {
                return entry(command, state, [i18nSeg('actionLog.declineTrade', playerParams(command.playerId))]);
            }
            const tradedEvent = events.find((event) => event.type === 'POSSESSION_TRADED');
            const tradedPayload = asRecord(tradedEvent?.payload);
            const requesterPlayerId = stringValue(tradedPayload?.playerId);
            const giveCardIds = stringArrayValue(tradedPayload?.cardIds);
            const takeCardIds = stringArrayValue(tradedPayload?.targetCardIds);
            if (requesterPlayerId && (giveCardIds.length > 0 || takeCardIds.length > 0)) {
                const give = buildCardListInteractive(core, giveCardIds, giveCardIds.length > 0 && takeCardIds.length > 0 ? 'giveCards' : 'cards');
                const take = buildCardListInteractive(core, takeCardIds, giveCardIds.length > 0 && takeCardIds.length > 0 ? 'takeCards' : 'cards');
                if (give.label && take.label) {
                    return entry(command, state, [i18nSeg(
                        'actionLog.acceptTradeExchangeDetail',
                        playerParams(command.playerId, {
                            targetPlayerId: requesterPlayerId,
                            giveCards: give.label,
                            takeCards: take.label,
                        }),
                        undefined,
                        { ...(give.interactive ?? {}), ...(take.interactive ?? {}) },
                    )]);
                }
                const singleSide = give.label ? give : take;
                if (singleSide.label) {
                    return entry(command, state, [i18nSeg(
                        'actionLog.acceptTradeDetail',
                        playerParams(command.playerId, {
                            targetPlayerId: requesterPlayerId,
                            cards: singleSide.label,
                        }),
                        undefined,
                        singleSide.interactive,
                    )]);
                }
            }
            return entry(command, state, [i18nSeg('actionLog.acceptTrade', playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.LOOT_CORPSE: {
            const lootEvent = events.find((event) => event.type === 'CORPSE_LOOTED');
            const lootPayload = asRecord(lootEvent?.payload);
            const sourcePlayerId = stringValue(lootPayload?.sourcePlayerId);
            const cardId = stringValue(lootPayload?.cardId);
            const cardName = cardId ? resolveKnownCardName(core, cardId) : undefined;
            if (sourcePlayerId && cardId && cardName) {
                return entry(command, state, [i18nSeg(
                    'actionLog.lootCorpseDetail',
                    playerParams(command.playerId, {
                        targetPlayerId: sourcePlayerId,
                        card: cardName,
                    }),
                    undefined,
                    isPreviewablePossessionId(cardId, cardName)
                        ? { card: possessionInteractiveParam(cardId, cardName) }
                        : undefined,
                )]);
            }
            return entry(command, state, [i18nSeg('actionLog.lootCorpse', playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.END_TURN:
            return entry(command, state, [i18nSeg('actionLog.endTurn', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.ACKNOWLEDGE_TURN_END_ROLL:
            return null;
        case BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION:
            return buildDamageAllocationEntry(command, state, events)
                ?? entry(command, state, [i18nSeg('actionLog.resolveDamageAllocation', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.HAUNT_ATTACK: {
            const attackEvent = events.find((event) => event.type === 'HAUNT_ATTACK_RESOLVED');
            const attackPayload = asRecord(attackEvent?.payload);
            const attackRoll = asRecord(attackPayload?.attackRoll);
            const attackDice = numberArrayValue(attackRoll?.dice);
            const attackBonus = numberValue(attackRoll?.passiveBonus) ?? 0;
            const attackerRoll = numberValue(attackPayload?.attackerRoll);
            const defenderRoll = numberValue(attackPayload?.defenderRoll);
            if (attackDice.length > 0 && attackerRoll !== undefined && defenderRoll !== undefined) {
                const weaponCardId = stringValue(attackPayload?.weaponCardId);
                const weaponName = stringValue(attackPayload?.weaponName);
                if (weaponName) {
                    return entry(command, state, [i18nSeg(
                        'actionLog.hauntAttackWithWeaponDetail',
                        playerParams(command.playerId, {
                            weapon: weaponName,
                            dice: formatDiceFaces(attackDice, attackBonus),
                            attackerRoll,
                            defenderRoll,
                        }),
                        undefined,
                        isPreviewablePossessionId(weaponCardId, weaponName)
                            ? { weapon: possessionInteractiveParam(weaponCardId, weaponName) }
                            : undefined,
                    )]);
                }
                return entry(command, state, [i18nSeg(
                    'actionLog.hauntAttackDetail',
                    playerParams(command.playerId, {
                        dice: formatDiceFaces(attackDice, attackBonus),
                        attackerRoll,
                        defenderRoll,
                    }),
                )]);
            }
            const key = payload.target === 'traitor'
                ? 'actionLog.attackTraitor'
                : payload.target === 'jack-spirit'
                    ? 'actionLog.attackJackSpirit'
                    : payload.target === 'troll-hand'
                        ? 'actionLog.attackTrollHand'
                    : 'actionLog.attackHero';
            return entry(command, state, [i18nSeg(key, playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.RESOLVE_MONSTER_DAMAGE:
            return entry(command, state, [i18nSeg('actionLog.resolveMonsterDamage', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.RESOLVE_MONSTER_TURN_START:
            return entry(command, state, [i18nSeg('actionLog.resolveMonsterTurnStart', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.ROLL_MONSTER_MOVEMENT_GROUP: {
            const rollEvent = events.find((event) => event.type === 'MONSTER_MOVEMENT_GROUP_ROLLED');
            const rollResult = asRecord(asRecord(rollEvent?.payload)?.result);
            const monsterName = stringValue(rollResult?.monsterName);
            const dice = numberArrayValue(rollResult?.dice);
            const moveAllowance = numberValue(rollResult?.moveAllowance);
            if (monsterName && dice.length > 0 && moveAllowance !== undefined) {
                return entry(command, state, [i18nSeg(
                    'actionLog.rollMonsterMovementGroupDetail',
                    playerParams(command.playerId, {
                        monster: monsterName,
                        dice: formatDiceFaces(dice),
                        moveAllowance,
                    }),
                )]);
            }
            return entry(command, state, [i18nSeg('actionLog.rollMonsterMovementGroup', playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.MOVE_MONSTER_TO_ROOM:
            return entry(command, state, [i18nSeg('actionLog.moveMonster', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.MONSTER_ATTACK_HERO: {
            const monsterAttackEvent = events.find((event) => event.type === 'MONSTER_ATTACK_HERO_RESOLVED');
            const attackPayload = asRecord(monsterAttackEvent?.payload);
            const monsterName = stringValue(attackPayload?.monsterName);
            const dice = numberArrayValue(attackPayload?.dice);
            const monsterRoll = numberValue(attackPayload?.monsterRoll);
            const heroRoll = numberValue(attackPayload?.heroRoll);
            if (monsterName && dice.length > 0 && monsterRoll !== undefined && heroRoll !== undefined) {
                return entry(command, state, [i18nSeg(
                    'actionLog.monsterAttackHeroDetail',
                    playerParams(command.playerId, {
                        monster: monsterName,
                        dice: formatDiceFaces(dice),
                        monsterRoll,
                        heroRoll,
                    }),
                )]);
            }
            return entry(command, state, [i18nSeg('actionLog.monsterAttackHero', playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.PLAY_PEEKABOO:
            return entry(command, state, [i18nSeg('actionLog.playPeekaboo', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.END_BLOOD_FROM_STONE_MONSTER_TURN:
            return entry(command, state, [i18nSeg('actionLog.endBloodFromStoneMonsterTurn', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.PLACE_BLOOD_FROM_STONE_EXTRA_STONE_CHERUBS:
            return entry(command, state, [i18nSeg('actionLog.placeBloodFromStoneExtraStoneCherubs', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.MOVE_HELPING_HANDS_TROLL_HAND:
            return entry(command, state, [i18nSeg('actionLog.moveTrollHand', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.HELPING_HANDS_TROLL_HAND_ATTACK:
            return entry(command, state, [i18nSeg(
                payload.combined === true
                    ? 'actionLog.trollHandCombinedAttack'
                    : 'actionLog.trollHandAttack',
                playerParams(command.playerId),
            )]);
        case BETRAYAL_COMMANDS.RESOLVE_HELPING_HANDS_ATTACK_REWARD:
            return payload.choice === 'steal'
                ? buildAttackStealRewardEntry(
                    command,
                    state,
                    events,
                    'HELPING_HANDS_ATTACK_REWARD_RESOLVED',
                    'actionLog.resolveTrollHandAttackRewardStealDetail',
                    'actionLog.resolveTrollHandAttackRewardSteal',
                )
                : entry(command, state, [i18nSeg('actionLog.resolveTrollHandAttackRewardDamage', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.END_HELPING_HANDS_MONSTER_TURN:
            return entry(command, state, [i18nSeg('actionLog.endTrollHandMonsterTurn', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.LEARN_ABOUT_JACK:
            return entry(command, state, [i18nSeg('actionLog.learnAboutJack', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.STUDY_EXORCISM:
            return entry(command, state, [i18nSeg('actionLog.studyExorcism', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.EXORCISE_JACK:
            return entry(command, state, [i18nSeg('actionLog.exorciseJack', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.STUDY_MUMMY_NAME:
            return entry(command, state, [i18nSeg('actionLog.studyMummyName', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.LEARN_MUMMY_BANISHMENT:
            return entry(command, state, [i18nSeg('actionLog.learnMummyBanishment', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.BANISH_MUMMY:
            return entry(command, state, [i18nSeg('actionLog.banishMummy', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD:
            return payload.choice === 'steal'
                ? buildAttackStealRewardEntry(
                    command,
                    state,
                    events,
                    'MUMMY_ATTACK_REWARD_RESOLVED',
                    'actionLog.resolveMummyAttackRewardStealDetail',
                    'actionLog.resolveMummyAttackRewardSteal',
                )
                : entry(command, state, [i18nSeg('actionLog.resolveMummyAttackRewardDamage', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.PICK_UP_MUMMY_GIRL:
            return entry(command, state, [i18nSeg('actionLog.pickUpMummyGirl', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.GIVE_GIRL_TO_MUMMY:
            return entry(command, state, [i18nSeg('actionLog.giveGirlToMummy', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.GIVE_OMEN_TO_MUMMY: {
            const omenEvent = events.find((event) => event.type === 'MUMMY_OMEN_GIVEN');
            const omenPayload = asRecord(omenEvent?.payload);
            const cardId = stringValue(omenPayload?.cardId) ?? stringValue(payload.cardId);
            const cardName = stringValue(omenPayload?.cardName)
                ?? (cardId ? resolveKnownCardName(core, cardId) : undefined);
            if (cardId && cardName) {
                return entry(command, state, [i18nSeg(
                    'actionLog.giveOmenToMummyDetail',
                    playerParams(command.playerId, { card: cardName }),
                    undefined,
                    isPreviewablePossessionId(cardId, cardName)
                        ? { card: possessionInteractiveParam(cardId, cardName) }
                        : undefined,
                )]);
            }
            return entry(command, state, [i18nSeg('actionLog.giveOmenToMummy', playerParams(command.playerId))]);
        }
        case BETRAYAL_COMMANDS.SEARCH_FOR_CURE:
            return entry(command, state, [i18nSeg('actionLog.searchForCure', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.CURE_THE_DUST:
            return entry(command, state, [i18nSeg('actionLog.cureTheDust', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.REQUEST_SICKNESS_EXCHANGE:
            return entry(command, state, [i18nSeg('actionLog.requestSicknessExchange', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.RESOLVE_SICKNESS_EXCHANGE:
            return entry(command, state, [i18nSeg(
                payload.accept === false
                    ? 'actionLog.declineSicknessExchange'
                    : 'actionLog.acceptSicknessExchange',
                playerParams(command.playerId),
            )]);
        case BETRAYAL_COMMANDS.TAKE_PHOTO:
            return entry(command, state, [i18nSeg(
                'actionLog.takePhoto',
                playerParams(command.playerId, { card: 'actionLog.cameraCardName' }),
                ['card'],
                { card: possessionInteractiveParam('camera', '魔法相机') },
            )]);
        case BETRAYAL_COMMANDS.SMASH_MAGIC_CAMERA:
            return entry(command, state, [i18nSeg(
                'actionLog.smashMagicCamera',
                playerParams(command.playerId, { card: 'actionLog.cameraCardName' }),
                ['card'],
                { card: possessionInteractiveParam('camera', '魔法相机') },
            )]);
        case BETRAYAL_COMMANDS.PHANTOM_PHOTOGRAPHER_ATTACK:
            return entry(command, state, [i18nSeg('actionLog.phantomPhotographerAttack', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.GIVE_MIRROR_HINT:
            return entry(command, state, [i18nSeg('actionLog.giveMirrorHint', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.BREAK_MIRROR_CURSE:
            return entry(command, state, [i18nSeg('actionLog.breakMirrorCurse', playerParams(command.playerId))]);
        case BETRAYAL_COMMANDS.CONFIRM_HAUNT_SETUP_ENTRY:
            return null;
        case BETRAYAL_COMMANDS.COMPLETE_SCENARIO:
            return entry(command, state, [i18nSeg('actionLog.completeScenario', playerParams(command.playerId))]);
        default:
            return null;
    }
}
