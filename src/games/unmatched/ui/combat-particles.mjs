import * as THREE from 'three';
import { getOptimizedImageUrls, loadAssetFromCandidates } from '../../../core/AssetLoader';
import systems from '../data/combat-particles.json';

// 对应 03e037d0 中四个预制体，保留每个子发射器自己的延时与爆发周期。
const events = {
  combat: systems.vfx_Block_Sparks,
  combatResolution: systems.vfx_AttackBlocked_Sparks,
  damage: systems.vfx_DealDamage,
  defeat: systems.vfx_Defeat,
};

function evaluate(keys, t) {
  const i = keys.findIndex(key => key[0] >= t);
  if (i <= 0) return (i < 0 ? keys.at(-1) : keys[0])[1];
  const [a, x, , slope] = keys[i - 1], [b, y, tangent] = keys[i];
  const u = (t - a) / (b - a);
  if (!Number.isFinite(slope) || !Number.isFinite(tangent)) return x;
  return x + (y - x) * u * u * (3 - 2 * u)
    + (b - a) * u * (1 - u) * ((1 - u) * slope - u * tangent);
}

function sample(curve, t, seed = Math.random()) {
  const { mode, min, max, low, high } = curve;
  if (mode === 3) return THREE.MathUtils.lerp(min, max, seed);
  if (mode === 2) return THREE.MathUtils.lerp(evaluate(low, t), evaluate(high, t), seed) * max;
  return mode === 1 ? evaluate(high, t) * max : max;
}

function channel(keys, t, index) {
  const i = keys.findIndex(key => key[0] >= t);
  if (i <= 0) return (i < 0 ? keys.at(-1) : keys[0])[index];
  const a = keys[i - 1], b = keys[i];
  return THREE.MathUtils.lerp(a[index], b[index], (t - a[0]) / (b[0] - a[0]));
}

function spawn(scene, map, origin, source, time, onDraw) {
  const seed = Math.random();
  const phase = Math.min(1, time / source.duration);
  const { tint, start, tiles, shape, shapeEnabled, radius, angle } = source;
  const texture = tiles ? map.clone() : map;
  if (tiles) texture.repeat.set(1 / tiles[0], 1 / tiles[1]);
  const material = new THREE.SpriteMaterial({
    map: texture, depthWrite: false, fog: false,
    rotation: -sample(source.rotation, phase),
    blending: source.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const sprite = new THREE.Sprite(material);
  sprite.onAfterRender = () => {
    if (map.image && material.opacity > 0 && sprite.scale.x > 0) onDraw();
  };
  sprite.renderOrder = 10;
  scene.add(sprite);
  const direction = new THREE.Vector3().randomDirection();
  const position = origin.clone();
  if (shapeEnabled && (shape === 4 || shape === 10)) {
    const theta = Math.random() * 2 * Math.PI;
    direction.set(Math.cos(theta), 0, Math.sin(theta));
    position.addScaledVector(direction, radius * Math.sqrt(Math.random()));
    if (shape === 4) {
      direction.multiplyScalar(Math.tan(THREE.MathUtils.degToRad(angle)) * Math.random());
      direction.y = 1;
      direction.normalize();
    }
  } else if (shapeEnabled && shape === 0) {
    position.addScaledVector(direction, radius * Math.cbrt(Math.random()));
  }
  const velocity = direction.multiplyScalar(sample(source.speed, phase));
  const lifetime = sample(source.lifetime, phase);
  const size = sample(source.size, phase);
  const base = new THREE.Color(start.r, start.g, start.b);
  if (tint) base.multiply(new THREE.Color(tint.r, tint.g, tint.b));
  const opacity = start.a * (tint?.a ?? 1);
  return {
    update(now) {
      const age = now - time;
      if (age >= lifetime) return false;
      const t = age / lifetime;
      sprite.position.copy(position).addScaledVector(velocity, age);
      sprite.scale.setScalar(size * (source.sizeCurve ? sample(source.sizeCurve, t, seed) : 1));
      if (tiles) {
        const [cols, rows] = tiles;
        const frame = THREE.MathUtils.clamp(Math.floor(sample(source.frames, t, seed) * cols * rows), 0, cols * rows - 1);
        texture.offset.set((frame % cols) / cols, 1 - (Math.floor(frame / cols) + 1) / rows);
      }
      material.color.copy(base);
      material.opacity = opacity;
      if (source.color) {
        const { rgb, alpha } = source.color;
        material.color.r *= channel(rgb, t, 1);
        material.color.g *= channel(rgb, t, 2);
        material.color.b *= channel(rgb, t, 3);
        material.opacity *= channel(alpha, t, 1);
      }
      return true;
    },
    dispose() {
      scene.remove(sprite);
      material.dispose();
      if (tiles) texture.dispose();
    },
  };
}

export async function createCombatParticles(scene) {
  const loader = new THREE.TextureLoader();
  const maps = new Map();
  const active = new Set();
  const drawn = new Set();
  await Promise.all([...new Set(Object.values(systems).flat().map(source => source.texture))].map(async texture => {
    const map = await loadAssetFromCandidates(
      getOptimizedImageUrls(`unmatched/combat-particles/${texture}.png`).webp,
      url => loader.loadAsync(url),
    );
    map.colorSpace = THREE.SRGBColorSpace;
    maps.set(texture, map);
  }));
  return {
    emit(kind, origin) {
      for (const source of events[kind]) {
        const bursts = source.bursts.flatMap(b => Array.from({ length: b.cycles }, (_, i) =>
          ({ ...b, time: b.time + i * b.interval }))).sort((a, b) => a.time - b.time);
        active.add({ kind, source, origin, bursts, particles: new Set(), time: -sample(source.delay, 0), remainder: 0 });
      }
    },
    update(delta) {
      drawn.clear();
      for (const emitter of active) {
        const { source, bursts, particles, origin } = emitter;
        const previous = Math.max(0, emitter.time);
        const now = emitter.time += delta * source.speedFactor;
        if (now < 0) continue;
        const map = maps.get(source.texture);
        const emit = time => particles.add(spawn(scene, map, origin, source, time, () => drawn.add(emitter.kind)));
        while (bursts.length && bursts[0].time <= now) {
          const burst = bursts.shift();
          if (Math.random() > burst.probability) continue;
          const count = Math.round(sample(burst.count, burst.time / source.duration));
          for (let i = 0; i < count; i++) emit(burst.time);
        }
        if (previous < source.duration) {
          const end = Math.min(now, source.duration);
          emitter.remainder += (end - previous) * sample(source.rate, end / source.duration);
          while (emitter.remainder >= 1) { emit(end); emitter.remainder--; }
        }
        for (const p of particles) {
          if (p.update(now)) continue;
          p.dispose();
          particles.delete(p);
        }
        if (!particles.size && !bursts.length && now >= source.duration) active.delete(emitter);
      }
      return drawn;
    },
    dispose() {
      for (const emitter of active) for (const p of emitter.particles) p.dispose();
      active.clear();
      for (const map of maps.values()) map.dispose();
    },
  };
}
