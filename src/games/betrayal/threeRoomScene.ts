import { captionObstacles, createBlessing, createMarkerCaption, type RoomMark } from './manor/roomMark';
import { createBanishment } from './manor/banishment';
import { loadManorModel } from './manor/loadModel';
import { createThresholds } from './manor/thresholds';
import { createImpact } from './manor/impact';
import { createManorRenderer } from './manor/studio';
import { preparedRoomProbe } from './manor/roomProbe';
import { lightMiniature } from './manor/triptych';
import { createSign } from './manor/signs';
import { storey, type ManorView } from './manor/layout';
import { createManor } from './manor/scene';
import * as THREE from 'three';
import { createRoomInteractionRim, createThreeRoomOutline, paintRoomInteraction, type SceneHighlight } from './threeRoomOutline';
import { collectSpriteMotionPhases, resolveSpriteMotionFrame } from '../../engine/mapRenderer/spriteMotionModel';
import type {
    MapSceneSprite, MapSceneSpriteMotionPhaseCallback,
} from '../../engine/mapRenderer/types';

export interface SceneFigureAsset {
    id: string;
    mirrorX?: boolean;
}

export interface ScenePath {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    kind: 'move' | 'attack';
}

// Keep tangible clues on the board. Blessing is a room-wide condition.
const roomMarkModels: Record<RoomMark['kind'], SceneFigureAsset | undefined> = {
    obstacle: { id: 'marker-obstacle' },
    passage: { id: 'marker-secret-passage' },
    research: { id: 'marker-research' },
    blessing: undefined,
};

export interface SceneMarker {
    mark?: RoomMark;
    sprite: MapSceneSprite;
    ownerFigureId?: string;
    selectable: boolean;
    highlight?: SceneHighlight;
}

export interface SceneCombatMotion {
    id: string;
    kind: 'attack' | 'steal';
    itemId?: string;
    projectile?: 'bullet' | 'bolt';
    contact?: 'source' | 'target' | 'none';
    sourceId: string;
    targetId: string;
    durationMs: number;
    onPresentationComplete?: (id: string) => void;
}

export interface GirlMarkerTransfer {
    id: string;
    targetFigureId: string;
    durationMs: number;
    onComplete: (id: string) => void;
}

export function resolveCarriedGirlMarker(figureId: string) {
    return figureId.startsWith('monster:')
        ? { size: 44, x: 26, z: 22, elevation: 28, tilt: -.22 }
        : { size: 38, x: 16, z: 10, elevation: 20, tilt: -.22 };
}

interface ScenePresentation {
    manor: ManorView;
    sprites: readonly MapSceneSprite[];
    discoveredRoomIds: ReadonlySet<string>;
    figures: ReadonlyMap<string, SceneFigureAsset>;
    paths: readonly ScenePath[];
    markers: readonly SceneMarker[];
    girlTransfer?: GirlMarkerTransfer;
    combatMotion?: SceneCombatMotion;
    combatRevision?: number;
    hauntFocusRoomId?: string;
    interactionBlocked: boolean;
    onMotionComplete?: (spriteId: string, motionId: string) => void;
    onMotionPhase?: MapSceneSpriteMotionPhaseCallback;
}

interface SceneNode {
    key: string;
    root: THREE.Group;
    figure?: FigureLevels;
    caption?: ReturnType<typeof createMarkerCaption>;
    showCaption?: () => boolean;
    blessing?: ReturnType<typeof createBlessing>;
    sign?: ReturnType<typeof createSign>;
    rim?: ReturnType<typeof createRoomInteractionRim>;
    hitSurface: Mesh;
    modelBase?: Mesh;
    materials: MaterialState[];
    artwork: Promise<unknown>;
    artworkReady: boolean;
    dispose: () => void;
    motion?: {
        id: string;
        startedAt: number;
        landingEmitted: boolean;
        settledEmitted: boolean;
    };
}

type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
type MaterialState = Pick<THREE.Material, 'transparent' | 'depthWrite' | 'opacity'> & { material: THREE.Material };
type FigureCounts = { explorers: number; monsters: number; detail: number; triangles: number };
type FigureSources = { detail: THREE.Object3D; table?: THREE.Object3D };
type FigureLevel = { object: THREE.Object3D; meshes: Mesh[]; triangles: number };
type FigureLevels = { detail: FigureLevel; table?: FigureLevel };

const TILE_DEPTH = 7;
const DISK_HEIGHT = 5;
const ESSENCE_ELEVATION = 34;

const DETAIL_ENTER_ZOOM = 1.65;
const DETAIL_EXIT_ZOOM = 1.45;

function materialState(material: THREE.Material): MaterialState {
    const { depthWrite, opacity, transparent } = material;
    return { material, depthWrite, opacity, transparent };
}

function createRevealGlow() {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const index = (y * size + x) * 4;
            const radius = Math.hypot(x - size / 2, y - size / 2) / (size / 2);
            pixels.set([218, 235, 181, 255 * Math.max(0, 1 - radius) ** 2], index);
        }
    }
    const map = new THREE.DataTexture(pixels, size, size);
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    mesh.visible = false;
    return mesh;
}

function createTokenFace(sprite: MapSceneSprite, size: number) {
    if (!sprite.clipPolygon) return new THREE.CircleGeometry(size * .46, 40);
    const points = sprite.clipPolygon.map(point => new THREE.Vector2(
        (point.x - .5) * sprite.width, (.5 - point.y) * sprite.height,
    ));
    const geometry = new THREE.ShapeGeometry(new THREE.Shape(points));
    const positions = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    for (let index = 0; index < uv.count; index++) {
        uv.setXY(index, positions.getX(index) / sprite.width + .5, positions.getY(index) / sprite.height + .5);
    }
    return geometry;
}

function disposeFigures({ detail, table }: FigureSources) {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const collect = (object: THREE.Object3D) => {
        if (!(object instanceof THREE.Mesh)) return;
        const mesh = object as Mesh;
        geometries.add(mesh.geometry);
        materials.add(mesh.material);
    };
    detail.traverse(collect);
    table?.traverse(collect);
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) {
        for (const property of Object.values(material)) {
            if (property instanceof THREE.Texture) textures.add(property);
        }
        material.dispose();
    }
    for (const texture of textures) {
        const image = texture.source.data;
        if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close();
        texture.dispose();
    }
}

function activeFigureLevel(figure: FigureLevels) {
    return figure.table?.object.visible ? figure.table : figure.detail;
}

function updateFigureDetail(figure: FigureLevels, zoom: number) {
    if (!figure.table) return false;
    const detail = figure.detail.object;
    const next = zoom >= (detail.visible ? DETAIL_EXIT_ZOOM : DETAIL_ENTER_ZOOM);
    if (next === detail.visible) return false;
    detail.visible = next;
    figure.table.object.visible = !next;
    return true;
}

