import * as T from 'three';

// Derive the tangent relief and occlusion/roughness/metalness from the same grain.
// Unlike the colour image these two maps store linear data.
export function patina(source: T.CanvasTexture, depth: number, rough: number, variation: number, metal = 0) {
    const canvas = source.image as HTMLCanvasElement;
    const { width: w, height: h } = canvas;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
    const relief = new Uint8Array(w * h * 4),
        packed = new Uint8Array(w * h * 4);
    const at = (x: number, y: number) => pixels[4 * (((y + h) % h) * w + ((x + w) % w)) + 1] / 255;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = 4 * (y * w + x),
                v = at(x, y);
            const a = depth * (at(x - 1, y) - at(x + 1, y)),
                b = depth * (at(x, y + 1) - at(x, y - 1));
            const scale = 127 / Math.hypot(1, a, b);
            relief[i] = 128 + a * scale;
            relief[i + 1] = 128 + b * scale;
            relief[i + 2] = 128 + scale;
            relief[i + 3] = 255;
            const cavity = Math.max(0, (at(x - 3, y) + at(x + 3, y) + at(x, y - 3) + at(x, y + 3)) * 0.25 - v);
            packed[i] = 255 * Math.max(0.4, 1 - cavity * 2);
            packed[i + 1] = 255 * T.MathUtils.clamp(rough + variation * (0.57 - v) + cavity, 0.21, 1);
            packed[i + 2] = 255 * metal * Math.min(1, v * 1.7);
            packed[i + 3] = 255;
        }
    function data(bytes: Uint8Array) {
        const map = new T.DataTexture(bytes, w, h);
        map.flipY = true;
        map.wrapS = source.wrapS;
        map.wrapT = source.wrapT;
        map.repeat.copy(source.repeat);
        map.generateMipmaps = true;
        map.magFilter = T.LinearFilter;
        map.minFilter = T.LinearMipmapLinearFilter;
        map.anisotropy = 4;
        map.needsUpdate = true;
        return map;
    }
    const orm = data(packed);
    return { normalMap: data(relief), roughnessMap: orm, aoMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 };
}
