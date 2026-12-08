import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Markdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { PdfRulesViewer } from './PdfRulesViewer';
import { PlatformIconButton } from '../common/ui';
import './game-rules-reader.css';

type RulesSource = { text: string } | { url: string; name: string };
export function GameRulesReader({ title, sources, onClose }: { title: string; sources: RulesSource[]; onClose: () => void }) {
    const { t } = useTranslation('lobby');
    const [selected, setSelected] = useState(0);
    const source = sources[selected];
    const [loadedText, setLoadedText] = useState('');
    const text = 'text' in source ? source.text : loadedText;
    const [error, setError] = useState(false);
    const isPdf = 'url' in source && /\.pdf$/i.test(source.name);
    useEffect(() => {
        if (!('url' in source) || isPdf) return;
        const controller = new AbortController();
        void fetch(source.url, { signal: controller.signal }).then(response => {
            if (!response.ok) throw new Error('rules fetch failed');
            return response.text();
        }).then(setLoadedText).catch(() => { if (!controller.signal.aborted) setError(true); });
        return () => controller.abort();
    }, [source, isPdf]);
    return createPortal(<div className="rules-reader-backdrop" onClick={onClose}>
        <section className="rules-reader" role="dialog" aria-modal="true" aria-label={t('platform.gameRules.dialogLabel', { title })} onClick={event => event.stopPropagation()}>
            <header><strong>{t('platform.gameRules.heading', { title })}</strong>{sources.length > 1 && <select aria-label={t('platform.gameRules.chooseFile')} value={selected} onChange={event => { setSelected(Number(event.target.value)); setLoadedText(''); setError(false); }}>{sources.map((item, index) => <option key={index} value={index}>{'name' in item ? item.name : t('platform.gameRules.fileOption')}</option>)}</select>}<PlatformIconButton onClick={onClose} aria-label={t('platform.gameRules.close')}>×</PlatformIconButton></header>
            {isPdf && 'url' in source ? <PdfRulesViewer key={source.url} url={source.url} />
                : <article key={selected} className="rules-reader-text">{error ? t('platform.gameRules.loadFailed') : <Markdown skipHtml>{text}</Markdown>}</article>}
        </section>
    </div>, document.body);
}
