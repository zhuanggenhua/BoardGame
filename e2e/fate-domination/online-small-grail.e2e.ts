import { expect, test } from '@playwright/test';
import type { GameTransportClient } from '../../src/engine/transport/client';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

test('在线代表态：小圣杯在两张暗置后于回合结束恢复魔力', async ({ page, context }) => {
    test.setTimeout(150_000);
    await initContext(context, { skipImageGate: false });
    const { read, connectPeer } = await openFateRepresentativeBoard(page, context, ({ core }) => {
        Object.assign(core, { phase: 'action', round: 4, turnOrder: ['1', '2', '0'], currentPlayerId: '0', currentTurnIndex: 2,
            situation: FATE_SITUATIONS.find(card => card.id === 'sit1')!,
            situationDeck: [FATE_SITUATIONS.find(card => card.id === 'sit7')!], currentEvents: { miyama: [], shinto: [] } });
        for (const location of Object.values(core.battlefield)) { location.playerIds = []; location.eventCards = []; }
        for (const [id, masterId, servantId, locationId] of [
            ['0', 'm_iliya', 'servant-saber', 'workshop'],
            ['1', 'm_shinji', 'servant-medusa', 'miyama'],
            ['2', 'm_waver', 'servant-cu-chulainn', 'shinto'],
        ] as const) {
            const master = FATE_MASTER_BY_ID[masterId];
            const servant = FATE_SERVANT_BY_ID[servantId];
            const deck = createFateAttackDeck(id, servantId);
            const hand = deck.splice(0, 3);
            Object.assign(core.players[id], { masterId, servantId, locationId, deploymentSlot: 0, hand, deck,
                mana: 5, skills: [...(master.skills ?? []), ...(servant.skillCards ?? [])]
                    .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` })),
                hasPassedAction: id !== '0', normalAttackPlayed: id !== '0',
                activeAttackIds: id === '0' ? [] : hand.slice(0, 2).map(card => card.id),
                playedFaceUpAttackThisRound: id !== '0', faceDownAttackIds: [], activeSkills: [] });
            core.battlefield[locationId].playerIds = [id];
        }
    });
    const peers = ['1', '2'].map(connectPeer);
    const send = async (client: GameTransportClient, type: string, payload: unknown = {}) => {
        const version = client.lastReceivedStateID!;
        expect(client.sendCommand(type, payload)).toBe(true);
        await expect.poll(() => client.lastReceivedStateID, { message: type }).toBeGreaterThan(version);
    };
    try {
        await expect.poll(() => (peers[0].latestState as FateState | undefined)?.core.currentPlayerId).toBe('0');
        const initial = (await read()).core;
        const [first, second] = initial.players['0'].hand;
        const mana = page.getByTestId('fate-self-mana').locator('b');
        const primary = page.getByTestId('fate-domination-primary-action');
        await expect(mana).toHaveText('5');
        await expect(page.getByRole('button', { name: '小圣杯', exact: true })).toHaveAttribute('aria-disabled', 'true');
        await expect(page.getByRole('button', { name: '发动小圣杯', exact: true })).toHaveCount(0);
        await page.getByRole('button', { name: '暗置选牌', exact: true }).click();
        for (const card of [first, second]) await page.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`).click({ position: { x: 12, y: 60 } });
        await expect(primary).toHaveAccessibleName('确认攻击');
        await primary.click();
        await expect.poll(async () => (await read()).core.players['0'].faceDownAttackIds).toEqual([first.id, second.id]);
        await expect(mana).toHaveText('5');
        await expect(primary).toHaveAccessibleName('结束行动');
        await primary.click();
        await expect.poll(async () => (await read()).core.phase).toBe('battle');
        for (const [index, peer] of peers.entries()) {
            await expect.poll(() => (peer.latestState as FateState | undefined)?.core.currentPlayerId).toBe(String(index + 1));
            await send(peer, 'ADVANCE_PHASE');
        }
        await expect(primary).toHaveAccessibleName('完成战斗操作');
        await primary.click();
        for (const label of ['深山町', '新都', '侦察']) {
            await expect(primary).toHaveAccessibleName(`结算${label}`);
            await primary.click();
        }
        await expect.poll(async () => (await read()).core.round).toBe(5);
        const final = await read();
        expect(final.core.situation.id).toBe('sit7');
        expect(final.core.players['0'].mana).toBe(6);
        await expect(mana).toHaveText('6');
        expect(final.sys.actionLog.entries.filter(entry => entry.actorId === '0' && entry.kind === 'FATE_MANA_GAINED'))
            .toEqual([expect.objectContaining({ segments: [expect.objectContaining({ key: 'log.smallGrailMana' })] })]);
    } finally {
        peers.forEach(peer => peer.disconnect());
    }
});
