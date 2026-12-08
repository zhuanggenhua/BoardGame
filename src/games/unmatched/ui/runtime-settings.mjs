import { loadSettings, SETTINGS_DEFAULTS } from './profile-store.mjs';
let settings = typeof localStorage === 'undefined' ? {...SETTINGS_DEFAULTS} : loadSettings(localStorage);
if (typeof window !== 'undefined') window.addEventListener('unmatched-settings', event => { settings = {...settings,...event.detail}; });
export const playbackSpeed = () => settings.animationSpeed;
export const runtimeSettings = () => settings;
