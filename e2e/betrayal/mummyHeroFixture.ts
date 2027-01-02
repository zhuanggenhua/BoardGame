import type { BetrayalCore } from '../../src/games/betrayal/game';
import { createFirstScenarioHauntRuntimeCore } from './betrayalTestHelpers';

type BetrayalTraitKey = keyof BetrayalCore['currentExplorer']['traits'];

const cloneExplorer = (explorer: BetrayalCore['currentExplorer']) => ({
    ...explorer,
    traits: { ...explorer.traits },
    traitTracks: Object.fromEntries(
        Object.entries(explorer.traitTracks).map(([trait, track]) => [
            trait,
            { ...track, values: [...track.values] },
        ]),
    ) as BetrayalCore['currentExplorer']['traitTracks'],
    inventory: explorer.inventory.map((card) => ({ ...card })),
});

export const activateExplorer = (core: BetrayalCore, playerId: string): BetrayalCore => {
    const explorers = [core.currentExplorer, ...core.otherExplorers].map(cloneExplorer);
    const active = explorers.find((explorer) => explorer.playerId === playerId);
    if (!active) {
        throw new Error(`木乃伊横行英雄线 E2E 夹具缺少玩家 ${playerId}`);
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

export const syncCurrentExplorerProjection = (core: BetrayalCore): void => {
    core.activeRoomId = core.currentExplorer.roomId;
    core.currentExplorerRoomId = core.currentExplorer.roomId;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = core.currentExplorer.inventory.map((card) => ({ ...card }));
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
};

export const setTraitTrack = (
    core: BetrayalCore,
    playerId: string,
    trait: BetrayalTraitKey,
    values: number[],
    position: number,
    startPosition = 0,
): void => {
    const explorer = [core.currentExplorer, ...core.otherExplorers]
        .find((candidate) => candidate.playerId === playerId);
    if (!explorer) {
        throw new Error(`木乃伊横行英雄线 E2E 夹具无法设置玩家 ${playerId} 的属性`);
    }
    explorer.traitTracks[trait] = {
        trackId: `mummy-hero-e2e-${playerId}-${trait}`,
        values: [...values],
        position,
        startPosition,
        criticalPosition: 0,
        skullPosition: -1,
        maxPosition: values.length - 1,
    };
    explorer.traits[trait] = values[position] ?? 0;
    if (core.currentExplorer.playerId === playerId) {
        core.currentExplorerTraits = { ...core.currentExplorer.traits };
    }
};

export const dismissBlockingOverlays = (core: BetrayalCore): BetrayalCore => {
    core.latestDiscovery = null;
    core.latestDiscoveryOwnerPlayerId = null;
    core.pendingEventChoice = null;
    core.pendingDamageAllocation = null;
    core.recentRoll = null;
    core.activePlayerId = null;
    return core;
};

export const createMummyHeroActionCore = (stage: 'study-name' | 'learn-banishment' | 'banish') => {
    let core = createFirstScenarioHauntRuntimeCore();
    const traitorId = core.scenarioRuntime.traitorPlayerId;
    const heroId = core.playerIds.find((playerId) => playerId !== traitorId);
    const mummyRuntime = core.scenarioRuntime.mummy;
    if (!heroId || !mummyRuntime) {
        throw new Error('木乃伊横行英雄线 E2E 夹具缺少英雄或木乃伊运行态');
    }
    core = activateExplorer(core, heroId);
    const sarcophagusRoomId = mummyRuntime.sarcophagusRoomId;
    const book = { id: 'omen-book', name: '书本', kind: 'omen' as const };
    core.currentExplorer = {
        ...core.currentExplorer,
        roomId: sarcophagusRoomId,
        inventory: [
            ...core.currentExplorer.inventory.filter((card) => card.id !== book.id && !card.id.startsWith(`${book.id}-`)),
            book,
        ],
    };
    core.otherExplorers = core.otherExplorers.map((explorer) => (
        explorer.playerId === traitorId ? { ...explorer, roomId: 'entrance-hall' } : explorer
    ));
    core.monsters = core.monsters.map((monster) => (
        monster.id === mummyRuntime.mummyMonsterId || monster.definitionId === 'mummy'
            ? { ...monster, roomId: sarcophagusRoomId }
            : monster
    ));
    core.scenarioRuntime.mummy = {
        ...mummyRuntime,
        girlRoomId: null,
        girlHolderPlayerId: null,
        girlHeldByMummy: false,
        knowledgeTokenCount: stage === 'study-name' ? 0 : stage === 'learn-banishment' ? 1 : 2,
        trueNameFound: stage !== 'study-name',
        banishmentSpellLearned: stage === 'banish',
    };
    core.usedCardIdsThisTurn = [];
    core.recommendedAction = 'use';
    setTraitTrack(core, heroId, 'knowledge', [4], 0);
    setTraitTrack(core, heroId, 'sanity', [6], 0);
    syncCurrentExplorerProjection(core);
    return {
        core: dismissBlockingOverlays(core),
        heroId,
        sarcophagusRoomId,
    };
};