export function resolveAttackSpritePose(
    spriteId: string,
    combat: SceneCombatMotion,
    combatProgress: number,
    combatSource: MapSceneSprite,
    combatTarget: MapSceneSprite,
) {
    const dx = combatTarget.x + combatTarget.width / 2 - (combatSource.x + combatSource.width / 2);
    const dy = combatTarget.y + combatTarget.height / 2 - (combatSource.y + combatSource.height / 2);
    const distance = Math.hypot(dx, dy) || 1;
    const ux = dx / distance;
    const uz = dy / distance;
    const hitStart = combat.projectile === 'bullet' ? .19 : combat.projectile ? .66 : .36;

    if (spriteId === combat.sourceId && combat.projectile === 'bullet') {
        const kick = Math.min(1, combatProgress / .09) * Math.max(0, 1 - combatProgress / .48) ** 2;
        return { offsetX: -ux * 13 * kick, offsetY: -uz * 13 * kick, elevation: kick * 3,
            tiltX: -uz * .19 * kick, tiltZ: ux * .19 * kick, hitFlash: false };
    }
    if (spriteId === combat.sourceId && !combat.projectile) {
        const reach = Math.min(Math.max(distance - 18, 28), Math.max(distance * 0.85, 58));
        let advance = 0;
        let elevation = 0;
        let tilt = 0;
        if (combatProgress < 0.16) {
            const windup = combatProgress / 0.16;
            const eased = windup * windup;
            advance = -0.22 * reach * eased;
            elevation = 3 * eased;
            tilt = -0.14 * eased;
        } else if (combatProgress < 0.42) {
            const strike = (combatProgress - 0.16) / 0.26;
            const eased = 1 - (1 - strike) * (1 - strike) * (1 - strike);
            advance = THREE.MathUtils.lerp(-0.22 * reach, reach, eased);
            elevation = 20 * Math.sin(Math.PI * strike);
            tilt = THREE.MathUtils.lerp(-0.14, 0.28, eased);
        } else {
            const recovery = (combatProgress - 0.42) / 0.58;
            const eased = recovery * recovery * (3 - 2 * recovery);
            advance = THREE.MathUtils.lerp(reach, 0, eased);
            elevation = 6 * Math.sin(Math.PI * (1 - eased)) * (1 - recovery);
            tilt = THREE.MathUtils.lerp(0.28, 0, eased);
        }
        return {
            offsetX: ux * advance,
            offsetY: uz * advance,
            elevation,
            tiltX: uz * tilt,
            tiltZ: -ux * tilt,
            hitFlash: combat.contact === 'source' && combatProgress >= hitStart && combatProgress < .64,
        };
    }

    if (spriteId === combat.targetId && combat.contact !== 'none' && combat.contact !== 'source' && combatProgress >= hitStart) {
        const hitT = Math.min(1, (combatProgress - hitStart) / (1 - hitStart));
        const recoil = Math.sin(Math.PI * Math.pow(hitT, 0.55)) * (1 - hitT * 0.35);
        return {
            offsetX: ux * 22 * recoil,
            offsetY: uz * 22 * recoil,
            elevation: 10 * Math.sin(Math.PI * Math.min(1, hitT * 1.35)),
            tiltX: -uz * 0.24 * recoil,
            tiltZ: ux * 0.24 * recoil,
            hitFlash: hitT < 0.45,
        };
    }

    return null;
}

