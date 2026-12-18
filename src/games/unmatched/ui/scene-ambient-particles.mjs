import * as THREE from 'three';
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

function setFrame(texture, normalizedAge) {
  const [columns, rows] = source.tiles;
  const frame = Math.min(columns * rows - 1, Math.floor(normalizedAge * columns * rows));
  texture.offset.set((frame % columns) / columns, 1 - (Math.floor(frame / columns) + 1) / rows);
}

function resetParticle(particle, age = 0) {
  particle.age = age;
  particle.origin.set(
    (Math.random() - 0.5) * particle.shapeScale[0],
    0,
    (Math.random() - 0.5) * particle.shapeScale[1],
  );
  particle.velocity.set(randomBetween(source.velocity.x), 0, randomBetween(source.velocity.z));
  particle.size = randomBetween(source.size);
  particle.rotation = randomBetween(source.rotation);
  particle.frameOffset = Math.random();
}

function createParticle(texture, parent, shapeScale) {
  const map = texture.clone();
  map.repeat.set(1 / source.tiles[0], 1 / source.tiles[1]);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  parent.add(mesh);
  const particle = { mesh, map, age: 0, shapeScale, origin: new THREE.Vector3(), velocity: new THREE.Vector3() };
  resetParticle(particle, Math.random() * source.lifetime);
  return particle;
}

function updateParticle(particle, delta) {
  particle.age += delta;
  while (particle.age >= source.lifetime) resetParticle(particle, particle.age - source.lifetime);
  const t = particle.age / source.lifetime;
  const [r, g, b] = sampleStops(source.colorOverLifetime.colors, t);
  const alpha = sampleStops(source.colorOverLifetime.alpha, t) * source.colorOverLifetime.startAlpha;
  particle.mesh.position.copy(particle.origin).addScaledVector(particle.velocity, particle.age);
  particle.mesh.scale.setScalar(particle.size);
  particle.mesh.rotation.y = particle.rotation;
  particle.mesh.material.color.setRGB(r, g, b);
  particle.mesh.material.opacity = alpha;
  setFrame(particle.map, (particle.frameOffset + t) % 1);
}

export async function createSceneAmbientParticles(scene) {
  const texture = await new THREE.TextureLoader().loadAsync(`/assets/unmatched/scene-particles/${source.texture}`);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  const emitters = source.emitters.map(emitter => {
    const parent = new THREE.Group();
    parent.name = emitter.name;
    parent.position.copy(sourceToThreePosition(emitter.position));
    parent.quaternion.copy(sourceToThreeQuaternion(emitter.rotation));
    scene.add(parent);
    const particles = Array.from({ length: source.maxParticles }, () => createParticle(texture, parent, emitter.shapeScale));
    return { parent, particles };
  });
  return {
    update(delta) { for (const { particles } of emitters) for (const particle of particles) updateParticle(particle, delta); },
    dispose() {
      for (const { parent, particles } of emitters) {
        parent.removeFromParent();
        for (const { mesh, map } of particles) {
          mesh.geometry.dispose();
          mesh.material.dispose();
          map.dispose();
        }
      }
      texture.dispose();
    },
  };
}
