import { useLayoutEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

/** 只读取真实手牌滚动容器，保留半露牌面和独立选中状态。 */
export function QidahenHandScrollControls({ dockRef, width, maxWidth, visibleHeight }: {
    dockRef: RefObject<HTMLDivElement | null>; width: number; maxWidth: string; visibleHeight: number;
}) {
    const { t } = useTranslation('game-qidahen');
    const [edges, setEdges] = useState({ overflow: false, left: false, right: false });
    useLayoutEffect(() => {
        const dock = dockRef.current;
        if (!dock) return;
        const update = () => {
            const maximum = Math.max(0, dock.scrollWidth - dock.clientWidth);
            const next = { overflow: maximum > 1, left: dock.scrollLeft > 1, right: dock.scrollLeft < maximum - 1 };
            setEdges(previous => previous.overflow === next.overflow && previous.left === next.left && previous.right === next.right ? previous : next);
        };
        update();
        dock.addEventListener('scroll', update, { passive: true });
        const observer = new ResizeObserver(update);
        observer.observe(dock);
        if (dock.firstElementChild) observer.observe(dock.firstElementChild);
        return () => { dock.removeEventListener('scroll', update); observer.disconnect(); };
    }, [dockRef]);
    if (!edges.overflow) return null;
    // 超出扇面容量时以完整牌边为翻页锚点，留一张牌作前后页的参照。
    const browse = (direction: 'left' | 'right') => {
        const dock = dockRef.current;
        if (!dock) return;
        const cards = Array.from(dock.querySelectorAll<HTMLElement>('.qidahen-hand-card'));
        const first = cards.at(0);
        const second = cards.at(1);
        if (!first || !second) return;
        const stride = second.offsetLeft - first.offsetLeft;
        const steps = Math.max(1, Math.floor((dock.clientWidth - first.offsetWidth) / stride));
        const anchor = Math.round(dock.scrollLeft / stride);
        const index = direction === 'left' ? anchor - steps : anchor + steps;
        dock.scrollTo({ left: index * stride, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    };
    return <div className="pointer-events-none absolute left-1/2 z-[90]" style={{ bottom: 0, width, maxWidth, height: visibleHeight, transform: 'translateX(-50%)' }}>
        {(['left', 'right'] as const).map(direction => <button key={direction} type="button"
            data-testid={'qidahen-hand-scroll-' + direction}
            aria-label={t(direction === 'left' ? 'board.handScroll.previous' : 'board.handScroll.next')}
            disabled={!edges[direction]}
            onClick={() => browse(direction)}
            className="pointer-events-auto absolute top-1/2 grid h-[88px] w-[88px] -translate-y-1/2 place-items-center disabled:cursor-default disabled:opacity-35"
            style={direction === 'left' ? { left: -88 } : { right: -88 }}>
            <span data-qidahen-hand-scroll-face className="grid h-16 w-11 place-items-center border-y border-[#c4a875] bg-[#10201fef] text-[36px] leading-none text-[#f5d99e] shadow-lg hover:bg-[#704023]">{direction === 'left' ? '‹' : '›'}</span>
        </button>)}
    </div>;
}
