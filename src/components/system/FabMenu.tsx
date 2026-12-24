import { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence, useDragControls, useMotionValue } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { PulseGlow } from '../common/animations/PulseGlow';
import { getHudPortalRoot, UI_Z_INDEX } from '../../core';
import { OverlayLayerProvider } from '../common/overlays/OverlayLayerContext';
import { MOBILE_MAX_VIEWPORT_WIDTH } from '../../shared/mobileSupport';
import { useDocumentScrollLock } from '../../hooks/ui/useDocumentScrollLock';
import { useRuntimeViewport } from '../../hooks/ui/useRuntimeViewport';
import { logger } from '../../lib/logger';
import { readLocalStorageItem, removeLocalStorageItem, writeLocalStorageItem } from '../../lib/browserStorage';
import { shouldAllowFabDragFromTarget } from './fabDrag';
import { resolveExpandedFabLayout } from './fabLayout';
import './global-hud.css';
import { resolveFabStoredPosition, serializeFabPositionPercent } from './fabPosition';
import {
    readBoardShellCanvasSizeValue,
    readBoardShellOffsetPixelValue,
    readBoardShellScaleValue,
} from '../../shared/runtimeLayoutUnits';

export interface FabAction {
    id: string;
    icon: ReactNode;
    label: string;
    onClick?: () => void;
    content?: ReactNode | ((context: FabPanelRenderContext) => ReactNode); // 侧边面板内容
    color?: string;      // 颜色覆盖
    active?: boolean;    // 通知提示
    onActivate?: (isActive: boolean) => void;
    preview?: ReactNode; // 通知简略信息
    mobilePopoverVerticalAnchor?: 'button' | 'column' | 'viewport';
}

export type FabPanelRenderContext = {
    closePanel: () => void;
};

export type FabMenuPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

interface FabMenuProps {
    className?: string;
    items: FabAction[];
    position?: FabMenuPosition;
    initialOffset?: { left?: number; top?: number };
    isDark?: boolean;
    variant?: 'classic' | 'platform';
    /** 覆盖悬浮球整体层级（默认 UI_Z_INDEX.hud） */
    zIndex?: number;
    /** 可选的位置存储键；游戏内特殊布局可用独立键，避免共享位置挡住主操作区。 */
    storageKey?: string;
    legacyOffsetStorageKey?: string;
    hudPlacement?: 'in-shell' | 'portal';
    movePanelsWithMenu?: boolean;
    closeOnOutsideClick?: boolean;
}

const FabGroupDragContext = createContext<{
    controls: ReturnType<typeof useDragControls>;
    x: ReturnType<typeof useMotionValue<number>>;
    y: ReturnType<typeof useMotionValue<number>>;
    move: (dx: number, dy: number) => void;
} | null>(null);

// 内容随局面更新，拖拽宿主只随自己的几何和交互参数更新。
const FabMenuContentContext = createContext<ReactNode>(null);

type FabAlignment = { v: 'top' | 'bottom'; h: 'left' | 'right' };
type SafeAreaInsets = { top: number; right: number; bottom: number; left: number };
type FabPosition = { left: number; top: number };
type FabAnchorRect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const FAB_RECT_EPSILON = 0.5;
const FAB_EDGE_PEEK_SIZE_MOBILE = 32;
const FAB_EDGE_PEEK_SIZE_DESKTOP = 20;
const FAB_PANEL_GAP_MOBILE = 14;
const FAB_PANEL_GAP_DESKTOP = 10;
const HUD_FAB_POSITION_KEY = 'hud_fab_position';
const HUD_FAB_LEGACY_OFFSET_KEY = 'hud_fab_offset';
export const MOBILE_FAB_VISIBLE_ITEM_LIMIT = 7;

export type FabLayerZIndex = {
    panel: number;
    root: number;
    sheetBackdrop: number;
    sheet: number;
    floatingText: number;
};

export const resolveFabLayerZIndex = (baseZIndex: number = UI_Z_INDEX.hud): FabLayerZIndex => ({
    panel: baseZIndex + 1,
    root: baseZIndex + 2,
    sheetBackdrop: baseZIndex + 3,
    sheet: baseZIndex + 4,
    floatingText: baseZIndex + 5,
});

export interface FabAction {
    mobilePanelVariant?: 'popover' | 'sheet';
}

export const resolveFabSatellitesToRender = <T,>(items: T[]) => [...items].reverse();

/** board-shell 缩放时，固定尺寸 SVG 也需要按 inverse scale 补偿。 */
export const resolveFabIconScale = (isMobileViewport: boolean, layoutScale: number) => {
    if (!isMobileViewport) return 1;
    const resolvedLayoutScale = Number.isFinite(layoutScale) && layoutScale > 0 ? layoutScale : 1;
    return 0.92 / resolvedLayoutScale;
};

export const resolveMobileFabOverflowWarning = (
    items: Array<Pick<FabAction, 'id' | 'label'>>,
    isMobileViewport: boolean,
) => {
    if (!isMobileViewport || items.length <= MOBILE_FAB_VISIBLE_ITEM_LIMIT) {
        return null;
    }

    return {
        count: items.length,
        limit: MOBILE_FAB_VISIBLE_ITEM_LIMIT,
        itemIds: items.map((item) => item.id),
        labels: items.map((item) => item.label),
    };
};

export const shouldTrackFabButtonRect = ({
    showTooltip,
    showPreview,
    isActive,
    hasContent,
}: {
    showTooltip: boolean;
    showPreview: boolean;
    isActive: boolean;
    hasContent: boolean;
}) => showTooltip || showPreview || (isActive && hasContent);

export const areFabAnchorRectsEqual = (left: FabAnchorRect | null, right: FabAnchorRect | null) => {
    if (left === right) return true;
    if (!left || !right) return false;
    return Math.abs(left.left - right.left) < FAB_RECT_EPSILON
        && Math.abs(left.top - right.top) < FAB_RECT_EPSILON
        && Math.abs(left.right - right.right) < FAB_RECT_EPSILON
        && Math.abs(left.bottom - right.bottom) < FAB_RECT_EPSILON
        && Math.abs(left.width - right.width) < FAB_RECT_EPSILON
        && Math.abs(left.height - right.height) < FAB_RECT_EPSILON;
};

