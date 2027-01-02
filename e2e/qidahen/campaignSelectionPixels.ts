import { expect, type Locator } from '@playwright/test';
import sharp from 'sharp';

// 验证玩家看见的地表像素。地名亮起或 DOM 具有 selected 属性都不足以证明地表可见。
export async function boundaryPixels(image: Buffer, color: number[]) {
    const pixels = await sharp(image).removeAlpha().raw().toBuffer();
    let count = 0;
    for (let i = 0; i < pixels.length; i += 3) {
        if (Math.abs(pixels[i] - color[0]) < 5 && Math.abs(pixels[i + 1] - color[1]) < 5
            && Math.abs(pixels[i + 2] - color[2]) < 5) count++;
    }
    return count;
}

// 以实际画出的兵牌为准，不再要求三维模型的边缘与矩形热区重合。
export async function expectArmyOutline(token: Locator, state: 'candidate' | 'selected' | 'recommended') {
    const page = token.page();
    await expect(token).toHaveAttribute('data-army-model', 'true');
    await expect(token.locator('[data-testid^="qidahen-pending-committed-highlight-"]')).toHaveCount(0);
    const colors = { candidate: [119, 247, 226], selected: [255, 188, 55], recommended: [255, 230, 144] };
    await expect.poll(async () => {
        const box = await token.boundingBox();
        if (!box) return 0;
        const clip = { x: Math.max(0, box.x - 5), y: Math.max(0, box.y - 5), width: box.width + 10, height: box.height + 10 };
        return boundaryPixels(await page.screenshot({ clip }), colors[state]);
    }, { timeout: 15000 }).toBeGreaterThan(8);
}

/** 只剩地名时背景是平滑棕色渐变。检测中间地图区域的地表纹理，排除轮盘和底栏。 */
export async function expectCampaignSurface(image: Buffer) {
    const { data, info } = await sharp(image).removeAlpha().resize(320, 180, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    let textured = 0;
    for (let y = 45; y < 135; y++) for (let x = 80; x < 260; x++) {
        const index = (y * info.width + x) * info.channels;
        if (Math.abs(data[index + 1] - data[index + 1 + info.channels]) >= 5) textured++;
    }
    expect(textured / (180 * 90), '中部地图应有连续地形细节，不能只剩地名').toBeGreaterThan(0.12);
}

/** 只统计教程原版骰子的实色部分，透明投掷画布面积不计入可见骰面。 */
export async function expectBattleDiePixels(tray: Locator, phase: string) {
    const image = await tray.screenshot({scale: 'css'});
    const pixels = await sharp(image).removeAlpha().raw().toBuffer();
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 3) {
        const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
        const die = phase === 'artillery' ? r > 168 && g > 160 && b > 130
            : phase === 'cavalry' ? r > 67 && r > 3*g && r > 3*b
            : g > 40 && g > 2*r && g > 1.55*b;
        if (die) ink++;
    }
    const count = phase === 'infantry' ? 2 : 1;
    expect(ink / count, phase + ' 每颗骰子平均可见像素不足').toBeGreaterThan(1000);
}
