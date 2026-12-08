import {
    describe,
    expect,
    it,
} from 'vitest';
import enLocale from '../../../../public/locales/en/game-betrayal.json';
import zhCNLocale from '../../../../public/locales/zh-CN/game-betrayal.json';
import {
    createInitialSystemState,
    createSeededRandom,
    executePipeline,
} from '../../../engine/pipeline';
import { buildActionLogRows } from '../../../components/game/utils/actionLogFormat';
import {
    setUndoAiSeatIds,
    UNDO_COMMANDS,
} from '../../../engine/systems/UndoSystem';
import type {
    Command,
    MatchState,
    RandomFn,
} from '../../../engine/types';
import {
    BETRAYAL_ACTION_LOG_ALLOWLIST,
    BETRAYAL_UNDO_ALLOWLIST,
    formatBetrayalActionEntry,
} from '../actionLog';
import {
    engineConfig,
    EXPLORER_CATALOG,
    type BetrayalCore,
    type BetrayalTraitKey,
} from '../game';
import { BETRAYAL_COMMANDS } from '../commands';
import type { BetrayalCommand } from '../commandTypes';
import { BETRAYAL_DISCOVERY_POOLS } from '../scenarioConfig';
import {
    createBetrayalScriptedRandom,
    createStartedFirstScenarioCore,
} from '../testing/firstScenarioTestUtils';

const playerIds = ['0', '1', '2'];

const setupState = (): MatchState<BetrayalCore> => ({
    core: engineConfig.domain.setup(playerIds, createSeededRandom('betrayal-action-log-setup')),
    sys: createInitialSystemState(playerIds, engineConfig.systems, 'local:betrayal-action-log'),
});

const runCommand = (
    state: MatchState<BetrayalCore>,
    command: Command,
    random: RandomFn = createSeededRandom(`betrayal-action-log-${command.timestamp ?? 0}`),
): MatchState<BetrayalCore> => {
    const result = executePipeline(
        {
            domain: engineConfig.domain,
            systems: engineConfig.systems,
        },
        state,
        command as BetrayalCommand,
        random,
        playerIds,
    );
    expect(result.success).toBe(true);
    return result.state;
};

const findAvailableExplorerId = (state: MatchState<BetrayalCore>) => {
    const occupied = new Set(Object.values(state.core.selectedExplorerByPlayerId));
    return EXPLORER_CATALOG.find((explorer) => !occupied.has(explorer.explorerId))!.explorerId;
};

const setupStartedScenarioState = (): MatchState<BetrayalCore> => ({
    core: createStartedFirstScenarioCore(),
    sys: createInitialSystemState(playerIds, engineConfig.systems, 'local:betrayal-started-action-log'),
});

const eventByName = (name: string) => {
    const event = BETRAYAL_DISCOVERY_POOLS.events.find((candidate) => candidate.name === name);
    if (!event) {
        throw new Error(`山屋测试夹具缺少事件牌：${name}`);
    }
    return event;
};

const mentalTraitTotal = (core: BetrayalCore, playerId: string): number => {
    const explorer = [core.currentExplorer, ...core.otherExplorers].find((candidate) => (
        candidate.playerId === playerId
    ));
    if (!explorer) {
        throw new Error(`山屋测试夹具找不到玩家 ${playerId} 的探索者`);
    }
    return explorer.traits.knowledge + explorer.traits.sanity;
};

const buildVisibleTraitTrack = (
    trait: BetrayalTraitKey,
    value: number,
): BetrayalCore['currentExplorer']['traitTracks'][BetrayalTraitKey] => {
    const values = [1, 2, 3, 4, 5];
    const position = values.indexOf(value);
    if (position < 0) {
        throw new Error(`山屋测试夹具属性轨不支持 ${trait}=${value}`);
    }
    return {
        trackId: `action-log-test-${trait}`,
        values,
        position,
        startPosition: position,
        criticalPosition: 0,
        skullPosition: -1,
        maxPosition: values.length - 1,
    };
};

