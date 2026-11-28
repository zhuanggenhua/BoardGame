import { expect, test } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { fateAbilityUsageKey } from '../../src/games/fate-domination/domain/abilitySource';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

test('正式在线代表态二之太刀随发动者移动限制新战场的对魔力', async ({ page, context, browser, baseURL }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    try {
        const { read, connectPeer, seedPeerContext } = await openFateRepresentativeBoard(page, context, ({ core }) => {
            core.phase = 'action'; core.round = 4; core.currentPlayerId = '0';
            core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
            core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
            core.currentEvents = { miyama: [], shinto: [] };
            core.battlefield.miyama.eventCards = []; core.battlefield.shinto.eventCards = [];
            const seats = [
                ['0', 'm_waver', 'servant-sasaki', 'miyama'],
                ['1', 'm_shinji', 'servant-medusa', 'miyama'],
                ['2', 'm_shirou_emiya', 'servant-saber', 'shinto'],
            ] as const;
            for (const [id, masterId, servantId, locationId] of seats) {
                const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID[servantId];
                const deck = createFateAttackDeck(id, servantId);
                const hand = deck.splice(0, 3);
                if (id === '0') {
                    const index = deck.findIndex(card => card.definitionId === 'cardSurveil');
                    expect(index).toBeGreaterThanOrEqual(0);
                    hand.push(deck.splice(index, 1)[0]);
                }
                if (id === '1' && !hand.some(card => card.definitionId === 'cardPreparation')) {
                    const index = deck.findIndex(card => card.definitionId === 'cardPreparation');
                    expect(index).toBeGreaterThanOrEqual(0);
                    hand.push(deck.splice(index, 1)[0]);
                }
                const skills = [...(master.skills ?? []), ...(servant.skillCards ?? [])].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
                const activeSkill = skills.find(skill => skill.id.startsWith(id === '0' ? 'sc_sasaki_2:' : id === '2' ? 'sc_saber_1:' : 'sc_medusa_1:'))!;
                Object.assign(core.players[id], { masterId, servantId, locationId, deploymentSlot: id === '1' ? 1 : 0, hand, deck, skills,
                    activeSkills: [activeSkill.id], activeAttackIds: id === '0' ? [hand.at(-1)!.id] : id === '1' ? [hand.find(card => card.definitionId === 'cardPreparation')!.id] : [],
                    normalAttackPlayed: true, hasPassedAction: false, usedAbilityIds: [], mana: 9 });
            }
            core.battlefield.miyama.playerIds = ['0', '1']; core.battlefield.shinto.playerIds = ['2'];
        });
        const errors: string[] = [];
        const peers = [connectPeer('1'), connectPeer('2', message => errors.push(message))];
        try {
            for (const peer of peers) await expect.poll(() => peer.latestState).toBeTruthy();
            const initial = (await read()).core;
            const skillId = initial.players['0'].skills.find(skill => skill.id.startsWith('sc_sasaki_2:'))!.id;
            const saberId = initial.players['2'].skills.find(skill => skill.id.startsWith('sc_saber_1:'))!.id;
            const preparationId = initial.players['1'].hand.find(card => card.definitionId === 'cardPreparation')!.id;
            await page.getByRole('button', { name: '发动 二之太刀', exact: true }).click();
            await expect.poll(async () => (await read()).core.players['0'].usedAbilityIds).toContain(fateAbilityUsageKey(skillId, 'action'));
            await page.getByRole('button', { name: '发动 急行', exact: true }).click();
            await page.getByTestId('fate-domination-location-shinto').click();
            await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('shinto');
            await page.getByTestId('fate-domination-primary-action').click();
            for (const [index, peer] of peers.entries()) {
                await expect.poll(async () => (await read()).core.currentPlayerId).toBe(String(index + 1));
                await expect.poll(() => (peer.latestState as FateState | undefined)?.core.currentPlayerId).toBe(String(index + 1));
                expect(peer.sendCommand('PASS_ACTION', {})).toBe(true);
            }
            await expect.poll(async () => (await read()).core.phase).toBe('battle');
            await expect.poll(() => (peers[0].latestState as FateState | undefined)?.core.phase).toBe('battle');
            expect(peers[0].sendCommand('PLAY_SKILL', { skillId: preparationId })).toBe(true);
            await expect.poll(async () => (await read()).core.players['1'].usedAbilityIds).toContain(fateAbilityUsageKey(preparationId, 'battle'));
            await expect.poll(() => (peers[1].latestState as FateState | undefined)?.core.players['1'].usedAbilityIds).toContain(fateAbilityUsageKey(preparationId, 'battle'));
            expect(peers[1].sendCommand('PLAY_SKILL', { skillId: saberId })).toBe(true);
            await expect.poll(() => errors.join(' ')).toContain('abilitySuppressed');
            const after = (await read()).core;
            expect(after.players['2'].usedAbilityIds).not.toContain(fateAbilityUsageKey(saberId, 'battle'));
            expect(after.players['2'].mana).toBe(9);
            // 另开真实玩家页面，从受限方视角点击技能；不以传输客户端拒绝代替界面证据。
            const saberContext = await browser.newContext({ viewport: { width: 1600, height: 900 } });
            try {
                await initContext(saberContext, { skipImageGate: false });
                await startSourceSession(saberContext, baseURL!);
                const path = await seedPeerContext(saberContext, '2');
                const saberPage = await saberContext.newPage();
                await saberPage.goto(baseURL! + path, { waitUntil: 'domcontentloaded' });
                await expect(saberPage.getByTestId('fate-domination-board')).toBeVisible({ timeout: 45000 });
                const saberCard = saberPage.getByRole('button', { name: '发动 对魔力', exact: true });
                await expect(saberCard).toHaveAttribute('aria-disabled', 'true');
                const box = await saberCard.boundingBox();
                expect(box).not.toBeNull();
                await saberPage.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
                await expect(saberPage.getByText('当前能力被封印，无法发动。')).toBeVisible();
                const afterClick = (await read()).core;
                expect(afterClick.players['2'].usedAbilityIds).not.toContain(fateAbilityUsageKey(saberId, 'battle'));
                expect(afterClick.players['2'].mana).toBe(9);
                await saberPage.screenshot({ path: 'temp/fate-saber-suppressed-player.png' });
                await captureEvidenceSourceIdentity(saberPage, 'fate-domination');
            } finally {
                await releaseSourceSession(saberContext);
                await saberContext.close();
            }
            await captureEvidenceSourceIdentity(page, 'fate-domination');
        } finally {
            peers.forEach(peer => peer.disconnect());
        }
    } finally {
        await releaseSourceSession(context);
    }
});
