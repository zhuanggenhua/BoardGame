import * as THREE from 'three';
import { getOptimizedImageUrls, loadAssetFromCandidates } from '../../../core/AssetLoader';
import source from '../data/scene-ambient-particles.json';

const randomBetween = ([min, max]) => THREE.MathUtils.lerp(min, max, Math.random());

function sourceToThreePosition([x, y, z]) {
  return new THREE.Vector3(x, y, -z);
}

function sourceToThreeQuaternion([x, y, z, w]) {
  return new THREE.Quaternion(-x, -y, z, w).normalize();
}

function sampleStops(stops, t) {
  const end = stops.findIndex(([time]) => time >= t);
  if (end <= 0) return stops[Math.max(0, end)][1];
  const [fromTime, from] = stops[end - 1];
  const [toTime, to] = stops[end];
  const amount = (t - fromTime) / (toTime - fromTime);
  return Array.isArray(from)
    ? from.map((value, index) => THREE.MathUtils.lerp(value, to[index], amount))
    : THREE.MathUtils.lerp(from, to, amount);
}

function setFrame(particle, normalizedAge) {
  const [columns, rows] = source.tiles;
  const frame = Math.min(columns * rows - 1, Math.floor(normalizedAge * columns * rows));
  if (frame === particle.frame) return;
  particle.frame = frame;
  const u = (frame % columns) / columns;
  const v = 1 - (Math.floor(frame / columns) + 1) / rows;
  particle.uv.setXY(0, u, v + 1 / rows);
  particle.uv.setXY(1, u + 1 / columns, v + 1 / rows);
  particle.uv.setXY(2, u, v);
  particle.uv.setXY(3, u + 1 / columns, v);
  particle.uv.needsUpdate = true;
}

function spawnParticle(particle, time) {
  particle.birthTime = time;
  particle.origin.set(
    (Math.random() - 0.5) * particle.shapeScale[0],
    0,
    (Math.random() - 0.5) * particle.shapeScale[1],
  );
  particle.velocity.set(randomBetween(source.velocity.x), 0, -randomBetween(source.velocity.z));
  particle.size = randomBetween(source.size);
  particle.angularVelocity = randomBetween(source.angularVelocity);
  particle.frameOffset = randomBetween(source.startFrame);
}

function createParticle(texture, parent, shapeScale) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.visible = false;
  mesh.renderOrder = 1;
  parent.add(mesh);
  return { mesh, uv: geometry.getAttribute('uv'), birthTime: -Infinity, shapeScale, origin: new THREE.Vector3(), velocity: new THREE.Vector3() };
}

function updateParticle(particle, time) {
  const age = time - particle.birthTime;
  particle.mesh.visible = age < source.lifetime;
  if (!particle.mesh.visible) return;
  const t = age / source.lifetime;
  const [r, g, b] = sampleStops(source.colorOverLifetime.colors, t);
  const alpha = sampleStops(source.colorOverLifetime.alpha, t) * source.colorOverLifetime.startAlpha;
  particle.mesh.position.copy(particle.origin).addScaledVector(particle.velocity, age);
  particle.mesh.scale.setScalar(particle.size);
  particle.mesh.rotation.y = particle.angularVelocity * age;
  particle.mesh.material.color.setRGB(r, g, b);
  particle.mesh.material.opacity = alpha;
  setFrame(particle, (particle.frameOffset + source.frameOverLifetime) % 1);
}

function advanceEmitter(emitter, time) {
  while (emitter.nextEmission / source.emissionRate <= time) {
    const birthTime = emitter.nextEmission / source.emissionRate;
    const particle = emitter.particles.find(item => birthTime - item.birthTime >= source.lifetime);
    if (particle) spawnParticle(particle, birthTime);
    emitter.nextEmission += 1;
  }
  for (const particle of emitter.particles) updateParticle(particle, time);
}

export async function createSceneAmbientParticles(scene) {
  const loader = new THREE.TextureLoader();
  const texture = await loadAssetFromCandidates(
    getOptimizedImageUrls(`unmatched/scene-particles/${source.texture}`).webp,
    url => loader.loadAsync(url),
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  const emitters = source.emitters.map(emitter => {
    const parent = new THREE.Group();
    parent.name = emitter.name;
    parent.position.copy(sourceToThreePosition(emitter.position));
    parent.quaternion.copy(sourceToThreeQuaternion(emitter.rotation));
    scene.add(parent);
    const particles = Array.from({ length: source.maxParticles }, () => createParticle(texture, parent, emitter.shapeScale));
    const runtime = { parent, particles, nextEmission: 1 };
    advanceEmitter(runtime, source.prewarmSeconds);
    return runtime;
  });
  let time = source.prewarmSeconds;
  return {
    update(delta) {
      time += delta;
      for (const emitter of emitters) advanceEmitter(emitter, time);
    },
    dispose() {
      for (const { parent, particles } of emitters) {
        parent.removeFromParent();
        for (const { mesh } of particles) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      }
      texture.dispose();
    },
  };
}
