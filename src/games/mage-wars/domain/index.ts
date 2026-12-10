import type { DomainCore, PlayerId, RandomFn } from '../../../engine/types';
import {
    MAGE_WARS_GAME_ID,
    type MageId,
    type ArenaZoneId,
} from './ids';
import {
    getFormalArenaZonesFromConfig,
    getFormalStartingZoneIdFromConfig,
    getPresetMageSetupFromConfig,
} from '../data/configPackage';
import { executeCommand } from './execute';
import { resolveMageWarsCreatureActionActor } from './creatureAction';
import { MAGE_WARS_EVENTS } from './events';
import { reduceEvent } from './reducer';
import { validateCommand } from './validate';
import { migrateMageWarsLegacyHiddenIds } from './legacyHiddenIdMigration';
import type { MageWarsCore, MageWarsCommand, MageWarsEvent, MageWarsPlayerState } from './types';
import { discoverMageWarsTimingOpportunities } from './timingOpportunities';
import {
    resolveMageWarsSelectedMageIdForSeat,
    resolveMageWarsSpellbookEntriesForSeat,
} from '../roomSetup';
import {
    getMageWarsSpellbookCardCount,
    type MageWarsPlayerSpellbookEntry,
} from './spellbook';

function normalizePlayerIds(playerIds: PlayerId[]): PlayerId[] {
    return playerIds.length >= 2 ? playerIds.slice(0, 2) : ['0', '1'];
}

function createPlayerState(
    playerId: PlayerId,
    mageId: MageId,
    mageZoneId: ArenaZoneId,
    spellbookEntries: readonly MageWarsPlayerSpellbookEntry[],
): MageWarsPlayerState {
    const setup = getPresetMageSetupFromConfig(mageId);

    return {
        id: playerId,
        mageId,
        life: setup.startingLife,
        damage: 0,
        mana: setup.startingMana,
        channeling: setup.channeling,
        baseMeleeDice: setup.baseMeleeDice,
        actionReady: true,
        quickcastReady: true,
        guarding: false,
        statusTokens: {},
        mageZoneId,
        spellbookCount: getMageWarsSpellbookCardCount(spellbookEntries),
        spellbookEntries,
        preparedSpellSlots: 0,
        preparedSpellCardIds: [],
        discardSpellCardIds: [],
        defeatedLivingCreatureCardIds: [],
    };
}

function createFormalArena(playerIds: PlayerId[]) {
    const startingZoneByPlayerId = new Map(
        playerIds.map((playerId, index) => [playerId, getFormalStartingZoneIdFromConfig(index)] as const),
    );

    return getFormalArenaZonesFromConfig().map(({ zoneId, rowIndex, colIndex }) => ({
        id: zoneId,
        row: rowIndex,
        col: colIndex,
        occupantIds: playerIds.filter((playerId) => startingZoneByPlayerId.get(playerId) === zoneId),
        objectIds: [],
        conjurationIds: [],
    }));
}

function resolveStartingZoneId(seatIndex: number): ArenaZoneId {
    return getFormalStartingZoneIdFromConfig(seatIndex);
}

function createMageWarsPlayerView(core: MageWarsCore, playerId: PlayerId): Partial<MageWarsCore> {
        return {
            players: Object.fromEntries(Object.entries(core.players).map(([id, player]) => [id,
                id === playerId ? player : { ...player, preparedSpellCardIds: [] },
            ])) as MageWarsCore['players'],
            objects: Object.fromEntries(Object.entries(core.objects).map(([objectId, object]) => {
                if (object.ownerId !== playerId && object.kind === 'enchantment' && object.revealed === false) {
                    return [objectId, {
                        id: object.id, kind: object.kind, ownerId: object.ownerId,
                        sourceSpellCardId: 0, sourceObjectId: '', name: '', zoneId: object.zoneId,
                        life: object.life, damage: object.damage, armor: object.armor,
                        actionReady: false, guarding: false, statusTokens: {}, revealed: false,
                        anchoredToObjectId: object.anchoredToObjectId,
                        anchoredToPlayerId: object.anchoredToPlayerId,
                        anchoredToZoneId: object.anchoredToZoneId,
                    }];
                }
                if (object.ownerId === playerId || object.preparedSpellCardId === undefined) {
                    return [objectId, object];
            }
            const { preparedSpellCardId: _hiddenPreparedSpellCardId, ...visibleObject } = object;
                return [objectId, { ...visibleObject, preparedSpellCount: object.preparedSpellCount ?? 1 }];
            })),
            walls: core.walls,
        };
}

export const MageWarsDomain: DomainCore<MageWarsCore, MageWarsCommand, MageWarsEvent> = {
    gameId: MAGE_WARS_GAME_ID,
    normalizeRuntimeState: migrateMageWarsLegacyHiddenIds,

    setup: (playerIds: PlayerId[], _random: RandomFn, setupData?: unknown): MageWarsCore => {
        const normalizedPlayerIds = normalizePlayerIds(playerIds);
        const players = Object.fromEntries(
            normalizedPlayerIds.map((playerId, index) => {
                const mageId = resolveMageWarsSelectedMageIdForSeat(setupData, index);
                const spellbookEntries = resolveMageWarsSpellbookEntriesForSeat(setupData, index, mageId);
                return [
                    playerId,
                    createPlayerState(playerId, mageId, resolveStartingZoneId(index), spellbookEntries),
                ];
            }),
        ) as Record<PlayerId, MageWarsPlayerState>;

        return {
            playerOrder: normalizedPlayerIds,
            currentPlayerId: normalizedPlayerIds[0],
            nextObjectSequence: 1,
            phaseReadyPlayerIds: [],
            turnNumber: 1,
            players,
            objects: {},
            walls: {},
            arena: createFormalArena(normalizedPlayerIds),
            foundationStatus: {
                intakeComplete: true,
                openDesignArtifact: true,
                spellFxRequired: true,
                spellFxDriver: 'domain-events',
            },
            gameResult: undefined,
        };
    },

    validate: validateCommand,
    execute: (state, command, random) => {
        const events = executeCommand(state, command, random);
        if (state.sys.phase !== 'creatureAction' || state.core.activeCreatureAction) return events;
        const actor = resolveMageWarsCreatureActionActor(state.core, command, events);
        return actor ? [{
            type: MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED,
            payload: { ...actor, deferredStatusTokenCounts: {} },
            sourceCommandType: command.type,
            timestamp: command.timestamp ?? 0,
        }, ...events] : events;
    },
    reduce: reduceEvent,
    discoverTimingOpportunities: discoverMageWarsTimingOpportunities,
    playerView: createMageWarsPlayerView,
    spectatorView: (core) => createMageWarsPlayerView(core, ''),
    isGameOver: (core) => {
        if (core.gameResult) return core.gameResult;
        const defeated = core.playerOrder.filter((playerId) => {
            const player = core.players[playerId];
            return player && player.damage >= player.life;
        });
        if (defeated.length === 0) return undefined;
        if (defeated.length > 1) return { draw: true };
        return { winner: core.playerOrder.find((playerId) => playerId !== defeated[0]) };
    },
};

export type {
    MageWarsCommand,
    MageWarsArenaObjectState,
    MageWarsCore,
    MageWarsEvent,
    MageWarsPlayerState,
    MageWarsSpellCasterRef,
} from './types';

export {
    MAGE_WARS_COMMANDS,
    MAGE_WARS_EVENTS,
} from './types';

export {
    MAGE_WARS_MAX_PREPARED_SPELLS,
} from './constants';
