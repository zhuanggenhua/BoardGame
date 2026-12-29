import { buildQidahenRuntimeRegionIdByPixel } from '../ui/runtimeRegionOwnership';
import graph from '../data/runtime-region-graph.json';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { buildQidahenSharedPrintedRuntimePreviews } from '../ui/sharedPrintedRuntimePreview';

const REGION_MASK_PATH = resolve(process.cwd(), 'src/games/qidahen/data/region-mask.png');

describe('七大恨 shared printed 运行时拆分预览', () => {
    it('六个独立原图区域不再生成二次切割，核对每个区域整张遮罩的像素数', async () => {
        const { data, info } = await sharp(REGION_MASK_PATH).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const previews = buildQidahenSharedPrintedRuntimePreviews(
            new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
            info.width,
            info.height,
            ['city-region-15', 'city-region-19', 'city-region-28'],
        );

        expect(previews).toEqual([]);
        const ownership = buildQidahenRuntimeRegionIdByPixel(new Uint8ClampedArray(data), info.width, info.height);
        for (const id of ['city-region-15','city-region-15-liaodong','city-region-19','city-region-19-liaoxi','city-region-28','city-region-28-jizhen']) {
            const count = ownership.filter(region => region === id).length;
            expect(count).toBeGreaterThan(0);
            expect(count,id).toBe(graph.nodes.find(node=>node.id===id)?.pixelCount);
        }
    });
});
