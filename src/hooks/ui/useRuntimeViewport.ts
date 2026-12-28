import { useLayoutEffect, useRef, useState } from 'react';
import {
    MOBILE_MAX_VIEWPORT_WIDTH,
    detectMobileLayoutEngineCapabilities,
    resolveRuntimeLayoutScaleMetrics,
    resolveStableViewportSize,
    type RuntimeViewportSize,
} from '../../shared/mobileSupport';
import { isTextEntrySessionElement } from '../../lib/textEntry';
import { MOBILE_LANDSCAPE_DESIGN_VIEWPORT } from '../../shared/referenceViewports';

export interface RuntimeSafeAreaInsets {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

export interface RuntimeViewportMetrics extends RuntimeViewportSize {
    safeArea: RuntimeSafeAreaInsets;
    keyboardInsetBottom: number;
}

const EMPTY_SAFE_AREA: RuntimeSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const EMPTY_VIEWPORT: RuntimeViewportMetrics = { width: 0, height: 0, safeArea: EMPTY_SAFE_AREA, keyboardInsetBottom: 0 };
const MIN_KEYBOARD_INSET_PX = 72;
const DEFAULT_ROOT_DESIGN_WIDTH = 1280;
const DEFAULT_BOARD_SHELL_DESIGN_WIDTH = MOBILE_LANDSCAPE_DESIGN_VIEWPORT.width;
const DEFAULT_BOARD_SHELL_DESIGN_HEIGHT = MOBILE_LANDSCAPE_DESIGN_VIEWPORT.height;

const parseCssPixels = (value: string) => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

const parsePositiveDatasetNumber = (value: string | undefined) => {
    const parsed = Number.parseFloat(value ?? '');
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const readStableLayoutViewportHeight = () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return 0;
    }
    return Math.max(
        Number.isFinite(window.innerHeight) ? window.innerHeight : 0,
        Number.isFinite(document.documentElement.clientHeight) ? document.documentElement.clientHeight : 0,
    );
};

export const readRuntimeSafeAreaInsets = (): RuntimeSafeAreaInsets => {
    if (typeof window === 'undefined') {
        return EMPTY_SAFE_AREA;
    }

    const rootStyles = window.getComputedStyle(document.documentElement);
    return {
        top: parseCssPixels(rootStyles.getPropertyValue('--safe-area-top')),
        right: parseCssPixels(rootStyles.getPropertyValue('--safe-area-right')),
        bottom: parseCssPixels(rootStyles.getPropertyValue('--safe-area-bottom')),
        left: parseCssPixels(rootStyles.getPropertyValue('--safe-area-left')),
    };
};

interface RuntimeKeyboardInsetInput {
    visualViewportHeight?: number | null;
    visualViewportOffsetTop?: number | null;
    innerHeight?: number | null;
    documentClientHeight?: number | null;
    hasFocusedTextEntry?: boolean;
}

export const resolveRuntimeKeyboardInsetBottom = ({
    visualViewportHeight,
    visualViewportOffsetTop,
    innerHeight,
    documentClientHeight,
    hasFocusedTextEntry = false,
}: RuntimeKeyboardInsetInput): number => {
    if (!hasFocusedTextEntry) {
        return 0;
    }

    const resolvedVisualViewportHeight = typeof visualViewportHeight === 'number' && Number.isFinite(visualViewportHeight)
        ? visualViewportHeight
        : 0;
    const resolvedLayoutViewportHeight = Math.max(
        typeof innerHeight === 'number' && Number.isFinite(innerHeight) ? innerHeight : 0,
        typeof documentClientHeight === 'number' && Number.isFinite(documentClientHeight) ? documentClientHeight : 0,
    );
    if (resolvedVisualViewportHeight <= 0 || resolvedLayoutViewportHeight <= 0) {
        return 0;
    }

    const offsetTop = typeof visualViewportOffsetTop === 'number' && Number.isFinite(visualViewportOffsetTop)
        ? Math.max(0, visualViewportOffsetTop)
        : 0;
    const inset = Math.round(resolvedLayoutViewportHeight - (resolvedVisualViewportHeight + offsetTop));
    return inset >= MIN_KEYBOARD_INSET_PX ? inset : 0;
};

