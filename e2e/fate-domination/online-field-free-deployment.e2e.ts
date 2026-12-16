import { expect, test } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createEvidenceScreenshotRun, getEvidenceScreenshotPathInDirectory } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, startSourceSession } from '../framework/sourceIdentity';
import { initContext } from '../helpers/common';
import { clickMapControl, openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

function prepareFullTerrain({ core }: FateState) {
    core.phase = 'outpost';
    core.round = 3;
    core.situation = FATE_SITUATIONS.find(card => card.id === 'sit1')!;
    core.currentPlayerId = '0';
    core.turnOrder = ['0', '1', '2'];
    core.currentTurnIndex = 0;
    core.battlefield.miyama.playerIds = ['1', '2'];
    core.battlefield.shinto.playerIds = [];
    const seats = [
        ['0', 'm_waver', 'servant-rider', null],
        ['1', 'm_shinji', 'servant-gilles', 0],
        ['2', 'm_kirei', 'servant-saber', 1],
    ] as const;
    for (const [id, masterId, servantId, deploymentSlot] of seats) {
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        Object.assign(core.players[id], {
            masterId, servantId, deploymentSlot, locationId: id === '0' ? null : 'miyama',
            isRevealed: true, skills: [...(master.skills ?? []), ...servant.skillCards!]
                .map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })),
        });
    }
    const tome = core.players['1'].skills.find(skill => skill.id.startsWith('sc_gilles_np:'))!;
    core.battlefieldAttacks = [{ playerId: '1', skillId: tome.id, locationId: 'miyama' }];
}

for (const viewport of [{ width: 1600, height: 900 }, { width: 1280, height: 720 }]) {
    test(`在线场地牌避开普通部署点及棋子 ${viewport.width}×${viewport.height}`, async ({ page, context, baseURL }, testInfo) => {
        test.setTimeout(90_000);
        await page.setViewportSize(viewport);
        await initContext(context, { skipImageGate: false });
        const release = await startSourceSession(context, baseURL!);
        try {
            const { read } = await openFateRepresentativeBoard(page, context, prepareFullTerrain);
            const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
            const field = page.locator('[data-fate-field-attack]');
            const target = page.getByTestId('fate-domination-location-miyama');
            await expect(field).toBeVisible();
            await expect(target).toHaveAttribute('data-fate-slot', 'none');
            await expect.poll(() => target.evaluate(element => {
                const rect = element.getBoundingClientRect();
                return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
            })).toBe(true);
            await page.screenshot({ path: getEvidenceScreenshotPathInDirectory(run.stagingDir, '01-满地利普通部署与场地牌', { requireChineseName: true }) });
            await clickMapControl(page, field);
            await expect(page.getByTestId('fate-inspection-card-face')).toBeVisible();
            await page.keyboard.press('Escape');
            await clickMapControl(page, target);
            await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('miyama');
            expect((await read()).core.players['0'].deploymentSlot).toBeNull();
            const pawn = page.getByRole('button', { name: '玩家1位于深山町' });
            await expect(pawn).toBeVisible();
            await expect.poll(() => field.evaluate((element, selector) => {
                const card = element.getBoundingClientRect();
                const targetPawn = document.querySelector(selector)?.getBoundingClientRect();
                return Boolean(targetPawn && card.left < targetPawn.right && card.right > targetPawn.left && card.top < targetPawn.bottom && card.bottom > targetPawn.top);
            }, '[aria-label="玩家1位于深山町"]')).toBe(false);
            await clickMapControl(page, field);
            await expect(page.getByTestId('fate-inspection-card-face')).toBeVisible();
            await page.keyboard.press('Escape');
            await page.screenshot({ path: getEvidenceScreenshotPathInDirectory(run.stagingDir, '02-部署后棋子与可检视场地牌', { requireChineseName: true }) });
            await captureEvidenceSourceIdentity(page, 'fate-domination');
            console.log('[Fate field free deployment]', run.stagingDir);
        } finally {
            await release();
        }
    });
}

test('极端情况：多张残留牌空槽重叠与满事件槽叠于末卡下方 1280×720', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await initContext(context, { skipImageGate: false });
    const release = await startSourceSession(context, baseURL!);
    try {
        const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
        await openFateRepresentativeBoard(page, context, state => {
            prepareFullTerrain(state);
            const { core } = state;
            core.currentEvents = { ...core.currentEvents, miyama: [core.miyamaEvent] };
            const tome = core.players['1'].skills.find(skill => skill.id.startsWith('sc_gilles_np:'))!;
            const s1 = core.players['0'].skills.find(skill => !skill.isMasterSkill)!;
            const s2 = core.players['2'].skills.find(skill => !skill.isMasterSkill)!;
            core.battlefieldAttacks = [
                { playerId: '1', skillId: tome.id, locationId: 'miyama' },
                { playerId: '0', skillId: s1.id, locationId: 'miyama' },
                { playerId: '2', skillId: s2.id, locationId: 'miyama' },
            ];
        });
        await expect(page.locator('[data-fate-field-attack]')).toHaveCount(3);
        await page.screenshot({ path: getEvidenceScreenshotPathInDirectory(run.stagingDir, '01-多张残留牌空槽扇形重叠', { requireChineseName: true }) });

        await openFateRepresentativeBoard(page, context, state => {
            prepareFullTerrain(state);
            const { core } = state;
            core.currentEvents = { ...core.currentEvents, miyama: [core.miyamaEvent, core.miyamaEvent, core.miyamaEvent] };
            const tome = core.players['1'].skills.find(skill => skill.id.startsWith('sc_gilles_np:'))!;
            const s2 = core.players['2'].skills.find(skill => !skill.isMasterSkill)!;
            core.battlefieldAttacks = [
                { playerId: '1', skillId: tome.id, locationId: 'miyama' },
                { playerId: '2', skillId: s2.id, locationId: 'miyama' },
            ];
        });
        await expect(page.locator('[data-fate-field-attack]')).toHaveCount(2);
        await page.screenshot({ path: getEvidenceScreenshotPathInDirectory(run.stagingDir, '02-满事件槽叠于末卡下方', { requireChineseName: true }) });
        console.log('[Fate field extreme]', run.stagingDir);
    } finally {
        await release();
    }
});
