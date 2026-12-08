import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PlatformRouteTheme } from '../PlatformRouteTheme';
import { isPlatformUiRoute } from '../platformRouteThemeState';
import { SYSTEM_DISPLAY_THEME_STORAGE_KEY } from '../systemDisplayTheme';

afterEach(() => {
    cleanup();
    localStorage.removeItem(SYSTEM_DISPLAY_THEME_STORAGE_KEY);
    delete document.documentElement.dataset.systemDisplayTheme;
    delete document.body.dataset.systemDisplayTheme;
    document.documentElement.style.removeProperty('color-scheme');
});

function RouteControls() {
    const navigate = useNavigate();
    return (
        <>
            <button onClick={() => navigate('/play/tictactoe/local')}>对局</button>
            <button onClick={() => navigate('/missing-route')}>404</button>
        </>
    );
}

describe('平台公共路由主题', () => {
    it.each(['/', '/external/demo', '/developers/external-room-sdk', '/games/betrayal/config', '/admin', '/admin/feedback', '/admin/matches/', '/maintenance', '/unknown'])(
        '覆盖公共入口 %s',
        (pathname) => expect(isPlatformUiRoute(pathname)).toBe(true),
    );

    it.each(['/play', '/play/demo/tutorial', '/local/demo', '/tutorial/demo', '/admin/health', '/dev/slicer', '/fate-domination-dev/index.html'])(
        '保留隔离入口 %s',
        (pathname) => expect(isPlatformUiRoute(pathname)).toBe(false),
    );

    it('外链直达继承夜间主题，切到对局清除平台范围，返回公共页重新建立范围', () => {
        localStorage.setItem(SYSTEM_DISPLAY_THEME_STORAGE_KEY, 'night');
        render(
            <MemoryRouter initialEntries={['/external/demo']}>
                <PlatformRouteTheme />
                <RouteControls />
            </MemoryRouter>,
        );

        expect(document.documentElement).toHaveAttribute('data-home-entry-style', 'modern');
        expect(document.body).toHaveAttribute('data-home-entry-style', 'modern');
        expect(document.body).toHaveAttribute('data-system-display-theme', 'night');

        fireEvent.click(screen.getByRole('button', { name: '对局' }));
        expect(document.documentElement).not.toHaveAttribute('data-home-entry-style');
        expect(document.body).not.toHaveAttribute('data-home-entry-style');

        fireEvent.click(screen.getByRole('button', { name: '404' }));
        expect(document.documentElement).toHaveAttribute('data-home-entry-style', 'modern');
        expect(document.documentElement).toHaveAttribute('data-system-display-theme', 'night');
    });
});
