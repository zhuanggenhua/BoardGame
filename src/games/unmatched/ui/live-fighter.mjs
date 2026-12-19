let presentationPaused = false;
export function setLiveFightersPaused(value) { presentationPaused = Boolean(value); }
import { playbackSpeed, runtimeSettings } from './runtime-settings.mjs';
import { createCharacterOutline, setCharacterOutlineSide } from './character-outline.mjs';
import { applySidekickFresnel } from './sidekick-fresnel.mjs';
import sidekickFresnel from '../data/sidekick-fresnel.json';
import { getOptimizedImageUrls, loadAssetFromCandidates } from '../../../core/AssetLoader';
// 原包角色网格和 Unity 采样动作。随从的原网格是带角色图案的立体筹码。
const instances = new Map();
const sampledHeroes = new Set([
  'Alice', 'Beowulf', 'Bigfoot', 'Dracula', 'DrJekyll', 'InvisibleMan',
  'KingArthur', 'LittleRed', 'Medusa', 'RobinHood', 'SherlockHolmes', 'Sinbad',
]);
const models = new Map([...sampledHeroes].map(name => [name, `unmatched/models/${name}-unity-rig-combat.glb`]));
// 两个原 AnimatorOverrideController 的骨骼动作共用同一批 AnimationClip。
sampledHeroes.add('MrHyde');
models.set('MrHyde', models.get('DrJekyll'));
const sidekicks = new Set(['Harpy', 'TheJabberwock', 'Wiglaf', 'TheJackalope', 'Sister', 'TheHuntsman', 'Outlaw', 'DrWatson', 'ThePorter', 'Merlin']);
for (const name of sidekicks) models.set(name, `unmatched/sidekick-models/${name}.glb`);
const combatHeroes = new Set([...sampledHeroes, ...sidekicks]);
let dependencies;

export function hasLiveFighterModel(fighterKey) {
  return models.has(fighterKey);
}

