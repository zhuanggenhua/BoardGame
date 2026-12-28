import worldBoards from '../data/board-world-spaces.json';
import { syncLiveFighters } from './live-fighter.mjs';
import { createCombatParticles } from './combat-particles.mjs';
import { createSceneAmbientParticles } from './scene-ambient-particles.mjs';
import { runtimeSettings } from './runtime-settings.mjs';
import * as THREE from 'three';
import { reflectZGeometry, reflectZTransform } from './scene-coordinates.mjs';
import sceneManifest from '../data/playmat-scene-web.json';
import worldHudPrefabs from '../data/world-hud-prefabs.json';
import { loadAssetFromCandidates } from '../../../core/AssetLoader';

const manifestUrl = new URL('/assets/unmatched/', globalThis.location?.origin ?? 'http://localhost');
const resolveSceneAsset = (file, url) => new URL(file.replace(/^(?:\.\.\/|\.\/)?assets\//, '/assets/unmatched/'), url);
const fromUnity = ([x, y, z]) => new THREE.Vector3(x, y, -z);
const observedPoint = ({ x, y, z }) => fromUnity([x, y, z]);

function channelValues(channel, size) {
  if (!channel?.dimension) return undefined;
  return channel.values.filter((_, index) => index % channel.dimension < size);
}

export function createPlaymatGeometry(data) {
  const { positions, indices, normals } = reflectZGeometry({
    positions: data.positions,
    indices: data.triangles,
    normals: channelValues(data.normals, 3),
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  if (normals) geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
  const uv = channelValues(data.uv?.[0], 2);
  if (uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (data.colors?.dimension) {
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors.values, data.colors.dimension));
  }
  return geometry;
}

export function playmatWorldMatrix(instance) {
  const matrix = new THREE.Matrix4();
  if (instance.coordinateSpace === 'scene-world') return matrix;
  if (instance.coordinateSpace !== 'object-local') {
    throw new Error(`Unknown playmat coordinate space: ${instance.coordinateSpace}`);
  }
  const local = new THREE.Matrix4();
  for (const { position, rotation, scale } of instance.transformChain) {
    local.compose(new THREE.Vector3(...position), new THREE.Quaternion(...rotation).normalize(), new THREE.Vector3(...scale));
    matrix.multiply(local);
  }
  return matrix.fromArray(reflectZTransform(matrix.elements));
}

function createMaterial(source, textures) {
  const floats = new Map(source.floats.map(({ name, values }) => [name, values[0]]));
  const map = materialTexture(source, '_Diffuse', textures);
  const detail = materialTexture(source, '_Detailmap', textures);
  // Unity CullMode 为 Off、Front、Back，Three.js 的 side 则指定要绘制的面。
  const sides = [THREE.DoubleSide, THREE.BackSide, THREE.FrontSide];
  const [r, g, b, opacity] = source.baseColor;
  const isRock = source.originalShader === 'Shader Graphs/Lit_vertcolor';
  const isDetailedRock = source.originalShader === 'Shader Graphs/Diffuse_Vertextint';
  const material = new THREE.MeshStandardMaterial({
    name: source.name,
    // 环境材质中的色板是显示色。贴图已经在采样时解码，色板也要在线性空间参与光照。
    color: isRock || isDetailedRock ? new THREE.Color(1, 1, 1) : new THREE.Color(r, g, b).convertSRGBToLinear(),
    opacity,
    roughness: 1 - (floats.get('_Smoothness') ?? floats.get('_Glossiness') ?? 0),
    metalness: floats.get('_Metallic') ?? 0,
    side: sides[floats.get('_Cull') ?? 2],
    map,
  });
  const tint = source.colors._Tint;
  if (tint) {
    const linearTint = new THREE.Color(...tint.slice(0, 3)).convertSRGBToLinear();
    detail?.updateMatrix();
    material.customProgramCacheKey = () => `${source.originalShader}:${Boolean(detail)}`;
    material.onBeforeCompile = shader => {
      shader.uniforms.playmatTint = { value: linearTint };
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>',
        '#include <map_pars_fragment>\nuniform vec3 playmatTint;');
      // 原 APK 的 Lit_vertcolor GLES 片元程序使用 diffuse × vertex color × tint。
      if (!isDetailedRock) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= playmatTint;');
      if (detail) {
        shader.uniforms.playmatDetail = { value: detail };
        const detailScale = source.colors._DetailScale ?? [1, 1];
        shader.uniforms.playmatDetailScale = { value: new THREE.Vector2(
          Math.max(detailScale[0], 0.001), Math.max(detailScale[1], 0.001)) };
        shader.vertexShader = shader.vertexShader.replace('#include <uv_pars_vertex>',
          '#include <uv_pars_vertex>\nuniform vec2 playmatDetailScale;\nvarying vec2 vPlaymatDetailUv;');
        shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>',
          '#include <uv_vertex>\nvPlaymatDetailUv = (uv - 0.5) / playmatDetailScale + 0.5;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_pars_fragment>',
          '#include <map_pars_fragment>\nuniform sampler2D playmatDetail;\nvarying vec2 vPlaymatDetailUv;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
          '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(playmatDetail, vPlaymatDetailUv).rgb;');
      }
    };
  }
  return material;
}

function materialTexture(source, name, textures) {
  const slot = source.textureSlots.find(({ slot, texture }) => slot === name && texture);
  if (!slot) return null;
  const map = textures.get(slot.texture).clone();
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.fromArray(slot.scale);
  map.offset.fromArray(slot.offset);
  map.needsUpdate = true;
  return map;
}

function addLighting(scene, source, ambient, bounds) {
  // Unity 的漫反射光照已按反照率归一化，抵消 MeshStandardMaterial 的 Lambert 1/π。
  scene.add(new THREE.HemisphereLight(new THREE.Color(...ambient.sky),
    new THREE.Color(...ambient.ground), ambient.intensity * Math.PI));
  if (!source?.enabled) return;
  const light = new THREE.DirectionalLight(new THREE.Color(...source.color.slice(0, 3)), source.intensity * Math.PI);
  const position = fromUnity(source.worldPosition);
  const direction = fromUnity(source.worldDirection).normalize();
  light.position.copy(position);
  light.target.position.copy(position).add(direction);
  light.castShadow = Boolean(bounds) && source.shadows.type !== 0;
  if (light.castShadow) {
    const { strength, bias, normalBias, nearPlane } = source.shadows;
    const shadow = light.shadow;
    shadow.intensity = strength;
    // Unity 的偏移与阴影 texel 尺度相关，Three.js 使用归一化深度和世界距离。
    const size = 1024;
    shadow.mapSize.set(size, size);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    shadow.updateMatrices(light);
    const lightBounds = bounds.clone().applyMatrix4(shadow.camera.matrixWorldInverse);
    const span = lightBounds.getSize(new THREE.Vector3());
    const pushBack = Math.max(0, lightBounds.max.z + nearPlane + 1);
    light.position.addScaledVector(direction, -pushBack);
    light.target.position.addScaledVector(direction, -pushBack);
    Object.assign(shadow.camera, {
      left: lightBounds.min.x - 1, right: lightBounds.max.x + 1,
      bottom: lightBounds.min.y - 1, top: lightBounds.max.y + 1,
      near: nearPlane, far: -lightBounds.min.z + pushBack + 1,
    });
    shadow.bias = -bias / size;
    shadow.normalBias = normalBias * Math.max(span.x, span.y) / size;
    shadow.camera.updateProjectionMatrix();
    shadow.autoUpdate = false;
    shadow.needsUpdate = true;
  }
  scene.add(light, light.target);
}

export async function loadPlaymatScene({ url = manifestUrl, readJson = fetchJson,
  readTexture = file => new THREE.TextureLoader().loadAsync(file.href) } = {}) {
  const manifest = url === manifestUrl ? sceneManifest : await readJson(url);
  const readSceneAsset = (file, read, image = false) => {
    if (url !== manifestUrl) return read(resolveSceneAsset(file, url));
    let path = file.replace(/^(?:\.\.\/|\.\/)?assets\//, 'unmatched/');
    if (image) path = path.replace(/([^/]+)\.(?:png|jpe?g)$/i, 'compressed/$1.webp');
    return loadAssetFromCandidates(path, candidate => read(new URL(candidate, globalThis.location?.origin ?? 'http://localhost')));
  };
  const convention = manifest.coordinateConvention;
  if (convention?.quaternionOrder !== 'xyzw' || convention.transformOrder !== 'parent-to-child local TRS') {
    throw new Error('Unsupported playmat transform convention');
  }
  const files = [...new Set(manifest.instances.map(({ geometry }) => geometry.url))];
  const { camera: cameraSettings, fog, ambient, skybox } = manifest.renderSettings;
  const [geometryEntries, textureEntries, panorama] = await Promise.all([
    Promise.all(files.map(async file => [file, createPlaymatGeometry(await readSceneAsset(file, readJson))])),
    Promise.all(Object.entries(manifest.textures).map(async ([name, { url: file }]) =>
      [name, await readSceneAsset(file, readTexture, true)])),
    readSceneAsset(skybox.url, readTexture, true),
  ]);
  const geometries = new Map(geometryEntries);
  const textures = new Map(textureEntries);
  const materials = new Map(manifest.materials.map(source => [source.key, createMaterial(source, textures)]));
  const scene = new THREE.Scene();
  panorama.colorSpace = THREE.SRGBColorSpace;
  panorama.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = panorama;
  scene.backgroundIntensity = skybox.exposure * 0.32;
  scene.fog = new THREE.Fog(new THREE.Color(...fog.color).convertSRGBToLinear(), fog.near, fog.far);
  const meshes = new THREE.Group();
  meshes.name = 'Playmat environment';
  for (const instance of manifest.instances) {
    const geometry = geometries.get(instance.geometry.url);
    const [key] = instance.materialKeys;
    const material = materials.get(key);
    if (geometry.hasAttribute('color')) material.vertexColors = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = instance.name;
    // 桌面场景很小。统一提交完整网格，由 GPU 在校准后的投影空间裁切。
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(playmatWorldMatrix(instance));
    mesh.matrixWorldNeedsUpdate = true;
    mesh.visible = instance.enabled;
    mesh.castShadow = Boolean(instance.castShadows);
    mesh.receiveShadow = instance.receiveShadows;
    if (instance.castShadows === 2) material.shadowSide = THREE.DoubleSide;
    meshes.add(mesh);
  }
  scene.add(meshes);
  const bounds = new THREE.Box3().setFromObject(meshes, true);
  addLighting(scene, manifest.directionalLight, ambient, bounds);
  return { scene, meshes, bounds, boards: manifest.boards, geometries, materials, textures, cameraSettings,
    stats: Object.freeze({ meshes: meshes.children.length, geometries: geometries.size,
      materials: materials.size, textures: textures.size }) };
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url.pathname}: HTTP ${response.status}`);
  return response.json();
}

// 把单位正方形映射到指定四角，顺序为左上、右上、右下、左下。
function quadProjection([a, b, c, d]) {
  const dx = a.x - b.x + c.x - d.x, dy = a.y - b.y + c.y - d.y;
  const ux = b.x - c.x, uy = b.y - c.y, vx = d.x - c.x, vy = d.y - c.y;
  const det = ux * vy - uy * vx;
  const u = (dx * vy - dy * vx) / det, v = (ux * dy - uy * dx) / det;
  return new THREE.Matrix4().set(
    b.x * (1 + u) - a.x, d.x * (1 + v) - a.x, 0, a.x,
    b.y * (1 + u) - a.y, d.y * (1 + v) - a.y, 0, a.y,
    0, 0, 1, 0,
    u, v, 0, 1,
  );
}

function boardPlane(board, boardAspect = 1536 / 1014) {
  const alignment = board?.alignment;
  if (alignment?.boardArtPlaneWorldCorners) return alignment.boardArtPlaneWorldCorners.map(fromUnity);
  const art = alignment?.boardArtPlaneWorldBounds;
  // 未校准的棋盘用网页默认铺面尺寸，避免把远处地板也纳入相机取景。
  const halfWidth = 12;
  const halfDepth = halfWidth / boardAspect;
  const min = art ? fromUnity(art.min) : new THREE.Vector3(-halfWidth, 0, -halfDepth);
  const max = art ? fromUnity(art.max) : new THREE.Vector3(halfWidth, 0, halfDepth);
  const back = Math.min(min.z, max.z), front = Math.max(min.z, max.z);
  const y = alignment?.spacePlaneY ?? min.y;
  return [[min.x, y, back], [max.x, y, back], [max.x, y, front], [min.x, y, front]]
    .map(point => new THREE.Vector3(...point));
}

export function syncPlaymatCamera(camera, { board, boardAspect, width, height, corners, mobileReference }) {
  const plane = boardPlane(board, boardAspect);
  const referenceCamera = mobileReference && board?.mobileReferenceCamera;
  const candidate = board?.cameraCandidate?.observation;
  camera.aspect = width / height;
  if (referenceCamera) {
    camera.fov = referenceCamera.fieldOfView;
    camera.position.fromArray(referenceCamera.position);
    camera.up.fromArray(referenceCamera.up);
    camera.lookAt(camera.position.clone().add(new THREE.Vector3(...referenceCamera.forward)));
  } else if (candidate) {
    camera.up.set(0, 1, 0);
    camera.fov = candidate.virtualFieldOfView;
    camera.position.copy(observedPoint(candidate.cameraPosition));
    camera.lookAt(observedPoint(candidate.targetPosition));
  } else {
    camera.up.set(0, 1, 0);
    camera.fov = 40;
    const footprint = new THREE.Box3().setFromPoints(plane);
    const center = footprint.getCenter(new THREE.Vector3());
    const size = footprint.getSize(new THREE.Vector3());
    const halfFrame = Math.hypot(size.x / Math.min(1, camera.aspect), size.z) / 2;
    const distance = halfFrame / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15;
    const pitch = THREE.MathUtils.degToRad(55);
    const direction = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
  }
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  if (corners) {
    // 先用候选相机投影世界平面，再校准到现有 SVG 投影；四角跟随拖拽和视口实时变化。
    const source = quadProjection(plane.map(point => point.project(camera)));
    const target = quadProjection(corners.map(({ x, y }) => ({ x: 2 * x / width - 1, y: 1 - 2 * y / height })));
    const adjustment = target.multiply(source.invert());
    // 保持 w - z 的符号与原投影一致，使远裁切和同一视线上的深度顺序不变。
    const clip = adjustment.elements;
    clip[2] = clip[3];
    clip[6] = clip[7];
    clip[14] = clip[15] - 1;
    camera.projectionMatrix.premultiply(adjustment);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  return referenceCamera ? 'mobile-reference' : candidate ? 'candidate' : 'fitted';
}

// ManualCameraZoomInputHandler (1715), DuelManualCameraPanInputHandler (1469)
// 和 ManualVirtualCamera 的 PositionComposer (1653)。
const defaultZoom = { min: 7, max: 17, start: 13.5 };
const zoomSpeed = 24, zoomSmoothing = 10, panSpeed = 5, panDamping = 1;

export function createPlaymatCameraControls(camera) {
  const origin = new THREE.Vector3(), forward = new THREE.Vector3();
  const goalPan = new THREE.Vector3(), shownPan = new THREE.Vector3();
  let goalZoom, shownZoom, zoom, width, height, plane, panBounds, corners, distance, mode;

  function pose(pan, radius) {
    camera.position.copy(origin).add(pan).addScaledVector(forward, distance * (1 - radius / zoom.start));
    camera.updateMatrixWorld();
  }

  function pointOnPlane(view, x, y) {
    const ray = new THREE.Vector3(x, y, 0).unproject(view).sub(view.position);
    return view.position.clone().addScaledVector(ray, (plane[0].y - view.position.y) / ray.y);
  }

  function constrain() {
    const saved = camera.position.clone();
    pose(new THREE.Vector3(), goalZoom);
    // 原碰撞盒可用时以两个视口采样点限制平移。采样位置是浏览器适配值。
    const a = pointOnPlane(camera, -0.5, 0.35), b = pointOnPlane(camera, 0.5, -0.35);
    for (const axis of ['x', 'z']) {
      const min = Math.min(0, panBounds.min[axis] - Math.min(a[axis], b[axis]));
      const max = Math.max(0, panBounds.max[axis] - Math.max(a[axis], b[axis]));
      goalPan[axis] = THREE.MathUtils.clamp(goalPan[axis], min, max);
    }
    camera.position.copy(saved);
    camera.updateMatrixWorld();
  }

  function resize(view, reset) {
    const { board, boardAspect, width: w, height: h } = view;
    width = w;
    height = h;
    corners = view.corners;
    plane = boardPlane(board, boardAspect);
    mode = syncPlaymatCamera(camera, view);
    origin.copy(camera.position);
    camera.getWorldDirection(forward);
    const observation = board?.cameraCandidate?.observation;
    const target = view.mobileReference && board?.mobileReferenceCamera ? fromUnity([0, 0, -2.5])
      : observation ? observedPoint(observation.targetPosition) : plane[0].clone().lerp(plane[2], 0.5);
    distance = origin.distanceTo(target);
    const box = board?.alignment?.cameraColliderWorldBounds;
    panBounds = box ? new THREE.Box3().setFromPoints([fromUnity(box.min), fromUnity(box.max)])
      : new THREE.Box3().setFromPoints(plane);
    const overrides = board?.alignment?.zoomOverrides;
    zoom = { min: overrides?.min ?? defaultZoom.min, max: overrides?.max ?? defaultZoom.max,
      start: overrides?.start ?? defaultZoom.start };
    if (reset || shownZoom === undefined) {
      goalZoom = shownZoom = zoom.start;
      goalPan.set(0, 0, 0);
      shownPan.copy(goalPan);
    }
    constrain();
    pose(shownPan, shownZoom);
  }

  function beginPan(x, y) {
    const view = camera.clone();
    const oldPan = shownPan.clone();
    const worldPoint = (clientX, clientY) => pointOnPlane(view, 2 * clientX / width - 1, 1 - 2 * clientY / height);
    const start = worldPoint(x, y);
    return (clientX, clientY) => {
      goalPan.copy(oldPan).add(start).sub(worldPoint(clientX, clientY));
      goalPan.y = 0;
      constrain();
    };
  }

  function wheel(pixels) {
    // 一格鼠标滚轮换算为一个 60 Hz 输入采样，保留触控板的小增量。
    goalZoom = THREE.MathUtils.clamp(goalZoom + pixels / 120 * zoomSpeed / 60, zoom.min, zoom.max);
    constrain();
  }

  function advance(seconds) {
    const blend = Math.min(1, seconds * zoomSmoothing);
    shownZoom += (goalZoom - shownZoom) * blend;
    shownPan.lerp(goalPan, 1 - Math.exp(-seconds * panSpeed / panDamping));
    const zooming = Math.abs(shownZoom - goalZoom) > 0.0001;
    const panning = shownPan.distanceToSquared(goalPan) > 1e-8;
    if (!zooming) shownZoom = goalZoom;
    if (!panning) shownPan.copy(goalPan);
    pose(shownPan, shownZoom);
    return zooming || panning;
  }

  function projectBoard() {
    return plane.map(point => {
      const { x, y } = point.clone().project(camera);
      return { x: (x + 1) * width / 2, y: (1 - y) * height / 2 };
    });
  }

  function projectionTransform(projected) {
    if (shownZoom === zoom.start && shownPan.lengthSq() === 0) return '';
    const matrix = quadProjection(projected).multiply(quadProjection(corners).invert());
    return `matrix3d(${matrix.elements.join(',')})`;
  }

  function stats() {
    return { cameraMode: mode, zoom: shownZoom, pan: [shownPan.x, shownPan.z] };
  }

  return { resize, beginPan, wheel, advance, projectBoard, projectionTransform, stats };
}

// 两个透明度层夹住原 SVG 点击层，共用同一个视锥和帧时钟。
// Unity CameraRig 默认切镜使用 1.5 秒 Custom blend；这些未加权 Hermite
// 曲线键直接来自 unity-combat-camera.json 的 DefaultBlend。
const combatBlendSeconds = 1.5;
const combatBlendKeys = [
  [0, 0, 0, 0],
  [0.4656168222427368, 0.7055563926696777, 1.5135880708694458, 1.5135880708694458],
  [1, 1, 0, 0],
];
// DuelCombatCameraZoomInputHandler source fields from unity-combat-camera.json.
const combatFramingDefault = 0.550000011920929;
const combatFramingBreakpoint = 0.44999998807907104;
const combatZoomSpeedMultiplier = 2;
const combatZoomReturnSensitivity = 0.009999999776482582;

function sampleCombatBlend(t) {
  const next = combatBlendKeys.findIndex(([time]) => time >= t);
  if (next <= 0) return (next < 0 ? combatBlendKeys.at(-1) : combatBlendKeys[0])[1];
  const [fromTime, fromValue, , outSlope] = combatBlendKeys[next - 1];
  const [toTime, toValue, inSlope] = combatBlendKeys[next];
  const duration = toTime - fromTime;
  const u = (t - fromTime) / duration;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * fromValue
    + (u3 - 2 * u2 + u) * duration * outSlope
    + (-2 * u3 + 3 * u2) * toValue
    + (u3 - u2) * duration * inSlope;
}

// CinemachineGroupFraming.PerspectiveFraming source solve for the serialized
// 42-degree camera, 34m PositionComposer, 2m target radius, 0.55 framing,
// DollyThenZoom range [-2.5, 10], and internal virtual-camera aspect 1.
function combatCamera(camera, a, b, framingSize = combatFramingDefault) {
  const pose = computeCombatCameraPose(a, b, framingSize);
  camera.fov = pose.fov;
  camera.position.copy(pose.position);
  camera.up.copy(pose.up);
  camera.lookAt(pose.position.clone().add(pose.forward));
}

// Port of the APK-derived CinemachineGroupFraming solve in
// temp/unmatched-original-scene-source/solve-combat-camera.py.
export function computeCombatCameraPose(a, b, framingSize = combatFramingDefault) {
  const angle = THREE.MathUtils.degToRad(42);
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, Math.cos(angle), -Math.sin(angle));
  const forward = new THREE.Vector3(0, -Math.sin(angle), -Math.cos(angle));
  const radius = 2, aspect = 1, sourceFov = 25;
  const targets = [a, b];
  const position = a.clone().lerp(b, 0.5).addScaledVector(forward, -34);
  const local = () => targets.map(target => {
    const offset = target.clone().sub(position);
    return [offset.dot(right), offset.dot(up), offset.dot(forward)];
  });
  const cameraBounds = () => {
    let points = local();
    const centerX = (Math.max(...points.map(point => point[0])) + Math.min(...points.map(point => point[0]))) / 2;
    const centerY = (Math.max(...points.map(point => point[1])) + Math.min(...points.map(point => point[1]))) / 2;
    position.addScaledVector(right, centerX).addScaledVector(up, centerY);
    points = local();
    const minX = Math.min(...points.map(point => (point[0] - radius) / point[2]));
    const maxX = Math.max(...points.map(point => (point[0] + radius) / point[2]));
    const minY = Math.min(...points.map(point => (point[1] - radius) / point[2]));
    const maxY = Math.max(...points.map(point => (point[1] + radius) / point[2]));
    const midX = (Math.atan(minX) + Math.atan(maxX)) / 2;
    const midY = (Math.atan(minY) + Math.atan(maxY)) / 2;
    let near = Math.min(...points.map(point => point[2]));
    position.addScaledVector(right, near * Math.tan(midX))
      .addScaledVector(up, near * Math.tan(midY) / Math.cos(midX));
    points = local();
    const left = Math.min(...points.map(point => (point[0] - radius) / point[2]));
    const rightEdge = Math.max(...points.map(point => (point[0] + radius) / point[2]));
    const bottom = Math.min(...points.map(point => (point[1] - radius) / point[2]));
    const top = Math.max(...points.map(point => (point[1] + radius) / point[2]));
    const halfX = Math.max(Math.abs(Math.atan(left)), Math.abs(Math.atan(rightEdge)));
    const halfY = Math.max(Math.abs(Math.atan(bottom)), Math.abs(Math.atan(top)));
    near = Math.min(...points.map(point => point[2]));
    return { size: [2 * near * Math.tan(halfX), 2 * near * Math.tan(halfY)], near };
  };

  const initial = local();
  const depth = initial.map(point => point[2]);
  const depthExtent = (Math.max(...depth) - Math.min(...depth)) / 2 + radius;
  const dolly = THREE.MathUtils.clamp(Math.min(0, depth.reduce((sum, value) => sum + value, 0) / depth.length)
    - depthExtent - 5, -2.5, 10);
  position.addScaledVector(forward, dolly);
  let bounds = cameraBounds();
  const targetHeight = Math.max(bounds.size[0] / aspect, bounds.size[1]) / Math.max(0.01, framingSize);
  const desiredDistance = targetHeight / (2 * Math.tan(THREE.MathUtils.degToRad(sourceFov / 2)));
  const adjustment = THREE.MathUtils.clamp(bounds.near - desiredDistance + dolly, -2.5, 10) - dolly;
  position.addScaledVector(forward, adjustment);
  bounds = cameraBounds();
  const finalHeight = Math.max(bounds.size[0] / aspect, bounds.size[1]) / Math.max(0.01, framingSize);
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(finalHeight / (2 * bounds.near)));
  position.addScaledVector(up, -0.1 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * bounds.near);
  return { position, up, forward, fov };
}

export async function mountPlaymatScene(canvas) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = runtimeSettings().shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The playmat geometry and its lights are static. Rebuild the shadow map
  // only when the scene is mounted or the shadow setting changes; updating it
  // on every animation frame stalls the real-time interaction loop.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
  let playmat;
  try {
    playmat = await loadPlaymatScene();
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  const { near, far } = playmat.cameraSettings;
  const camera = new THREE.PerspectiveCamera(40, 1, near, far);
  const controls = createPlaymatCameraControls(camera);
  const actors = new THREE.Scene();
  addLighting(actors, sceneManifest.directionalLight, sceneManifest.renderSettings.ambient);
  actors.fog = playmat.scene.fog;
  actors.environment = playmat.scene.background;
  actors.environmentIntensity = sceneManifest.renderSettings.skybox.exposure;
  const foreground = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  for (const layer of [renderer, foreground]) {
    layer.outputColorSpace = THREE.SRGBColorSpace;
    layer.toneMapping = THREE.NoToneMapping;
  }
  foreground.domElement.className = 'world-actors';
  canvas.parentElement.querySelector('.board-stage').after(foreground.domElement);
  let plane, baseFov, combatBlend = 0, targets;
  let combatPairActive = false, combatNormalView = false;
  let combatFramingSize = combatFramingDefault, pendingCombatZoom = 0, pendingCombatPinch = 0, resetCombatZoomAt = 0;
  const baseRotation = new THREE.Quaternion(), baseUp = new THREE.Vector3();
  const openingOffset = new THREE.Vector3(), desiredOpeningOffset = new THREE.Vector3();
  function onPlane(u, v) {
    return plane[0].clone().addScaledVector(plane[1].clone().sub(plane[0]), u)
      .addScaledVector(plane[3].clone().sub(plane[0]), v);
  }
  function positionFor(id) {
    const uv = viewport.fighterPoint(id);
    return uv && onPlane(...uv);
  }
  const moveFrames = new Set();
  let frame, viewport, lastProjection, lastShadows;
  let lastWidth = 0, lastHeight = 0, lastRatio = 0;
  let previousBoard, lastFrameTime, paused = false;
  let stats = playmat.stats;
  const particles = await createCombatParticles(actors);
  const ambientParticles = await createSceneAmbientParticles(playmat.scene);
  function attachParticle(index, kind) {
    const point = worldBoards[viewport?.boardId]?.spaces[index];
    if (!point) return false;
    particles.emit(kind, fromUnity(point));
    return true;
  }

  function render(time) {
    renderer.shadowMap.enabled = runtimeSettings().shadows;
    if (renderer.shadowMap.enabled !== lastShadows) renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
    frame = undefined;
    const { boardId, width, height, applyBoardTransform } = viewport;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    if (width !== lastWidth || height !== lastHeight || pixelRatio !== lastRatio) {
      foreground.setDrawingBufferSize(width, height, pixelRatio);
      renderer.setDrawingBufferSize(width, height, pixelRatio);
      lastWidth = width; lastHeight = height; lastRatio = pixelRatio;
    }
    const delta = paused ? 0 : Math.min((time - (lastFrameTime ?? time)) / 1000, 0.1);
    lastFrameTime = time;
    for (const sample of [...moveFrames]) {
      moveFrames.delete(sample);
      sample(time);
    }
    camera.quaternion.copy(baseRotation);
    camera.up.copy(baseUp);
    camera.fov = baseFov;
    controls.advance(delta);
    const focusId = viewport.openingFocus?.();
    const focus = focusId ? positionFor(focusId) : null;
    desiredOpeningOffset.set(0, 0, 0);
    if (focus) {
      const forward = camera.getWorldDirection(new THREE.Vector3());
      const boardCenter = camera.position.clone().addScaledVector(forward, (focus.y - camera.position.y) / forward.y);
      // Keep some of the board in frame around the starting fighter.
      desiredOpeningOffset.copy(focus).sub(boardCenter).multiplyScalar(0.65);
    }
    openingOffset.lerp(desiredOpeningOffset, Math.min(1, delta * 7));
    if (openingOffset.distanceToSquared(desiredOpeningOffset) < 1e-6) openingOffset.copy(desiredOpeningOffset);
    camera.position.add(openingOffset);
    const pair = viewport.combatPair()?.map(positionFor);
    combatPairActive = Boolean(pair?.every(Boolean));
    if (!combatPairActive) {
      combatNormalView = false;
      combatFramingSize = combatFramingDefault;
      resetCombatZoomAt = 0;
    }
    if (combatPairActive && (pendingCombatZoom || pendingCombatPinch)) {
      combatFramingSize = Math.min(combatFramingDefault, combatFramingSize
        + (pendingCombatZoom * delta + pendingCombatPinch / Math.max(1, height)) * combatZoomSpeedMultiplier);
      pendingCombatZoom = 0;
      pendingCombatPinch = 0;
      if (combatFramingSize < combatFramingBreakpoint) {
        // The source switches to its normal camera below breakpointFramingSize,
        // then restores the combat framing value after a 0.5 s transition.
        combatNormalView = true;
        resetCombatZoomAt = time + 500;
      }
    }
    if (combatNormalView && resetCombatZoomAt && time >= resetCombatZoomAt) {
      combatFramingSize = combatFramingDefault;
      resetCombatZoomAt = 0;
    }
    const focused = combatPairActive && !combatNormalView;
    if (combatPairActive) {
      targets = pair;
      targets[0].y += 1.6;
      targets[1].y += 0.495;
    }
    combatBlend = THREE.MathUtils.clamp(combatBlend + (focused ? 1 : -1) * delta / combatBlendSeconds, 0, 1);
    if (combatBlend && targets) {
      const start = camera.position.clone();
      combatCamera(camera, ...targets, combatFramingSize);
      const t = sampleCombatBlend(combatBlend);
      camera.position.lerp(start, 1 - t);
      camera.quaternion.slerp(baseRotation, 1 - t);
      camera.fov = THREE.MathUtils.lerp(baseFov, camera.fov, t);
    }
    camera.updateProjectionMatrix();
    if (viewport.openingTutorial?.()) {
      // 原版横屏教程在底部手牌后继续显示棋盘，战斗时为上方提示和血量留空。
      // 统一调整投影，模型、棋盘点击区域和世界标签使用相同坐标。
      const framing = camera.projectionMatrix.elements;
      const scale = 1 + .08 * (1 - combatBlend);
      framing[0] *= scale;
      framing[5] *= scale;
      framing[8] -= .136 * (1 - combatBlend) * height / width;
      framing[9] += .18 - .076 * combatBlend;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.updateMatrixWorld();
    const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const viewChanged = !lastProjection?.equals(projection) || lastShadows !== renderer.shadowMap.enabled;
    ambientParticles.update(delta);
    if (viewChanged) {
      lastProjection = projection;
      lastShadows = renderer.shadowMap.enabled;
      renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
      const corners = controls.projectBoard();
      const boardMatrix = quadProjection(corners).multiply(new THREE.Matrix4().makeScale(1 / viewport.artWidth, 1 / viewport.artHeight, 1));
      const art = worldBoards[boardId].corners.map(vertex => {
        const p = fromUnity(vertex).project(camera);
        return { x: (1 + p.x) * width / 2, y: (1 - p.y) * height / 2 };
      });
      const localArt = boardMatrix.clone().invert().multiply(quadProjection(art))
        .multiply(new THREE.Matrix4().makeScale(1 / viewport.artWidth, 1 / viewport.artHeight, 1));
      applyBoardTransform(`matrix3d(${boardMatrix.elements.join(',')})`, `matrix3d(${localArt.elements.join(',')})`);
      renderer.render(playmat.scene, camera);
      stats = { ...playmat.stats, ...controls.stats(), boardId, corners,
        combatFramingSize, combatViewMode: combatPairActive ? (combatNormalView ? 'normal' : 'combat') : 'board',
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles, width: canvas.width, height: canvas.height };
      canvas.dataset.playmatStats = JSON.stringify(stats);
    } else if (delta > 0) {
      // Ambient particles still move when the board projection is unchanged.
      renderer.render(playmat.scene, camera);
    }
    syncLiveFighters(actors, positionFor, delta);
    const drawn = particles.update(delta);
    foreground.render(actors, camera);
    const activeEffect = [...drawn].join(' ');
    if (canvas.dataset.particleEffect !== activeEffect) canvas.dataset.particleEffect = activeEffect;
    if (!paused) schedule();
  }

  function schedule() {
    frame ??= requestAnimationFrame(render);
  }

  function update(nextViewport) {
    viewport = nextViewport;
    lastProjection = null;
    const { boardId, width, height, reset } = viewport;
    const source = worldBoards[boardId];
    const y = Object.values(source.spaces)[0][1];
    const corners = source.corners.map(([x, , z]) => [x, y, z]);
    plane = corners.map(fromUnity);
    const board = playmat.boards[boardId];
    const reference = board.mobileReferenceCamera ?? playmat.boards.Sarpedon.mobileReferenceCamera;
    const scale = Math.max(1, (1194 / 540) / (width / height));
    const fieldOfView = THREE.MathUtils.radToDeg(2 * Math.atan(scale * Math.tan(THREE.MathUtils.degToRad(reference.fieldOfView / 2))));
    controls.resize({ board: { ...board, alignment: { ...board.alignment, boardArtPlaneWorldCorners: corners },
      mobileReferenceCamera: { ...reference, fieldOfView } }, width, height, mobileReference: true }, reset || boardId !== previousBoard);
    baseRotation.copy(camera.quaternion);
    baseUp.copy(camera.up);
    baseFov = camera.fov;
    if (reset) combatBlend = 0;
    previousBoard = boardId;
    if (width !== lastWidth || height !== lastHeight || Math.min(window.devicePixelRatio || 1, 2) !== lastRatio) {
      // ResizeObserver 在本帧绘制前执行：尺寸、相机、SVG投影和WebGL必须一起提交，
      // 不能先让新CSS尺寸露出，再等下一次RAF修正棋盘与棋子的位置。
      if (frame != null) cancelAnimationFrame(frame);
      frame = undefined;
      render(performance.now());
    } else schedule();
  }

  return {
    update,
    nextMoveFrame(callback) { moveFrames.add(callback); schedule(); },
    attachParticle,
    projectSpace(index) {
      const vertex = worldBoards[viewport?.boardId]?.spaces[index];
      if (!vertex) return null;
      const p = fromUnity(vertex).project(camera);
      return { x: (1 + p.x) * viewport.width / 2, y: (1 - p.y) * viewport.height / 2 };
    },
    projectFighterHud(boardId, fighterKey, u, v) {
      if (!viewport || viewport.boardId !== boardId) return null;
      const prefab = worldHudPrefabs.actors[fighterKey];
      if (!prefab) return null;
      const origin = onPlane(u, v);
      const { rootPosition, rootSize, canvasRotation: q } = worldHudPrefabs.common;
      const rotation = new THREE.Quaternion(-q.x, -q.y, q.z, q.w);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
      const center = origin.add(fromUnity(prefab.canvasPosition))
        .addScaledVector(right, rootPosition[0]).addScaledVector(up, rootPosition[1]);
      const halfWidth = rootSize[0] / 2, halfHeight = rootSize[1] / 2;
      const corners = [[-halfWidth, halfHeight], [halfWidth, halfHeight], [halfWidth, -halfHeight], [-halfWidth, -halfHeight]]
        .map(([x, y]) => {
          const point = center.clone().addScaledVector(right, x).addScaledVector(up, y).project(camera);
          return { x: (point.x + 1) * viewport.width / 2, y: (1 - point.y) * viewport.height / 2 };
        });
      return `matrix3d(${quadProjection(corners).multiply(new THREE.Matrix4().makeScale(1 / (rootSize[0] * 100), 1 / (rootSize[1] * 100), 1)).elements.join(',')})`;
    },
    setPaused(value) { paused = Boolean(value); lastFrameTime = undefined; if (!paused && viewport) schedule(); },
    dispose() {
      if (frame) cancelAnimationFrame(frame);
      for (const sample of moveFrames) requestAnimationFrame(sample);
      moveFrames.clear();
      for (const geometry of playmat.geometries.values()) geometry.dispose();
      for (const material of playmat.materials.values()) material.dispose();
      for (const texture of playmat.textures.values()) texture.dispose();
      playmat.scene.background?.dispose?.();
      particles.dispose();
      ambientParticles.dispose();
      renderer.dispose();
      foreground.dispose();
      foreground.domElement.remove();
      renderer.forceContextLoss();
    },
    beginPan(x, y) {
      const drag = controls.beginPan(x, y);
      return (nextX, nextY) => { drag(nextX, nextY); schedule(); };
    },
    wheel(pixels) {
      if (combatPairActive && !combatNormalView) {
        // Unity's zoom action multiplies its signed input by deltaTime and the
        // serialized 2x speed before writing CinemachineGroupFraming.FramingSize.
        pendingCombatZoom -= pixels / 120;
      } else {
        controls.wheel(pixels);
        if (combatPairActive && combatNormalView && pixels < 0 &&
            Math.abs(pixels / 120 * zoomSpeed / 60) > combatZoomReturnSensitivity) {
          combatNormalView = false;
          combatFramingSize = combatFramingDefault;
          resetCombatZoomAt = 0;
        }
      }
      schedule();
    },
    pinch(distanceDelta) {
      if (combatPairActive && !combatNormalView) {
        pendingCombatPinch += distanceDelta;
      } else {
        controls.wheel(-distanceDelta);
        if (combatPairActive && combatNormalView && distanceDelta > 0 &&
            Math.abs(-distanceDelta / 120 * zoomSpeed / 60) > combatZoomReturnSensitivity) {
          combatNormalView = false;
          combatFramingSize = combatFramingDefault;
          resetCombatZoomAt = 0;
        }
      }
      schedule();
    },
    getStats: () => ({ ...stats }),
  };
}
