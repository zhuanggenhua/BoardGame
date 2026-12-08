// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AndroidNativeUpdateGate } from '../AndroidNativeUpdateGate';
import { GameDetailsMobilePackageCard } from '../../lobby/GameDetailsMobilePackageCard';
import { GamePackageInstallConfirmModal } from '../../lobby/GamePackageInstallConfirmModal';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }) }));
vi.mock('../GameChangelogPreview', () => ({ GameChangelogPreview: () => null }));
afterEach(cleanup);

it('强制更新隐藏关闭操作，可选更新仍可关闭', () => {
    const dismiss = vi.fn();
    const props = { state: { phase: 'downloading' as const, blocking: true, progressPercent: 40 }, onDismiss: dismiss, onRetry: vi.fn(), onOpenSettings: vi.fn(), onContinueInstall: vi.fn() };
    const view = render(<AndroidNativeUpdateGate {...props} canDismiss={false} />);
    expect(screen.queryByRole('button', { name: 'nativeUpdate.closeAction' })).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    view.rerender(<AndroidNativeUpdateGate {...props} canDismiss />);
    fireEvent.click(screen.getByRole('button', { name: 'nativeUpdate.closeAction' }));
    expect(dismiss).toHaveBeenCalledOnce();
});

it('平台资源包下载卡的取消动作调用原下载取消入口', () => {
    const cancel = vi.fn();
    render(<GameDetailsMobilePackageCard visualStyle="platform" gameName="游戏" state={{ status: 'downloading', progressPercent: 50 }} onInstall={vi.fn()} onCancel={cancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'packageManager.cancelAction' }));
    expect(cancel).toHaveBeenCalledOnce();
});

it('已安装且有更新时保留更新和卸载两个入口', () => {
    const update = vi.fn();
    const uninstall = vi.fn();
    render(<GameDetailsMobilePackageCard visualStyle="platform" gameName="游戏" state={{ status: 'installed', isUpdateAvailable: true }} onInstall={update} onUninstall={uninstall} />);
    fireEvent.click(screen.getByRole('button', { name: 'packageManager.updateAction' }));
    fireEvent.click(screen.getByRole('button', { name: 'packageManager.uninstallAction' }));
    expect(update).toHaveBeenCalledOnce();
    expect(uninstall).toHaveBeenCalledOnce();
});

it('平台安装弹窗在下载中取消，在失败后重试', () => {
    const cancel = vi.fn();
    const retry = vi.fn();
    const props = { visualStyle: 'platform' as const, gameName: '游戏', onConfirm: vi.fn(), onClose: vi.fn(), onCancel: cancel, onRetry: retry };
    const view = render(<GamePackageInstallConfirmModal {...props} state={{ status: 'downloading', progressPercent: 50, progressMode: 'determinate' }} />);
    fireEvent.click(screen.getByRole('button', { name: /packageManager.cancelAction/ }));
    expect(cancel).toHaveBeenCalledOnce();
    view.rerender(<GamePackageInstallConfirmModal {...props} state={{ status: 'failed', errorCode: 'checksum-mismatch' }} />);
    fireEvent.click(screen.getByRole('button', { name: /packageManager.retry/ }));
    expect(retry).toHaveBeenCalledOnce();
});
