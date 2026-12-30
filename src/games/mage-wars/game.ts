import {
    createBaseSystems,
    createCheatSystem,
    createFlowSystem,
    createGameEngine,
    createTimingOpportunitySystem,
} from '../../engine';
import { registerCriticalImageResolver } from '../../core';
import { MageWarsDomain, MAGE_WARS_COMMANDS } from './domain';
import type { MageWarsCommand, MageWarsCore, MageWarsEvent } from './domain';
import type { MatchState } from '../../engine/types';
import { mageWarsFlowHooks } from './domain/flowHooks';
import { mageWarsCriticalImageResolver } from './criticalImageResolver';
import { MAGE_WARS_AUDIO_CONFIG } from './audio.config';
import { registerGameAiRuntime } from '../../engine/ai';
import { mageWarsAiRuntime } from './ai';
import { registerCardPreviewGetter } from '../../components/game/registry/cardPreviewRegistry';
import { getMageWarsCardPreviewRef } from './ui/cardAtlas';
import { ACTION_ALLOWLIST, UNDO_ALLOWLIST, formatMageWarsActionEntry } from './actionLog';
import { createMageWarsInteractionSystem } from './domain/systems';
import { createMageWarsEventVisibilitySystem } from './domain/visibility';
import { createMageWarsTimingOpportunitySystemConfig } from './domain/timingOpportunities';
import { prepareMageWarsTutorialMatch } from './tutorialStart';

const systems = [
    createFlowSystem<MageWarsCore>({ hooks: mageWarsFlowHooks }),
    ...createBaseSystems<MageWarsCore>({
        actionLog: {
            commandAllowlist: ACTION_ALLOWLIST,
            formatEntry: formatMageWarsActionEntry,
        },
        undo: {
            snapshotCommandAllowlist: UNDO_ALLOWLIST,
        },
    }),
    createCheatSystem<MageWarsCore>(),
    createTimingOpportunitySystem(MageWarsDomain, createMageWarsTimingOpportunitySystemConfig()),
    createMageWarsInteractionSystem(),
    createMageWarsEventVisibilitySystem(),
];

const standardEngineConfig = createGameEngine<MageWarsCore, MageWarsCommand, MageWarsEvent>({
    domain: MageWarsDomain,
    systems,
    minPlayers: 2,
    maxPlayers: 2,
    commandTypes: Object.values(MAGE_WARS_COMMANDS),
    postSetupAutoFlow: {
        maxRounds: 10,
    },
});

export const engineConfig = {
    ...standardEngineConfig,
    onlineAiRecovery: {
        activeTurnLegalActionOnlyPhases: ['planning'],
        resolveCurrentPlayerId: ({ state, phase, fallbackPlayerId }: {
            state: MatchState<unknown>; phase: string; fallbackPlayerId: string | null;
        }) => {
            const core = state.core as Partial<MageWarsCore> | undefined;
            if (!core || !Array.isArray(core.playerOrder)) return fallbackPlayerId;
            if (phase !== 'planning') return core.phaseActorId ?? fallbackPlayerId;
            const ready = core.phaseReadyPlayerIds ?? [];
            if (fallbackPlayerId && !ready.includes(fallbackPlayerId)) return fallbackPlayerId;
            return core.playerOrder.find((playerId) => !ready.includes(playerId)) ?? fallbackPlayerId;
        },
    },
    prepareLocalTutorialMatch: (state: MatchState<MageWarsCore>, playerIds: string[]) =>
        prepareMageWarsTutorialMatch(standardEngineConfig, state, playerIds),
};

registerCriticalImageResolver('mage-wars', mageWarsCriticalImageResolver);
registerCardPreviewGetter('mage-wars', getMageWarsCardPreviewRef, { maxDim: 220 });
registerGameAiRuntime(mageWarsAiRuntime);

export default engineConfig;
export { MAGE_WARS_AUDIO_CONFIG as audioConfig };
export type { MageWarsCore as MageWarsState } from './domain';