export const FabMenu = ({
    className = '',
    items,
    position: initialPosition = 'bottom-right',
    initialOffset,
    isDark = true,
    variant = 'classic',
    zIndex = UI_Z_INDEX.hud,
    storageKey = HUD_FAB_POSITION_KEY,
    legacyOffsetStorageKey = HUD_FAB_LEGACY_OFFSET_KEY,
    hudPlacement,
    movePanelsWithMenu = false,
    closeOnOutsideClick = false,
}: FabMenuProps) => {
    // 响应式尺寸
    const viewport = useRuntimeViewport();
    const viewportWidth = viewport.width;
    const viewportHeight = viewport.height;
    const safeAreaInsets: SafeAreaInsets = viewport.safeArea;
    const isMobileViewport = viewportWidth > 0 && viewportWidth <= MOBILE_MAX_VIEWPORT_WIDTH;
    const layoutScale = hudPlacement === 'in-shell' ? readBoardShellScaleValue() : 1;
    const layoutOrigin = hudPlacement === 'in-shell' ? readBoardShellOffsetPixelValue() : { x: 0, y: 0 };
    const boardShellCanvasSize = hudPlacement === 'in-shell' ? readBoardShellCanvasSizeValue() : { width: undefined, height: undefined };
    const iconScale = resolveFabIconScale(isMobileViewport, layoutScale);
    const layoutViewportWidth = viewportWidth / layoutScale;
    const layoutViewportHeight = viewportHeight / layoutScale;
    const layoutSafeAreaInsets: SafeAreaInsets = {
        top: safeAreaInsets.top / layoutScale,
        right: safeAreaInsets.right / layoutScale,
        bottom: safeAreaInsets.bottom / layoutScale,
        left: safeAreaInsets.left / layoutScale,
    };
    const shellBounds = useMemo(() => (
        isMobileViewport && boardShellCanvasSize.width && boardShellCanvasSize.height
            ? {
                left: layoutOrigin.x / layoutScale,
                top: layoutOrigin.y / layoutScale,
                right: layoutOrigin.x / layoutScale + boardShellCanvasSize.width,
                bottom: layoutOrigin.y / layoutScale + boardShellCanvasSize.height,
            }
            : null
    ), [boardShellCanvasSize.height, boardShellCanvasSize.width, isMobileViewport, layoutOrigin.x, layoutOrigin.y, layoutScale]);
    const layoutBounds = useMemo(() => shellBounds ?? ({
        left: 0,
        top: 0,
        right: layoutViewportWidth,
        bottom: layoutViewportHeight,
    }), [layoutViewportHeight, layoutViewportWidth, shellBounds]);
    const layoutInsets = useMemo(() => shellBounds
        ? { top: 0, right: 0, bottom: 0, left: 0 }
        : layoutSafeAreaInsets, [layoutSafeAreaInsets.bottom, layoutSafeAreaInsets.left, layoutSafeAreaInsets.right, layoutSafeAreaInsets.top, shellBounds]);
    const dockedButtonSize = (isMobileViewport ? 44 : 48) / layoutScale;
    const dockedButtonGap = (isMobileViewport ? 8 : 12) / layoutScale;
    const expandedButtonSize = dockedButtonSize;
    const expandedButtonGap = dockedButtonGap;
    const edgePadding = (isMobileViewport ? 12 : 32) / layoutScale;
    const screenEdgePadding = isMobileViewport ? 12 : 32;
    const edgePeekSize = (isMobileViewport ? FAB_EDGE_PEEK_SIZE_MOBILE : FAB_EDGE_PEEK_SIZE_DESKTOP) / layoutScale;
    
    const [isOpen, setIsOpen] = useState(false);
    const [activeItemId, setActiveItemId] = useState<string | null>(null);
    const prevActiveItemIdRef = useRef<string | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [fabPosition, setFabPosition] = useState<FabPosition | null>(null);
    const dragX = useMotionValue(0);
    const dragY = useMotionValue(0);
    const groupDragControls = useDragControls();
    const didDragRef = useRef(false);
    const [isDragging, setIsDragging] = useState(false);
    const [liveDragOffset, setLiveDragOffset] = useState({ x: 0, y: 0 });
    const renderButtonSize = isOpen ? expandedButtonSize : dockedButtonSize;
    const renderButtonGap = isOpen ? expandedButtonGap : dockedButtonGap;
    const lastMobileOverflowWarningKeyRef = useRef<string | null>(null);

    // 动态对齐状态
    const [alignment, setAlignment] = useState<FabAlignment>({ v: 'bottom', h: 'right' });
    const tooltipPortalRoot = useMemo(() => {
        if (typeof document === 'undefined') return null;
        return document.getElementById('modal-root') ?? document.body;
    }, []);
    const activeItem = useMemo(
        () => items.find((item) => item.id === activeItemId) ?? null,
        [activeItemId, items],
    );
    const shouldLockDocumentScroll = isOpen
        && isMobileViewport
        && activeItem?.mobilePanelVariant === 'sheet'
        && Boolean(activeItem.content);
    useDocumentScrollLock(shouldLockDocumentScroll);

    const normalizePosition = useCallback((target: FabPosition) => ({
        left: Number.isFinite(target.left) ? target.left : 0,
        top: Number.isFinite(target.top) ? target.top : 0,
    }), []);

    const clampPosition = useCallback((
        target: FabPosition,
        options?: { allowOverflow?: boolean; resolvedButtonSize?: number },
    ) => {
        if (layoutViewportWidth <= 0 || layoutViewportHeight <= 0) {
            return target;
        }
        const allowOverflow = options?.allowOverflow ?? true;
        const resolvedButtonSize = options?.resolvedButtonSize ?? dockedButtonSize;
        const minLeft = allowOverflow
            ? layoutBounds.left + edgePeekSize - resolvedButtonSize
            : layoutBounds.left + edgePadding + layoutInsets.left;
        const minTop = allowOverflow
            ? layoutBounds.top + edgePeekSize - resolvedButtonSize
            : layoutBounds.top + edgePadding + layoutInsets.top;
        const maxLeft = allowOverflow
            ? Math.max(minLeft, layoutBounds.right - edgePeekSize)
            : Math.max(minLeft, layoutBounds.right - resolvedButtonSize - edgePadding - layoutInsets.right);
        const maxTop = allowOverflow
            ? Math.max(minTop, layoutBounds.bottom - edgePeekSize)
            : Math.max(minTop, layoutBounds.bottom - resolvedButtonSize - edgePadding - layoutInsets.bottom);        return {
            left: Math.min(Math.max(target.left, minLeft), maxLeft),
            top: Math.min(Math.max(target.top, minTop), maxTop),
        };
    }, [dockedButtonSize, edgePadding, edgePeekSize, layoutBounds.bottom, layoutBounds.left, layoutBounds.right, layoutBounds.top, layoutInsets.bottom, layoutInsets.left, layoutInsets.right, layoutInsets.top, layoutViewportHeight, layoutViewportWidth]);
    const getAlignmentForPosition = useCallback((target: FabPosition, resolvedButtonSize = dockedButtonSize): FabAlignment => {
        const centerY = (layoutBounds.top + layoutBounds.bottom) / 2;
        const centerX = (layoutBounds.left + layoutBounds.right) / 2;
        const anchorX = target.left + resolvedButtonSize / 2;
        const anchorY = target.top + resolvedButtonSize / 2;
        const v: FabAlignment['v'] = anchorY < centerY ? 'top' : 'bottom';
        const h: FabAlignment['h'] = anchorX < centerX ? 'right' : 'left';
        return { v, h };
    }, [dockedButtonSize, layoutBounds.bottom, layoutBounds.left, layoutBounds.right, layoutBounds.top]);

    const getInitialPosition = useCallback(() => {
        if (layoutViewportWidth <= 0 || layoutViewportHeight <= 0) {
            return { left: 0, top: 0 };
        }
        const minLeft = layoutBounds.left + edgePadding + layoutInsets.left;
        const minTop = layoutBounds.top + edgePadding + layoutInsets.top;
        const maxLeft = Math.max(minLeft, layoutBounds.right - dockedButtonSize - edgePadding - layoutInsets.right);
        const maxTop = Math.max(minTop, layoutBounds.bottom - dockedButtonSize - edgePadding - layoutInsets.bottom);
        // 默认位置往内偏移，不贴边
        const DEFAULT_INSET = Math.max(dockedButtonSize, 48);
        const basePosition = initialPosition === 'bottom-right'
            ? { left: maxLeft - DEFAULT_INSET, top: maxTop - DEFAULT_INSET }
            : initialPosition === 'bottom-left'
                ? { left: minLeft + DEFAULT_INSET, top: maxTop - DEFAULT_INSET }
                : initialPosition === 'top-right'
                    ? { left: maxLeft - DEFAULT_INSET, top: minTop + DEFAULT_INSET }
                    : { left: minLeft + DEFAULT_INSET, top: minTop + DEFAULT_INSET };
        return clampPosition({
            left: basePosition.left + (initialOffset?.left ?? 0),
            top: basePosition.top + (initialOffset?.top ?? 0),
        }, { allowOverflow: false });
    }, [clampPosition, dockedButtonSize, edgePadding, initialOffset?.left, initialOffset?.top, initialPosition, layoutBounds.bottom, layoutBounds.left, layoutBounds.right, layoutBounds.top, layoutInsets.bottom, layoutInsets.left, layoutInsets.right, layoutInsets.top, layoutViewportHeight, layoutViewportWidth]);

    // 加载保存的位置（支持百分比格式，兼容旧绝对坐标）
    useEffect(() => {
        if (layoutViewportWidth <= 0 || layoutViewportHeight <= 0) {
            return undefined;
        }
        const frameId = window.requestAnimationFrame(() => {
            try {
                const resolved = resolveFabStoredPosition({
                    savedPosition: readLocalStorageItem(storageKey),
                    legacyOffset: readLocalStorageItem(legacyOffsetStorageKey),
                    viewportWidth: layoutViewportWidth,
                    viewportHeight: layoutViewportHeight,
                    basePosition: getInitialPosition(),
                    normalizePosition,
                    clampPosition,
                    resolvedButtonSize: dockedButtonSize,
                });
                if (resolved.shouldPersist) {
                    writeLocalStorageItem(storageKey, JSON.stringify(resolved.percent));
                }
                if (resolved.clearLegacyOffset) {
                    removeLocalStorageItem(legacyOffsetStorageKey);
                }
                setFabPosition(resolved.position);
                setAlignment(getAlignmentForPosition(resolved.position, dockedButtonSize));
            } catch (error) {
                logger.error('FabMenu: 加载悬浮球位置失败', { error });
            }
        });

        return () => window.cancelAnimationFrame(frameId);
    }, [clampPosition, dockedButtonSize, getAlignmentForPosition, getInitialPosition, layoutViewportHeight, layoutViewportWidth, legacyOffsetStorageKey, normalizePosition, storageKey]);

    const moveGroup = useCallback((dx: number, dy: number) => {
        if (!fabPosition || layoutViewportWidth <= 0 || layoutViewportHeight <= 0) return;
        setIsDragging(false);
        const next = normalizePosition({
            left: fabPosition.left + dx / layoutScale,
            top: fabPosition.top + dy / layoutScale,
        });
        flushSync(() => {
            setFabPosition(next);
            setLiveDragOffset({ x: 0, y: 0 });
            setAlignment(getAlignmentForPosition(next, dockedButtonSize));
        });
        dragX.set(0);
        dragY.set(0);
        // 保存为百分比格式
        writeLocalStorageItem(
            storageKey,
            JSON.stringify(serializeFabPositionPercent(next, layoutViewportWidth, layoutViewportHeight)),
        );
    }, [dockedButtonSize, dragX, dragY, fabPosition, getAlignmentForPosition, layoutScale,
        layoutViewportHeight, layoutViewportWidth, normalizePosition, storageKey]);

    const handleDragStart = useCallback(() => {
        didDragRef.current = true;
        setIsDragging(true);
        setLiveDragOffset({ x: 0, y: 0 });
    }, []);

    const handleDrag = useCallback((_: any, info: any) => {
        if (movePanelsWithMenu) return;
        setLiveDragOffset({
            x: info.offset.x / layoutScale,
            y: info.offset.y / layoutScale,
        });
    }, [layoutScale, movePanelsWithMenu]);

    const handlePointerDownCapture = useCallback((event: React.PointerEvent) => {
        if (!shouldAllowFabDragFromTarget(event.target)) {
            return;
        }
        didDragRef.current = false;
    }, []);

    const handleMainClick = () => {
        if (didDragRef.current) {
            didDragRef.current = false;
            return;
        }

        const shouldDeferMainActivation = isMobileViewport && items[0]?.mobilePanelVariant === 'sheet';

        if (!isOpen) {
            // 第一次点击：展开菜单；移动端 sheet 主球不立刻弹层，避免挡住其他入口。
            setIsOpen(true);
            setActiveItemId(shouldDeferMainActivation ? null : items[0].id);
            return;
        }

        // 已展开时：
        // - 若当前没选中主球，则只"选中主球"（不折叠）
        // - 若已选中主球，再次点击才折叠
        if (activeItemId !== items[0].id) {
            setActiveItemId(items[0].id);
            return;
        }

        setIsOpen(false);
        setActiveItemId(null);
    };

    const handleSatelliteClick = (item: FabAction) => {
        if (didDragRef.current) {
            didDragRef.current = false;
            return;
        }
        if (item.content) {
            if (activeItemId === item.id) {
                setActiveItemId(null);
            } else {
                setActiveItemId(item.id);
            }
        } else {
            if (item.onClick) {
                setIsOpen(false);
                setActiveItemId(null);
                item.onClick();
            }
        }
    };

    // 已展开时不允许"点空白就折叠"，只能再次点击主球关闭；
    // 避免误触导致面板闪退。
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (!isOpen) return;
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                const target = event.target as HTMLElement;
                if (closeOnOutsideClick && target.closest('[data-fab-panel-interactive]')) return;
                if (!closeOnOutsideClick && target.closest('[role="dialog"]')) return;
                if (closeOnOutsideClick || activeItemId === null) {
                    setIsOpen(false);
                }
            }
        };
        if (isOpen) document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [activeItemId, isOpen, closeOnOutsideClick]);

    useEffect(() => {
        if (!fabPosition || layoutViewportWidth <= 0 || layoutViewportHeight <= 0) return;
        const handleResize = () => {
            // 从 localStorage 读取百分比，按新尺寸重新计算
            try {
                const resolved = resolveFabStoredPosition({
                    savedPosition: readLocalStorageItem(storageKey),
                    legacyOffset: null,
                    viewportWidth: layoutViewportWidth,
                    viewportHeight: layoutViewportHeight,
                    basePosition: fabPosition,
                    normalizePosition,
                    clampPosition,
                    resolvedButtonSize: dockedButtonSize,
                });
                if (resolved.shouldPersist) {
                    writeLocalStorageItem(storageKey, JSON.stringify(resolved.percent));
                }
                setFabPosition(resolved.position);
                setAlignment(getAlignmentForPosition(resolved.position, dockedButtonSize));
                return;
            } catch (error) {
                logger.error('FabMenu: 处理窗口缩放失败', { error });
            }
            // 降级：直接 clamp 当前位置
            const next = clampPosition(fabPosition, { allowOverflow: false, resolvedButtonSize: dockedButtonSize });
            setFabPosition(next);
            setAlignment(getAlignmentForPosition(next, dockedButtonSize));
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [clampPosition, dockedButtonSize, fabPosition, getAlignmentForPosition, layoutViewportHeight, layoutViewportWidth, normalizePosition, storageKey]);

    useEffect(() => {
        if (prevActiveItemIdRef.current === activeItemId) return;

        const prevItem = items.find((item) => item.id === prevActiveItemIdRef.current);
        if (prevItem?.onActivate) {
            prevItem.onActivate(false);
        }

        const nextItem = items.find((item) => item.id === activeItemId);
        if (nextItem?.onActivate) {
            nextItem.onActivate(true);
        }

        prevActiveItemIdRef.current = activeItemId;
    }, [activeItemId, items]);

    useEffect(() => {
        const warning = resolveMobileFabOverflowWarning(items, isMobileViewport);
        if (!warning) {
            lastMobileOverflowWarningKeyRef.current = null;
            return;
        }

        const warningKey = warning.itemIds.join('|');
        if (lastMobileOverflowWarningKeyRef.current === warningKey) {
            return;
        }

        lastMobileOverflowWarningKeyRef.current = warningKey;
        logger.warn('移动端悬浮球数量超过上限', {
            event: 'mobile_fab_visible_item_overflow',
            ...warning,
        });
    }, [isMobileViewport, items]);

    const getExpandedLayout = useCallback((target: FabPosition) => {
        const rawPosition = normalizePosition(target);
        return resolveExpandedFabLayout({
            position: rawPosition,
            alignment,
            satelliteCount: Math.max(items.length - 1, 0),
            buttonSize: expandedButtonSize,
            buttonGap: expandedButtonGap,
            viewportHeight: shellBounds ? layoutBounds.bottom : layoutViewportHeight,
            safeAreaTop: shellBounds ? layoutBounds.top : layoutSafeAreaInsets.top,
            safeAreaBottom: shellBounds
                ? Math.max(0, layoutViewportHeight - layoutBounds.bottom)
                : layoutSafeAreaInsets.bottom,
            getHorizontalAlignment: (resolvedPosition, resolvedButtonSize) => (
                getAlignmentForPosition(resolvedPosition, resolvedButtonSize).h
            ),
        });
    }, [
        alignment,
        items.length,
        expandedButtonGap,
        expandedButtonSize,
        getAlignmentForPosition,
        normalizePosition,
        layoutSafeAreaInsets.bottom,
        layoutSafeAreaInsets.top,
        layoutBounds.bottom,
        layoutBounds.top,
        layoutViewportHeight,
        shellBounds,
    ]);

    const renderLayout = useMemo(() => {
        if (!fabPosition) {
            return null;
        }
        if (!isOpen) {
            return {
                position: fabPosition,
                alignment,
                listOffset: { x: 0, y: 0 },
                columnCount: 1,
                itemsPerColumn: Math.max(items.length - 1, 1),
                columnGap: expandedButtonSize + Math.max(expandedButtonGap, 8),
            };
        }
        return getExpandedLayout(fabPosition);
    }, [alignment, fabPosition, getExpandedLayout, isOpen]);

    // Motion 的 drag 在每次组件更新时都会测量布局。让日志、聊天和通知直接
    // 更新下方的内容，避免在牌桌每次提交后为静止的悬浮球强制布局。
    const layerZIndex = resolveFabLayerZIndex(zIndex);
    const dragRoot = useMemo(() => renderLayout && (
        <motion.div
            ref={containerRef}
            className={`fixed font-sans ${className}`}
            initial={false}
            drag
            dragControls={groupDragControls}
            dragMomentum={false}
            onDragStart={handleDragStart}
            onDrag={handleDrag}
            onDragEnd={(_, info) => moveGroup(info.offset.x, info.offset.y)}
            onPointerDownCapture={handlePointerDownCapture}
            style={{
                left: renderLayout.position.left - layoutOrigin.x / layoutScale,
                top: renderLayout.position.top - layoutOrigin.y / layoutScale,
                x: dragX,
                y: dragY,
                zIndex: layerZIndex.root,
                touchAction: 'none',
                pointerEvents: 'auto',
            }}
            data-testid="fab-menu"
            data-feedback-exclude="true"
            data-fab-position={initialPosition}
            data-fab-storage-key={storageKey}
            data-hud-placement={hudPlacement}
        >
            <FabMenuContentContext.Consumer>{content => content}</FabMenuContentContext.Consumer>
        </motion.div>
    ), [className, dragX, dragY, groupDragControls, handleDrag, handleDragStart, handlePointerDownCapture,
        hudPlacement, initialPosition, layerZIndex.root, layoutOrigin.x, layoutOrigin.y, layoutScale,
        moveGroup, renderLayout, storageKey]);

    if (!renderLayout) return null;

    const renderPosition = renderLayout.position;
    const liveRenderPosition = {
        left: renderPosition.left + liveDragOffset.x,
        top: renderPosition.top + liveDragOffset.y,
    };
    const renderAlignment = renderLayout.alignment;
    // 主球和所有卫星共用屏幕坐标包围盒，portal面板从整列外侧展开。
    const columnSpan = (renderLayout.columnCount - 1) * renderLayout.columnGap;
    const menuLeft = liveRenderPosition.left - (renderAlignment.h === 'left' ? columnSpan : 0);
    const menuRight = liveRenderPosition.left + renderButtonSize + (renderAlignment.h === 'right' ? columnSpan : 0);
    const menuRowsHeight = isOpen ? Math.min(items.length - 1, renderLayout.itemsPerColumn) * (renderButtonSize + renderButtonGap) : 0;
    const menuTop = liveRenderPosition.top - (renderAlignment.v === 'bottom' ? menuRowsHeight : 0);
    const menuBottom = liveRenderPosition.top + renderButtonSize + (renderAlignment.v === 'top' ? menuRowsHeight : 0);
    const panelReferenceRect = {
        left: menuLeft * layoutScale, right: menuRight * layoutScale,
        top: menuTop * layoutScale, bottom: menuBottom * layoutScale,
        width: (menuRight - menuLeft) * layoutScale, height: (menuBottom - menuTop) * layoutScale,
    };
    const satellitesToRender = resolveFabSatellitesToRender(items.slice(1));

    const isPlatform = variant === 'platform';
    const hasAnyNotification = items.some((item) => item.active);
    const hasActiveItem = isOpen && activeItem !== null;
    // 波纹/辉光颜色跟随"选中态"同色系，避免不明显
    const glowColor = isPlatform
        ? 'rgba(213, 255, 0, 0.45)'
        : isDark
            ? 'rgba(0, 243, 255, 0.55)'
            : 'rgba(140, 123, 100, 0.85)';

    const menuContent = (
        <>
            {/* 主球：锚点，位置固定 */}
            <FabButtonSlot
                item={items[0]}
                isActive={activeItemId === items[0].id && isOpen}
                isHighlighted={!hasActiveItem || (activeItemId === items[0].id && isOpen)}
                onClick={handleMainClick}
                showGlow={!isOpen ? hasAnyNotification : Boolean(items[0].active)}
                isMain={true}
                isDark={isDark}
                isPlatform={isPlatform}
                alignment={renderAlignment}
                tooltipPortalRoot={tooltipPortalRoot}
                glowColor={glowColor}
                isDragging={isDragging}
                buttonSize={renderButtonSize}
                buttonGap={renderButtonGap}
                edgePadding={screenEdgePadding}
                safeAreaInsets={safeAreaInsets}
                isMobileViewport={isMobileViewport}
                viewportWidth={viewportWidth}
                viewportHeight={viewportHeight}
                iconScale={iconScale}
                panelAnchorPosition={liveRenderPosition}
                panelReferenceRect={panelReferenceRect}
                layerZIndex={layerZIndex}
                onRequestClose={() => {
                    setIsOpen(false);
                    setActiveItemId(null);
                }}
            />

            {/* 卫星按钮：绝对定位，相对主球偏移 */}
            <SatelliteList
                isOpen={isOpen}
                items={satellitesToRender}
                activeId={activeItemId}
                onItemClick={handleSatelliteClick}
                alignment={renderAlignment}
                isDark={isDark}
                isPlatform={isPlatform}
                tooltipPortalRoot={tooltipPortalRoot}
                glowColor={glowColor}
                isDragging={isDragging}
                fabPosition={liveRenderPosition}
                panelReferenceRect={panelReferenceRect}
                listOffset={renderLayout.listOffset}
                columnCount={renderLayout.columnCount}
                itemsPerColumn={renderLayout.itemsPerColumn}
                columnGap={renderLayout.columnGap}
                buttonSize={renderButtonSize}
                buttonGap={renderButtonGap}
                edgePadding={screenEdgePadding}
                safeAreaInsets={safeAreaInsets}
                isMobileViewport={isMobileViewport}
                viewportWidth={viewportWidth}
                viewportHeight={viewportHeight}
                iconScale={iconScale}
                layerZIndex={layerZIndex}
            />
        </>
    );
    const fabMenu = (
        <FabGroupDragContext.Provider value={movePanelsWithMenu ? { controls: groupDragControls, x: dragX, y: dragY, move: moveGroup } : null}>
            <FabMenuContentContext.Provider value={menuContent}>
                {dragRoot}
            </FabMenuContentContext.Provider>
        </FabGroupDragContext.Provider>
    );

    if (hudPlacement === 'in-shell') {
        const portalRoot = getHudPortalRoot();
        if (portalRoot) {
            return createPortal(
                <div
                    className="fixed"
                    data-feedback-exclude="true"
                    data-testid="fab-menu-shell-portal"
                    style={{
                        left: layoutOrigin.x,
                        top: layoutOrigin.y,
                        width: boardShellCanvasSize.width ?? layoutViewportWidth,
                        height: boardShellCanvasSize.height ?? layoutViewportHeight,
                        transform: `scale(${layoutScale})`,
                        transformOrigin: 'top left',
                        // Above the game/endgame overlays, but below regular dialogs.
                        zIndex: UI_Z_INDEX.globalHudFab,
                        pointerEvents: 'none',
                    }}
                >
                    {fabMenu}
                </div>,
                portalRoot,
            );
        }
    }

    return fabMenu;
};

const SatelliteList = ({
    isOpen,
    items,
    activeId,
    onItemClick,
    alignment,
    isDark,
    isPlatform,
    tooltipPortalRoot,
    glowColor,
    isDragging,
    fabPosition,
    listOffset,
    columnCount: resolvedColumnCount,
    itemsPerColumn: resolvedItemsPerColumn,
    columnGap: resolvedColumnGap,
    buttonSize,
    buttonGap,
    edgePadding,
    safeAreaInsets,
    isMobileViewport,
    viewportWidth,
    viewportHeight,
    iconScale,
    layerZIndex,
    panelReferenceRect,
}: any) => {
    const isButtonBottom = alignment.v === 'bottom';
    const isRightOpening = alignment.h === 'right';
    const columnCount = Math.max(1, Number(resolvedColumnCount ?? 1));
    const itemsPerColumn = Math.max(1, Number(resolvedItemsPerColumn ?? (items.length || 1)));
    const columnGap = Math.max(buttonSize + Math.max(buttonGap, 8), Number(resolvedColumnGap ?? 0));
    const itemGroups = Array.from({ length: columnCount }, (_, columnIndex) => (
        items.slice(columnIndex * itemsPerColumn, (columnIndex + 1) * itemsPerColumn)
    )).filter((group) => group.length > 0);
    const flexDirection = isButtonBottom ? 'flex-col-reverse' : 'flex-col';
    const rowDirection = isRightOpening ? 'row' : 'row-reverse';
    const alignItems = alignment.h === 'right' ? 'items-start' : 'items-end';
    const offset = buttonSize + buttonGap;

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    className={`absolute flex ${isButtonBottom ? 'items-end' : 'items-start'}`}
                    style={{
                        [isRightOpening ? 'left' : 'right']: 0,
                        [isButtonBottom ? 'bottom' : 'top']: offset,
                        flexDirection: rowDirection,
                        columnGap: itemGroups.length > 1 ? columnGap - buttonSize : 0,
                        transform: `translate(${listOffset?.x ?? 0}px, ${listOffset?.y ?? 0}px)`,
                    }}
                    initial="hidden"
                    animate="visible"
                    exit="hidden"
                    variants={{
                        hidden: { opacity: 0 },
                        visible: { opacity: 1, transition: { staggerChildren: 0.05 } }
                    }}
                >
                    {itemGroups.map((group, columnIndex) => (
                        <div
                            key={`fab-column-${columnIndex}`}
                            className={`flex ${flexDirection} ${alignItems}`}
                            style={{
                                gap: isMobileViewport ? buttonGap : Math.max(buttonGap, 12),
                            }}
                        >
                            {group.map((item: FabAction, index: number) => {
                                const distanceFromMain = index + 1;
                                const columnX = (isRightOpening ? 1 : -1) * columnIndex * columnGap;
                                const anchorPosition: FabPosition = {
                                    left: fabPosition.left + (listOffset?.x ?? 0) + columnX,
                                    top: isButtonBottom
                                        ? fabPosition.top + (listOffset?.y ?? 0) - distanceFromMain * (buttonSize + buttonGap)
                                        : fabPosition.top + (listOffset?.y ?? 0) + distanceFromMain * (buttonSize + buttonGap),
                                };

                                return (
                                    <FabButtonSlot
                                        key={item.id}
                                        item={item}
                                        isActive={activeId === item.id}
                                        isHighlighted={activeId === item.id}
                                        onClick={() => onItemClick(item)}
                                        showGlow={Boolean(item.active) && activeId !== item.id}
                                        isMain={false}
                                        isDark={isDark}
                                        isPlatform={isPlatform}
                                        alignment={alignment}
                                        tooltipPortalRoot={tooltipPortalRoot}
                                        glowColor={glowColor}
                                        isDragging={isDragging}
                                        buttonSize={buttonSize}
                                        buttonGap={buttonGap}
                                        edgePadding={edgePadding}
                                        safeAreaInsets={safeAreaInsets}
                                        isMobileViewport={isMobileViewport}
                                        viewportWidth={viewportWidth}
                                        viewportHeight={viewportHeight}
                                        iconScale={iconScale}
                                        panelAnchorPosition={anchorPosition}
                                        panelReferenceRect={panelReferenceRect}
                                        layerZIndex={layerZIndex}
                                        onRequestClose={() => onItemClick(item)}
                                    />
                                );
                            })}
                        </div>
                    ))}
                </motion.div>
            )}
        </AnimatePresence>
    );
};

