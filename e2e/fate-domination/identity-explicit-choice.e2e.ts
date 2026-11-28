import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';
import { createFateLobbyMatch } from './onlineFateLobby';
import { chooseFateIdentity, waitForFateServantReferences } from './identitySelection';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import path from 'node:path';

test('自行选择御主和从者后才能完成准备', async ({page, context}, testInfo) => {
    test.setTimeout(180000);
    await initContext(context, { skipImageGate: false });
    await context.addInitScript(() => localStorage.setItem('i18nextLng', 'zh-CN'));
    await page.goto('/?game=fate-domination', {waitUntil:'domcontentloaded'});
    const { read } = await createFateLobbyMatch(page);
    const confirm = page.getByTestId('fate-domination-primary-action');
    await expect(page.getByRole('tab', {name:'御主', exact:true})).toBeVisible({timeout:45000});
    await expect(confirm).toBeDisabled();
    await page.getByTestId('fate-setup-master-m_waver').click({timeout:15000});
    await expect(page.getByTestId('fate-setup-master-m_waver')).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'从者',exact:true}).click();
    await expect(confirm).toBeDisabled();
    await page.screenshot({path:testInfo.outputPath('从者选择.png')});
    await chooseFateIdentity(page, 'servant', 'servant-rider');
    await waitForFateServantReferences(page);
    const diagnostic = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const screenshot = path.join(diagnostic.stagingDir, '伊斯坎达尔资料加载完成.png');
    await page.screenshot({path:screenshot});
    console.log('[选角素材诊断图]', screenshot);
    await page.getByTestId('fate-setup-servant-servant-saber').click();
    await expect(confirm).toBeEnabled();
    await page.screenshot({path:testInfo.outputPath('组合完成.png')});
    await confirm.click();
    await expect(page.getByRole('region',{name:'选择御主与从者'})).toHaveCount(0);
    await expect.poll(async () => (await read()).core.players['0']).toMatchObject({
        masterId: 'm_waver', servantId: 'servant-saber',
    });
});
