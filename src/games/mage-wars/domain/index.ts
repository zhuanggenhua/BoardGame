import { createMageWarsRevealWindowEvent } from './enchantmentRevealWindow';
import { resumeUpkeep } from './flowHooks';
import { collectMageGifts } from './standardMageChoices';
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
import { battleFuryEvent, executeCommand, resumeStrikes } from './execute';
import { resolveMageWarsCreatureActionActor } from './creatureAction';
import { MAGE_WARS_COMMANDS } from './commands';
import { MAGE_WARS_EVENTS } from './events';
import { getMageWarsObjectAttackProfile, resolveMageWarsObjectEffectiveLife } from './spellRules';
import { reduceEvent } from './reducer';
import { validateCommand } from './validate';
import { migrateMageWarsLegacyHiddenIds } from './legacyHiddenIdMigration';
import type { MageWarsCore, MageWarsCommand, MageWarsEvent, MageWarsPlayerState } from './types';
import { discoverMageWarsTimingOpportunities, trapOrderEvents } from './timingOpportunities';
import {
    mageWarsSetupProblem,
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
                id === playerId ? player : { ...player, spellbookEntries: [], preparedSpellCardIds: [] },
            ])) as MageWarsCore['players'],
            objects: Object.fromEntries(Object.entries(core.objects).map(([objectId, object]) => {
                if (object.ownerId !== playerId && !(playerId != null && object.inspectedBy === playerId)
                    && object.kind === 'enchantment' && object.revealed === false) {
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
                if (object.ownerId === playerId
                    || (object.preparedSpellCardId === undefined && object.boundSpellCardId === undefined)) {
                    return [objectId, object];
                }
                const { preparedSpellCardId, boundSpellCardId, ...visible } = object;
                return [objectId, {
                    ...visible,
                    ...(preparedSpellCardId === undefined ? {} : { preparedSpellCount: object.preparedSpellCount ?? 1 }),
                    ...(object.boundSpellLastCastRound === undefined ? {} : { boundSpellCardId }),
                }];
            })),
            walls: core.walls,
        };
}

