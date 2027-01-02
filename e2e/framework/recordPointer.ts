import type { Page } from '@playwright/test';

/** Use viewport CSS coordinates so the marker scales with the captured page. */
export async function recordPointer(page: Page) {
    const handle = await page.evaluateHandle(() => {
        const layer = document.createElement('div');
        layer.setAttribute('aria-hidden', 'true');
        layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;user-select:none';
        const root = layer.attachShadow({ mode: 'closed' });
        const cursor = document.createElement('div');
        cursor.style.cssText = 'position:absolute;left:0;top:0;display:none;filter:drop-shadow(1px 2px 2px black)';
        cursor.innerHTML = '<svg width="23" height="29" viewBox="0 0 23 29"><path d="M1 1L21 16L12 17L17 26L12 28L8 19L1 25Z" fill="white" stroke="#10151a" stroke-width="1.8" stroke-linejoin="round"/></svg>';
        root.append(cursor);
        document.documentElement.append(layer);
        const events: { at:number; x:number; y:number; button:number; width:number; height:number }[] = [];
        const listeners = new AbortController();
        const options = { signal:listeners.signal, capture:true, passive:true };
        const move = (e: PointerEvent) => {
            cursor.style.display = 'block';
            cursor.style.transform = 'translate('+e.clientX+'px,'+e.clientY+'px)';
        };
        window.addEventListener('pointermove', move, options);
        window.addEventListener('pointerdown', e => {
            if (!e.isTrusted) return;
            move(e);
            const x=e.clientX, y=e.clientY;
            events.push({at:Date.now(), x, y, button:e.button, width:innerWidth, height:innerHeight});
            const ring = document.createElement('div');
            ring.style.cssText = 'position:absolute;width:44px;height:44px;box-sizing:border-box;border:3px solid #ffdf56;border-radius:50%;box-shadow:0 0 0 2px #171210,inset 0 0 0 1px #171210;left:'+(x-22)+'px;top:'+(y-22)+'px';
            const badge = document.createElement('span');
            badge.style.cssText = 'position:absolute;background:#ffdf56;color:#171210;border:2px solid #171210;border-radius:20px;font:800 16px/24px system-ui;text-align:center;min-width:24px;padding:0 2px;'+(y<55?'top:34px;':'bottom:34px;')+(x>innerWidth-64?'right:32px':'left:32px');
            badge.textContent = (e.button===2?'右':'') + events.length;
            ring.append(badge);
            root.append(ring);
            ring.animate([{opacity:1,transform:'scale(.8)'},{opacity:1,transform:'scale(1)',offset:.18},{opacity:1,offset:.8},{opacity:0}],900).onfinish=()=>ring.remove();
        }, options);
        return () => { listeners.abort(); layer.remove(); return events; };
    });
    return async () => {
        try { return await handle.evaluate(stop=>stop()); }
        finally { await handle.dispose(); }
    };
}
