import type { GameManifestEntry } from '../manifest.types';

const manifest: GameManifestEntry = {
    id: 'unmatched', type: 'game', enabled: true, statusTag: 'under_construction',
    titleKey: 'games.unmatched.title', descriptionKey: 'games.unmatched.description',
    category: 'wargame', playersKey: 'games.unmatched.players', icon: '⚔️',
    thumbnailPath: 'unmatched/thumbnails/cover', allowLocalMode: true, standaloneHome: true,
    playerOptions: [2, 4], bestPlayers: [2, 4], tags: ['card_driven', 'tactical', 'mode-competitive', 'mode-team'],
    ai: { capture: true, localAi: true, remoteAi: false },
    mobileProfile: 'landscape-adapted', preferredOrientation: 'landscape',
    mobileLayoutPreset: 'board-shell', shellTargets: ['pwa', 'app-webview'],
    mobileDelivery: { mode: 'package-managed', runtimeChannel: 'edge', modulePackId: 'unmatched', assetPackId: 'unmatched' },
    pageShell: { hidePlatformHud: true, keepBoardMountedOnPlayerViewChange: true },
};
export default manifest;
