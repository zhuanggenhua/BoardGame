import { useCallback, useEffect, useRef } from 'react';
import type { SoundKey } from '../../lib/audio/types';
import { playSound } from '../../lib/audio/useGameAudio';
import type { BetrayalCore } from './game';
import {
    MANOR_SFX, BETRAYAL_ATTACK_KEY, BETRAYAL_EXORCISE_FAILURE_KEY, BETRAYAL_EXORCISE_SUCCESS_KEY,
} from './audio.config';

const results = new Set<SoundKey>([
    MANOR_SFX.mirror, MANOR_SFX.gain, MANOR_SFX.spell, MANOR_SFX.shatter,
    MANOR_SFX.damage, BETRAYAL_ATTACK_KEY, BETRAYAL_EXORCISE_FAILURE_KEY, BETRAYAL_EXORCISE_SUCCESS_KEY,
]);

// The command resolves before the physical dice stop. Never announce a result during the throw.
export function useManorFeedback(core: BetrayalCore, viewer: string, roll: string | null | undefined,
    readable: boolean, revision: number) {
    const pending = useRef<{ roll: string; key: SoundKey; revision: number } | null>(null);
    const previous = useRef({ phase: core.phase, dead: core.scenarioRuntime.deadExplorerPlayerIds, revision });
    useEffect(() => {
        const prior = previous.current;
        const dead = core.scenarioRuntime.deadExplorerPlayerIds;
        previous.current = { phase: core.phase, dead, revision };
        if (prior.revision !== revision) {
            pending.current = null;
            return;
        }
        if (prior.phase !== 'endgame' && core.phase === 'endgame' && core.endgameResult) {
            playSound(core.endgameResult.winners.includes(viewer) ? MANOR_SFX.win : MANOR_SFX.lose);
        } else if (dead.some(id => !prior.dead.includes(id))) {
            playSound(MANOR_SFX.death);
        }
        const cue = pending.current;
        if (!cue) return;
        if (cue.roll !== roll || cue.revision !== revision) pending.current = null;
        else if (readable) {
            pending.current = null;
            playSound(cue.key);
        }
    }, [core, viewer, roll, readable, revision]);
    return useCallback((key: SoundKey) => {
        if (roll && !readable && results.has(key)) pending.current = { roll, key, revision };
        else playSound(key);
    }, [roll, readable, revision]);
}
