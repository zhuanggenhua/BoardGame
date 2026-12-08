import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { applyPlatformRouteTheme, isPlatformUiRoute } from './platformRouteThemeState';

export function PlatformRouteTheme() {
    const { pathname } = useLocation();
    const platform = isPlatformUiRoute(pathname);

    useLayoutEffect(() => {
        applyPlatformRouteTheme(platform);
        return () => applyPlatformRouteTheme(false);
    }, [platform]);

    return null;
}
