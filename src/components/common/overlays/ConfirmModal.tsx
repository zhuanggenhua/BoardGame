import { PlatformButton, PlatformDialogShell } from '../ui';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { twMerge } from 'tailwind-merge';
import { useTranslation } from 'react-i18next';
import { ModalBase } from './ModalBase';
import { UI_Z_INDEX } from '../../../core';

type ConfirmTone = 'warm' | 'cool';

interface ConfirmModalTheme {
    overlay: string;
    container?: string;
    panel: string;
    title: string;
    description: string;
    actions: string;
    confirmButton: string;
    cancelButton: string;
}

interface ConfirmModalProps {
    title: string;
    description: string;
    confirmText?: string;
    cancelText?: string;
    showCancel?: boolean;
    onConfirm: () => void | Promise<void>;
    onCancel: () => void;
    isLoading?: boolean;
    tone?: ConfirmTone;
    variant?: 'lime-3d' | 'danger';
    theme?: Partial<ConfirmModalTheme>;
    closeOnBackdrop?: boolean;
    overlayClassName?: string;
    containerClassName?: string;
    panelClassName?: string;
    titleClassName?: string;
    descriptionClassName?: string;
    actionsClassName?: string;
    confirmClassName?: string;
    cancelClassName?: string;
}

const baseTheme: Omit<ConfirmModalTheme, 'overlay'> = {
    panel: 'bg-parchment-card-bg border border-parchment-card-border/50 shadow-parchment-card-hover rounded-sm p-6 w-full max-w-[20rem] sm:max-w-sm text-center font-serif pointer-events-auto max-h-[var(--runtime-modal-max-height)] overflow-y-auto',
    title: 'text-xs sm:text-sm text-parchment-light-text font-bold uppercase tracking-wider mb-2',
    description: 'text-parchment-base-text font-bold text-sm sm:text-base mb-5',
    actions: 'flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-3',
    confirmButton: 'px-4 py-2 text-xs sm:text-sm font-bold uppercase tracking-wider bg-parchment-base-text text-parchment-card-bg hover:bg-parchment-brown transition-colors rounded-[4px]',
    cancelButton: 'px-4 py-2 text-xs sm:text-sm font-bold uppercase tracking-wider border border-parchment-card-border/50 text-parchment-base-text bg-parchment-card-bg hover:bg-parchment-base-bg transition-colors rounded-[4px]',
};

const themeByTone: Record<ConfirmTone, ConfirmModalTheme> = {
    warm: {
        overlay: 'bg-[#2b2114]/30',
        ...baseTheme,
    },
    cool: {
        overlay: 'bg-slate-900/40',
        ...baseTheme,
    },
};

export const ConfirmModal = ({
    title,
    description,
    confirmText,
    cancelText,
    showCancel = true,
    onConfirm,
    onCancel,
    isLoading = false,
    tone = 'warm',
    variant = 'lime-3d',
    theme,
    closeOnBackdrop,
    overlayClassName,
    containerClassName,
    panelClassName,
    titleClassName,
    descriptionClassName,
    actionsClassName,
    confirmClassName,
    cancelClassName,
}: ConfirmModalProps) => {
    const { t } = useTranslation('common');
    const [isSubmitting, setIsSubmitting] = useState(isLoading);
    const dialogRef = useRef<HTMLDivElement>(null);
    const titleId = useId();
    const descriptionId = useId();

    useEffect(() => {
        setIsSubmitting(isLoading);
    }, [isLoading]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog?.closest('html[data-home-entry-style="modern"]')) return;

        const previousFocus = document.activeElement;
        (dialog.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? dialog).focus();
        return () => {
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected
                && (dialog.contains(document.activeElement) || document.activeElement === document.body)) {
                previousFocus.focus();
            }
        };
    }, []);

    const keepTabInDialog = (event: KeyboardEvent<HTMLDivElement>) => {
        const dialog = event.currentTarget;
        if (event.key !== 'Tab' || !dialog.closest('html[data-home-entry-style="modern"]')) return;

        const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (document.activeElement === dialog || document.activeElement === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last ?? dialog : first ?? dialog).focus();
        }
    };

    const mergedTheme = {
        ...themeByTone[tone],
        ...theme,
    };
    const resolvedConfirmText = confirmText ?? t('button.confirm');
    const resolvedCancelText = cancelText ?? t('button.cancel');

    const handleCancel = () => {
        if (isSubmitting) return;
        onCancel();
    };

    const handleConfirm = async () => {
        if (isSubmitting) return;
        const dialog = dialogRef.current;
        if (dialog?.closest('html[data-home-entry-style="modern"]')) dialog.focus({ preventScroll: true });
        setIsSubmitting(true);
        try {
            await onConfirm();
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <ModalBase
            onClose={handleCancel}
            closeOnBackdrop={!isSubmitting && closeOnBackdrop}
            overlayClassName={twMerge(mergedTheme.overlay, overlayClassName)}
            overlayStyle={{ zIndex: UI_Z_INDEX.modalOverlay }}
            containerClassName={twMerge('p-4 sm:p-6', mergedTheme.container, containerClassName)}
            containerStyle={{
                zIndex: UI_Z_INDEX.modalContent,
                paddingTop: 'max(1rem, var(--safe-area-top))',
                paddingRight: 'max(1rem, var(--safe-area-right))',
                paddingBottom: 'max(1rem, var(--runtime-modal-bottom-inset))',
                paddingLeft: 'max(1rem, var(--safe-area-left))',
            }}
        >
            <PlatformDialogShell
                ref={dialogRef}
                data-platform-dialog="confirm"
                role={variant === 'danger' ? 'alertdialog' : 'dialog'}
                aria-labelledby={titleId}
                aria-describedby={descriptionId}
                tabIndex={-1}
                onKeyDown={keepTabInDialog}
                className={twMerge(
                    mergedTheme.panel,
                    panelClassName
                )}
            >
                <div
                    id={titleId}
                    className={twMerge(mergedTheme.title, titleClassName)}
                >
                    {title}
                </div>
                <div
                    id={descriptionId}
                    className={twMerge(mergedTheme.description, descriptionClassName)}
                >
                    {description}
                </div>
                <div className={twMerge(mergedTheme.actions, actionsClassName)}>
                    {showCancel && (
                        <PlatformButton variant="surface"
                            type="button"
                            onClick={handleCancel}
                            disabled={isSubmitting}
                            className={twMerge(
                                'touch-target-min',
                                mergedTheme.cancelButton,
                                isSubmitting && 'cursor-not-allowed opacity-60 hover:bg-parchment-card-bg',
                                cancelClassName
                            )}
                        >
                            {resolvedCancelText}
                        </PlatformButton>
                    )}
                    <PlatformButton variant={variant}
                        type="button"
                        onClick={() => {
                            void handleConfirm();
                        }}
                        disabled={isSubmitting}
                        aria-busy={isSubmitting}
                        className={twMerge(
                            'touch-target-min',
                            mergedTheme.confirmButton,
                            isSubmitting && 'cursor-not-allowed opacity-60 hover:bg-parchment-base-text',
                            confirmClassName
                        )}
                    >
                        {resolvedConfirmText}
                    </PlatformButton>
                </div>
            </PlatformDialogShell>
        </ModalBase>
    );
};
