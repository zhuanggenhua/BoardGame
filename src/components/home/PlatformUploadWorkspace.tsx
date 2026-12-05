import { PlatformButton } from '../common/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { listGameSubmissions, saveGameSubmission, saveWebZipSubmission, submitGameSubmission, uploadSubmissionCover, uploadSubmissionRules, removeSubmissionRules, withdrawGameSubmission, type GameSubmissionDraft, type GameSubmissionRecord } from '../../api/game-submissions';
import { updateOwnedGame, uploadOwnedCover, uploadOwnedRules, removeOwnedRules, createCreatorChangelog } from '../../api/external-games';
import { MAX_RULES_FILE_BYTES, MAX_WEB_ZIP_BYTES, type ExternalGame, type ExternalGameOrientation } from '../../shared/externalGames';
import { useDocumentScrollLock } from '../../hooks/ui/useDocumentScrollLock';
import { resolveUgcAssetUrl } from '../../lib/ugcAssetUrl';
import { showModalDialog } from '../../lib/showModalDialog';
import { SubmissionCoverField } from './SubmissionCoverField';
import { RulesDocumentField } from './RulesDocumentField';
import { GAME_CATEGORIES, GAME_MODES, type GameMode } from '../../shared/gameCategories';
import { SubmissionDeleteAction } from './SubmissionDeleteAction';
import './platform-upload.css';

const statusLabelKeys = {
    draft: 'platform.uploadWorkspace.status.draft',
    pending: 'platform.uploadWorkspace.status.pending',
    approved: 'platform.uploadWorkspace.status.approved',
    rejected: 'platform.uploadWorkspace.status.rejected',
} as const;

function RoomSdkGuideLink() {
    const { t } = useTranslation('lobby');
    return <a className="platform-upload-sdk-guide" href="/developers/external-room-sdk" target="_blank" rel="noopener">
        {t('platform.uploadWorkspace.roomSdkGuide')}
    </a>;
}

