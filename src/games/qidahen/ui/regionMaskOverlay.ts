import { QIDAHEN_REGION_ID_BY_MASK_COLOR, qidahenRegionColorKey } from './mapGraph';
import printedMapOcclusions from '../data/printed-map-occlusions.json';

type OverlayRgba = readonly [number, number, number, number];

export type RegionMaskOverlayToneKey =
    | 'result'
    | 'selected'
    | 'source'
    | 'dispatch'
    | 'candidate'
    | 'attack'
    | 'tutorialSource'
    | 'tutorialCandidate'
    | 'tutorialPrimary'
    | 'activeDispatch'
    | 'hovered'
    | 'pending'
    | 'ming'
    | 'mongol'
    | 'jin'
    | 'neutral';

type RegionMaskOverlayToneConfig = {
    fill: OverlayRgba;
    stroke: OverlayRgba;
    innerStrokeRadius?: number;
    outerFill?: OverlayRgba;
    outerFillRadius?: number;
    outerStroke?: OverlayRgba;
    outerStrokeRadius?: number;
    outerGlow?: OverlayRgba;
    outerGlowRadius?: number;
};

export const REGION_MASK_OVERLAY_TONES: Record<RegionMaskOverlayToneKey, RegionMaskOverlayToneConfig> = {
    result: {
        fill: [239, 188, 74, 112],
        stroke: [255, 239, 169, 255],
        innerStrokeRadius: 2,
    },
    ming: {
        fill: [184, 42, 30, 34],
        stroke: [176, 36, 26, 236],
        innerStrokeRadius: 1,
    },
    mongol: {
        fill: [148, 112, 32, 32],
        stroke: [142, 102, 26, 232],
        innerStrokeRadius: 1,
    },
    jin: {
        fill: [56, 86, 142, 34],
        stroke: [44, 72, 134, 232],
        innerStrokeRadius: 1,
    },
    neutral: {
        fill: [116, 100, 76, 18],
        stroke: [68, 56, 40, 216],
        innerStrokeRadius: 1,
    },
    selected: {
        fill: [234, 255, 255, 33],
        stroke: [245, 255, 255, 255],
        innerStrokeRadius: 1,
        outerFill: [107, 192, 205, 44],
        outerFillRadius: 3,
        outerStroke: [245, 255, 255, 236],
        outerStrokeRadius: 4,
        outerGlow: [107, 192, 205, 74],
        outerGlowRadius: 7,
    },
    source: {
        fill: [215, 168, 77, 72],
        stroke: [255, 228, 155, 238],
        innerStrokeRadius: 1,
        outerFill: [215, 168, 77, 38],
        outerFillRadius: 2,
        outerGlow: [255, 216, 126, 56],
        outerGlowRadius: 5,
    },
    dispatch: {
        fill: [46, 166, 82, 58],
        stroke: [238, 255, 226, 252],
        innerStrokeRadius: 2,
        outerFill: [46, 166, 82, 46],
        outerFillRadius: 4,
        outerStroke: [161, 246, 170, 244],
        outerStrokeRadius: 5,
        outerGlow: [86, 214, 118, 92],
        outerGlowRadius: 9,
    },
    tutorialSource: {
        fill: [225, 157, 61, 84],
        stroke: [255, 237, 172, 255],
        innerStrokeRadius: 2,
        outerFill: [225, 157, 61, 44],
        outerFillRadius: 3,
        outerStroke: [255, 225, 142, 250],
        outerStrokeRadius: 6,
        outerGlow: [255, 209, 108, 132],
        outerGlowRadius: 11,
    },
    attack: {
        fill: [201, 60, 22, 88],
        stroke: [255, 145, 92, 255],
        innerStrokeRadius: 1,
    },
    candidate: {
        fill: [74, 157, 135, 39],
        stroke: [139, 255, 203, 255],
        innerStrokeRadius: 1,
    },
    tutorialCandidate: {
        fill: [46, 166, 82, 24],
        stroke: [187, 222, 191, 142],
        innerStrokeRadius: 1,
    },
    tutorialPrimary: {
        fill: [61, 196, 96, 86],
        stroke: [255, 255, 236, 255],
        innerStrokeRadius: 2,
        outerGlow: [126, 255, 140, 96],
        outerGlowRadius: 3,
    },
    activeDispatch: {
        fill: [80, 206, 105, 76],
        stroke: [248, 255, 226, 255],
        innerStrokeRadius: 2,
        outerFill: [80, 206, 105, 58],
        outerFillRadius: 5,
        outerStroke: [206, 255, 190, 255],
        outerStrokeRadius: 7,
        outerGlow: [112, 238, 124, 132],
        outerGlowRadius: 12,
    },
    hovered: {
        fill: [238, 190, 94, 82],
        stroke: [255, 230, 157, 226],
    },
    pending: {
        fill: [184, 59, 39, 62],
        stroke: [184, 59, 39, 210],
    },
};