export const readRuntimeViewportMetrics = (
    previous: RuntimeViewportMetrics = EMPTY_VIEWPORT,
): RuntimeViewportMetrics => {
    if (typeof window === 'undefined') {
        return previous;
    }

    const visualViewport = window.visualViewport;
    const viewport = resolveStableViewportSize(
        previous,
        visualViewport ? { width: visualViewport.width, height: visualViewport.height } : undefined,
        { width: window.innerWidth, height: window.innerHeight },
        {
            width: document.documentElement.clientWidth,
            height: document.documentElement.clientHeight,
        },
    );
    const keyboardInsetBottom = resolveRuntimeKeyboardInsetBottom({
        visualViewportHeight: visualViewport?.height,
        visualViewportOffsetTop: visualViewport?.offsetTop,
        innerHeight: window.innerHeight,
        documentClientHeight: document.documentElement.clientHeight,
        hasFocusedTextEntry: isTextEntrySessionElement(document.activeElement),
    });

    return {
        ...viewport,
        safeArea: readRuntimeSafeAreaInsets(),
        keyboardInsetBottom,
    };
};

export const readLiveRuntimeKeyboardInsetBottom = (options: { hasFocusedTextEntry?: boolean } = {}): number => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return 0;
    }

    return resolveRuntimeKeyboardInsetBottom({
        visualViewportHeight: window.visualViewport?.height,
        visualViewportOffsetTop: window.visualViewport?.offsetTop,
        innerHeight: window.innerHeight,
        documentClientHeight: document.documentElement.clientHeight,
        hasFocusedTextEntry: options.hasFocusedTextEntry ?? isTextEntrySessionElement(document.activeElement),
    });
};

const areRuntimeViewportMetricsEqual = (
    left: RuntimeViewportMetrics,
    right: RuntimeViewportMetrics,
) => {
    return left.width === right.width
        && left.height === right.height
        && left.safeArea.top === right.safeArea.top
        && left.safeArea.right === right.safeArea.right
        && left.safeArea.bottom === right.safeArea.bottom
        && left.safeArea.left === right.safeArea.left
        && left.keyboardInsetBottom === right.keyboardInsetBottom;
};

const setLayoutEngineDataset = (layoutMode: 'legacy' | 'modern', enabled: boolean) => {
    if (typeof document === 'undefined') return;
    [document.documentElement, document.body].forEach((target) => {
        if (!target) return;
        if (!enabled) {
            if (target.hasAttribute('data-mobile-layout-engine')) target.removeAttribute('data-mobile-layout-engine');
            return;
        }
        if (target.dataset.mobileLayoutEngine !== layoutMode) target.dataset.mobileLayoutEngine = layoutMode;
    });
};

const removeStyleIfPresent = (root: HTMLElement, name: string) => {
    if (root.style.getPropertyValue(name)) root.style.removeProperty(name);
};

const clearRuntimeScaleVars = (root: HTMLElement, preserveLayoutUnits = false) => {
    removeStyleIfPresent(root, '--mobile-root-design-width');
    removeStyleIfPresent(root, '--mobile-root-scale');
    removeStyleIfPresent(root, '--mobile-root-inverse-scale');
    removeStyleIfPresent(root, '--mobile-root-logical-height');
    if (!preserveLayoutUnits) {
        removeStyleIfPresent(root, '--mobile-layout-inline-unit');
        removeStyleIfPresent(root, '--mobile-layout-block-unit');
    }
};

const clearBoardShellVars = (root: HTMLElement) => {
    removeStyleIfPresent(root, '--mobile-board-shell-canvas-width');
    removeStyleIfPresent(root, '--mobile-board-shell-canvas-height');
    removeStyleIfPresent(root, '--mobile-board-shell-design-width');
    removeStyleIfPresent(root, '--mobile-board-shell-design-height');
    removeStyleIfPresent(root, '--mobile-board-shell-reference-width');
    removeStyleIfPresent(root, '--mobile-board-shell-reference-height');
    removeStyleIfPresent(root, '--mobile-board-shell-scale');
    removeStyleIfPresent(root, '--mobile-board-shell-inverse-scale');
    removeStyleIfPresent(root, '--mobile-board-shell-logical-height');
    removeStyleIfPresent(root, '--mobile-board-shell-inline-unit');
    removeStyleIfPresent(root, '--mobile-board-shell-block-unit');
    removeStyleIfPresent(root, '--mobile-board-shell-offset-x');
    removeStyleIfPresent(root, '--mobile-board-shell-offset-y');
};

