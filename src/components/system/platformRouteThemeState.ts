import { applySystemDisplayThemeToDocument, readSystemDisplayThemePreference } from './systemDisplayTheme';

// index.html uses the same exclusions for the synchronous loader before Vite runs.
const NON_PLATFORM_ROUTE = /^\/(?:(?:play|local|tutorial|dev)(?:\/|$)|fate-domination-dev\/index\.html$|admin\/(?!(?:feedback|matches)\/?$).)/i;

export function isPlatformUiRoute(pathname: string) {
    return !NON_PLATFORM_ROUTE.test(pathname);
}

export function applyPlatformRouteTheme(platform: boolean) {
    if (platform) {
        applySystemDisplayThemeToDocument(readSystemDisplayThemePreference());
        document.documentElement.dataset.homeEntryStyle = 'modern';
        document.body.dataset.homeEntryStyle = 'modern';
    } else {
        delete document.documentElement.dataset.homeEntryStyle;
        delete document.body.dataset.homeEntryStyle;
    }
}
