import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';
import { getMatchState } from '../helpers/state-injection';
import type { FateState } from './onlineRepresentativeBoard';

const CAPTURE_DIR = path.resolve(process.cwd(), 'temp/fate-identity-draft-pool-review');

test('房主通过开关与数量步进器配置随机御主和从者后，玩家仅从随机分配的候选池中选角', async ({ page, context }) => {
    test.setTimeout(180_000);
    fs.mkdirSync(CAPTURE_DIR, { recursive: true });

    await initContext(context, { skipImageGate: false });
    await context.addInitScript(() => localStorage.setItem('i18nextLng', 'zh-CN'));
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/?game=fate-domination', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('game-details-open-create-room').first().click();

    const lobby = page.getByTestId('create-room-modal').last();
    await expect(lobby).toBeVisible({ timeout: 30_000 });
    await lobby.getByRole('button', { name: '3人', exact: true }).click();
    await lobby.getByRole('button', { name: /^加入 AI/ }).click();

    const masterSwitch = lobby.getByTestId('setup-option-boolean-randomMasterPool');
    const servantSwitch = lobby.getByTestId('setup-option-boolean-randomServantPool');
    await expect(masterSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(servantSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(lobby.getByTestId('setup-option-stepper-masterDraftCount')).toHaveCount(0);
    await expect(lobby.getByTestId('setup-option-stepper-servantDraftCount')).toHaveCount(0);

    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(CAPTURE_DIR, '01-建房弹窗默认关闭态.png'), fullPage: false });

    await masterSwitch.click();
    await servantSwitch.click();
    await expect(masterSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(servantSwitch).toHaveAttribute('aria-checked', 'true');

    const masterInput = lobby.getByTestId('setup-option-stepper-masterDraftCount-input');
    const servantInput = lobby.getByTestId('setup-option-stepper-servantDraftCount-input');
    await expect(masterInput).toHaveValue('3');
    await expect(servantInput).toHaveValue('3');

    await lobby.getByTestId('setup-option-stepper-servantDraftCount-decrease').click();
    await expect(servantInput).toHaveValue('2');

    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(CAPTURE_DIR, '02-建房弹窗开启随机与步进器.png'), fullPage: false });

    await lobby.getByTestId('create-room-confirm-button').click();
    await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/);
    await expect(page.getByTestId('fate-domination-board')).toBeVisible({ timeout: 45_000 });

    const matchId = decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1)!);
    const read = async () => await getMatchState(matchId, page) as FateState;

    await expect(page.getByRole('tab', { name: '御主', exact: true })).toBeVisible({ timeout: 45_000 });
    const initialCore = (await read()).core;
    const p0MasterPool = initialCore.players['0'].masterDraftPool ?? [];
    const p0ServantPool = initialCore.players['0'].servantDraftPool ?? [];
    expect(p0MasterPool).toHaveLength(3);
    expect(p0ServantPool).toHaveLength(2);

    const masterPanel = page.getByRole('tabpanel', { name: '御主候选' });
    await expect(masterPanel.locator('.fd-identity-candidate')).toHaveCount(3);
    await expect(page.getByText('从随机分配的 3 名御主中选择 1 名')).toBeVisible();
    await page.getByTestId(`fate-setup-master-${p0MasterPool[0]}`).click();
    await expect(page.getByTestId(`fate-setup-master-${p0MasterPool[0]}`)).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(400);

    await page.screenshot({ path: path.join(CAPTURE_DIR, '03-随机御主候选池选角.png'), fullPage: false });

    await page.getByRole('tab', { name: '从者', exact: true }).click();
    const servantPanel = page.getByRole('tabpanel', { name: '从者候选' });
    await expect(servantPanel.locator('.fd-identity-candidate')).toHaveCount(2);
    await expect(page.getByText('从随机分配的 2 名从者中选择 1 名')).toBeVisible();
    await page.getByTestId(`fate-setup-servant-${p0ServantPool[0]}`).click();
    await expect(page.getByTestId(`fate-setup-servant-${p0ServantPool[0]}`)).toHaveAttribute('aria-pressed', 'true');

    const confirm = page.getByTestId('fate-domination-primary-action');
    await expect(confirm).toBeEnabled();
    await page.waitForTimeout(400);

    await page.screenshot({ path: path.join(CAPTURE_DIR, '04-随机从者候选池选角.png'), fullPage: false });

    await confirm.click();
    await expect(page.getByRole('region', { name: '选择御主与从者' })).toHaveCount(0);
    await expect.poll(async () => (await read()).core.players['0']).toMatchObject({
        masterId: p0MasterPool[0],
        servantId: p0ServantPool[0],
    });
});
