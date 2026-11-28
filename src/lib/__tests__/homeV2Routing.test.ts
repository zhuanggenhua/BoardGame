import { describe, expect, it } from 'vitest';
import { isHomeEntryRoute, resolveHomeEntryStyle } from '../homeV2Routing';

describe('首页样式', () => {
    it('忽略旧的本地偏好和链接参数，统一使用现代样式', () => {
        window.localStorage.setItem('bg_home_entry_style', 'classic');
        expect(resolveHomeEntryStyle()).toBe('modern');
        expect(resolveHomeEntryStyle('homeStyle=classic')).toBe('modern');
        expect(resolveHomeEntryStyle('homeStyle=book')).toBe('modern');
        window.localStorage.removeItem('bg_home_entry_style');
    });

    it('识别首页入口', () => {
        expect(isHomeEntryRoute('/')).toBe(true);
        expect(isHomeEntryRoute('/index.html')).toBe(true);
        expect(isHomeEntryRoute('/dev/home-v2-preview')).toBe(false);
    });
});