function loadDependencies() {
  dependencies ??= Promise.all([
    import('three'),
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  return dependencies;
}

function mount(instance) {
  if (instance.actor && !instance.disposed) instance.fallback.setAttribute('visibility', 'hidden');
}

export function syncLiveFighters(scene, positionFor, delta) {
  for (const [id, instance] of instances) {
    const { actor, mixer } = instance;
    if (!actor) continue;
    if (actor.parent !== scene) scene.add(actor);
    const point = positionFor(id);
    actor.visible = Boolean(point && instance.fallback.isConnected);
    if (!actor.visible) continue;
    actor.position.copy(point);
    instance.contact.visible = runtimeSettings().shadows;
    if (!presentationPaused) mixer?.update(delta * playbackSpeed());
  }
}

function disposeAsset(asset) {
  asset?.scene.traverse(object => {
    if (!object.userData.unmatchedOutline) object.geometry?.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}

function syncCombatPose(instance) {
  if (!instance.mixer || !combatHeroes.has(instance.fighterKey)) return;
  const target = instance.combat ? 'IdleCombat' : 'Idle';
  if (target === instance.poseName) return;
  const clip = instance.asset.animations.find(animation => animation.name === target);
  if (!clip) throw new Error(`${instance.fighterKey} 模型缺少 ${target} 动作`);
  const next = instance.mixer.clipAction(clip);
  next.reset().setEffectiveWeight(1).play();
  if (instance.poseAction) instance.poseAction.crossFadeTo(next, 0.1, false);
  instance.poseAction = next; instance.poseName = target;
}

async function initialize(instance) {
  const [THREE, { GLTFLoader }, { MeshoptDecoder }] = await loadDependencies();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const asset = await loadAssetFromCandidates(models.get(instance.fighterKey), url => loader.loadAsync(url));
  if (instance.disposed) { disposeAsset(asset); return; }
  instance.asset = asset;
  if (sidekicks.has(instance.fighterKey)) {
    const source = sidekickFresnel[instance.fighterKey];
    const textureLoader = new THREE.TextureLoader();
    const mask = await loadAssetFromCandidates(getOptimizedImageUrls(source.mask).webp, url => textureLoader.loadAsync(url));
    if (instance.disposed) { mask.dispose(); return; }
    instance.fresnelMask = mask;
    asset.scene.traverse(object => {
      if (!object.isMesh || object.name !== 'SidekickMesh') return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        applySidekickFresnel(THREE, material, mask, source);
      }
    });
  }
  if (sampledHeroes.has(instance.fighterKey) && !asset.animations.length)
    throw new Error(`${instance.fighterKey} 模型缺少待机动画`);
  // 原始 prefab 包含粒子与 UI 几何，只显示角色和装备的蒙皮网格。
  const extraMeshes = [];
  const skinnedMeshes = [];
  asset.scene.traverse(object => {
    if (object.isMesh && (sidekicks.has(instance.fighterKey) ? object.name !== 'SidekickMesh' : !object.isSkinnedMesh)) extraMeshes.push(object);
    if (object.isSkinnedMesh && sampledHeroes.has(instance.fighterKey)) skinnedMeshes.push(object);
  });
  for (const object of extraMeshes) object.removeFromParent();
  instance.outlines = skinnedMeshes.map(mesh => {
    const outline = createCharacterOutline(THREE, mesh, instance.isAlly);
    mesh.parent.add(outline);
    return outline;
  });
  syncFighterOutline(instance);
  const mixer = asset.animations.length ? new THREE.AnimationMixer(asset.scene) : null;
  if (mixer && !combatHeroes.has(instance.fighterKey)) { mixer.clipAction(asset.animations[0]).play(); mixer.update(0.01); }
  if (mixer && combatHeroes.has(instance.fighterKey)) {
    instance.asset = asset; instance.mixer = mixer;
    syncCombatPose(instance); mixer.update(0.01);
  }
  const box = new THREE.Box3().setFromObject(asset.scene);
  if (box.isEmpty()) throw new Error(`${instance.fighterKey} 模型缺少可渲染网格`);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const isSidekick = sidekicks.has(instance.fighterKey);
  // 外层只承载世界位姿，动画轨道仍在 GLB 自身空间采样。
  const actor = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(asset.scene);
  // 武器和飘带会偏移包围盒中心。人形以双脚中点为锚，其他角色保留预制体原点。
  if (!isSidekick) {
    const feet = ['Foot_L', 'Foot_R'].map(name => asset.scene.getObjectByName(name));
    if (feet.every(Boolean)) {
      feet[0].getWorldPosition(center);
      center.lerp(feet[1].getWorldPosition(new THREE.Vector3()), 0.5);
    } else center.set(0, 0, 0);
  }
  pivot.position.set(-center.x, -box.min.y, -center.z);
  actor.add(pivot);
  actor.rotation.y = Math.PI;
  actor.scale.setScalar(isSidekick ? 1.55 / Math.max(size.x, size.z) : 2.65 / size.y);
  // 棋盘画面在前景画布下方，接触阴影跟随模型脚点并共用场景相机。
  const diameter = (isSidekick ? 2.15 : 2.6) / actor.scale.x;
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(diameter, diameter), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 offset;
      void main() {
        offset = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 offset;
      void main() {
        float d = length(offset);
        float core = 1.0 - smoothstep(0.38, 0.72, d);
        float penumbra = 1.0 - smoothstep(0.44, 1.0, length(offset - vec2(0.09, 0.0)));
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.45 * core + 0.32 * penumbra);
      }`,
  }));
  contact.rotation.x = -Math.PI / 2;
  contact.renderOrder = -1;
  actor.add(contact);
  instance.contact = contact;
  instance.actor = actor;
  instance.mixer = mixer; instance.THREE = THREE;
  mount(instance);
}

function syncFighterOutline(instance) {
  for (const outline of instance.outlines ?? []) {
    setCharacterOutlineSide(outline, instance.isAlly);
    outline.visible = Boolean(runtimeSettings().fighterBorderHighlights);
  }
}

export function refreshLiveFighterOutlines() {
  for (const instance of instances.values()) {
    syncFighterOutline(instance);
  }
}

export function attachLiveFighter(id, fighterKey, fallback, combat = false, isAlly = true) {
  if (!hasLiveFighterModel(fighterKey)) return;
  let instance = instances.get(id);
  if (instance && instance.fighterKey !== fighterKey) {
    releaseInstance(instance); instances.delete(id); instance = null;
  }
  if (!instance) {
    instance = { fallback, fighterKey, combat, isAlly, disposed: false };
    instances.set(id, instance);
    instance.ready = initialize(instance).catch(error => {
      instance.error = error;
      releaseInstance(instance);
      console.error(`${fighterKey} 实时模型加载失败`, error);
    });
  } else {
    instance.fallback = fallback; instance.combat = combat; instance.isAlly = isAlly;
    syncFighterOutline(instance);
    syncCombatPose(instance); mount(instance);
  }
}

// 返回原片段时长；没有原始模型的棋子不伪造角色动作。
export async function waitForLiveFighters() {
  const pending = [...instances.values()];
  await Promise.all(pending.map(instance => instance.ready));
  const failed = pending.find(instance => instance.error);
  if (failed) throw failed.error;
}

export async function playLiveFighterAction(id, actionName, { loop = false } = {}) {
  const instance = instances.get(id);
  if (!instance || !combatHeroes.has(instance.fighterKey)) return null;
  await instance.ready;
  if (instance.disposed || !instance.mixer || !instance.asset) return null;
  const clip = instance.asset.animations.find(animation => animation.name === actionName);
  if (!clip) throw new Error(`${instance.fighterKey} 缺少原始动作 ${actionName}`);
  const action = instance.mixer.clipAction(clip);
  action.reset().setLoop(loop ? instance.THREE.LoopRepeat : instance.THREE.LoopOnce, loop ? Infinity : 1);
  action.clampWhenFinished = !loop;
  action.setEffectiveWeight(1).play();
  (instance.activeAction ?? instance.poseAction)?.crossFadeTo(action, 0.1, false);
  instance.activeAction = action;
  return { fighterKey: instance.fighterKey, duration: clip.duration };
}

export function finishLiveFighterAction(id) {
  const instance = instances.get(id);
  if (!instance?.activeAction) return;
  instance.activeAction.stop(); instance.activeAction = null;
  instance.poseAction?.reset().setEffectiveWeight(1).play();
}

function releaseInstance(instance) {
  if (instance.disposed) return;
  instance.disposed = true;
  instance.actor?.removeFromParent();
  instance.contact?.geometry.dispose();
  instance.contact?.material.dispose();
  instance.mixer?.stopAllAction();
  instance.fresnelMask?.dispose();
  disposeAsset(instance.asset);
}

export function retainLiveFighters(ids) {
  for (const [id, instance] of instances) {
    if (ids.has(id)) continue;
    releaseInstance(instance);
    instances.delete(id);
  }
}
