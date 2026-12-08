import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PlatformButton } from '../common/ui';
import './platform-prematch.css';
import { useModalStack } from '../../contexts/ModalStackContext';
import { navigateBackToLobbyWithModalCleanup } from '../../lib/navigation/navigateBackToLobbyWithModalCleanup';

interface GameNamespaceLoadErrorProps {
    gameId?: string;
    error?: string | null;
    onRetry: () => void;
    titleKey?: 'matchRoom.namespaceLoadFailed' | 'matchRoom.clientLoadFailed';
    descriptionKey?: 'matchRoom.namespaceLoadFailedDesc' | 'matchRoom.clientLoadFailedDesc';
}

export const GameNamespaceLoadError = ({
    gameId,
    error,
    onRetry,
    titleKey = 'matchRoom.namespaceLoadFailed',
    descriptionKey = 'matchRoom.namespaceLoadFailedDesc',
}: GameNamespaceLoadErrorProps) => {
    const { t } = useTranslation('lobby');
    const navigate = useNavigate();
    const { closeAll } = useModalStack();
    const title = titleKey === 'matchRoom.clientLoadFailed'
        ? t('matchRoom.clientLoadFailed')
        : t('matchRoom.namespaceLoadFailed');
    const description = descriptionKey === 'matchRoom.clientLoadFailedDesc'
        ? t('matchRoom.clientLoadFailedDesc')
        : t('matchRoom.namespaceLoadFailedDesc');

    const handleBack = useCallback(() => {
        navigateBackToLobbyWithModalCleanup({
            navigate,
            closeAll,
            gameId,
        });
    }, [closeAll, gameId, navigate]);

    return (
        <div
            data-platform-prematch-surface="true"
            data-bg-friendly-screen="true"
            className="platform-prematch-page relative w-full overflow-hidden font-sans flex items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            style={{ height: 'var(--runtime-viewport-height, 100vh)' }}
        >
            <div className="platform-prematch-card w-full max-w-md p-6 text-center">
                <h2 className="text-xl font-semibold">
                    {title}
                </h2>
                <p className="platform-prematch-muted mt-3 text-sm leading-6">
                    {description}
                </p>
                {error ? (
                    <p className="platform-prematch-muted mt-3 break-all text-xs leading-5">
                        {error}
                    </p>
                ) : null}
                <div className="mt-6 flex items-center justify-center gap-3">
                    <PlatformButton variant="lime-3d"
                        onClick={onRetry}
                        className="px-5 py-2 text-sm font-medium"
                    >
                        {t('matchRoom.connectionTimeout.retry')}
                    </PlatformButton>
                    <PlatformButton
                        onClick={handleBack}
                        className="px-5 py-2 text-sm"
                    >
                        {t('matchRoom.connectionTimeout.backToLobby')}
                    </PlatformButton>
                </div>
            </div>
        </div>
    );
};
