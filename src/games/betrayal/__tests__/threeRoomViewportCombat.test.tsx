/* @vitest-environment happy-dom */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventStreamEntry } from '../../../engine/types';

const sceneController = {
    onStateChange: undefined as ((status: 'ready' | 'error', counts: { explorers: number; monsters: number; detail: number; triangles: number }) => void) | undefined,
};

vi.mock('three', async () => {
    const actual = await vi.importActual<typeof import('three')>('three');
    class MockWebGLRenderer {
        domElement = document.createElement('canvas');
        outputColorSpace = '';
        capabilities = { getMaxAnisotropy: () => 1 };
        setPixelRatio = vi.fn();
        setSize = vi.fn();
        dispose = vi.fn();
    }
    return { ...actual, WebGLRenderer: MockWebGLRenderer };
});

vi.mock('../threeRoomCamera', () => ({
    createBetrayalRoomCamera: () => ({
        camera: {},
        useBounds: vi.fn(),
        focus: vi.fn(),
        dispose: vi.fn(),
    }),
}));

vi.mock('../threeRoomScene', () => ({
    createBetrayalThreeScene: (_renderer: unknown, _camera: unknown, onStateChange: typeof sceneController.onStateChange) => {
        sceneController.onStateChange = onStateChange;
        return {
            update: vi.fn(),
            renderSoon: vi.fn(),
            pickObject: vi.fn(),
            completePendingGirlTransfer: vi.fn(),
            setHighlights: vi.fn(),
            setHovered: vi.fn(),
            hasFigure: vi.fn(() => true),
            getMarkerScreenBounds: vi.fn(),
            getFigureScreenBounds: vi.fn(() => ({ min: { x: 0.2, y: 0.2 }, max: { x: 0.3, y: 0.3 }, headY: 0.2 })),
            getFigureHitPoint: vi.fn(),
            dispose: vi.fn(),
        };
    },
}));

vi.mock('../pixiRoomViewportSurface', () => ({
    BetrayalPixiRoomViewport: React.forwardRef<HTMLDivElement, { children?: React.ReactNode }>((props, ref) => (
        <div ref={ref} data-testid="betrayal-pixi-fallback-viewport">{props.children}</div>
    )),
}));