const resolveBoardShellScaleMetrics = (
    viewport: RuntimeViewportSize | RuntimeViewportMetrics,
    layout: {
        fit?: 'contain' | 'width' | 'height';
        designWidth?: number;
        designHeight?: number;
        referenceWidth?: number;
        referenceHeight?: number;
        minLogicalHeight?: number;
        minReadableScale?: number;
    },
) => {
    const hasExplicitDesignWidth = layout.designWidth !== undefined;
    const designWidth = layout.designWidth ?? DEFAULT_BOARD_SHELL_DESIGN_WIDTH;
    const designHeight = layout.designHeight ?? (hasExplicitDesignWidth ? undefined : DEFAULT_BOARD_SHELL_DESIGN_HEIGHT);
    if (layout.fit && layout.referenceWidth && layout.referenceHeight) {
        const referenceWidth = Math.max(1, layout.referenceWidth);
        const referenceHeight = Math.max(1, layout.referenceHeight);
        const safeArea = 'safeArea' in viewport ? viewport.safeArea : EMPTY_SAFE_AREA;
        const availableWidth = Math.max(1, viewport.width - safeArea.left - safeArea.right);
        const availableHeight = Math.max(1, viewport.height - safeArea.top - safeArea.bottom);
        const widthScale = availableWidth / referenceWidth;
        const heightScale = availableHeight / referenceHeight;
        const scale = Math.max(0.01, layout.fit === 'width' ? widthScale
            : layout.fit === 'height' ? heightScale : Math.min(widthScale, heightScale));
        // 手机采样分辨率与PC排版坐标分开；文字、留白、图标和面板只经历同一变换。
        return {
            designWidth, designHeight,
            canvasWidth: referenceWidth, canvasHeight: referenceHeight,
            referenceWidth, referenceHeight,
            scale, inverseScale: 1 / scale,
            logicalHeight: referenceHeight,
            inlineUnit: referenceWidth / 100, blockUnit: referenceHeight / 100,
            offsetX: safeArea.left + Math.max(0, (availableWidth - referenceWidth * scale) / 2),
            offsetY: safeArea.top + Math.max(0, (availableHeight - referenceHeight * scale) / 2),
        };
    }
    if (designHeight) {
        const safeDesignWidth = Math.max(1, designWidth);
        const safeDesignHeight = Math.max(1, designHeight);
        const safeReferenceWidth = Math.max(1, layout.referenceWidth ?? safeDesignWidth);
        const safeReferenceHeight = Math.max(1, layout.referenceHeight ?? safeDesignHeight);
        const scale = Math.max(0.01, Math.min(
            viewport.width / safeDesignWidth,
            viewport.height / safeDesignHeight,
        ));
        const inverseScale = 1 / scale;
        const renderedWidth = safeDesignWidth * scale;
        const renderedHeight = safeDesignHeight * scale;

        return {
            designWidth: safeDesignWidth,
            designHeight: safeDesignHeight,
            referenceWidth: safeReferenceWidth,
            referenceHeight: safeReferenceHeight,
            scale,
            inverseScale,
            logicalHeight: safeDesignHeight,
            inlineUnit: safeReferenceWidth / 100,
            blockUnit: safeReferenceHeight / 100,
            offsetX: Math.max(0, (viewport.width - renderedWidth) / 2),
            offsetY: Math.max(0, (viewport.height - renderedHeight) / 2),
        };
    }

    const widthMetrics = resolveRuntimeLayoutScaleMetrics(viewport, designWidth);
    const minLogicalHeight = layout.minLogicalHeight;
    if (!minLogicalHeight) {
        const referenceWidth = Math.max(1, layout.referenceWidth ?? widthMetrics.referenceWidth);
        const referenceHeight = layout.referenceHeight ? Math.max(1, layout.referenceHeight) : undefined;
        return {
            ...widthMetrics,
            designHeight: undefined,
            referenceWidth,
            referenceHeight,
            inlineUnit: referenceWidth / 100,
            ...(referenceHeight ? { blockUnit: referenceHeight / 100 } : {}),
            offsetX: 0,
            offsetY: 0,
        };
    }

    const heightScale = Math.max(0.01, viewport.height / minLogicalHeight);
    const minReadableScale = layout.minReadableScale ?? 0.01;
    const scale = Math.min(widthMetrics.scale, Math.max(minReadableScale, heightScale));
    const inverseScale = 1 / scale;
    const renderedWidth = widthMetrics.designWidth * scale;
    const renderedHeight = viewport.height;

    return {
        ...widthMetrics,
        designHeight: undefined,
        referenceWidth: Math.max(1, layout.referenceWidth ?? widthMetrics.referenceWidth),
        referenceHeight: layout.referenceHeight ? Math.max(1, layout.referenceHeight) : undefined,
        scale,
        inverseScale,
        logicalHeight: viewport.height * inverseScale,
        inlineUnit: Math.max(1, layout.referenceWidth ?? widthMetrics.referenceWidth) / 100,
        blockUnit: layout.referenceHeight
            ? Math.max(1, layout.referenceHeight) / 100
            : (viewport.height * inverseScale) / 100,
        offsetX: Math.max(0, (viewport.width - renderedWidth) / 2),
        offsetY: Math.max(0, (viewport.height - renderedHeight) / 2),
    };
};

