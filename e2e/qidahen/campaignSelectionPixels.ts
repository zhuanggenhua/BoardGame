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
