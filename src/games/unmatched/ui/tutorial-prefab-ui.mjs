import { dialogSkin, extracted, image, prefabButton, sprite } from './ingame-prefabs.mjs';

const art = name => extracted('tutorial', name);

function layout(key, message) {
  if (!message) return 'Persistent';
  if (key === 'tutorial.trigger.regroup') return 'BottomCenter';
  return /setup4|turn[246]\.|trigger\.medusa/.test(key) ? 'Left' : 'Right';
}

function avatar(key) {
  if (/^tutorial\.(setup[36]|turn1\.([1-5789]|11|12|14))$/.test(key)) return 'TheJabberwock';
  if (key === 'tutorial.turn1.10') return 'Medusa';
  return /setup4|turn[246]\.|trigger\.medusa/.test(key) ? 'Medusa' : 'Alice';
}

export function mountTutorial(root, { key, pending, state, t, formatText, onContinue }) {
  const previous = root.querySelector('#tutorial-guide');
  if (!key) {
    previous?.remove();
    root.querySelector('.tutorial-click-shield')?.remove();
    return;
  }
  const message = pending?.type === 'TutorialMessage';
  const variant = layout(key, message);
  const guide = document.createElement(message && pending.complete ? 'dialog' : 'aside');
  guide.id = 'tutorial-guide';
  guide.dataset.tutorialKey = key;
  guide.dataset.tutorialStep = state?.index ?? '';
  guide.dataset.variant = variant;
  if (/^tutorial\.(setup\d+|turn1\.(?:[1-9]|1[012]))$/.test(key)) guide.dataset.opening = 'true';
  const body = document.createElement('p');
  body.innerHTML = formatText(t(key));
  const heading = document.createElement('h2');
  heading.textContent = t(pending?.complete ? 'phase.complete' : 'phase.tutorial');

  if (message && pending.complete) {
    guide.className = 'tutorial-complete prefab-dialog';
    guide.dataset.prefab = 'prompt_Tutorial_Complete';
    const actions = document.createElement('footer');
    actions.append(prefabButton(t('fe.back'), 'Default', onContinue),
      prefabButton(t('button.confirm'), 'Default', onContinue));
    const close = prefabButton(t('button.close'), 'Close', onContinue);
    close.classList.add('prefab-dialog-close');
    guide.addEventListener('cancel', event => {
      event.preventDefault();
      onContinue();
    });
    guide.append(dialogSkin(), heading, body, actions, close);
  } else {
    guide.className = 'tutorial-effect';
    guide.dataset.prefab = 'prompt_TutorialEffect' + (variant === 'Persistent' ? '_Persistent' : '_ClickToContinue_' + variant);
    const skin = dialogSkin();
    skin.querySelector('.prefab-dialog-texture').src = extracted('global', 'frm_TutorialPrompt_BackerTexture');
    skin.prepend(image(art('frm_TutorialPrompt_GrungeTexture'), 'tutorial-grunge'));
    const portrait = document.createElement('div');
    portrait.className = 'tutorial-avatar';
    const mask = document.createElement('div');
    mask.className = 'tutorial-avatar-mask';
    mask.append(image(art('tutorial_Avatar_' + avatar(key)), 'tutorial-avatar-image'));
    portrait.append(image(art('frm_TutorialPrompt_Avatar_GrungeTexture'), 'tutorial-avatar-grunge'), mask,
      image(art('frm_TutorialPrompt_Avatar_Frame'), 'tutorial-avatar-frame'));
    const content = document.createElement('div');
    content.className = 'tutorial-effect-content';
    content.append(heading, body);
    if (message) content.append(prefabButton(t('phase.next'), 'Icon', onContinue, 'btn_Icon_Continue'));
    guide.append(skin, portrait, content);
  }
  if (previous) previous.replaceWith(guide);
  else root.append(guide);
  root.querySelector('.tutorial-click-shield')?.remove();
  if (variant === 'Right' && !pending?.complete) {
    const shield = document.createElement('div');
    shield.className = 'tutorial-click-shield';
    shield.dataset.prefab = 'ClickShield';
    shield.setAttribute('aria-hidden', 'true');
    root.append(shield);
  }
  if (guide instanceof HTMLDialogElement) guide.showModal();
}

const firstTurnHints = {
  'tutorial.turn1.1': [['#self-hud .self-bottom-track', 'actiontracker']],
  'tutorial.turn1.2': [['#maneuver-deck', 'maneuver']],
  'tutorial.turn1.4': [['.self-source-move', 'movementvalue']],
  'tutorial.turn1.8': [
    ['.combat-side-wing.left .source-hand-type img', 'attack'],
    ['.combat-side-wing.left .source-hand-fighter span', 'character'],
  ],
  'tutorial.turn1.11': [['.combat-side-wing .source-hand-value', 'value']],
};

