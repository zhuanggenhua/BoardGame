import type { DiceBoxDieSkin, DiceBoxStyleProfile } from "../../lib/dice-box-threejs/engine";
import type { DicePhysicsProjectedLayout } from "../../lib/dice-physics/types";

export const BETRAYAL_HOUSE_DICE_STYLE_PROFILE = {
  id: "betrayal-house-dice",
  surface: "transparent-virtual",
  colorset: "white",
  texture: "",
  material: "plastic",
  soundMaterial: "plastic",
  colorSpotlight: 0xffedda,
  shadows: true,
  gravityMultiplier: 400,
  lightIntensity: .89,
  baseScale: 108,
  rigidTray: true,
  // 给贴墙弹起的骰角留出透视余量，避免投影越过木框。
  cameraZoom: 0.86,
  strength: 0.12,
  iterationLimit: 900,
  projectedLayoutMargin: 25,
  projectedLayoutMinGap: 12,
  optimizeSettledFaceReadability: true,
  customColorset: {
    name: "betrayal-garnet",
    foreground: "#2b2418",
    ["background"]: ["#721b24", "#691520", "#8d2125", "#551221"],
    outline: "#fff1c2",
    texture: "none",
    material: "plastic",
  },
} satisfies DiceBoxStyleProfile;

/** Single-die rerolls must stay close to their selectable slot. */
export function getHouseThrowProfile(
  count: number,
  reroll: boolean,
  style: DiceBoxStyleProfile = BETRAYAL_HOUSE_DICE_STYLE_PROFILE,
): DiceBoxStyleProfile {
  const base = !reroll && style === BETRAYAL_HOUSE_DICE_STYLE_PROFILE
    ? { ...style, strength: 0.24 }
    : style;
  if (count <= 4) return base;
  return {
    ...base,
    baseScale: Math.min(base.baseScale ?? 100, count <= 6 ? 90 : 74),
    projectedLayoutMargin: 17,
    projectedLayoutMinGap: 7,
  };
}

export const BETRAYAL_HOUSE_DICE_FACE_SYSTEM =
  "betrayal-house-0-0-1-1-2-2-face-skin";

const BETRAYAL_HOUSE_RULE_VALUE_TO_D6_FACE: Record<0 | 1 | 2, number> = {
  0: 1,
  1: 3,
  2: 5,
};

export const BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE: Record<number, 0 | 1 | 2> = {
  1: 0,
  2: 0,
  3: 1,
  4: 1,
  5: 2,
  6: 2,
};

export const BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_COLOR = 0x00e7ff;
export const BETRAYAL_REROLL_HIGHLIGHT_SELECTED_COLOR = 0xff2dfb;
export const BETRAYAL_REROLL_HIGHLIGHT_RENDERER =
  "threejs-backside-shader-shell";
export const BETRAYAL_REROLL_TARGET_OUTLINE_RENDERER =
  "svg-projected-rounded-die-face";
export const BETRAYAL_REROLL_VISUAL_CONTRACT =
  "projected-rounded-face-outline-plus-threejs-shell-plus-transparent-hitbox";
export const BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_SCALE = 1.045;
export const BETRAYAL_REROLL_HIGHLIGHT_SELECTED_SCALE = 1.065;
export const BETRAYAL_REROLL_HIGHLIGHT_CANDIDATE_OPACITY = 0.72;
export const BETRAYAL_REROLL_HIGHLIGHT_SELECTED_OPACITY = 0.84;
export const BETRAYAL_REROLL_TARGET_OUTLINE_SCALE = 1;
export const BETRAYAL_REROLL_TARGET_OUTLINE_GAP = 0;
export const BETRAYAL_REROLL_TARGET_HIT_PADDING = 0;
export const BETRAYAL_REROLL_TARGET_OUTLINE_EXPAND_PX = 1.75;
export const BETRAYAL_REROLL_TARGET_CANDIDATE_STROKE_WIDTH = 2.25;
export const BETRAYAL_REROLL_TARGET_SELECTED_STROKE_WIDTH = 3.25;
export const BETRAYAL_REROLL_TARGET_CORNER_RADIUS = 7;
export const BETRAYAL_REROLL_TARGET_CENTER_SOURCE =
  "projected-visible-face-center";

