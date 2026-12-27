import type DiceBoxModule from '@3d-dice/dice-box-threejs';
import { registerDiceCanvas, unregisterDiceCanvas } from './canvasCapture';
import {
    AdditiveBlending,
    BackSide,
    Color,
    LinearFilter,
    LinearMipmapLinearFilter,
    Quaternion,
    SRGBColorSpace,
    ShaderMaterial,
    Vector3,
} from 'three';
import type { DiceBoxConfig, DiceBoxDie, DiceBoxMaterialInstance } from '@3d-dice/dice-box-threejs';

import type {
    DicePhysicsHighlightState,
    DicePhysicsHighlightVariant,
    DicePhysicsMotionSnapshot,
    DicePhysicsProjectedLayout,
    DicePhysicsRendererMode,
    DicePhysicsState,
} from '../dice-physics/types';

export type DiceBoxProjectedLayout = DicePhysicsProjectedLayout;
export type DiceBoxMotionSnapshot = DicePhysicsMotionSnapshot;
export type DiceBoxDieType = 'd6' | 'd8' | 'd10' | 'd12';

export type DiceBoxMaterial = NonNullable<DiceBoxConfig['theme_material']>;
export type DiceBoxCustomColorset = NonNullable<DiceBoxConfig['theme_customColorset']>;

export interface DiceBoxStyleProfile {
    id: string;
    surface?: string;
    colorset?: string;
    customColorset?: DiceBoxCustomColorset | null;
    texture?: string;
    material?: DiceBoxMaterial;
    soundMaterial?: string;
    colorSpotlight?: number;
    shadows?: boolean;
    gravityMultiplier?: number;
    lightIntensity?: number;
    baseScale?: number;
    cameraZoom?: number;
    strength?: number;
    iterationLimit?: number;
    projectedLayoutMargin?: number;
    projectedLayoutMinGap?: number;
    optimizeSettledFaceReadability?: boolean;
    rigidTray?: boolean;
    /** 可选的入场横向距离，单位为骰子尺寸；未设置时保持原有表现。 */
    throwTravelDiceSizes?: number;
    /** 可选的衰减弹跳高度，单位为骰子尺寸；不影响权威骰值。 */
    throwBounceDiceSizes?: number;
}

export interface DiceBoxDieSkin {
    id: string;
    faceCanvases: Record<number, HTMLCanvasElement>;
    topFaceCanvas?: HTMLCanvasElement;
    edgeCanvas?: HTMLCanvasElement;
    faceImages?: Record<number, HTMLImageElement | HTMLCanvasElement>;
    faceLabels?: Record<number, string>;
    readableFaceValue?: number;
    preferPresetMaterials?: boolean;
}

export interface DiceBoxEngineConfig {
    dieType?: DiceBoxDieType;
    styleProfile?: DiceBoxStyleProfile;
    rendererMode?: DicePhysicsRendererMode;
    canvasTestId?: string;
    /**
     * @deprecated Use styleProfile.customColorset. Kept temporarily so callers can
     * be migrated without coupling game UI to third-party option names.
     */
    themeCustomColorset?: DiceBoxConfig['theme_customColorset'];
}

type DiceBoxThrowVector = {
    index?: number;
    type?: string;
    pos?: DiceBoxVectorLike;
    velocity?: DiceBoxVectorLike;
    angle?: DiceBoxVectorLike;
    axis?: {
        x: number;
        y: number;
        z: number;
        a: number;
    };
};

type DiceBoxInternalNotationVector = {
    vectors?: DiceBoxThrowVector[];
    result?: number[];
};

type DiceBoxInternalRuntime = InstanceType<typeof DiceBoxModule> & {
    strength?: number;
    iterationLimit?: number;
    iteration?: number;
    last_time?: number;
    notationVectors?: DiceBoxInternalNotationVector | null;
    rolling?: boolean;
    running?: number | boolean;
    startClickThrow?: (notation: string) => DiceBoxInternalNotationVector | null;
    spawnDice?: (vector: DiceBoxThrowVector, die?: DiceBoxDie) => void;
    simulateThrow?: () => void;
    animateThrow?: (running: number | boolean, callback?: () => void) => void;
    getDiceResults?: () => unknown;
    onRollComplete?: (result: unknown) => void;
    steps?: number;
};

type DiceBoxRollCompleteResult = {
    notation: string;
    sets: Array<{
        num: number;
        type: string;
        sides: number;
        rolls: Array<{
            type: string;
            sides: number;
            id: number;
            value: number;
            label: string;
            reason: string;
        }>;
        total: number;
    }>;
    modifier: number;
    total: number;
};

type DiceBoxRendererLike = InstanceType<typeof DiceBoxModule>['renderer'] & {
    clear?: () => void;
    getClearAlpha?: () => number;
    getContext?: () => WebGLRenderingContext | WebGL2RenderingContext | null;
    getContextAttributes?: () => WebGLContextAttributes | null;
    getRenderTarget?: () => unknown;
    info?: unknown;
    outputColorSpace?: unknown;
    physicallyCorrectLights?: boolean;
    toneMapping?: unknown;
};

type DiceBoxVectorLike = {
    x: number;
    y: number;
    z: number;
    set?: (x: number, y: number, z: number) => void;
};

type DiceBoxQuaternionLike = {
    x: number;
    y: number;
    z: number;
    w: number;
    copy?: (quaternion: DiceBoxQuaternionLike) => void;
    set?: (x: number, y: number, z: number, w: number) => void;
};

type DiceBoxQuaternionSnapshot = {
    x: number;
    y: number;
    z: number;
    w: number;
};

type DiceBoxBodyLike = {
    position?: DiceBoxVectorLike;
    quaternion?: DiceBoxQuaternionLike;
    velocity?: DiceBoxVectorLike;
    angularVelocity?: DiceBoxVectorLike;
    type?: number;
    mass?: number;
    updateMassProperties?: () => void;
    wakeUp?: () => void;
    sleep?: () => void;
    aabbNeedsUpdate?: boolean;
};

type DiceBoxDieWithBody = DiceBoxDie & {
    body?: DiceBoxBodyLike;
};

type DiceBoxSurfaceObject = {
    type?: string;
    name?: string;
    isMesh?: boolean;
    visible?: boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
    material?: DiceBoxMaterialInstance | DiceBoxMaterialInstance[];
    traverse?: (visitor: (object: DiceBoxSurfaceObject) => void) => void;
};

type DiceBoxHighlightMaterial = ShaderMaterial & {
    onBuild: () => void;
    uniforms: {
        uColor: { value: Color };
        uOpacity: { value: number };
        uIntensity: { value: number };
        uOutlineOffset: { value: number };
    };
};

type DiceBoxHighlightMesh = DiceBoxSurfaceObject & {
    clone: (recursive?: boolean) => DiceBoxHighlightMesh;
    position: DiceBoxVectorLike & { set: (x: number, y: number, z: number) => void };
    quaternion: DiceBoxQuaternionLike & { set: (x: number, y: number, z: number, w: number) => void };
    rotation: DiceBoxVectorLike & { set: (x: number, y: number, z: number) => void };
    scale: DiceBoxVectorLike & { set: (x: number, y: number, z: number) => void };
    renderOrder: number;
    frustumCulled?: boolean;
    updateMatrixWorld: (force?: boolean) => void;
    material: DiceBoxHighlightMaterial;
};

type DiceBoxDieTransformSnapshot = {
    position: { x: number; y: number; z: number };
    quaternion: { x: number; y: number; z: number; w: number };
    bodyType?: number;
    bodyMass?: number;
};

type DiceBoxDieResultEntry = {
    value: number;
    label: string;
    reason: string;
    ignore?: boolean;
};

type DiceBoxDieWithMutableResult = DiceBoxDie & {
    result?: DiceBoxDieResultEntry[];
    setLastValue?: (value: DiceBoxDieResultEntry) => void;
};

type DiceBoxVisibleRollSnapshot = {
    die: DiceBoxDieWithBody;
    startPosition: { x: number; y: number; z: number };
    startQuaternion: DiceBoxQuaternionSnapshot;
    end: DiceBoxDieTransformSnapshot;
    order: number;
};

type DiceBoxWorldBounds = {
    width: number;
    height: number;
};

type DiceBoxProjectedPoint = {
    x: number;
    y: number;
};

type DiceBoxProjectedOrientedBounds = {
    x: number;
    y: number;
    width: number;
    height: number;
    rotateZ: number;
};

type DiceBoxProjectedFaceOutline = {
    x: number;
    y: number;
    width: number;
    height: number;
    points: DiceBoxProjectedPoint[];
};

type DiceBoxHighlightShell = {
    dieId: number;
    dieIndex: number;
    sourceDie: DiceBoxDie;
    variant: DicePhysicsHighlightVariant;
    mesh: DiceBoxHighlightMesh;
    material: DiceBoxHighlightMaterial;
    scale: number;
    opacity: number;
    color: DiceBoxColorRepresentation;
};

type DiceBoxColorRepresentation = number | string;

const DICE_HIGHLIGHT_RENDERER = 'threejs-backside-shader-shell';
const DEFAULT_DICE_HIGHLIGHT_COLORS: Record<DicePhysicsHighlightVariant, number> = {
    candidate: 0x00e7ff,
    selected: 0xff2dfb,
};
const DEFAULT_DICE_HIGHLIGHT_SCALE: Record<DicePhysicsHighlightVariant, number> = {
    candidate: 1.075,
    selected: 1.095,
};
const DEFAULT_DICE_HIGHLIGHT_OPACITY: Record<DicePhysicsHighlightVariant, number> = {
    candidate: 1,
    selected: 1,
};
const DEFAULT_DICE_HIGHLIGHT_INTENSITY: Record<DicePhysicsHighlightVariant, number> = {
    candidate: 1.1,
    selected: 1.55,
};
const DEFAULT_DICE_HIGHLIGHT_OUTLINE_OFFSET: Record<DicePhysicsHighlightVariant, number> = {
    candidate: 0.014,
    selected: 0.028,
};
const DICE_HIGHLIGHT_VERTEX_SHADER = `
uniform float uOutlineOffset;

void main() {
    vec3 expandedPosition = position + normalize(normal) * uOutlineOffset;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(expandedPosition, 1.0);
}
`;
const DICE_HIGHLIGHT_FRAGMENT_SHADER = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uIntensity;

