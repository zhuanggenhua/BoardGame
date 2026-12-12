import { beginMasterEvidence, finishMasterEvidence } from './mastersEvidence';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

test('慎二代表态：回合结束后伪臣之书切换御主', async ({ page, context }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'battle'; core.round = 3; core.turnOrder = ['0', '1', '2'];
        core.currentPlayerId = '0'; core.currentTurnIndex = 0; core.phaseCompletedPlayerIds = ['1', '2'];
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const master = FATE_MASTER_BY_ID.m_shinji, servant = FATE_SERVANT_BY_ID['servant-saber'];
        const player = core.players['0'];
        Object.assign(player, { masterId: master.id, servantId: servant.id, commandSpells: 0, mana: 4,
            locationId: 'workshop', deploymentSlot: 0, hand: [], deck: createFateAttackDeck('0', servant.id),
            activeSkills: [], activeAttackIds: [], skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
        core.battlefield.workshop.playerIds = ['0']; core.battlefield.miyama.playerIds = [];
        core.battlefield.shinto.playerIds = []; core.battlefield.recon.playerIds = [];
        delete core.battleResolution;
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await page.getByTestId('fate-domination-primary-action').click({ timeout: 15_000 });
    await expect.poll(async () => (await match.read()).core.players['0'].masterId, { timeout: 75_000 }).toBe('m_sakura');
    await expect(page.locator('.fd-self-dock')).toContainText('间桐樱');
    await expect(page.getByTestId('fate-round-transition')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('fate-round-transition')).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '慎二-代表态伪臣之书切换后.png') });
    await finishMasterEvidence(evidence, {name:'伪臣之书替换为樱',actual:(await match.read()).core.players['0'].masterId,expected:'m_sakura'});
    console.log('[截图目录]', run.stagingDir);
});
