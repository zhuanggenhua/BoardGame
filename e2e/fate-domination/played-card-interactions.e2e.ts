import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FATE_EVENTS, FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { fateAbilityUsageKey } from '../../src/games/fate-domination/domain/abilitySource';
import { hasFateSpecialAttack } from '../../src/games/fate-domination/domain/attackSelection';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { createEvidenceScreenshotRun, promoteEvidenceScreenshotRun, type EvidenceScreenshotIndexEntry } from '../framework/evidenceScreenshots';
import { captureEvidenceSourceIdentity, releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { initContext } from '../helpers/common';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

const desktop = { viewport: { width: 1920, height: 1080 } };
const chainId = 'fate-played-card-representative';
const screens = {
    'action-button': '已出牌上方出现独立发动按钮',
    'adjusted-power': '同一手牌回显增威和减威标记',
    'pinned-inspection': '点击已出技能牌后显示固定放大',
};
test.use(desktop);
test.afterEach(async ({ context }) => { await releaseSourceSession(context); });

function preparePlayedCards({ core }: FateState) {
    core.phase = 'action';
    core.round = 4;
    core.turnOrder = ['1', '2', '0'];
    core.currentPlayerId = '0';
    core.currentTurnIndex = 2;
    core.situation = FATE_SITUATIONS.find(card => card.id === 'sit5')!;
    const miyamaEvent = FATE_EVENTS.find(card => card.id === 'fuyuki_E18')!;
    const shintoEvent = FATE_EVENTS.find(card => card.id === 'fuyuki_E19')!;
    core.currentEvents = { miyama: [miyamaEvent], shinto: [shintoEvent] };
    core.miyamaEvent = miyamaEvent;
    core.battlefield.miyama.eventCards = core.currentEvents.miyama;
    core.battlefield.shinto.eventCards = core.currentEvents.shinto;
    core.eventDeck = core.eventDeck.filter(card => card.id !== miyamaEvent.id && card.id !== shintoEvent.id);
    const seats = [
        ['0', 'm_kirei', 'servant-archer', 'miyama', 0],
        ['1', 'm_shirou_emiya', 'servant-saber', 'miyama', 1],
        ['2', 'm_waver', 'servant-cu-chulainn', 'shinto', 0],
    ] as const;
    for (const [id, masterId, servantId, locationId, deploymentSlot] of seats) {
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        const deck = createFateAttackDeck(id, servantId);
        const definitions = id === '0' ? ['cardB1', 'cardQ1', 'cardPreparation'] : ['cardB1', 'cardB2'];
        const hand = definitions.map(definitionId => deck.find(card => card.definitionId === definitionId)!);
        const skills = [...(master.skills ?? []), ...(servant.skillCards ?? [])]
            .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` }));
        const activeSkillPrefix = id === '0' ? 'sc_emiya_2:' : 'sc_saber_2:';
        const activeSkill = skills.find(skill => skill.id.startsWith(activeSkillPrefix));
        const committed = id === '0' ? [hand.find(card => card.definitionId === 'cardPreparation')!] : activeSkill ? [hand[0]] : hand;
        const player = core.players[id];
        Object.assign(player, {
            masterId, servantId, locationId, deploymentSlot, hand, skills,
            deck: deck.filter(card => !hand.includes(card)), mana: 8,
            activeAttackIds: committed.map(card => card.id), activeSkills: activeSkill ? [activeSkill.id] : [],
            isRevealed: id === '0', revealedSkillIds: id === '0'
                ? skills.filter(skill => !skill.isMasterSkill).map(skill => skill.id)
                : activeSkill ? [activeSkill.id] : [],
            normalAttackPlayed: true, playedFaceUpAttackThisRound: true, hasPassedAction: id !== '0',
        });
        player.playedSpecialAttackThisRound = hasFateSpecialAttack(player, [...player.activeAttackIds, ...player.activeSkills]);
    }
    core.battlefield.miyama.playerIds = ['0', '1'];
    core.battlefield.shinto.playerIds = ['2'];
}

async function cardGeometry(page: Page) {
    return page.evaluate(() => {
        const round = (value: number) => Number(value.toFixed(2));
        const box = (node: Element) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return { x: round(x), y: round(y), width: round(width), height: round(height) };
        };
        const overlap = (a: DOMRect, b: DOMRect) => round(
            Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
            Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)),
        );
        const cards = [...document.querySelectorAll('.fd-runtime-hand-grid .fd-runtime-card')];
        const adjustment = [...document.querySelectorAll('.fd-card-power-adjustment')].map(node => {
            const card = node.closest('.fd-runtime-card')!;
            const rect = node.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return {
                card: card.getAttribute('data-card-id') ?? card.getAttribute('data-tutorial-id'),
                value: node.textContent, box: box(node), cardBox: box(card),
                adjacentOverlap: Math.max(0, ...cards.filter(other => other !== card).map(other => overlap(rect, other.getBoundingClientRect()))),
                centerHitsCard: card.contains(hit),
            };
        });
        const actions = [...document.querySelectorAll<HTMLButtonElement>('.fd-card-above-btn')].map(node => {
            const card = node.closest('.fd-runtime-card-shell')!.querySelector('.fd-runtime-card')!;
            const rect = node.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(node);
            const label = range.getBoundingClientRect();
            return {
                label: node.getAttribute('aria-label'), text: node.textContent, box: box(node),
                cardGap: round(card.getBoundingClientRect().top - rect.bottom),
                cardOverlap: overlap(rect, card.getBoundingClientRect()),
                adjacentOverlap: Math.max(0, ...cards.filter(other => other !== card).map(other => overlap(rect, other.getBoundingClientRect()))),
                labelWidth: round(label.width), labelHeight: round(label.height),
                textFits: label.left >= rect.left && label.right <= rect.right && label.top >= rect.top && label.bottom <= rect.bottom,
                centerHitsButton: node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
            };
        });
        const inspection = document.querySelector('.fd-runtime-inspection.is-pinned');
        const face = inspection?.querySelector('.fd-inspection-card-face');
        const rect = face?.getBoundingClientRect();
        return {
            viewport: { width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio }, adjustment, actions,
            inspection: inspection && face && rect ? {
                box: box(inspection), face: box(face),
                margins: [rect.top, innerWidth - rect.right, innerHeight - rect.bottom, rect.left].map(round),
                cardArt: face.firstElementChild ? box(face.firstElementChild) : null,
                centerHitsFace: face.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
            } : null,
        };
    });
}

async function clickVisibleCenter(control: Locator, page: Page) {
    await expect(control).toBeVisible({ timeout: 15_000 });
    const point = await control.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        return { x, y, hitsControl: element.contains(document.elementFromPoint(x, y)) };
    });
    expect(point.hitsControl).toBe(true);
    await page.mouse.click(point.x, point.y);
}

test('在线合法代表态：已出卡片区分卡面检视与分阶段发动，并显示威力变化', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
    const captureContract = JSON.stringify({
        version: 1, gameId: 'fate-domination', evidenceCategory: 'independent',
        reviewFile: 'visual-review.json', reviewerKind: 'primary-agent',
        requiredStates: Object.entries(screens).map(([uiStateId, reason]) => ({ chainId, uiStateId, viewport: 'desktop', reason })),
    }, null, 2);
    await writeFile(join(run.stagingDir, 'capture-contract.json'), captureContract);
    const { matchId, read, connectPeer, seedPeerContext } = await openFateRepresentativeBoard(page, context, preparePlayedCards);
    const frames: Array<{ file: string } & Awaited<ReturnType<typeof cardGeometry>>> = [];
    const media: EvidenceScreenshotIndexEntry[] = [];
    const uiStates: Array<{ id: string; stepId: string; change: string; viewport: string; sha256: string }> = [];
    const capture = async (id: keyof typeof screens, name: string, uiChange: NonNullable<EvidenceScreenshotIndexEntry['uiChange']>) => {
        await page.mouse.move(12, 12);
        const file = `${name}.png`;
        const screenshot = await page.screenshot({ path: join(run.stagingDir, file), animations: 'disabled' });
        frames.push({ file, ...(await cardGeometry(page)) });
        uiStates.push({ id, stepId: id, change: uiChange, viewport: 'desktop', sha256: createHash('sha256').update(screenshot).digest('hex') });
        media.push({
            path: relative(process.cwd(), join(run.stableDir, file)).replace(/\\/g, '/'),
            chainId, chainStep: media.length + 1, stage: '独特界面态', role: 'main-flow', transition: screens[id],
            viewport: 'desktop', viewportSize: '1920x1080', description: screens[id],
            uiStateId: id, uiChange, uiChangeReason: screens[id], behaviorStepId: id, requirements: [screens[id]],
        });
    };

    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
    const initial = (await read()).core.players['0'];
    const preparation = initial.hand.find(card => card.definitionId === 'cardPreparation')!;
    const strength = initial.hand.find(card => card.definitionId === 'cardB1')!;
    const agility = initial.hand.find(card => card.definitionId === 'cardQ1')!;
    const handCard = (id: string) => page.locator(`[data-card-zone="hand"][data-card-id="${id}"]`);
    const preparationAbility = page.getByRole('button', { name: '发动 远隔操作', exact: true });
    const pinned = page.getByTestId('fate-runtime-inspection').and(page.locator('.is-pinned'));
    const snapshot = async () => {
        const { core } = await read();
        return {
            authoritative: { matchId, phase: core.phase, seat: core.currentPlayerId, usedAbilities: core.players['0'].usedAbilityIds },
            visible: {
                url: page.url(), preparationAbility: await preparationAbility.isVisible(), pinned: await pinned.isVisible(),
                strengthPower: await handCard(strength.id).locator('.fd-card-power-adjustment').allTextContents(),
                agilityPower: await handCard(agility.id).locator('.fd-card-power-adjustment').allTextContents(),
            },
        };
    };
    const steps: Array<{ id: string; action: string; before: Awaited<ReturnType<typeof snapshot>>; after: Awaited<ReturnType<typeof snapshot>>; assertions: Array<{ name: string; actual: unknown; expected: unknown }> }> = [];
    await expect(preparationAbility).toBeVisible();
    await expect(handCard(agility.id).locator('[data-power-change="increase"]')).toHaveText('↑4');
    const actionBefore = await snapshot();
    await capture('action-button', '01-卡牌上方的效果按钮', 'interaction-mode');
    await clickVisibleCenter(preparationAbility, page);
    const actionAbility = fateAbilityUsageKey(preparation.id, 'action');
    await expect.poll(async () => (await read()).core.players['0'].usedAbilityIds).toContain(actionAbility);
    const actionAfter = await snapshot();
    steps.push({ id: 'action-button', action: '通过已出牌上方的发动按钮使用行动阶段远隔操作', before: actionBefore, after: actionAfter,
        assertions: [{ name: '行动阶段发动已消费', actual: actionAfter.authoritative.usedAbilities.includes(actionAbility), expected: true }] });

    const primary = page.getByTestId('fate-domination-primary-action');
    await primary.click();
    await expect.poll(async () => (await read()).core.phase).toBe('battle');
    await expect(handCard(strength.id).locator('.fd-card-power-adjustment')).toHaveCount(0);
    const powerBefore = await snapshot();
    const second = await context.browser()!.newContext({ ...desktop, baseURL });
    const peer = connectPeer('2');
    try {
        await initContext(second, { skipImageGate: false });
        await startSourceSession(second, baseURL!);
        const saber = await second.newPage();
        await saber.goto(await seedPeerContext(second, '1'));
        await clickVisibleCenter(saber.getByRole('button', { name: '发动 风王结界', exact: true }), saber);
        await expect(handCard(strength.id).locator('[data-power-change="decrease"]')).toHaveText('↓0');
        await expect(handCard(agility.id).locator('[data-power-change="increase"]')).toHaveText('↑4');
        await saber.getByTestId('fate-domination-primary-action').click();
        await expect.poll(() => (peer.latestState as FateState | undefined)?.core.currentPlayerId).toBe('2');
        expect(peer.sendCommand('ADVANCE_PHASE', {})).toBe(true);
        await expect.poll(async () => (await read()).core.currentPlayerId).toBe('0');
        await captureEvidenceSourceIdentity(saber, 'fate-domination');
    } finally {
        peer.disconnect();
        await releaseSourceSession(second);
        await second.close();
    }

    await expect(preparationAbility).toBeVisible();
    const powerAfter = await snapshot();
    steps.push({ id: 'adjusted-power', action: '第二席发动风王结界，主视角读回卡面威力', before: powerBefore, after: powerAfter,
        assertions: [
            { name: '力量卡新出现减威标记', actual: powerAfter.visible.strengthPower, expected: ['↓0'] },
            { name: '敏捷卡保留增威标记', actual: powerAfter.visible.agilityPower, expected: ['↑4'] },
        ] });
    await capture('adjusted-power', '02-威力增减贴在卡面', 'layout');
    const servantSkillId = initial.activeSkills[0];
    const skillCard = page.locator(`[data-card-zone="active-skill"][data-tutorial-id="fate-card-${servantSkillId}"]`);
    const inspectionBefore = await snapshot();
    await clickVisibleCenter(skillCard, page);
    await expect(pinned.getByTestId('fate-inspection-card-face')).toBeVisible();
    const inspectionAfter = await snapshot();
    expect(inspectionAfter.authoritative).toEqual(inspectionBefore.authoritative);
    steps.push({ id: 'pinned-inspection', action: '点击已出技能牌卡面中心打开检视', before: inspectionBefore, after: inspectionAfter,
        assertions: [
            { name: '固定检视可见', actual: inspectionAfter.visible.pinned, expected: true },
            { name: '只读检视保留规则状态', actual: inspectionAfter.authoritative, expected: inspectionBefore.authoritative },
        ] });
    await capture('pinned-inspection', '03-点击已出技能牌后的固定放大', 'panel');
    await page.keyboard.press('Escape');
    await expect(pinned).toHaveCount(0);
    const battleBefore = await snapshot();
    await clickVisibleCenter(preparationAbility, page);
    const battleAbility = fateAbilityUsageKey(preparation.id, 'battle');
    await expect.poll(async () => (await read()).core.players['0'].usedAbilityIds).toContain(battleAbility);
    const battleAfter = await snapshot();
    steps.push({ id: 'battle-button', action: '退出固定检视并从已出牌上方再次发动战斗阶段远隔操作', before: battleBefore, after: battleAfter,
        assertions: [
            { name: '固定检视已关闭', actual: battleAfter.visible.pinned, expected: false },
            { name: '战斗阶段发动已消费', actual: battleAfter.authoritative.usedAbilities.includes(battleAbility), expected: true },
        ] });

    for (const step of steps) {
        for (const { name, actual, expected } of step.assertions) expect(actual, name).toEqual(expected);
    }
    await writeFile(join(run.stagingDir, 'DOM与尺寸.json'), JSON.stringify(frames, null, 2));
    const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
    await writeFile(join(run.stagingDir, 'behavior-trace.json'), JSON.stringify({
        gameId: 'fate-domination', evidenceCategory: 'independent', chainId, matchId, sourceRun: run.runId, ...identity,
        captureContract: { sha256: createHash('sha256').update(captureContract).digest('hex') },
        status: 'PASS', visualStatus: 'pending', outcome: '独立发动、卡面固定检视、增减威力和分阶段消费通过',
        fixtureBoundary: { kind: 'representative-state', note: '预置在线房中的已出牌和手牌。第三席使用传输客户端交棒，证据范围为第一席与第二席的真实卡牌输入。' },
        steps, uiStates,
    }, null, 2));
    const directory = await promoteEvidenceScreenshotRun(run, {
        version: 2, gameId: 'fate-domination', evidenceCategory: 'independent', capturePolicy: 'distinct-ui-state',
        media: media.map(item => ({ ...item, sourceRevision: identity.sourceRevision })),
    });
    console.log(`Fate card interaction evidence: ${directory}`);
});
