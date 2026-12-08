import type { LatencyOptimizationConfig } from '../../engine/transport/latency/types';
import { UNMATCHED_COMMANDS } from './domain';
export const unmatchedLatencyConfig: LatencyOptimizationConfig = {
    optimistic: { enabled: true, commandDeterminism: Object.fromEntries(UNMATCHED_COMMANDS.map(type => [type, 'non-deterministic' as const])) },
};