export function showOpeningHints(root, layer, key, t) {
  const hints = firstTurnHints[key] ?? [];
  const targets = [];
  for (const [selector, label] of hints) {
    for (const [index, node] of root.querySelectorAll(selector).entries()) {
      targets.push({ node, selector, index, label, caption: t('tutorial.label.' + label) });
    }
  }
  setTutorialEffects(layer, targets.map(item => item.node), { hints: targets });
}

let positionEffects = () => {};
let layoutFrame = 0;

export function queueTutorialEffectLayout() {
  if (layoutFrame) return;
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0;
    positionEffects();
  });
}

export function setTutorialEffects(layer, targets, { direction, label, pointing, card, soloLabel, hints }) {
  const pieces = [];
  const positions = [];
  for (const target of targets) {
    // SVG 分组可能包含覆盖整个棋盘的模型画布；只测量可见的格点。
    const focus = target.matches('.space-node') ? target.querySelector('.space-glow') : target;
    if (!focus || focus.matches('#board-svg, .board-stage, .playmat-root')) continue;
    const detail = hints?.find(item => item.node === target);
    const anchor = document.createElement('div');
    anchor.className = 'tutorial-target';
    const surface = target.closest('#board-svg') ? 'Playmat' : 'HUD';
    anchor.dataset.prefab = 'FX_unit_Tutorial_HighlightBox_' + surface;
    anchor.dataset.direction = direction ?? 'Down';
    if (detail) anchor.dataset.hint = detail.label;
    positions.push(() => {
      const current = detail && !focus.isConnected
        ? layer.closest('.unmatched-board-root').querySelectorAll(detail.selector)[detail.index] : focus;
      anchor.hidden = !current?.getClientRects().length;
      if (anchor.hidden) return;
      const rect = current.getBoundingClientRect();
      // 目标矩形是屏幕坐标。标注层继承了平台横屏缩放，先换回该层的布局坐标。
      const containerRect = layer.getBoundingClientRect();
      if (!containerRect.width || !containerRect.height) return;
      const sx = layer.offsetWidth / containerRect.width;
      const sy = layer.offsetHeight / containerRect.height;
      if (rect.width > containerRect.width * .6 || rect.height > containerRect.height * .6) { anchor.hidden = true; return; }
      Object.assign(anchor.style, {
        left: (rect.x - containerRect.x) * sx + 'px', top: (rect.y - containerRect.y) * sy + 'px',
        width: rect.width * sx + 'px', height: rect.height * sy + 'px',
      });
    });
    const hint = document.createElement('span');
    hint.className = 'tutorial-hint-box';
    anchor.append(hint);
    if (pointing || detail?.label === 'actiontracker') {
      const pointer = document.createElement('span');
      pointer.className = 'tutorial-doinker';
      pointer.dataset.prefab = 'FX_unit_Tutorial_Doinker_' + surface;
      for (const klass of ['echo', 'main', 'small echo', 'small']) {
        pointer.append(image(art('tutorial_Doinker_' + (direction === 'Right' ? 'Right' : 'Down')), klass));
      }
      anchor.append(pointer);
    }
    if (detail || label) {
      const caption = document.createElement('span');
      caption.className = soloLabel ? 'tutorial-arrow-label tutorial-label-only' : 'tutorial-arrow-label';
      caption.dataset.prefab = 'FX_unit_Tutorial_' + (soloLabel ? 'Label_' : 'ArrowWithLabel_') + surface;
      if (!detail && !soloLabel) caption.append(image(art('tutorial_Arrow_' + direction), 'tutorial-label-arrow'));
      for (const opacity of [0.251, 0.502, 1]) {
        const backer = image(art('tutorial_Label'), 'tutorial-label-backer');
        backer.style.opacity = opacity;
        caption.append(backer);
      }
      const text = document.createElement('span');
      text.textContent = detail?.caption ?? label;
      caption.append(text);
      anchor.append(caption);
    }
    pieces.push(anchor);
  }
  if (card) {
    const moz = document.createElement('div');
    moz.className = 'tutorial-card-moz';
    moz.dataset.prefab = 'FX_unit_Tutorial_CardMoz';
    const mask = document.createElement('div');
    mask.className = 'tutorial-moz-mask';
    mask.append(card);
    moz.append(mask);
    pieces.push(moz);
  }
  layer.replaceChildren(...pieces);
  positionEffects = () => positions.forEach(position => position());
  positionEffects();
}