const BETRAYAL_HOUSE_DICE_FACE_CANVAS_SIZE = 1024;
const betrayalHouseDieFaceCanvasCache: Partial<
  Record<0 | 1 | 2, HTMLCanvasElement>
> = {};
let betrayalHouseDieEdgeCanvasCache: HTMLCanvasElement | null = null;

export function resolveBetrayalHouseD6Face(pip: number): number {
  if (pip === 0 || pip === 1 || pip === 2) {
    return BETRAYAL_HOUSE_RULE_VALUE_TO_D6_FACE[pip];
  }
  return Math.max(1, Math.min(6, pip));
}

export const normalizeBetrayalHouseRuleValue = (pip: number): 0 | 1 | 2 =>
  pip === 0 || pip === 1 || pip === 2 ? pip : 0;

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.arcTo(x + width, y, x + width, y + height, safeRadius);
  ctx.arcTo(x + width, y + height, x, y + height, safeRadius);
  ctx.arcTo(x, y + height, x, y, safeRadius);
  ctx.arcTo(x, y, x + width, y, safeRadius);
  ctx.closePath();
}

// The inlaid border and pip recesses stay legible at small projected sizes.
function paintBetrayalHouseDieFaceBase(
  ctx: CanvasRenderingContext2D, options: { edgeOnly?: boolean } = {},
) {
  const base = ctx.createRadialGradient(318, 198, 10, 500, 500, 714);
  base.addColorStop(0, '#9c3637');
  base.addColorStop(.52, '#671723');
  base.addColorStop(1, '#210f19');
  ctx.fillStyle = base;
  ctx.fillRect(0,0,1024,1024);
  let seed = 55873;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i=0;i<4400;i++) {
    const x=random()*1024,y=random()*1024;
    ctx.fillStyle = i%4 ? 'rgba(5,0,4,.09)' : 'rgba(255,178,135,.11)';
    ctx.fillRect(x,y,2+random()*7,1+random()*5);
  }
  const metal = ctx.createLinearGradient(0,0,846,1024);
  metal.addColorStop(0,'#825129'); metal.addColorStop(.27,'#fff0bd');
  metal.addColorStop(.58,'#ac7842'); metal.addColorStop(.79,'#f5da8e'); metal.addColorStop(1,'#6a361d');
  ctx.strokeStyle=metal;
  if(options.edgeOnly) { ctx.fillStyle=metal;ctx.fillRect(0,0,1024,1024);return; }
  for(const inset of [58,110]) {
    ctx.lineWidth=inset===58?40:12;
    roundedRectPath(ctx,inset,inset,1024-2*inset,1024-2*inset,98);
    ctx.stroke();
  }
  for (const x of [179,845]) for(const y of [179,845]) {
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);
    ctx.fillStyle=metal;ctx.fillRect(-31,-31,62,62);ctx.restore();
  }
}

function createBetrayalHouseDieFaceCanvas(value: 0 | 1 | 2): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width=canvas.height=BETRAYAL_HOUSE_DICE_FACE_CANVAS_SIZE;
  const ctx=canvas.getContext('2d');
  if(!ctx) return canvas;
  ctx.fillStyle = '#571322'; ctx.fillRect(0, 0, 1024, 1024);
  // D6 face UVs expose the central square of the texture.
  ctx.translate(151, 151); ctx.scale(.705, .705);
  paintBetrayalHouseDieFaceBase(ctx);
  const disk=(x:number,y:number,r:number,color:string|CanvasGradient)=>{
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=color;ctx.fill();
  };
  for (const c of value===2?[342,682]:[512]) {
    const r=value===2?132:187;
    const pearl=ctx.createLinearGradient(c-r,c-r,c+r,c+r);
    pearl.addColorStop(0,'#c59756');pearl.addColorStop(.28,'#fff8df');pearl.addColorStop(1,'#e6c388');
    disk(c,c+14,r+46,'#c58750');disk(c,c-5,r+43,'#2a0b11');disk(c,c,r,pearl);
    if(!value)disk(c,c,142,'#45121b');
  }
  return canvas;
}

function createBetrayalHouseDieEdgeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = BETRAYAL_HOUSE_DICE_FACE_CANVAS_SIZE;
  canvas.height = BETRAYAL_HOUSE_DICE_FACE_CANVAS_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return canvas;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  paintBetrayalHouseDieFaceBase(ctx, { edgeOnly: true });
  return canvas;
}

