import { SETUP_SELECTION_MODES } from './types';
import type { MatchState } from '../types';
import type { AiSeatController, GameAiRuntime, LocalAiPolicy, RemoteAiProvider } from './types';

const gameAiRuntimeRegistry = new Map<string, GameAiRuntime>();
const remoteAiProviderRegistry = new Map<string, RemoteAiProvider>();

/** 自动调度与超时恢复使用同一判断。只传入 AI 座位时，其余待选座位视作真人。 */
export function isWaitingForHumanSetup(
    runtime: GameAiRuntime | undefined,
    state: MatchState<unknown>,
    roster: Readonly<Record<string, AiSeatController>>,
): boolean {
    if (typeof runtime?.setupSelection !== 'function') return false;
    return runtime.setupSelection(state).some(id =>
        !roster[id] || roster[id].type === 'human'
    );
}

export function registerGameAiRuntime(runtime: GameAiRuntime): void {
    const selection = runtime.setupSelection;
    if (typeof selection !== 'function' && !SETUP_SELECTION_MODES.includes(selection)) {
        throw new Error(`[AI] ${runtime.gameId} 必须声明有效的 setupSelection 开局选人方式`);
    }
    gameAiRuntimeRegistry.set(runtime.gameId, runtime);
}

export function getGameAiRuntime(gameId: string): GameAiRuntime | undefined {
    return gameAiRuntimeRegistry.get(gameId);
}

export function resolveLocalAiPolicyByPreference(args: {
    runtime: GameAiRuntime | undefined;
    preferredPolicyId?: string;
    fallbackPolicyId?: string;
}): LocalAiPolicy | undefined {
    const { runtime, preferredPolicyId, fallbackPolicyId } = args;
    if (!runtime?.localPolicies) return undefined;

    if (preferredPolicyId && runtime.localPolicies[preferredPolicyId]) {
        return runtime.localPolicies[preferredPolicyId];
    }

    if (fallbackPolicyId && runtime.localPolicies[fallbackPolicyId]) {
        return runtime.localPolicies[fallbackPolicyId];
    }

    if (runtime.defaultLocalPolicyId && runtime.localPolicies[runtime.defaultLocalPolicyId]) {
        return runtime.localPolicies[runtime.defaultLocalPolicyId];
    }

    return Object.values(runtime.localPolicies)[0];
}

export function resolveLocalAiPolicy(
    runtime: GameAiRuntime | undefined,
    seatController: Extract<AiSeatController, { type: 'local-ai' }>,
): LocalAiPolicy | undefined {
    return resolveLocalAiPolicyByPreference({
        runtime,
        preferredPolicyId: seatController.policyId ?? runtime?.defaultLocalPolicyId,
        fallbackPolicyId: seatController.fallbackPolicyId,
    });
}

export function registerRemoteAiProvider(provider: RemoteAiProvider): void {
    remoteAiProviderRegistry.set(provider.id, provider);
}

export function getRemoteAiProvider(providerId: string): RemoteAiProvider | undefined {
    return remoteAiProviderRegistry.get(providerId);
}
