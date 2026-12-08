import { useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import { UI_Z_INDEX } from '../../../core';
import { scheduleFxFrameCallback, type FxRendererProps } from '../../../engine/fx';
import { getMageWarsSpellCardAspectRatio, getMageWarsSpellCardName, getMageWarsSpellCardPreviewRef } from './cardAtlas';

export function SpellCounteredRenderer({ event, onImpact, onComplete }: FxRendererProps) {
    const { t } = useTranslation('game-mage-wars');
    const callbacks = useRef({ onImpact, onComplete });
    callbacks.current = { onImpact, onComplete };
    const reducedMotion = useReducedMotion();
    const [box, setBox] = useState({ left: 16, width: typeof window === 'undefined' ? 800 : window.innerWidth - 32, top: 88 });
    useLayoutEffect(() => {
        const update = () => {
            const arena = document.querySelector('[data-testid="mage-wars-arena-stage"]')?.getBoundingClientRect();
            const left = Math.max(16, (arena?.left ?? 16) + 12);
            const right = Math.min(window.innerWidth - 16, (arena?.right ?? window.innerWidth - 16) - 12);
            const top = Math.max((arena?.top ?? 60) + 16, 76);
            setBox({ left, width: Math.max(240, right - left), top });
        };
        update();
        const cancelImpact = scheduleFxFrameCallback(900, () => callbacks.current.onImpact?.());
        const cancelComplete = scheduleFxFrameCallback(2400, () => callbacks.current.onComplete?.());
        return () => { cancelImpact(); cancelComplete(); };
    }, []);

    const responseCardId = event.params?.responseCardId;
    const spellCardId = event.params?.spellCardId;
    if (typeof responseCardId !== 'number' || typeof spellCardId !== 'number') return null;
    const response = getMageWarsSpellCardPreviewRef(responseCardId);
    const spell = getMageWarsSpellCardPreviewRef(spellCardId);
    if (!response || !spell) return null;
    const responseName = getMageWarsSpellCardName(responseCardId) ?? '';
    const spellName = getMageWarsSpellCardName(spellCardId) ?? '';
    const card = (previewRef: typeof response) => (
        <CardPreview previewRef={previewRef} className="h-full w-full rounded-md" alt="" />
    );
    const overlay = (
        <div
            className="pointer-events-none fixed flex justify-center px-4"
            style={{ left: box.left, width: box.width, top: box.top, zIndex: UI_Z_INDEX.overlayRaised }}
            data-testid="mage-wars-fx-spell-countered"
        >
            <div className="relative flex items-center gap-6 rounded-xl border border-cyan-300/50 bg-stone-950/90 px-6 py-4 shadow-[0_12px_36px_rgba(0,0,0,0.78)]">
                <motion.div className="absolute left-1/2 top-1/2 rounded-full border-4 border-cyan-100/90" style={{ width: 100, height: 100, marginLeft: -50, marginTop: -50 }}
                    initial={{ opacity: 0.4, scale: 0.3 }} animate={{ opacity: [0.4, 1, 0], scale: [0.3, 2.2, 3.6] }} transition={{ duration: 1.8 }} />
                <motion.div className="grid justify-items-center gap-1"
                    initial={{ opacity: 1, scale: 0.96 }} animate={{ opacity: 1, scale: 1.04 }} transition={{ duration: 0.35 }}>
                    <div style={{ width: 'clamp(90px, 8.5vw, 138px)', aspectRatio: getMageWarsSpellCardAspectRatio(responseCardId) ?? 0.7 }}>{card(response)}</div>
                    <span className="text-xs font-bold text-cyan-200">{t('releaseUi.counterTriggered', { name: responseName })}</span>
                </motion.div>
                <span className="text-sm font-black tracking-wider text-cyan-300">✕</span>
                <motion.div className="grid justify-items-center gap-1" data-testid="mage-wars-fx-spell-countered-target"
                    initial={{ opacity: 1, scale: 0.98 }}
                    animate={reducedMotion ? { opacity: [1, 0] } : { opacity: [1, 1, 0.85, 0], scale: [0.98, 1.04, 0.9, 0.7], rotate: [0, 0, 8, 22], x: [0, 0, 24, 100] }}
                    transition={{ duration: 2.1, times: reducedMotion ? undefined : [0, 0.55, 0.78, 1] }}>
                    <div style={{ width: 'clamp(90px, 8.5vw, 138px)', aspectRatio: getMageWarsSpellCardAspectRatio(spellCardId) ?? 0.7 }}>{card(spell)}</div>
                    <span className="text-xs font-bold text-rose-300">{t('releaseUi.countered', { name: spellName })}</span>
                </motion.div>
            </div>
        </div>
    );
    return typeof document === 'undefined' ? overlay : createPortal(overlay, document.body);
}