void main() {
    gl_FragColor = vec4(min(uColor * uIntensity, vec3(1.0)), uOpacity);
}
`;

const DEFAULT_DICE_BOX_STYLE_PROFILE: DiceBoxStyleProfile = {
    id: 'default-green-felt',
    surface: 'green-felt',
    colorset: 'white',
    texture: '',
    material: 'plastic',
    soundMaterial: 'plastic',
    colorSpotlight: 0xefdfd5,
    shadows: true,
    gravityMultiplier: 400,
    lightIntensity: 0.7,
    baseScale: 90,
    strength: 0.92,
    iterationLimit: 1000,
};

function usesTransparentVirtualSurface(styleProfile: DiceBoxStyleProfile): boolean {
    return styleProfile.surface === 'transparent' || styleProfile.surface === 'transparent-virtual';
}

function normalizeProjectedAngle(angle: number): number {
    let normalized = angle;
    while (normalized <= -Math.PI / 2) normalized += Math.PI;
    while (normalized > Math.PI / 2) normalized -= Math.PI;
    return normalized;
}

function computeProjectedOrientedBounds(
    points: DiceBoxProjectedPoint[],
): DiceBoxProjectedOrientedBounds | null {
    if (points.length < 2) return null;

    const candidateAngles = new Set<string>(['0.000000']);
    for (let leftIndex = 0; leftIndex < points.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < points.length; rightIndex += 1) {
            const left = points[leftIndex];
            const right = points[rightIndex];
            const dx = right.x - left.x;
            const dy = right.y - left.y;
            if (Math.hypot(dx, dy) < 0.5) continue;
            candidateAngles.add(normalizeProjectedAngle(Math.atan2(dy, dx)).toFixed(6));
        }
    }

    let best:
        | (DiceBoxProjectedOrientedBounds & {
              area: number;
          })
        | null = null;
    for (const angleKey of candidateAngles) {
        const rotateZ = Number(angleKey);
        if (!Number.isFinite(rotateZ)) continue;
        const cos = Math.cos(rotateZ);
        const sin = Math.sin(rotateZ);
        let minU = Number.POSITIVE_INFINITY;
        let maxU = Number.NEGATIVE_INFINITY;
        let minV = Number.POSITIVE_INFINITY;
        let maxV = Number.NEGATIVE_INFINITY;
        for (const point of points) {
            const u = point.x * cos + point.y * sin;
            const v = -point.x * sin + point.y * cos;
            minU = Math.min(minU, u);
            maxU = Math.max(maxU, u);
            minV = Math.min(minV, v);
            maxV = Math.max(maxV, v);
        }
        const width = Math.max(1, maxU - minU);
        const height = Math.max(1, maxV - minV);
        const area = width * height;
        if (!Number.isFinite(area)) continue;
        if (best && area >= best.area - 0.01) continue;

        const centerU = (minU + maxU) / 2;
        const centerV = (minV + maxV) / 2;
        best = {
            area,
            x: centerU * cos - centerV * sin,
            y: centerU * sin + centerV * cos,
            width,
            height,
            rotateZ,
        };
    }

    return best;
}

function computeProjectedFaceOutline(
    bounds: { min: Vector3; max: Vector3 },
    matrixWorld: DiceBoxDie['matrixWorld'],
    camera: unknown,
    canvas: HTMLCanvasElement,
    projectLocalPoint: (x: number, y: number, z: number) => DiceBoxProjectedPoint,
): DiceBoxProjectedFaceOutline | null {
    const { min, max } = bounds;
    const cameraWorldPosition = new Vector3();
    const getCameraWorldPosition = (camera as {
        getWorldPosition?: (target: Vector3) => Vector3;
        position?: Vector3;
    }).getWorldPosition;
    if (typeof getCameraWorldPosition === 'function') {
        getCameraWorldPosition.call(camera, cameraWorldPosition);
    } else {
        const position = (camera as { position?: Vector3 }).position;
        if (!position) return null;
        cameraWorldPosition.copy(position);
    }

    type FaceCandidate = {
        normal: [number, number, number];
        corners: Array<[number, number, number]>;
    };

    const faces: FaceCandidate[] = [
        {
            normal: [1, 0, 0],
            corners: [
                [max.x, min.y, min.z],
                [max.x, max.y, min.z],
                [max.x, max.y, max.z],
                [max.x, min.y, max.z],
            ],
        },
        {
            normal: [-1, 0, 0],
            corners: [
                [min.x, min.y, max.z],
                [min.x, max.y, max.z],
                [min.x, max.y, min.z],
                [min.x, min.y, min.z],
            ],
        },
        {
            normal: [0, 1, 0],
            corners: [
                [min.x, max.y, min.z],
                [min.x, max.y, max.z],
                [max.x, max.y, max.z],
                [max.x, max.y, min.z],
            ],
        },
        {
            normal: [0, -1, 0],
            corners: [
                [min.x, min.y, max.z],
                [min.x, min.y, min.z],
                [max.x, min.y, min.z],
                [max.x, min.y, max.z],
            ],
        },
        {
            normal: [0, 0, 1],
            corners: [
                [min.x, min.y, max.z],
                [max.x, min.y, max.z],
                [max.x, max.y, max.z],
                [min.x, max.y, max.z],
            ],
        },
        {
            normal: [0, 0, -1],
            corners: [
                [max.x, min.y, min.z],
                [min.x, min.y, min.z],
                [min.x, max.y, min.z],
                [max.x, max.y, min.z],
            ],
        },
    ];

    let best:
        | {
              face: FaceCandidate;
              score: number;
          }
        | null = null;
    for (const face of faces) {
        const faceCenter = new Vector3();
        for (const [x, y, z] of face.corners) {
            faceCenter.x += x;
            faceCenter.y += y;
            faceCenter.z += z;
        }
        faceCenter.multiplyScalar(1 / face.corners.length);
        faceCenter.applyMatrix4(matrixWorld);
        const worldNormal = new Vector3(...face.normal).transformDirection(matrixWorld);
        const toCamera = cameraWorldPosition.clone().sub(faceCenter);
        if (toCamera.lengthSq() <= 0.000001) continue;
        toCamera.normalize();
        const score = worldNormal.dot(toCamera);
        if (!Number.isFinite(score)) continue;
        if (!best || score > best.score) {
            best = { face, score };
        }
    }

    if (!best || best.score <= 0.02) return null;

    const points = best.face.corners.map(([x, y, z]) => projectLocalPoint(x, y, z));
    if (
        points.some(
            (point) =>
                !Number.isFinite(point.x) ||
                !Number.isFinite(point.y) ||
                point.x < -canvas.clientWidth ||
                point.x > canvas.clientWidth * 2 ||
                point.y < -canvas.clientHeight ||
                point.y > canvas.clientHeight * 2,
        )
    ) {
        return null;
    }

    const minX = Math.min(...points.map((point) => point.x));
    const maxX = Math.max(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    const maxY = Math.max(...points.map((point) => point.y));
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    return {
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        width,
        height,
        points,
    };
}

function resolveThemeSurface(styleProfile: DiceBoxStyleProfile): string {
    return usesTransparentVirtualSurface(styleProfile)
        ? DEFAULT_DICE_BOX_STYLE_PROFILE.surface ?? 'green-felt'
        : styleProfile.surface ?? DEFAULT_DICE_BOX_STYLE_PROFILE.surface ?? 'green-felt';
}

let nextContainerId = 0;
let diceBoxModulePromise: Promise<typeof DiceBoxModule> | null = null;
const WEBGL_INFO_LOG_NULL_GUARD = Symbol.for('boardgame:dice-box-threejs:webgl-info-log-null-guard');

type WebGlInfoLogContext = {
    getShaderInfoLog?: (shader: WebGLShader) => string | null;
    getProgramInfoLog?: (program: WebGLProgram) => string | null;
    [WEBGL_INFO_LOG_NULL_GUARD]?: true;
};

type WebGlContextConstructor = {
    prototype?: WebGlInfoLogContext;
};

function patchWebGlInfoLogPrototype(contextConstructor?: WebGlContextConstructor): void {
    const prototype = contextConstructor?.prototype;
    if (!prototype || prototype[WEBGL_INFO_LOG_NULL_GUARD]) return;

    const originalGetShaderInfoLog = prototype.getShaderInfoLog;
    if (typeof originalGetShaderInfoLog === 'function') {
        prototype.getShaderInfoLog = function getShaderInfoLog(shader: WebGLShader): string {
            return originalGetShaderInfoLog.call(this, shader) ?? '';
        };
    }

    const originalGetProgramInfoLog = prototype.getProgramInfoLog;
    if (typeof originalGetProgramInfoLog === 'function') {
        prototype.getProgramInfoLog = function getProgramInfoLog(program: WebGLProgram): string {
            return originalGetProgramInfoLog.call(this, program) ?? '';
        };
    }

    Object.defineProperty(prototype, WEBGL_INFO_LOG_NULL_GUARD, {
        configurable: true,
        value: true,
    });
}

export function installWebGlInfoLogNullGuard(): void {
    const host = globalThis as typeof globalThis & {
        WebGLRenderingContext?: WebGlContextConstructor;
        WebGL2RenderingContext?: WebGlContextConstructor;
    };
    patchWebGlInfoLogPrototype(host.WebGLRenderingContext);
    patchWebGlInfoLogPrototype(host.WebGL2RenderingContext);
}

async function loadDiceBoxModule(): Promise<typeof DiceBoxModule> {
    if (!diceBoxModulePromise) {
        diceBoxModulePromise = import('@3d-dice/dice-box-threejs').then((module) => module.default);
    }
    return diceBoxModulePromise;
}

function createNotation(values: number[], dieType: DiceBoxDieType): string {
    if (values.length === 0) return `0${dieType}`;
    return `${values.length}${dieType}@${values.join(',')}`;
}

function createControlledRollCompleteResult(values: number[], dieType: DiceBoxDieType): DiceBoxRollCompleteResult {
    const sides = Number(dieType.slice(1));
    const rolls = values.map((value, index) => ({
        type: dieType,
        sides,
        id: index,
        value,
        label: String(value),
        reason: 'forced',
    }));
    const total = values.reduce((sum, value) => sum + value, 0);
    return {
        notation: createNotation(values, dieType),
        sets: [{
            num: values.length,
            type: dieType,
            sides,
            rolls,
            total,
        }],
        modifier: 0,
        total,
    };
}

function clampNumber(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.max(min, Math.min(max, value));
}

function resolveFiniteNumber(value: number | undefined, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readDieValue(die: DiceBoxDie | undefined): number | null {
    const value = die?.getLastValue?.().value;
    return typeof value === 'number' ? value : null;
}

function ensureDieHasReadableValue(die: DiceBoxDie): number | null {
    const currentValue = readDieValue(die);
    if (currentValue !== null) {
        return currentValue;
    }
    try {
        die.storeRolledValue?.('restore-seed');
    } catch {
        return null;
    }
    return readDieValue(die);
}

function forceDieLastValue(die: DiceBoxDie, value: number, reason = 'forced'): void {
    const normalizedValue = Number(value);
    if (!Number.isFinite(normalizedValue)) return;
    const forcedValue: DiceBoxDieResultEntry = {
        value: normalizedValue,
        label: String(normalizedValue),
        reason,
    };
    const mutableDie = die as DiceBoxDieWithMutableResult;
    if (Array.isArray(mutableDie.result)) {
        if (mutableDie.result.length > 0) {
            mutableDie.result[mutableDie.result.length - 1] = forcedValue;
        } else {
            mutableDie.result.push(forcedValue);
        }
    } else {
        mutableDie.result = [forcedValue];
    }
    try {
        mutableDie.setLastValue?.(forcedValue);
    } catch {
        // Some dice-box builds expose result directly but reject setLastValue.
    }
}

function createQuaternionFromEulerXYZ(x: number, y: number, z: number): DiceBoxQuaternionSnapshot {
    const c1 = Math.cos(x / 2);
    const c2 = Math.cos(y / 2);
    const c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2);
    const s2 = Math.sin(y / 2);
    const s3 = Math.sin(z / 2);

    return {
        x: s1 * c2 * c3 + c1 * s2 * s3,
        y: c1 * s2 * c3 - s1 * c2 * s3,
        z: c1 * c2 * s3 + s1 * s2 * c3,
        w: c1 * c2 * c3 - s1 * s2 * s3,
    };
}

export class DiceBoxThreeEngine {
    private readonly box: InstanceType<typeof DiceBoxModule>;
    private readonly container: HTMLElement;
    private readonly styleProfile: DiceBoxStyleProfile;
    private readonly dieType: DiceBoxDieType;
    private readonly debugCanvasTestId?: string;
    private debugSnapshotReader: (() => unknown) | null = null;
    private dieSkins: Array<DiceBoxDieSkin | null> = [];
    private activePresetSkinId: string | null = null;
    private worldBounds: DiceBoxWorldBounds = { width: 0, height: 0 };
    private transparentSurfaceHiddenObjects: string[] = [];
    private diceHighlights: DicePhysicsHighlightState[] = [];
    private diceHighlightShells = new Map<number, DiceBoxHighlightShell>();
    private trayGeneration = 0;
    private rigidLanded = false;
    private debugAnimationStage = 'idle';
    private debugAnimationStageAt = 0;

    private constructor(
        box: InstanceType<typeof DiceBoxModule>,
        container: HTMLElement,
        styleProfile: DiceBoxStyleProfile,
        dieType: DiceBoxDieType,
        debugCanvasTestId?: string,
    ) {
        this.box = box;
        this.container = container;
        this.styleProfile = styleProfile;
        this.dieType = dieType;
        this.debugCanvasTestId = debugCanvasTestId;
    }

    static async create(container: HTMLElement, config?: DiceBoxEngineConfig): Promise<DiceBoxThreeEngine> {
        installWebGlInfoLogNullGuard();
        const DiceBox = await loadDiceBoxModule();
        const styleProfile = config?.styleProfile ?? DEFAULT_DICE_BOX_STYLE_PROFILE;
        const dieType = config?.dieType ?? 'd6';
        if (!container.id) {
            nextContainerId += 1;
            container.id = `dice-box-threejs-${nextContainerId}`;
        }
        const box = new DiceBox(`#${container.id}`, {
            sounds: false,
            color_spotlight: styleProfile.colorSpotlight ?? DEFAULT_DICE_BOX_STYLE_PROFILE.colorSpotlight,
            shadows: styleProfile.shadows ?? DEFAULT_DICE_BOX_STYLE_PROFILE.shadows,
            theme_surface: resolveThemeSurface(styleProfile),
            sound_dieMaterial: styleProfile.soundMaterial ?? styleProfile.material ?? DEFAULT_DICE_BOX_STYLE_PROFILE.soundMaterial,
            theme_colorset: styleProfile.colorset ?? DEFAULT_DICE_BOX_STYLE_PROFILE.colorset,
            theme_material: styleProfile.material ?? DEFAULT_DICE_BOX_STYLE_PROFILE.material,
            theme_texture: styleProfile.texture ?? DEFAULT_DICE_BOX_STYLE_PROFILE.texture,
            theme_customColorset: config?.themeCustomColorset ?? styleProfile.customColorset ?? null,
            // `reroll()` 会直接给被选骰子一个固定的大竖直速度。
            // 这里如果把重力压到远低于库默认值，骰子会长时间漂出可视区，
            // 看起来就像“重投后没落回桌面”。
            gravity_multiplier: styleProfile.gravityMultiplier ?? DEFAULT_DICE_BOX_STYLE_PROFILE.gravityMultiplier,
            light_intensity: styleProfile.lightIntensity ?? DEFAULT_DICE_BOX_STYLE_PROFILE.lightIntensity,
            baseScale: styleProfile.baseScale ?? DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale,
            strength: styleProfile.strength ?? DEFAULT_DICE_BOX_STYLE_PROFILE.strength,
            iterationLimit: styleProfile.iterationLimit ?? DEFAULT_DICE_BOX_STYLE_PROFILE.iterationLimit,
        });
        await box.initialize();
        const engine = new DiceBoxThreeEngine(box, container, styleProfile, dieType, config?.canvasTestId);
        registerDiceCanvas(box.renderer.domElement, () => box.renderer.render(box.scene, box.camera));
        engine.applyCameraProfile();
        box.renderer.setClearColor?.(0x000000, 0);
        box.renderer.setClearAlpha?.(0);
        box.renderer.domElement.style.width = '100%';
        box.renderer.domElement.style.height = '100%';
        box.renderer.domElement.style.display = 'block';
        box.renderer.domElement.style.pointerEvents = 'none';
        box.renderer.domElement.style.background = 'transparent';
        box.renderer.domElement.dataset.dicePhysicsSource = 'dice-box-threejs';
        box.renderer.domElement.dataset.diceSurfaceMode = usesTransparentVirtualSurface(styleProfile)
            ? 'transparent-virtual'
            : 'theme-surface';
        if (config?.canvasTestId) {
            box.renderer.domElement.dataset.testid = config.canvasTestId;
            box.renderer.domElement.setAttribute('data-testid', config.canvasTestId);
            box.renderer.domElement.dataset.diceCanvasTestId = config.canvasTestId;
        }
        engine.updateCanvasHighlightDiagnostics();
        engine.applySurfaceVisibility();
        if (typeof window !== 'undefined' && config?.canvasTestId) {
            const debugWindow = window as unknown as {
                __E2E_TEST_MODE__?: boolean;
                __diceBoxThreeDebug?: Record<string, () => unknown>;
            };
            if (debugWindow.__E2E_TEST_MODE__) {
                debugWindow.__diceBoxThreeDebug = debugWindow.__diceBoxThreeDebug ?? {};
                const debugSnapshotReader = () => {
                    engine.renderFrame();
                    return engine.getDebugSnapshot();
                };
                engine.debugSnapshotReader = debugSnapshotReader;
                debugWindow.__diceBoxThreeDebug[config.canvasTestId] = debugSnapshotReader;
            }
        }
        if ((config?.rendererMode ?? 'debug-visible') === 'physics-only') {
            box.renderer.domElement.style.opacity = '0';
            box.renderer.domElement.style.visibility = 'hidden';
            box.renderer.domElement.setAttribute('aria-hidden', 'true');
        }
        return engine;
    }

    hasDice(count: number): boolean {
        return this.box.diceList.length === count && count > 0;
    }

    private getDieType(): DiceBoxDieType {
        return this.dieType ?? 'd6';
    }

    setCanvasDiagnostics({
        settled,
        skinsReady,
    }: {
        settled: boolean;
        skinsReady?: boolean;
    }): void {
        const canvas = this.box.renderer?.domElement;
        if (!canvas) return;

        canvas.dataset.diceSettled = settled ? 'true' : 'false';
        canvas.dataset.diceVisualSettled = settled ? 'true' : 'false';
        canvas.dataset.diceMaxLift = settled ? '0' : '1';
        canvas.dataset.diceMaxTravel = settled ? '0' : '1';
        if (typeof skinsReady === 'boolean') {
            canvas.dataset.skinsReady = skinsReady ? 'true' : 'false';
        }
        if (settled) {
            this.finalizeSettledFrame();
        }
    }

    private setDebugAnimationStage(stage: string): void {
        this.debugAnimationStage = stage;
        this.debugAnimationStageAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const canvas = this.box.renderer?.domElement;
        if (canvas) {
            canvas.dataset.diceAnimationStage = stage;
            canvas.dataset.diceAnimationStageAt = String(Math.round(this.debugAnimationStageAt));
        }
        this.container.dataset.diceAnimationStage = stage;
        this.container.dataset.diceAnimationStageAt = String(Math.round(this.debugAnimationStageAt));
        if (typeof window !== 'undefined' && (window as { __E2E_TEST_MODE__?: boolean }).__E2E_TEST_MODE__) {
            console.warn(`[DEBUG-DICE-SETTLE] ${stage}`);
        }
    }

    setDiceHighlights(highlights: DicePhysicsHighlightState[]): void {
        this.diceHighlights = highlights
            .map((highlight) => ({
                ...highlight,
                dieIndex: this.resolveHighlightDieIndex(highlight),
            }))
            .filter((highlight) => typeof highlight.dieIndex === 'number' && highlight.dieIndex >= 0);
        this.syncDiceHighlightShells();
        this.updateCanvasHighlightDiagnostics();
        this.renderFrame();
    }

    renderFrame(): void {
        this.box.diceList.forEach((die) => {
            const dieWithBody = die as DiceBoxDieWithBody;
            if (dieWithBody.body?.position) {
                this.setVector(dieWithBody.position, dieWithBody.body.position);
            }
            if (dieWithBody.body?.quaternion) {
                this.setQuaternion(dieWithBody.quaternion as DiceBoxQuaternionLike | undefined, dieWithBody.body.quaternion);
            }
            (Array.isArray(die.material) ? die.material : [die.material]).forEach((material) => {
                if (!material) return;
                material.needsUpdate = true;
                if (material.map) {
                    material.map.needsUpdate = true;
                }
            });
            die.updateMatrixWorld?.(true);
        });
        this.syncDiceHighlightShells();
        this.box.scene?.updateMatrixWorld?.(true);
        this.box.camera?.updateProjectionMatrix?.();
        this.box.camera?.updateMatrixWorld?.(true);
        const renderer = this.box.renderer as DiceBoxRendererLike | undefined;
        renderer?.clear?.();
        renderer?.render?.(this.box.scene, this.box.camera);
    }

    private finalizeSettledFrame(): void {
        if (this.rigidLanded) { this.renderFrame(); return; }
        this.stabilizeProjectedDiceLayout();
    }

    private stabilizeProjectedDiceLayout(): void {
        this.renderFrame();
        this.optimizeSettledDieOrientations();
        this.renderFrame();
        this.nudgeDiceIntoProjectedMargins();
        this.separateProjectedDice();
        this.nudgeDiceIntoProjectedMargins();
        this.separateProjectedDice();
        this.nudgeDiceIntoProjectedMargins();
    }

    private optimizeSettledDieOrientations(): void {
        if (!this.styleProfile.optimizeSettledFaceReadability) return;

        const camera = this.box.camera as {
            position?: Vector3;
            getWorldPosition?: (target: Vector3) => Vector3;
        } | undefined;
        if (!camera) return;

        const cameraPosition = new Vector3();
        if (camera.getWorldPosition) {
            camera.getWorldPosition(cameraPosition);
        } else if (camera.position) {
            cameraPosition.copy(camera.position);
        } else {
            return;
        }

        for (let index = 0; index < this.box.diceList.length; index += 1) {
            const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
            const skin = this.dieSkins[index] ?? this.dieSkins.find(Boolean);
            const readableFaceValue = skin?.readableFaceValue ?? readDieValue(die);
            if (!die || typeof readableFaceValue !== 'number') continue;

            const localFaceNormal = this.getFaceNormalForValue(die, readableFaceValue);
            if (!localFaceNormal) continue;

            die.updateMatrixWorld?.(true);
            const currentQuaternion = new Quaternion(
                die.quaternion?.x ?? 0,
                die.quaternion?.y ?? 0,
                die.quaternion?.z ?? 0,
                die.quaternion?.w ?? 1,
            );
            const worldFaceNormal = localFaceNormal
                .clone()
                .transformDirection(die.matrixWorld)
                .normalize();
            const diePosition = new Vector3(die.position.x, die.position.y, die.position.z);
            const towardCamera = cameraPosition.clone().sub(diePosition);
            if (towardCamera.lengthSq() <= 0.000001) continue;
            towardCamera.normalize();

            const alignment = new Quaternion().setFromUnitVectors(
                worldFaceNormal,
                towardCamera,
            );
            const aligned = alignment.clone().multiply(currentQuaternion).normalize();
            let bestQuaternion = aligned.clone();
            let bestScore = Number.NEGATIVE_INFINITY;

            for (const roll of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
                const rollQuaternion = new Quaternion().setFromAxisAngle(towardCamera, roll);
                const candidate = rollQuaternion.clone().multiply(aligned).normalize();
                this.setQuaternion(die.quaternion as DiceBoxQuaternionLike | undefined, candidate);
                this.setQuaternion(die.body?.quaternion, candidate);
                die.updateMatrixWorld?.(true);
                const layout = this.getProjectedLayout(index, index);
                if (!layout) continue;
                const visualWidth = layout.visualWidth ?? layout.width;
                const visualHeight = layout.visualHeight ?? layout.height;
                const readableSize = Math.min(visualWidth, visualHeight);
                const rotationPenalty = Math.abs(layout.outlineRotateZ ?? layout.rotateZ) * 0.05;
                const score = readableSize - rotationPenalty;
                if (score > bestScore) {
                    bestScore = score;
                    bestQuaternion = candidate.clone();
                }
            }

            this.setQuaternion(die.quaternion as DiceBoxQuaternionLike | undefined, bestQuaternion);
            this.setQuaternion(die.body?.quaternion, bestQuaternion);
            this.setVector(die.body?.velocity, { x: 0, y: 0, z: 0 });
            this.setVector(die.body?.angularVelocity, { x: 0, y: 0, z: 0 });
            die.body?.sleep?.();
            if (die.body) die.body.aabbNeedsUpdate = true;
            die.updateMatrixWorld?.(true);
        }
    }

    private separateProjectedDice(): void {
        const minGap = this.styleProfile.projectedLayoutMinGap ?? 0;
        const canvas = this.box.renderer?.domElement;
        const canvasWidth = canvas?.clientWidth || canvas?.width || 0;
        const canvasHeight = canvas?.clientHeight || canvas?.height || 0;
        if (minGap <= 0 || !canvas || canvasWidth <= 0 || canvasHeight <= 0 || this.box.diceList.length < 2) return;

        let didNudge = false;
        const maxPasses = 12;
        for (let pass = 0; pass < maxPasses; pass += 1) {
            const layouts = this.box.diceList.map((_, index) => this.getProjectedLayout(index, index));
            const deltas = this.box.diceList.map(() => ({ x: 0, y: 0 }));

            for (let leftIndex = 0; leftIndex < layouts.length; leftIndex += 1) {
                const left = layouts[leftIndex];
                if (!left) continue;
                const leftWidth = left.visualWidth ?? left.width;
                const leftHeight = left.visualHeight ?? left.height;
                for (let rightIndex = leftIndex + 1; rightIndex < layouts.length; rightIndex += 1) {
                    const right = layouts[rightIndex];
                    if (!right) continue;
                    const rightWidth = right.visualWidth ?? right.width;
                    const rightHeight = right.visualHeight ?? right.height;
                    const dx = left.x - right.x;
                    const dy = left.y - right.y;
                    const centerDistance = Math.hypot(dx, dy);
                    const averageMinDimension = (
                        Math.min(leftWidth, leftHeight) + Math.min(rightWidth, rightHeight)
                    ) / 2;
                    const requiredCenterDistance = averageMinDimension * 1.08;
                    const centerShortfall = requiredCenterDistance - centerDistance;
                    const requiredX = (leftWidth + rightWidth) / 2 + minGap;
                    const requiredY = (leftHeight + rightHeight) / 2 + minGap;
                    const overlapX = requiredX - Math.abs(dx);
                    const overlapY = requiredY - Math.abs(dy);
                    if ((overlapX <= 0 || overlapY <= 0) && centerShortfall <= 0) continue;

                    const resolveOnX = overlapX > 0 && overlapY > 0
                        ? overlapX <= overlapY
                        : Math.abs(dx) >= Math.abs(dy);
                    const direction = resolveOnX
                        ? (dx === 0 ? (leftIndex < rightIndex ? -1 : 1) : Math.sign(dx))
                        : (dy === 0 ? (leftIndex < rightIndex ? -1 : 1) : Math.sign(dy));
                    const axisShortfall = resolveOnX
                        ? Math.max(overlapX > 0 && overlapY > 0 ? overlapX : 0, centerShortfall)
                        : Math.max(overlapX > 0 && overlapY > 0 ? overlapY : 0, centerShortfall);
                    const correction = Math.min(40, axisShortfall / 2 + 0.75);
                    if (resolveOnX) {
                        deltas[leftIndex].x += direction * correction;
                        deltas[rightIndex].x -= direction * correction;
                    } else {
                        deltas[leftIndex].y += direction * correction;
                        deltas[rightIndex].y -= direction * correction;
                    }
                }
            }

            let didNudgeThisPass = false;
            for (let index = 0; index < this.box.diceList.length; index += 1) {
                const delta = deltas[index];
                const layout = layouts[index];
                const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
                if (!die || !layout || !delta) continue;
                const distance = Math.hypot(delta.x, delta.y);
                if (distance < 0.25) continue;
                const maxStep = 28;
                const scale = distance > maxStep ? maxStep / distance : 1;
                if (!this.translateDieByScreenDelta(
                    die,
                    layout,
                    delta.x * scale,
                    delta.y * scale,
                    canvasWidth,
                    canvasHeight,
                )) continue;
                didNudge = true;
                didNudgeThisPass = true;
            }

            if (didNudgeThisPass) {
                this.renderFrame();
            } else {
                break;
            }
        }
        if (didNudge) {
            this.renderFrame();
        }
    }

    private nudgeDiceIntoProjectedMargins(): void {
        const margin = this.styleProfile.projectedLayoutMargin ?? 0;
        const canvas = this.box.renderer?.domElement;
        const camera = this.box.camera;
        const canvasWidth = canvas?.clientWidth || canvas?.width || 0;
        const canvasHeight = canvas?.clientHeight || canvas?.height || 0;
        if (margin <= 0 || !canvas || !camera || canvasWidth <= 0 || canvasHeight <= 0) return;

        let didNudge = false;
        for (let pass = 0; pass < 3; pass += 1) {
            let didNudgeThisPass = false;
            for (let index = 0; index < this.box.diceList.length; index += 1) {
                const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
                const layout = this.getProjectedLayout(index, index);
                if (!die || !layout) continue;

                const width = layout.visualWidth ?? layout.width;
                const height = layout.visualHeight ?? layout.height;
                const left = layout.x - width / 2;
                const right = layout.x + width / 2;
                const top = layout.y - height / 2;
                const bottom = layout.y + height / 2;
                let dx = 0;
                let dy = 0;
                if (left < margin) {
                    dx = margin - left;
                } else if (right > canvasWidth - margin) {
                    dx = canvasWidth - margin - right;
                }
                if (top < margin) {
                    dy = margin - top;
                } else if (bottom > canvasHeight - margin) {
                    dy = canvasHeight - margin - bottom;
                }
                if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) continue;
                if (!this.translateDieByScreenDelta(die, layout, dx, dy, canvasWidth, canvasHeight)) continue;
                didNudge = true;
                didNudgeThisPass = true;
            }
            if (!didNudgeThisPass) break;
        }
        if (didNudge) {
            this.renderFrame();
        }
    }

    private resolveContainedRerollLandingScreenDelta(
        dieIndex: number,
        layout: DiceBoxProjectedLayout,
        order: number,
        canvasWidth: number,
        canvasHeight: number,
        baseScale: number,
    ): { x: number; y: number } {
        const visualWidth = layout.visualWidth ?? layout.width;
        const visualHeight = layout.visualHeight ?? layout.height;
        const margin = Math.max(
            12,
            this.styleProfile.projectedLayoutMargin ?? 0,
            Math.min(20, baseScale * 0.22),
        );
        const minDx = margin + visualWidth / 2 - layout.x;
        const maxDx = canvasWidth - margin - visualWidth / 2 - layout.x;
        const minDy = margin + visualHeight / 2 - layout.y;
        const maxDy = canvasHeight - margin - visualHeight / 2 - layout.y;
        const clampDelta = (value: number, min: number, max: number): number => {
            if (min > max) return 0;
            return clampNumber(value, min, max);
        };

        const towardCenterX = layout.x <= canvasWidth / 2 ? 1 : -1;
        const towardCenterY = layout.y <= canvasHeight / 2 ? 1 : -1;
        const alternatingX = order % 2 === 0 ? 1 : -1;
        const primaryDistance = Math.max(48, Math.min(66, baseScale * 0.86));
        const secondaryDistance = Math.max(16, Math.min(28, baseScale * 0.34));
        const candidates = [
            { x: towardCenterX * primaryDistance, y: towardCenterY * secondaryDistance },
            { x: towardCenterX * primaryDistance, y: -towardCenterY * secondaryDistance },
            { x: -towardCenterX * primaryDistance, y: towardCenterY * secondaryDistance },
            { x: alternatingX * primaryDistance, y: secondaryDistance },
            { x: alternatingX * primaryDistance, y: -secondaryDistance },
            { x: towardCenterX * primaryDistance * 0.78, y: 0 },
            { x: 0, y: towardCenterY * primaryDistance * 0.78 },
        ];
        const otherLayouts = this.box.diceList
            .map((_, index) => (index === dieIndex ? null : this.getProjectedLayout(index, index)))
            .filter((candidate): candidate is DiceBoxProjectedLayout => Boolean(candidate));
        const minVisibleDistance = 36;
        let best: { x: number; y: number; score: number; distance: number } | null = null;

        for (const candidate of candidates) {
            const x = clampDelta(candidate.x, minDx, maxDx);
            const y = clampDelta(candidate.y, minDy, maxDy);
            const distance = Math.hypot(x, y);
            if (distance < 0.5) continue;

            let crowdingPenalty = 0;
            for (const other of otherLayouts) {
                const otherWidth = other.visualWidth ?? other.width;
                const otherHeight = other.visualHeight ?? other.height;
                const centerDistance = Math.hypot(layout.x + x - other.x, layout.y + y - other.y);
                const minimumSeparation = (
                    Math.min(visualWidth, visualHeight) + Math.min(otherWidth, otherHeight)
                ) / 2 + (this.styleProfile.projectedLayoutMinGap ?? 8) * 0.65;
                crowdingPenalty += Math.max(0, minimumSeparation - centerDistance) * 5;
            }

            const visibilityPenalty = distance < minVisibleDistance ? (minVisibleDistance - distance) * 12 : 0;
            const distancePenalty = Math.abs(distance - primaryDistance) * 0.8;
            const directionBias = candidate.x * towardCenterX > 0 ? 4 : 0;
            const score = directionBias - crowdingPenalty - visibilityPenalty - distancePenalty;
            if (!best || score > best.score || (score === best.score && distance > best.distance)) {
                best = { x, y, score, distance };
            }
        }

        if (!best) return { x: 0, y: 0 };
        return { x: best.x, y: best.y };
    }

    private translateDieByScreenDelta(
        die: DiceBoxDieWithBody,
        layout: DiceBoxProjectedLayout,
        dx: number,
        dy: number,
        canvasWidth: number,
        canvasHeight: number,
    ): boolean {
        const camera = this.box.camera;
        if (!camera) return false;

        const dieDepth = new Vector3(die.position.x, die.position.y, die.position.z).project(camera).z;
        const from = new Vector3(
            (layout.x / canvasWidth) * 2 - 1,
            1 - (layout.y / canvasHeight) * 2,
            dieDepth,
        ).unproject(camera);
        const to = new Vector3(
            ((layout.x + dx) / canvasWidth) * 2 - 1,
            1 - ((layout.y + dy) / canvasHeight) * 2,
            dieDepth,
        ).unproject(camera);
        const delta = to.sub(from);
        if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y) || !Number.isFinite(delta.z)) {
            return false;
        }

        const nextPosition = {
            x: die.position.x + delta.x,
            y: die.position.y + delta.y,
            z: die.position.z + delta.z,
        };
        this.setVector(die.position, nextPosition);
        if (die.body) {
            this.setVector(die.body.position, nextPosition);
            this.setVector(die.body.velocity, { x: 0, y: 0, z: 0 });
            this.setVector(die.body.angularVelocity, { x: 0, y: 0, z: 0 });
            die.body.aabbNeedsUpdate = true;
            die.body.sleep?.();
        }
        die.updateMatrixWorld?.(true);
        this.box.scene?.updateMatrixWorld?.(true);
        return true;
    }

    getDebugSnapshot(): unknown {
        const sceneChildren = this.box.scene?.children ?? [];
        const camera = this.box.camera as {
            fov?: number;
            aspect?: number;
            zoom?: number;
            position?: { x?: number; y?: number; z?: number };
            near?: number;
            far?: number;
        } | undefined;
        const rendererCanvas = this.box.renderer?.domElement;
        const renderer = this.box.renderer as DiceBoxRendererLike | undefined;
        const gl = renderer?.getContext?.() ?? null;
        const contextAttributes = renderer?.getContextAttributes?.() ?? gl?.getContextAttributes?.() ?? null;
        return {
            diceListLength: this.box.diceList.length,
            renderer: renderer
                ? {
                    clearAlpha: renderer.getClearAlpha?.(),
                    contextAttributes,
                    framebuffer: this.readCurrentFramebufferDiagnostics(gl),
                    info: renderer.info,
                    isContextLost: gl?.isContextLost?.() ?? null,
                    renderTarget: renderer.getRenderTarget?.() ? 'custom' : 'default',
                    outputColorSpace: renderer.outputColorSpace,
                    physicallyCorrectLights: renderer.physicallyCorrectLights,
                    toneMapping: renderer.toneMapping,
                }
                : null,
            sceneChildren: sceneChildren.map((child: {
                type?: string;
                name?: string;
                isMesh?: boolean;
                geometry?: { boundingBox?: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; computeBoundingBox?: () => void };
                position?: { x?: number; y?: number; z?: number };
                scale?: { x?: number; y?: number; z?: number };
                visible?: boolean;
                material?: unknown;
            }, index: number) => ({
                index,
                type: child.type,
                name: child.name,
                isMesh: child.isMesh,
                visible: child.visible,
                position: child.position ? { x: child.position.x, y: child.position.y, z: child.position.z } : null,
                scale: child.scale ? { x: child.scale.x, y: child.scale.y, z: child.scale.z } : null,
                materialCount: Array.isArray(child.material) ? child.material.length : (child.material ? 1 : 0),
                materialSummary: Array.isArray(child.material)
                    ? child.material.map((material: DiceBoxMaterialInstance | undefined) => ({
                        opacity: material?.opacity,
                        transparent: material?.transparent,
                        visible: material?.visible,
                        hasMap: Boolean(material?.map),
                        mapImageSize: material?.map?.image
                            ? {
                                width: material.map.image.width ?? material.map.image.naturalWidth ?? null,
                                height: material.map.image.height ?? material.map.image.naturalHeight ?? null,
                            }
                            : null,
                    }))
                : [],
            })),
            transparentSurfaceHiddenObjects: this.transparentSurfaceHiddenObjects,
            diceHighlightRenderer: DICE_HIGHLIGHT_RENDERER,
            diceHighlights: this.diceHighlights.map((highlight) => ({
                dieId: highlight.dieId,
                dieIndex: this.resolveHighlightDieIndex(highlight),
                variant: highlight.variant,
                color: highlight.color ?? DEFAULT_DICE_HIGHLIGHT_COLORS[highlight.variant],
                scale: this.resolveHighlightScale(highlight),
                opacity: this.resolveHighlightOpacity(highlight),
            })),
            diceHighlightShells: Array.from(this.diceHighlightShells.values()).map((shell) => ({
                dieId: shell.dieId,
                dieIndex: shell.dieIndex,
                variant: shell.variant,
                renderer: DICE_HIGHLIGHT_RENDERER,
                visible: shell.mesh.visible,
                name: shell.mesh.name,
                scale: shell.scale,
                opacity: shell.material.opacity,
                materialType: shell.material.type,
                materialSide: shell.material.side,
                depthTest: shell.material.depthTest,
                depthWrite: shell.material.depthWrite,
                transparent: shell.material.transparent,
                shaderOpacity: shell.material.uniforms.uOpacity.value,
                shaderIntensity: shell.material.uniforms.uIntensity.value,
                shaderOutlineOffset: shell.material.uniforms.uOutlineOffset.value,
                blending: shell.material.blending,
                renderOrder: shell.mesh.renderOrder,
                position: {
                    x: shell.mesh.position.x,
                    y: shell.mesh.position.y,
                    z: shell.mesh.position.z,
                },
            })),
            debugAnimationStage: this.debugAnimationStage,
            debugAnimationStageAt: this.debugAnimationStageAt,
            dice: this.box.diceList.map((die, index) => {
                const dieWithBody = die as DiceBoxDieWithBody;
                if (!die.geometry.boundingBox) {
                    die.geometry.computeBoundingBox?.();
                }
                const bounds = die.geometry.boundingBox;
                return {
                    index,
                    position: { x: die.position.x, y: die.position.y, z: die.position.z },
                    bodyPosition: dieWithBody.body?.position
                        ? { x: dieWithBody.body.position.x, y: dieWithBody.body.position.y, z: dieWithBody.body.position.z }
                        : null,
                    bounds: bounds
                        ? {
                            min: { x: bounds.min.x, y: bounds.min.y, z: bounds.min.z },
                            max: { x: bounds.max.x, y: bounds.max.y, z: bounds.max.z },
                        }
                        : null,
                    layout: this.getProjectedLayout(index, index),
                    motion: this.getMotionSnapshot(index),
                    value: readDieValue(die),
                    materialCount: Array.isArray(die.material) ? die.material.length : (die.material ? 1 : 0),
                    materialSummary: (Array.isArray(die.material) ? die.material : [die.material]).map((material) => ({
                        opacity: material?.opacity,
                        transparent: material?.transparent,
                        visible: material?.visible,
                        hasMap: Boolean(material?.map),
                        mapImageSize: material?.map?.image
                            ? {
                                width: material.map.image.width ?? material.map.image.naturalWidth ?? null,
                                height: material.map.image.height ?? material.map.image.naturalHeight ?? null,
                            }
                            : null,
                    })),
                };
            }),
            camera: camera
                ? {
                    fov: camera.fov,
                    aspect: camera.aspect,
                    zoom: camera.zoom,
                    near: camera.near,
                    far: camera.far,
                    position: camera.position ? { x: camera.position.x, y: camera.position.y, z: camera.position.z } : null,
                }
                : null,
            canvas: rendererCanvas
                ? {
                    width: rendererCanvas.width,
                    height: rendererCanvas.height,
                    clientWidth: rendererCanvas.clientWidth,
                    clientHeight: rendererCanvas.clientHeight,
                    dataset: { ...rendererCanvas.dataset },
                }
                : null,
            worldBounds: this.worldBounds,
        };
    }

    private readCurrentFramebufferDiagnostics(gl: WebGLRenderingContext | WebGL2RenderingContext | null): unknown {
        if (!gl) return null;
        const width = gl.drawingBufferWidth;
        const height = gl.drawingBufferHeight;
        if (!width || !height) {
            return { width, height, opaquePixelCount: 0, visiblePixelCount: 0, sampledPixelCount: 0 };
        }

        const sampleWidth = Math.min(width, 160);
        const sampleHeight = Math.min(height, 160);
        const pixels = new Uint8Array(sampleWidth * sampleHeight * 4);
        try {
            gl.readPixels(
                Math.floor((width - sampleWidth) / 2),
                Math.floor((height - sampleHeight) / 2),
                sampleWidth,
                sampleHeight,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                pixels,
            );
        } catch (error) {
            return {
                width,
                height,
                sampleWidth,
                sampleHeight,
                error: error instanceof Error ? error.message : String(error),
            };
        }

        let opaquePixelCount = 0;
        let visiblePixelCount = 0;
        let brightPixelCount = 0;
        for (let offset = 0; offset < pixels.length; offset += 4) {
            const r = pixels[offset] ?? 0;
            const g = pixels[offset + 1] ?? 0;
            const b = pixels[offset + 2] ?? 0;
            const a = pixels[offset + 3] ?? 0;
            if (a > 0) opaquePixelCount += 1;
            if (a > 0 && (r > 8 || g > 8 || b > 8)) visiblePixelCount += 1;
            if (a > 0 && r + g + b > 180) brightPixelCount += 1;
        }

        return {
            width,
            height,
            sampleWidth,
            sampleHeight,
            opaquePixelCount,
            visiblePixelCount,
            brightPixelCount,
            sampledPixelCount: sampleWidth * sampleHeight,
            errorCode: gl.getError(),
        };
    }

    clear(): void {
        this.trayGeneration++;
        this.rigidLanded = false;
        this.clearDiceHighlightShells();
        this.box.clearDice();
        this.updateCanvasHighlightDiagnostics();
    }

    destroy(): void {
        this.trayGeneration++;
        unregisterDiceCanvas(this.box.renderer.domElement);
        if (typeof window !== 'undefined' && this.debugCanvasTestId && this.debugSnapshotReader) {
            const debugWindow = window as unknown as {
                __diceBoxThreeDebug?: Record<string, () => unknown>;
            };
            if (debugWindow.__diceBoxThreeDebug?.[this.debugCanvasTestId] === this.debugSnapshotReader) {
                delete debugWindow.__diceBoxThreeDebug[this.debugCanvasTestId];
            }
        }
        this.debugSnapshotReader = null;
        this.clearDiceHighlightShells();
        this.box.clearDice();
        this.disposeSceneResources();
        this.box.renderer?.dispose?.();
        this.box.renderer?.forceContextLoss?.();
        const canvas = this.box.renderer?.domElement;
        if (canvas?.parentElement === this.container) {
            this.container.removeChild(canvas);
        }
    }

    resize(): void {
        this.applyCameraProfile();
        const worldWidth = this.container.clientWidth;
        const worldHeight = this.container.clientHeight;
        this.worldBounds = { width: worldWidth, height: worldHeight };
        this.box.setDimensions({
            x: worldWidth,
            y: worldHeight,
        });
        this.applySurfaceVisibility();
        this.applyCameraProfile();

        const canvas = this.box.renderer?.domElement;
        if (canvas) {
            canvas.dataset.physicsWorldWidth = String(Math.round(worldWidth));
            canvas.dataset.physicsWorldHeight = String(Math.round(worldHeight));
            canvas.dataset.cameraZoom = String(this.styleProfile.cameraZoom ?? 1);
        }
        this.syncDiceHighlightShells();
        this.updateCanvasHighlightDiagnostics();
    }

    private applyCameraProfile(): void {
        const cameraZoom = this.styleProfile.cameraZoom ?? 1;
        const camera = this.box.camera as {
            zoom?: number;
            updateProjectionMatrix?: () => void;
        } | undefined;
        if (!camera || !Number.isFinite(cameraZoom) || cameraZoom <= 0) return;

        camera.zoom = cameraZoom;
        camera.updateProjectionMatrix?.();
        this.box.renderer?.render?.(this.box.scene, this.box.camera);
    }

    private applySurfaceVisibility(): void {
        if (!usesTransparentVirtualSurface(this.styleProfile)) return;

        const runtime = this.box as DiceBoxInternalRuntime & {
            desk?: DiceBoxSurfaceObject;
        };
        const hiddenObjects: string[] = [];
        const diceSet = new Set<unknown>(this.box.diceList);
        const hideSurface = (
            surface: DiceBoxSurfaceObject | null | undefined,
            fallbackName: string,
        ): void => {
            if (!surface) return;
            surface.visible = false;
            surface.receiveShadow = false;
            surface.castShadow = false;
            const materials = Array.isArray(surface.material) ? surface.material : [surface.material];
            for (const material of materials) {
                if (!material) continue;
                material.visible = false;
                material.transparent = true;
                material.opacity = 0;
                material.needsUpdate = true;
            }
            hiddenObjects.push(surface.name || surface.type || fallbackName);
        };

        hideSurface(runtime.desk, 'desk');

        const scene = this.box.scene as DiceBoxSurfaceObject | undefined;
        scene?.traverse?.((object) => {
            if (object === scene || diceSet.has(object)) return;
            if (!object.isMesh && !object.material) return;
            const label = `${object.name ?? ''} ${object.type ?? ''}`.toLowerCase();
            if (label.includes('die') || label.includes('dice')) return;
            hideSurface(object, 'scene-surface');
        });

        this.transparentSurfaceHiddenObjects = Array.from(new Set(hiddenObjects));
        this.box.renderer?.render?.(this.box.scene, this.box.camera);
    }

    async rollToValues(values: number[]): Promise<void> {
        if (values.length === 0) {
            this.clear();
            return;
        }
        this.setDebugAnimationStage('roll-start');
        this.applyPrimarySkinToDicePreset();
        const didUseContainedThrow = await this.rollWithContainedThrow(values);
        if (!didUseContainedThrow) {
            this.setDebugAnimationStage('third-party-roll-start');
            await this.rollWithThirdPartyDefault(values);
        }
        this.setDebugAnimationStage('roll-apply-final-values');
        this.applyValues(values, undefined, true);
        this.applyCurrentSkins();
        this.syncDiceHighlightShells();
        this.finalizeSettledFrame();
        this.setDebugAnimationStage('roll-complete');
    }

    async restoreValues(values: number[]): Promise<void> {
        if (values.length === 0) {
            this.clear();
            return;
        }
        if (!this.hasDice(values.length)) {
            await this.restoreDiceWithoutVisibleThrow(values);
            return;
        }
        this.syncValues(values);
    }

    async rerollToValues(indices: number[], values: number[], lockedIndices: number[] = []): Promise<void> {
        if (indices.length === 0) return;
        this.setDebugAnimationStage('reroll-start');
        if (this.styleProfile.rigidTray && await this.playRigidTray(values,indices)) return;
        const lockedSnapshots = this.captureDieTransforms(lockedIndices);
        this.freezeDice(lockedSnapshots);
        let shouldFinalize = false;
        try {
            await this.playContainedRerollSpin(indices);
            this.restoreDieTransforms(lockedSnapshots, true);
            this.applyValues(values, indices, true);
            this.applyCurrentSkins();
            this.syncDiceHighlightShells();
            shouldFinalize = true;
            this.setDebugAnimationStage('reroll-final-values-applied');
        } finally {
            this.restoreDieTransforms(lockedSnapshots, false);
            if (shouldFinalize) {
                this.finalizeSettledFrame();
            }
            this.setDebugAnimationStage('reroll-complete');
        }
    }

    private async playContainedRerollSpin(indices: number[], durationMs = 3000): Promise<void> {
        if (indices.length === 0) return;

        type RerollSpinSnapshot = {
            die: DiceBoxDieWithBody & {
                rotation?: DiceBoxVectorLike;
                updateMatrixWorld?: (force?: boolean) => void;
            };
            position: { x: number; y: number; z: number };
            rotation: { x: number; y: number; z: number } | null;
            order: number;
            landingScreenDelta: { x: number; y: number };
        };

        const snapshots = indices
            .map((index, order): RerollSpinSnapshot | null => {
                const die = this.box.diceList[index] as RerollSpinSnapshot['die'] | undefined;
                if (!die) return null;
                return {
                    die,
                    position: {
                        x: die.position.x,
                        y: die.position.y,
                        z: die.position.z,
                    },
                    rotation: die.rotation
                        ? {
                            x: die.rotation.x,
                            y: die.rotation.y,
                            z: die.rotation.z,
                        }
                        : null,
                    order,
                    landingScreenDelta: { x: 0, y: 0 },
                };
            })
            .filter((snapshot): snapshot is RerollSpinSnapshot => Boolean(snapshot));
        if (snapshots.length === 0) return;

        const baseScale = this.styleProfile.baseScale ?? DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ?? 64;
        const lift = Math.max(2.4, Math.min(4.8, baseScale * 0.06));
        const sideTravel = Math.max(5.2, Math.min(9.2, baseScale * 0.13));
        const forwardTravel = Math.max(2.8, Math.min(5.8, baseScale * 0.08));
        const screenSideTravel = Math.max(42, Math.min(68, baseScale * 0.9));
        const screenForwardTravel = Math.max(18, Math.min(30, baseScale * 0.38));
        // Rerolls must stay visibly in motion long enough for the real browser
        // evidence sampler to capture the rolling state before values settle.
        const duration = Math.max(3000, durationMs);
        const minimumVisibleFrames = Math.max(24, Math.min(32, Math.ceil(duration / 46)));
        const canvas = this.box.renderer?.domElement;
        const canvasWidth = canvas?.clientWidth || canvas?.width || 0;
        const canvasHeight = canvas?.clientHeight || canvas?.height || 0;
        const motionScreenMargin = Math.max(2, Math.min(6, baseScale * 0.06));
        if (canvasWidth > 0 && canvasHeight > 0) {
            for (const snapshot of snapshots) {
                const dieIndex = this.box.diceList.indexOf(snapshot.die);
                const layout = this.getProjectedLayout(dieIndex, dieIndex);
                if (!layout) continue;
                snapshot.landingScreenDelta = this.resolveContainedRerollLandingScreenDelta(
                    dieIndex,
                    layout,
                    snapshot.order,
                    canvasWidth,
                    canvasHeight,
                    baseScale,
                );
            }
        }

        await new Promise<void>((resolve) => {
            let frameId: number | null = null;
            let timerId: number | null = null;
            let completed = false;
            let startAt: number | null = null;
            let frameIndex = 0;
            const clearScheduledStep = () => {
                if (frameId !== null) {
                    window.cancelAnimationFrame(frameId);
                    frameId = null;
                }
                if (timerId !== null) {
                    window.clearTimeout(timerId);
                    timerId = null;
                }
            };
            const scheduleStep = () => {
                timerId = window.setTimeout(() => step(), 33);
            };
            const step = (frameTime?: number) => {
                if (completed) return;
                clearScheduledStep();
                const now = typeof frameTime === 'number'
                    ? frameTime
                    : (typeof performance !== 'undefined' ? performance.now() : Date.now());
                if (startAt === null) {
                    startAt = now;
                }
                const elapsedProgress = Math.min(1, Math.max(0, (now - startAt) / duration));
                const frameProgress = Math.min(1, (frameIndex + 1) / minimumVisibleFrames);
                const progress = Math.min(elapsedProgress, frameProgress);
                const eased = progress < 0.5
                    ? 2 * progress * progress
                    : 1 - Math.pow(-2 * progress + 2, 2) / 2;
                const liftPulse = Math.sin(progress * Math.PI);
                const spin = eased * Math.PI * 5.5;

                for (const snapshot of snapshots) {
                    const direction = snapshot.order % 2 === 0 ? 1 : -1;
                    const lateralPulse = Math.sin(progress * Math.PI);
                    const forwardPulse = Math.sin(progress * Math.PI * 2);
                    this.setVector(snapshot.die.position, {
                        x: snapshot.position.x + sideTravel * lateralPulse * direction,
                        y: snapshot.position.y + forwardTravel * forwardPulse,
                        z: snapshot.position.z + lift * liftPulse,
                    });
                    if (snapshot.rotation && snapshot.die.rotation) {
                        const rotation = {
                            x: snapshot.rotation.x + spin * 0.85,
                            y: snapshot.rotation.y + direction * spin * 0.72,
                            z: snapshot.rotation.z + liftPulse * direction * 0.38,
                        };
                        const quaternion = createQuaternionFromEulerXYZ(rotation.x, rotation.y, rotation.z);
                        this.setVector(snapshot.die.rotation, rotation);
                        this.setQuaternion(snapshot.die.quaternion as DiceBoxQuaternionLike | undefined, quaternion);
                        this.setQuaternion(snapshot.die.body?.quaternion, quaternion);
                    }
                    if (snapshot.die.body) {
                        this.setVector(snapshot.die.body.position, {
                            x: snapshot.die.position.x,
                            y: snapshot.die.position.y,
                            z: snapshot.die.position.z,
                        });
                        this.setVector(snapshot.die.body.velocity, { x: 0, y: 0, z: 0 });
                        this.setVector(snapshot.die.body.angularVelocity, { x: 0, y: 0, z: 0 });
                        snapshot.die.body.aabbNeedsUpdate = true;
                    }
                    snapshot.die.updateMatrixWorld?.(true);
                    if (canvasWidth > 0 && canvasHeight > 0) {
                        const projectedLayout = this.getProjectedLayout(
                            this.box.diceList.indexOf(snapshot.die),
                            -1,
                        );
                        if (projectedLayout) {
                            this.translateDieByScreenDelta(
                                snapshot.die,
                                projectedLayout,
                                snapshot.landingScreenDelta.x * eased + screenSideTravel * lateralPulse * direction,
                                snapshot.landingScreenDelta.y * eased + screenForwardTravel * forwardPulse,
                                canvasWidth,
                                canvasHeight,
                            );
                        }
                        this.keepProjectedDieInsideCanvas(
                            snapshot.die,
                            canvasWidth,
                            canvasHeight,
                            motionScreenMargin,
                        );
                    }
                }
                this.box.scene?.updateMatrixWorld?.(true);
                this.syncDiceHighlightShells();
                this.renderFrame();

                if (progress >= 1) {
                    completed = true;
                    for (const snapshot of snapshots) {
                        this.setVector(snapshot.die.position, snapshot.position);
                        if (snapshot.rotation && snapshot.die.rotation) {
                            this.setVector(snapshot.die.rotation, snapshot.rotation);
                            const quaternion = createQuaternionFromEulerXYZ(
                                snapshot.rotation.x,
                                snapshot.rotation.y,
                                snapshot.rotation.z,
                            );
                            this.setQuaternion(snapshot.die.quaternion as DiceBoxQuaternionLike | undefined, quaternion);
                            this.setQuaternion(snapshot.die.body?.quaternion, quaternion);
                        }
                        if (snapshot.die.body) {
                            this.setVector(snapshot.die.body.position, snapshot.position);
                            this.setVector(snapshot.die.body.velocity, { x: 0, y: 0, z: 0 });
                            this.setVector(snapshot.die.body.angularVelocity, { x: 0, y: 0, z: 0 });
                            snapshot.die.body.aabbNeedsUpdate = true;
                        }
                        snapshot.die.updateMatrixWorld?.(true);
                        if (canvasWidth > 0 && canvasHeight > 0) {
                            const projectedLayout = this.getProjectedLayout(
                                this.box.diceList.indexOf(snapshot.die),
                                -1,
                            );
                            if (projectedLayout) {
                                this.translateDieByScreenDelta(
                                    snapshot.die,
                                    projectedLayout,
                                    snapshot.landingScreenDelta.x,
                                    snapshot.landingScreenDelta.y,
                                    canvasWidth,
                                    canvasHeight,
                                );
                            }
                            this.keepProjectedDieInsideCanvas(
                                snapshot.die,
                                canvasWidth,
                                canvasHeight,
                                motionScreenMargin,
                            );
                        }
                    }
                    this.box.scene?.updateMatrixWorld?.(true);
                    this.syncDiceHighlightShells();
                    this.renderFrame();
                    resolve();
                    return;
                }

                frameIndex += 1;
                scheduleStep();
            };
            scheduleStep();
        });
    }

    async removeDice(indices: number[]): Promise<void> {
        if (indices.length === 0) return;
        indices.forEach((index) => this.removeDiceHighlightShell(index));
        await this.box.remove(indices);
        this.syncDiceHighlightShells();
        this.updateCanvasHighlightDiagnostics();
    }

    syncValues(values: number[]): void {
        this.applyValues(values, undefined, true);
        this.applyCurrentSkins();
        this.syncDiceHighlightShells();
        this.finalizeSettledFrame();
    }

    syncSettledValues(values: number[]): void {
        this.applyValues(values, undefined, true);
        this.applyCurrentSkins();
        this.syncDiceHighlightShells();
        this.finalizeSettledFrame();
    }

    previewValues(values: number[], indices?: number[]): void {
        this.applyValues(values, indices, false);
        this.syncDiceHighlightShells();
    }

    ensureValues(values: number[]): void {
        if (values.length === 0) {
            this.clear();
            return;
        }
        const hasExistingDice = this.hasDice(values.length);
        if (!hasExistingDice) {
            void this.restoreValues(values);
            return;
        }
        this.syncValues(values);
    }

    setDieSkins(skins: Array<DiceBoxDieSkin | null>): void {
        this.dieSkins = skins;
        const didUpdatePreset = this.applyPrimarySkinToDicePreset();
        if (didUpdatePreset) {
            this.rebuildExistingDicePresetMaterials();
        }
        this.applyCurrentSkins();
    }

    getValues(): Array<number | null> {
        return this.box.diceList.map((die) => readDieValue(die));
    }

    getMotionSnapshot(index: number): DiceBoxMotionSnapshot | null {
        const die = this.box.diceList[index];
        if (!die) return null;
        return {
            x: die.position.x,
            y: die.position.y,
            z: die.position.z,
            rotateX: die.rotation.x,
            rotateY: die.rotation.y,
            rotateZ: die.rotation.z,
        };
    }

    getPhysicsState(index: number, id: number, settled: boolean): DicePhysicsState | null {
        const motion = this.getMotionSnapshot(index);
        if (!motion) return null;
        const layout = this.getProjectedLayout(index, id) ?? this.getFallbackProjectedLayout(index, id);
        if (!layout) return null;
        return {
            id,
            layout,
            motion,
            settled,
            value: readDieValue(this.box.diceList[index]),
        };
    }

    private getFallbackProjectedLayout(index: number, id: number): DiceBoxProjectedLayout | null {
        const canvas = this.box.renderer?.domElement;
        const canvasWidth = canvas?.clientWidth || canvas?.width || this.container.clientWidth || 0;
        const canvasHeight = canvas?.clientHeight || canvas?.height || this.container.clientHeight || 0;
        if (canvasWidth <= 0 || canvasHeight <= 0) return null;

        const count = Math.max(1, this.box.diceList.length);
        const baseScale = this.styleProfile.baseScale ?? DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ?? 64;
        const size = Math.max(40, Math.min(baseScale * 0.9, Math.min(canvasWidth, canvasHeight) * 0.32));
        const spacing = Math.min(size * 1.18, Math.max(size * 0.9, canvasWidth / Math.max(2.5, count + 1)));
        const x = canvasWidth / 2 + (index - (count - 1) / 2) * spacing;
        const y = canvasHeight / 2;
        return {
            id,
            x,
            y,
            width: size,
            height: size,
            visualWidth: size,
            visualHeight: size,
            outlineX: x,
            outlineY: y,
            outlineWidth: size,
            outlineHeight: size,
            minX: x - size / 2,
            maxX: x + size / 2,
            minY: y - size / 2,
            maxY: y + size / 2,
            rotateX: 0,
            rotateY: 0,
            rotateZ: 0,
        };
    }

    getProjectedLayout(index: number, id: number): DiceBoxProjectedLayout | null {
        const die = this.box.diceList[index];
        const canvas = this.box.renderer?.domElement;
        const camera = this.box.camera;
        if (!die || !canvas || !camera) return null;

        die.updateMatrixWorld?.(true);
        (camera as { updateMatrixWorld?: (force?: boolean) => void }).updateMatrixWorld?.(true);
        const geometry = die.geometry;
        if (!geometry.boundingBox) {
            geometry.computeBoundingBox?.();
        }
        const bounds = geometry.boundingBox;
        if (!bounds) return null;

        const { min, max } = bounds;
        const corners = [
            [min.x, min.y, min.z],
            [min.x, min.y, max.z],
            [min.x, max.y, min.z],
            [min.x, max.y, max.z],
            [max.x, min.y, min.z],
            [max.x, min.y, max.z],
            [max.x, max.y, min.z],
            [max.x, max.y, max.z],
        ];

        const projectLocalPoint = (x: number, y: number, z: number): DiceBoxProjectedPoint => {
            const point = new Vector3(x, y, z);
            point.applyMatrix4(die.matrixWorld);
            const projected = point.project(camera) as { x: number; y: number; z: number };
            return {
                x: ((projected.x + 1) / 2) * canvas.clientWidth,
                y: ((1 - projected.y) / 2) * canvas.clientHeight,
            };
        };

        let minX = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        const projectedPoints: DiceBoxProjectedPoint[] = [];

        for (const [x, y, z] of corners) {
            const { x: screenX, y: screenY } = projectLocalPoint(x, y, z);
            projectedPoints.push({ x: screenX, y: screenY });
            minX = Math.min(minX, screenX);
            maxX = Math.max(maxX, screenX);
            minY = Math.min(minY, screenY);
            maxY = Math.max(maxY, screenY);
        }

        if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
            return null;
        }

        const visualWidth = Math.max(1, maxX - minX);
        const visualHeight = Math.max(1, maxY - minY);
        const width = Math.max(40, visualWidth);
        const height = Math.max(40, visualHeight);
        const halfWidth = width / 2;
        const halfHeight = height / 2;
        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;
        const faceOutline = computeProjectedFaceOutline(
            { min, max },
            die.matrixWorld,
            camera,
            canvas,
            projectLocalPoint,
        );
        const orientedBounds = computeProjectedOrientedBounds(
            faceOutline?.points ?? projectedPoints,
        );

        return {
            id,
            x: centerX,
            y: centerY,
            width,
            height,
            visualWidth,
            visualHeight,
            outlineX: faceOutline?.x ?? orientedBounds?.x ?? centerX,
            outlineY: faceOutline?.y ?? orientedBounds?.y ?? centerY,
            outlineWidth: faceOutline?.width ?? orientedBounds?.width ?? visualWidth,
            outlineHeight: faceOutline?.height ?? orientedBounds?.height ?? visualHeight,
            outlinePoints: faceOutline?.points,
            outlineRotateZ: orientedBounds?.rotateZ ?? die.rotation.z,
            minX: centerX - halfWidth,
            maxX: centerX + halfWidth,
            minY: centerY - halfHeight,
            maxY: centerY + halfHeight,
            rotateX: die.rotation.x,
            rotateY: die.rotation.y,
            rotateZ: die.rotation.z,
        };
    }

    private applyValues(values: number[], indices?: number[], commit = false): void {
        const targetIndices = indices ?? values.map((_, index) => index);
        let didChange = false;

        for (const index of targetIndices) {
            const die = this.box.diceList[index];
            const targetValue = values[index];
            if (!die || typeof targetValue !== 'number') continue;
            let currentValue = readDieValue(die);
            if (currentValue !== targetValue) {
                currentValue = ensureDieHasReadableValue(die);
                this.box.swapDiceFace(die, targetValue);
                didChange = true;
            }
            if (commit) {
                die.storeRolledValue('forced');
                if (readDieValue(die) !== targetValue) {
                    forceDieLastValue(die, targetValue);
                }
            }
        }

        if (didChange) {
            this.box.renderer.render(this.box.scene, this.box.camera);
        }
    }

    private captureDieTransforms(indices: number[]): Map<number, DiceBoxDieTransformSnapshot> {
        const snapshots = new Map<number, DiceBoxDieTransformSnapshot>();
        for (const index of indices) {
            const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
            if (!die) continue;
            const quaternion = die.quaternion as DiceBoxQuaternionLike | undefined;
            snapshots.set(index, {
                position: {
                    x: die.position.x,
                    y: die.position.y,
                    z: die.position.z,
                },
                quaternion: {
                    x: quaternion?.x ?? 0,
                    y: quaternion?.y ?? 0,
                    z: quaternion?.z ?? 0,
                    w: quaternion?.w ?? 1,
                },
                bodyType: die.body?.type,
                bodyMass: die.body?.mass,
            });
        }
        return snapshots;
    }

    private freezeDice(snapshots: Map<number, DiceBoxDieTransformSnapshot>): void {
        snapshots.forEach((snapshot, index) => {
            const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
            if (!die?.body) return;
            this.applyDieTransform(die, snapshot);
            die.body.type = 2;
            die.body.mass = 0;
            die.body.updateMassProperties?.();
            die.body.sleep?.();
        });
    }

    private restoreDieTransforms(snapshots: Map<number, DiceBoxDieTransformSnapshot>, keepFrozen: boolean): void {
        snapshots.forEach((snapshot, index) => {
            const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
            if (!die) return;
            this.applyDieTransform(die, snapshot);
            if (die.body && !keepFrozen) {
                if (typeof snapshot.bodyType === 'number') {
                    die.body.type = snapshot.bodyType;
                }
                if (typeof snapshot.bodyMass === 'number') {
                    die.body.mass = snapshot.bodyMass;
                }
                die.body.updateMassProperties?.();
                die.body.wakeUp?.();
            }
        });
        if (snapshots.size > 0) {
            this.box.renderer.render(this.box.scene, this.box.camera);
        }
    }

    private applyDieTransform(die: DiceBoxDieWithBody, snapshot: DiceBoxDieTransformSnapshot): void {
        die.position.set?.(snapshot.position.x, snapshot.position.y, snapshot.position.z);
        die.position.x = snapshot.position.x;
        die.position.y = snapshot.position.y;
        die.position.z = snapshot.position.z;

        const dieQuaternion = die.quaternion as DiceBoxQuaternionLike | undefined;
        this.setQuaternion(dieQuaternion, snapshot.quaternion);

        if (die.body) {
            this.setVector(die.body.position, snapshot.position);
            this.setQuaternion(die.body.quaternion, snapshot.quaternion);
            this.setVector(die.body.velocity, { x: 0, y: 0, z: 0 });
            this.setVector(die.body.angularVelocity, { x: 0, y: 0, z: 0 });
        }
        die.updateMatrixWorld?.(true);
    }

    private resolveHighlightDieIndex(highlight: DicePhysicsHighlightState): number {
        if (typeof highlight.dieIndex === 'number' && Number.isFinite(highlight.dieIndex)) {
            return Math.floor(highlight.dieIndex);
        }
        return Math.floor(highlight.dieId - 1);
    }

    private resolveHighlightScale(highlight: DicePhysicsHighlightState): number {
        const scale = typeof highlight.scale === 'number'
            ? highlight.scale
            : DEFAULT_DICE_HIGHLIGHT_SCALE[highlight.variant];
        return Number.isFinite(scale) && scale > 1 ? scale : DEFAULT_DICE_HIGHLIGHT_SCALE[highlight.variant];
    }

    private resolveHighlightOpacity(highlight: DicePhysicsHighlightState): number {
        const opacity = typeof highlight.opacity === 'number'
            ? highlight.opacity
            : DEFAULT_DICE_HIGHLIGHT_OPACITY[highlight.variant];
        if (!Number.isFinite(opacity)) return DEFAULT_DICE_HIGHLIGHT_OPACITY[highlight.variant];
        return Math.max(0.08, Math.min(1, opacity));
    }

    private syncDiceHighlightShells(): void {
        const desired = new Map<number, DicePhysicsHighlightState>();
        for (const highlight of this.diceHighlights) {
            const dieIndex = this.resolveHighlightDieIndex(highlight);
            if (dieIndex < 0) continue;
            desired.set(dieIndex, { ...highlight, dieIndex });
        }

        for (const dieIndex of Array.from(this.diceHighlightShells.keys())) {
            if (!desired.has(dieIndex)) {
                this.removeDiceHighlightShell(dieIndex);
            }
        }

        for (const [dieIndex, highlight] of desired.entries()) {
            const die = this.box.diceList[dieIndex];
            if (!die) {
                this.removeDiceHighlightShell(dieIndex);
                continue;
            }

            let shell = this.diceHighlightShells.get(dieIndex);
            if (!shell || shell.sourceDie !== die) {
                this.removeDiceHighlightShell(dieIndex);
                shell = this.createDiceHighlightShell(die, dieIndex, highlight);
                this.diceHighlightShells.set(dieIndex, shell);
            }

            this.configureDiceHighlightShell(shell, highlight);
            this.syncDiceHighlightShellTransform(shell, die);
        }
        this.updateCanvasHighlightDiagnostics();
    }

    private createDiceHighlightShell(
        die: DiceBoxDie,
        dieIndex: number,
        highlight: DicePhysicsHighlightState,
    ): DiceBoxHighlightShell {
        const color = (highlight.color ?? DEFAULT_DICE_HIGHLIGHT_COLORS[highlight.variant]) as DiceBoxColorRepresentation;
        const opacity = this.resolveHighlightOpacity(highlight);
        const material = this.createDiceHighlightMaterial(color, opacity);
        const mesh = (die as unknown as DiceBoxHighlightMesh).clone(false);
        mesh.name = `dice-highlight-shell-${dieIndex}-${highlight.variant}`;
        mesh.material = material;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = 100 + dieIndex;
        (mesh as { body?: unknown }).body = undefined;
        (this.box.scene as { add?: (object: unknown) => void }).add?.(mesh);
        return {
            dieId: highlight.dieId,
            dieIndex,
            sourceDie: die,
            variant: highlight.variant,
            mesh,
            material,
            scale: this.resolveHighlightScale(highlight),
            opacity,
            color,
        };
    }

    private createDiceHighlightMaterial(color: DiceBoxColorRepresentation, opacity: number): DiceBoxHighlightMaterial {
        const material = new ShaderMaterial({
            name: 'DiceHighlightShellMaterial',
            uniforms: {
                uColor: { value: new Color(color) },
                uOpacity: { value: opacity },
                uIntensity: { value: DEFAULT_DICE_HIGHLIGHT_INTENSITY.candidate },
                uOutlineOffset: { value: DEFAULT_DICE_HIGHLIGHT_OUTLINE_OFFSET.candidate },
            },
            vertexShader: DICE_HIGHLIGHT_VERTEX_SHADER,
            fragmentShader: DICE_HIGHLIGHT_FRAGMENT_SHADER,
            side: BackSide,
            transparent: true,
            depthTest: true,
            depthWrite: false,
            blending: AdditiveBlending,
            toneMapped: false,
        }) as DiceBoxHighlightMaterial;
        // DiceBox 0.0.12 内置的 Three r143 在编译前调用 onBuild。
        // 旧版 ShaderMaterial 在此阶段也不做处理，着色器和 uniforms 已在构造时提供。
        material.onBuild = () => {};
        material.opacity = opacity;
        return material;
    }

    private configureDiceHighlightMaterial(
        material: DiceBoxHighlightMaterial,
        color: DiceBoxColorRepresentation,
        opacity: number,
        variant: DicePhysicsHighlightVariant,
    ): void {
        material.name = 'DiceHighlightShellMaterial';
        material.uniforms.uColor.value.set(color);
        material.uniforms.uOpacity.value = opacity;
        material.uniforms.uIntensity.value = DEFAULT_DICE_HIGHLIGHT_INTENSITY[variant];
        material.uniforms.uOutlineOffset.value = DEFAULT_DICE_HIGHLIGHT_OUTLINE_OFFSET[variant];
        material.opacity = opacity;
        material.transparent = true;
        material.side = BackSide;
        material.depthTest = true;
        material.depthWrite = false;
        material.blending = AdditiveBlending;
        material.toneMapped = false;
        material.needsUpdate = true;
    }

    private configureDiceHighlightShell(
        shell: DiceBoxHighlightShell,
        highlight: DicePhysicsHighlightState,
    ): void {
        const color = (highlight.color ?? DEFAULT_DICE_HIGHLIGHT_COLORS[highlight.variant]) as DiceBoxColorRepresentation;
        const scale = this.resolveHighlightScale(highlight);
        const opacity = this.resolveHighlightOpacity(highlight);
        shell.dieId = highlight.dieId;
        shell.variant = highlight.variant;
        shell.scale = scale;
        shell.opacity = opacity;
        shell.color = color;
        shell.mesh.name = `dice-highlight-shell-${shell.dieIndex}-${highlight.variant}`;
        shell.mesh.visible = true;
        this.configureDiceHighlightMaterial(shell.material, color, opacity, highlight.variant);
    }

    private syncDiceHighlightShellTransform(shell: DiceBoxHighlightShell, die: DiceBoxDie): void {
        this.setVector(shell.mesh.position, {
            x: die.position.x,
            y: die.position.y,
            z: die.position.z,
        });
        const dieQuaternion = die.quaternion as DiceBoxQuaternionLike | undefined;
        if (dieQuaternion) {
            this.setQuaternion(shell.mesh.quaternion as DiceBoxQuaternionLike, {
                x: dieQuaternion.x ?? 0,
                y: dieQuaternion.y ?? 0,
                z: dieQuaternion.z ?? 0,
                w: dieQuaternion.w ?? 1,
            });
        } else {
            shell.mesh.rotation.set(die.rotation.x, die.rotation.y, die.rotation.z);
        }
        shell.mesh.scale.set(
            (die.scale?.x ?? 1) * shell.scale,
            (die.scale?.y ?? 1) * shell.scale,
            (die.scale?.z ?? 1) * shell.scale,
        );
        shell.mesh.updateMatrixWorld(true);
    }

    private removeDiceHighlightShell(dieIndex: number): void {
        const shell = this.diceHighlightShells.get(dieIndex);
        if (!shell) return;
        (this.box.scene as { remove?: (object: unknown) => void }).remove?.(shell.mesh);
        shell.material.dispose();
        this.diceHighlightShells.delete(dieIndex);
    }

    private clearDiceHighlightShells(): void {
        for (const dieIndex of Array.from(this.diceHighlightShells.keys())) {
            this.removeDiceHighlightShell(dieIndex);
        }
    }

    private updateCanvasHighlightDiagnostics(): void {
        const canvas = this.box.renderer?.domElement;
        if (!canvas) return;
        const candidateCount = this.diceHighlights.filter((highlight) => highlight.variant === 'candidate').length;
        const selectedCount = this.diceHighlights.filter((highlight) => highlight.variant === 'selected').length;
        canvas.dataset.diceHighlightRenderer = this.diceHighlights.length > 0 ? DICE_HIGHLIGHT_RENDERER : 'none';
        canvas.dataset.diceHighlightCount = String(this.diceHighlights.length);
        canvas.dataset.diceHighlightShellCount = String(this.diceHighlightShells.size);
        canvas.dataset.diceHighlightCandidateCount = String(candidateCount);
        canvas.dataset.diceHighlightSelectedCount = String(selectedCount);
    }

    private setVector(vector: DiceBoxVectorLike | undefined, value: { x: number; y: number; z: number }): void {
        if (!vector) return;
        vector.set?.(value.x, value.y, value.z);
        vector.x = value.x;
        vector.y = value.y;
        vector.z = value.z;
    }

    private setQuaternion(
        quaternion: DiceBoxQuaternionLike | undefined,
        value: { x: number; y: number; z: number; w: number },
    ): void {
        if (!quaternion) return;
        quaternion.set?.(value.x, value.y, value.z, value.w);
        quaternion.x = value.x;
        quaternion.y = value.y;
        quaternion.z = value.z;
        quaternion.w = value.w;
    }

    private disposeSceneResources(): void {
        const scene = this.box.scene;
        if (!scene?.traverse) return;

        scene.traverse((object: unknown) => {
            const candidate = object as {
                geometry?: { dispose?: () => void };
                material?: unknown;
            };
            candidate.geometry?.dispose?.();

            const materials = Array.isArray(candidate.material)
                ? candidate.material
                : [candidate.material];
            for (const material of materials) {
                const disposable = material as {
                    dispose?: () => void;
                    map?: { dispose?: () => void };
                    normalMap?: { dispose?: () => void };
                    roughnessMap?: { dispose?: () => void };
                    metalnessMap?: { dispose?: () => void };
                    emissiveMap?: { dispose?: () => void };
                    bumpMap?: { dispose?: () => void };
                    alphaMap?: { dispose?: () => void };
                } | undefined;
                disposable?.map?.dispose?.();
                disposable?.normalMap?.dispose?.();
                disposable?.roughnessMap?.dispose?.();
                disposable?.metalnessMap?.dispose?.();
                disposable?.emissiveMap?.dispose?.();
                disposable?.bumpMap?.dispose?.();
                disposable?.alphaMap?.dispose?.();
                disposable?.dispose?.();
            }
        });
    }

    private async rollWithThirdPartyDefault(values: number[]): Promise<void> {
        await this.box.roll(createNotation(values, this.getDieType()));
    }

    // Use the same Cannon bodies and world as dice-box. Solve first so the rule
    // result can be assigned to the upper face before any frame becomes visible.
    private async playRigidTray(values: number[], indices: number[]): Promise<boolean> {
        const runtime = this.box as unknown as {
            world?: { step: (dt: number) => void; contacts?: { bi: unknown; bj: unknown }[] };
            animstate: string;
            rolling: boolean;
            running: boolean;
            onRollComplete?: (result: unknown) => void;
        };
        const world = runtime.world;
        if (!world?.step || !indices.length) return false;
        const dice = this.box.diceList as DiceBoxDieWithBody[];
        const rolling = indices.map(i => dice[i]);
        if (!rolling.every(die => die?.body?.position && die.body.quaternion)) return false;
        const canvas = this.box.renderer.domElement;
        const locked = this.captureDieTransforms(dice.map((_, i) => i).filter(i => !indices.includes(i)));
        const starts = this.captureDieTransforms(indices);
        const size = this.styleProfile.baseScale ?? 90;
        const dt = 1 / 120;
        const width = this.worldBounds.width || this.container.clientWidth;
        const height = this.worldBounds.height || this.container.clientHeight;
        const reroll = locked.size > 0 || this.debugAnimationStage === 'reroll-start';
        const count = indices.length;
        // Larger pools launch in two staggered rows to avoid piling up along a single rail.
        const widePool = count > 4;
        const cols = Math.min(widePool ? Math.ceil(count / 2) : count, Math.max(1, Math.floor(width * 1.62 / (size * 1.7))));
        const rows = Math.ceil(count / cols);
        const strength = (this.styleProfile.strength ?? .24) / .24;
        const oldState = runtime.animstate;
        const token = ++this.trayGeneration;
        this.freezeDice(locked);
        runtime.animstate = 'simulate';
        type Pose = { position: {x:number; y:number; z:number}; quaternion: Quaternion };
        let frames: Pose[][] = [];
        let collisions = 0;
        let best = -Infinity;
        try {
            for (let attempt = 0; attempt < 6; attempt++) {
                // Positive Y is the far edge of the tabletop.
                const sign = -1;
                const bodies = rolling.map(die => die.body!);
                bodies.forEach((body, i) => {
                    const initial = starts.get(indices[i])!;
                    const lane = i % cols - (Math.min(cols, count - Math.floor(i / cols) * cols) - 1) / 2;
                    const row = Math.floor(i / cols) - (rows - 1) / 2;
                    const spread = Math.min(size * (widePool ? 2.42 : 1.96), width * 1.55 / cols);
                    const x = reroll ? initial.position.x : lane * spread;
                    const y = reroll ? initial.position.y : row * Math.min(size * 1.88, height * 1.55 / rows);
                    const radius = size * .97;
                    const bounded = (p:number, h:number) => clampNumber(p, -Math.max(0,h*.85-radius),Math.max(0,h*.85-radius));
                    const z = reroll ? initial.position.z : size * (1.12 + Math.random() * .67 + Math.floor(i / cols) * .4);
                    body.wakeUp?.();
                    this.setVector(body.position, { x:reroll ? x : bounded(x,width), y:reroll ? y : bounded(widePool ? y : y - sign*height*.22,height), z });
                    const speed = Math.sqrt(3920 * size) * (widePool ? .45 : 1);
                    this.setVector(body.velocity, {
                        x: speed * strength * ((Math.random()-.5)*1.25 - lane*.19),
                        y: speed * strength * (reroll ? (Math.random()-.5)*.8 : sign*(.92 + Math.random()*.7)),
                        z: speed * (reroll ? 1.6 : .46 + Math.random()*.48),
                    });
                    this.setVector(body.angularVelocity, {
                        x: sign * (10 + Math.random()*10), y:(Math.random()-.5)*31, z:(Math.random()-.5)*19,
                    });
                    const q = reroll ? initial.quaternion : new Quaternion().random();
                    this.setQuaternion(body.quaternion, q);
                    body.aabbNeedsUpdate = true;
                });
                const samples: Pose[][] = [];
                const pairs = new Set<string>();
                let quiet = 0;
                for (let tick=0; tick<360; tick++) {
                    samples.push(bodies.map(body => {
                        const p = body.position!, q = body.quaternion!;
                        return {position:{x:p.x,y:p.y,z:p.z}, quaternion:new Quaternion(q.x,q.y,q.z,q.w).normalize()};
                    }));
                    if (quiet >= 12) break;
                    world.step(dt);
                    for (const c of world.contacts ?? []) {
                        const a = dice.findIndex(die => die.body === c.bi);
                        const b = dice.findIndex(die => die.body === c.bj);
                        if (a >= 0 && b >= 0) pairs.add(Math.min(a,b)+'-'+Math.max(a,b));
                    }
                    quiet = bodies.every(b => {
                        const v=b.velocity!, w=b.angularVelocity!;
                        return Math.hypot(v.x,v.y,v.z)<4 && Math.hypot(w.x,w.y,w.z)<.07;
                    }) ? quiet+1 : 0;
                }
                const last = samples[samples.length-1];
                let quality = quiet >= 12 ? 0 : -100;
                last.forEach(({position:p,quaternion:q},i) => {
                    const up = new Vector3(0,0,1).applyQuaternion(q.clone().invert());
                    if (Math.max(Math.abs(up.x), Math.abs(up.y), Math.abs(up.z)) < .997 || p.z > size*.86) quality -= 50;
                    if (Math.abs(p.x)+size*.77>width*.94 || Math.abs(p.y)+size*.77>height*.94) quality -= 2;
                    for (const {position:o} of last.slice(0,i)) {
                        if (Math.hypot(p.x-o.x,p.y-o.y)<size*1.40) quality -= 3;
                    }
                });
                if (quality > best) {
                    frames = samples;
                    collisions = pairs.size;
                    best = quality;
                }
                if (best >= 0) break;
            }
            if (!frames.length) return false;
            const last = frames[frames.length-1];
            const apply = (frame:Pose[]) => frame.forEach((pose,i) => {
                this.applyDieTransform(rolling[i],pose);
                rolling[i].body!.aabbNeedsUpdate = true;
            });
            apply(last);
            // Rotate the entire path by one symmetry of the cube in local space.
            // This changes the labels only. Every corner follows the same path.
            last.forEach(({quaternion:q}, i) => {
                const face = this.getFaceNormalForValue(rolling[i],values[indices[i]]);
                if (!face) return;
                const local = new Vector3(0,0,1).applyQuaternion(q.clone().invert());
                const top = new Vector3(Math.round(local.x),Math.round(local.y),Math.round(local.z)).normalize();
                const adjust = new Quaternion().setFromUnitVectors(face.normalize(),top);
                for(const sample of frames) sample[i].quaternion.multiply(adjust).normalize();
            });
            apply(last);
            for (const die of rolling) die.storeRolledValue('physics');
            this.rigidLanded = true;
            const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            apply(reduced ? last : frames[0]);
            this.applyCurrentSkins();
            this.syncDiceHighlightShells();
            canvas.dataset.throwMotion = 'cannon-fixed-step';
            canvas.dataset.throwSteps = String(frames.length - 1);
            canvas.dataset.throwPairs = String(collisions);
            canvas.dataset.throwQuality = String(best);
            this.setDebugAnimationStage('rigid-throw-replay');
            const draw = (sample:Pose[]) => {
                apply(sample);
                this.syncDiceHighlightShells();
                this.box.renderer.render(this.box.scene,this.box.camera);
            };
            if (!reduced) {
                draw(frames[0]);
                let previous = performance.now(), elapsed = 0, displayed = 0, rendered = 1;
                await new Promise<void>((resolve,reject) => {
                    let raf = 0, timer = 0;
                    const next = () => {
                        window.clearTimeout(timer);
                        window.cancelAnimationFrame(raf);
                        if (token !== this.trayGeneration) return resolve();
                        try {
                            // Advance by at most four physical samples per presented frame. A shader
                            // compilation stall must not consume the entire flight and first bounce.
                            const now = performance.now();
                            elapsed += document.hidden ? now - previous : Math.min(1000 * dt * 4, now - previous);
                            previous = now;
                            const n = Math.floor(elapsed / (1000 * dt));
                            if (n >= frames.length-1) {
                                canvas.dataset.throwDisplayedFrames = String(rendered + 1);
                                return resolve();
                            }
                            if (n > displayed) {
                                draw(frames[n]);
                                displayed = n;
                                rendered++;
                            }
                            raf = window.requestAnimationFrame(next);
                            timer = window.setTimeout(next, 260);
                        } catch (e) { reject(e); }
                    };
                    next();
                });
            }
            if (token !== this.trayGeneration) return true;
            draw(last);
            this.applyValues(values,indices,true);
            this.setDebugAnimationStage('rigid-throw-complete');
            if (!reroll) {
                const result = createControlledRollCompleteResult(values,this.getDieType());
                runtime.onRollComplete?.(result);
                document.dispatchEvent(new CustomEvent('rollComplete',{detail:result}));
            }
            return true;
        } finally {
            if (token === this.trayGeneration) {
                this.restoreDieTransforms(locked,false);
                runtime.animstate=oldState;
                runtime.rolling=false;
                runtime.running=false;
            }
        }
    }

    private async rollWithContainedThrow(values: number[]): Promise<boolean> {
        const runtime = this.box as DiceBoxInternalRuntime;
        if (!runtime.startClickThrow || !runtime.spawnDice) {
            this.setDebugAnimationStage('contained-throw-unavailable');
            return false;
        }

        const previousStrength = runtime.strength;
        let notationVectors: DiceBoxInternalNotationVector | null;
        try {
            runtime.strength = this.resolveContainedThrowStrength();
            notationVectors = runtime.startClickThrow(createNotation(values, this.getDieType()));
        } finally {
            runtime.strength = previousStrength;
        }
        const vectors = notationVectors?.vectors;
        if (!notationVectors || !Array.isArray(vectors) || vectors.length === 0) {
            this.setDebugAnimationStage('contained-throw-vectors-unavailable');
            return false;
        }

        this.setDebugAnimationStage('contained-throw-simulate-start');
        this.constrainThrowVectorsToVisibleTray(vectors);
        runtime.notationVectors = notationVectors;
        this.clear();
        for (const vector of vectors) {
            runtime.spawnDice(vector);
        }
        if (this.styleProfile.rigidTray && await this.playRigidTray(values, vectors.map((_, i) => i))) return true;
        // Seed the third-party bodies before the deterministic visible tween.
        // The library's synchronous loop can otherwise spin forever when a die
        // never reports sleep in WebGL/headless timing, so cap this preparation
        // pass and keep the visible tween as the authoritative presentation.
        const previousIterationLimit = runtime.iterationLimit;
        const boundedIterationLimit = Number.isFinite(previousIterationLimit)
            ? Math.min(Math.max(previousIterationLimit as number, 1), 240)
            : 240;
        runtime.iterationLimit = boundedIterationLimit;
        try {
            runtime.simulateThrow?.();
            this.setDebugAnimationStage('contained-throw-simulate-complete');
        } finally {
            runtime.iterationLimit = previousIterationLimit;
            runtime.steps = 0;
            runtime.iteration = 0;
        }

        this.applyValues(values, undefined, true);
        this.applyCurrentSkins();
        this.syncDiceHighlightShells();
        this.stabilizeProjectedDiceLayout();
        const targetSnapshots = this.captureDieTransforms(
            vectors.map((_, index) => index),
        );
        vectors.forEach((vector, index) => {
            const die = this.box.diceList[index];
            if (die) {
                runtime.spawnDice?.(vector, die);
            }
        });
        this.applyValues(values, undefined, false);
        this.applyCurrentSkins();
        this.syncDiceHighlightShells();
        this.renderFrame();
        try {
            await this.playContainedRollToSettledTransforms(targetSnapshots, 1500);
            this.setDebugAnimationStage('contained-throw-visible-animation-complete');
        } catch {
            // 动画帧回调可能在 promise 执行器外抛错；这里收口权威结果，避免永久停在运动中。
            this.setDebugAnimationStage('contained-throw-visible-animation-recovered');
            this.applyValues(values, undefined, true);
            this.applyCurrentSkins();
            this.syncDiceHighlightShells();
            this.finalizeSettledFrame();
            this.renderFrame();
        }
        this.applyValues(values, undefined, true);
        this.applyCurrentSkins();
        this.syncDiceHighlightShells();
        this.renderFrame();

        runtime.rolling = false;
        runtime.running = false;
        const result = createControlledRollCompleteResult(values, this.getDieType());
        runtime.onRollComplete?.(result);
        if (typeof document !== 'undefined') {
            document.dispatchEvent(new CustomEvent('rollComplete', { detail: result }));
        }
        this.setDebugAnimationStage('contained-throw-complete');
        return true;
    }

    private async playContainedRollToSettledTransforms(
        targetSnapshots: Map<number, DiceBoxDieTransformSnapshot>,
        durationMs = 1500,
    ): Promise<void> {
        const snapshots: DiceBoxVisibleRollSnapshot[] = Array.from(targetSnapshots.entries())
            .map(([index, end], order): DiceBoxVisibleRollSnapshot | null => {
                const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
                const quaternion = die?.quaternion as DiceBoxQuaternionLike | undefined;
                if (!die) return null;
                return {
                    die,
                    startPosition: {
                        x: die.position.x,
                        y: die.position.y,
                        z: die.position.z,
                    },
                    startQuaternion: {
                        x: quaternion?.x ?? 0,
                        y: quaternion?.y ?? 0,
                        z: quaternion?.z ?? 0,
                        w: quaternion?.w ?? 1,
                    },
                    end,
                    order,
                };
            })
            .filter((snapshot): snapshot is DiceBoxVisibleRollSnapshot => Boolean(snapshot));
        if (snapshots.length === 0) return;

        const baseScale = this.styleProfile.baseScale ?? DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ?? 64;
        const lift = Math.max(2.4, Math.min(5.2, baseScale * 0.06));
        const sideTravel = Math.max(2.4, Math.min(5.6, baseScale * 0.07));
        const reducedMotion = typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const throwTravel = reducedMotion ? 0 : baseScale * Math.max(0, Math.min(2.4, this.styleProfile.throwTravelDiceSizes ?? 0));
        const throwBounce = reducedMotion ? 0 : baseScale * Math.max(0, Math.min(0.5, this.styleProfile.throwBounceDiceSizes ?? 0));
        const duration = Math.max(360, durationMs);
        const startedAt = performance.now();
        const canvas = this.box.renderer?.domElement;
        const canvasWidth = canvas?.clientWidth || canvas?.width || 0;
        const canvasHeight = canvas?.clientHeight || canvas?.height || 0;
        const motionScreenMargin = Math.max(2, Math.min(6, baseScale * 0.06));

        await new Promise<void>((resolve, reject) => {
            let frameId: number | null = null;
            let timerId: number | null = null;
            let watchdogId: number | null = null;
            let completed = false;
            const fail = (error: unknown) => {
                if (completed) return;
                completed = true;
                clearScheduledStep();
                if (watchdogId !== null) {
                    window.clearTimeout(watchdogId);
                    watchdogId = null;
                }
                reject(error);
            };
            const clearScheduledStep = () => {
                if (frameId !== null) {
                    window.cancelAnimationFrame(frameId);
                    frameId = null;
                }
                if (timerId !== null) {
                    window.clearTimeout(timerId);
                    timerId = null;
                }
            };
            const scheduleStep = () => {
                frameId = window.requestAnimationFrame(step);
                timerId = window.setTimeout(() => step(), 33);
            };
            const step = () => {
                if (completed) return;
                try {
                    clearScheduledStep();
                    // 调度频率只决定绘制次数；运动时长统一由单调时钟决定，不能随显示器刷新率缩短。
                    const progress = clampNumber((performance.now() - startedAt) / duration, 0, 1);
                    const eased = progress < 0.5
                        ? 2 * progress * progress
                        : 1 - Math.pow(-2 * progress + 2, 2) / 2;
                    const liftPulse = Math.sin(progress * Math.PI);

                    for (const snapshot of snapshots) {
                        const direction = snapshot.order % 2 === 0 ? 1 : -1;
                        const travelDirection = snapshots.length === 1 ? -1
                            : (snapshot.order - (snapshots.length - 1) / 2) / ((snapshots.length - 1) / 2);
                        const wobble = Math.sin(progress * Math.PI * 2) * sideTravel * (1 - progress);
                        const nextPosition = {
                            x: snapshot.startPosition.x + (snapshot.end.position.x - snapshot.startPosition.x) * eased + wobble * direction
                                + throwTravel * travelDirection * (1 - eased),
                            y: snapshot.startPosition.y + (snapshot.end.position.y - snapshot.startPosition.y) * eased + wobble * 0.42,
                            z: snapshot.startPosition.z + (snapshot.end.position.z - snapshot.startPosition.z) * eased + lift * liftPulse
                                + throwBounce * Math.abs(Math.sin(progress * Math.PI * 3)) * (1 - progress),
                        };
                        this.setVector(snapshot.die.position, nextPosition);
                        const startQuaternion = new Quaternion(
                            snapshot.startQuaternion.x,
                            snapshot.startQuaternion.y,
                            snapshot.startQuaternion.z,
                            snapshot.startQuaternion.w,
                        );
                        const endQuaternion = new Quaternion(
                            snapshot.end.quaternion.x,
                            snapshot.end.quaternion.y,
                            snapshot.end.quaternion.z,
                            snapshot.end.quaternion.w,
                        );
                        const currentQuaternion = startQuaternion.slerp(endQuaternion, eased);
                        const tumble = new Quaternion().setFromAxisAngle(
                            new Vector3(1, 1, 0.35).normalize(),
                            Math.sin(progress * Math.PI) * Math.PI * 1.35,
                        );
                        currentQuaternion.multiply(tumble);
                        this.setQuaternion(snapshot.die.quaternion as DiceBoxQuaternionLike | undefined, currentQuaternion);
                        if (snapshot.die.body) {
                            this.setVector(snapshot.die.body.position, nextPosition);
                            this.setQuaternion(snapshot.die.body.quaternion, currentQuaternion);
                            this.setVector(snapshot.die.body.velocity, { x: 0, y: 0, z: 0 });
                            this.setVector(snapshot.die.body.angularVelocity, { x: 0, y: 0, z: 0 });
                            snapshot.die.body.aabbNeedsUpdate = true;
                        }
                        snapshot.die.updateMatrixWorld?.(true);
                        if (canvasWidth > 0 && canvasHeight > 0) {
                            this.keepProjectedDieInsideCanvas(
                                snapshot.die,
                                canvasWidth,
                                canvasHeight,
                                motionScreenMargin,
                            );
                        }
                    }

                    this.box.scene?.updateMatrixWorld?.(true);
                    this.syncDiceHighlightShells();
                    this.renderFrame();

                    if (progress >= 1) {
                        completed = true;
                        targetSnapshots.forEach((snapshot, index) => {
                            const die = this.box.diceList[index] as DiceBoxDieWithBody | undefined;
                            if (!die) return;
                            this.applyDieTransform(die, snapshot);
                            if (die.body) {
                                if (typeof snapshot.bodyType === 'number') {
                                    die.body.type = snapshot.bodyType;
                                }
                                if (typeof snapshot.bodyMass === 'number') {
                                    die.body.mass = snapshot.bodyMass;
                                }
                                die.body.updateMassProperties?.();
                                die.body.sleep?.();
                            }
                        });
                        this.box.scene?.updateMatrixWorld?.(true);
                        this.syncDiceHighlightShells();
                        this.renderFrame();
                        if (watchdogId !== null) {
                            window.clearTimeout(watchdogId);
                            watchdogId = null;
                        }
                        resolve();
                        return;
                    }

                    scheduleStep();
                } catch (error) {
                    fail(error);
                }
            };
            watchdogId = window.setTimeout(() => {
                fail(new Error(`contained dice animation timed out after ${duration + 1200}ms`));
            }, duration + 1200);
            step();
        });
    }

    private constrainThrowVectorsToVisibleTray(vectors: DiceBoxThrowVector[]): void {
        const baseScale = this.styleProfile.baseScale ?? DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ?? 90;
        const bounds = this.resolveVisibleTrayBounds();
        const count = Math.max(1, vectors.length);
        const halfX = Math.max(baseScale * 0.72, bounds.width * 0.26);
        const halfY = Math.max(baseScale * 0.58, bounds.height * 0.24);
        const laneSpacing = Math.min(
            baseScale * 0.74,
            Math.max(baseScale * 0.48, bounds.width / Math.max(3.2, count + 1.4)),
        );
        const startRowY = -Math.min(halfY * 0.28, baseScale * 0.28);
        const throwHeight = Math.max(
            baseScale * 0.12,
            Math.min(baseScale * 0.19, Math.min(bounds.width, bounds.height) * 0.045),
        );
        const maxVelocityX = Math.max(baseScale * 0.22, bounds.width * 0.09);
        const maxVelocityY = Math.max(baseScale * 0.18, bounds.height * 0.075);
        const verticalVelocity = -Math.max(1.55, baseScale * 0.032);
        const maxAngularVelocity = Math.max(4.4, baseScale * 0.075);

        vectors.forEach((vector, index) => {
            // 原生spawn按轴角直接生成四元数；随机轴须先归一，避免首帧把旋转变成几何缩放。
            if (vector.axis) {
                const unitAxis = new Vector3(vector.axis.x, vector.axis.y, vector.axis.z).normalize();
                this.setVector(vector.axis, unitAxis);
            }
            const orderOffset = index - (count - 1) / 2;
            const targetX = clampNumber(orderOffset * laneSpacing, -halfX, halfX);
            const targetY = clampNumber(
                startRowY + (index % 2 === 0 ? -1 : 1) * Math.min(baseScale * 0.08, halfY * 0.12),
                -halfY,
                halfY,
            );
            if (vector.pos) {
                this.setVector(vector.pos, {
                    x: targetX,
                    y: targetY,
                    z: throwHeight + (index % 3) * baseScale * 0.012,
                });
            }
            if (vector.velocity) {
                const scaledVelocity = {
                    x: -targetX * 0.56 + (index % 2 === 0 ? 1 : -1) * baseScale * 0.07,
                    y: -targetY * 0.5 + Math.sin(index + 1) * baseScale * 0.055,
                };
                this.setVector(vector.velocity, {
                    x: clampNumber(scaledVelocity.x, -maxVelocityX, maxVelocityX),
                    y: clampNumber(scaledVelocity.y, -maxVelocityY, maxVelocityY),
                    z: verticalVelocity,
                });
            }
            if (vector.angle) {
                this.setVector(vector.angle, {
                    x: clampNumber(vector.angle.x * 0.58, -maxAngularVelocity, maxAngularVelocity),
                    y: clampNumber(vector.angle.y * 0.58, -maxAngularVelocity, maxAngularVelocity),
                    z: clampNumber(vector.angle.z * 0.58, -maxAngularVelocity, maxAngularVelocity),
                });
            }
        });
    }

    private resolveContainedThrowStrength(): number {
        const configuredStrength = resolveFiniteNumber(
            this.styleProfile.strength,
            DEFAULT_DICE_BOX_STYLE_PROFILE.strength ?? 1,
        );
        return clampNumber(configuredStrength, 0.08, 0.32);
    }

    private keepProjectedDieInsideCanvas(
        die: DiceBoxDieWithBody,
        canvasWidth: number,
        canvasHeight: number,
        margin: number,
    ): void {
        const layout = this.getProjectedLayout(this.box.diceList.indexOf(die), -1);
        if (!layout) return;
        const visualWidth = layout.visualWidth ?? layout.width;
        const visualHeight = layout.visualHeight ?? layout.height;
        let dx = 0;
        let dy = 0;

        if (layout.x - visualWidth / 2 < margin) {
            dx = margin - (layout.x - visualWidth / 2);
        } else if (layout.x + visualWidth / 2 > canvasWidth - margin) {
            dx = canvasWidth - margin - (layout.x + visualWidth / 2);
        }
        if (layout.y - visualHeight / 2 < margin) {
            dy = margin - (layout.y - visualHeight / 2);
        } else if (layout.y + visualHeight / 2 > canvasHeight - margin) {
            dy = canvasHeight - margin - (layout.y + visualHeight / 2);
        }
        if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) return;
        this.translateDieByScreenDelta(die, layout, dx, dy, canvasWidth, canvasHeight);
    }

    private resolveVisibleTrayBounds(): DiceBoxWorldBounds {
        const runtimeDisplay = (this.box as unknown as {
            display?: { containerWidth?: number; containerHeight?: number };
        }).display;
        const width =
            this.worldBounds.width ||
            this.container.clientWidth ||
            runtimeDisplay?.containerWidth ||
            DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ||
            90;
        const height =
            this.worldBounds.height ||
            this.container.clientHeight ||
            runtimeDisplay?.containerHeight ||
            DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ||
            90;
        return {
            width: Math.max(1, width),
            height: Math.max(1, height),
        };
    }

    private async restoreDiceWithoutVisibleThrow(values: number[]): Promise<void> {
        const box = this.box as DiceBoxInternalRuntime;
        const notationVectors = box.startClickThrow?.(createNotation(values, this.getDieType()));
        const vectors = notationVectors?.vectors;
        if (!notationVectors || !Array.isArray(vectors) || vectors.length === 0 || !box.spawnDice || !box.simulateThrow) {
            await this.rollWithThirdPartyDefault(values);
            return;
        }

        this.applyPrimarySkinToDicePreset();
        box.notationVectors = notationVectors;
        this.clear();
        for (const vector of vectors) {
            box.spawnDice(vector);
        }
        box.simulateThrow();
        box.iteration = 0;
        box.steps = 0;
        vectors.forEach((vector, index) => {
            const die = this.box.diceList[index];
            if (die) {
                box.spawnDice?.(vector, die);
            }
        });
        this.applyValues(values, undefined, true);
        this.applyCurrentSkins();
        this.finalizeSettledFrame();
    }

    private applyPrimarySkinToDicePreset(): boolean {
        const primarySkin = this.dieSkins.find(Boolean);
        if (!primarySkin || this.activePresetSkinId === primarySkin.id) return false;

        const preset = this.box.DiceFactory?.get(this.getDieType());
        if (!preset) return false;

        const presetValues = Array.isArray(preset.values)
            ? preset.values
            : Array.from({ length: Number(this.getDieType().slice(1)) }, (_, index) => index + 1);
        const faceOffset = this.getFaceMaterialOffset();
        const labels = Array.from({ length: presetValues.length + faceOffset }, () => '');
        for (const [valueIndex, faceValue] of presetValues.entries()) {
            const label = primarySkin.faceLabels?.[Number(faceValue)];
            labels[valueIndex + faceOffset] = typeof label === 'string' ? label : '';
        }
        // Full-face canvas skins must clear dice-box's default symbol labels to avoid
        // drawing an extra layer, while explicit text-label skins may opt back in.
        preset.labels = labels;
        if (this.box.DiceFactory?.materials_cache) {
            this.box.DiceFactory.materials_cache = {};
        }
        this.activePresetSkinId = primarySkin.id;
        return true;
    }

    private rebuildExistingDicePresetMaterials(): void {
        const preset = this.box.DiceFactory?.get?.(this.getDieType());
        const createMaterials = this.box.DiceFactory?.createMaterials?.bind(this.box.DiceFactory);
        const baseScale = this.styleProfile.baseScale ?? DEFAULT_DICE_BOX_STYLE_PROFILE.baseScale ?? 90;
        if (!preset || !createMaterials || this.box.diceList.length === 0) return;

        this.box.diceList.forEach((die) => {
            if (die.notation?.type !== this.getDieType()) return;
            const materials = createMaterials(preset, baseScale / 2, 1);
            if (!materials.length) return;
            die.material = materials;
            materials.forEach((material) => this.normalizeFaceMaterial(material));
        });
    }

    private applyCurrentSkins(): void {
        let didChange = false;

        this.box.diceList.forEach((die, dieIndex) => {
            const skin = this.dieSkins[dieIndex] ?? this.dieSkins.find(Boolean);
            if (!skin) return;
            if (this.applySkinToDie(die, skin)) {
                didChange = true;
            }
        });

        if (didChange) {
            this.box.renderer.render(this.box.scene, this.box.camera);
        }
    }

    /** 原生十面骰仅有一个边缘材质，其余受支持骰型有两个。与库的swapDiceFace使用同一索引语义。 */
    private getFaceMaterialOffset(): number {
        return this.getDieType() === 'd10' ? 1 : 2;
    }

    private getFaceValueForMaterialIndex(materialIndex: number): number | null {
        const preset = this.box.DiceFactory?.get?.(this.getDieType());
        const values = preset?.values ?? Array.from({ length: Number(this.getDieType().slice(1)) }, (_, index) => index + 1);
        const valueIndex = materialIndex - this.getFaceMaterialOffset();
        const value = values[valueIndex];
        return typeof value === 'number' ? value : null;
    }

    private getMaterialIndexForFaceValue(faceValue: number): number | null {
        const preset = this.box.DiceFactory?.get?.(this.getDieType());
        const values = preset?.values ?? Array.from({ length: Number(this.getDieType().slice(1)) }, (_, index) => index + 1);
        const valueIndex = values.indexOf(faceValue);
        return valueIndex >= 0 ? valueIndex + this.getFaceMaterialOffset() : null;
    }

    private getFaceNormalForValue(die: DiceBoxDie, faceValue: number): Vector3 | null {
        const materialIndex = this.getMaterialIndexForFaceValue(faceValue);
        if (!materialIndex) return null;

        const groupIndex = die.geometry.groups?.findIndex((group) => group.materialIndex === materialIndex) ?? -1;
        if (groupIndex < 0) return null;

        return this.getGroupAverageNormal(die.geometry, groupIndex);
    }

    private getGroupAverageNormal(geometry: DiceBoxDie['geometry'], groupIndex: number): Vector3 | null {
        const group = geometry.groups?.[groupIndex];
        const normalArray = geometry.getAttribute?.('normal')?.array;
        if (!group || !normalArray) return null;

        const indexArray = geometry.index?.array;
        const vertexCount = Math.floor(normalArray.length / 3);
        const startVertex = typeof group.start === 'number'
            ? Math.max(0, Math.floor(group.start))
            : groupIndex * 3;
        const count = typeof group.count === 'number'
            ? Math.max(1, Math.floor(group.count))
            : 3;
        const normal = new Vector3(0, 0, 0);
        const addVertexNormal = (vertex: number) => {
            if (vertex < 0 || vertex >= vertexCount) return;
            const offset = vertex * 3;
            normal.add(new Vector3(
                Number(normalArray[offset] ?? 0),
                Number(normalArray[offset + 1] ?? 0),
                Number(normalArray[offset + 2] ?? 0),
            ));
        };

        if (indexArray) {
            const endIndex = Math.min(indexArray.length, startVertex + count);
            for (let indexOffset = startVertex; indexOffset < endIndex; indexOffset += 1) {
                addVertexNormal(Number(indexArray[indexOffset] ?? -1));
            }
        } else {
            const endVertex = Math.min(vertexCount, startVertex + count);
            for (let vertex = startVertex; vertex < endVertex; vertex += 1) {
                addVertexNormal(vertex);
            }
        }

        if (normal.lengthSq() === 0) return null;
        return normal.normalize();
    }

    private applySkinToDie(die: DiceBoxDie, skin: DiceBoxDieSkin): boolean {
        let materials = Array.isArray(die.material) ? die.material : [die.material];
        let didChange = false;

        if (skin.preferPresetMaterials) {
            for (const material of materials) {
                this.normalizeFaceMaterial(material);
            }
            return false;
        }

        this.ensureIndependentMaterials(die);
        materials = Array.isArray(die.material) ? die.material : [die.material];

        const edgeCanvas = skin.edgeCanvas;
        const faceMaterialIndexes = materials
            .map((_, materialIndex) => materialIndex)
            .filter((materialIndex) => materialIndex >= this.getFaceMaterialOffset());
        for (const materialIndex of faceMaterialIndexes) {
            const material = materials[materialIndex];
            const faceValue = this.getFaceValueForMaterialIndex(materialIndex);
            if (faceValue === null) continue;
            const canvas = skin.faceCanvases[faceValue] ?? edgeCanvas;
            if (!material || !canvas) continue;

            if (this.updateExistingMaterialMap(material, canvas)) {
                didChange = true;
            }
        }

        if (edgeCanvas) {
            for (const [materialIndex, material] of materials.entries()) {
                if (materialIndex >= this.getFaceMaterialOffset()) continue;
                if (this.updateExistingMaterialMap(material, edgeCanvas)) {
                    didChange = true;
                }
            }
        }

        for (const material of materials) {
            this.normalizeFaceMaterial(material);
        }
        return didChange;
    }

    private ensureIndependentMaterials(die: DiceBoxDie): void {
        const materials = Array.isArray(die.material) ? die.material : [die.material];
        die.material = materials.map((material) => {
            const clone = material.clone?.() ?? material;
            if (material.map?.clone) {
                clone.map = material.map.clone();
            }
            return clone;
        });
    }

    private updateExistingMaterialMap(material: DiceBoxMaterialInstance | undefined, canvas: HTMLCanvasElement): boolean {
        if (!material) return false;
        if (!material.map) return false;
        material.map.image = canvas;
        material.map.flipY = false;
        material.map.generateMipmaps = true;
        material.map.minFilter = LinearMipmapLinearFilter;
        material.map.magFilter = LinearFilter;
        material.map.colorSpace = SRGBColorSpace;
        material.map.needsUpdate = true;
        this.normalizeFaceMaterial(material);
        return true;
    }

    private normalizeFaceMaterial(material?: DiceBoxMaterialInstance): void {
        if (!material) return;
        material.color?.set?.(0xffffff);
        material.emissive?.set?.(0x000000);
        material.emissiveIntensity = 0;
        material.roughness = 0.52;
        material.metalness = 0.04;
        material.envMapIntensity = 0.35;
        material.bumpMap = null;
        material.opacity = 1;
        material.transparent = false;
        material.alphaTest = 0;
        material.depthTest = true;
        material.depthWrite = true;
        material.needsUpdate = true;
    }

}
