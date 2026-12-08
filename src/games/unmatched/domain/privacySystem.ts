import type { EngineSystem } from '../../../engine/systems/types';
import type { UnmatchedCore } from './core-types';

/** 系统事件仍供权威端消费；投影不能向玩家暴露事件内的私有 core。 */
export const unmatchedPrivacySystem: EngineSystem<UnmatchedCore> = {
    id: 'unmatched-privacy', name: 'Unmatched 隐私投影', priority: 1000,
    playerView: state => ({
        eventStream: { ...state.sys.eventStream, entries: (state.sys.eventStream?.entries ?? []).map(entry => ({
            ...entry, event: { ...entry.event, payload: entry.event.type.startsWith('UNMATCHED_')
                ? { actionSummary: (entry.event.payload as { actionSummary?: string })?.actionSummary }
                : entry.event.payload },
        })) } as typeof state.sys.eventStream,
        refereeTrace: state.sys.refereeTrace ? { ...state.sys.refereeTrace, entries: [] } : undefined,
        undo: state.sys.undo ? { ...state.sys.undo, snapshots: [], snapshotCount: state.sys.undo.snapshots.length } : undefined,
        tutorial: state.sys.tutorial ? { ...state.sys.tutorial, checkpoints: [] } : undefined,
    }),
};
