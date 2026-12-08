import { createBaseSystems, createGameEngine } from '../../engine';
import { registerGameAiRuntime } from '../../engine/ai';
import { registerCriticalImageResolver } from '../../core';
import { ACTION_ALLOWLIST, UNDO_ALLOWLIST, formatUnmatchedActionEntry } from './actionLog';
import { unmatchedAiRuntime } from './ai';
import { unmatchedCriticalImageResolver } from './criticalImageResolver';
import { UnmatchedDomain, UNMATCHED_COMMANDS } from './domain';
import { unmatchedPrivacySystem } from './domain/privacySystem';
import type { UnmatchedCore } from './domain/core-types';
import type { LocalPregameControlResolver, LocalRuntimeControlResolver } from '../../engine/transport/followCurrentTurnPlayer';

const systems = [...createBaseSystems<UnmatchedCore>({
    actionLog: { commandAllowlist: ACTION_ALLOWLIST, formatEntry: formatUnmatchedActionEntry },
    undo: { snapshotCommandAllowlist: UNDO_ALLOWLIST },
}), unmatchedPrivacySystem];

const resolveLocalPregameControlledPlayerId: LocalPregameControlResolver = ({ state, localPlayerId }) => {
    const core = (state as { core: UnmatchedCore }).core;
    if (core.phase !== 'configure') return null;
    return core.seats.find(seat => !seat.ready && !seat.isBot)?.seatId ?? localPlayerId ?? '0';
};
const resolveLocalRuntimeControlledPlayerId: LocalRuntimeControlResolver = ({ state, localPlayerId, seatControllers }) => {
    const core = state.core as UnmatchedCore;
    const active = core.activeSeatId;
    if (!active) return localPlayerId ?? '0';
    if (core.tutorial) return active;
    return seatControllers?.[active]?.type === 'local-ai' ? localPlayerId ?? '0' : active;
};

registerCriticalImageResolver('unmatched', unmatchedCriticalImageResolver);
registerGameAiRuntime(unmatchedAiRuntime);
export const engineConfig = { ...createGameEngine({ domain: UnmatchedDomain, systems, minPlayers: 2, maxPlayers: 2, commandTypes: [...UNMATCHED_COMMANDS] }), randomSeedVisibility: 'server-only' as const, resolveLocalPregameControlledPlayerId, resolveLocalRuntimeControlledPlayerId };
export { UNMATCHED_AUDIO_CONFIG as audioConfig } from './audio.config';
export default engineConfig;
