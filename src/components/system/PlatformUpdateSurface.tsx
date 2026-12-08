import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { PlatformDialogShell, PlatformIconButton } from '../common/ui';
import { UI_Z_INDEX } from '../../core';
import './platform-update-surface.css';

export function PlatformUpdateSurface({ blocking, title, closeLabel, onClose, children }: {
    blocking: boolean; title: string; closeLabel: string; onClose?: () => void; children: ReactNode;
}) {
    return <div className={`platform-update-overlay ${blocking ? 'is-blocking' : ''}`} style={{ zIndex: UI_Z_INDEX.modalTooltip + 20 }}>
        <PlatformDialogShell role="dialog" aria-modal={blocking || undefined} aria-label={title} className="platform-update-dialog">
            {onClose && <PlatformIconButton className="platform-update-close" aria-label={closeLabel} onClick={onClose}><X size={20} /></PlatformIconButton>}
            {children}
        </PlatformDialogShell>
    </div>;
}

export function PlatformProgress({ percent, label }: { percent?: number; label: string }) {
    const value = typeof percent === 'number' ? Math.max(0, Math.min(100, percent)) : undefined;
    return <div className="platform-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <div className={`platform-progress-fill ${value === undefined ? 'is-indeterminate' : ''}`} style={value === undefined ? undefined : { width: `${value}%` }} />
    </div>;
}
