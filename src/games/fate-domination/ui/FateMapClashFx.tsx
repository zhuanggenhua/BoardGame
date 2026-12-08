import { useEffect, useRef } from 'react';
import { subscribeFxFrame } from '../../../engine/fx/frameClock';
import { FGO_WEAPON_TRACE_TIMING, type BattleScreenPoint, type BattleWeapon, type WeaponTrace } from '../fgo-runtime/fgoBattleWeapon';
import { FATE_HIT_FX_DURATION, paintFateBattleFx } from './fateBattleFxPaint';

interface Props {
    from: BattleScreenPoint;
    to: BattleScreenPoint;
    weapon?: BattleWeapon;
    shape?: 'slash' | 'thrust';
    strikeDelaySec?: number;
    impactDelaySec?: number;
}

const STRIKE_WINDOW = FGO_WEAPON_TRACE_TIMING.fadeEnd + 0.1;

/** Reuse Fate's canvas slash & radial spark renderer oriented along any pawn clash vector. */
export function FateMapClashFx({
    from,
    to,
    weapon = 'sword',
    shape = 'slash',
    strikeDelaySec = 0.3,
    impactDelaySec = 0.44,
}: Props) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return;

        let elapsed = 0;
        let width = 0;
        let height = 0;
        const resize = () => {
            width = canvas.clientWidth;
            height = canvas.clientHeight;
            const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.max(1, Math.round(width * pixelRatio));
            canvas.height = Math.max(1, Math.round(height * pixelRatio));
            context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        };
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(canvas);

        const traceFrames: WeaponTrace['frames'] = [];
        const totalDuration = Math.max(strikeDelaySec + STRIKE_WINDOW, impactDelaySec + FATE_HIT_FX_DURATION);
        const unsubscribe = subscribeFxFrame(({ deltaSec }) => {
            elapsed += deltaSec;
            if (width <= 0 || height <= 0) return;
            context.clearRect(0, 0, width, height);

            const fromPxX = (from.x * width) / 100;
            const fromPxY = (from.y * height) / 100;
            const toPxX = (to.x * width) / 100;
            const toPxY = (to.y * height) / 100;
            const dx = toPxX - fromPxX;
            const dy = toPxY - fromPxY;
            const dist = Math.max(80, Math.hypot(dx, dy));
            const angle = Math.atan2(dy, dx);
            const midX = (fromPxX + toPxX) / 2;
            const midY = (fromPxY + toPxY) / 2;

            // Orient horizontal strike coordinate space along the actual pawn-to-pawn vector.
            const strikeElapsed = elapsed - strikeDelaySec;
            if (strikeElapsed >= 0 && strikeElapsed <= STRIKE_WINDOW) {
                const progress = Math.min(1, strikeElapsed / 0.16);
                const startFrac = Math.max(0, progress - 0.24);
                const halfDist = Math.max(90, dist * 0.9);
                const boxW = Math.max(260, halfDist * 2.2);
                const boxH = Math.max(200, height * 0.72);
                const localFromX = 50 - (halfDist / boxW) * 50;
                const localToX = 50 + (halfDist / boxW) * 50;
                const bx = localFromX + (localToX - localFromX) * startFrac;
                const tx = localFromX + (localToX - localFromX) * progress;

                traceFrames.push({
                    time: strikeElapsed - 0.06,
                    blades: [{ id: 'map-clash', base: { x: bx, y: 50 }, tip: { x: tx, y: 50 } }],
                });
                if (traceFrames.length > 14) traceFrames.shift();

                context.save();
                context.translate(midX, midY);
                context.rotate(angle);
                context.translate(-boxW / 2, -boxH / 2);
                paintFateBattleFx(
                    context,
                    {
                        kind: 'strike',
                        weapon,
                        shape,
                        from: { x: localFromX, y: 50 },
                        to: { x: localToX, y: 50 },
                        at: { x: 64, y: 50 },
                        trace: { now: strikeElapsed - 0.06, frames: traceFrames },
                        turnId: 1,
                    },
                    strikeElapsed,
                    boxW,
                    boxH,
                );
                context.restore();
            }

            const impactElapsed = elapsed - impactDelaySec;
            if (impactElapsed >= 0 && impactElapsed <= FATE_HIT_FX_DURATION) {
                paintFateBattleFx(
                    context,
                    {
                        kind: 'impact',
                        at: to,
                        flip: dx < 0,
                        turnId: 1,
                    },
                    impactElapsed,
                    width,
                    height,
                );
            }

            if (elapsed >= totalDuration) {
                unsubscribe();
                observer.disconnect();
            }
        });

        return () => {
            unsubscribe();
            observer.disconnect();
        };
    }, [from, impactDelaySec, shape, strikeDelaySec, to, weapon]);

    return (
        <canvas
            ref={canvasRef}
            className="fd-map-clash-fx-canvas"
            data-testid="fate-map-clash-fx"
            aria-hidden="true"
        />
    );
}
