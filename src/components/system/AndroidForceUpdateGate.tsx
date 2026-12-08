import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PlatformButton } from '../common/ui';
import { PlatformProgress, PlatformUpdateSurface } from './PlatformUpdateSurface';
import type { AndroidForceUpdateState } from '../../lib/mobile/androidLiveUpdates';

interface AndroidForceUpdateGateProps {
    state: AndroidForceUpdateState;
    onRetry: () => void;
    onDismiss: () => void;
}

const resolveDescription = (
    state: AndroidForceUpdateState,
    t: ReturnType<typeof useTranslation<'lobby'>>['t'],
) => {
    if (state.message) {
        return state.message;
    }

    switch (state.phase) {
        case 'checking':
            return t('ota.forceUpdate.checkingDescription');
        case 'downloading':
            return t('ota.forceUpdate.downloadingDescription');
        case 'applying':
            return t('ota.forceUpdate.applyingDescription');
        case 'native-update-required':
            return state.requiredNativeVersion
                ? t('ota.forceUpdate.requiredDescriptionWithVersion', { version: state.requiredNativeVersion })
                : t('ota.forceUpdate.requiredDescription');
        case 'error':
            return t('ota.forceUpdate.errorDescription');
        default:
            return '';
    }
};

const resolveTitle = (
    state: AndroidForceUpdateState,
    t: ReturnType<typeof useTranslation<'lobby'>>['t'],
) => {
    if (state.title) {
        return state.title;
    }

    switch (state.phase) {
        case 'checking':
            return t('ota.forceUpdate.checkingTitle');
        case 'downloading':
            return t('ota.forceUpdate.downloadingTitle');
        case 'applying':
            return t('ota.forceUpdate.applyingTitle');
        case 'native-update-required':
            return t('ota.forceUpdate.requiredTitle');
        case 'error':
            return t('ota.forceUpdate.errorTitle');
        default:
            return '';
    }
};

export const AndroidForceUpdateGate = ({
    state,
    onRetry,
    onDismiss,
}: AndroidForceUpdateGateProps) => {
    const { t } = useTranslation('lobby');

    if (state.phase === 'hidden') {
        return null;
    }

    const isBlocking = state.blocking;
    const description = resolveDescription(state, t);
    const title = resolveTitle(state, t);
    const progressPercent = typeof state.progressPercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(state.progressPercent)))
        : undefined;
    const hasMeasuredDownloadProgress = state.phase === 'downloading' && typeof progressPercent === 'number';
    const isProgressVisible = state.phase === 'downloading';
    const isRetryVisible = state.phase === 'native-update-required' || state.phase === 'error';
    const displayVersion = state.displayVersion || state.version;

    return (
        <PlatformUpdateSurface blocking={isBlocking} title={title} closeLabel={t('ota.forceUpdate.closeAction')}
            onClose={state.phase !== 'applying' ? onDismiss : undefined}>
            <p className="platform-update-label">{t('ota.forceUpdate.eyebrow')}</p>
            <h2 className="mt-2">{title}</h2>
            <p className="mt-3 text-sm leading-6">{description}</p>
            {state.phase !== 'applying' && <p className="mt-2 text-xs">{t('ota.forceUpdate.cancelHint')}</p>}
            {(displayVersion || state.currentNativeVersion || state.requiredNativeVersion) && <div className="platform-update-panel space-y-2 text-sm">
                {displayVersion && <div className="flex justify-between gap-3"><span>{t('ota.forceUpdate.bundleVersion')}</span><strong>{displayVersion}</strong></div>}
                {state.currentNativeVersion && <div className="flex justify-between gap-3"><span>{t('ota.forceUpdate.currentAppVersion')}</span><strong>{state.currentNativeVersion}</strong></div>}
                {state.requiredNativeVersion && <div className="flex justify-between gap-3"><span>{t('ota.forceUpdate.requiredAppVersion')}</span><strong>{state.requiredNativeVersion}</strong></div>}
            </div>}
            {isProgressVisible && <div className="mt-5">
                <div className="mb-2 flex justify-between gap-3 text-sm"><span>{t('ota.forceUpdate.progressLabel')}</span><span>{hasMeasuredDownloadProgress ? t('ota.forceUpdate.progressPercent', { percent: progressPercent }) : t('ota.forceUpdate.progressPending')}</span></div>
                <PlatformProgress percent={progressPercent} label={t('ota.forceUpdate.progressLabel')} />
            </div>}
            {state.releaseNotes?.trim() && <div data-testid="ota-release-notes" className="platform-update-panel"><h3 className="font-bold">{t('ota.forceUpdate.releaseNotesTitle')}</h3><p className="mt-2 whitespace-pre-line text-sm">{state.releaseNotes.trim()}</p></div>}
            {state.reason && state.phase !== 'checking' && <p className="platform-update-panel platform-update-error text-sm">{state.reason}</p>}
            {isRetryVisible && <div className="mt-5"><PlatformButton variant="lime-3d" onClick={onRetry}><RefreshCw size={16} /><span>{t('ota.forceUpdate.retryAction')}</span></PlatformButton></div>}
        </PlatformUpdateSurface>
    );
};

export default AndroidForceUpdateGate;
