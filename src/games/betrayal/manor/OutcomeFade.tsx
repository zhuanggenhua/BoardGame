import React from 'react';
import { createPortal } from 'react-dom';
import './outcome.css';

// A local screen change never holds a match command or an acknowledgement.
export function OutcomeFade({ onCovered }: { onCovered: () => void }) {
    const layer = React.useRef<HTMLDivElement>(null);
    const finish = React.useRef(onCovered);
    React.useLayoutEffect(() => { finish.current = onCovered; });
    React.useLayoutEffect(() => {
        const node = layer.current!;
        if (!node.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            finish.current();
            return;
        }
        const cover = node.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 310, easing: 'ease-in-out', fill: 'forwards',
        });
        cover.onfinish = () => finish.current();
        return () => { cover.onfinish = null; cover.cancel(); };
    }, []);
    return createPortal(<div ref={layer} aria-hidden="true" className="manor-outcome-fade" />, document.body);
}
