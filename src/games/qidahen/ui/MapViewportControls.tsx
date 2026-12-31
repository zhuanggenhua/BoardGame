import React from 'react';
import { useTranslation } from 'react-i18next';
import type { CampaignView } from './CampaignMap';

import { RotateCcw, RotateCw } from 'lucide-react';
import { initialOrbit, type Orbit } from './campaignTerrain';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';

type CameraCommand = 'left' | 'right' | 'tilt' | Orbit;
export function useCampaignOrbit() {
    const [orbit, setOrbit] = React.useState(initialOrbit);
    const [target, setTarget] = React.useState(initialOrbit);
    const current = React.useRef(orbit);
    const turnCamera = (command: CameraCommand) =>
        setTarget((old) => {
            if (typeof command !== 'string') return command;
            if (command === 'tilt')
                return { ...old, tilt: old.tilt > 0.9 ? 0.23 : old.tilt < 0.3 ? initialOrbit.tilt : 1.04 };
            return { ...old, yaw: old.yaw + ((command === 'left' ? -1 : 1) * Math.PI) / 6 };
        });
    React.useEffect(() => {
        const from = current.current;
        if (from === target) return;
        const start = performance.now(),
            reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let id: number;
        function frame(now: number) {
            const t = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / 650));
            const ease = t * t * (3 - 2 * t);
            current.current =
                t === 1
                    ? target
                    : {
                          yaw: from.yaw + (target.yaw - from.yaw) * ease,
                          tilt: from.tilt + (target.tilt - from.tilt) * ease,
                      };
            setOrbit(current.current);
            if (t < 1) id = requestAnimationFrame(frame);
        }
        id = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(id);
    }, [target]);
    const dragCamera = React.useCallback((next:Orbit) => {
        current.current=next;
        setTarget(next);
        setOrbit(next);
    },[]);
    return { orbit, turnCamera, dragCamera };
}

export const MapViewportControls: React.FC<{
    compassRef: React.RefObject<HTMLButtonElement | null>;
    yaw: number;
    view: CampaignView;
    onView?: (view: CampaignView) => void;
    disabled?: boolean;
    onTurn?: (command: CameraCommand) => void;
    zoom?: number;
    onReset: () => void;
}> = ({ compassRef, yaw, view, onView, onReset, onTurn, disabled = false, zoom = 1 }) => {
    const { t } = useTranslation('game-qidahen');
    return (
        <div
            className="qh-lens"
            data-testid="qidahen-map-viewport-controls"
            data-ui-anchor="right-top"
            style={{
                right: QIDAHEN_OPTION_B_GEOMETRY.viewportControlsRight,
                height: QIDAHEN_OPTION_B_GEOMETRY.topBarHeight,
            }}
        >
            {onTurn &&
                (['left', 'tilt', 'right'] as const).map((direction) => {
                    const Icon = direction === 'left' ? RotateCcw : RotateCw;
                    const title = { left: t('board.map.camera_left'), right: t('board.map.camera_right'), tilt: t('board.map.camera_tilt') }[direction];
                    return (
                        <button
                            key={direction}
                            type="button"
                            data-testid={`qidahen-orbit-${direction}`}
                            disabled={disabled}
                            onClick={() => onTurn(direction)}
                            aria-label={title}
                            title={t('board.map.cameraDragHint', { title })}
                            ref={direction === 'tilt' ? compassRef : undefined}
                            className={direction === 'tilt' ? 'qh-camera qh-compass' : 'qh-camera'}
                        >
                            {direction === 'tilt' ? (
                                <svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
                                    <circle cx="24" cy="24" r="21" fill="#0d2020" stroke="currentColor" />
                                    <g style={{transformOrigin:'center', transform:'rotate(var(--preview-yaw, '+yaw+'rad))'}}>
                                        <path d="M5 24h38M12 12l24 24M12 36l24-24" stroke="currentColor" opacity=".55"/>
                                        <path d="M24 4L31 26L24 23L17 26Z" fill="#cf4330" stroke="#f7ce89"/>
                                        <path d="M24 44L17 26L24 23L31 26Z" fill="#f5dfac"/>
                                        <circle cx="24" cy="24" r="3" fill="#382316" stroke="#fbe1ad"/>
                                    </g>
                                </svg>
                            ) : <Icon size={19} />}
                        </button>
                    );
                })}
            {onView &&
                (['terrain', 'control'] as const).map((mode) => (
                    <button
                        type="button"
                        key={mode}
                        aria-pressed={mode === view}
                        disabled={disabled}
                        data-testid={`qidahen-view-${mode}`}
                        onClick={() => onView(mode)}
                        className="qh-view"
                    >
                        {t(`board.map.${mode}`)}
                    </button>
                ))}
            <span className="qh-scale" data-testid="qidahen-map-scale">
                {Math.round(zoom * 100)}%
            </span>
            <button
                type="button"
                data-testid="qidahen-map-zoom-reset"
                disabled={disabled}
                onClick={onReset}
            >
                {t('devtools.regionMaskTool.compactBoundaryStats.reset', { defaultValue: '复位' })}
            </button>
        </div>
    );
};