export const MageWarsDomain: DomainCore<MageWarsCore, MageWarsCommand, MageWarsEvent> = {
    gameId: MAGE_WARS_GAME_ID,
    normalizeRuntimeState: migrateMageWarsLegacyHiddenIds,

    setup: (playerIds: PlayerId[], _random: RandomFn, setupData?: unknown): MageWarsCore => {
        const problem = mageWarsSetupProblem(setupData);
        if (problem) throw new Error('Mage Wars seat ' + problem.seat + ' ' + problem.reason);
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
        // 可选展示发生在激活后。隐藏移动意图，双方均跳过时才沿用原选择。
        if (state.sys.phase === 'creatureAction' && !state.core.activeCreatureAction
            && (command.type === MAGE_WARS_COMMANDS.MOVE_MAGE || command.type === MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT)) {
            const playerId = command.playerId;
            const objectId = command.type === MAGE_WARS_COMMANDS.MOVE_ARENA_OBJECT ? command.payload.objectId : undefined;
            const meta = { timestamp: command.timestamp ?? 0, sourceCommandType: MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED };
            const window = createMageWarsRevealWindowEvent(state, {
                continuation: { kind: 'activation', command, ...meta }, passedObjectIds: [],
                objectIds: objectId ? [objectId] : [], playerIds: objectId ? [] : [playerId],
                zoneIds: [objectId ? state.core.objects[objectId].zoneId : state.core.players[playerId].mageZoneId],
            });
            if (window) return [{
                type: MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED, ...meta,
                payload: { playerId, objectId, deferredStatusTokenCounts: {} },
            }, window];
        }
        const events = executeCommand(state, command, random);
        if (state.sys.phase !== 'creatureAction') return events;
        // 战斗怒火看宣告的下一次近战，闪避和未造成伤害仍算一次。
        const objectAttack = command.type === MAGE_WARS_COMMANDS.DECLARE_OBJECT_ATTACK ? command.payload : undefined;
        const weapon = command.type === MAGE_WARS_COMMANDS.DECLARE_EQUIPMENT_ATTACK ? command.payload : undefined;
        const sourceId = objectAttack?.attackerObjectId ?? weapon?.equipmentObjectId;
        const profile = sourceId ? getMageWarsObjectAttackProfile(state.core.objects[sourceId],
            (objectAttack ?? weapon)!.attackProfileId) : undefined;
        if (command.type === MAGE_WARS_COMMANDS.DECLARE_ATTACK || profile?.rangeKind === 'melee') {
            const host = objectAttack ? state.core.objects[objectAttack.attackerObjectId] : state.core.players[command.playerId];
            const fury = battleFuryEvent(state.core, host, false, command.type, command.timestamp ?? 0);
            if (fury) events.unshift(fury);
        }
        if (state.core.activeCreatureAction) return events;
        const actor = resolveMageWarsCreatureActionActor(state.core, command, events);
        const attack = objectAttack;
        const sweep = attack && profile?.sweeping
            ? { attackerObjectId:attack.attackerObjectId, attackProfileId:attack.attackProfileId,
                firstTargetId:attack.targetObjectId ?? attack.targetPlayerId! } : undefined;
        return actor ? [{
            type: MAGE_WARS_EVENTS.CREATURE_ACTION_STARTED,
            payload: { ...actor, ...(sweep ? { sweep } : {}), deferredStatusTokenCounts: {} },
            sourceCommandType: command.type,
            timestamp: command.timestamp ?? 0,
        }, ...events] : events;
    },
    reduce: reduceEvent,
    // 横扫在第一击的防御、屏障、死亡与反击全部结算后重新选取目标。
    afterEventsIdle: (state,command,random) => {
        if (state.sys.interaction.current || state.sys.interaction.queue?.length
            || state.sys.responseWindow?.current || state.core.gameResult) return [];
        const { sweep, pendingFury } = state.core.activeCreatureAction ?? {};
        const source = { timestamp:command.timestamp ?? 0, sourceCommandType:command.type };
        // 失去生命加成或多项伤害合计致死也必须处理。在本阶段待结算效果结束前不宣布胜者。
        const dead = state.core.playerOrder.filter(id => {
            const mage = state.core.players[id];
            return !mage.defeated && mage.damage >= resolveMageWarsObjectEffectiveLife(state.core, mage);
        });
        if (dead.length) return dead.map(defeatedPlayerId => ({
            ...source, type: MAGE_WARS_EVENTS.MAGE_DEFEATED,
            payload: { defeatedPlayerId, winnerId: state.core.playerOrder.find(id=>id!==defeatedPlayerId)! },
        }));
        const traps = state.core.pendingTraps?.[0];
        if (traps) return [{ ...source, type:MAGE_WARS_EVENTS.TRAP_SELECTED,
            payload:{ ...traps,selected:traps.sources[0] } }];
        if (state.core.pendingUpkeep) return resumeUpkeep(state.core, command.type, source.timestamp, random);
        // 移动途中的墙与进区陷阱先结算，使用最终落点开启行动后的展示窗口。
        if (state.core.activeCreatureAction?.moving) {
            const {playerId, objectId} = state.core.activeCreatureAction;
            const zone = objectId ? state.core.objects[objectId]?.zoneId : state.core.players[playerId].mageZoneId;
            const window = zone && !state.core.players[playerId].defeated && createMageWarsRevealWindowEvent(state, {
                continuation: { kind: 'after-move', ...source }, passedObjectIds: [],
                objectIds: objectId ? [objectId] : [], playerIds: objectId ? [] : [playerId], zoneIds: [zone],
            });
            return [{type: MAGE_WARS_EVENTS.MOVE_COMPLETED, payload: {playerId, objectId}, ...source}, ...(window ? [window] : [])];
        }
        const strike = state.core.activeCreatureAction?.strike;
        if (strike) return resumeStrikes(state, strike, source.sourceCommandType, source.timestamp, random);
        if (sweep) return [{ type:MAGE_WARS_EVENTS.SWEEP_AVAILABLE, payload:sweep, ...source }];
        if (pendingFury) return [{ type:MAGE_WARS_EVENTS.BATTLE_FURY_AVAILABLE, payload:pendingFury, ...source }];
        const living = state.core.playerOrder.filter(id => !state.core.players[id].defeated);
        if (living.length < 2) return [{ ...source, type: MAGE_WARS_EVENTS.MATCH_FINISHED,
            payload: living.length ? { winner: living[0] } : { draw: true } }];
        return [];
    },
    afterEventReduced: (state, event, _random, previous) => [
        ...collectMageGifts(state.core,event,previous.core), ...trapOrderEvents(state.core,event),
    ],
    discoverTimingOpportunities: discoverMageWarsTimingOpportunities,
    playerView: createMageWarsPlayerView,
    spectatorView: (core) => createMageWarsPlayerView(core, ''),
    isGameOver: core => {
        if (core.gameResult) return core.gameResult;
        // 已提交死亡事件的对局等待阶段结束。独立状态查询也要识别移除生命加成造成的死亡。
        const players = Object.values(core.players);
        if (core.pendingUpkeep || core.pendingTraps?.length || core.activeCreatureAction || players.some(p=>p.defeated)) return undefined;
        const survivors = players.filter(p=>p.damage < resolveMageWarsObjectEffectiveLife(core,p));
        if (survivors.length === players.length) return undefined;
        return survivors.length ? {winner:survivors[0].id} : {draw:true};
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
