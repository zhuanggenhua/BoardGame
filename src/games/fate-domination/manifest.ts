import type { GameManifestEntry } from '../manifest.types';

const entry: GameManifestEntry = {
    id: 'fate-domination',
    type: 'game',
    enabled: true,
    titleKey: 'games.fate-domination.title',
    descriptionKey: 'games.fate-domination.description',
    category: 'card',
    playersKey: 'games.fate-domination.players',
    icon: 'FD',
    thumbnailPath: 'fate-domination/thumbnails/cover',
    cursorTheme: 'fate-domination-table',
    allowLocalMode: false,
    playerOptions: [3, 4, 5, 6, 7],
    bestPlayers: [3, 4],
    setupOptions: {
        randomMasterPool: {
            type: 'boolean',
            labelKey: 'setup.randomMasterPool.label',
            default: false,
        },
        masterDraftCount: {
            type: 'stepper',
            labelKey: 'setup.masterDraftCount.label',
            min: 2,
            max: 13,
            default: 3,
            visibleWhen: { field: 'randomMasterPool', equals: true },
        },
        randomServantPool: {
            type: 'boolean',
            labelKey: 'setup.randomServantPool.label',
            default: false,
        },
        servantDraftCount: {
            type: 'stepper',
            labelKey: 'setup.servantDraftCount.label',
            min: 2,
            max: 5,
            default: 3,
            visibleWhen: { field: 'randomServantPool', equals: true },
        },
    },
    tags: ['card_driven', 'tabletop', 'prototype', 'american', 'wargame', 'mode-competitive'],
    mobileProfile: 'landscape-adapted',
    preferredOrientation: 'landscape',
    mobileLayoutPreset: 'map-shell',
    pageShell: { keepBoardMountedOnPlayerViewChange: true },
    shellTargets: ['pwa', 'app-webview', 'mini-program-webview'],
    ai: {
        capture: true,
        localAi: true,
        remoteAi: false,
        defaultLocalAiSeats: 'all-opponents',
    },
};

export const FATE_DOMINATION_MANIFEST: GameManifestEntry = entry;
export default entry;
