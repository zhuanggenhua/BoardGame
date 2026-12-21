import { createSelectionDialog, prefabButton } from './ingame-prefabs.mjs';

// 原包 SelectionButtons/btn_Undo 承载选择取消与系统撤回；引擎仍独占快照和联机审批。
export function createUndoControl({ root, button, send, cancelSelection, t }) {
  let status = null, canCancel = false, panel = null, panelStatus = null;
  function close() {
    panel?.close();
    panel?.remove();
    panel = null;
    panelStatus = null;
  }
  function render() {
    const key = canCancel ? 'button.cancelCard' : status === 'isRequester' ? 'undo.waiting' : status === 'canReview' ? 'undo.review' : 'button.undo';
    button.classList.toggle('hidden', !canCancel && !status);
    button.title = t(key);
    button.setAttribute('aria-label', t(key));
    if (status !== panelStatus) close();
    if (!status || status === 'canRequest' || panel) return;
    const { dialog, grid, footer } = createSelectionDialog(t(key), 'prompt_ConfirmOrDeny');
    panel = dialog;
    panelStatus = status;
    const message = document.createElement('p');
    message.textContent = t(status === 'canReview' ? 'undo.reviewBody' : 'undo.waitingBody');
    grid.append(message);
    const action = (label, command) => prefabButton(t(label), 'Default', () => send?.(command));
    if (status === 'canReview') {
      footer.append(action('undo.reject', 'REJECT_UNDO'), action('undo.approve', 'APPROVE_UNDO'));
    } else footer.append(action('undo.cancel', 'CANCEL_UNDO'));
    root.append(dialog);
    dialog.showModal();
  }
  button.onclick = () => {
    if (canCancel) cancelSelection();
    else if (status === 'canRequest') send?.('REQUEST_UNDO');
    else render();
  };
  return {
    update(nextStatus) {
      status = nextStatus ?? null;
      render();
    },
    selectionChanged(value) { canCancel = Boolean(value); render(); },
    dispose: close,
  };
}