const FabButtonSlot = ({
    item,
    isActive,
    isHighlighted,
    onClick,
    showGlow,
    isMain,
    isDark,
    isPlatform,
    alignment,
    tooltipPortalRoot,
    glowColor,
    isDragging,
    buttonSize,
    buttonGap,
    edgePadding,
    safeAreaInsets,
    isMobileViewport,
    viewportWidth,
    viewportHeight,
    iconScale,
    panelAnchorPosition,
    panelReferenceRect,
    layerZIndex,
    onRequestClose,
}: any) => {
    const [anchorRect, setAnchorRect] = useState<FabAnchorRect | null>(null);

    return (
        <div className={`relative flex items-center justify-center ${isActive ? 'z-50' : 'z-20'}`}>
            <Panel
                item={item}
                isActive={isActive}
                alignment={alignment}
                isDark={isDark}
                isPlatform={isPlatform}
                anchorPosition={panelAnchorPosition}
                anchorRect={anchorRect}
                buttonSize={buttonSize}
                buttonGap={buttonGap}
                edgePadding={edgePadding}
                safeAreaInsets={safeAreaInsets}
                isMobileViewport={isMobileViewport}
                viewportWidth={viewportWidth}
                viewportHeight={viewportHeight}
                tooltipPortalRoot={tooltipPortalRoot}
                layerZIndex={layerZIndex}
                referenceRect={panelReferenceRect}
                onRequestClose={onRequestClose}
            />
            <MenuButton
                item={item}
                onClick={onClick}
                isActive={isActive}
                isHighlighted={isHighlighted}
                showGlow={showGlow}
                isMain={isMain}
                isDark={isDark}
                isPlatform={isPlatform}
                alignment={alignment}
                tooltipPortalRoot={tooltipPortalRoot}
                layerZIndex={layerZIndex}
                glowColor={glowColor}
                isDragging={isDragging}
                buttonSize={buttonSize}
                isMobileViewport={isMobileViewport}
                viewportWidth={viewportWidth}
                anchorPosition={panelAnchorPosition}
                iconScale={iconScale}
                onRectChange={setAnchorRect}
            />
        </div>
    );
};