export function createBetrayalThreeScene(
    renderer: THREE.WebGLRenderer,
    camera: THREE.OrthographicCamera,
    onStateChange: (status: 'ready' | 'error', models: FigureCounts) => void,
    onGirlTransferFrame?: () => void,
    onFigureError?: (id: string) => void,
    stage?: import('./manor/preparedStage').Stage,
    onDraw?: () => void,
) {
    const scene = stage?.scene ?? new THREE.Scene();
    const thresholds = createThresholds(scene);
    const banishment = createBanishment(scene);
    const impact = stage?.impact ?? createImpact(scene);
    let exits = new Set<string>();
    const nodes = new Map<string, SceneNode>();
    const outlines = createThreeRoomOutline(renderer);
    const pathGroup = new THREE.Group();
    scene.add(pathGroup);
    const pathMaterials = {
        move: new THREE.MeshBasicMaterial({ color: 0x83daae, transparent: true, opacity: .72, depthWrite: false }),
        attack: new THREE.MeshBasicMaterial({ color: 0xff826c, transparent: true, opacity: .88, depthWrite: false }),
    };
    let paths: readonly ScenePath[] | undefined;
    let highlights = new Map<string, SceneHighlight>();
    let hovered: string | undefined;
    let tooltipRoom: string | undefined;
    const textures = new Map<string, Promise<THREE.Texture>>();
    const models = new Map<string, Promise<FigureSources>>();
    const progressRing = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xede0ad, transparent: true, depthWrite: false }),
    );
    progressRing.visible = false;
    scene.add(progressRing);
    const projectile = new THREE.Mesh(
        new THREE.OctahedronGeometry(1),
        new THREE.MeshBasicMaterial({ color: 0xffefbe, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    projectile.visible = false;
    scene.add(projectile);
    const projectileTrail = new THREE.Mesh(
        new THREE.CylinderGeometry(2, 2, 1, 8),
        new THREE.MeshBasicMaterial({ color: 0xffb54b, transparent: true, opacity: .7, depthWrite: false }),
    );
    projectileTrail.visible = false;
    scene.add(projectileTrail);
    // 弩箭具有立体箭杆和箭头，方向始终朝向实际目标。
    const bolt = new THREE.Group();
    const boltShaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 30, 8), new THREE.MeshBasicMaterial({ color: 0xc8a168 }));
    const boltTip = new THREE.Mesh(new THREE.ConeGeometry(4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe8e2ce }));
    boltTip.position.y = 20;
    const boltFletching = new THREE.Mesh(new THREE.BoxGeometry(9, 6, 3), new THREE.MeshBasicMaterial({ color: 0xc5d2b7 }));
    boltFletching.position.y = -14;
    bolt.add(boltShaft, boltTip, boltFletching);
    bolt.visible = false;
    scene.add(bolt);
    const revealGlow = createRevealGlow();
    scene.add(revealGlow);
    const manor = stage?.manor ?? createManor(scene, renderer);
    const lighting = stage?.lighting ?? createManorRenderer(scene, camera, renderer, preparedRoomProbe());

    const textureLoader = new THREE.TextureLoader();
    let presentation: ScenePresentation | undefined;
    let disposed = false;
    let ready = false;
    let compilation: Promise<unknown> | undefined;
    let generation = 0;
    let animation = 0;
    let combatAnimation: { motion: SceneCombatMotion; startedAt?: number; loading?: boolean; failed?: boolean } | undefined;
    const combatQueue: SceneCombatMotion[] = [];
    let lastCombatId: string | undefined;
    let combatRevision: number | undefined;

    function loadTexture(urls: readonly string[]) {
        const key = urls.join('\n');
        const existing = textures.get(key);
        if (existing) return existing;
        const promise = (async () => {
            for (const url of urls) {
                try {
                    const texture = await textureLoader.loadAsync(url);
                    texture.colorSpace = THREE.SRGBColorSpace;
                    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
                    return texture;
                } catch {
                    // The game's runtime asset resolver supplies ordered format/CDN candidates.
                }
            }
            throw new Error(`Betrayal atlas unavailable: ${urls[0]}`);
        })();
        textures.set(key, promise);
        return promise;
    }

    function loadFigure(id: string) {
        const cached = models.get(id);
        if (cached) return cached;
        const promise = loadManorModel(id, () => disposed).then(result => ({ detail: result.scene, table: result.scenes.find(scene => scene.name === 'table') }));
        models.set(id, promise);
        // A transient failure must not poison future visits to the same floor.
        void promise.catch(() => {
            if (models.get(id) === promise) models.delete(id);
        });
        return promise;
    }

    // Keep the local lighting even when the optional fixture is unavailable.
    void loadFigure('manor-lamp').then(({ detail }) => {
        if (disposed) return;
        manor.installLamp(detail);
        renderSoon();
    }).catch(error => {
        if (import.meta.env.DEV && !disposed) console.warn('[Betrayal] Hall lantern unavailable', error);
    });

    function addNode(sprite: MapSceneSprite, asset: SceneFigureAsset | undefined, key: string, status?: RoomMark): SceneNode {
        const root = new THREE.Group();
        const caption = status && createMarkerCaption(status);
        // A new mark announces itself once. Revisit the room to inspect it later.
        let announcing = !!status;
        const hideAnnouncement = status && window.setTimeout(() => {
            announcing = false;
            renderSoon();
        }, 2100);
        const showCaption = () => !!status && tooltipRoom !== status.roomId && announcing;
        if (caption) root.add(caption.sprite);
        if (status?.kind === 'blessing' && caption) {
            const blessing = createBlessing(sprite.width);
            root.add(blessing.floor);
            caption.sprite.position.set(-sprite.width*.34, 16, sprite.width*.09);
            scene.add(root);
            return { key, root, hitSurface: blessing.floor, blessing, caption, showCaption, materials: [],
                artwork: Promise.resolve(), artworkReady: true, dispose() {
                    root.removeFromParent();
                    window.clearTimeout(hideAnnouncement);
                    caption.dispose();
                    blessing.dispose();
                } };
        }
        const ownedMeshes: Mesh[] = [];
        const ownedModelGeometries = new Set<THREE.BufferGeometry>();
        if (sprite.id.startsWith('marker:')) root.visible = false;
        const modelMaterials = new Map<THREE.Material, THREE.Material>();
        const monster = sprite.id.startsWith('monster:');
        const marker = sprite.id.startsWith('marker:');
        const entity = sprite.id.startsWith('player:') || monster || marker;
        const { width, height, border, frame } = sprite;
        const size = Math.min(width, height);
        const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
            const mesh = new THREE.Mesh(geometry, material);
            ownedMeshes.push(mesh);
            root.add(mesh);
            return mesh;
        };
        const addDisk = (diameter: number, y: number, color: number) => {
            const disk = addMesh(new THREE.CylinderGeometry(diameter / 2, diameter / 2, DISK_HEIGHT, 40),
                new THREE.MeshStandardMaterial({ color, roughness: .87 }));
            disk.position.y = y;
            return disk;
        };
        const baseDiameter = size * (monster ? .84 : .74);
        let tokenBase: Mesh | undefined;
        let modelBase: Mesh | undefined;
        let roomBody: Mesh | undefined;
        let monsterBaseTop: Mesh | undefined;
        if (entity) {
            tokenBase = addDisk(size, DISK_HEIGHT / 2 + 1, border?.color ?? 0xccb980);
            if (asset) {
                modelBase = addDisk(baseDiameter, DISK_HEIGHT / 2 + 1, border?.color ?? 0xccb980);
                modelBase.visible = false;
                if (monster) {
                    monsterBaseTop = addDisk(baseDiameter * .96, DISK_HEIGHT + .25, 0x322922);
                    monsterBaseTop.scale.y = .4;
                    monsterBaseTop.visible = false;
                }
            }
        } else {
            const board = addMesh(new THREE.BoxGeometry(width, TILE_DEPTH, height),
                new THREE.MeshStandardMaterial({ color: 0x40372d, roughness: 1 }));
            board.position.y = -TILE_DEPTH / 2;
            board.visible = false;
            roomBody = board;
        }
        const faceMaterial = new THREE.MeshBasicMaterial({
            color: entity ? 0x272521 : 0x514437,
            ...(marker ? { alphaTest: .18 } : {}),
        });
        const faceGeometry = entity ? createTokenFace(sprite, size) : new THREE.PlaneGeometry(width, height);
        const face = addMesh(faceGeometry.rotateX(-Math.PI / 2), faceMaterial);
        if (!marker) face.visible = false;
        const modelPlaceholder = (sprite.id.startsWith('player:') || monster)
            ? addMesh(new THREE.ConeGeometry(size * .2, size * .72, 6),
                new THREE.MeshStandardMaterial({ color: 0xb95a39, roughness: .8 }))
            : undefined;
        if (modelPlaceholder) modelPlaceholder.position.y = size * .36 + DISK_HEIGHT;
        face.position.y = entity ? DISK_HEIGHT + 1.05 : 0.1;
        const unknown = !entity && !presentation?.discoveredRoomIds.has(sprite.id);
        const rim = entity ? undefined : createRoomInteractionRim(unknown ? 65 : width, unknown ? 65 : height);
        if (rim) rim.position.y = 2;
        const sign = entity ? undefined : createSign(unknown ? undefined : presentation?.manor.rooms.find(room => room.id === sprite.id)?.name);
        if (sign) root.add(sign.sign);
        if (rim) root.add(rim);
        let alive = true;
        const node: SceneNode = {
            key, root, rim, sign, caption, showCaption, hitSurface: roomBody ?? modelPlaceholder ?? tokenBase ?? modelBase ?? face, modelBase, artworkReady: !entity,
            materials: ownedMeshes.map(mesh => materialState(mesh.material)),
            artwork: !entity || (marker && asset) ? Promise.resolve() : loadTexture(sprite.textureUrls).then(texture => {
                if (!alive) return;
                node.artworkReady = true;
                if (node.figure) return;
                if (frame) {
                    faceMaterial.map = texture.clone();
                    faceMaterial.map.repeat.set(frame.width, frame.height);
                    faceMaterial.map.offset.set(frame.x, 1 - frame.y - frame.height);
                } else {
                    faceMaterial.map = texture;
                }
                faceMaterial.color.set(0xffffff);
                faceMaterial.needsUpdate = true;
                renderSoon();
            }).catch(error => {
                if (marker) {
                    root.visible = node.artworkReady;
                    return;
                }
                node.artworkReady = true;
            }),
            dispose: () => {
                alive = false;
                if (frame) faceMaterial.map?.dispose();
                sign?.dispose();
                window.clearTimeout(hideAnnouncement);
                caption?.dispose();
                rim?.geometry.dispose();
                rim?.material.dispose();
                for (const mesh of ownedMeshes) {
                    mesh.geometry.dispose();
                    mesh.material.dispose();
                }
                modelMaterials.forEach(material => material.dispose());
                ownedModelGeometries.forEach(geometry => geometry.dispose());
                scene.remove(root);
            },
        };

        if (asset) void loadFigure(asset.id).then(source => {
            if (!alive) return;
            const isEssence = sprite.id.startsWith('marker:essence:');
            const bounds = new THREE.Box3().setFromObject(source.detail);
            const modelSize = bounds.getSize(new THREE.Vector3());
            const center = bounds.getCenter(new THREE.Vector3());
            const heightLimit = size * (monster ? 1.24 : isEssence ? 0.98 : 1.02);
            const widthLimit = size * (monster ? .88 : .72);
            const effectiveHeight = isEssence ? modelSize.y * .84 : modelSize.y;
            const scale = Math.min(heightLimit / effectiveHeight, widthLimit / Math.max(modelSize.x, modelSize.z));
            const figure = new THREE.Group();
            const cutoff = bounds.min.y + modelSize.y * .16;
            const anchor = new THREE.Vector3(center.x, isEssence ? cutoff : bounds.min.y, center.z);
            const createLevel = (original: THREE.Object3D): FigureLevel => {
                const model = original.clone();
                model.updateMatrixWorld(true);
                const meshes: Mesh[] = [];
                let triangles = 0;
                model.traverse(object => {
                    if (!(object instanceof THREE.Mesh)) return;
                    const mesh = object as Mesh;
                    meshes.push(mesh);
                    if (isEssence) {
                        // 现有角色模型自带实体底座；只从副本剔除底座，原棋子不变。
                        const geometry = mesh.geometry.clone();
                        const positions = geometry.getAttribute('position');
                        const index = geometry.index;
                        const count = index?.count ?? positions.count;
                        const keep: number[] = [];
                        const point = new THREE.Vector3();
                        for (let i = 0; i + 2 < count; i += 3) {
                            const triangle = [0, 1, 2].map(offset => index ? index.getX(i + offset) : i + offset);
                            if (triangle.some(vertex => point.fromBufferAttribute(positions, vertex).applyMatrix4(mesh.matrixWorld).y > cutoff)) keep.push(...triangle);
                        }
                        geometry.setIndex(keep);
                        mesh.geometry = geometry;
                        ownedModelGeometries.add(geometry);
                    }
                    let material = modelMaterials.get(mesh.material);
                    if (!material) {
                        material = mesh.material.clone();
                        if (sprite.id.startsWith('player:') || monster) lightMiniature(material);
                        if (status && material instanceof THREE.MeshStandardMaterial) {
                            // GLB miniatures were authored for a neutral studio light.
                            const oak: Record<string,number> = {stone:0x795034, oak:0x784321, timber:0x482817,
                                cloth:0x274344, paper:0xc8a675, dark:0x30201a};
                            if (status.kind === 'passage') material.color.set(oak[material.name] ?? 0x815433);
                            if (status.kind === 'obstacle') material.color.set(
                                material.name === 'stone' ? 0x8e7259 : material.name === 'dark' ? 0x514032 : 0x596041);
                            material.roughness = .93;
                        }
                        if (isEssence && material instanceof THREE.MeshStandardMaterial) {
                            material.map = null;
                            material.color.set(0xdff9ff);
                            material.emissive.set(0x52d6ff);
                            material.emissiveIntensity = 1.25;
                            material.transparent = true;
                            material.opacity = .92;
                            material.depthWrite = false;
                        }
                        if (sprite.id === 'marker:mummy-girl' && material instanceof THREE.MeshStandardMaterial && material.map) {
                            material.emissive.set(0xffffff);
                            material.emissiveMap = material.map;
                            material.emissiveIntensity = 0.65;
                        }
                        modelMaterials.set(mesh.material, material);
                        node.materials.push(materialState(material));
                    }
                    mesh.castShadow = false;
                    mesh.material = material;
                    triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
                });
                model.position.sub(anchor);
                if (sprite.id.startsWith('marker:discovery:')) model.scale.y *= 4;
                figure.add(model);
                return { object: model, meshes, triangles };
            };
            if (sprite.id.startsWith('marker:discovery:')) {
                // The card artwork is a surface on the existing layered GLB deck, not a billboard.
                void loadTexture(sprite.textureUrls).then(texture => {
                    if (!alive) return;
                    const geometry = new THREE.PlaneGeometry(modelSize.x * .88, modelSize.z * .88);
                    const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
                    const artwork = new THREE.Mesh(geometry, material);
                    artwork.rotation.x = -Math.PI / 2;
                    artwork.position.set(0, modelSize.y * 4 + .0002, 0);
                    figure.add(artwork);
                    ownedMeshes.push(artwork as Mesh);
                    renderSoon();
                }).catch(error => console.warn('Betrayal discovery artwork unavailable', sprite.id, error));
            }
            figure.scale.setScalar(scale);
            if (asset.mirrorX) figure.scale.x = -scale;
            figure.position.y = status ? 1 : DISK_HEIGHT + 1;
            if (status) {
                const shade = addMesh(new THREE.CircleGeometry(size * .42, 24).rotateX(-Math.PI / 2),
                    new THREE.MeshBasicMaterial({color:0x160c06,transparent:true,opacity:.38,depthWrite:false}));
                shade.position.y = 1.2;
                shade.scale.z = status.kind === 'passage' ? .53 : .78;
                if (status.kind === 'obstacle') {
                    figure.rotation.y = .46;
                    figure.scale.y *= .67;
                }
            }
            if (caption) caption.sprite.position.y = figure.position.y + modelSize.y * scale + 2;
            const detail = createLevel(source.detail);
            const table = source.table ? createLevel(source.table) : undefined;
            if (table) {
                detail.object.visible = camera.zoom >= DETAIL_ENTER_ZOOM;
                table.object.visible = !detail.object.visible;
            }
            node.figure = { detail, table };
            root.add(figure);
            if (isEssence) {
                const aura = addMesh(
                    new THREE.RingGeometry(size * .16, size * .24, 32).rotateX(-Math.PI / 2),
                    new THREE.MeshBasicMaterial({ color: 0x8cecff, transparent: true, opacity: .82, side: THREE.DoubleSide, depthWrite: false }),
                );
                aura.position.y = 2;
                const dx = sprite.x + width / 2;
                const dz = sprite.y + height / 2;
                const start = new THREE.Vector3(0, DISK_HEIGHT + 14, 0);
                const end = new THREE.Vector3(-dx, -ESSENCE_ELEVATION + DISK_HEIGHT + 14, -dz);
                const tetherSpan = end.clone().sub(start);
                const tetherLength = tetherSpan.length();
                if (tetherLength > 1) {
                    const tether = addMesh(
                        new THREE.CylinderGeometry(1.3, 2.2, tetherLength, 8),
                        new THREE.MeshBasicMaterial({ color: 0x7be5ff, transparent: true, opacity: .76, depthWrite: false }),
                    );
                    tether.position.copy(start).addScaledVector(tetherSpan, .5);
                    tether.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tetherSpan.normalize());
                }
            }
            if (marker) {
                node.artworkReady = true;
                root.visible = true;
            }
            if (modelBase) {
                modelBase.visible = sprite.id !== 'marker:mummy-sarcophagus' && !sprite.id.startsWith('marker:obstacle:') && !sprite.id.startsWith('marker:passage:') && !sprite.id.startsWith('marker:discovery:') && !sprite.id.startsWith('marker:research:') && !sprite.id.startsWith('marker:essence:');
                node.hitSurface = modelBase;
            }
            if (monsterBaseTop) monsterBaseTop.visible = true;
            if (tokenBase) tokenBase.visible = false;
            if (modelPlaceholder) modelPlaceholder.visible = false;
            face.visible = false;
            if (ready) reportReady();
            renderSoon();
        }).catch(error => {
            if (alive) {
                console.warn('Betrayal figure model unavailable', asset.id, error);
                if (!marker) onFigureError?.(sprite.id);
            }
        });
        if (!asset && modelPlaceholder) queueMicrotask(() => {
            if (alive) onFigureError?.(sprite.id);
        });
        scene.add(root);
        return node;
    }

    function reportReady() {
        const counts: FigureCounts = { explorers: 0, monsters: 0, detail: 0, triangles: 0 };
        for (const [id, node] of nodes) {
            if (!node.figure) continue;
            if (id.startsWith('monster:')) counts.monsters++;
            if (id.startsWith('player:')) counts.explorers++;
            const level = activeFigureLevel(node.figure);
            if (level === node.figure.detail) counts.detail++;
            counts.triangles += level.triangles;
        }
        onStateChange('ready', counts);
    }

    let girlMotion: { id: string; from: THREE.Vector3; tilt: number; startedAt: number } | undefined;
    let completedGirlTransferId: string | undefined;
    const transferEnd = new THREE.Vector3();

    function finishGirlTransfer(transfer: GirlMarkerTransfer) {
        if (completedGirlTransferId === transfer.id) return;
        completedGirlTransferId = transfer.id;
        transfer.onComplete(transfer.id);
    }

    function draw(now: number) {
        animation = 0;
        // Artwork completion schedules the first draw. Rendering the empty
        // table earlier blocks token decoding and compiles a second set of shaders.
        if (disposed || !presentation || !ready) return;
        const { sprites, discoveredRoomIds, girlTransfer, hauntFocusRoomId, interactionBlocked, onMotionComplete, onMotionPhase } = presentation;
        let moving = manor.prepare(camera, now, interactionBlocked || !ready);
        const incomingCombat = presentation.combatMotion;
        if (incomingCombat && incomingCombat.id !== lastCombatId) {
            delete renderer.domElement.dataset.lastImpactTarget;
            lastCombatId = incomingCombat.id;
            if (incomingCombat.kind === 'attack') combatQueue.push(incomingCombat);
        }
        if (ready && !combatAnimation && combatQueue.length) combatAnimation = { motion: combatQueue.shift()!, startedAt: now };
        const combat = combatAnimation?.motion;
        const combatProgress = combatAnimation?.startedAt !== undefined && combat?.durationMs
            ? Math.min(1, (now - combatAnimation.startedAt) / combat.durationMs) : 1;
        const combatSource = combat && sprites.find(sprite => sprite.id === combat.sourceId);
        const combatTarget = combat && sprites.find(sprite => sprite.id === combat.targetId);
        projectile.visible = false;
        projectileTrail.visible = false;
        bolt.visible = false;
        if (combat?.kind === 'attack' && combat.projectile && combatSource && combatTarget && combatProgress < .8) {
            const gun = combat.projectile === 'bullet';
            const t = gun ? Math.min(1, .12 + combatProgress * .88 / .19) : Math.max(0, (combatProgress - .1) / .7);
            projectile.position.set(
                THREE.MathUtils.lerp(combatSource.x + combatSource.width / 2, combatTarget.x + combatTarget.width / 2, t),
                35,
                THREE.MathUtils.lerp(combatSource.y + combatSource.height / 2, combatTarget.y + combatTarget.height / 2, t),
            );

            const sx = combatSource.x + combatSource.width / 2;
            const sz = combatSource.y + combatSource.height / 2;
            const dx = projectile.position.x - sx;
            const dz = projectile.position.z - sz;
            const distance = Math.hypot(dx, dz);
            const length = gun ? distance * .88 : Math.min(75, distance);
            if (length > 1) {
                const direction = new THREE.Vector3(dx / distance, 0, dz / distance);
                projectileTrail.position.copy(projectile.position).addScaledVector(direction, -length / 2);
                projectileTrail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
                projectileTrail.scale.set(1, length, 1);
                if (gun && combatProgress < .32) {
                    projectileTrail.visible = true;
                    projectileTrail.scale.set(.42, length, .42);
                    projectileTrail.material.opacity = .95 * Math.min(1, (.32 - combatProgress) / .15);
                    const flash = Math.max(0, 1 - combatProgress / .17);
                    projectile.visible = flash > 0;
                    projectile.position.set(sx, 35, sz).addScaledVector(direction, Math.min(23, distance));
                    projectile.quaternion.copy(projectileTrail.quaternion);
                    projectile.scale.set(8 * flash, 19 * flash, 8 * flash);
                    projectile.material.opacity = Math.sqrt(flash);
                }
                if (combat.projectile === 'bolt') {
                    bolt.position.copy(projectile.position);
                    bolt.quaternion.copy(projectileTrail.quaternion);
                    bolt.visible = true;
                }
            }
            moving = true;
        }
        let detailChanged = false;
        const afterDraw: (() => void)[] = [];
        const figureHighlights = new Map<THREE.Object3D, SceneHighlight>();
        progressRing.visible = false;
        revealGlow.visible = false;
        banishment.begin(presentation.manor.banishment?.id);
        impact.hide();
        let impactTarget: string | undefined;
        thresholds.draw(camera, highlights, hovered, interactionBlocked || !!combat || sprites.some(s => !!s.motion));
        let combatHitTargetFlash = false;
        if (combat?.kind === 'attack' && combatProgress < 1 && combatSource && combatTarget) {
            const hitStart = combat.projectile === 'bullet' ? .19 : combat.projectile ? .66 : .36;
            if (combatProgress >= hitStart) {
                const hitT = Math.min(1, (combatProgress - hitStart) / (1 - hitStart));
                const contact = combat.contact === 'source' ? combatSource : combatTarget;
                if (!presentation.manor.reduced && combat.contact !== 'none') {
                    const angle = Math.atan2(combatSource.y - combatTarget.y, combatTarget.x - combatSource.x);
                    impactTarget = contact.id;
                    const pose = resolveAttackSpritePose(contact.id, combat, hitStart, combatSource, combatTarget);
                    impact.show(contact.x + contact.width / 2 + (pose?.offsetX ?? 0),
                        contact.y + contact.height / 2 + (pose?.offsetY ?? 0),
                        angle + (contact === combatSource ? Math.PI : 0), contact.width, hitT);
                }
            }
        }
        for (const sprite of sprites) {
            const node = nodes.get(sprite.id);
            if (!node) continue;
            if (node.figure && updateFigureDetail(node.figure, camera.zoom)) detailChanged = true;
            let { x, y } = sprite;
            let elevation = 0;
            let scale = 1;
            let opacity = 1;
            let tiltX = 0;
            let tiltZ = 0;
            const motion = sprite.motion;
            if (ready && motion && (motion.kind !== 'reveal' || node.artworkReady) && node.motion?.id !== motion.id) {
                node.motion = { id: motion.id, startedAt: now, landingEmitted: false, settledEmitted: false };
            }
            if (motion && node.motion?.id === motion.id && !node.motion.settledEmitted) {
                const route = presentation.manor.stairs.get(sprite.id);
                const frame = resolveSpriteMotionFrame(now - node.motion.startedAt,
                    route && motion.durationMs > 0 ? { ...motion, durationMs: 1800 } : motion);
                const t = frame.progress;
                const eased = t * t * (3 - 2 * t);
                if (route) {
                    const target = new THREE.Vector3(x + sprite.width / 2, 0, y + sprite.height / 2);
                    manor.climb(route, t, target);
                    x = target.x - sprite.width / 2;
                    y = target.z - sprite.height / 2;
                    elevation = target.y;
                } else if (motion.kind === 'fade' && presentation.manor.drops?.has(sprite.id)) {
                    elevation = storey * (1 - t * t);
                    opacity = Math.min(1, t * 5);
                    tiltZ = Math.sin(t * Math.PI) * .32;
                } else if (motion.kind === 'fade') {
                    if (t < .5) ({ x, y } = motion.from);
                    opacity = Math.abs(Math.cos(Math.PI * t));
                } else if (motion.kind === 'hop') {
                    x = THREE.MathUtils.lerp(motion.from.x, x, eased);
                    y = THREE.MathUtils.lerp(motion.from.y, y, eased);
                    // Keep explorers close to the threshold as they cross the door sill.
                    if (sprite.id.startsWith('player:')) {
                        const stride = Math.sin(Math.PI * t * 3);
                        elevation = Math.abs(stride) * (motion.arcHeight ?? 16) * .18;
                        tiltZ = stride * .07;
                        tiltX = -.09 * Math.sin(Math.PI * t);
                    } else elevation = Math.sin(Math.PI * t) * (motion.arcHeight ?? 16) * 1.5;
                } else {
                    elevation = (1 - eased) * 30;
                    scale = THREE.MathUtils.lerp(motion.startScale ?? .96, 1, eased);
                    if (!frame.complete) {
                        revealGlow.position.set(x + sprite.width / 2, elevation + .18, y + sprite.height / 2);
                        revealGlow.scale.set(sprite.width * (1.6 + t * .8), 1, sprite.height * (1.6 + t * .8));
                        revealGlow.material.opacity = .65 * Math.sin(Math.PI * t);
                        revealGlow.visible = true;
                    }
                }
                if (frame.shouldRenderRipple) {
                    const radius = sprite.width * (.38 + frame.landingProgress * .23);
                    progressRing.scale.set(radius, 1, radius);
                    progressRing.position.set(x + sprite.width / 2, .6, y + sprite.height / 2);
                    progressRing.material.opacity = 1 - frame.landingProgress;
                    progressRing.visible = !frame.complete;
                }
                for (const phase of collectSpriteMotionPhases(frame, motion.kind, node.motion)) {
                    afterDraw.push(() => onMotionPhase?.(sprite.id, motion.id, phase));
                }
                if (frame.complete) afterDraw.push(() => onMotionComplete?.(sprite.id, motion.id));
                moving ||= !frame.complete;
            }
            combatHitTargetFlash = false;
            if (combat?.kind === 'attack' && combatProgress < 1 && combatSource && combatTarget) {
                const attackPose = resolveAttackSpritePose(sprite.id, combat, combatProgress, combatSource, combatTarget);
                if (attackPose) {
                    x += attackPose.offsetX;
                    y += attackPose.offsetY;
                    elevation += attackPose.elevation;
                    tiltX = attackPose.tiltX;
                    tiltZ = attackPose.tiltZ;
                    combatHitTargetFlash = attackPose.hitFlash;
                }
                moving = true;
            }
            node.root.position.set(x + sprite.width / 2, elevation, y + sprite.height / 2);
            node.root.rotation.set(tiltX, -(sprite.rotation ?? 0), tiltZ);
            manor.pose(sprite.id, node.root.position, Boolean(motion && presentation.manor.stairs.has(sprite.id)));
            // A tabletop close-up crops the miniature at the ankles. Cut it with the foreground wall.
            node.root.scale.setScalar(node.rim ? scale : scale * .72);
            if (sprite.id === presentation.manor.banishment?.target) {
                const progress = banishment.draw(node.root, now, sprite.width, presentation.manor.reduced);
                moving ||= progress < 1;
                const fade = THREE.MathUtils.smoothstep(progress, .14, .67);
                opacity *= 1 - fade;
                node.root.scale.multiplyScalar(1 - fade);
                node.root.position.y += sprite.width * .16 * Math.sin(Math.PI * fade);
            }
            for (const original of node.materials) {
                original.material.opacity = original.opacity * opacity;
                original.material.transparent = original.transparent || opacity < 1;
                original.material.depthWrite = original.depthWrite && opacity === 1;
            }
            const watched = sprite.id === presentation.manor.watchedFigure;
            const state = combatHitTargetFlash ? 'hostile' : highlights.get(sprite.id) ?? (watched ? 'selected' : undefined);
            const interaction = interactionBlocked ? undefined : sprite.id === hovered && state !== 'hostile'
                ? state === 'candidate' || state === 'selected' ? 'selected' : 'candidate'
                : state;
            if (node.rim) {
                const discovered = discoveredRoomIds.has(sprite.id);
                const focused = sprite.id === hauntFocusRoomId;
                paintRoomInteraction(node.rim, discovered ? (focused ? 'selected' : interaction) : undefined);
                const showName = focused || (presentation.manor.watchedFigure != null && sprite.id === presentation.manor.originId);
                const showRoomTitle = showName && !presentation.markers.some(m => m.mark?.roomId === sprite.id && nodes.get(m.sprite.id)?.showCaption?.());
                node.sign?.show(!interactionBlocked && showRoomTitle && tooltipRoom !== sprite.id,
                    !discovered && thresholds.has(sprite.id) ? undefined : interaction, camera.zoom, camera);
            }
            if (node.figure && interaction && opacity > .5) {
                for (const mesh of activeFigureLevel(node.figure).meshes) figureHighlights.set(mesh, interaction);
            }
        }
        for (const [id, nearby] of presentation.manor.neighbours) {
            const node = nodes.get(id);
            if (!node) continue;
            const { sprite, elevation } = nearby;
            node.root.position.set(sprite.x + sprite.width / 2, elevation, sprite.y + sprite.height / 2);
            manor.pose(id, node.root.position);
            node.root.scale.setScalar(.72);
            node.root.rotation.set(0, 0, 0);
        }
        if (!girlTransfer) girlMotion = undefined;
        let drewGirlTransfer = false;
        const obstacles = presentation.markers.some(marker => marker.mark)
            ? captionObstacles(renderer.domElement) : undefined;
        for (const marker of presentation.markers) {
            const node = nodes.get(marker.sprite.id);
            if (!node) continue;
            const owner = marker.ownerFigureId && nodes.get(marker.ownerFigureId);
            if (marker.sprite.id === 'marker:mummy-girl' && node.modelBase && node.artworkReady) {
                node.modelBase.visible = !owner && !girlTransfer;
            }
            if (marker.sprite.id.startsWith('marker:essence:')) {
                node.root.visible = Boolean(owner && node.artworkReady);
                if (!owner) continue;
            }
            const { x, y, width, height } = marker.sprite;
            const attachment = owner && marker.ownerFigureId ? resolveCarriedGirlMarker(marker.ownerFigureId) : null;
            const receiver = girlTransfer && nodes.get(girlTransfer.targetFigureId);
            if (girlTransfer && marker.sprite.id === 'marker:mummy-girl' && receiver && node.artworkReady) {
                if (girlMotion?.id !== girlTransfer.id) {
                    girlMotion = { id: girlTransfer.id, from: node.root.position.clone(), tilt: node.root.rotation.x, startedAt: now };
                }
                const destination = resolveCarriedGirlMarker(girlTransfer.targetFigureId);
                transferEnd.set(destination.x, destination.elevation, destination.z).add(receiver.root.position);
                const progress = girlTransfer.durationMs ? Math.min(1, (now - girlMotion.startedAt) / girlTransfer.durationMs) : 1;
                const eased = progress * progress * (3 - 2 * progress);
                node.root.position.lerpVectors(girlMotion.from, transferEnd, eased);
                node.root.position.y += 14 * Math.sin(Math.PI * eased);
                node.root.rotation.x = THREE.MathUtils.lerp(girlMotion.tilt, destination.tilt, eased);
                node.root.scale.setScalar(THREE.MathUtils.lerp(1, destination.size / width, eased));
                drewGirlTransfer = true;
                moving ||= progress < 1;
                if (progress === 1) afterDraw.push(() => finishGirlTransfer(girlTransfer));
            } else {
                node.root.position.set(x + width / 2, marker.sprite.id.startsWith('marker:essence:') ? ESSENCE_ELEVATION : attachment?.elevation ?? 0, y + height / 2);
                node.root.rotation.x = attachment?.tilt ?? 0;
                node.root.scale.setScalar(1);
                if (owner) node.root.position.add(owner.root.position);
            }
            if (node.caption) {
                node.caption.sprite.visible = !interactionBlocked && !!node.showCaption?.();
                if (node.caption.sprite.visible) node.caption.update(camera, node.root.position, obstacles);
            }
            if (node.blessing?.update(now, presentation.manor.reduced)) moving = true;
            const state = !interactionBlocked && (hovered === marker.sprite.id ? 'selected' : marker.highlight);
            if (node.artworkReady && state) {
                if (node.figure) {
                    for (const mesh of activeFigureLevel(node.figure).meshes) figureHighlights.set(mesh, state);
                } else {
                    for (const object of node.root.children) figureHighlights.set(object, state);
                }
            }
        }
        manor.syncShadows();
        const tiles = String(manor.tileCount());
        if (renderer.domElement.dataset.roomTiles !== tiles) renderer.domElement.dataset.roomTiles = tiles;
        lighting.render();
        outlines.render(scene, camera, figureHighlights);
        if (impactTarget && renderer.domElement.dataset.lastImpactTarget !== impactTarget) {
            renderer.domElement.dataset.lastImpactTarget = impactTarget;
        }
        onDraw?.();
        if (drewGirlTransfer) onGirlTransferFrame?.();
        if (girlTransfer && !drewGirlTransfer && ready) afterDraw.push(() => finishGirlTransfer(girlTransfer));
        if (ready && detailChanged) reportReady();
        if (combatAnimation && (combatAnimation.failed || (combatAnimation.startedAt !== undefined && combatProgress >= 1))) {
            const finished = combatAnimation.motion;
            combatAnimation = undefined;
            if (combatQueue.length) moving = true;
            afterDraw.push(() => finished.onPresentationComplete?.(finished.id));
        }
        afterDraw.forEach(callback => callback());
        if (moving && !presentation.manor.preparing) renderSoon();
    }

    function renderSoon() {
        if (!animation && !disposed) animation = requestAnimationFrame(draw);
    }

    function update(next: ScenePresentation) {
        if (combatRevision !== undefined && combatRevision !== next.combatRevision) {
            combatQueue.length = 0;
            combatAnimation = undefined;
            delete renderer.domElement.dataset.lastImpactTarget;
            lastCombatId = next.combatMotion?.id;
        }
        combatRevision = next.combatRevision;
        presentation = next;
        manor.update(next.manor);
        manor.syncTiles(loadTexture, renderSoon);
        thresholds.update(next.manor, exits);
        if (paths !== next.paths) {
            paths = next.paths;
            replacePaths(paths);
        }
        const currentGeneration = ++generation;
        const sprites = [...next.sprites, ...Array.from(next.manor.neighbours.values(), item => item.sprite), ...next.markers.map(marker => marker.sprite)];
        const ids = new Set(sprites.map(sprite => sprite.id));
        for (const [id, node] of nodes) {
            if (ids.has(id)) continue;
            node.dispose();
            nodes.delete(id);
        }
        for (const sprite of sprites) {
            const status = next.markers.find(item => item.sprite.id === sprite.id)?.mark;
            const model = status ? roomMarkModels[status.kind] : next.figures.get(sprite.id);
            const key = JSON.stringify([next.manor.rooms.find(room => room.id === sprite.id)?.name, next.discoveredRoomIds.has(sprite.id), sprite.textureUrls, sprite.frame, sprite.width, sprite.height, sprite.border, model, status]);
            const existing = nodes.get(sprite.id);
            if (existing?.key === key) continue;
            const previousGirlPosition = sprite.id === 'marker:mummy-girl' && existing
                ? existing.root.position.clone() : undefined;
            existing?.dispose();
            const nextNode = addNode(sprite, model, key, status);
            if (previousGirlPosition) nextNode.root.position.copy(previousGirlPosition);
            nodes.set(sprite.id, nextNode);
        }
        // During the film, build the first frame once with all figures. Do not redraw
        // a full shadow/AO pass for each model arriving in the background.
        if (next.manor.preparing && !compilation) {
            compilation = Promise.allSettled([...models.values()]).then(() => {
                if (!disposed) return lighting.compile();
            });
        }
        void Promise.all([compilation, ...Array.from(nodes.values(), node => node.artwork)]).then(() => {
            if (disposed || currentGeneration !== generation) return;
            ready = true;
            reportReady();
            renderSoon();
        }).catch(error => {
            if (disposed || currentGeneration !== generation) return;
            console.warn('Betrayal 3D board artwork unavailable', error);
            onStateChange('error', { explorers: 0, monsters: 0, detail: 0, triangles: 0 });
        });
        renderSoon();
    }

    function replacePaths(segments: readonly ScenePath[]) {
        for (const mesh of pathGroup.children as Mesh[]) mesh.geometry.dispose();
        pathGroup.clear();
        for (const { x1, y1, x2, y2, kind } of segments) {
            const length = Math.hypot(x2 - x1, y2 - y1);
            const line = new THREE.Mesh(new THREE.PlaneGeometry(length, kind === 'attack' ? 4 : 3).rotateX(-Math.PI / 2),
                pathMaterials[kind]);
            line.position.set((x1 + x2) / 2, .6, (y1 + y2) / 2);
            line.rotation.y = -Math.atan2(y2 - y1, x2 - x1);
            pathGroup.add(line);
        }
    }

    const raycaster = new THREE.Raycaster();
    function projectBounds(object: THREE.Object3D) {
        const box = new THREE.Box3().setFromObject(object);
        if (box.isEmpty()) return undefined;
        const point = new THREE.Vector3();
        const screen = new THREE.Box2();
        for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
                for (const z of [box.min.z, box.max.z]) {
                    point.set(x, y, z).project(camera);
                    screen.expandByPoint(new THREE.Vector2((point.x + 1) / 2, (1 - point.y) / 2));
                }
            }
        }
        // A world AABB corner can project far above the visible model in a tilted view.
        box.getCenter(point);
        point.y = box.max.y;
        point.project(camera);
        return { min: screen.min, max: screen.max, headY: (1 - point.y) / 2 };
    }

    function pickObject(ndc: THREE.Vector2, scope: 'all' | 'figure' | 'room' = 'all') {
        raycaster.setFromCamera(ndc, camera);
        let nearest = Infinity;
        let picked: string | undefined;
        for (const [id, node] of nodes) {
            if (!node.root.visible || node.root.scale.lengthSq() < .001) continue;
            if (scope === 'all' && id.startsWith('marker:') && node.artworkReady &&
                presentation?.markers.some(marker => marker.sprite.id === id && marker.selectable)) {
                const hit = raycaster.intersectObject(node.hitSurface, false)[0];
                if (hit && hit.distance < nearest) {
                    nearest = hit.distance;
                    picked = id;
                }
                continue;
            }
            if (presentation?.manor.neighbours.has(id)) continue;
            const isFigure = id.startsWith('player:') || id.startsWith('monster:');
            if (isFigure ? scope === 'room' : scope === 'figure' || !node.rim) continue;
            const targets = node.figure ? [activeFigureLevel(node.figure).object, node.hitSurface] : [node.hitSurface];
            const hit = raycaster.intersectObjects(targets, Boolean(node.figure))[0];
            if (!hit || hit.distance >= nearest) continue;
            nearest = hit.distance;
            picked = id;
        }
        if (scope === 'all' && (!picked || nodes.get(picked)?.rim)) return thresholds.pick(raycaster) ?? picked;
        return picked;
    }

    return {
        update, renderSoon, pickObject,
        completePendingGirlTransfer() {
            if (presentation?.girlTransfer) finishGirlTransfer(presentation.girlTransfer);
        },
        setHighlights(next: Map<string, SceneHighlight>, destinations = new Set<string>()) {
            exits = destinations;
            if (presentation) thresholds.update(presentation.manor, exits);
            highlights = next;
            renderSoon();
        },
        pickMarkRoom(ndc?: THREE.Vector2) {
            let roomId: string | undefined;
            if (ndc && presentation) {
                raycaster.setFromCamera(ndc, camera);
                for (const {sprite,mark} of presentation.markers) {
                    if (!mark) continue;
                    const node = nodes.get(sprite.id);
                    if (!node?.artworkReady) continue;
                    const model = node.figure ? activeFigureLevel(node.figure).object : node.hitSurface;
                    if (raycaster.intersectObject(model,true).length || raycaster.intersectObject(node.hitSurface,false).length) {
                        roomId = mark.roomId;
                        break;
                    }
                }
            }
            return roomId;
        },
        setTooltipRoom(id?: string) {
            if (id === tooltipRoom) return;
            tooltipRoom = id;
            renderSoon();
        },
        getRoomBounds(id: string) {
            const room = nodes.get(id);
            return room?.rim ? projectBounds(room.hitSurface) : undefined;
        },
        setHovered(id: string | undefined) {
            if (id === hovered) return;
            hovered = id;
            renderSoon();
        },
        hasFigure(id: string) { return (id.startsWith('player:') || id.startsWith('monster:')) && nodes.has(id); },
        getMarkerScreenBounds(id: string) {
            const node = nodes.get(id);
            return node?.artworkReady ? projectBounds(node.figure ? activeFigureLevel(node.figure).object : node.hitSurface) : undefined;
        },
        getFigureScreenBounds(id: string) {
            const node = nodes.get(id);
            return node ? projectBounds(node.figure ? activeFigureLevel(node.figure).object : node.hitSurface) : undefined;
        },
        getFigureHitPoint(id: string) {
            const node = nodes.get(id);
            if (!node) return undefined;
            const model = node.figure ? activeFigureLevel(node.figure).object : node.hitSurface;
            const bounds = new THREE.Box3().setFromObject(model);
            const point = bounds.getCenter(new THREE.Vector3());
            for (const fraction of [.65, .48, .8, .33, .18]) {
                point.y = THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, fraction);
                const projected = point.clone().project(camera);
                if (pickObject(new THREE.Vector2(projected.x, projected.y), 'figure') === id) return projected;
            }
            return undefined;
        },
        getRoomHitPoint(id: string) {
            const door = thresholds.project(id, camera);
            if (door && pickObject(new THREE.Vector2(door.x, door.y)) === id) return door;
            const node = nodes.get(id);
            if (!node?.rim) return undefined;
            const bounds = new THREE.Box3().setFromObject(node.hitSurface);
            const point = bounds.getCenter(new THREE.Vector3());
            for (const x of [.5, .25, .75, .1, .9]) {
                for (const z of [.5, .25, .75, .1, .9]) {
                    point.x = THREE.MathUtils.lerp(bounds.min.x, bounds.max.x, x);
                    point.z = THREE.MathUtils.lerp(bounds.min.z, bounds.max.z, z);
                    const projected = point.clone().project(camera);
                    if (pickObject(new THREE.Vector2(projected.x, projected.y)) === id) return projected;
                }
            }
            return undefined;
        },
        dispose() {
            disposed = true;
            thresholds.dispose();
            banishment.dispose();
            impact.dispose();
            lighting.dispose();
            manor.dispose();
            cancelAnimationFrame(animation);
            nodes.forEach(node => node.dispose());
            textures.forEach(promise => void promise.then(texture => texture.dispose()).catch(() => {}));
            models.forEach(promise => void promise.then(disposeFigures).catch(() => {}));
            progressRing.geometry.dispose();
            progressRing.material.dispose();
            projectile.geometry.dispose();
            projectile.material.dispose();
            projectileTrail.geometry.dispose();
            projectileTrail.material.dispose();
            for (const part of [boltShaft, boltTip, boltFletching]) {
                part.geometry.dispose();
                part.material.dispose();
            }
            revealGlow.geometry.dispose();
            revealGlow.material.map?.dispose();
            revealGlow.material.dispose();
            replacePaths([]);
            Object.values(pathMaterials).forEach(material => material.dispose());
            outlines.dispose();
        },
    };
}
