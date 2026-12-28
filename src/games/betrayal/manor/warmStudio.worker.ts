import * as T from 'three';
import { createProbe } from './studio';

// Perform the fixed RoomEnvironment convolution once, away from video playback.
// Transfer half-floats without quantisation. No scene state is copied into the worker.
const canvas = new OffscreenCanvas(32, 32);
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
try {
    if (renderer.extensions.has('EXT_color_buffer_float')) {
        const probe = createProbe(renderer);
        const { width, height } = probe;
        const pixels = new Uint16Array(width * height * 4);
        renderer.readRenderTargetPixels(probe, 0, 0, width, height, pixels);
        probe.dispose();
        if (pixels.some(Boolean)) self.postMessage({ width, height, pixels }, { transfer: [pixels.buffer] });
        else self.postMessage(undefined);
    } else self.postMessage(undefined);
} finally {
    renderer.dispose();
    renderer.forceContextLoss();
    self.close();
}