vi.mock('../../../components/common/media/OptimizedImage', () => ({
    OptimizedImage: (props: { onReady?: () => void; 'data-asset-src'?: string }) => {
        React.useEffect(() => {
            props.onReady?.();
        }, [props.onReady]);
        return <img data-testid="mock-steal-card-image" data-asset-src={props['data-asset-src']} alt="" />;
    },
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

import { resolveRoomCanvasLayout } from '../roomMapModel';
import { BetrayalRoomViewport } from '../threeRoomViewportSurface';
import { useSceneCombatMotion } from '../useSceneCombatMotion';

function CombatViewportHarness({ entries }: { entries: EventStreamEntry[] }) {
    const [viewportReady, setViewportReady] = React.useState(false);
    const combatMotion = useSceneCombatMotion(entries, false, 0, viewportReady);
    return (
        <div data-testid="combat-harness-state" data-active-motion={combatMotion ? `${combatMotion.id}:${combatMotion.kind}` : 'none'}>
            <BetrayalRoomViewport
                manor={{ rooms: [], floor: 'ground', layout: resolveRoomCanvasLayout([]), neighbours: new Map(), passengers: [], stairs: new Map(), reduced: false }}
                sprites={[]}
                figures={new Map()}
                paths={[]}
                markers={[]}
                combatMotion={combatMotion}
                combatRevision={0}
                interactionBlocked={false}
                width={800}
                height={600}
                focusPoint={null}
                onPresentationReadyChange={setViewportReady}
                ariaLabel="map"
            >{null}</BetrayalRoomViewport>
        </div>
    );
}

describe('BetrayalRoomViewport combat motion fault injection', () => {
    const originalWebGL2 = (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext;

    beforeEach(() => {
        vi.useFakeTimers();
        sceneController.onStateChange = undefined;
        Object.defineProperty(globalThis, 'WebGL2RenderingContext', {
            value: function WebGL2RenderingContext() {},
            configurable: true,
        });
        if (!Element.prototype.animate) {
            Element.prototype.animate = vi.fn(() => ({
                onfinish: null,
                cancel: vi.fn(),
            })) as unknown as typeof Element.prototype.animate;
        } else {
            vi.spyOn(Element.prototype, 'animate').mockImplementation(() => ({
                onfinish: null,
                cancel: vi.fn(),
            }) as unknown as Animation);
        }
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        if (originalWebGL2 === undefined) {
            delete (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext;
        } else {
            Object.defineProperty(globalThis, 'WebGL2RenderingContext', {
                value: originalWebGL2,
                configurable: true,
            });
        }
    });

    it('卡面加载成功后若 WebGL 丢失切换降级渲染，偷卡动效必须提示错误并出队以放行后续动作', () => {
        const entries: EventStreamEntry[] = [
            {
                id: 1,
                event: {
                    type: 'MUMMY_ATTACK_REWARD_RESOLVED',
                    payload: { choice: 'steal', stolenCardId: 'dynamite', defenderPlayerId: '0', monsterId: 'mummy' },
                    timestamp: 1,
                },
            },
            {
                id: 2,
                event: {
                    type: 'MONSTER_ATTACK_HERO_RESOLVED',
                    payload: { monsterId: 'mummy', targetPlayerId: '0' },
                    timestamp: 2,
                },
            },
        ];

        const { rerender } = render(<CombatViewportHarness entries={[]} />);
        act(() => {
            sceneController.onStateChange?.('ready', { explorers: 1, monsters: 1, detail: 1, triangles: 100 });
        });
        rerender(<CombatViewportHarness entries={entries} />);

        expect(screen.getByTestId('combat-harness-state').getAttribute('data-active-motion')).toBe('0:1:steal');
        expect(screen.getByTestId('mock-steal-card-image')).toBeTruthy();

        act(() => {
            screen.getByTestId('betrayal-three-map-canvas').dispatchEvent(new Event('webglcontextlost'));
        });
        act(() => {
            vi.advanceTimersByTime(10);
        });

        expect(screen.getByTestId('betrayal-pixi-fallback-viewport')).toBeTruthy();
        expect(screen.getByTestId('betrayal-combat-model-error')).toBeTruthy();
        expect(screen.getByTestId('combat-harness-state').getAttribute('data-active-motion')).toBe('0:2:attack');
        act(() => {
            vi.advanceTimersByTime(1250);
        });
        expect(screen.getByTestId('combat-harness-state').getAttribute('data-active-motion')).toBe('none');
    });

    it('场景加载很慢时，攻击动效不得在画布可见前提前播完', () => {
        const entries: EventStreamEntry[] = [
            {
                id: 1,
                event: {
                    type: 'MONSTER_ATTACK_HERO_RESOLVED',
                    payload: { monsterId: 'mummy', targetPlayerId: '0' },
                    timestamp: 1,
                },
            },
        ];

        const { rerender } = render(<CombatViewportHarness entries={[]} />);
        rerender(<CombatViewportHarness entries={entries} />);

        const canvas = screen.getByTestId('betrayal-three-map-canvas');
        expect(canvas.style.visibility).toBe('hidden');
        expect(screen.getByTestId('combat-harness-state').getAttribute('data-active-motion')).toBe('none');

        // 模拟场景资源加载超过 2 秒（超过单次攻击动画 1100ms 时长）
        act(() => {
            vi.advanceTimersByTime(2200);
        });
        expect(canvas.style.visibility).toBe('hidden');

        // 场景就绪、画布真正可见后，攻击动效才应开始并在画布上呈现
        act(() => {
            sceneController.onStateChange?.('ready', { explorers: 1, monsters: 1, detail: 1, triangles: 100 });
        });
        expect(canvas.style.visibility).toBe('visible');
        expect(screen.getByTestId('combat-harness-state').getAttribute('data-active-motion')).toBe('0:1:attack');

        act(() => {
            vi.advanceTimersByTime(1250);
        });
        expect(screen.getByTestId('combat-harness-state').getAttribute('data-active-motion')).toBe('none');
    });
});
