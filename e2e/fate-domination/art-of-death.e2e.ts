import { beginMasterEvidence, finishMasterEvidence } from './mastersEvidence';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });
test('死之艺术从牌桌发动并选择战果', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const player = core.players['0'];
        const master = FATE_MASTER_BY_ID.m_ryuunosuke, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
            mana: 4, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        player.activeSkills = [player.skills.find(skill => skill.isMasterSkill && skill.id.startsWith('s2:'))!.id];
        core.battlefield.miyama.playerIds = ['0'];
        core.battlefield.shinto.playerIds = []; core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '龙之介-代表态死之艺术激活.png') });
    await page.getByRole('button', { name: '发动死之艺术' }).click();
    await expect(page.getByRole('dialog', { name: '死之艺术' })).toBeVisible();
    await page.screenshot({ path: path.join(run.stagingDir, '龙之介-代表态死之艺术选择.png') });
    await page.getByRole('button', { name: '获得 2 点战果' }).click();
    await expect.poll(async () => (await match.read()).core.players['0'].victoryPoints).toBe(2);
    await finishMasterEvidence(evidence, {name:'死之艺术获得战果',actual:(await match.read()).core.players['0'].victoryPoints,expected:2});
    console.log('[截图目录]', run.stagingDir);
});
