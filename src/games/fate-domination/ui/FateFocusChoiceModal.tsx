import { useEffect, type ReactNode, type KeyboardEventHandler } from 'react';
import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { ModalBase } from '../../../components/common/overlays/ModalBase';

type FateFocusChoiceModalProps = {
    title: string;
    className?: string;
    optionsClassName?: string;
    cardAsset?: string;
    cardNode?: ReactNode;
    useModalBase?: boolean;
    /** 默认 false：所有可选能力/决策特写天然自带「取消」与 Esc/遮罩关闭；仅必选交互才显式传 true。 */
    mandatory?: boolean;
    onCancel?: () => void;
    cancelLabel?: string;
    testId?: string;
    tutorialId?: string;
    onKeyDown?: KeyboardEventHandler<HTMLElement>;
    children: ReactNode;
};

export function FateFocusChoiceModal({
    title,
    className = '',
    optionsClassName = 'fd-decisions',
    cardAsset,
    cardNode,
    useModalBase = false,
    mandatory = false,
    onCancel,
    cancelLabel,
    testId,
    tutorialId,
    onKeyDown,
    children,
}: FateFocusChoiceModalProps) {
    const { t } = useTranslation('game-fate-domination');
    const canCancel = !mandatory && Boolean(onCancel);

    useEffect(() => {
        if (!canCancel || !onCancel) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onCancel();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [canCancel, onCancel]);

    const content = (
        <section
            className={`fd-focus${className ? ` ${className}` : ''}`}
            role="dialog"
            aria-modal={useModalBase ? 'true' : undefined}
            aria-label={title}
            data-testid={testId}
            data-tutorial-id={tutorialId}
            onKeyDown={onKeyDown}
            onClick={event => {
                if (canCancel && event.target === event.currentTarget) onCancel?.();
            }}
        >
            {cardNode ?? (cardAsset ? <OptimizedImage className="fd-focus-card" src={cardAsset} alt={title} /> : null)}
            <div className={optionsClassName}>
                {children}
                {canCancel && (
                    <button className="fd-cut" type="button" onClick={onCancel}>
                        {cancelLabel ?? t('ui.creator.cancel')}
                    </button>
                )}
            </div>
        </section>
    );

    if (useModalBase) {
        return (
            <ModalBase closeOnBackdrop={canCancel} onClose={canCancel ? onCancel : undefined} overlayClassName="fd-focus-choice-scrim">
                {content}
            </ModalBase>
        );
    }

    return content;
}
