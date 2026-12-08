import { useTranslation } from 'react-i18next';
import { PlatformButton } from '../common/ui';
import { PlatformProgress, PlatformUpdateSurface } from './PlatformUpdateSurface';
import type { AndroidNativeUpdateState } from '../../lib/mobile/androidNativeUpdates';
import { GameChangelogPreview } from './GameChangelogPreview';

interface AndroidNativeUpdateGateProps {
    state: AndroidNativeUpdateState;
    canDismiss?: boolean;
    onRetry: () => void;
    onDismiss: () => void;
    onOpenSettings: () => void;
    onContinueInstall: () => void;
}

const resolveTitle = (
    state: AndroidNativeUpdateState,
    t: ReturnType<typeof useTranslation<'lobby'>>['t'],
) => {
    if (state.title) {
        return state.title;
    }

    switch (state.phase) {
        case 'checking':
            return t('nativeUpdate.title.checking');
        case 'downloading':
            return t('nativeUpdate.title.downloading');
        case 'verifying':
            return t('nativeUpdate.title.verifying');
        case 'permission-required':
            return t('nativeUpdate.title.permission');
        case 'installing':
            return t('nativeUpdate.title.installing');
        case 'error':
            return t('nativeUpdate.title.error');
        default:
            return t('nativeUpdate.title.default');
    }
};

const resolveDescription = (
    state: AndroidNativeUpdateState,
    t: ReturnType<typeof useTranslation<'lobby'>>['t'],
) => {
    if (state.message) {
        return state.message;
    }

    switch (state.phase) {
        case 'checking':
            return t('nativeUpdate.description.checking');
        case 'downloading':
            return t('nativeUpdate.description.downloading');
        case 'verifying':
            return t('nativeUpdate.description.verifying');
        case 'permission-required':
            return t('nativeUpdate.description.permission');
        case 'installing':
            return t('nativeUpdate.description.installing');
        case 'error':
            return t('nativeUpdate.description.error');
        default:
            return t('nativeUpdate.description.default');
    }
};

export const AndroidNativeUpdateGate = ({
    state,
    canDismiss = true,
    onRetry,
    onDismiss,
    onOpenSettings,
    onContinueInstall,
}: AndroidNativeUpdateGateProps) => {
    const { t } = useTranslation('lobby');

    if (state.phase === 'hidden') {
        return null;
    }

    const isBlocking = state.blocking;
    const title = resolveTitle(state, t);
    const description = resolveDescription(state, t);
    const progressPercent = typeof state.progressPercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(state.progressPercent)))
        : undefined;
    const showProgress = state.phase === 'downloading' || state.phase === 'verifying';
    const showPermissionActions = state.phase === 'permission-required';
    const showRetry = state.phase === 'error';
    const hasMeasuredProgress = typeof progressPercent === 'number';

    return (
        <PlatformUpdateSurface blocking={isBlocking} title={title} closeLabel={t('nativeUpdate.closeAction')}
            onClose={canDismiss && state.phase !== 'installing' ? onDismiss : undefined}>
            <p className="platform-update-label">{t('nativeUpdate.eyebrow')}</p>
            <h2 className="mt-2">{title}</h2>
            <p className="mt-3 text-sm leading-6">{description}</p>
            {canDismiss && state.phase !== 'installing' && <p className="mt-2 text-xs">{t('nativeUpdate.cancelHint')}</p>}
            {state.version && <div className="platform-update-panel flex justify-between gap-3 text-sm"><span>{t('nativeUpdate.bundleVersion')}</span><strong>{state.version}</strong></div>}
            {showProgress && <div className="mt-5">
                <div className="mb-2 flex justify-between gap-3 text-sm"><span>{t('nativeUpdate.progressLabel')}</span><span>{hasMeasuredProgress ? t('nativeUpdate.progressPercent', { percent: progressPercent }) : t('nativeUpdate.progressPending')}</span></div>
                <PlatformProgress percent={progressPercent} label={t('nativeUpdate.progressLabel')} />
                {!hasMeasuredProgress && <p className="mt-2 text-xs">{t('nativeUpdate.progressHint')}</p>}
            </div>}
            <GameChangelogPreview />
            {state.reason && state.phase !== 'checking' && <p className="platform-update-panel platform-update-error text-sm">{state.reason}</p>}
            {showPermissionActions && <div className="mt-5 flex flex-wrap gap-3">
                <PlatformButton variant="surface" onClick={onOpenSettings}>{t('nativeUpdate.openSettings')}</PlatformButton>
                <PlatformButton variant="lime-3d" onClick={onContinueInstall}>{t('nativeUpdate.continueInstall')}</PlatformButton>
            </div>}
            {showRetry && <div className="mt-5"><PlatformButton variant="lime-3d" onClick={onRetry}>{t('nativeUpdate.retryAction')}</PlatformButton></div>}
        </PlatformUpdateSurface>
    );
};

export default AndroidNativeUpdateGate;