const ENABLE_CENTERED_SELECTED_OUTLINE = true;

const readMaskRegionIdAt = (
    hitmap: Uint8ClampedArray,
    width: number,
    height: number,
    x: number,
    y: number,
): string | null => {
    if (x < 0 || y < 0 || x >= width || y >= height) {
        return null;
    }
    const offset = (y * width + x) * 4;
    if (hitmap[offset + 3] === 0) {
        return null;
    }
    const colorKey = qidahenRegionColorKey(hitmap[offset], hitmap[offset + 1], hitmap[offset + 2]);
    return QIDAHEN_REGION_ID_BY_MASK_COLOR[colorKey] ?? null;
};

const readOwnershipRegionIdAt = (
    regionIdByPixel: readonly (string | null)[],
    width: number,
    height: number,
    x: number,
    y: number,
): string | null => {
    if (x < 0 || y < 0 || x >= width || y >= height) {
        return null;
    }
    return regionIdByPixel[(y * width) + x] ?? null;
};

// 原底图的印刷轮盘覆盖在巴林地区之上；该圆盘不是地块边界。
const isPrintedWheelCutout = (width: number, height: number, x: number, y: number) =>
    width === 1265 && height === 893 && (x - 242.5) ** 2 + (y - 214.5) ** 2 <= 138 ** 2;

const isPrintedMapOcclusion = (width: number, height: number, x: number, y: number) =>
    width === printedMapOcclusions.width && height === printedMapOcclusions.height
    && printedMapOcclusions.rectangles.some(rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);

const touchesOtherRegionWithinRadius = (
    hitmap: Uint8ClampedArray,
    width: number,
    height: number,
    x: number,
    y: number,
    regionId: string,
    radius: number,
): boolean => {
    if (radius <= 1) {
        return (
            readMaskRegionIdAt(hitmap, width, height, x - 1, y) !== regionId
            || readMaskRegionIdAt(hitmap, width, height, x + 1, y) !== regionId
            || readMaskRegionIdAt(hitmap, width, height, x, y - 1) !== regionId
            || readMaskRegionIdAt(hitmap, width, height, x, y + 1) !== regionId
        );
    }

    for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
        const nextY = y + offsetY;
        if (nextY < 0 || nextY >= height) {
            return true;
        }
        for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
            if ((offsetX * offsetX) + (offsetY * offsetY) > radius * radius) {
                continue;
            }
            const nextX = x + offsetX;
            if (nextX < 0 || nextX >= width) {
                return true;
            }
            if (readMaskRegionIdAt(hitmap, width, height, nextX, nextY) !== regionId) {
                return true;
            }
        }
    }

    return false;
};

const touchesOtherOwnershipRegionWithinRadius = (
    regionIdByPixel: readonly (string | null)[],
    width: number,
    height: number,
    x: number,
    y: number,
    regionId: string,
    radius: number,
): boolean => {
    const isOther = (nextX: number, nextY: number) => {
        const other = readOwnershipRegionIdAt(regionIdByPixel, width, height, nextX, nextY);
        return other !== regionId && !(regionId === 'city-region-8' && other === null
            && (isPrintedWheelCutout(width, height, nextX, nextY) || isPrintedMapOcclusion(width, height, nextX, nextY)));
    };
    if (radius <= 1) {
        return (
            isOther(x - 1, y) || isOther(x + 1, y) || isOther(x, y - 1) || isOther(x, y + 1)
        );
    }

    for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
        const nextY = y + offsetY;
        if (nextY < 0 || nextY >= height) {
            return true;
        }
        for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
            if ((offsetX * offsetX) + (offsetY * offsetY) > radius * radius) {
                continue;
            }
            const nextX = x + offsetX;
            if (nextX < 0 || nextX >= width) {
                return true;
            }
            if (isOther(nextX, nextY)) {
                return true;
            }
        }
    }

    return false;
};

