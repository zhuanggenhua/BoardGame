import { dialogSkin, extracted, image, prefabButton, sprite } from './ingame-prefabs.mjs';

const art = name => extracted('tutorial', name);

function layout(key, message) {
  if (!message) return 'Persistent';
  if (key.startsWith('tutorial.setup') || key === 'tutorial.trigger.regroup') return 'BottomCenter';
  return /setup4|turn[246]\.|trigger\.medusa/.test(key) ? 'Left' : 'Right';
}

function avatar(key) {
  if (key.includes('setup3') || key === 'tutorial.turn1.9') return 'TheJabberwock';
  if (key === 'tutorial.turn1.10') return 'Medusa';
  return /setup4|turn[246]\.|trigger\.medusa/.test(key) ? 'Medusa' : 'Alice';
}

export function mountTutorial(root, { key, pending, state, t, formatText, onContinue }) {
  const previous = root.querySelector('#tutorial-guide');
  if (!key) {
    previous?.remove();
    root.querySelector('.tutorial-goals')?.remove();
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
  let goals = root.querySelector('.tutorial-goals');
  if (!state || state.summaryClosed) {
    goals?.remove();
    return;
  }
  if (!goals) {
    goals = document.createElement('details');
    goals.className = 'tutorial-goals';
    goals.dataset.prefab = 'prompt_TutorialGoals';
    goals.open = true;
    goals.append(document.createElement('summary'), document.createElement('ul'));
    root.append(goals);
  }
  goals.firstElementChild.textContent = t('ui.tutorialGoals');
  const done = new Set(state.history.filter(item => item.type === 'input').map(item => item.kind));
  goals.lastElementChild.replaceChildren(...['maneuver', 'attack', 'scheme', 'defend', 'boost'].map(kind => {
    const row = document.createElement('li');
    row.className = done.has(kind) ? 'complete' : '';
    row.textContent = t('ui.tutorialGoal.' + kind);
    return row;
  }));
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

export function setTutorialEffects(layer, targets, { direction, label, pointing, card, soloLabel }) {
  const pieces = [];
  const positions = [];
  for (const target of targets) {
    // SVG 分组可能包含覆盖整个棋盘的模型画布；只测量可见的格点。
    const focus = target.matches('.space-node') ? target.querySelector('.space-glow') : target;
    if (!focus || focus.matches('#board-svg, .board-stage, .playmat-root')) continue;
    const anchor = document.createElement('div');
    anchor.className = 'tutorial-target';
    const surface = target.closest('#board-svg') ? 'Playmat' : 'HUD';
    anchor.dataset.prefab = 'FX_unit_Tutorial_HighlightBox_' + surface;
    anchor.dataset.direction = direction;
    positions.push(() => {
      anchor.hidden = !focus.isConnected || !focus.getClientRects().length;
      if (anchor.hidden) return;
      const rect = focus.getBoundingClientRect();
      const containerRect = layer.closest('.unmatched-board-root').getBoundingClientRect();
      if (rect.width > containerRect.width * .6 || rect.height > containerRect.height * .6) { anchor.hidden = true; return; }
      Object.assign(anchor.style, { left: (rect.x - containerRect.x) + 'px', top: (rect.y - containerRect.y) + 'px', width: rect.width + 'px', height: rect.height + 'px' });
    });
    const hint = document.createElement('span');
    hint.className = 'tutorial-hint-box';
    anchor.append(hint);
    if (pointing) {
      const pointer = document.createElement('span');
      pointer.className = 'tutorial-doinker';
      pointer.dataset.prefab = 'FX_unit_Tutorial_Doinker_' + surface;
      for (const klass of ['echo', 'main', 'small echo', 'small']) {
        pointer.append(image(art('tutorial_Doinker_' + (direction === 'Right' ? 'Right' : 'Down')), klass));
      }
      anchor.append(pointer);
    }
    if (label) {
      const caption = document.createElement('span');
      caption.className = soloLabel ? 'tutorial-arrow-label tutorial-label-only' : 'tutorial-arrow-label';
      caption.dataset.prefab = 'FX_unit_Tutorial_' + (soloLabel ? 'Label_' : 'ArrowWithLabel_') + surface;
      if (!soloLabel) caption.append(image(art('tutorial_Arrow_' + direction), 'tutorial-label-arrow'));
      for (const opacity of [0.251, 0.502, 1]) {
        const backer = image(art('tutorial_Label'), 'tutorial-label-backer');
        backer.style.opacity = opacity;
        caption.append(backer);
      }
      const text = document.createElement('span');
      text.textContent = label;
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
