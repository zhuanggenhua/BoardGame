import type { GameManifestEntry } from '../manifest.types';
import { FATE_MAX_AI_SEATS } from './data/identityImplementation';

const entry: GameManifestEntry = {
    id: 'fate-domination',
    type: 'game',
    enabled: true,
    statusTag: 'under_construction',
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
        maxAiSeats: FATE_MAX_AI_SEATS,
    },
};

export const FATE_DOMINATION_MANIFEST: GameManifestEntry = entry;
export default entry;