const blendPixel = (
    pixels: Uint8ClampedArray,
    offset: number,
    color: OverlayRgba,
) => {
    const sourceAlpha = color[3] / 255;
    if (sourceAlpha <= 0) {
        return;
    }

    const destinationAlpha = pixels[offset + 3] / 255;
    const outAlpha = sourceAlpha + destinationAlpha * (1 - sourceAlpha);
    if (outAlpha <= 0) {
        return;
    }

    const blendChannel = (source: number, destination: number) => (
        ((source * sourceAlpha) + (destination * destinationAlpha * (1 - sourceAlpha))) / outAlpha
    );

    pixels[offset] = Math.round(blendChannel(color[0], pixels[offset]));
    pixels[offset + 1] = Math.round(blendChannel(color[1], pixels[offset + 1]));
    pixels[offset + 2] = Math.round(blendChannel(color[2], pixels[offset + 2]));
    pixels[offset + 3] = Math.round(outAlpha * 255);
};

const pixelIsNearMask = (
    mask: Uint8Array,
    width: number,
    height: number,
    x: number,
    y: number,
    radius: number,
): boolean => {
    for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
        const nextY = y + offsetY;
        if (nextY < 0 || nextY >= height) {
            continue;
        }
        for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
            if ((offsetX * offsetX) + (offsetY * offsetY) > radius * radius) {
                continue;
            }
            const nextX = x + offsetX;
            if (nextX < 0 || nextX >= width) {
                continue;
            }
            if (mask[(nextY * width) + nextX] !== 0) {
                return true;
            }
        }
    }
    return false;
};

const selectedPixelTouchesOutsideMask = (
    selectedMask: Uint8Array,
    width: number,
    height: number,
    x: number,
    y: number,
    radius: number,
) => {
    if (selectedMask[(y * width) + x] === 0) {
        return false;
    }

    for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
        const nextY = y + offsetY;
        if (nextY < 0 || nextY >= height) {
            return true;
        }
        for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
            if ((offsetX * offsetX) + (offsetY * offsetY) > radius * radius) {
                continue;
            }
            const nextX = x + offsetX;
            if (nextX < 0 || nextX >= width) {
                return true;
            }
            if (selectedMask[(nextY * width) + nextX] === 0) {
                return true;
            }
        }
    }

    return false;
};

const getSelectedOutlineBounds = (
    width: number,
    height: number,
    bounds: { left: number; top: number; right: number; bottom: number },
) => {
    const selectedTone = REGION_MASK_OVERLAY_TONES.selected;
    const maxRadius = Math.max(
        selectedTone.outerFillRadius ?? 0,
        selectedTone.outerStrokeRadius ?? 0,
        selectedTone.outerGlowRadius ?? 0,
    );
    return {
        maxRadius,
        left: Math.max(0, bounds.left - maxRadius),
        top: Math.max(0, bounds.top - maxRadius),
        right: Math.min(width - 1, bounds.right + maxRadius),
        bottom: Math.min(height - 1, bounds.bottom + maxRadius),
    };
};

const applyLegacySelectedHalo = (
    pixels: Uint8ClampedArray,
    selectedMask: Uint8Array,
    width: number,
    height: number,
    bounds: { left: number; top: number; right: number; bottom: number },
) => {
    const selectedTone = REGION_MASK_OVERLAY_TONES.selected;
    const outlineBounds = getSelectedOutlineBounds(width, height, bounds);
    if (outlineBounds.maxRadius <= 0) {
        return;
    }

    for (let y = outlineBounds.top; y <= outlineBounds.bottom; y += 1) {
        for (let x = outlineBounds.left; x <= outlineBounds.right; x += 1) {
            const index = (y * width) + x;
            if (selectedMask[index] !== 0) {
                continue;
            }

            const offset = index * 4;
            if (
                selectedTone.outerFill
                && selectedTone.outerFillRadius
                && pixelIsNearMask(selectedMask, width, height, x, y, selectedTone.outerFillRadius)
            ) {
                blendPixel(pixels, offset, selectedTone.outerFill);
            }
            if (
                selectedTone.outerGlow
                && selectedTone.outerGlowRadius
                && pixelIsNearMask(selectedMask, width, height, x, y, selectedTone.outerGlowRadius)
            ) {
                blendPixel(pixels, offset, selectedTone.outerGlow);
            }
            if (
                selectedTone.outerStroke
                && selectedTone.outerStrokeRadius
                && pixelIsNearMask(selectedMask, width, height, x, y, selectedTone.outerStrokeRadius)
            ) {
                blendPixel(pixels, offset, selectedTone.outerStroke);
            }
        }
    }
};

