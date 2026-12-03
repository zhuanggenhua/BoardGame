import React from 'react';
import { useTranslation } from 'react-i18next';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

export const MapViewportControls: React.FC<{
    disabled?: boolean;
    zoom?: number;
    onReset: () => void;
}> = ({ onReset, disabled = false, zoom = 1 }) => {
    const { t } = useTranslation('game-qidahen');
    return (
        <div
            className="pointer-events-auto absolute right-[16px] z-40 flex h-[40px] items-center overflow-hidden rounded-[6px] border"
            data-testid="qidahen-map-viewport-controls"
            data-ui-anchor="right-top"
            style={{
                top: 'calc(10px + var(--qidahen-mobile-top-inset, 0px))',
                borderColor: 'rgba(197,160,96,0.4)',
                background: '#1a120e',
                boxShadow: 'inset 0 1px 0 rgba(255,236,196,0.06)',
            }}
        >
            <span
                className="flex h-full min-w-[50px] items-center justify-center border-r px-2.5 text-[12.5px] font-semibold tabular-nums"
                data-testid="qidahen-map-scale"
                style={{
                    color: '#dfba7a',
                    borderColor: 'rgba(197,160,96,0.28)',
                }}
            >
                {Math.round(zoom * 100)}%
            </span>
            <button
                type="button"
                data-testid="qidahen-map-zoom-reset"
                disabled={disabled}
                className="inline-flex h-full min-w-[56px] items-center justify-center px-3 text-[13px] font-semibold tracking-[0.04em] transition hover:bg-[#261b15] active:translate-y-0.5 disabled:opacity-45"
                onClick={onReset}
                style={{
                    color: '#efe0be',
                }}
            >
                {t('devtools.regionMaskTool.compactBoundaryStats.reset', { defaultValue: '复位' })}
            </button>
        </div>
    );
};