export function GameSubmissionForm({ record, ownedGame, onSaved, onDraftSaved, headerAction }: { record?: GameSubmissionRecord; ownedGame?: ExternalGame; onSaved: (id: string) => void | Promise<void>; onDraftSaved?: (record: GameSubmissionRecord) => void | Promise<void>; headerAction?: ReactNode }) {
    const { token } = useAuth();
    const { t } = useTranslation(['lobby', 'common']);
    const [draftId, setDraftId] = useState(record?.submissionId);
    const source = ownedGame ?? record;
    const [category, setCategory] = useState(source?.category ?? 'uncategorized');
    const [minPlayerChoice, setMinPlayerChoice] = useState<number | undefined>(source?.minPlayers);
    const [maxPlayerChoice, setMaxPlayerChoice] = useState<number | undefined>(source?.maxPlayers);
    const [url, setUrl] = useState(source?.webZipName ? '' : source?.url ?? '');
    const [gameSource, setGameSource] = useState<'' | 'url' | 'zip'>(source?.webZipName ? 'zip' : source ? 'url' : '');
    const [savedZip, setSavedZip] = useState(() => source?.webZipName ? { name: source.webZipName, url: source.url } : undefined);
    const [zipFile, setZipFile] = useState<File>();
    const [zipError, setZipError] = useState('');
    const [file, setFile] = useState<File>();
    const [rulesFiles, setRulesFiles] = useState<File[]>([]);
    const [removedRules, setRemovedRules] = useState<string[]>([]);
    const [rulesError, setRulesError] = useState('');
    const [preview, setPreview] = useState(source?.coverUrl ? resolveUgcAssetUrl(source.coverUrl) : '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        if (!file) { setPreview(source?.coverUrl ? resolveUgcAssetUrl(source.coverUrl) : ''); return; }
        const objectUrl = URL.createObjectURL(file); setPreview(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [file, source?.coverUrl]);
    let validUrl = false;
    try { const parsed = new URL(url); validUrl = ['http:', 'https:'].includes(parsed.protocol) && Boolean(parsed.hostname) && !parsed.username && !parsed.password; } catch { /* Empty or incomplete input is an editable form state. */ }
    return <form className="platform-upload-form platform-submission-form" onSubmit={async event => {
        event.preventDefault();
        const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? 'submit';
        if (!token || busy || !gameSource || rulesError || (gameSource === 'zip' && zipError)) return;
        const form = new FormData(event.currentTarget);
        const minPlayers = form.get('minPlayers') ? Number(form.get('minPlayers')) : undefined;
        const maxPlayers = form.get('maxPlayers') ? Number(form.get('maxPlayers')) : undefined;
        const authorProfileUrl = String(form.get('authorProfileUrl') ?? '').trim();
        const updateNotes = String(form.get('updateNotes') ?? '').trim();
        const rawOrientation = String(form.get('preferredOrientation') ?? '');
        const preferredOrientation: ExternalGameOrientation | undefined =
            rawOrientation === 'landscape' || rawOrientation === 'portrait' ? rawOrientation : undefined;
        const data: GameSubmissionDraft = {
            gameMode: (form.get('gameMode') as GameMode) || undefined,
            ...(preferredOrientation ? { preferredOrientation } : {}),
            name: String(form.get('name') ?? '').trim(), url: gameSource === 'zip' ? savedZip?.url ?? '' : url.trim(), category,
            minPlayers, maxPlayers, bestPlayers: form.getAll('bestPlayers').map(Number), ...(authorProfileUrl ? { authorProfileUrl } : {}),
            author: String(form.get('author') ?? '').trim(), description: String(form.get('description') ?? '').trim(), rules: source?.rules ?? '',
            ...(source?.durationMinutes != null ? { durationMinutes: source.durationMinutes } : {}),
        };
        if ((gameSource === 'url' && !validUrl) || ((minPlayers == null) !== (maxPlayers == null)) || (minPlayers != null && maxPlayers != null && minPlayers > maxPlayers)) { setError(t('platform.uploadWorkspace.invalidSubmission')); return; }
        if (gameSource === 'zip' && !zipFile && !savedZip) { setZipError(t('platform.uploadWorkspace.zipRequired')); return; }
        setBusy(true); setError('');
        try {
            if (ownedGame) {
                await updateOwnedGame(token, ownedGame.gameId, { ...data, published: form.get('published') === 'on' });
                if (file) await uploadOwnedCover(token, ownedGame.gameId, file);
                for (const url of removedRules) await removeOwnedRules(token, ownedGame.gameId, url);
                if (rulesFiles.length) { for (const file of rulesFiles) await uploadOwnedRules(token, ownedGame.gameId, file); }
                if (updateNotes) await createCreatorChangelog(token, ownedGame.gameId, '游戏更新', updateNotes);
                await onSaved(ownedGame.gameId);
            } else {
                const saved = gameSource === 'zip' && zipFile
                    ? await saveWebZipSubmission(token, data, zipFile, draftId)
                    : await saveGameSubmission(token, data, draftId);
                setDraftId(saved.submissionId);
                setSavedZip(saved.webZipName ? { name: saved.webZipName, url: saved.url } : undefined);
                setZipFile(undefined);
                if (!draftId) await onDraftSaved?.(saved);
                if (file) await uploadSubmissionCover(token, saved.submissionId, file);
                for (const url of removedRules) await removeSubmissionRules(token, saved.submissionId, url);
                if (rulesFiles.length && !rulesError) { for (const file of rulesFiles) await uploadSubmissionRules(token, saved.submissionId, file); }
                if (action === 'submit') {
                    const published = await submitGameSubmission(token, saved.submissionId);
                    const gameId = published.gameId ?? record?.gameId;
                    if (updateNotes && !gameId) throw new Error('游戏已更新，但无法取得作品编号，更新日志未发布');
                    if (updateNotes && gameId) await createCreatorChangelog(token, gameId, '游戏更新', updateNotes);
                }
                await onSaved(saved.submissionId);
            }
            setRulesFiles([]); setRemovedRules([]);
        } catch (cause) { setError(cause instanceof Error ? cause.message : t('platform.uploadWorkspace.submitFailed')); }
        finally { setBusy(false); }
    }}>
        <header className="platform-upload-form-heading"><div className="platform-upload-title"><h2>{source ? source.name : t('platform.uploadWorkspace.title')}</h2>{!ownedGame && <RoomSdkGuideLink />}</div>{headerAction}</header>
        <p>{ownedGame ? t('platform.uploadWorkspace.editDescription') : t('platform.uploadWorkspace.description')}</p>
        {record && <p role="status">{t(statusLabelKeys[record.status])}{record.reviewComment ? ` · ${record.reviewComment}` : ''}</p>}
        {record?.status === 'pending' && <PlatformButton type="button" disabled={busy} onClick={async () => {
            if (!token) return;
            setBusy(true); setError('');
            try { await submitGameSubmission(token, record.submissionId); await onSaved(record.submissionId); }
            catch (cause) { setError(cause instanceof Error ? cause.message : t('platform.uploadWorkspace.submitFailed')); }
            finally { setBusy(false); }
        }}>{t('platform.uploadWorkspace.submit')}</PlatformButton>}
        <fieldset disabled={record?.status === 'pending' || busy} className="platform-upload-fields">
            <section className="platform-upload-section platform-upload-basic">
            <h3>{t('platform.uploadWorkspace.basicInformation')}</h3>
            <div className="platform-upload-input-grid">
            {!ownedGame && <fieldset className="platform-upload-type">
                <legend>{t('platform.uploadWorkspace.submissionType')}</legend>
                <div className="platform-upload-type-options">
                    {(['url', 'zip'] as const).map(type => <label key={type}>
                        <input type="radio" name="gameSource" value={type} checked={gameSource === type} required onChange={() => {
                            setGameSource(type);
                            setZipFile(undefined); setZipError(''); setError('');
                        }} />
                        <span>{t(type === 'url' ? 'platform.uploadWorkspace.gameUrl' : 'platform.uploadWorkspace.webZip')}</span>
                    </label>)}
                </div>
            </fieldset>}
            <label>{t('platform.uploadWorkspace.gameName')}<input name="name" maxLength={100} defaultValue={source?.name} /></label>
            {gameSource === 'zip' ? <div className={ownedGame ? undefined : 'platform-upload-source-field'} key="web-zip"><label>{t('platform.uploadWorkspace.webZip')}
                {!ownedGame && <input key={savedZip?.url} type="file" accept=".zip" required={!savedZip} aria-label={t('platform.uploadWorkspace.webZip')} aria-describedby="submission-zip-check" onChange={event => {
                    const selected = event.currentTarget.files?.[0];
                    setZipFile(undefined); setZipError(''); setError('');
                    if (!selected) return;
                    if (!/\.zip$/i.test(selected.name)) { setZipError(t('platform.uploadWorkspace.zipRequired')); return; }
                    if (selected.size > MAX_WEB_ZIP_BYTES) { setZipError(t('platform.uploadWorkspace.zipTooLarge')); return; }
                    setZipFile(selected);
                }} />}
                {savedZip && <span>{savedZip.name}</span>}
                <small id="submission-zip-check">{ownedGame ? t('platform.uploadWorkspace.zipUpdateHint') : t('platform.uploadWorkspace.zipHint')}</small>
                {zipError && <small role="alert">{zipError}</small>}
            </label></div> : gameSource === 'url' && <label key="game-link" className={ownedGame ? undefined : 'platform-upload-source-field'}>{t('platform.uploadWorkspace.gameUrl')}<input name="url" type="url" required value={url} onChange={event => setUrl(event.target.value)} placeholder="https://" aria-label={t('platform.uploadWorkspace.gameUrl')} aria-describedby="submission-url-check" />
                <small id="submission-url-check">{!url ? t('platform.uploadWorkspace.urlEmptyHint') : validUrl ? t('platform.uploadWorkspace.urlValid') : t('platform.uploadWorkspace.urlInvalid')}</small>
            </label>}
            <div className="platform-upload-game-meta">
            <label>{t('platform.uploadWorkspace.category')}<select name="category" value={category} onChange={event => setCategory(event.target.value)}>
                <option value="uncategorized">{t('platform.uploadWorkspace.uncategorized')}</option>
                {source?.category && source.category !== 'uncategorized' && !GAME_CATEGORIES.some(([id]) => id === source.category) && <option value={source.category}>{source.category}</option>}
                {GAME_CATEGORIES.map(([id, label]) => <option key={id} value={id}>{t(`common:category.${id}`, { defaultValue: label })}</option>)}
            </select></label>
            <label>{t('platform.uploadWorkspace.gameMode')}<select name="gameMode" defaultValue={source?.gameMode ?? ''}>
                <option value="">{t('platform.uploadWorkspace.notProvided')}</option>{GAME_MODES.map(([id, label]) => <option key={id} value={id}>{t(`platform.gameModes.${id}`, { defaultValue: label })}</option>)}
            </select></label>
            <label>{t('platform.uploadWorkspace.orientation')}<select name="preferredOrientation" defaultValue={source?.preferredOrientation ?? ''}>
                <option value="">{t('platform.uploadWorkspace.orientationAuto')}</option>
                <option value="landscape">{t('platform.uploadWorkspace.orientationLandscape')}</option>
                <option value="portrait">{t('platform.uploadWorkspace.orientationPortrait')}</option>
            </select></label>
            <fieldset className="platform-upload-players"><legend>{t('platform.uploadWorkspace.players')}</legend><div className="platform-player-range">
                <select name="minPlayers" aria-label={t('platform.uploadWorkspace.minPlayers')} value={minPlayerChoice ?? ''} onChange={event => setMinPlayerChoice(event.target.value ? Number(event.target.value) : undefined)}><option value="">{t('platform.uploadWorkspace.notProvided')}</option>{Array.from({ length: 16 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select>
                <span>{t('platform.uploadWorkspace.rangeSeparator')}</span><select name="maxPlayers" aria-label={t('platform.uploadWorkspace.maxPlayers')} value={maxPlayerChoice ?? ''} onChange={event => setMaxPlayerChoice(event.target.value ? Number(event.target.value) : undefined)}><option value="">{t('platform.uploadWorkspace.notProvided')}</option>{Array.from({ length: 16 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select>
            </div></fieldset>
            </div>
            <fieldset><legend>{t('uploadExtra.bestPlayers')}</legend><div className="platform-best-player-options">{minPlayerChoice != null && maxPlayerChoice != null && minPlayerChoice <= maxPlayerChoice && Array.from({ length: maxPlayerChoice - minPlayerChoice + 1 }, (_, i) => i + minPlayerChoice).map(n => <label key={n}><input type="checkbox" name="bestPlayers" value={n} defaultChecked={source?.bestPlayers?.includes(n)} />{n}</label>)}</div></fieldset>
            <label>{t('platform.uploadWorkspace.author')}<input name="author" maxLength={100} defaultValue={source?.author} /></label>
            <label>{t('platform.uploadWorkspace.authorProfile')}<input name="authorProfileUrl" type="url" maxLength={2048} defaultValue={source?.authorProfileUrl} placeholder="https://" /></label>
            </div>
            </section>
            <section className="platform-upload-section platform-upload-cover-section">
                <h3>{t('platform.uploadWorkspace.cover')}</h3>
                <SubmissionCoverField preview={preview} fileName={file?.name} disabled={record?.status === 'pending' || busy}
                    onSelect={selected => { setError(''); setFile(selected); }}
                    onPreviewError={() => { setPreview(''); setError(t('platform.uploadWorkspace.coverUnreadable')); }} />
            </section>
            <section className="platform-upload-section platform-upload-content-section">
            <h3>{t('platform.uploadWorkspace.gameContent')}</h3>
            <div className="platform-upload-input-grid">
            {(ownedGame || record?.gameId) && <label>{t('uploadExtra.updateNotes')}<textarea name="updateNotes" maxLength={20000} /></label>}
            <label>{t('platform.uploadWorkspace.introduction')}<textarea name="description" aria-label={t('platform.uploadWorkspace.introduction')} maxLength={10000} defaultValue={source?.description} /></label>
            <div className="platform-upload-rules">
                <RulesDocumentField documents={(source?.rulesDocuments ?? (source?.rulesDocument ? [source.rulesDocument] : [])).filter(item => !removedRules.includes(item.url))} files={rulesFiles} error={rulesError}
                    disabled={record?.status === 'pending' || busy} onSelect={next => {
                        if (next.size > MAX_RULES_FILE_BYTES) { setRulesError(t('platform.uploadWorkspace.rulesFileTooLarge')); return; }
                        if (!/\.(pdf|txt|md)$/i.test(next.name)) { setRulesError('请选择 PDF、TXT 或 Markdown 规则文件'); return; }
                        setRulesError(''); setRulesFiles(previous => [...previous.filter(file => file.name !== next.name), next]);
                    }} onRemove={() => { setRulesFiles([]); setRulesError(''); }}
                    onRemoveDocument={url => setRemovedRules(previous => [...previous, url])}
                    onRemoveFile={name => setRulesFiles(previous => previous.filter(file => file.name !== name))} />
            </div>
            </div>
            </section>
            {ownedGame && <label className="platform-upload-published"><input type="checkbox" name="published" defaultChecked={ownedGame.published} /> {t('platform.uploadWorkspace.publishInDiscovery')}</label>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {record?.status === 'pending' ? <PlatformButton type="button" className="platform-upload-withdraw" disabled={busy} onClick={async () => {
            if (!token) return; setBusy(true); setError('');
            try { await withdrawGameSubmission(token, record.submissionId); await onSaved(record.submissionId); }
            catch (cause) { setError(cause instanceof Error ? cause.message : t('platform.uploadWorkspace.withdrawFailed')); } finally { setBusy(false); }
        }}>{t('platform.uploadWorkspace.withdraw')}</PlatformButton> : <div className="platform-upload-actions">
            {!ownedGame && <PlatformButton type="submit" value="draft" disabled={busy}>{t('platform.uploadWorkspace.saveDraft')}</PlatformButton>}
            <PlatformButton variant="lime-3d" className="platform-submit" type="submit" value="submit" disabled={busy}>{busy ? t('platform.uploadWorkspace.submitting') : ownedGame ? t('platform.uploadWorkspace.saveWork') : t('platform.uploadWorkspace.submit')}</PlatformButton>
        </div>}
    </form>;
}

export function PlatformUploadWorkspace({ onLogin, submissionId: selectedId, onSelectSubmission, onBack }: { onLogin: () => void; submissionId?: string; onSelectSubmission: (id?: string) => void; onBack?: () => void }) {
    const { token, user } = useAuth();
    const { t } = useTranslation(['lobby', 'common']);
    const client = useQueryClient();
    // 仅显式选择另一份投稿时重建编辑器；首次保存生成编号时保留输入、文件和错误状态。
    const [editorRevision, setEditorRevision] = useState(0);
    const [showList, setShowList] = useState(false);
    const listDialog = useRef<HTMLDialogElement>(null);
    useDocumentScrollLock(Boolean(user) && showList);
    useEffect(() => {
        const node = listDialog.current;
        return () => { if (node?.open) node.close(); };
    }, [user]);
    useEffect(() => { if (!user) setShowList(false); }, [user]);
    useEffect(() => {
        if (showList && listDialog.current && !listDialog.current.open) showModalDialog(listDialog.current);
        if (!showList && listDialog.current?.open) listDialog.current.close();
    }, [showList]);
    const queryKey = ['game-submissions', user?.id] as const;
    const records = useQuery({ queryKey, queryFn: () => listGameSubmissions(token!), enabled: Boolean(token && user) });
    if (!user) return <section className="platform-upload-login">
        <div className="platform-upload-title"><h2>{t('platform.uploadWorkspace.title')}</h2><RoomSdkGuideLink /></div>
        <p>{t('platform.uploadWorkspace.loginPrompt')}</p>
        <PlatformButton type="button" onClick={onLogin}>{t('platform.profile.login')}</PlatformButton>
    </section>;
    const selected = records.data?.items.find(record => record.submissionId === selectedId);
    const select = (id?: string) => { if (id !== selectedId) setEditorRevision(value => value + 1); onSelectSubmission(id); setShowList(false); };
    const listContent = <>
        <PlatformButton type="button" onClick={() => select(undefined)}>{t('platform.uploadWorkspace.title')}</PlatformButton>
        {records.data?.items.map(record => <PlatformButton key={record.submissionId} type="button" aria-current={record.submissionId === selectedId ? 'page' : undefined}
            onClick={() => select(record.submissionId)}>{record.name}<small>{t(statusLabelKeys[record.status])}</small></PlatformButton>)}
        {records.isPending && <p role="status">{t('platform.uploadWorkspace.loading')}</p>}
        {records.isSuccess && records.data.items.length === 0 && <p className="platform-upload-empty" role="status">{t('platform.uploadWorkspace.empty')}</p>}
        {records.error && (!selectedId || showList) && <p role="alert">{t('platform.uploadWorkspace.loadFailed')}<PlatformButton type="button" onClick={() => void records.refetch()}>{t('platform.retry')}</PlatformButton></p>}
    </>;
    return <section className="platform-upload-workspace">
        <aside className="platform-upload-list">{listContent}</aside>
        <dialog ref={listDialog} className="platform-upload-drawer" aria-label={t('platform.uploadWorkspace.list')} onCancel={() => setShowList(false)} onClose={() => setShowList(false)} onClick={event => {
            if (event.target === event.currentTarget) setShowList(false);
        }}>
            {showList && <div className="platform-upload-drawer-panel"><header><h2>{t('platform.uploadWorkspace.list')}</h2><PlatformButton type="button" aria-label={t('platform.uploadWorkspace.closeList')} onClick={() => setShowList(false)}>×</PlatformButton></header>{listContent}</div>}
        </dialog>
        <div>{onBack && <PlatformButton type="button" className="platform-upload-back" onClick={onBack}>← {t('platform.uploadWorkspace.backToSubmissions')}</PlatformButton>}
        {selectedId && !selected && records.isPending ? <p role="status">{t('platform.uploadWorkspace.loadingSelected')}</p>
            : selectedId && !selected && records.isError ? <p role="alert">{t('platform.uploadWorkspace.loadFailed')} <PlatformButton type="button" onClick={() => void records.refetch()}>{t('platform.retry')}</PlatformButton></p>
            : selectedId && !selected && records.isSuccess ? <p role="alert">{t('platform.uploadWorkspace.submissionNotFound')} <PlatformButton type="button" onClick={() => select(undefined)}>{t('platform.uploadWorkspace.newSubmission')}</PlatformButton></p>
            : <GameSubmissionForm key={editorRevision} record={selected} onDraftSaved={async saved => {
                await client.cancelQueries({ queryKey });
                client.setQueryData<{ items: GameSubmissionRecord[] }>(queryKey, previous => ({ items: [saved, ...(previous?.items ?? []).filter(item => item.submissionId !== saved.submissionId)] }));
                onSelectSubmission(saved.submissionId);
            }} onSaved={async id => {
            await Promise.all([client.invalidateQueries({ queryKey }), client.invalidateQueries({ queryKey: ['external-games'] })]); onSelectSubmission(id);
        }} headerAction={<div className="platform-upload-header-actions">
            {selected && token && <SubmissionDeleteAction record={selected} token={token} userId={user.id}
                className="platform-upload-delete" onDeleted={() => select(undefined)} />}
            <PlatformButton className="platform-upload-list-toggle" type="button" aria-expanded={showList} onClick={() => setShowList(true)}>{t('platform.uploadWorkspace.list')}</PlatformButton>
        </div>} />}
        </div>
    </section>;
}
