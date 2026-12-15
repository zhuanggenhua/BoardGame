import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { initContext } from '../helpers/common';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';
import path from 'node:path';

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

function prepareDrain(initial: FateState) {
    const output = execFileSync(process.execPath, ['--import', 'tsx', 'e2e/fate-domination/fixtures/create-master-drain.ts'], { input: JSON.stringify(initial), encoding: 'utf8' });
    Object.assign(initial, JSON.parse(output));
}

test('战后直接选择败者和吸取数量', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, prepareDrain);
    const first = page.getByRole('button', { name: '选择 对手 1 吸取魔力' });
    const second = page.getByRole('button', { name: '选择 对手 2 吸取魔力' });
    await expect(first).toBeVisible(); await expect(second).toBeVisible();
    await expect(page.getByRole('dialog', { name: '刻印虫' })).toHaveCount(0);
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fate-drain-choice').getByRole('button', { name: '1 点' })).toBeVisible();
    await expect(page.getByTestId('fate-drain-choice').getByRole('button', { name: '2 点' })).toHaveCount(0);
    await second.click();
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '刻印虫选择败者与数量.png') });
    await page.getByTestId('fate-drain-choice').getByRole('button', { name: '2 点' }).click();
    await expect.poll(async () => (await match.read()).sys.interaction.current?.id).toBeUndefined();
    const after = await match.read();
    expect(after.core.players['2'].mana).toBe(3 + after.core.situation.printedMana);
    console.log('[截图目录]', run.stagingDir);
});

test('战后可以不选择败者直接放弃吸取', async ({ page, context }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const match = await openFateRepresentativeBoard(page, context, prepareDrain);
    await page.getByTestId('fate-drain-choice').getByRole('button', { name: '不吸取' }).click();
    await expect.poll(async () => (await match.read()).sys.interaction.current?.id).toBeUndefined();
    const after = await match.read();
    expect(after.core.players['2'].mana).toBe(5 + after.core.situation.printedMana);
});

test('其他玩家只看到等待，不获得汲魔操作', async ({ page, context, browser, baseURL }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const match = await openFateRepresentativeBoard(page, context, prepareDrain);
    const peerContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    try {
        await startSourceSession(peerContext, baseURL!);
        await initContext(peerContext, { skipImageGate: false });
        const peerPage = await peerContext.newPage();
        const peerPath = await match.seedPeerContext(peerContext, '1');
        await peerPage.goto(new URL(peerPath, baseURL).href, { waitUntil: 'domcontentloaded' });
        await expect(peerPage.getByTestId('fate-domination-board')).toBeVisible({ timeout: 45_000 });
        await expect(peerPage.getByText(/等待.*测试员/)).toBeVisible();
        await expect(peerPage.getByTestId('fate-drain-choice')).toHaveCount(0);
        await expect(peerPage.getByRole('button', { name: /吸取魔力/ })).toHaveCount(0);
    } finally {
        await releaseSourceSession(peerContext);
        await peerContext.close();
    }
});

test.describe('横屏汲魔', () => {
    test.use({ viewport: { width: 936, height: 432 }, screen: { width: 936, height: 432 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    test('点败者后数量与放弃操作可触达', async ({ page, context }, testInfo) => {
        test.setTimeout(120_000);
        await initContext(context, { skipImageGate: false });
        const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
        const match = await openFateRepresentativeBoard(page, context, prepareDrain);
        await page.getByRole('button', { name: '选择 对手 2 吸取魔力' }).tap();
        const choice = page.getByTestId('fate-drain-choice');
        for (const name of ['1 点', '2 点', '3 点', '不吸取']) {
            const box = await choice.getByRole('button', { name, exact: true }).boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(936);
            expect(box!.y + box!.height).toBeLessThanOrEqual(432);
        }
        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
        await page.screenshot({ path: path.join(run.stagingDir, '刻印虫横屏选择数量.png') });
        await choice.getByRole('button', { name: '2 点' }).tap();
        await expect.poll(async () => (await match.read()).sys.interaction.current?.id).toBeUndefined();
        console.log('[截图目录]', run.stagingDir);
    });
});
