import { Capacitor, registerPlugin } from '@capacitor/core';
import type { GameOrientationPreference } from '../../shared/gameManifest.types';

const browser = registerPlugin<{ open(options: { url: string; orientation?: GameOrientationPreference }): Promise<void> }>('ExternalBrowser');

export function canOpenExternalBrowser(url: string): boolean {
    try {
        const parsed = new URL(url);
        return Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('ExternalBrowser')
            && (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
    } catch { return false; }
}

export function openExternalBrowser(url: string, preferredOrientation?: GameOrientationPreference): Promise<void> {
    return browser.open(preferredOrientation ? { url, orientation: preferredOrientation } : { url });
}
