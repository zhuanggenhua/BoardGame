import { useEffect, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { useToast, type Toast, type ToastAction, type ToastContent } from '../../../contexts/ToastContext';
import { RewardPointsBadge } from '../labels/RewardPointsBadge';
import { PlatformButton } from '../ui';
import './platform-toast.css';

const toneIcons = {
    success: CheckCircle2,
    info: Info,
    warning: AlertTriangle,
    error: AlertCircle,
};

export function ToastItem({ toast, ref }: { toast: Toast; ref?: Ref<HTMLDivElement> }) {
    const { t } = useTranslation();
    const { dismiss, pause, resume } = useToast();
    const reducedMotion = useReducedMotion();
    const ToneIcon = toneIcons[toast.tone];

    useEffect(() => () => {
        resume(toast.id, 'pointer');
        resume(toast.id, 'focus');
    }, [resume, toast.id]);

    const renderContent = (content: ToastContent): ReactNode => {
        if (content.kind === 'text') {
            return content.text;
        }
        if (content.kind === 'i18n') {
            return t(content.key, { ns: content.ns, ...content.params });
        }
        return (
            <span className="inline-flex items-center gap-2">
                <span>{content.text}</span>
                <RewardPointsBadge points={content.points} signed className="shrink-0" />
            </span>
        );
    };

    const handleActionClick = (action: ToastAction) => {
        action.onClick?.();
        if (action.dismissOnClick !== false) {
            dismiss(toast.id);
        }
    };

    return (
        <motion.div
            ref={ref}
            layout={!reducedMotion}
            initial={reducedMotion ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : 0.15 } }}
            onPointerEnter={() => pause(toast.id, 'pointer')}
            onPointerLeave={() => resume(toast.id, 'pointer')}
            onFocus={() => pause(toast.id, 'focus')}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) resume(toast.id, 'focus');
            }}
            className="platform-toast"
            data-platform-toast-surface
            data-tone={toast.tone}
            data-has-header={toast.title || toast.actions?.length ? 'true' : 'false'}
        >
            <span className="platform-toast-icon" aria-hidden="true">
                <ToneIcon size={18} />
            </span>
            <div className="min-w-0">
                <div role={toast.tone === 'error' || toast.tone === 'warning' ? 'alert' : 'status'}>
                    {toast.title && <h4 className="text-sm font-bold mb-1">{renderContent(toast.title)}</h4>}
                    <div className="platform-toast-message text-sm leading-snug">
                        {renderContent(toast.message)}
                    </div>
                </div>
                {toast.actions?.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {toast.actions.map((action, index) => (
                            <PlatformButton
                                key={action.id ?? `${toast.id}-action-${index}`}
                                variant={action.variant === 'primary' ? 'lime-3d' : 'surface'}
                                onClick={() => handleActionClick(action)}
                                className="platform-toast-action px-2.5 py-1 text-xs font-semibold"
                            >
                                {renderContent(action.label)}
                            </PlatformButton>
                        ))}
                    </div>
                ) : null}
            </div>
            <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="platform-toast-close"
                aria-label={t('common:toast.close')}
            >
                <X size={16} aria-hidden="true" />
            </button>
        </motion.div>
    );
}
