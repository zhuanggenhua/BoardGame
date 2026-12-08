import type { ButtonHTMLAttributes, ComponentPropsWithRef } from 'react';
import './platform-ui.css';

type ButtonVariant = 'lime-3d' | 'lime-bevel' | 'obsidian' | 'surface' | 'ghost-dark' | 'danger';
type PlatformButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant };

export function PlatformButton({ variant = 'surface', className = '', type = 'button', ...props }: PlatformButtonProps) {
    return <button type={type} className={`platform-ui-btn platform-ui-btn--${variant} ${className}`} {...props} />;
}

export function PlatformChip({ className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
    return <button type={type} className={`platform-ui-chip ${className}`} {...props} />;
}

export function PlatformIconButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
    return <PlatformButton variant="surface" className={`platform-ui-close ${className}`} {...props} />;
}

export function PlatformDialogShell({ className = '', ...props }: ComponentPropsWithRef<'div'>) {
    return <div className={`platform-ui-dialog ${className}`} {...props} />;
}
