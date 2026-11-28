import { expect, test } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1920, height: 1080 } });

test('在线代表态测量工房棋子向头像拖动时的镜头约束', async ({ page, context }) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await openFateRepresentativeBoard(page, context, ({ core }) => {
        core.phase = 'action'; core.round = 1; core.currentPlayerId = '0';
        core.turnOrder = ['0', '1', '2']; core.currentTurnIndex = 0;
        core.situation = FATE_SITUATIONS.find(item => item.id === 'sit1')!;
        const seats = [
            ['0', 'm_waver', 'servant-rider', 'workshop'],
            ['1', 'm_shinji', 'servant-medusa', 'shinto'],
            ['2', 'm_shirou_emiya', 'servant-saber', 'miyama'],
        ] as const;
        for (const [id, masterId, servantId, locationId] of seats) {
            const deck = createFateAttackDeck(id, servantId);
            const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID[servantId];
            Object.assign(core.players[id], { masterId, servantId, locationId, deploymentSlot: 0,
                hand: deck.splice(0, 5), deck, skills: [...(master.skills ?? []), ...(servant.skillCards ?? [])].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` })) });
            core.battlefield[locationId].playerIds = [id];
        }
    });
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready');
    const pawn = page.getByRole('button', { name: /玩家1位于/ });
    const avatar = page.locator('.fd-runtime-seat-row .fd-runtime-master-avatar').first();
    const gesture = async () => {
        const point = await page.evaluate(() => {
            const map = document.querySelector<HTMLElement>('.fd-runtime-map')!;
            const r = map.getBoundingClientRect();
            for (let y = Math.max(32, r.top + 32); y < Math.min(innerHeight - 32, r.bottom - 32); y += 24)
                for (let x = Math.max(32, r.left + 32); x < Math.min(innerWidth - 32, r.right - 32); x += 24) {
                    const hit = document.elementFromPoint(x, y);
                    if (hit && map.contains(hit) && !hit.closest('button, .fd-runtime-card, .fd-runtime-pawn')) return { x, y };
                }
            return null;
        });
        expect(point).not.toBeNull();
        return point!;
    };
    const observations = [];
    let resetZoom: string | null = null;
    for (const wheel of [-160, -320, -480]) {
        await page.getByRole('button', { name: '复位', exact: true }).click();
        const currentResetZoom = await page.locator('.fd-runtime-camera-controls span').textContent();
        if (resetZoom === null) resetZoom = currentResetZoom;
        else expect(currentResetZoom).toBe(resetZoom);
        const initial = await gesture();
        await page.mouse.move(initial.x, initial.y); await page.mouse.wheel(0, wheel);
        const before = (await pawn.boundingBox())!, target = (await avatar.boundingBox())!;
        const origin = await gesture();
        const dx = target.x + target.width / 2 - before.x - before.width / 2;
        const dy = target.y + target.height / 2 - before.y - before.height / 2;
        await page.mouse.move(origin.x, origin.y); await page.mouse.down();
        await page.mouse.move(origin.x + dx, origin.y + dy, { steps: 12 }); await page.mouse.up();
        const after = (await pawn.boundingBox())!;
        const hit = await pawn.evaluate(node => { const r = node.getBoundingClientRect(); const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!target && node.contains(target); });
        let isolatedHit: boolean | undefined;
        if (wheel === -320 && !hit) {
            // 仅用于定位：暂时隐藏固定玩家栏，确认是否由该层截获；立即恢复，不作为真实页面验收。
            const isolation = await page.addStyleTag({ content: '.fd-runtime-player-rail { visibility: hidden !important; }' });
            isolatedHit = await pawn.evaluate(node => { const r = node.getBoundingClientRect(); const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!target && node.contains(target); });
            await isolation.evaluate(node => node.remove());
        }
        observations.push({ wheel, zoom: await page.locator('.fd-runtime-camera-controls span').textContent(), origin, dx, dy, before, after, target, hit, isolatedHit });
    }
    await page.getByRole('button', { name: '复位', exact: true }).click();
    await expect(page.locator('.fd-runtime-camera-controls span')).toHaveText(resetZoom!);
    console.log('[Fate 地图遮挡诊断]', JSON.stringify(observations));
});
