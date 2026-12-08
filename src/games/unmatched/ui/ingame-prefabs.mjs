import { resolveUnmatchedImages } from './asset-urls.mjs';
import { createAssetImageElement } from '../../../core/AssetLoader';
export const sprite = name => resolveUnmatchedImages(`/assets/unmatched/ui-sprites/${name}.png`);
export const extracted = (group, name) => resolveUnmatchedImages(`/assets/unmatched/extracted-ui/${group}/${name}.png`);

export function image(src, className, alt = '') {
  const node = createAssetImageElement(src);
  node.className = className;
  node.alt = alt;
  node.draggable = false;
  return node;
}

export function prefabButton(label, family, onClick, icon) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prefab-button';
  button.dataset.family = family;
  button.title = label;
  button.setAttribute('aria-label', label);
  if (icon) button.append(image(sprite(icon), 'prefab-button-icon'));
  else button.textContent = label;
  button.onclick = onClick;
  return button;
}

export function dialogSkin() {
  const skin = document.createElement('div');
  skin.className = 'prefab-dialog-skin';
  skin.setAttribute('aria-hidden', 'true');
  const backer = document.createElement('div');
  backer.className = 'prefab-dialog-backer';
  backer.append(image(extracted('global', 'frm_DialogTexture_Red'), 'prefab-dialog-texture'));
  skin.append(image(sprite('frm_DialogEdge_Shadow'), 'prefab-dialog-shadow'), backer,
    image(sprite('frm_DialogEdge'), 'prefab-dialog-frame'));
  return skin;
}

export function createSelectionDialog(title, name) {
  const dialog = document.createElement('dialog');
  dialog.className = 'selection-prefab prefab-dialog';
  dialog.dataset.prefab = name;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', title);
  dialog.addEventListener('cancel', event => event.preventDefault());
  const heading = document.createElement('h2');
  heading.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'selection-prefab-grid';
  const footer = document.createElement('footer');
  dialog.append(dialogSkin(), heading, grid, footer);
  return { dialog, grid, footer };
}