const applyCenteredSelectedOutline = (
    pixels: Uint8ClampedArray,
    selectedMask: Uint8Array,
    width: number,
    height: number,
    bounds: { left: number; top: number; right: number; bottom: number },
) => {
    const selectedTone = REGION_MASK_OVERLAY_TONES.selected;
    const outlineBounds = getSelectedOutlineBounds(width, height, bounds);
    if (outlineBounds.maxRadius <= 0) {
        return;
    }

    const innerStrokeRadius = Math.max(1, selectedTone.innerStrokeRadius ?? 1);

    for (let y = outlineBounds.top; y <= outlineBounds.bottom; y += 1) {
        for (let x = outlineBounds.left; x <= outlineBounds.right; x += 1) {
            const index = (y * width) + x;
            const offset = index * 4;
            if (selectedMask[index] !== 0) {
                if (selectedPixelTouchesOutsideMask(selectedMask, width, height, x, y, innerStrokeRadius)) {
                    blendPixel(pixels, offset, selectedTone.stroke);
                }
                continue;
            }

            if (
                selectedTone.outerFill
                && selectedTone.outerFillRadius
                && pixelIsNearMask(selectedMask, width, height, x, y, selectedTone.outerFillRadius)
            ) {
                blendPixel(pixels, offset, selectedTone.outerFill);
            }
            if (
                selectedTone.outerGlow
                && selectedTone.outerGlowRadius
                && pixelIsNearMask(selectedMask, width, height, x, y, selectedTone.outerGlowRadius)
            ) {
                blendPixel(pixels, offset, selectedTone.outerGlow);
            }
            if (
                selectedTone.outerStroke
                && selectedTone.outerStrokeRadius
                && pixelIsNearMask(selectedMask, width, height, x, y, selectedTone.outerStrokeRadius)
            ) {
                blendPixel(pixels, offset, selectedTone.outerStroke);
            }
        }
    }
};

const applySelectedHalo = (
    pixels: Uint8ClampedArray,
    selectedMask: Uint8Array,
    width: number,
    height: number,
    bounds: { left: number; top: number; right: number; bottom: number },
) => {
    if (ENABLE_CENTERED_SELECTED_OUTLINE) {
        applyCenteredSelectedOutline(pixels, selectedMask, width, height, bounds);
        return;
    }
    applyLegacySelectedHalo(pixels, selectedMask, width, height, bounds);
};

export const buildRegionMaskOverlayPixels = (
    hitmap: Uint8ClampedArray,
    width: number,
    height: number,
    toneByRegionId: Map<string, RegionMaskOverlayToneKey>,
): Uint8ClampedArray => {
    const pixels = new Uint8ClampedArray(width * height * 4);
    const selectedMask = new Uint8Array(width * height);
    const selectedBounds = {
        left: width,
        top: height,
        right: -1,
        bottom: -1,
    };

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const regionId = readMaskRegionIdAt(hitmap, width, height, x, y);
            if (!regionId) {
                continue;
            }
            const toneKey = toneByRegionId.get(regionId);
            if (!toneKey) {
                continue;
            }

            const tone = REGION_MASK_OVERLAY_TONES[toneKey];
            const offset = (y * width + x) * 4;
            if (toneKey === 'selected') {
                pixels[offset] = tone.fill[0];
                pixels[offset + 1] = tone.fill[1];
                pixels[offset + 2] = tone.fill[2];
                pixels[offset + 3] = tone.fill[3];
                selectedMask[(y * width) + x] = 1;
                selectedBounds.left = Math.min(selectedBounds.left, x);
                selectedBounds.top = Math.min(selectedBounds.top, y);
                selectedBounds.right = Math.max(selectedBounds.right, x);
                selectedBounds.bottom = Math.max(selectedBounds.bottom, y);
                continue;
            }

            const innerStrokeRadius = Math.max(1, tone.innerStrokeRadius ?? 1);
            const isBorder = touchesOtherRegionWithinRadius(hitmap, width, height, x, y, regionId, innerStrokeRadius);
            const color = isBorder ? tone.stroke : tone.fill;
            pixels[offset] = color[0];
            pixels[offset + 1] = color[1];
            pixels[offset + 2] = color[2];
            pixels[offset + 3] = color[3];
        }
    }

    if (selectedBounds.right >= 0) {
        applySelectedHalo(pixels, selectedMask, width, height, selectedBounds);
    }

    return pixels;
};

