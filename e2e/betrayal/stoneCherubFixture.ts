import { createBetrayalMonsterFromDefinition, type BetrayalCore } from '../../src/games/betrayal/game';
import { BETRAYAL_COMMANDS } from '../../src/games/betrayal/commands';
import { applyBetrayalCommand, createBetrayalScriptedRandom, createStartedFirstScenarioCore } from '../../src/games/betrayal/testing/firstScenarioTestUtils';
import { createFirstScenarioHauntRuntimeCore } from './betrayalTestHelpers';

export const PEEKABOO_SAME_ROOM_CHERUB_ID = 'stone-cherub-same-room';

export const PEEKABOO_LINE_OF_SIGHT_CHERUB_ID = 'stone-cherub-in-sight';

export const PEEKABOO_SPARED_CHERUB_ID = 'stone-cherub-spared';

export const HERO_LINE_OF_SIGHT_ROOM_ID = 'entrance-hall';

export const STONE_CHERUB_STOP_ROOM_ID = 'hallway';

export const activateExplorer = (core: BetrayalCore, playerId: string): BetrayalCore => {
    const explorers = [core.currentExplorer, ...core.otherExplorers].map((explorer) => ({
        ...explorer,
        traits: { ...explorer.traits },
        traitTracks: Object.fromEntries(
            Object.entries(explorer.traitTracks).map(([trait, track]) => [
                trait,
                { ...track, values: [...track.values] },
            ]),
        ) as BetrayalCore['currentExplorer']['traitTracks'],
        inventory: explorer.inventory.map((card) => ({ ...card })),
    }));
    const active = explorers.find((explorer) => explorer.playerId === playerId);
    if (!active) {
        throw new Error(`山屋石像小天使 E2E 夹具缺少玩家 ${playerId}`);
    }
    core.currentPlayer = playerId;
    core.currentExplorer = active;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== playerId);
    core.activeRoomId = active.roomId;
    core.currentExplorerRoomId = active.roomId;
    core.currentExplorerTraits = { ...active.traits };
    core.currentExplorerInventory = active.inventory.map((card) => ({ ...card }));
    core.turnStartInventoryCardIds = active.inventory.map((card) => card.id);
    return core;
};

export const placeExplorersInRoom = (core: BetrayalCore, roomId: string): void => {
    core.currentExplorer = {
        ...core.currentExplorer,
        roomId,
    };
    core.otherExplorers = core.otherExplorers.map((explorer) => ({
        ...explorer,
        roomId,
    }));
    core.activeRoomId = roomId;
    core.currentExplorerRoomId = roomId;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = core.currentExplorer.inventory.map((card) => ({ ...card }));
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
};

export const createStoneCherubBaseCore = (): BetrayalCore => {
    let core = createFirstScenarioHauntRuntimeCore();
    core.scenarioRuntime.hauntCardNumber = 5;
    core.scenarioRuntime.traitorPlayerId = null;
    core.scenarioRuntime.deadExplorerPlayerIds = [];
    core = activateExplorer(core, '0');
    core.pendingDamageAllocation = null;
    core.recommendedAction = 'use';
    core.recentRoll = null;
    core.latestDiscovery = null;
    core.latestDiscoveryOwnerPlayerId = null;
    return core;
};

export const seedBloodFromStoneSetupTrigger = (core: BetrayalCore): void => {
    core.proposedScenarioCardId = 'blood-from-a-stone';
    core.drawOrder = ['omen'];
    core.possessionOrderByKind.omen = [
        { id: 'mask', name: '面具', kind: 'omen' },
    ];
    core.currentExplorer.inventory = [
        { id: 'omen-book', name: '书本', kind: 'omen' },
        { id: 'dog', name: '狗', kind: 'omen' },
        { id: 'skull', name: '头骨', kind: 'omen' },
        { id: 'ring', name: '指环', kind: 'omen' },
    ];
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
};

export const createBloodFromStoneSetupManualChoiceCore = (): BetrayalCore => {
    let core = createStartedFirstScenarioCore(['0', '1', '2']);
    seedBloodFromStoneSetupTrigger(core);
    core.rooms = core.rooms.map((room) => (
        room.id === 'upper-west'
            ? {
                ...room,
                state: 'unexplored',
                name: '未探索',
            }
            : room
    ));

    core = applyBetrayalCommand(
        core,
        BETRAYAL_COMMANDS.EXPLORE_ROOM,
        '0',
        { roomId: 'ground-east' },
        100,
        createBetrayalScriptedRandom(3, 3, 3, 3, 3),
    );
    core.latestDiscovery = null;
    core.latestDiscoveryOwnerPlayerId = null;
    core.pendingCardResolutionQueue = [];
    core.recentRoll = null;
    return core;
};

export const createStoneCherubPeekabooCore = (): BetrayalCore => {
    const core = createStoneCherubBaseCore();
    placeExplorersInRoom(core, HERO_LINE_OF_SIGHT_ROOM_ID);
    core.currentExplorer.inventory = [{ id: 'mirror', name: '镜子', kind: 'item' }];
    core.currentExplorer.traitTracks.knowledge = {
        trackId: 'stone-cherub-e2e-peekaboo-knowledge',
        values: [1, 1, 1],
        position: 1,
        startPosition: 1,
        criticalPosition: 0,
        skullPosition: -1,
        maxPosition: 2,
    };
    core.currentExplorer.traits.knowledge = 1;
    core.currentExplorerInventory = core.currentExplorer.inventory.map((card) => ({ ...card }));
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
    core.monsters = [
        createBetrayalMonsterFromDefinition(
            'blood-from-stone-stone-cherub',
            PEEKABOO_SAME_ROOM_CHERUB_ID,
            HERO_LINE_OF_SIGHT_ROOM_ID,
        ),
        createBetrayalMonsterFromDefinition(
            'blood-from-stone-stone-cherub',
            PEEKABOO_LINE_OF_SIGHT_CHERUB_ID,
            STONE_CHERUB_STOP_ROOM_ID,
        ),
        createBetrayalMonsterFromDefinition(
            'blood-from-stone-stone-cherub',
            PEEKABOO_SPARED_CHERUB_ID,
            'basement-landing',
        ),
    ];
    return core;
};
