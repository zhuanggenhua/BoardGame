import { resolveUnmatchedImages } from './asset-urls.mjs';
import { playbackSpeed } from './runtime-settings.mjs';
import { loadAssetFromCandidates } from '../../../core/AssetLoader';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as THREE from 'three';

const IDLE_MODEL_HEROES = new Set([
  'Alice', 'Beowulf', 'Bigfoot', 'Dracula', 'DrJekyll', 'InvisibleMan',
  'KingArthur', 'LittleRed', 'Medusa', 'RobinHood', 'SherlockHolmes', 'Sinbad',
]);

// 每次挂载独立持有模型、动画、事件与渲染器；异步加载在销毁后只释放资源。
export function mountHeroStage(host, hero) {
  const modelHero = hero === 'JekyllAndHyde' ? 'DrJekyll' : hero;
  if (!IDLE_MODEL_HEROES.has(modelHero)) {
    const portrait = document.createElement('img');
    portrait.className = 'u-hero-stage-fallback';
    portrait.alt = '';
    portrait.src = resolveUnmatchedImages(`/assets/unmatched/avatars/avatar_HUD_${hero}.png`);
    host.append(portrait);
    return () => portrait.remove();
  }
  let disposed = false, asset, frame, mixer, previous = performance.now();
  const onPageLeave = () => { disposed = true; };
  window.addEventListener('beforeunload', onPageLeave, { once: true });
  const release = model => model?.scene.traverse(o => {
    o.geometry?.dispose();
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
  });
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000, 0);
  host.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .01, 1000);
  scene.add(new THREE.HemisphereLight(0xfff3df, 0x444455, 2.5));
  const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(3, 5, 4); scene.add(light);
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }); resize.observe(host);
  let drag = null;
  const down = e => { drag = e.clientX; host.setPointerCapture(e.pointerId); };
  const move = e => { if (drag !== null && asset) { asset.scene.rotation.y += (e.clientX - drag) * .01; drag = e.clientX; } };
  const up = () => { drag = null; };
  host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move); host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loadAssetFromCandidates(`unmatched/models/${modelHero}-unity-idle-world.glb`, url => loader.loadAsync(url)).then(model => {
    if (disposed) { release(model); return; }
    asset = model; scene.add(model.scene);
    host.dataset.modelLoaded = 'true';
    const bounds = new THREE.Box3().setFromObject(model.scene), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
    model.scene.position.sub(center);
    const extent = Math.max(size.y, size.x, size.z);
    camera.position.set(0, extent * .1, extent * 2.2); camera.lookAt(0, 0, 0); camera.far = extent * 20; camera.updateProjectionMatrix();
    if (model.animations.length) { mixer = new THREE.AnimationMixer(model.scene); mixer.clipAction(model.animations[0]).play(); }
    host.dataset.loaded = 'true';
  }).catch(error => { if (!disposed) { host.dataset.error = error.message; console.error(error); } });
  function tick(now) {
    if (disposed) return;
    const dt = Math.min((now - previous) / 1000, .1); previous = now;
    mixer?.update(dt * playbackSpeed()); if (asset && drag === null) asset.scene.rotation.y += dt * .18;
    renderer.render(scene, camera); frame = requestAnimationFrame(tick);
  } frame = requestAnimationFrame(tick);
  return () => {
    disposed = true; cancelAnimationFrame(frame); resize.disconnect(); mixer?.stopAllAction(); if (asset) mixer?.uncacheRoot(asset.scene); release(asset);
    window.removeEventListener('beforeunload', onPageLeave);
    host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up);
    renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
}
