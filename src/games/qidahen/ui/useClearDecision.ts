import { useEffect } from 'react';

export function useClearDecision(enabled: boolean, clear: () => void) {
    useEffect(() => {
        if (!enabled) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return;
            e.preventDefault();
            clear();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [enabled, clear]);
}