export const applyRuntimeViewportCssVars = (
    viewport: RuntimeViewportSize | RuntimeViewportMetrics,
    options: {
        layoutEngineCapabilities?: ReturnType<typeof detectMobileLayoutEngineCapabilities>;
    } = {},
) => {
    if (typeof document === 'undefined') return;
    if (viewport.width <= 0 || viewport.height <= 0) return;

    const root = document.documentElement;
    const setRootStyle = (name: string, value: string) => {
        if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    };
    const layoutEngineCapabilities = options.layoutEngineCapabilities ?? detectMobileLayoutEngineCapabilities();
    const keyboardInsetBottom = 'keyboardInsetBottom' in viewport
        ? Math.max(0, viewport.keyboardInsetBottom)
        : 0;
    const stableLayoutViewportHeight = readStableLayoutViewportHeight();
    const previousLayoutViewportHeight = parseCssPixels(root.style.getPropertyValue('--layout-viewport-height'));
    const nextLayoutViewportHeight = keyboardInsetBottom > 0
        ? Math.max(viewport.height, stableLayoutViewportHeight, previousLayoutViewportHeight)
        : Math.max(viewport.height, stableLayoutViewportHeight);
    setRootStyle('--runtime-viewport-width', `${viewport.width}px`);
    setRootStyle('--runtime-viewport-height', `${viewport.height}px`);
    setRootStyle('--layout-viewport-height', `${nextLayoutViewportHeight}px`);
    setRootStyle('--keyboard-inset-height', `${keyboardInsetBottom}px`);
    const keyboardVisible = keyboardInsetBottom > 0 ? 'true' : 'false';
    if (root.dataset.keyboardVisible !== keyboardVisible) root.dataset.keyboardVisible = keyboardVisible;

    const gamePageTarget = document.body?.dataset.gamePage === 'true'
        ? document.body
        : document.documentElement.dataset.gamePage === 'true'
            ? document.documentElement
            : document.querySelector<HTMLElement>('[data-game-page="true"]');
    setLayoutEngineDataset(layoutEngineCapabilities.layoutMode, Boolean(gamePageTarget));
    const isLandscapeMobileViewport = viewport.width <= MOBILE_MAX_VIEWPORT_WIDTH && viewport.width > viewport.height;
    const mobileLayoutPreset = gamePageTarget?.dataset.mobileLayoutPreset;
    const mobileProfile = gamePageTarget?.dataset.mobileProfile;
    const shouldUseBoardShellScale = mobileLayoutPreset === 'board-shell'
        && viewport.width <= MOBILE_MAX_VIEWPORT_WIDTH
        && (
            (mobileProfile === 'landscape-adapted' && isLandscapeMobileViewport)
            || (mobileProfile === 'portrait-adapted' && viewport.height > viewport.width)
        );

    if (gamePageTarget && isLandscapeMobileViewport) {
        const rootScaleMetrics = resolveRuntimeLayoutScaleMetrics(viewport, DEFAULT_ROOT_DESIGN_WIDTH);
        setRootStyle('--mobile-root-design-width', `${rootScaleMetrics.designWidth}px`);
        setRootStyle('--mobile-root-scale', rootScaleMetrics.scale.toFixed(6));
        setRootStyle('--mobile-root-inverse-scale', rootScaleMetrics.inverseScale.toFixed(6));
        setRootStyle('--mobile-root-logical-height', `${rootScaleMetrics.logicalHeight.toFixed(3)}px`);
        if (!shouldUseBoardShellScale) {
            setRootStyle('--mobile-layout-inline-unit', `${rootScaleMetrics.inlineUnit.toFixed(4)}px`);
            setRootStyle('--mobile-layout-block-unit', `${rootScaleMetrics.blockUnit.toFixed(4)}px`);
        }
    } else {
        clearRuntimeScaleVars(root, shouldUseBoardShellScale);
    }

    if (!shouldUseBoardShellScale) {
        clearBoardShellVars(root);
        return;
    }

    const shellScaleMetrics = resolveBoardShellScaleMetrics(viewport, {
        fit: gamePageTarget?.dataset.mobileBoardShellFit === 'width'
            || gamePageTarget?.dataset.mobileBoardShellFit === 'height'
            || gamePageTarget?.dataset.mobileBoardShellFit === 'contain'
            ? gamePageTarget.dataset.mobileBoardShellFit : undefined,
        designWidth: parsePositiveDatasetNumber(gamePageTarget?.dataset.mobileBoardShellDesignWidth),
        designHeight: parsePositiveDatasetNumber(gamePageTarget?.dataset.mobileBoardShellDesignHeight),
        referenceWidth: parsePositiveDatasetNumber(gamePageTarget?.dataset.mobileBoardShellReferenceWidth),
        referenceHeight: parsePositiveDatasetNumber(gamePageTarget?.dataset.mobileBoardShellReferenceHeight),
        minLogicalHeight: parsePositiveDatasetNumber(gamePageTarget?.dataset.mobileBoardShellMinLogicalHeight),
        minReadableScale: parsePositiveDatasetNumber(gamePageTarget?.dataset.mobileBoardShellMinReadableScale),
    });
    setRootStyle('--mobile-board-shell-design-width', `${shellScaleMetrics.designWidth}px`);
    if ('canvasWidth' in shellScaleMetrics && shellScaleMetrics.canvasWidth) {
        setRootStyle('--mobile-board-shell-canvas-width', `${shellScaleMetrics.canvasWidth}px`);
        setRootStyle('--mobile-board-shell-canvas-height', `${shellScaleMetrics.canvasHeight}px`);
    } else {
        removeStyleIfPresent(root, '--mobile-board-shell-canvas-width');
        removeStyleIfPresent(root, '--mobile-board-shell-canvas-height');
    }
    setRootStyle('--mobile-board-shell-reference-width', `${shellScaleMetrics.referenceWidth}px`);
    if (shellScaleMetrics.designHeight) {
        setRootStyle('--mobile-board-shell-design-height', `${shellScaleMetrics.designHeight}px`);
    } else {
        removeStyleIfPresent(root, '--mobile-board-shell-design-height');
    }
    if (shellScaleMetrics.referenceHeight) {
        setRootStyle('--mobile-board-shell-reference-height', `${shellScaleMetrics.referenceHeight}px`);
    } else {
        removeStyleIfPresent(root, '--mobile-board-shell-reference-height');
    }
    setRootStyle('--mobile-board-shell-scale', shellScaleMetrics.scale.toFixed(6));
    setRootStyle('--mobile-board-shell-inverse-scale', shellScaleMetrics.inverseScale.toFixed(6));
    setRootStyle('--mobile-board-shell-logical-height', `${shellScaleMetrics.logicalHeight.toFixed(3)}px`);
    setRootStyle('--mobile-board-shell-inline-unit', `${shellScaleMetrics.inlineUnit.toFixed(4)}px`);
    setRootStyle('--mobile-board-shell-block-unit', `${shellScaleMetrics.blockUnit.toFixed(4)}px`);
    setRootStyle('--mobile-board-shell-offset-x', `${shellScaleMetrics.offsetX.toFixed(3)}px`);
    setRootStyle('--mobile-board-shell-offset-y', `${shellScaleMetrics.offsetY.toFixed(3)}px`);
    setRootStyle('--mobile-layout-inline-unit', `${shellScaleMetrics.inlineUnit.toFixed(4)}px`);
    setRootStyle('--mobile-layout-block-unit', `${shellScaleMetrics.blockUnit.toFixed(4)}px`);
};

