import source from '../data/combat-intro-clips.json';
import { playbackSpeed } from './runtime-settings.mjs';

// Unity streamed clip stores each segment as a cubic in elapsed seconds.
export function sampleCombatCurve(curve, time) {
  let key = curve[0];
  for (const next of curve) {
    if (next[0] > time) break;
    key = next;
  }
  const dt = Math.max(0, time - key[0]);
  return ((key[1] * dt + key[2]) * dt + key[3]) * dt + key[4];
}

export function createCombatIntro(root, panel, attackerIsLocal, onLayout) {
  const platform = root.classList.contains('phone-prefab') ? 'mobile' : 'pc';
  const clip = source.clips[`${platform}${attackerIsLocal ? 'Left' : 'Right'}`];
  let elapsed = 0, previous, frame, stopped = false;

  function apply() {
    const time = Math.min(elapsed, clip.duration);
    for (const [side, y, z, x, title, alpha] of [
      ['left', 1, 2, 6, 8, 10], ['right', 4, 5, 7, 9, 11],
    ]) {
      const wing = panel.querySelector(`.combat-side-wing.${side}`);
      if (!wing) continue;
      const set = (name, index, unit = '') => wing.style.setProperty(name, `${sampleCombatCurve(clip.curves[index], time)}${unit}`);
      set('--combat-card-y', y, 'deg');
      set('--combat-card-z', z, 'deg');
      set('--combat-card-x', x, 'px');
      set('--combat-title-x', title, 'px');
      set('--combat-dark-alpha', alpha);
    }
    onLayout?.();
  }

  function tick(now) {
    frame = undefined;
    if (stopped) return;
    if (previous !== undefined && root.dataset.paused !== 'true') elapsed += (now - previous) / 1000 * playbackSpeed();
    previous = now;
    apply();
    if (elapsed < clip.duration) frame = requestAnimationFrame(tick);
  }

  return {
    apply,
    start() { if (!stopped && frame === undefined && elapsed < clip.duration) frame = requestAnimationFrame(tick); },
    stop() { stopped = true; if (frame !== undefined) cancelAnimationFrame(frame); },
  };
}
