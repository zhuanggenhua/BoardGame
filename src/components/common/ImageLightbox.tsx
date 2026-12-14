import { PlatformIconButton } from './ui';
import './overlays/platform-media-viewer.css';
import { useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { UI_Z_INDEX } from '../../core';
import { useOverlaySecondaryZoom } from './overlays/useOverlaySecondaryZoom';

interface ImageLightboxProps {
    src: string | null;
    alt?: string;
    onClose: () => void;
}

/**
 * 通用图片灯箱组件 — 点击图片全屏预览，支持移动端双指/双击二次缩放与 PC 滚轮缩放，点击遮罩或按 Esc 关闭。
 * 用法：维护一个 `previewSrc` state，传入 src 即可。
 */
export default function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
    const { t } = useTranslation('common');
    const resolvedAlt = alt ?? t('imageLightbox.previewAlt');
    const overlayRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    const {
        zoomState,
        isZoomed,
        isDragging,
        resetZoom,
        zoomByStep,
        consumeRecentGesture,
        contentHandlers,
    } = useOverlaySecondaryZoom({
        enabled: true,
        isOpen: Boolean(src),
        overlayRef,
        contentRef,
    });

    const handleKeyDown = useCallback((e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
    }, [onClose]);

    useEffect(() => {
        if (!src) return;
        document.addEventListener('keydown', handleKeyDown);
        // 防止背景滚动
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = '';
        };
    }, [src, handleKeyDown]);

    const zoomPercent = Math.round(zoomState.scale * 100);

    return (
        <AnimatePresence>
            {src && (
                <motion.div
                    ref={overlayRef}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="fixed inset-0 flex items-center justify-center overflow-hidden bg-black/80 backdrop-blur-sm cursor-zoom-out"
                    style={{
                        zIndex: UI_Z_INDEX.magnify,
                        touchAction: isZoomed ? 'none' : undefined,
                    }}
                    data-secondary-zoom-enabled="true"
                    data-secondary-zoom-scale={zoomState.scale.toFixed(2)}
                    onClick={() => {
                        if (consumeRecentGesture()) return;
                        onClose();
                    }}
                >
                    <PlatformIconButton
                        onClick={onClose}
                        data-secondary-zoom-ignore="true"
                        className="platform-image-lightbox-close absolute top-4 right-4 z-30 p-2 text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors"
                        aria-label={t('imageLightbox.closePreview')}
                    >
                        <X size={20} />
                    </PlatformIconButton>
                    <div
                        ref={contentRef}
                        className={`inline-flex items-center justify-center ${isZoomed ? (isDragging ? 'cursor-grabbing select-none' : 'cursor-grab select-none') : 'cursor-default'}`}
                        style={
                            isZoomed
                                ? {
                                    transform: `translate3d(${zoomState.x}px, ${zoomState.y}px, 0) scale(${zoomState.scale})`,
                                    transformOrigin: 'center center',
                                    willChange: 'transform',
                                    touchAction: 'none',
                                }
                                : undefined
                        }
                        onClick={(e) => e.stopPropagation()}
                        {...contentHandlers}
                    >
                        <motion.img
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            src={src}
                            alt={resolvedAlt}
                            draggable={false}
                            className="max-w-[90vw] max-h-[90vh] object-contain shadow-2xl"
                        />
                    </div>
                    {isZoomed && (
                        <div
                            className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/25 bg-black/75 px-2 py-1 text-xs font-medium text-white shadow-xl backdrop-blur-sm"
                            data-secondary-zoom-ignore="true"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <button
                                type="button"
                                className="grid h-8 w-8 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
                                onClick={() => zoomByStep('out')}
                                aria-label={t('zoomOut', { defaultValue: '缩小' })}
                            >
                                <Minus aria-hidden="true" className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-white/95 transition-colors hover:bg-white/15 hover:text-white"
                                onClick={resetZoom}
                                aria-label={t('resetZoom', { defaultValue: '重置缩放' })}
                            >
                                <span className="tabular-nums">{zoomPercent}%</span>
                                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                            <button
                                type="button"
                                className="grid h-8 w-8 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
                                onClick={() => zoomByStep('in')}
                                aria-label={t('zoomIn', { defaultValue: '放大' })}
                            >
                                <Plus aria-hidden="true" className="h-4 w-4" />
                            </button>
                        </div>
                    )}
                </motion.div>
            )}
        </AnimatePresence>
    );
}
