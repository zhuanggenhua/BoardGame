import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
    hint: ReactNode;
    kind?: 'terrain' | 'played' | 'player-target';
    selection?: { count: number; maximum: number };
    onConfirm?: () => void;
    confirmTestId?: string;
    confirmAriaLabel?: string;
    canConfirm?: boolean;
    onBack?: () => void;
    onCancel?: () => void;
    cancelAriaLabel?: string;
    actions?: ReactNode;
    testId?: string;
}

export function FateContextActionBar({ hint, kind, selection, onConfirm, confirmTestId, confirmAriaLabel, canConfirm, onBack, onCancel, cancelAriaLabel, actions, testId = 'fate-hand-choice-actions' }: Props) {
    const { t } = useTranslation('game-fate-domination');
    return <section className={`fd-context-action-bar${kind === 'terrain' ? ' is-terrain' : kind === 'played' ? ' is-played-choice' : kind === 'player-target' ? ' is-player-target' : ''}`} data-testid={testId}>
        <div role="status">{hint}{selection && ` · ${selection.count}/${selection.maximum}`}</div>
        <div className="fd-hand-choice-actions">
            {actions ?? <>
                {onConfirm && <button type="button" className="fd-context-confirm" data-testid={confirmTestId} aria-label={confirmAriaLabel} disabled={!canConfirm} onClick={onConfirm}>{t('ui.rin.confirm')}</button>}
                {onBack && <button type="button" onClick={onBack}>{t('ui.quadrupleSpeed.back')}</button>}
                {onCancel && <button type="button" aria-label={cancelAriaLabel} onClick={onCancel}>{t('ui.rin.cancel')}</button>}
            </>}
        </div>
    </section>;
}
