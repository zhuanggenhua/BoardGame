/**
 * 光标设置弹窗
 *
 * 交互逻辑：
 * - 点卡片 → 本地选中（pending），需"设为当前"确认保存
 * - 右上角"更换" → 打开变体弹窗，选变体后直接保存到 gameVariants（改变该游戏的默认变体）
 * - 右下角"设为当前" → 保存 cursorTheme 到 DB
 * - 高对比 / 覆盖范围 → 即时保存
 */

import { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, MousePointer2, RefreshCw, X } from 'lucide-react';
import { ModalBase } from '../common/overlays/ModalBase';
import { PlatformChip, PlatformIconButton } from '../common/ui';
import './platform-cursor.css';
import { ensureCursorRegistryLoaded, isCursorRegistryLoaded } from '../../core/cursor/ensureCursorRegistryLoaded';
import {
    getCursorTheme,
    getDefaultThemePerGame,
    getThemesByGameId,
} from '../../core/cursor/themes';
import { useCursorPreference } from '../../core/cursor/CursorPreferenceContext';
import type { CursorPreviewSvgs } from '../../core/cursor/types';
import { getAllGames } from '../../config/games.config';

interface CursorSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
    closeOnBackdrop?: boolean;
}

// ---------------------------------------------------------------------------
// 系统默认光标各形态 SVG
// ---------------------------------------------------------------------------