interface UseRuntimeViewportOptions {
    syncCssVars?: boolean;
}

export const useRuntimeViewport = (
    options: UseRuntimeViewportOptions = {},
): RuntimeViewportMetrics => {
    const { syncCssVars = true } = options;
    const [viewport, setViewport] = useState<RuntimeViewportMetrics>(() => readRuntimeViewportMetrics());
    const viewportRef = useRef(viewport);
    // 首次渲染及游戏参数变化都要通知依赖缩放值的消费者，不能只比较视口宽高。
    const pendingLayoutRefreshRef = useRef(true);
    const pendingViewportUpdateTimerRef = useRef<number | null>(null);
    const delayedViewportUpdateTimerRefs = useRef<number[]>([]);

    useLayoutEffect(() => {
        if (!syncCssVars) {
            return;
        }
        applyRuntimeViewportCssVars(viewport);
    }, [syncCssVars, viewport]);

    useLayoutEffect(() => {
        if (typeof window === 'undefined') {
            return undefined;
        }

        const visualViewport = window.visualViewport;
        const flushViewportUpdate = () => {
            if (pendingViewportUpdateTimerRef.current != null) {
                window.clearTimeout(pendingViewportUpdateTimerRef.current);
            }
            pendingViewportUpdateTimerRef.current = null;
            const next = readRuntimeViewportMetrics(viewportRef.current);
            const layoutChanged = pendingLayoutRefreshRef.current;
            pendingLayoutRefreshRef.current = false;
            if (!layoutChanged && areRuntimeViewportMetricsEqual(viewportRef.current, next)) return;
            viewportRef.current = next;
            // Fab 等在 render 中读取该 CSS 值，必须先同步，避免本次渲染继续使用旧比例。
            if (syncCssVars) applyRuntimeViewportCssVars(next);
            setViewport(next);
        };
        const scheduleViewportUpdate = () => {
            if (pendingViewportUpdateTimerRef.current != null) {
                return;
            }
            pendingViewportUpdateTimerRef.current = window.setTimeout(flushViewportUpdate, 0);
        };
        const scheduleDelayedViewportUpdate = () => {
            flushViewportUpdate();
            [80, 240, 600].forEach((delay) => {
                const timer = window.setTimeout(flushViewportUpdate, delay);
                delayedViewportUpdateTimerRefs.current.push(timer);
            });
        };

        scheduleViewportUpdate();
        // CSS媒体查询在本帧生效；先同步壳层尺寸，绘制者才能在同帧使用正确画布。
        window.addEventListener('resize', flushViewportUpdate);
        window.addEventListener('orientationchange', scheduleDelayedViewportUpdate);
        visualViewport?.addEventListener('resize', flushViewportUpdate);

        const attributeObserver = typeof MutationObserver === 'function'
            ? new MutationObserver((mutations) => {
                if (!mutations.some((mutation) => mutation.type === 'attributes'
                    && mutation.attributeName
                    && (mutation.target as Element).getAttribute(mutation.attributeName) !== mutation.oldValue)) {
                    return;
                }
                pendingLayoutRefreshRef.current = true;
                scheduleViewportUpdate();
            })
            : null;

        attributeObserver?.observe(document.documentElement, {
            attributes: true,
            attributeOldValue: true,
            attributeFilter: [
                'data-game-page',
                'data-game-id',
                'data-mobile-profile',
                'data-mobile-layout-preset',
                'data-preferred-orientation',
                'data-mobile-board-shell-design-width',
                'data-mobile-board-shell-fit',
                'data-mobile-board-shell-design-height',
                'data-mobile-board-shell-reference-width',
                'data-mobile-board-shell-reference-height',
                'data-mobile-board-shell-min-logical-height',
                'data-mobile-board-shell-min-readable-scale',
            ],
        });
        if (document.body) {
            attributeObserver?.observe(document.body, {
                attributes: true,
                attributeOldValue: true,
                attributeFilter: [
                    'data-game-page',
                    'data-game-id',
                    'data-mobile-profile',
                    'data-mobile-layout-preset',
                    'data-preferred-orientation',
                    'data-mobile-board-shell-design-width',
                    'data-mobile-board-shell-fit',
                    'data-mobile-board-shell-design-height',
                    'data-mobile-board-shell-reference-width',
                    'data-mobile-board-shell-reference-height',
                    'data-mobile-board-shell-min-logical-height',
                    'data-mobile-board-shell-min-readable-scale',
                ],
            });
        }

        return () => {
            if (pendingViewportUpdateTimerRef.current != null) {
                window.clearTimeout(pendingViewportUpdateTimerRef.current);
                pendingViewportUpdateTimerRef.current = null;
            }
            delayedViewportUpdateTimerRefs.current.forEach((timer) => window.clearTimeout(timer));
            delayedViewportUpdateTimerRefs.current = [];
            window.removeEventListener('resize', flushViewportUpdate);
            window.removeEventListener('orientationchange', scheduleDelayedViewportUpdate);
            visualViewport?.removeEventListener('resize', flushViewportUpdate);
            attributeObserver?.disconnect();
            pendingLayoutRefreshRef.current = true;
        };
    }, [syncCssVars]);

    return viewport;
};