const Panel = ({
    item,
    isActive,
    alignment,
    isDark,
    isPlatform,
    anchorPosition,
    anchorRect,
    referenceRect,
    buttonSize,
    edgePadding,
    safeAreaInsets,
    isMobileViewport,
    viewportWidth,
    viewportHeight,
    tooltipPortalRoot,
    layerZIndex,
    onRequestClose,
}: any) => {
    const { t } = useTranslation('game');
    const panelElement = useRef<HTMLDivElement | null>(null);
    const groupDrag = useContext(FabGroupDragContext);
    const panelDrag = useDragControls();
    const panelX = useMotionValue(0);
    const panelY = useMotionValue(0);
    const [panelDragBounds, setPanelDragBounds] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
    const movePanel = useCallback((dx = 0, dy = 0) => {
        const rect = panelElement.current?.getBoundingClientRect();
        if (!rect) return;
        const x = panelX.get(), y = panelY.get();
        panelX.set(Math.min(Math.max(x + dx, x + safeAreaInsets.left - rect.left), x + viewportWidth - safeAreaInsets.right - rect.right));
        panelY.set(Math.min(Math.max(y + dy, y + safeAreaInsets.top - rect.top), y + viewportHeight - safeAreaInsets.bottom - rect.bottom));
    }, [panelX, panelY, safeAreaInsets.left, safeAreaInsets.right, safeAreaInsets.top, safeAreaInsets.bottom, viewportWidth, viewportHeight]);
    useEffect(() => {
        if (groupDrag) return;
        if (!isActive) { panelX.set(0); panelY.set(0); return; }
        const frame = requestAnimationFrame(() => movePanel());
        return () => cancelAnimationFrame(frame);
    }, [groupDrag, isActive, anchorPosition.left, anchorPosition.top, movePanel, panelX, panelY]);
    if (!isActive || !item.content || !tooltipPortalRoot) {
        return null;
    }
    const panelGap = isMobileViewport ? FAB_PANEL_GAP_MOBILE : FAB_PANEL_GAP_DESKTOP;
    const logicalAnchor = {
        left: anchorPosition.left,
        top: anchorPosition.top,
        right: anchorPosition.left + buttonSize,
        bottom: anchorPosition.top + buttonSize,
        width: buttonSize,
        height: buttonSize,
    };
    const resolvedAnchor = groupDrag ? logicalAnchor : anchorRect ?? logicalAnchor;
    const resolvedReference = referenceRect ?? resolvedAnchor;
    const resolvedHorizontalAnchor = resolvedReference;
    const verticalAnchorMode = item.mobilePopoverVerticalAnchor === 'column' ? 'column' : 'button';
    const resolvedVerticalAnchor = verticalAnchorMode === 'column' ? resolvedReference : resolvedAnchor;
    const useViewportHeight = item.mobilePopoverVerticalAnchor === 'viewport' && viewportHeight < 480;
    const panelAnchorOffset = resolvedHorizontalAnchor.width + panelGap;
    const isMobileSheetPanel = isMobileViewport && item.mobilePanelVariant === 'sheet';
    const panelWidth = isMobileViewport ? 260 : 300;
    const spaceRight = Math.max(
        0,
        Math.floor(viewportWidth - resolvedHorizontalAnchor.right - panelGap - safeAreaInsets.right - edgePadding),
    );
    const spaceLeft = Math.max(
        0,
        Math.floor(resolvedHorizontalAnchor.left - panelGap - safeAreaInsets.left - edgePadding),
    );
    const anchorSpaceBelow = Math.max(
        0,
        Math.floor(viewportHeight - resolvedVerticalAnchor.top - safeAreaInsets.bottom - edgePadding),
    );
    const anchorSpaceAbove = Math.max(
        0,
        Math.floor(resolvedVerticalAnchor.bottom - safeAreaInsets.top - edgePadding),
    );

    const horizontalPlacement: FabAlignment['h'] = referenceRect
        ? (spaceRight === spaceLeft ? alignment.h : (spaceRight >= spaceLeft ? 'right' : 'left'))
        : alignment.h;
    const verticalPlacement: FabAlignment['v'] = useViewportHeight ? 'top' : anchorSpaceBelow === anchorSpaceAbove
        ? alignment.v
        : (anchorSpaceBelow >= anchorSpaceAbove ? 'top' : 'bottom');
    const safeAvailableWidth = horizontalPlacement === 'right' ? spaceRight : spaceLeft;
    const safeAvailableHeight = useViewportHeight
        ? Math.max(0, viewportHeight - safeAreaInsets.top - safeAreaInsets.bottom - edgePadding * 2)
        : verticalPlacement === 'top' ? anchorSpaceBelow : anchorSpaceAbove;
    const panelContainerTopMin = safeAreaInsets.top;
    const panelContainerTopMax = Math.max(
        panelContainerTopMin,
        viewportHeight - safeAreaInsets.bottom - resolvedVerticalAnchor.height,
    );
    const panelContainerTop = useViewportHeight ? safeAreaInsets.top + edgePadding : Math.min(
        Math.max(resolvedVerticalAnchor.top, panelContainerTopMin),
        panelContainerTopMax,
    );
    const resolvedPanelWidth = safeAvailableWidth > 0 ? Math.min(panelWidth, safeAvailableWidth) : panelWidth;
    const panelMaxWidth = safeAvailableWidth > 0 ? `${safeAvailableWidth}px` : undefined;
    const panelMaxHeight = safeAvailableHeight > 0 ? `${safeAvailableHeight}px` : undefined;
    const panelHeading = (
        <div data-fab-panel-heading tabIndex={isMobileSheetPanel ? -1 : 0}
            aria-label={isMobileSheetPanel ? undefined : String(t('hud.actions.movePanel', { title: item.label }))}
            className={`${isMobileSheetPanel ? 'mb-2 truncate border-b pb-2 text-[10px] font-bold uppercase tracking-wider' : 'mb-2 flex min-h-11 touch-none select-none items-center truncate border-b pb-2 text-xs font-bold tracking-wider cursor-grab active:cursor-grabbing'} ${isPlatform ? 'border-[var(--platform-ui-control-border)]' : isMobileSheetPanel ? 'border-white/10 opacity-70' : 'border-white/10 opacity-80'}`}
            onPointerDown={event => {
                if (isMobileSheetPanel || event.button !== 0) return;
                if (groupDrag) {
                    event.preventDefault();
                    event.stopPropagation();
                    groupDrag.controls.start(event);
                    return;
                }
                const rect = panelElement.current?.getBoundingClientRect();
                if (!rect) return;
                event.preventDefault(); event.stopPropagation();
                flushSync(() => setPanelDragBounds({
                    left: panelX.get() + safeAreaInsets.left - rect.left,
                    right: panelX.get() + viewportWidth - safeAreaInsets.right - rect.right,
                    top: panelY.get() + safeAreaInsets.top - rect.top,
                    bottom: panelY.get() + viewportHeight - safeAreaInsets.bottom - rect.bottom,
                }));
                panelDrag.start(event);
            }}
            onKeyDown={event => {
                if (isMobileSheetPanel) return;
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onRequestClose?.(); return; }
                const direction = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[event.key];
                if (!direction) return;
                event.preventDefault(); event.stopPropagation();
                const step = event.shiftKey ? 4 : 16;
                (groupDrag?.move ?? movePanel)(direction[0] * step, direction[1] * step);
            }}>
            {item.label}
        </div>
    );
    const panelContext: FabPanelRenderContext = {
        closePanel: () => {
            onRequestClose?.();
        },
    };
    const renderedContent = typeof item.content === 'function'
        ? item.content(panelContext)
        : item.content;
    const layeredContent = (
        <OverlayLayerProvider tooltipZIndex={layerZIndex.floatingText}>
            {renderedContent}
        </OverlayLayerProvider>
    );

    if (isMobileSheetPanel) {
        const sheetHorizontalMargin = 12;
        const sheetBottomOffset = safeAreaInsets.bottom + 4;
        const availableSheetWidth = Math.max(
            0,
            viewportWidth - safeAreaInsets.left - safeAreaInsets.right - (sheetHorizontalMargin * 2),
        );
        const resolvedSheetWidth = Math.min(availableSheetWidth, 420);
        const resolvedSheetLeft = Math.max(
            safeAreaInsets.left + sheetHorizontalMargin,
            (viewportWidth - resolvedSheetWidth) / 2,
        );

        return createPortal(
            <>
                <div
                    className={`fixed inset-0 bg-black/55 ${isPlatform ? '' : 'backdrop-blur-[2px]'}`}
                    style={{ zIndex: layerZIndex.sheetBackdrop }}
                    onClick={(event) => {
                        event.stopPropagation();
                        onRequestClose?.();
                    }}
                    data-testid={`fab-sheet-backdrop-${item.id}`}
                />
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.16 }}
                    className="fixed"
                    style={{
                        left: resolvedSheetLeft,
                        bottom: sheetBottomOffset,
                        width: resolvedSheetWidth > 0 ? resolvedSheetWidth : undefined,
                        zIndex: layerZIndex.sheet,
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-label={item.label}
                    data-testid={`fab-sheet-${item.id}`}
                >
                    <div
                        className={`
                            overflow-hidden border
                            ${isPlatform
                                ? 'platform-fab-panel rounded-none border-2 border-[var(--platform-ui-frame)] bg-[var(--platform-ui-surface)] text-[var(--platform-ui-text)] shadow-[4px_4px_0_var(--platform-ui-lime)]'
                                : isDark
                                    ? 'rounded-[22px] border-white/10 bg-black/95 text-white shadow-2xl shadow-black/70'
                                    : 'rounded-[22px] border-[#d3ccba] bg-[#fcfbf9]/98 text-[#433422] shadow-2xl shadow-[#433422]/20'}
                        `}
                        data-fab-panel-interactive="true"
                        data-testid={`fab-panel-${item.id}`}
                    >
                        <div className="px-4 pt-4">
                            <div data-fab-panel-heading className={`truncate border-b pb-2 text-[11px] font-bold uppercase tracking-[0.22em] ${isPlatform ? 'border-[var(--platform-ui-control-border)]' : 'border-white/10 opacity-70'}`}>
                                {item.label}
                            </div>
                        </div>
                        <div className="px-3 pb-3 pt-3">
                            {layeredContent}
                        </div>
                    </div>
                </motion.div>
            </>,
            tooltipPortalRoot,
        );
    }

    return createPortal(
        <AnimatePresence>
            <motion.div
                style={{
                    position: 'fixed',
                    left: resolvedHorizontalAnchor.left,
                    top: panelContainerTop,
                    width: resolvedHorizontalAnchor.width,
                    height: resolvedVerticalAnchor.height,
                    zIndex: layerZIndex.panel,
                    pointerEvents: 'none',
                    x: groupDrag?.x,
                    y: groupDrag?.y,
                }}
            >
                <motion.div
                    key="panel"
                    ref={panelElement}
                    drag={!groupDrag}
                    dragControls={panelDrag}
                    dragListener={false}
                    dragConstraints={panelDragBounds}
                    dragElastic={0}
                    dragMomentum={false}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className={`
                        absolute p-4 max-md:p-3 border-l-[3px]
                        ${isPlatform
                            ? 'platform-fab-panel rounded-none border-2 border-[var(--platform-ui-frame)] bg-[var(--platform-ui-surface)] text-[var(--platform-ui-text)] shadow-[4px_4px_0_var(--platform-ui-lime)]'
                            : isDark
                                ? 'rounded-xl bg-black/95 border-white/20 border-l-neon-blue text-white shadow-2xl backdrop-blur-xl'
                                : 'rounded-xl bg-[#fcfbf9]/95 border-[#d3ccba] border-l-[#8c7b64] text-[#433422] shadow-2xl backdrop-blur-xl'}
                        overflow-y-auto overflow-x-hidden custom-scrollbar
                    `}
                    style={{
                        x: panelX,
                        y: panelY,
                        width: resolvedPanelWidth,
                        maxWidth: panelMaxWidth,
                        maxHeight: panelMaxHeight,
                        // 供内部滚动面板使用同一份可用高度，避免外层裁切输入区。
                        ...({ '--fab-panel-content-height': `${Math.max(0, safeAvailableHeight - 76)}px` } as CSSProperties),
                        minWidth: 0,
                        pointerEvents: 'auto',
                        [horizontalPlacement === 'right' ? 'left' : 'right']: panelAnchorOffset,
                        [verticalPlacement === 'top' ? 'top' : 'bottom']: 0,
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    data-fab-panel-interactive="true"
                    data-testid={`fab-panel-${item.id}`}
                >
                    {panelHeading}
                    {layeredContent}
                </motion.div>
            </motion.div>,
        </AnimatePresence>,
        tooltipPortalRoot,
    );
};

const MenuButton = ({
    item,
    onClick,
    isActive,
    isHighlighted,
    isMain,
    isDark,
    isPlatform,
    alignment,
    tooltipPortalRoot,
    layerZIndex,
    showGlow,
    glowColor,
    isDragging,
    buttonSize,
    isMobileViewport,
    viewportWidth,
    anchorPosition,
    iconScale,
    onRectChange,
}: any) => {
    const [isHovered, setIsHovered] = useState(false);
    const showTooltip = !isMobileViewport && isHovered && !isDragging && !(isActive && item.content);
    const showPreview = !isMobileViewport && Boolean(item.preview) && !isDragging && !isActive;
    const buttonRef = useRef<HTMLButtonElement>(null);
    const [tooltipRect, setTooltipRect] = useState<DOMRect | null>(null);
    const visualButtonSize = isMobileViewport ? Math.max(buttonSize - 4, 40) : buttonSize;
    const shouldTrackRect = shouldTrackFabButtonRect({
        showTooltip,
        showPreview,
        isActive,
        hasContent: Boolean(item.content),
    });

    const updateTooltipRect = useCallback(() => {
        if (!buttonRef.current) return;
        const rect = buttonRef.current.getBoundingClientRect();
        const nextRect = {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
        };
        if (areFabAnchorRectsEqual(tooltipRect, nextRect)) return;
        setTooltipRect(rect);
        onRectChange?.(nextRect);
    }, [onRectChange, tooltipRect]);

    useEffect(() => {
        if (!shouldTrackRect) return;
        updateTooltipRect();
        let frameId = window.requestAnimationFrame(function syncRect() {
            updateTooltipRect();
            frameId = window.requestAnimationFrame(syncRect);
        });
        window.addEventListener('resize', updateTooltipRect);
        window.addEventListener('scroll', updateTooltipRect, true);
        return () => {
            window.cancelAnimationFrame(frameId);
            window.removeEventListener('resize', updateTooltipRect);
            window.removeEventListener('scroll', updateTooltipRect, true);
        };
    }, [shouldTrackRect, updateTooltipRect]);

    useEffect(() => {
        updateTooltipRect();
    }, [anchorPosition?.left, anchorPosition?.top, buttonSize, isActive, updateTooltipRect]);

    const tooltipSide = useMemo(() => {
        // tooltip 出现在"展开方向"的一侧：对齐规则与 Panel 一致
        return alignment.h === 'right' ? 'left' : 'right';
    }, [alignment.h]);

    const previewSide = useMemo(() => (tooltipSide === 'left' ? 'right' : 'left'), [tooltipSide]);

    const tooltipVerticalOffset = -(tooltipRect?.height ?? 0) / 2 + 8;
    const floatingMaxWidth = isMobileViewport ? 'min(220px, 56vw)' : 'min(360px, 70vw)';
    const gap = 8; // tooltip/preview 与按钮边缘的间隙

    const activeStyle = isPlatform
        ? isActive
            ? 'bg-[#d5ff00] text-[#0b0c0e] border-[1.5px] border-[#0b0c0e] shadow-[0_8px_20px_rgba(11,12,14,0.28)]'
            : isMain
                ? 'bg-[#0b0c0e] text-[#d5ff00] border-[1.5px] border-[#d5ff00] shadow-[0_10px_24px_rgba(11,12,14,0.34)]'
                : 'bg-[#0b0c0e] text-white border border-white/25 hover:border-[#d5ff00] hover:text-[#d5ff00] shadow-lg'
        : isActive
            ? isDark
                ? 'bg-neon-blue text-black border-neon-blue shadow-neon-blue/50 ring-2 ring-white/20'
                : 'bg-[#8c7b64] text-white border-[#8c7b64] shadow-lg'
            : isDark
                ? "bg-black/90 border border-white/20 text-white shadow-xl shadow-black/50"
                : "bg-white border border-[#d3ccba] text-[#433422] shadow-xl shadow-[#433422]/10";

    return (
        <PulseGlow
            isGlowing={Boolean(showGlow)}
            glowColor={glowColor}
            className="relative"
            loop={Boolean(showGlow)}
            effect={showGlow ? 'ripple' : 'glow'}
        >
            <motion.button
                ref={buttonRef}
                variants={!isMain ? {
                    hidden: { opacity: 0, scale: 0.5, y: isMain ? 0 : 10 },
                    visible: { opacity: 1, scale: 1, y: 0 }
                } : undefined}
                onClick={(e) => {
                    e.stopPropagation();
                    onClick();
                }}
                onMouseEnter={() => {
                    setIsHovered(true);
                    updateTooltipRect();
                }}
                onMouseLeave={() => setIsHovered(false)}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={item.label}
                data-fab-id={item.id}
                className={`
                    relative flex items-center justify-center
                    bg-transparent border-0 p-0
                    transition-transform duration-300 hover:scale-105
                    cursor-pointer
                    z-20
                `}
                style={{
                    width: buttonSize,
                    height: buttonSize,
                    minWidth: buttonSize,
                    minHeight: buttonSize,
                }}
            >
                {tooltipPortalRoot && createPortal(
                    <>
                        <AnimatePresence>
                            {showTooltip && tooltipRect && (
                                <motion.div
                                    key={`tooltip-${item.id}`}
                                    initial={{ opacity: 0, x: tooltipSide === 'right' ? 10 : -10, scale: 0.9 }}
                                    animate={{ opacity: 1, x: 0, scale: 1 }}
                                    exit={{ opacity: 0, x: tooltipSide === 'right' ? 10 : -10, scale: 0.9 }}
                                    data-testid={`fab-tooltip-${item.id}`}
                                    className={`
                                        pointer-events-none overflow-hidden text-ellipsis whitespace-nowrap px-3 py-1.5 text-xs font-bold
                                        ${isPlatform
                                            ? 'rounded-[6px] bg-[#0b0c0e] text-white border border-[#d5ff00]/60 shadow-lg'
                                            : isDark
                                                ? 'rounded-lg bg-black text-white border border-white/20 shadow-lg shadow-black/50'
                                                : 'rounded-lg bg-white text-[#433422] border border-[#d3ccba] shadow-xl'}
                                    `}
                                    style={{
                                        position: 'fixed',
                                        top: tooltipRect.top + tooltipRect.height / 2 + tooltipVerticalOffset,
                                        left: tooltipSide === 'right'
                                            ? tooltipRect.right + gap
                                            : undefined,
                                        right: tooltipSide === 'left'
                                            ? viewportWidth - tooltipRect.left + gap
                                            : undefined,
                                        transform: `translate(${tooltipSide === 'right' ? '0' : '-100%'}, -50%)`,
                                        zIndex: layerZIndex.floatingText,
                                        maxWidth: floatingMaxWidth,
                                    }}
                                >
                                    {item.label}
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <AnimatePresence>
                            {showPreview && tooltipRect && (
                                <motion.div
                                    key={`preview-${item.id}`}
                                    initial={{ opacity: 0, x: previewSide === 'right' ? 8 : -8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: previewSide === 'right' ? 8 : -8 }}
                                    data-testid={`fab-preview-${item.id}`}
                                    className={`
                                        pointer-events-none px-3 py-2 text-xs font-medium
                                        overflow-hidden text-ellipsis whitespace-nowrap
                                        ${isPlatform
                                            ? 'rounded-[6px] bg-[#0b0c0e] text-white border border-[#d5ff00]/60 shadow-lg'
                                            : isDark
                                                ? 'rounded-lg bg-black/90 text-white border border-white/20 shadow-lg shadow-black/50'
                                                : 'rounded-lg bg-white text-[#433422] border border-[#d3ccba] shadow-xl'}
                                    `}
                                    style={{
                                        position: 'fixed',
                                        top: tooltipRect.top + tooltipRect.height / 2 + tooltipVerticalOffset,
                                        left: previewSide === 'right'
                                            ? tooltipRect.right + gap
                                            : undefined,
                                        right: previewSide === 'left'
                                            ? viewportWidth - tooltipRect.left + gap
                                            : undefined,
                                        transform: `translate(${previewSide === 'right' ? '0' : '-100%'}, -50%)`,
                                        zIndex: layerZIndex.floatingText,
                                        maxWidth: floatingMaxWidth,
                                    }}
                                >
                                    {item.preview}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </>,
                    tooltipPortalRoot
                )}

                {/* 移动端保留 44px 命中区，但缩小视觉圆球，避免遮挡主棋盘。 */}
                <div
                    data-fab-visual-id={item.id}
                    data-fab-highlighted={isHighlighted ? 'true' : undefined}
                    className={`
                        pointer-events-none flex items-center justify-center
                        rounded-full backdrop-blur-md border
                        ${activeStyle}
                        ${isPlatform ? '' : (item.color || '')}
                        shadow-lg transition-shadow duration-300 hover:shadow-xl
                    `}
                    style={{
                        width: visualButtonSize,
                        height: visualButtonSize,
                    }}
                >
                    <div
                        className="flex h-full w-full items-center justify-center"
                        style={{
                            transform: iconScale === 1 ? undefined : `scale(${iconScale})`,
                        }}
                    >
                        {item.icon}
                    </div>
                </div>
            </motion.button>
        </PulseGlow>
    );
};
