import { getLocalStorage } from './browserStorage';

/** Legacy preview URL now redirects to the active modern/classic home. */
export const HOME_V2_PREVIEW_PATH = '/dev/home-v2-preview';
export const HOME_ENTRY_STYLE_STORAGE_KEY = 'bg_home_entry_style';
export const HOME_ENTRY_STYLE_QUERY_VERSION_KEY = 'homeStyleVersion';
export const HOME_ENTRY_STYLE_VERSION = 'modern-default-v3';
const HOME_ENTRY_STYLE_STORAGE_VERSION_KEY = 'bg_home_entry_style_version';

export type HomeEntryStyle = 'modern' | 'classic';

const HOME_ENTRY_STYLE_CHANGE_EVENT = 'bg-home-entry-style-change';

const normalizePathname = (pathname: string) => pathname.replace(/\/+$/, '') || '/';

export function isHomeEntryRoute(pathname: string) {
    const normalizedPathname = normalizePathname(pathname);
    return normalizedPathname === '/' || normalizedPathname === '/index.html';
}

export function resolveHomeEntryStyle(_search: string | URLSearchParams = ''): HomeEntryStyle {
    return 'modern';
}

export function persistHomeEntryStyle(style: HomeEntryStyle) {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        const storage = getLocalStorage();
        storage?.setItem(HOME_ENTRY_STYLE_STORAGE_KEY, style);
        storage?.setItem(HOME_ENTRY_STYLE_STORAGE_VERSION_KEY, HOME_ENTRY_STYLE_VERSION);
    } catch {
        // Keep the current session usable when storage is unavailable.
    }

    window.dispatchEvent(new CustomEvent<HomeEntryStyle>(HOME_ENTRY_STYLE_CHANGE_EVENT, { detail: style }));
}

export function subscribeHomeEntryStyleChange(listener: () => void) {
    if (typeof window === 'undefined') {
        return () => undefined;
    }

    const handleStorage = (event: StorageEvent) => {
        if (event.key === HOME_ENTRY_STYLE_STORAGE_KEY) {
            listener();
        }
    };
    const handleCustomEvent = () => {
        listener();
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(HOME_ENTRY_STYLE_CHANGE_EVENT, handleCustomEvent);

    return () => {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener(HOME_ENTRY_STYLE_CHANGE_EVENT, handleCustomEvent);
    };
}
