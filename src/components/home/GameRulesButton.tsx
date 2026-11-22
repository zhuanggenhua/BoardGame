import { useState } from 'react';
import { GameRulesReader } from './GameRulesReader';
import { nativeGameRules } from './nativeGameRules';
import type { GameRulesDocument } from '../../shared/externalGames';

export function GameRulesButton({ gameId, title, document, documents, text }: { gameId?: string; title: string; document?: GameRulesDocument; documents?: GameRulesDocument[]; text?: string }) {
    const [sources, setSources] = useState<Array<{ text: string } | { url: string; name: string }>>();
    const [error, setError] = useState(false);
    const load = gameId ? nativeGameRules[gameId.toLowerCase()] : undefined;
    const nativePdf: Record<string, Array<{ url: string; name: string }>> = {
        'mage-wars': [{ url: '/rulebooks/mage-wars.pdf', name: '法师战争规则书.pdf' }, { url: '/rulebooks/mage-wars-faq.pdf', name: '常见问题与勘误.pdf' }],
        'the-gang': [{ url: '/rulebooks/the-gang.pdf', name: '纸牌帮规则书.pdf' }],
    };
    const pdf = gameId ? nativePdf[gameId.toLowerCase()] : undefined;
    if (!document && !documents?.length && !text && !load && !pdf) return null;
    return <><button type="button" data-testid="game-rules-open" onClick={() => {
        setError(false);
        if (documents?.length) setSources(documents.map(item => ({ url: item.url, name: item.name })));
        else if (document) setSources([{ url: document.url, name: document.name }]);
        else if (pdf) setSources(pdf);
        else if (text) setSources([{ text }]);
        else if (load) void load().then(result => setSources([{ text: result.default }])).catch(() => setError(true));
    }}>游戏规则</button>{error && <span role="alert">规则加载失败</span>}{sources && <GameRulesReader title={title} sources={sources} onClose={() => setSources(undefined)} />}</>;
}
