import { useLayoutEffect, useRef } from 'react';

export function useClearDecision(enabled: boolean, clear: () => void) {
    const action=useRef(clear);
    useLayoutEffect(()=>{action.current=clear},[clear]);
    useLayoutEffect(() => {
        if (!enabled) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return;
            e.preventDefault();
            action.current();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [enabled]);
}

