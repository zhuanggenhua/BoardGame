import { PlatformButton } from '../common/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import { GAME_SERVER_URL } from '../../config/server';
import { GameRulesReader } from './GameRulesReader';
import { nativeGameRules } from './nativeGameRules';
import type { GameRulesDocument } from '../../shared/externalGames';

const rulebookUrl = (path: string) => Capacitor.isNativePlatform()
    ? `${GAME_SERVER_URL}${path}`
    : path;

export function GameRulesButton({ gameId, title, document, documents, text }: { gameId?: string; title: string; document?: GameRulesDocument; documents?: GameRulesDocument[]; text?: string }) {
    const { t } = useTranslation('lobby');
    const [sources, setSources] = useState<Array<{ text: string } | { url: string; name: string }>>();
    const [error, setError] = useState(false);
    const load = gameId ? nativeGameRules[gameId.toLowerCase()] : undefined;
    const nativePdf: Record<string, Array<{ url: string; name: string }>> = {
        'mage-wars': [{ url: rulebookUrl('/rulebooks/mage-wars.pdf'), name: t('platform.gameRules.mageWarsRulebook') }, { url: rulebookUrl('/rulebooks/mage-wars-faq.pdf'), name: t('platform.gameRules.mageWarsFaq') }],
        'the-gang': [{ url: rulebookUrl('/rulebooks/the-gang.pdf'), name: t('platform.gameRules.theGangRulebook') }],
    };
    const pdf = gameId ? nativePdf[gameId.toLowerCase()] : undefined;
    if (!document && !documents?.length && !text && !load && !pdf) return null;
    return <><PlatformButton variant="surface" type="button" data-testid="game-rules-open" onClick={() => {
        setError(false);
        if (documents?.length) setSources(documents.map(item => ({ url: item.url, name: item.name })));
        else if (document) setSources([{ url: document.url, name: document.name }]);
        else if (pdf) setSources(pdf);
        else if (text) setSources([{ text }]);
        else if (load) void load().then(result => setSources([{ text: result.default }])).catch(() => setError(true));
    }}>{t('platform.gameRules.open')}</PlatformButton>{error && <span role="alert">{t('platform.gameRules.loadFailedShort')}</span>}{sources && <GameRulesReader title={title} sources={sources} onClose={() => setSources(undefined)} />}</>;
}
