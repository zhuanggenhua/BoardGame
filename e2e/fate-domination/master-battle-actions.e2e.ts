import { beginMasterEvidence, finishMasterEvidence } from './mastersEvidence';
import { startSourceSession, releaseSourceSession } from '../framework/sourceIdentity';
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { FATE_EVENTS, FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { createEvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import { initContext } from '../helpers/common';
import { clickMapControl, openFateRepresentativeBoard, panFateMap, type FateState } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ context, baseURL }) => { await startSourceSession(context, baseURL!); });
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

function prepareBattle({ core }: FateState, masterId: string) {
    core.phase = 'battle'; core.round = 3; core.currentPlayerId = '0'; core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
    const miyamaEvent = FATE_EVENTS.find(item => item.id === 'fuyuki_E3')!;
    const shintoEvent = FATE_EVENTS.find(item => item.id === 'fuyuki_E4')!;
    const events = [...core.eventDeck, ...core.currentEvents.miyama, ...core.currentEvents.shinto];
    core.eventDeck = [...new Map(events.filter(item => item.id !== miyamaEvent.id && item.id !== shintoEvent.id).map(item => [item.id, item])).values()];
    core.miyamaEvent = miyamaEvent; core.shintoEvent = shintoEvent; core.shintoEventFaceDown = false;
    core.currentEvents = { miyama: [miyamaEvent], shinto: [shintoEvent] };
    core.battlefield.miyama.eventCards = [miyamaEvent]; core.battlefield.shinto.eventCards = [shintoEvent];
    const player = core.players['0'];
    const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID['servant-saber'];
    const deck = createFateAttackDeck('0', servant.id);
    Object.assign(player, { masterId: master.id, servantId: servant.id, locationId: 'miyama', deploymentSlot: 0,
        mana: 7, hand: deck.splice(0, 3), deck, skills: [...master.skills!, ...servant.skillCards!].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
    core.battlefield.miyama.playerIds = ['0']; core.battlefield.shinto.playerIds = [];
    core.battlefield.workshop.playerIds = []; core.battlefield.recon.playerIds = [];
}

test('脏砚代表态：虫之身花费七魔力移动', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => prepareBattle(state, 'm_zouken'));
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.getByRole('button', { name: /发动.*五百年的执念/ }).click({ timeout: 15_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '脏砚-代表态七魔力移动选择.png') });
    await clickMapControl(page, page.getByTestId('fate-domination-location-shinto'));
    await expect.poll(async () => (await match.read()).core.players['0'].locationId).toBe('shinto');
    await expect.poll(async () => (await match.read()).core.players['0'].mana).toBe(0);
    await panFateMap(page, 0, -240);
    await page.screenshot({ path: path.join(run.stagingDir, '脏砚-代表态七魔力移动后.png') });
    await finishMasterEvidence(evidence, {name:'虫之身到达新都且魔力归零',actual:((await match.read()).core.players['0'].locationId==='shinto' && (await match.read()).core.players['0'].mana===0),expected:true});
    console.log('[截图目录]', run.stagingDir);
});

test('切嗣代表态：起源弹选中对手并消耗魔力', async ({ page, context }, testInfo) => {
    test.setTimeout(90_000);
    await initContext(context, { skipImageGate: false });
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const match = await openFateRepresentativeBoard(page, context, state => {
        prepareBattle(state, 'm_kiritsugu');
        const player = state.core.players['0'];
        player.hand = [{ id: '0:origin-e2e', definitionId: 'Card_Origin' }]; player.activeAttackIds = ['0:origin-e2e'];
        state.core.players['1'].locationId = 'miyama'; state.core.players['1'].deploymentSlot = 1; state.core.players['1'].mana = 5;
        state.core.battlefield.miyama.playerIds = ['0', '1'];
    });
    const evidence = await beginMasterEvidence(page, match.read, run, testInfo);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    await page.getByRole('button', { name: '发动 起源弹' }).click({ timeout: 15_000 });
    await page.screenshot({ path: path.join(run.stagingDir, '切嗣-代表态起源弹选择对手.png') });
    await page.getByRole('button', { name: '调查 对手 1' }).first().click({ timeout: 15_000 });
    await expect.poll(async () => (await match.read()).core.players['1'].mana).toBeLessThan(5);
    await page.screenshot({ path: path.join(run.stagingDir, '切嗣-代表态起源弹结算后.png') });
    await finishMasterEvidence(evidence, {name:'起源弹降低对手魔力',actual:(await match.read()).core.players['1'].mana<5,expected:true});
    console.log('[截图目录]', run.stagingDir);
});
