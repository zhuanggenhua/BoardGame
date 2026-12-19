import { createAssetImageElement } from '../../../core/AssetLoader';
import { resolveUnmatchedImages } from './asset-urls.mjs';
import { renderBackdropLayers } from './unity-stage.mjs';
import loadingSword from './loading-sword.mjs';

function waitForImage(src) {
  return new Promise((resolve, reject) => {
    const image = createAssetImageElement(src);
    image.addEventListener('load', () => resolve(), { once: true });
    image.addEventListener('asseterror', () => reject(new Error(`图片加载失败: ${src}`)), { once: true });
    if (image.complete && image.naturalWidth) resolve();
  });
}

export function createPlaymatLoading(root) {
  const panel = document.createElement('section');
  panel.className = 'playmat-loading hidden';
  panel.setAttribute('role', 'status');
  panel.setAttribute('aria-live', 'polite');
  panel.dataset.prefab = 'spinner_PlaymatLoadingCurtain';
  panel.innerHTML = resolveUnmatchedImages(renderBackdropLayers() + '<img class="playmat-loading-spinner" alt=""/><p></p><button class="prefab-button" type="button" hidden>重新加载</button>');
  panel.querySelector('button').onclick = () => window.location.reload();
  panel.querySelector('.playmat-loading-spinner').src = loadingSword;
  root.append(panel);
  let generation = 0;
  return {
    begin(surface = 'playmat') {
      const visibleWidth = root.getBoundingClientRect().width;
      panel.style.setProperty('--loading-ui-scale', String(visibleWidth > 0 ? root.clientWidth / visibleWidth : 1));
      root.dataset.playmatLoading = 'true';
      root.dataset.loadingSurface = surface;
      panel.classList.remove('hidden');
      panel.dataset.failed = 'false';
      panel.querySelector('p').textContent = '正在加载对局…';
      panel.querySelector('button').hidden = true;
      return ++generation;
    },
    async finish(token, ready, selector = '.playmat-root') {
      try {
        await ready;
        if (token !== generation || !root.isConnected) return;
        const playmat = root.querySelector(selector);
        const sources = new Set();
        for (const image of playmat.querySelectorAll('img, image')) {
          if (!image.getClientRects().length || image.getAttribute('visibility') === 'hidden') continue;
          const src = image.currentSrc || image.getAttribute('src') || image.getAttribute('href');
          if (src) sources.add(src);
        }
        for (const node of playmat.querySelectorAll('*')) {
          if (!node.getClientRects().length) continue;
          for (const match of getComputedStyle(node).backgroundImage.matchAll(/url\(["']?([^"')]+)["']?\)/g)) sources.add(match[1]);
        }
        await Promise.all([...sources].map(waitForImage));
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (token !== generation || !root.isConnected) return;
        delete root.dataset.playmatLoading;
        delete root.dataset.loadingSurface;
        panel.classList.add('hidden');
      } catch (error) {
        if (token !== generation || !root.isConnected) return;
        console.error('Unmatched entry loading failed', error);
        panel.dataset.failed = 'true';
        panel.querySelector('p').textContent = '对局加载失败，请重新加载';
        panel.querySelector('button').hidden = false;
      }
    },
    dispose() { generation++; panel.remove(); delete root.dataset.playmatLoading; delete root.dataset.loadingSurface; },
  };
}
