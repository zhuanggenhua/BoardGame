import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
    hint: ReactNode;
    kind?: 'terrain' | 'played';
    selection?: { count: number; maximum: number };
    onConfirm?: () => void;
    canConfirm?: boolean;
    onBack?: () => void;
    onCancel?: () => void;
    actions?: ReactNode;
    testId?: string;
}

export function FateContextActionBar({ hint, kind, selection, onConfirm, canConfirm, onBack, onCancel, actions, testId = 'fate-hand-choice-actions' }: Props) {
    const { t } = useTranslation('game-fate-domination');
    return <section className={`fd-context-action-bar${kind === 'terrain' ? ' is-terrain' : kind === 'played' ? ' is-played-choice' : ''}`} data-testid={testId}>
        <div role="status">{hint}{selection && ` · ${selection.count}/${selection.maximum}`}</div>
        <div className="fd-hand-choice-actions">
            {actions ?? <>
                {onConfirm && <button type="button" className="fd-context-confirm" disabled={!canConfirm} onClick={onConfirm}>{t('ui.rin.confirm')}</button>}
                {onBack && <button type="button" onClick={onBack}>{t('ui.quadrupleSpeed.back')}</button>}
                {onCancel && <button type="button" onClick={onCancel}>{t('ui.rin.cancel')}</button>}
            </>}
        </div>
    </section>;
}