const defaultPreviewSvgs: CursorPreviewSvgs = {
    default: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M6 3 L6 26 L12 20 L18 28 L22 26 L16 18 L24 18 Z" fill="white" stroke="#333" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    pointer: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M14 3 C14 3 14 14 14 14 L10 12 C9 11.5 7.5 12 8 13.5 L12 20 L12 27 L22 27 L24 20 C24 20 26 14 26 13 C26 11.5 24 11 23 12 L22 13 C22 12 21 10.5 19.5 11 L19 12 C19 11 17.5 9.5 16.5 10.5 L16 12 L16 3 C16 1.5 14 1.5 14 3 Z" fill="white" stroke="#333" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    grabbing: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M8 15 C8 13 10 12 11 13 L11 16 M11 13 C11 11 13 10 14 11 L14 16 M14 11 C14 9 16 9 17 10 L17 16 M17 10 C17 9 19 8.5 20 10 L20 16 L20 22 C20 25 17 28 13 28 C9 28 7 25 7 22 L7 18 C7 16 8 15 8 15 Z" fill="white" stroke="#333" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    zoomIn: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="14" cy="14" r="9" fill="white" stroke="#333" stroke-width="2"/><line x1="21" y1="21" x2="29" y2="29" stroke="#333" stroke-width="3" stroke-linecap="round"/><line x1="10" y1="14" x2="18" y2="14" stroke="#333" stroke-width="2" stroke-linecap="round"/><line x1="14" y1="10" x2="14" y2="18" stroke="#333" stroke-width="2" stroke-linecap="round"/></svg>`,
    notAllowed: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#ccc" stroke="#333" stroke-width="2"/><line x1="8" y1="16" x2="24" y2="16" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/></svg>`,
    help: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="white" stroke="#333" stroke-width="2"/><text x="16" y="22" text-anchor="middle" font-size="18" font-weight="bold" font-family="Arial,sans-serif" fill="#333">?</text></svg>`,
};

// ---------------------------------------------------------------------------
// 共享 SVG 预览
// ---------------------------------------------------------------------------

const CURSOR_STATE_KEYS: (keyof CursorPreviewSvgs)[] = ['default', 'pointer', 'grabbing', 'zoomIn', 'notAllowed', 'help'];
const CURSOR_STATE_I18N: Partial<Record<keyof CursorPreviewSvgs, string>> = {
    default: 'cursor.stateDefault',
    pointer: 'cursor.statePointer',
    grabbing: 'cursor.stateGrabbing',
    zoomIn: 'cursor.stateZoomIn',
    notAllowed: 'cursor.stateNotAllowed',
    help: 'cursor.stateHelp',
};

function toSvgDataUri(svg: string): string {
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function SvgPreviewIcon({ svg, size = 24, label }: { svg: string; size?: number; label?: string }) {
    return (
        <img
            src={toSvgDataUri(svg)}
            alt={label ?? ''}
            title={label}
            className="inline-block"
            style={{ width: size, height: size }}
            draggable={false}
        />
    );
}

// ---------------------------------------------------------------------------
// 变体选择子弹窗（无毛玻璃，轻量遮罩）
// ---------------------------------------------------------------------------

function VariantPickerModal({
    gameId,
    activeThemeId,
    onSelect,
    onClose,
}: {
    gameId: string;
    activeThemeId: string;
    onSelect: (themeId: string) => void | Promise<void>;
    onClose: () => void;
}) {
    const { t, i18n } = useTranslation('auth');
    const variants = useMemo(() => getThemesByGameId(gameId), [gameId]);
    const gameLabel = variants[0]?.label ?? gameId;

    const stateLabels = CURSOR_STATE_KEYS.map((key) => {
        const i18nKey = CURSOR_STATE_I18N[key];
        return {
            key,
            label: i18nKey && i18n.exists(i18nKey, { ns: 'auth' }) ? t(i18nKey) : '',
        };
    });

    return (
        <ModalBase onClose={onClose} closeOnBackdrop overlayClassName="!backdrop-blur-none !bg-black/20">
            <div data-platform-dialog="cursor-variants" className="pointer-events-auto bg-parchment-card-bg border border-parchment-card-border rounded-lg shadow-xl w-[520px] max-w-[90vw] max-h-[70vh] flex flex-col">
                {/* 标题 */}
                <div className="px-4 pt-4 pb-2 border-b border-parchment-card-border/30 flex items-center justify-between">
                    <span className="font-bold text-sm text-parchment-base-text">
                        {gameLabel} - {t('cursor.changeVariant')}
                    </span>
                    <PlatformIconButton onClick={onClose} aria-label={t('common:close')} className="platform-dialog-close text-parchment-light-text hover:text-parchment-base-text transition-colors cursor-pointer">
                        <X size={16} />
                    </PlatformIconButton>
                </div>

                <div className="platform-cursor-variant-scroll"><div className="platform-cursor-variant-table">
                {/* 表头 */}
                <div className="platform-cursor-variant-heading px-4 pt-3 pb-1 flex items-center">
                    <span className="platform-cursor-variant-name w-28 shrink-0" />
                    <div className="platform-cursor-variant-cells grid grid-cols-6 gap-4 flex-1">
                        {stateLabels.map(({ key, label }) => (
                            <span key={key} className="text-center text-[10px] text-parchment-light-text font-bold truncate">
                                {label}
                            </span>
                        ))}
                    </div>
                </div>

                {/* 变体列表 */}
                <div className="px-4 py-2 overflow-y-auto flex-1 space-y-1">
                    {variants.map((variant) => {
                        const isActive = variant.id === activeThemeId;
                        return (
                            <button
                                key={variant.id}
                                onClick={() => { onSelect(variant.id); onClose(); }}
                                aria-pressed={isActive}
                                className={`
                                    platform-cursor-variant-row w-full flex items-center py-2 px-3 rounded-md transition-all cursor-pointer
                                    ${isActive
                                        ? 'bg-parchment-brown/10 border border-parchment-brown'
                                        : 'hover:bg-parchment-base-bg/50 border border-transparent'
                                    }
                                `}
                            >
                                <div className="platform-cursor-variant-name w-28 shrink-0 flex items-center gap-2">
                                    {isActive && <Check size={12} className="text-parchment-brown shrink-0" />}
                                    <span className="text-xs font-bold text-parchment-base-text truncate">
                                        {variant.variantLabel}
                                    </span>
                                </div>
                                <div className="platform-cursor-variant-cells grid grid-cols-6 gap-4 flex-1">
                                    {CURSOR_STATE_KEYS.map((key) => {
                                        const svg = variant.previewSvgs[key];
                                        if (!svg) return <div key={key} className="flex justify-center"><div className="w-7 h-7" /></div>;
                                        return (
                                            <div key={key} className="flex justify-center">
                                                <SvgPreviewIcon svg={svg} size={28} />
                                            </div>
                                        );
                                    })}
                                </div>
                            </button>
                        );
                    })}
                </div>
                </div></div>
            </div>
        </ModalBase>
    );
}

// ---------------------------------------------------------------------------
// 主组件
// ---------------------------------------------------------------------------

export const CursorSettingsModal = ({ isOpen, onClose, closeOnBackdrop }: CursorSettingsModalProps) => {
    const { t } = useTranslation('auth');
    const { preference, updatePreference } = useCursorPreference();
    const [isRegistryReady, setIsRegistryReady] = useState(() => isCursorRegistryLoaded());
    const manifests = useMemo(() => getAllGames().map(g => ({ id: g.id, cursorTheme: g.cursorTheme })), []);
    // 异步注册完成后重算列表与选中主题，避免首次打开永久缓存空结果。
    const defaultPerGame = useMemo(() => isRegistryReady ? getDefaultThemePerGame(manifests) : [], [manifests, isRegistryReady]);

    // pending：本地选中状态，不影响实际生效的 preference
    const [pendingThemeId, setPendingThemeId] = useState<string>(preference.cursorTheme);
    const [variantGameId, setVariantGameId] = useState<string | null>(null);

    const savedThemeId = preference.cursorTheme;
    const isDirty = pendingThemeId !== savedThemeId;

    const pendingTheme = useMemo(() => {
        if (!isRegistryReady || pendingThemeId === 'default') return null;
        return getCursorTheme(pendingThemeId) ?? null;
    }, [pendingThemeId, isRegistryReady]);

    /** 获取某游戏的默认主题 ID（优先 gameVariants，回退到 manifest 配置） */
    const getGameDefaultTheme = (gameId: string): string => {
        // 优先使用用户记住的变体
        if (preference.gameVariants[gameId]) {
            return preference.gameVariants[gameId];
        }
        // 回退到 manifest 配置的默认主题
        const defaultTheme = defaultPerGame.find(t => t.gameId === gameId);
        if (defaultTheme) {
            return defaultTheme.id;
        }
        // 最后回退到注册顺序第一个（理论上不应该走到这里）
        return getThemesByGameId(gameId)[0]?.id ?? '';
    };

    /** 获取某游戏记住的变体 ID（优先 gameVariants，回退到注册表第一个） */
    const getRememberedVariant = (gameId: string, fallbackThemeId: string): string => {
        return preference.gameVariants[gameId] ?? fallbackThemeId;
    };

    // 点卡片：只更新本地 pending，使用该游戏记住的变体
    const handleSelectGame = (gameId: string, defaultThemeId: string) => {
        if (pendingTheme?.gameId === gameId) return; // 已选中该游戏，不重置变体
        setPendingThemeId(getRememberedVariant(gameId, defaultThemeId));
    };

    // 变体弹窗选中：立即保存 gameVariants[gameId]，同时更新 pending
    const handleSelectVariant = async (themeId: string) => {
        const newTheme = getCursorTheme(themeId);
        if (!newTheme) return;
        setPendingThemeId(themeId);
        // 保存该游戏的默认变体到 DB
        const newGameVariants = { ...preference.gameVariants, [newTheme.gameId]: themeId };
        const newPref = { ...preference, gameVariants: newGameVariants };
        // 如果该游戏已是当前生效的，同步更新 cursorTheme
        const savedTheme = getCursorTheme(savedThemeId);
        if (savedTheme && savedTheme.gameId === newTheme.gameId) {
            newPref.cursorTheme = themeId;
        }
        await updatePreference(newPref);
    };

    // 设为当前：保存到 DB
    const handleApply = async () => {
        await updatePreference({ ...preference, cursorTheme: pendingThemeId });
    };

    // 即时保存的偏好（不影响主题选择流程）
    const handleScopeChange = async (newScope: 'home' | 'all') => {
        await updatePreference({ ...preference, overrideScope: newScope });
    };

    const handleHighContrastToggle = async () => {
        await updatePreference({ ...preference, highContrast: !preference.highContrast });
    };

    useEffect(() => {
        if (!isOpen) return;
        if (isCursorRegistryLoaded()) {
            setIsRegistryReady(true);
            return;
        }

        let cancelled = false;
        setIsRegistryReady(false);

        void ensureCursorRegistryLoaded().then(() => {
            if (!cancelled) {
                setIsRegistryReady(true);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <>
            <ModalBase onClose={onClose} closeOnBackdrop={closeOnBackdrop}>
                <div data-platform-dialog="cursor" className="pointer-events-auto bg-parchment-card-bg border border-parchment-card-border rounded-lg shadow-xl w-[520px] max-w-[90vw] max-h-[80vh] flex flex-col">
                    {/* 标题栏 */}
                    <div className="px-5 pt-5 pb-3 border-b border-parchment-card-border/30 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-parchment-base-text">
                            <MousePointer2 size={18} />
                            <span className="font-bold text-sm">{t('cursor.title')}</span>
                        </div>
                        <div className="flex items-center gap-2">
                        {/* 更换变体按钮：选中游戏光标时可用，始终占位避免布局跳动 */}
                        <button
                            onClick={() => pendingTheme && setVariantGameId(pendingTheme.gameId)}
                            disabled={!pendingTheme}
                            className={`
                                flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors
                                ${pendingTheme
                                    ? 'text-parchment-light-text hover:text-parchment-base-text hover:bg-parchment-base-bg/60 cursor-pointer'
                                    : 'text-transparent pointer-events-none'
                                }
                            `}
                        >
                            <RefreshCw size={14} />
                            {t('cursor.change')}
                        </button>
                        <PlatformIconButton type="button" onClick={onClose} aria-label={t('common:close')}
                            className="platform-dialog-close flex items-center justify-center w-11 h-11 text-parchment-base-text cursor-pointer">
                            <X size={18} />
                        </PlatformIconButton>
                        </div>
                    </div>

                    {/* 光标网格：5列 */}
                    <div className="px-5 py-4 overflow-y-auto flex-1">
                        {isRegistryReady ? (
                            <div className="grid grid-cols-5 gap-3">
                                {/* 系统默认 */}
                                <CursorCard
                                    label={t('cursor.default')}
                                    previewSvg={defaultPreviewSvgs.default}
                                    isPending={pendingThemeId === 'default'}
                                    isSaved={savedThemeId === 'default'}
                                    onSelect={() => setPendingThemeId('default')}
                                />
                                {/* 各游戏 */}
                                {defaultPerGame.map((theme) => {
                                    // 显示该游戏记住的变体（gameVariants），回退到注册表第一个
                                    const rememberedId = preference.gameVariants[theme.gameId];
                                    const rememberedTheme = rememberedId ? getCursorTheme(rememberedId) : null;
                                    // pending 选中时优先显示 pending 变体
                                    const displayTheme = (pendingTheme?.gameId === theme.gameId)
                                        ? pendingTheme
                                        : (rememberedTheme ?? theme);
                                    const isPending = pendingTheme?.gameId === theme.gameId;
                                    const isSaved = (() => {
                                        const saved = getCursorTheme(savedThemeId);
                                        return saved?.gameId === theme.gameId;
                                    })();
                                    return (
                                        <CursorCard
                                            key={theme.gameId}
                                            label={theme.label}
                                            subtitle={displayTheme.variantLabel}
                                            previewSvg={displayTheme.previewSvgs.default}
                                            isPending={isPending}
                                            isSaved={isSaved}
                                            onSelect={() => handleSelectGame(theme.gameId, theme.id)}
                                        />
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="flex h-full min-h-40 items-center justify-center text-xs font-bold text-parchment-light-text">
                                {t('common:loading')}
                            </div>
                        )}
                    </div>

                    {/* 底部：高对比 + 覆盖范围 + 设为当前 */}
                    <div className="platform-cursor-footer px-5 pb-5 pt-2 border-t border-parchment-card-border/30 flex items-center justify-between gap-3 text-xs">
                        {/* 左侧：高对比 + 覆盖范围 */}
                        <div className="flex items-center gap-2">
                            <PlatformChip
                                onClick={handleHighContrastToggle}
                                aria-pressed={preference.highContrast}
                                className={`
                                    px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer
                                    ${preference.highContrast
                                        ? 'bg-parchment-brown text-white'
                                        : 'bg-parchment-base-bg text-parchment-light-text hover:bg-parchment-card-border/30'
                                    }
                                `}
                            >
                                {t('cursor.highContrast')}
                            </PlatformChip>
                            <span className="w-px h-3 bg-parchment-card-border/40" />
                            <span className="text-parchment-light-text">{t('cursor.scope')}:</span>
                            <ScopeRadio value="home" current={preference.overrideScope} label={t('cursor.scopeHome')} onChange={handleScopeChange} />
                            <ScopeRadio value="all" current={preference.overrideScope} label={t('cursor.scopeAll')} onChange={handleScopeChange} />
                        </div>

                        {/* 右侧：设为当前 */}
                        <button
                            onClick={handleApply}
                            disabled={!isDirty || !isRegistryReady}
                            className={`
                                px-3 py-1.5 rounded-md text-xs font-bold transition-all
                                ${isDirty && isRegistryReady
                                    ? 'bg-parchment-brown text-white hover:bg-parchment-brown/90 cursor-pointer'
                                    : 'bg-parchment-base-bg text-parchment-light-text/40 cursor-default'
                                }
                            `}
                        >
                            {t('cursor.apply')}
                        </button>
                    </div>
                </div>
            </ModalBase>

            {variantGameId && isRegistryReady && (
                <VariantPickerModal
                    gameId={variantGameId}
                    activeThemeId={getGameDefaultTheme(variantGameId)}
                    onSelect={handleSelectVariant}
                    onClose={() => setVariantGameId(null)}
                />
            )}
        </>
    );
};

// ---------------------------------------------------------------------------
// 子组件
// ---------------------------------------------------------------------------

/**
 * isPending: 当前本地选中（高亮边框，但未保存）
 * isSaved:   已保存到 DB（显示勾选角标）
 * 两者可同时为 true（选中且已保存）
 */
function CursorCard({
    label,
    subtitle,
    previewSvg,
    isPending,
    isSaved,
    onSelect,
}: {
    label: string;
    subtitle?: string;
    previewSvg: string;
    isPending: boolean;
    isSaved: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            onClick={onSelect}
            aria-pressed={isPending}
            className={`platform-cursor-theme
                relative flex flex-col items-center gap-1.5 p-2.5 rounded-lg border-2 transition-all cursor-pointer
                ${isPending
                    ? 'border-parchment-brown bg-parchment-brown/10 shadow-sm'
                    : 'border-parchment-card-border/40 hover:border-parchment-card-border hover:bg-parchment-base-bg/50'
                }
            `}
        >
            {/* 已保存角标 */}
            {isSaved && (
                <div className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-parchment-brown rounded-full flex items-center justify-center">
                    <Check size={12} className="text-white" />
                </div>
            )}
            <div className="w-10 h-10 flex items-center justify-center">
                <SvgPreviewIcon svg={previewSvg} size={32} label={label} />
            </div>
            <span className="platform-cursor-label text-[10px] font-bold text-parchment-base-text leading-tight text-center truncate w-full">
                {label}
            </span>
            {subtitle && (
                <span className="platform-cursor-label text-[9px] text-parchment-light-text leading-tight text-center truncate w-full -mt-1">
                    {subtitle}
                </span>
            )}
        </button>
    );
}

function ScopeRadio({
    value,
    current,
    label,
    onChange,
}: {
    value: 'home' | 'all';
    current: 'home' | 'all';
    label: string;
    onChange: (v: 'home' | 'all') => void | Promise<void>;
}) {
    const isActive = current === value;
    return (
        <button
            onClick={() => onChange(value)}
            className={`
                px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer
                ${isActive
                    ? 'bg-parchment-brown text-white'
                    : 'bg-parchment-base-bg text-parchment-light-text hover:bg-parchment-card-border/30'
                }
            `}
        >
            {label}
        </button>
    );
}
