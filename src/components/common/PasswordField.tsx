import { useState, type ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { Eye, EyeOff } from 'lucide-react';
import { PlatformIconButton } from './ui';

interface PasswordFieldProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type'> {
    wrapperClassName?: string;
    toggleButtonClassName?: string;
    toggleButtonTestId?: string;
    showLabel?: string;
    hideLabel?: string;
    iconSize?: number;
}

export const PasswordField = ({
    wrapperClassName,
    toggleButtonClassName,
    toggleButtonTestId,
    showLabel,
    hideLabel,
    iconSize = 18,
    className,
    ...inputProps
}: PasswordFieldProps) => {
    const { t } = useTranslation('common');
    const [isVisible, setIsVisible] = useState(false);
    const resolvedShowLabel = showLabel ?? t('passwordField.showPassword');
    const resolvedHideLabel = hideLabel ?? t('passwordField.hidePassword');

    return (
        <div
            className={clsx('relative', wrapperClassName)}
        >
            <div data-mobile-text-entry-proxy-host="true">
                <input
                    {...inputProps}
                    type={isVisible ? 'text' : 'password'}
                    className={clsx(className, 'platform-ui-input pr-11')}
                />
            </div>
            <PlatformIconButton
                aria-label={isVisible ? resolvedHideLabel : resolvedShowLabel}
                aria-pressed={isVisible}
                data-testid={toggleButtonTestId}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setIsVisible((current) => !current)}
                className={clsx(
                    'platform-password-toggle absolute inset-y-0 right-0 flex items-center justify-center px-3 text-[#8c7b64] transition-colors hover:text-[#433422] focus:outline-none cursor-pointer',
                    toggleButtonClassName,
                )}
            >
                {isVisible ? <EyeOff size={iconSize} /> : <Eye size={iconSize} />}
            </PlatformIconButton>
        </div>
    );
};
