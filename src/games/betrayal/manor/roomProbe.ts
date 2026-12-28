import * as T from 'three';

interface ProbePixels { width: number; height: number; pixels: Uint16Array }
let cached: ProbePixels | undefined;

export function warmRoomProbe(onReady: () => void) {
    if (cached || typeof WebGL2RenderingContext === 'undefined' ||
        typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return;
    try {
        const worker = new Worker(new URL('./warmStudio.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<ProbePixels | undefined>) => {
            cached = data;
            onReady();
        };
        worker.onerror = error => {
            console.warn('[Betrayal] Background lighting preparation failed', error.message);
            onReady();
        };
        return () => worker.terminate();
    } catch (error) {
        console.warn('[Betrayal] Background rendering unavailable', error);
    }
}

export function preparedRoomProbe() {
    if (!cached) return;
    const { width, height, pixels } = cached;
    const texture = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType);
    texture.mapping = T.CubeUVReflectionMapping;
    texture.magFilter = texture.minFilter = T.LinearFilter;
    texture.colorSpace = T.LinearSRGBColorSpace;
    texture.needsUpdate = true;
    return { texture, dispose: () => texture.dispose() };
}