function getBetrayalHouseDieFaceCanvas(value: 0 | 1 | 2): HTMLCanvasElement {
  const cached = betrayalHouseDieFaceCanvasCache[value];
  if (cached) {
    return cached;
  }
  const canvas = createBetrayalHouseDieFaceCanvas(value);
  betrayalHouseDieFaceCanvasCache[value] = canvas;
  return canvas;
}

function getBetrayalHouseDieEdgeCanvas(): HTMLCanvasElement {
  if (betrayalHouseDieEdgeCanvasCache) {
    return betrayalHouseDieEdgeCanvasCache;
  }
  betrayalHouseDieEdgeCanvasCache = createBetrayalHouseDieEdgeCanvas();
  return betrayalHouseDieEdgeCanvasCache;
}

export function getBetrayalRerollTargetVisibleSize(
  layout: DicePhysicsProjectedLayout,
) {
  const outlineSize = getBetrayalRerollTargetOutlineSize(layout);
  return {
    width: outlineSize.width,
    height: outlineSize.height,
  };
}

export function getBetrayalRerollTargetOutlineSize(
  layout: DicePhysicsProjectedLayout,
) {
  const outlineGeometry = getBetrayalRerollTargetOutlineGeometry(layout);
  return {
    width: Math.max(
      1,
      outlineGeometry.width * BETRAYAL_REROLL_TARGET_OUTLINE_SCALE +
        BETRAYAL_REROLL_TARGET_OUTLINE_GAP * 2,
    ),
    height: Math.max(
      1,
      outlineGeometry.height * BETRAYAL_REROLL_TARGET_OUTLINE_SCALE +
        BETRAYAL_REROLL_TARGET_OUTLINE_GAP * 2,
    ),
  };
}

export function getBetrayalRerollTargetHitSize(
  layout: DicePhysicsProjectedLayout,
) {
  const outlineSize = getBetrayalRerollTargetOutlineSize(layout);
  return {
    width: outlineSize.width + BETRAYAL_REROLL_TARGET_HIT_PADDING * 2,
    height: outlineSize.height + BETRAYAL_REROLL_TARGET_HIT_PADDING * 2,
  };
}

export function getBetrayalRerollTargetVisualCenter(
  layout: DicePhysicsProjectedLayout,
) {
  const outlineGeometry = getBetrayalRerollTargetOutlineGeometry(layout);
  return {
    x: outlineGeometry.x,
    y: outlineGeometry.y,
  };
}

export function getBetrayalRerollTargetVisualRotation(
  layout: DicePhysicsProjectedLayout,
): number {
  return layout.outlineRotateZ ?? layout.rotateZ;
}

type BetrayalRerollTargetOutlinePoint = {
  x: number;
  y: number;
};

export type BetrayalRerollTargetOutlineGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  absolutePoints: BetrayalRerollTargetOutlinePoint[];
  localPoints: BetrayalRerollTargetOutlinePoint[];
  path: string;
};

function getFallbackOutlinePoints(
  layout: DicePhysicsProjectedLayout,
): BetrayalRerollTargetOutlinePoint[] {
  const centerX = layout.outlineX ?? layout.x;
  const centerY = layout.outlineY ?? layout.y;
  const width = Math.max(1, layout.outlineWidth ?? layout.visualWidth ?? layout.width);
  const height = Math.max(1, layout.outlineHeight ?? layout.visualHeight ?? layout.height);
  const rotateZ = getBetrayalRerollTargetVisualRotation(layout);
  const cos = Math.cos(rotateZ);
  const sin = Math.sin(rotateZ);
  const corners: Array<[number, number]> = [
    [-width / 2, -height / 2],
    [width / 2, -height / 2],
    [width / 2, height / 2],
    [-width / 2, height / 2],
  ];

  return corners.map(([x, y]) => ({
    x: centerX + x * cos - y * sin,
    y: centerY + x * sin + y * cos,
  }));
}