const setCurrentExplorerVisibleTrait = (
    core: BetrayalCore,
    trait: BetrayalTraitKey,
    value: number,
): void => {
    core.currentExplorer.traitTracks = {
        ...core.currentExplorer.traitTracks,
        [trait]: buildVisibleTraitTrack(trait, value),
    };
    core.currentExplorer.traits = {
        ...core.currentExplorer.traits,
        [trait]: value,
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
};

const cloneGroundRoomTemplate = (
    room: BetrayalCore['roomDiscoveryOrderByFloor']['ground'][number],
): BetrayalCore['roomDiscoveryOrderByFloor']['ground'][number] => ({
    ...room,
    tags: [...room.tags],
    doorways: [...room.doorways],
});

const pinGroundNorthToKitchenEventRoom = (core: BetrayalCore): void => {
    const kitchen = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(
        (room) => room.visualId === 'kitchen',
    );
    if (!kitchen || kitchen.discoverySymbol !== 'event') {
        throw new Error('山屋测试夹具缺少事件房间：厨房');
    }

    const orderedGroundRooms = [
        cloneGroundRoomTemplate(kitchen),
        ...core.roomDiscoveryOrderByFloor.ground
            .filter((room) => room.visualId !== 'kitchen')
            .map(cloneGroundRoomTemplate),
    ];
    core.roomDiscoveryOrderByFloor = {
        ...core.roomDiscoveryOrderByFloor,
        ground: orderedGroundRooms,
    };
    core.roomDiscoveryDeck = [
        ...orderedGroundRooms.map((room) => ({
            floor: 'ground' as const,
            room: cloneGroundRoomTemplate(room),
        })),
        ...core.roomDiscoveryOrderByFloor.upper.map((room) => ({
            floor: 'upper' as const,
            room: {
                ...room,
                tags: [...room.tags],
                doorways: [...room.doorways],
            },
        })),
        ...core.roomDiscoveryOrderByFloor.basement.map((room) => ({
            floor: 'basement' as const,
            room: {
                ...room,
                tags: [...room.tags],
                doorways: [...room.doorways],
            },
        })),
    ];
};

describe('小黑屋操作日志与撤回', () => {
    it('操作日志模板默认把 playerId 当作已解析玩家名', () => {
        const zhActionLogText = Object.values(zhCNLocale.actionLog).join('\n');
        const enActionLogText = Object.values(enLocale.actionLog).join('\n');

        expect(zhActionLogText).toContain('{{playerId}} 选择了探索者');
        expect(zhActionLogText).toContain('{{playerId}} 与{{targetPlayerId}} 完成交易');
        expect(zhActionLogText).not.toContain('玩家 {{playerId}}');
        expect(zhActionLogText).not.toContain('玩家 {{targetPlayerId}}');

        expect(enActionLogText).toContain('{{playerId}} selected an explorer');
        expect(enActionLogText).toContain('{{playerId}} traded with {{targetPlayerId}}');
        expect(enActionLogText).not.toContain('Player {{playerId}}');
        expect(enActionLogText).not.toContain('player {{targetPlayerId}}');
    });

    it('日志和撤回白名单独立，日志不记录纯确认命令', () => {
        const commands = Object.values(BETRAYAL_COMMANDS);
        for (const command of BETRAYAL_ACTION_LOG_ALLOWLIST) {
            expect(commands).toContain(command);
        }
        expect(BETRAYAL_UNDO_ALLOWLIST).not.toBe(BETRAYAL_ACTION_LOG_ALLOWLIST);
        for (const command of BETRAYAL_UNDO_ALLOWLIST) {
            expect(commands).toContain(command);
        }
        expect(BETRAYAL_ACTION_LOG_ALLOWLIST).toEqual(expect.arrayContaining([
            BETRAYAL_COMMANDS.SELECT_EXPLORER,
            BETRAYAL_COMMANDS.MOVE_TO_ROOM,
            BETRAYAL_COMMANDS.EXPLORE_ROOM,
            BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE,
            BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION,
            BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD,
            BETRAYAL_COMMANDS.BREAK_MIRROR_CURSE,
        ]));
        expect(BETRAYAL_UNDO_ALLOWLIST).toEqual(expect.arrayContaining([
            BETRAYAL_COMMANDS.SELECT_EXPLORER,
            BETRAYAL_COMMANDS.MOVE_TO_ROOM,
            BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE,
            BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD,
            BETRAYAL_COMMANDS.BREAK_MIRROR_CURSE,
        ]));
        for (const confirmationCommand of [
            BETRAYAL_COMMANDS.ACKNOWLEDGE_CARD_RESOLUTION,
            BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL,
            BETRAYAL_COMMANDS.ACKNOWLEDGE_TURN_END_ROLL,
            BETRAYAL_COMMANDS.CONFIRM_HAUNT_SETUP_ENTRY,
        ]) {
            expect(BETRAYAL_ACTION_LOG_ALLOWLIST).not.toContain(confirmationCommand);
            expect(BETRAYAL_UNDO_ALLOWLIST).not.toContain(confirmationCommand);
            expect(formatBetrayalActionEntry({
                command: {
                    type: confirmationCommand,
                    playerId: '0',
                    payload: {},
                    timestamp: 1,
                },
                state: setupStartedScenarioState(),
                events: [],
            })).toBeNull();
        }
        expect(engineConfig.disableUndo).not.toBe(true);
        expect(engineConfig.systems.map((system) => system.id)).toEqual(
            expect.arrayContaining(['actionLog', 'undo', 'cheat']),
        );
    });

    it('确认剧本卡只推进角色选择状态，不写入可见活动日志', () => {
        let state = setupState();
        for (const playerId of playerIds) {
            state = runCommand(state, {
                type: BETRAYAL_COMMANDS.SELECT_EXPLORER,
                playerId,
                payload: { explorerId: findAvailableExplorerId(state) },
                timestamp: Number(playerId) + 1,
            });
        }

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.PROPOSE_SCENARIO_CARD,
            playerId: '0',
            payload: { candidateId: 'blood-from-a-stone' },
            timestamp: 10,
        });
        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.CONFIRM_SCENARIO_CARD,
            playerId: '0',
            payload: {},
            timestamp: 11,
        });

        expect(state.core.scenarioCardConfirmations['0']).toBe('blood-from-a-stone');
        expect(state.core.activityLog.some((entry) => entry.text.includes('确认剧本卡'))).toBe(false);
        expect(state.sys.actionLog.entries.some((entry) => entry.kind === BETRAYAL_COMMANDS.CONFIRM_SCENARIO_CARD)).toBe(false);
    });

    it('正式日志命令都有公开摘要且不复写私密参数', () => {
        const core = createStartedFirstScenarioCore();
        const state: MatchState<BetrayalCore> = {
            core,
            sys: createInitialSystemState(playerIds, engineConfig.systems, 'local:betrayal-action-log-format'),
        };
        const payloadByCommand: Partial<Record<string, Record<string, unknown>>> = {
            [BETRAYAL_COMMANDS.SELECT_EXPLORER]: { explorerId: 'secret-explorer-id' },
            [BETRAYAL_COMMANDS.PROPOSE_SCENARIO_CARD]: { candidateId: 'friends-forever' },
            [BETRAYAL_COMMANDS.CONFIRM_SCENARIO_CARD]: {},
            [BETRAYAL_COMMANDS.START_SCENARIO]: { scenarioId: 'first-scenario' },
            [BETRAYAL_COMMANDS.MOVE_TO_ROOM]: { roomId: 'hallway', useSkeletonKey: true },
            [BETRAYAL_COMMANDS.EXPLORE_ROOM]: { roomId: 'ground-north' },
            [BETRAYAL_COMMANDS.USE_POSSESSION]: {
                cardId: 'secret-card-id',
                targetRoomIdsByTokenId: { secretToken: 'secret-room-id' },
            },
            [BETRAYAL_COMMANDS.USE_RABBIT_FOOT]: { cardId: 'secret-rabbit-foot', dieIndex: 0 },
            [BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE]: {
                accept: true,
                trait: 'might',
                traits: ['might', 'speed'],
                targetRoomId: 'secret-event-room',
            },
            [BETRAYAL_COMMANDS.TRADE_POSSESSION]: {
                cardId: 'secret-trade-card',
                cardIds: ['secret-trade-card'],
                targetPlayerId: '1',
            },
            [BETRAYAL_COMMANDS.LOOT_CORPSE]: {
                sourcePlayerId: 'secret-corpse-player',
                cardId: 'secret-corpse-card',
            },
            [BETRAYAL_COMMANDS.HAUNT_ATTACK]: {
                target: 'hero',
                targetPlayerId: '1',
                weaponCardId: 'secret-weapon-card',
            },
        };

        const commandTypes = BETRAYAL_ACTION_LOG_ALLOWLIST.filter(
            (type) => (
                type !== BETRAYAL_COMMANDS.ROLL_EVENT
                && type !== BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL
            ),
        );
        const entries = commandTypes.map((type, index) => (
            formatBetrayalActionEntry({
                command: {
                    type,
                    playerId: '0',
                    payload: payloadByCommand[type] ?? {},
                    timestamp: index + 1,
                },
                state,
                events: [],
            })
        ));

        expect(commandTypes.filter((_, index) => !entries[index])).toEqual([]);
        const serialized = JSON.stringify(entries);
        expect(serialized).not.toContain('secret-');
        expect(serialized).not.toContain('targetRoomIdsByTokenId');
        expect(serialized).not.toContain('weaponCardId');
        expect(serialized).not.toContain('acknowledge');
        expect(serialized).not.toContain('finalizeEventRoll');
    });

    it('真人动作生成快照和日志，撤回后两者同步回退', () => {
        let state = setupState();
        const explorerId = findAvailableExplorerId(state);

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.SELECT_EXPLORER,
            playerId: '0',
            payload: { explorerId },
            timestamp: 1,
        });

        expect(state.core.selectedExplorerByPlayerId['0']).toBe(explorerId);
        expect(state.sys.undo.snapshots).toHaveLength(1);
        expect(state.sys.actionLog.entries).toHaveLength(1);

        state = runCommand(state, {
            type: UNDO_COMMANDS.REQUEST_UNDO,
            playerId: '0',
            payload: { localAutoApprove: true },
            timestamp: 2,
        });

        expect(state.core.selectedExplorerByPlayerId['0']).not.toBe(explorerId);
        expect(state.sys.undo.snapshots).toHaveLength(0);
        expect(state.sys.actionLog.entries).toHaveLength(0);
    });

    it('探索事件触发和事件结果会进入玩家操作日志', () => {
        let state = setupStartedScenarioState();
        state.core.drawOrder = ['event'];
        state.core.eventOrder = [eventByName('无线电广播')];
        state.core.deckCounts.event = state.core.eventOrder.length;
        pinGroundNorthToKitchenEventRoom(state.core);

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.MOVE_TO_ROOM,
            playerId: '0',
            payload: { roomId: 'hallway' },
            timestamp: 10,
        });
        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.EXPLORE_ROOM,
            playerId: '0',
            payload: { roomId: 'ground-north' },
            timestamp: 20,
        }, createBetrayalScriptedRandom(3, 3));
        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.ROLL_EVENT,
            playerId: '0',
            payload: { sourceTitle: '无线电广播' },
            timestamp: 21,
        }, createBetrayalScriptedRandom(3, 3));

        expect(state.core.latestDiscovery?.title).toBe('无线电广播');
        expect(state.core.recentRoll).toMatchObject({
            sourceTitle: '无线电广播',
            dice: [2, 2],
            latestLabel: '获得 1 点知识',
        });
        expect(state.core.pendingEventRollResolution).toMatchObject({
            sourceTitle: '无线电广播',
        });

        expect(state.sys.actionLog.entries.length).toBeGreaterThanOrEqual(3);
        expect(state.sys.actionLog.entries).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: BETRAYAL_COMMANDS.MOVE_TO_ROOM,
                segments: [expect.objectContaining({
                    key: 'actionLog.moveToRoom',
                    params: { playerId: '0', room: '门厅' },
                })],
            }),
            expect.objectContaining({
                kind: BETRAYAL_COMMANDS.EXPLORE_ROOM,
                segments: [expect.objectContaining({
                    key: 'actionLog.exploreRoom',
                    params: { playerId: '0', room: '厨房' },
                })],
            }),
            expect.objectContaining({
                kind: 'ROOM_EXPLORED',
                segments: [expect.objectContaining({
                    key: 'actionLog.exploreRoomEvent',
                    params: { playerId: '0', room: '厨房', event: '无线电广播' },
                    interactiveParams: expect.objectContaining({
                        room: expect.objectContaining({
                            previewRef: expect.objectContaining({ type: 'renderer' }),
                        }),
                        event: expect.objectContaining({
                            previewRef: expect.objectContaining({ type: 'renderer' }),
                        }),
                    }),
                })],
            }),
            expect.objectContaining({
                kind: BETRAYAL_COMMANDS.ROLL_EVENT,
                segments: [expect.objectContaining({
                    key: 'actionLog.eventRollResult',
                    params: {
                        playerId: '0',
                        event: '无线电广播',
                        roll: '投 2 颗骰子',
                        dice: '2 / 2',
                        total: 4,
                        result: '获得 1 点知识',
                    },
                })],
            }),
        ]));

        const serializedLog = JSON.stringify(state.sys.actionLog.entries);
        expect(serializedLog).not.toContain('ground-north');
        expect(serializedLog).not.toContain('eventOrder');
        expect(serializedLog).not.toContain('"player":1');

        const displayRows = buildActionLogRows(state.sys.actionLog.entries, {
            newestFirst: false,
            formatTime: () => '',
            getPlayerLabel: (playerId) => (String(playerId) === '0' ? '薇薇安' : `玩家${playerId}`),
        });
        const resolvedParams = displayRows.flatMap((row) => row.segments.map((segment) => (
            segment.type === 'i18n' ? segment.params : undefined
        )));
        expect(resolvedParams).toEqual(expect.arrayContaining([
            expect.objectContaining({ playerId: '薇薇安' }),
        ]));
        const displayText = displayRows.map((row) => row.text).join('\n');
        expect(displayText).toContain('薇薇安');
        expect(displayText).not.toMatch(/玩家\s+薇薇安|Player\s+薇薇安/);
        expect(JSON.stringify(resolvedParams)).not.toContain('玩家 1');
    });

    it('无线电广播低点数分支会重新投一颗骰子并由玩家分配精神伤害', () => {
        let state = setupStartedScenarioState();
        state.core.drawOrder = ['event'];
        state.core.eventOrder = [eventByName('无线电广播')];
        state.core.deckCounts.event = state.core.eventOrder.length;
        state.core.currentExplorer = {
            ...state.core.currentExplorer,
            inventory: [],
        };
        setCurrentExplorerVisibleTrait(state.core, 'knowledge', 4);
        setCurrentExplorerVisibleTrait(state.core, 'sanity', 4);
        state.core.currentExplorerTraits = { ...state.core.currentExplorer.traits };
        state.core.currentExplorerInventory = [];
        pinGroundNorthToKitchenEventRoom(state.core);

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.MOVE_TO_ROOM,
            playerId: '0',
            payload: { roomId: 'hallway' },
            timestamp: 10,
        });
        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.EXPLORE_ROOM,
            playerId: '0',
            payload: { roomId: 'ground-north' },
            timestamp: 20,
        }, createBetrayalScriptedRandom(1, 1));
        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.ROLL_EVENT,
            playerId: '0',
            payload: { sourceTitle: '无线电广播' },
            timestamp: 21,
        }, createBetrayalScriptedRandom(0, 0));

        expect(state.core.recentRoll).toMatchObject({
            kind: 'eventDiceRoll',
            sourceTitle: '无线电广播',
            eventDescription: '华盛顿展开了一次核物理打击',
            dice: [0, 0],
            latestLabel: '受到一颗骰子的精神伤害',
        });
        expect(state.core.pendingEventRollResolution?.effect).toMatchObject({
            mode: 'rolledDamage',
            dice: 1,
            damageKind: 'mental',
        });
        expect((state.core.pendingEventRollResolution?.effect as { rolls?: number[] } | undefined)?.rolls).toBeUndefined();
        expect(state.core.recentRoll?.eventRolledDamageResults).toBeUndefined();
        expect(state.core.recentRoll?.sourceEventRoll).toBeUndefined();
        expect(mentalTraitTotal(state.core, '0')).toBe(8);

        const radioRollId = state.core.recentRoll?.id;
        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL,
            playerId: '0',
            payload: { rollId: radioRollId },
            timestamp: 30,
        });
        expect(state.core.pendingEventRollResolution).toMatchObject({
            rollId: radioRollId,
            acknowledgedPlayerIds: ['0'],
            requiredPlayerIds: playerIds,
        });

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL,
            playerId: '1',
            payload: { rollId: radioRollId },
            timestamp: 31,
        });
        expect(state.core.pendingEventRollResolution).toMatchObject({
            rollId: radioRollId,
            acknowledgedPlayerIds: ['0', '1'],
            requiredPlayerIds: playerIds,
        });

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL,
            playerId: '2',
            payload: { rollId: radioRollId },
            timestamp: 32,
        }, createBetrayalScriptedRandom(3));

        expect(state.core.pendingEventRollResolution).toBeNull();
        expect(state.core.recentRoll).toMatchObject({
            kind: 'eventRolledDamage',
            sourceTitle: '无线电广播',
            eventDescription: '华盛顿展开了一次核物理打击',
            rollLabel: '重新投掷的伤害骰',
            dice: [2],
            passiveBonus: 0,
            latestLabel: '造成 2 点精神伤害',
            sourceEventRoll: {
                kind: 'eventDiceRoll',
                sourceTitle: '无线电广播',
                eventDescription: '华盛顿展开了一次核物理打击',
                dice: [0, 0],
                total: 0,
                latestLabel: '受到一颗骰子的精神伤害',
            },
        });
        expect(state.core.recentRoll?.eventEffectSnapshot).toBeUndefined();
        expect(state.core.recentRoll?.eventRolledDamageResults).toEqual([{
            damageKind: 'mental',
            rolls: [2],
            total: 2,
            appliedAmount: 2,
        }]);
        expect(state.core.pendingDamageAllocation).toMatchObject({
            sourceTitle: '无线电广播',
            playerId: '0',
            damageKind: 'mental',
            amount: 2,
            originalAmount: 2,
            allowedTraits: ['knowledge', 'sanity'],
        });
        expect(mentalTraitTotal(state.core, '0')).toBe(8);
        expect(state.core.currentExplorer.traits.knowledge).toBe(4);
        expect(state.core.currentExplorer.traits.sanity).toBe(4);

        expect(state.sys.actionLog.entries).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: BETRAYAL_COMMANDS.FINALIZE_EVENT_ROLL,
                segments: [expect.objectContaining({
                    key: 'actionLog.eventRolledMentalDamageResult',
                    interactiveParams: expect.objectContaining({
                        event: expect.objectContaining({
                            previewRef: expect.objectContaining({
                                type: 'renderer',
                                payload: { kind: 'event', title: '无线电广播' },
                            }),
                        }),
                    }),
                    params: {
                        playerId: '0',
                        event: '无线电广播',
                        diceCount: 1,
                        damageRolls: '2',
                        damageTotal: 2,
                        appliedDamage: 2,
                    },
                })],
            }),
        ]));
        expect(JSON.stringify(state.sys.actionLog.entries)).not.toContain('actionLog.finalizeEventRoll');

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL,
            playerId: '0',
            payload: {},
            timestamp: 35,
        });

        expect(engineConfig.domain.validate(state, {
            type: BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION,
            playerId: '0',
            payload: { traits: ['knowledge', 'sanity'] },
            timestamp: 39,
        })).toMatchObject({ valid: true });

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION,
            playerId: '0',
            payload: { traits: ['knowledge', 'sanity'] },
            timestamp: 40,
        });

        expect(state.core.pendingDamageAllocation).toBeNull();
        expect(mentalTraitTotal(state.core, '0')).toBe(6);
        expect(state.core.currentExplorer.traits.knowledge).toBe(3);
        expect(state.core.currentExplorer.traits.sanity).toBe(3);
        expect(state.sys.actionLog.entries).toEqual(expect.arrayContaining([
            expect.objectContaining({
                kind: BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION,
                segments: [expect.objectContaining({
                    key: 'actionLog.resolveMentalDamageAllocationDetail',
                    interactiveParams: expect.objectContaining({
                        source: expect.objectContaining({
                            previewRef: expect.objectContaining({
                                type: 'renderer',
                                payload: { kind: 'event', title: '无线电广播' },
                            }),
                        }),
                    }),
                    params: {
                        playerId: '0',
                        source: '无线电广播',
                        amount: 2,
                        traits: '知识、神志',
                    },
                })],
            }),
        ]));

        const displayRows = buildActionLogRows(state.sys.actionLog.entries, {
            newestFirst: false,
            formatTime: () => '',
            getPlayerLabel: (playerId) => (String(playerId) === '0' ? '薇薇安' : `玩家${playerId}`),
        });
        const resolvedParams = displayRows.flatMap((row) => row.segments.map((segment) => (
            segment.type === 'i18n' ? segment.params : undefined
        )));
        expect(resolvedParams).toEqual(expect.arrayContaining([
            expect.objectContaining({
                playerId: '薇薇安',
                event: '无线电广播',
                diceCount: 1,
                damageRolls: '2',
                damageTotal: 2,
                appliedDamage: 2,
            }),
            expect.objectContaining({
                playerId: '薇薇安',
                source: '无线电广播',
                amount: 2,
                traits: '知识、神志',
            }),
        ]));
        const displayText = displayRows.map((row) => row.text).join('\n');
        expect(displayText).toContain('薇薇安');
        expect(displayText).toContain('无线电广播');
        expect(displayText).not.toMatch(/玩家\s+薇薇安|Player\s+薇薇安/);
        expect(JSON.stringify(resolvedParams)).not.toContain('玩家 1');
    });

    it('AI 动作写入公开日志但不占用真人撤回快照', () => {
        let state = setUndoAiSeatIds(setupState(), ['1']);
        const explorerId = findAvailableExplorerId(state);

        state = runCommand(state, {
            type: BETRAYAL_COMMANDS.SELECT_EXPLORER,
            playerId: '1',
            payload: { explorerId },
            timestamp: 1,
        });

        expect(state.core.selectedExplorerByPlayerId['1']).toBe(explorerId);
        expect(state.sys.actionLog.entries).toHaveLength(1);
        expect(state.sys.undo.snapshots).toHaveLength(0);
    });

    it('所有房间、交易、搜刮、事件选择与作祟道具日志均补全具体名称与卡图预览', () => {
        const state = setupStartedScenarioState();
        state.core.currentExplorer.inventory = [
            { id: 'map', name: '地图', kind: 'item' },
            { id: 'holy-symbol', name: '圣符', kind: 'omen' },
        ];
        state.core.otherExplorers[0].inventory = [
            { id: 'medical-kit', name: '急救包', kind: 'item' },
        ];

        const entranceMove = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.MOVE_TO_ROOM,
                playerId: '0',
                payload: { roomId: 'entrance-hall' },
                timestamp: 1,
            },
            state,
            events: [],
        }) as { segments: Array<Record<string, unknown>> };
        expect(entranceMove?.segments[0]).toMatchObject({
            key: 'actionLog.moveToRoom',
            interactiveParams: {
                room: {
                    text: '入口大厅',
                    previewRef: {
                        type: 'renderer',
                        payload: { kind: 'room', visualId: 'startEntranceHall' },
                    },
                },
            },
        });

        const choiceResult = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE,
                playerId: '0',
                payload: { choiceIndex: 0 },
                timestamp: 2,
            },
            state,
            events: [{
                type: 'EVENT_CHOICE_RESOLVED',
                payload: { sourceTitle: '无线电广播' },
                timestamp: 2,
            }],
        }) as { segments: Array<Record<string, unknown>> };
        expect(choiceResult.segments[0]).toMatchObject({
            key: 'actionLog.resolveEventChoiceDetail',
            params: { playerId: '0', event: '无线电广播' },
            interactiveParams: {
                event: {
                    previewRef: {
                        type: 'renderer',
                        payload: { kind: 'event', title: '无线电广播' },
                    },
                },
            },
        });

        const tradeAccept = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.RESOLVE_TRADE_AGREEMENT,
                playerId: '1',
                payload: { accept: true },
                timestamp: 3,
            },
            state,
            events: [{
                type: 'POSSESSION_TRADED',
                payload: {
                    playerId: '0',
                    targetPlayerId: '1',
                    cardIds: ['map'],
                    targetCardIds: ['medical-kit'],
                },
                timestamp: 3,
            }],
        }) as { segments: Array<Record<string, unknown>> };
        expect(tradeAccept.segments[0]).toMatchObject({
            key: 'actionLog.acceptTradeExchangeDetail',
            params: {
                playerId: '1',
                targetPlayerId: '0',
                giveCards: '地图',
                takeCards: '急救包',
            },
            interactiveParams: {
                giveCards: {
                    previewRef: { payload: { kind: 'possession', cardId: 'map' } },
                },
                takeCards: {
                    previewRef: { payload: { kind: 'possession', cardId: 'medical-kit' } },
                },
            },
        });

        const corpseLoot = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.LOOT_CORPSE,
                playerId: '0',
                payload: { sourcePlayerId: '1', cardId: 'medical-kit' },
                timestamp: 4,
            },
            state,
            events: [{
                type: 'CORPSE_LOOTED',
                payload: { sourcePlayerId: '1', cardId: 'medical-kit' },
                timestamp: 4,
            }],
        }) as { segments: Array<Record<string, unknown>> };
        expect(corpseLoot.segments[0]).toMatchObject({
            key: 'actionLog.lootCorpseDetail',
            params: { playerId: '0', targetPlayerId: '1', card: '急救包' },
            interactiveParams: {
                card: {
                    previewRef: { payload: { kind: 'possession', cardId: 'medical-kit' } },
                },
            },
        });

        const giveOmen = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.GIVE_OMEN_TO_MUMMY,
                playerId: '0',
                payload: { cardId: 'holy-symbol' },
                timestamp: 5,
            },
            state,
            events: [{
                type: 'MUMMY_OMEN_GIVEN',
                payload: { cardId: 'holy-symbol', cardName: '圣符' },
                timestamp: 5,
            }],
        }) as { segments: Array<Record<string, unknown>> };
        expect(giveOmen.segments[0]).toMatchObject({
            key: 'actionLog.giveOmenToMummyDetail',
            params: { playerId: '0', card: '圣符' },
            interactiveParams: {
                card: {
                    previewRef: { payload: { kind: 'possession', cardId: 'holy-symbol' } },
                },
            },
        });

        const mummySteal = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.RESOLVE_MUMMY_ATTACK_REWARD,
                playerId: '2',
                payload: { choice: 'steal', cardId: 'map' },
                timestamp: 6,
            },
            state,
            events: [{
                type: 'MUMMY_ATTACK_REWARD_RESOLVED',
                payload: { choice: 'steal', stolenCardId: 'map', stolenCardName: '地图' },
                timestamp: 6,
            }],
        }) as { segments: Array<Record<string, unknown>> };
        expect(mummySteal.segments[0]).toMatchObject({
            key: 'actionLog.resolveMummyAttackRewardStealDetail',
            params: { playerId: '2', card: '地图' },
            interactiveParams: {
                card: {
                    previewRef: { payload: { kind: 'possession', cardId: 'map' } },
                },
            },
        });

        const photo = formatBetrayalActionEntry({
            command: {
                type: BETRAYAL_COMMANDS.TAKE_PHOTO,
                playerId: '0',
                payload: { targetPlayerId: '1', trait: 'speed' },
                timestamp: 7,
            },
            state,
            events: [],
        }) as { segments: Array<Record<string, unknown>> };
        expect(photo.segments[0]).toMatchObject({
            key: 'actionLog.takePhoto',
            paramI18nKeys: ['card'],
            params: { playerId: '0', card: 'actionLog.cameraCardName' },
            interactiveParams: {
                card: {
                    previewRef: { payload: { kind: 'possession', cardId: 'camera' } },
                },
            },
        });
    });
});
