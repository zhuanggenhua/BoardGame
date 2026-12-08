import { PlatformButton, PlatformIconButton } from '../common/ui';
import { useRef, useState, type DragEvent } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { GameRulesDocument } from '../../shared/externalGames';

interface RulesDocumentFieldProps {
    document?: GameRulesDocument;
    file?: File;
    files?: File[];
    documents?: GameRulesDocument[];
    disabled: boolean;
    error: string;
    onSelect: (file: File) => void;
    onRemove: () => void;
    onRemoveDocument?: (url: string) => void;
    onRemoveFile?: (name: string) => void;
}

/** 文件选择与已保存附件的展示；持久化由投稿或作品表单完成。 */
export function RulesDocumentField({ document, documents, file, files, disabled, error, onSelect, onRemove, onRemoveDocument, onRemoveFile }: RulesDocumentFieldProps) {
    const { t } = useTranslation('lobby');
    const input = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const stored = documents ?? (document ? [document] : []);
    const pending = files ?? (file ? [file] : []);
    const selected = [...stored, ...pending];
    const drop = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault(); setDragging(false);
        if (!disabled) Array.from(event.dataTransfer.files).forEach(onSelect);
    };
    return <div className={`platform-rules-upload${dragging && !disabled ? ' is-dragging' : ''}`} onDrop={drop}
        onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}>
        <span className="platform-rules-label">{t('platform.uploadWorkspace.rulesFile')}</span>
        <input ref={input} type="file" multiple hidden accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" disabled={disabled} aria-label={t('platform.uploadWorkspace.rulesFile')}
            onChange={event => { Array.from(event.target.files ?? []).forEach(onSelect); event.currentTarget.value = ''; }} />
        {selected.map(item => <div className="platform-rules-file-row" key={'url' in item ? item.url : item.name}>
            <FileText size={24} aria-hidden="true" />
            <div className="platform-rules-file-info">
                {'url' in item ? <a href={item.url} target="_blank" rel="noopener noreferrer" title={item.name}>{item.name}</a> : <span title={item.name}>{item.name}</span>}
                <small>{Math.max(1, Math.ceil(item.size / 1024))} KB{!('url' in item) && ` · ${t('platform.uploadWorkspace.fileNotSaved')}`}</small>
            </div>
            <PlatformIconButton type="button" className="platform-rules-remove" disabled={disabled} aria-label={`${t('platform.uploadWorkspace.removeRulesFile')} ${item.name}`} onClick={() => {
                if ('url' in item && onRemoveDocument) onRemoveDocument(item.url);
                else if (!('url' in item) && onRemoveFile) onRemoveFile(item.name);
                else onRemove();
            }}><X size={18} /></PlatformIconButton>
        </div>)}
        <PlatformButton type="button" className="platform-rules-picker" disabled={disabled} onClick={() => input.current?.click()}>
            <Upload size={20} aria-hidden="true" /><span>{t('platform.uploadWorkspace.addRulesFile')}</span>
        </PlatformButton>
        <small className="platform-rules-help">{t('platform.uploadWorkspace.rulesFileHelp')}</small>
        {error && <p role="alert" className="platform-rules-error"><span>{error}</span>{!selected.length && <PlatformIconButton type="button" className="platform-rules-remove" disabled={disabled}
            aria-label={t('platform.uploadWorkspace.removeRulesFile')} onClick={onRemove}><X size={18} /></PlatformIconButton>}</p>}
    </div>;
}