function expandOutlinePoints(
  points: BetrayalRerollTargetOutlinePoint[],
): BetrayalRerollTargetOutlinePoint[] {
  if (points.length < 3 || BETRAYAL_REROLL_TARGET_OUTLINE_EXPAND_PX <= 0) {
    return points;
  }

  const center = points.reduce(
    (sum, point) => ({
      x: sum.x + point.x / points.length,
      y: sum.y + point.y / points.length,
    }),
    { x: 0, y: 0 },
  );

  return points.map((point) => {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 0.001) {
      return point;
    }
    const scale = (distance + BETRAYAL_REROLL_TARGET_OUTLINE_EXPAND_PX) / distance;
    return {
      x: center.x + dx * scale,
      y: center.y + dy * scale,
    };
  });
}

function roundedPolygonPath(
  points: BetrayalRerollTargetOutlinePoint[],
  radius: number,
): string {
  if (points.length === 0) return "";
  if (points.length < 3 || radius <= 0) {
    const [first, ...rest] = points;
    return [
      `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`,
      ...rest.map((point) => `L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`),
      "Z",
    ].join(" ");
  }

  const segments: string[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const previous = points[(index - 1 + points.length) % points.length];
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const previousDistance = Math.hypot(previous.x - current.x, previous.y - current.y);
    const nextDistance = Math.hypot(next.x - current.x, next.y - current.y);
    const cornerRadius = Math.min(radius, previousDistance / 2, nextDistance / 2);
    const start = {
      x: current.x + ((previous.x - current.x) / Math.max(previousDistance, 1)) * cornerRadius,
      y: current.y + ((previous.y - current.y) / Math.max(previousDistance, 1)) * cornerRadius,
    };
    const end = {
      x: current.x + ((next.x - current.x) / Math.max(nextDistance, 1)) * cornerRadius,
      y: current.y + ((next.y - current.y) / Math.max(nextDistance, 1)) * cornerRadius,
    };

    segments.push(
      index === 0
        ? `M ${start.x.toFixed(2)} ${start.y.toFixed(2)}`
        : `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    );
    segments.push(
      `Q ${current.x.toFixed(2)} ${current.y.toFixed(2)} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    );
  }
  segments.push("Z");
  return segments.join(" ");
}

export function getBetrayalRerollTargetOutlineGeometry(
  layout: DicePhysicsProjectedLayout,
): BetrayalRerollTargetOutlineGeometry {
  const sourcePoints =
    layout.outlinePoints && layout.outlinePoints.length >= 3
      ? layout.outlinePoints
      : getFallbackOutlinePoints(layout);
  const absolutePoints = expandOutlinePoints(sourcePoints);
  const minX = Math.min(...absolutePoints.map((point) => point.x));
  const maxX = Math.max(...absolutePoints.map((point) => point.x));
  const minY = Math.min(...absolutePoints.map((point) => point.y));
  const maxY = Math.max(...absolutePoints.map((point) => point.y));
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const localPoints = absolutePoints.map((point) => ({
    x: point.x - minX,
    y: point.y - minY,
  }));

  return {
    x: minX + width / 2,
    y: minY + height / 2,
    width,
    height,
    absolutePoints,
    localPoints,
    path: roundedPolygonPath(localPoints, BETRAYAL_REROLL_TARGET_CORNER_RADIUS),
  };
}

export function createBetrayalHouseDiceSkin(
  value: 0 | 1 | 2,
): DiceBoxDieSkin {
  const ruleFaceCanvases: Record<0 | 1 | 2, HTMLCanvasElement> = {
    0: getBetrayalHouseDieFaceCanvas(0),
    1: getBetrayalHouseDieFaceCanvas(1),
    2: getBetrayalHouseDieFaceCanvas(2),
  };
  const edgeCanvas = getBetrayalHouseDieEdgeCanvas();
  const faceCanvases: Record<number, HTMLCanvasElement> = {
    1: ruleFaceCanvases[BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[1]],
    2: ruleFaceCanvases[BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[2]],
    3: ruleFaceCanvases[BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[3]],
    4: ruleFaceCanvases[BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[4]],
    5: ruleFaceCanvases[BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[5]],
    6: ruleFaceCanvases[BETRAYAL_HOUSE_D6_FACE_TO_RULE_VALUE[6]],
  };

  return {
    id: `${BETRAYAL_HOUSE_DICE_FACE_SYSTEM}-physical-distribution`,
    edgeCanvas,
    faceCanvases,
    topFaceCanvas: ruleFaceCanvases[value],
    readableFaceValue: resolveBetrayalHouseD6Face(value),
  };
}