export const buildRegionOwnershipOverlayPixels = (
    regionIdByPixel: readonly (string | null)[],
    width: number,
    height: number,
    toneByRegionId: Map<string, RegionMaskOverlayToneKey>,
): Uint8ClampedArray => {
    const pixels = new Uint8ClampedArray(width * height * 4);
    const selectedMask = new Uint8Array(width * height);
    const selectedBounds = {
        left: width,
        top: height,
        right: -1,
        bottom: -1,
    };

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const regionId = readOwnershipRegionIdAt(regionIdByPixel, width, height, x, y);
            if (!regionId) {
                continue;
            }
            const toneKey = toneByRegionId.get(regionId);
            if (!toneKey) {
                continue;
            }

            const tone = REGION_MASK_OVERLAY_TONES[toneKey];
            const offset = (y * width + x) * 4;
            if (toneKey === 'selected') {
                pixels[offset] = tone.fill[0];
                pixels[offset + 1] = tone.fill[1];
                pixels[offset + 2] = tone.fill[2];
                pixels[offset + 3] = tone.fill[3];
                selectedMask[(y * width) + x] = 1;
                selectedBounds.left = Math.min(selectedBounds.left, x);
                selectedBounds.top = Math.min(selectedBounds.top, y);
                selectedBounds.right = Math.max(selectedBounds.right, x);
                selectedBounds.bottom = Math.max(selectedBounds.bottom, y);
                continue;
            }

            const innerStrokeRadius = Math.max(1, tone.innerStrokeRadius ?? 1);
            const isBorder = touchesOtherOwnershipRegionWithinRadius(regionIdByPixel, width, height, x, y, regionId, innerStrokeRadius);
            const color = isBorder ? tone.stroke : tone.fill;
            pixels[offset] = color[0];
            pixels[offset + 1] = color[1];
            pixels[offset + 2] = color[2];
            pixels[offset + 3] = color[3];
        }
    }

    if (selectedBounds.right >= 0) {
        // 轮盘圆周是印刷物遮挡，不能产生选中态光晕；实际命中仍使用正式蒙版。
        const wheelCovered = toneByRegionId.get('city-region-8') === 'selected' && width === 1265 && height === 893;
        if (wheelCovered) for (const rect of printedMapOcclusions.rectangles) {
            for (let y = rect.top; y <= rect.bottom; y++) for (let x = rect.left; x <= rect.right; x++) {
                const index = y * width + x;
                if (regionIdByPixel[index] === null) selectedMask[index] = 1;
            }
        }
        applySelectedHalo(pixels, selectedMask, width, height, selectedBounds);
        if (wheelCovered) for (const rect of printedMapOcclusions.rectangles) {
            for (let y = rect.top; y <= rect.bottom; y++) for (let x = rect.left; x <= rect.right; x++) {
                const index = y * width + x;
                if (regionIdByPixel[index] === null) pixels.fill(0, index * 4, index * 4 + 4);
            }
        }
        if (wheelCovered) for (let y = 69; y <= 360; y++) for (let x = 97; x <= 388; x++) {
            const radius = Math.hypot(x - 242.5, y - 214.5);
            if (radius > 145) continue;
            const offset = (y * width + x) * 4;
            const owner = regionIdByPixel[y * width + x];
            if (radius > 138 && owner === 'city-region-8') pixels.set(REGION_MASK_OVERLAY_TONES.selected.fill, offset);
            else if (!owner) pixels.fill(0, offset, offset + 4);
        }
    }

    return pixels;
};

export const renderRegionMaskOverlay = (
    canvas: HTMLCanvasElement,
    hitmap: Uint8ClampedArray,
    width: number,
    height: number,
    toneByRegionId: Map<string, RegionMaskOverlayToneKey>,
) => {
    const context = canvas.getContext('2d');
    if (!context) {
        return;
    }

    const image = context.createImageData(width, height);
    image.data.set(buildRegionMaskOverlayPixels(hitmap, width, height, toneByRegionId));
    context.clearRect(0, 0, width, height);
    context.putImageData(image, 0, 0);
};

export const renderRegionOwnershipOverlay = (
    canvas: HTMLCanvasElement,
    regionIdByPixel: readonly (string | null)[],
    width: number,
    height: number,
    toneByRegionId: Map<string, RegionMaskOverlayToneKey>,
) => {
    const context = canvas.getContext('2d');
    if (!context) {
        return;
    }

    const image = context.createImageData(width, height);
    image.data.set(buildRegionOwnershipOverlayPixels(regionIdByPixel, width, height, toneByRegionId));
    context.clearRect(0, 0, width, height);
    context.putImageData(image, 0, 0);
};
