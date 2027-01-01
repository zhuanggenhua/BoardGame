import React from 'react';
import { useTranslation } from 'react-i18next';
import type { QidahenFactionId } from '../domain/types';
import type { CampaignView } from './CampaignMap';

import { RotateCcw, RotateCw, Mountain } from 'lucide-react';
import { initialOrbit, type Orbit } from './campaignTerrain';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';

type CameraCommand = 'left' | 'right' | 'tilt' | Orbit;
// 屏幕 Y 向下。将南、西北、东北三方的腹地分别转到屏幕下方。
const homeOrbits: Record<QidahenFactionId, Orbit> = {
    ming: initialOrbit,
    mongol: { ...initialOrbit, yaw: -3 * Math.PI / 4 },
    jin: { ...initialOrbit, yaw: 3 * Math.PI / 4 },
};

export function useCampaignOrbit(viewer: QidahenFactionId | null) {
    const home = viewer ? homeOrbits[viewer] : initialOrbit;
    const [orbit, setOrbit] = React.useState(home);
    const [target, setTarget] = React.useState(home);
    const current = React.useRef(orbit);
    React.useLayoutEffect(() => {
        current.current = home;
        setOrbit(home);
        setTarget(home);
    }, [home]);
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
        const angle = target.yaw - from.yaw;
        const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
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
                          yaw: from.yaw + delta * ease,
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
    return { orbit, turnCamera, dragCamera, resetCamera: () => turnCamera(home) };
}

export const MapViewportControls: React.FC<{
    view: CampaignView;
    onView?: (view: CampaignView) => void;
    disabled?: boolean;
    onTurn?: (command: CameraCommand) => void;
    zoom?: number;
    onReset: () => void;
}> = ({ view, onView, onReset, onTurn, disabled = false, zoom = 1 }) => {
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
                    const Icon = { left: RotateCcw, right: RotateCw, tilt: Mountain }[direction];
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
                            className="qh-camera"
                        >
                            <Icon size={19} />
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
