import { beginMasterEvidence, finishMasterEvidence } from './mastersEvidence';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { initContext } from '../helpers/common';
import { createFateLobbyMatch } from './onlineFateLobby';

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

test('正式选角：十三名御主均可选择', async ({ page, context }, testInfo) => {
    test.setTimeout(180_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    await page.goto('/?game=fate-domination', { waitUntil: 'domcontentloaded' });
    const match = await createFateLobbyMatch(page);
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await expect(page.getByRole('tab', { name: '御主', exact: true })).toBeVisible({ timeout: 45_000 });
    const ids = ['m_waver', 'm_kirei', 'm_iliya', 'm_ryuunosuke', 'm_shirou_emiya', 'm_kariya', 'm_zouken', 'm_sakura', 'm_kayneth', 'm_kiritsugu', 'm_shinji', 'm_tokiomi', 'm_rin'];
    const selectedMasterIds: string[] = [];
    for (const [index, id] of ids.entries()) {
        const master = page.getByTestId(`fate-setup-master-${id}`);
        await master.click();
        await expect(master).toHaveAttribute('aria-pressed', 'true');
        selectedMasterIds.push(id);
        if (index === 0 || index === ids.length - 1) {
            const name = index === 0 ? '韦伯·维尔维特' : '远坂凛';
            const image = page.locator('.fd-identity-reader-art img');
            await expect(image).toHaveAttribute('alt', name);
            await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 1)).toBe(true);
            await image.evaluate((node: HTMLImageElement) => node.decode());
            await page.screenshot({ path: path.join(run.stagingDir, `御主选角-${index === 0 ? '首位' : '末位'}.png`) });
        }
    }
    await finishMasterEvidence(evidence, {name:'十三名御主均完成选择',actual:selectedMasterIds.length,expected:13});
    console.log('[截图目录]', run.stagingDir);
});
