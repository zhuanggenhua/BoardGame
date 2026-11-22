import dialogPolyfill from 'dialog-polyfill';
import './showModalDialog.css';

/** 旧版浏览器缺少原生 dialog 时注册完整模态行为。 */
export function showModalDialog(dialog: HTMLDialogElement): void {
    if (typeof dialog.showModal !== 'function') {
        dialog.classList.add('bg-dialog-polyfilled');
        dialogPolyfill.registerDialog(dialog);
    }
    dialog.showModal();
}
