import { expect, test } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard } from './onlineRepresentativeBoard';

test('被污染的圣杯允许两张常规攻击，并可选追加一张', async ({ page, context }) => {
    test.setTimeout(150_000);
    await initContext(context, { skipImageGate: false });
    const match = await openFateRepresentativeBoard(page, context, ({ core }) => {
        Object.assign(core, {
            phase: 'action',
            round: 9,
            turnOrder: ['0', '1', '2'],
            currentPlayerId: '0',
            currentTurnIndex: 0,
            situation: FATE_SITUATIONS.find(card => card.id === 'sit1')!,
            currentEvents: { miyama: [], shinto: [] },
        });
        for (const location of Object.values(core.battlefield)) {
            location.playerIds = [];
            location.eventCards = [];
        }
        const player = core.players['0'];
        const servant = FATE_SERVANT_BY_ID['servant-saber'];
        const deck = createFateAttackDeck('0', servant.id);
        const hand = deck.splice(0, 2);
        Object.assign(player, {
            masterId: 'm_sakura',
            servantId: servant.id,
            isRevealed: true,
            locationId: 'miyama',
            deploymentSlot: 0,
            mana: 0,
            hand,
            deck,
            skills: [...(FATE_MASTER_BY_ID.m_sakura.skills ?? []), ...(servant.skillCards ?? [])]
                .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` })),
            activeSkills: [],
            activeAttackIds: [],
            selectedAttackIds: [],
            selectedFaceDownIds: [],
            normalAttackPlayed: false,
            corruptedGrailActive: true,
            hasPassedAction: false,
        });
        core.battlefield.miyama.playerIds = ['0'];
    });

    const before = await match.read();
    const cards = before.core.players['0'].hand;
    expect(cards).toHaveLength(2);
    await expect(page.getByRole('status').filter({ hasText: '选择两张攻击牌，可追加一张' })).toBeVisible();
    await page.screenshot({ path: 'temp/feedback-closeout/2026-12-22-污染圣杯-两张可确认.png', fullPage: true });

    for (const card of cards) {
        await page.locator(`button[data-card-zone="hand"][data-card-id="${card.id}"]`).click();
    }
    const confirm = page.getByTestId('fate-domination-primary-action');
    await expect(confirm).toHaveAccessibleName('确认攻击');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect.poll(async () => (await match.read()).core.players['0'].activeAttackIds).toEqual(cards.map(card => card.id));
    const after = await match.read();
    expect(after.core.players['0'].normalAttackPlayed).toBe(true);
});
