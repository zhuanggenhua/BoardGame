import type { EngineSystem } from '../../engine/systems/types';
import type { BetrayalCore } from './game';

/** 只在玩家投影中隐藏镜中组合；权威事件与撤回快照保持原样。 */
export function redactMirrorSecrets<T>(value: T, viewerPlayerId: string): T {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    let changed = false;
    const result = value.map((entry) => {
      const next = redactMirrorSecrets(entry, viewerPlayerId);
      changed ||= next !== entry;
      return next;
    });
    return (changed ? result : value) as T;
  }
  const source = value as Record<string, unknown>;
  let result: Record<string, unknown> | undefined;
  for (const [key, entry] of Object.entries(source)) {
    const next = key === 'secretCombination' && typeof source.revealerPlayerId === 'string'
      && source.revealerPlayerId !== viewerPlayerId
      ? null : redactMirrorSecrets(entry, viewerPlayerId);
    if (next !== entry) {
      result ??= { ...source };
      result[key] = next;
    }
  }
  return (result ?? value) as T;
}

export function createBetrayalMirrorPrivacySystem(): EngineSystem<BetrayalCore> {
  return {
    id: 'betrayal-mirror-privacy',
    name: '镜中秘密投影',
    playerView: (state, playerId) => ({
      eventStream: redactMirrorSecrets(state.sys.eventStream, playerId),
      undo: redactMirrorSecrets(state.sys.undo, playerId),
      log: redactMirrorSecrets(state.sys.log, playerId),
    }),
  };
}
