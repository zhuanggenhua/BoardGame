import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { captureEvidenceSourceIdentity, startSourceSession } from '../framework/sourceIdentity';
import { assertNoFatalFrontendErrors, attachPageDiagnostics, initContext, waitForFrontendAssets, waitForTestHarness } from '../helpers/common';
import { expectReadableMageWarsPreview } from './helpers/cardPreview';
import { playTutorialOpening } from './helpers/tutorialOpening';

const wolf = 'mwobj-0-2819-1';
const secondWolf = 'mwobj-0-2819-2';
const unicorn = 'mwobj-1-2814-1';
const lair = 'mwobj-0-2218-1';
const wand = 'mwobj-0-3725-1';
const bow = 'mwobj-1-3722-1';
const arcaneStaff = 'mwobj-0-3704-1';
const hydra = 'mwobj-0-2901-1';
const familiar = 'mwobj-0-2905-1';
const fox = 'mwobj-0-2812-1';

const field = (page: Page, id: string) => page.locator(`[data-testid="mage-wars-zone-field-card"][data-object-id="${id}"]`);
const attached = (page: Page, id: string) => page.locator(`[data-testid="mage-wars-attached-card"][data-object-id="${id}"]`);
const mage = (page: Page, id: string) => page.locator(`[data-testid="mage-wars-zone-mage-entity"][data-player-id="${id}"]`);
const zone = (page: Page, id: string) => page.getByTestId(`mage-wars-arena-zone-${id}`);
const prepared = (page: Page, id: number) => page.locator(`[data-tutorial-id="mw-prepared-card-${id}"]`);
const option = (page: Page, id: string) => page.locator(`[data-testid="mage-wars-interaction-option"][data-option-id="${id}"]`);
const click = (locator: Locator) => locator.click({ timeout: 15_000 });

const findZoneClickPoint = (locator: Locator) => locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    for (const [rx, ry] of [[0.5, 0.5], [0.25, 0.25], [0.5, 0.25], [0.75, 0.25], [0.25, 0.5], [0.75, 0.5], [0.25, 0.75], [0.5, 0.75], [0.75, 0.75]]) {
        const x = rect.left + rect.width * rx;
        const y = rect.top + rect.height * ry;
        const hit = document.elementFromPoint(x, y);
        if (hit && element.contains(hit) && !hit.closest('button, [data-testid="tutorial-overlay-card"]')) {
            return { x, y };
        }
    }
    return null;
});

async function bookCard(page: Page, cardId: number, category = 'all', beforeSelect?: () => Promise<void>) {
    await click(page.getByTestId(`mage-wars-spellbook-category-${category}`));
    const card = page.locator(`[data-testid="mage-wars-desktop-spellbook-card"][data-source-card-id="${cardId}"]`);
    const next = page.getByTestId('mage-wars-spellbook-next-page');
    while (!await card.isVisible() && !await next.isDisabled()) {
        await click(next);
    }
    await expect(card.locator('[data-card-atlas-img]')).toBeVisible({ timeout: 30_000 });
    await beforeSelect?.();
    await click(card);
}

async function readMatch(page: Page) {
    return page.evaluate(() => {
        const state = window as Window & { __BG_TEST_HARNESS__?: { state?: { get?: () => unknown } } };
        return state.__BG_TEST_HARNESS__?.state?.get?.() as {
            core?: { turnNumber: number; phaseActorId?: string; currentPlayerId?: string; gameResult?: { winner: string }; objects: Record<string, { guarding: boolean; damage: number; zoneId: string }> };
            sys?: {
                tutorial?: { step?: { id: string }; active?: boolean };
                eventStream?: { nextId: number; entries: Array<{ id: number; event: { type: string; payload?: { playerId?: string } } }> };
            };
        } | undefined;
    });
}

async function snapshot(page: Page) {
    const state = await readMatch(page);
    return {
        visible: await page.evaluate(() => {
            const readText = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
            const observed = window as Window & { __mageTutorialInputs?: Array<{ kind: string; target: string; trusted: boolean }> };
            return {
                url: location.href,
                step: document.querySelector('[data-tutorial-step]')?.getAttribute('data-tutorial-step') ?? null,
                connected: document.querySelector('[data-testid="mage-wars-board"]') != null,
                gameOver: document.querySelector('[data-testid="endgame-overlay"]') != null,
                dice: readText('mage-wars-fx-attack-dice-summary'),
                healing: readText('mage-wars-fx-healing-number'),
                choices: readText('mage-wars-interaction-dock'),
                wallRolls: [...document.querySelectorAll('[data-testid="mage-wars-wall-attack-roll-total"]')].map(element => element.textContent),
                inputs: observed.__mageTutorialInputs?.splice(0) ?? [],
            };
        }),
        authoritative: {
            round: state?.core?.turnNumber ?? null,
            actor: state?.core?.phaseActorId ?? state?.core?.currentPlayerId ?? null,
            step: state?.sys?.tutorial?.step?.id ?? null,
            guard: state?.core?.objects[wolf]?.guarding ?? null,
            wolfDamage: state?.core?.objects[wolf]?.damage ?? null,
            newWolfZone: state?.core?.objects[secondWolf]?.zoneId ?? null,
            winner: state?.core?.gameResult?.winner ?? null,
        },
    };
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 1054, height: 652 }]) {
    test(`教程首屏可读与守卫操作 ${viewport.width}×${viewport.height}`, async ({ context, page, baseURL }, info) => {
        test.setTimeout(300_000);
        if (!baseURL) throw new Error('教程验收需要正式页面基址');
        await page.setViewportSize(viewport);
        await initContext(context, { storageKey: 'mage-wars-tutorial-opening', skipTutorial: false, locale: 'zh-CN', skipImageGate: false, blockCdnAssets: false });
        const releaseSource = await startSourceSession(context, baseURL);
        try {
            await page.goto('/play/mage-wars/tutorial', { waitUntil: 'domcontentloaded' });
            await waitForFrontendAssets(page, 45_000);
            const board = page.getByTestId('mage-wars-board');
            const entry = page.getByTestId('tutorial-catalog-entry-mage-wars-basic');
            await expect(board.or(entry).first()).toBeVisible({ timeout: 60_000 });
            if (await entry.isVisible()) await click(entry);
            await playTutorialOpening(page, async (name) => {
                await page.screenshot({ path: info.outputPath(`opening-${name}.png`) });
            });
            const guardStep = page.locator('[data-tutorial-step="guard-wolf"]');
            const guard = page.getByTestId('mage-wars-selected-unit-guard');
            await expect(guardStep).toBeVisible();
            await expect(guard).toHaveCount(0);
            const arenaViewport = page.getByTestId('mage-wars-arena-viewport');
            await expect(arenaViewport).toHaveAttribute('data-zoom-pan-target-state', 'settled');
            const shelf = page.getByTestId('mage-wars-desktop-spellbook-shelf');
            const prompt = page.getByTestId('tutorial-overlay-card');
            await expect(prompt).toHaveAttribute('data-tutorial-anchor', `mw-arena-object-${wolf}`);
            const subjects = [mage(page, '0'), field(page, wolf), field(page, unicorn)];
            const assertOpeningIsVisible = async (phaseTip?: Locator) => {
                await expect.poll(async () => {
                    const [hud, tip, ...bounds] = await Promise.all([shelf, prompt, ...subjects].map((entry) => entry.boundingBox()));
                    if (!hud || !tip || bounds.some((rect) => rect == null)) return false;
                    if (phaseTip && !await phaseTip.isVisible()) return false;
                    return bounds.every((rect) => rect != null
                        && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= viewport.width
                        && rect.y + rect.height <= viewport.height);
                }).toBe(true);
            };
            await assertOpeningIsVisible();
            await page.screenshot({ path: info.outputPath('01-第五回合单局开场.png') });
            const phase = page.locator('[data-testid="mage-wars-phase-progress-item"][data-phase-id="creatureAction"]');
            await phase.hover();
            const phaseTip = page.getByTestId('info-tooltip');
            await expect(phaseTip).toContainText('行动');
            await assertOpeningIsVisible(phaseTip);
            await page.screenshot({ path: info.outputPath('02-阶段悬浮提示.png') });
            const arena = page.getByTestId('mage-wars-arena-viewport-content');
            const initialTransform = await arena.evaluate((el) => el.style.transform);
            await click(field(page, wolf));
            expect(await arena.evaluate((el) => el.style.transform)).toBe(initialTransform);
            await assertOpeningIsVisible();
            await expect(guard).toBeEnabled();
            await expect(prompt).toHaveAttribute('data-tutorial-anchor', 'mw-selected-unit-guard');
            await page.screenshot({ path: info.outputPath('03-选中灰狼后显示守卫入口.png') });
            await click(guard);
            await expect(page.locator('[data-tutorial-step="heal-wolf"]')).toBeVisible();
            await expect(field(page, wolf).getByTestId('mage-wars-guard-token-slot')).toBeVisible();
            await expect.poll(async () => (await readMatch(page))?.core?.objects[wolf]?.guarding).toBe(true);
            expect(await arena.evaluate((el) => el.style.transform)).toBe(initialTransform);
            const healCard = prepared(page, 3402);
            await expect(healCard).toBeInViewport({ ratio: 0.95 });
            await expect(prompt).toHaveAttribute('data-tutorial-anchor', 'mw-prepared-card-3402');
            await click(healCard);
            await expect(field(page, wolf)).toHaveAttribute('data-field-card-role', 'target');
            await expect(prompt).toHaveAttribute('data-tutorial-anchor', `mw-arena-object-${wolf}`);
            await writeFile(info.outputPath('source-identity.json'), JSON.stringify(await captureEvidenceSourceIdentity(page, 'mage-wars'), null, 2));
        } finally {
            await releaseSource();
        }
    });
}

test('单局教程从守卫到同局自由对战的真实点击链', async ({ context, page, baseURL }, testInfo) => {
    const followToEnd = process.env.PW_MW_TUTORIAL_FOLLOW_TO_END === 'true';
    test.setTimeout(followToEnd ? 3_000_000 : 2_400_000);
    const compact = process.env.PW_MW_TUTORIAL_COMPACT === 'true';
    const mediaMarks: Array<{ name: string; epochMs: number }> = [];
    const markMedia = async (name: string) => {
        mediaMarks.push({ name, epochMs: Date.now() });
        await writeFile(testInfo.outputPath('media-timing.json'), JSON.stringify(mediaMarks, null, 2));
    };
    await markMedia('test-start');
    const chainId = compact ? 'tutorial-compact' : 'tutorial-desktop';
    const lairEvidenceDir = `test-results/evidence-screenshots/_temporary/mage-wars/巢穴教程/${process.env.PW_E2E_SESSION_ID ?? testInfo.testId}`;
    const captureContract = await readFile('e2e/mage-wars/tutorial-capture-contract.json');
    const captureStates = new Set<string>((JSON.parse(captureContract.toString('utf8')).requiredStates as Array<{ chainId: string; uiStateId: string }>)
        .filter((entry) => entry.chainId === chainId).map((entry) => entry.uiStateId));
    const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
    await page.setViewportSize(compact ? { width: 1366, height: 768 } : { width: 1920, height: 1080 });
    await initContext(context, { storageKey: 'mage-wars-single-match-tutorial', skipTutorial: false, locale: 'zh-CN', skipImageGate: false, blockCdnAssets: false });
    if (!baseURL) throw new Error('教程验收需要正式页面基址');
    const releaseSource = await startSourceSession(context, baseURL);
    const diagnostics = attachPageDiagnostics(page);
    await page.addInitScript(() => {
        const observed = window as Window & { __mageTutorialInputs?: Array<{ kind: string; target: string; trusted: boolean }> };
        observed.__mageTutorialInputs = [];
        const record = (event: Event) => {
            const element = event.target instanceof Element ? event.target.closest('[data-testid], [data-tutorial-id], button, select') : null;
            const target = element?.getAttribute('data-testid') ?? element?.getAttribute('data-tutorial-id')
                ?? element?.getAttribute('aria-label') ?? element?.textContent?.trim().slice(0, 60) ?? '页面';
            observed.__mageTutorialInputs?.push({ kind: event.type, target, trusted: event.isTrusted });
        };
        document.addEventListener('click', record, true);
        document.addEventListener('change', record, true);
        document.addEventListener('wheel', record, { capture: true, passive: true });
    });
    let before = await snapshot(page);
    await page.goto('/play/mage-wars/tutorial', { waitUntil: 'domcontentloaded' });
    await waitForFrontendAssets(page, 45_000);
    const board = page.getByTestId('mage-wars-board');
    const entry = page.getByTestId('tutorial-catalog-entry-mage-wars-basic');
    await expect(board.or(entry).first()).toBeVisible({ timeout: 60_000 });
    if (await entry.isVisible()) await click(entry);
    await expect(board).toBeVisible({ timeout: 60_000 });
    await waitForTestHarness(page, 20_000);

    let imageNumber = 0;
    const steps: { id: string; action: string; before: typeof before; after: typeof before; assertions: { name: string; actual: unknown; expected: unknown }[] }[] = [];
    const uiStates: { id: string; stepId: string; change: string; viewport: string; sha256: string; filename: string }[] = [];
    const shot = async (name: string, change = 'panel') => {
        expect(uiStates.some((entry) => entry.id === name)).toBe(false);
        if (change !== 'animation-phase') {
            await expect.poll(() => page.evaluate(() => {
                const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="mage-wars-desktop-spellbook-card"][data-source-card-id]')];
                return cards.every((card) => {
                    const rect = card.getBoundingClientRect();
                    if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) return true;
                    const img = card.querySelector<HTMLImageElement>('[data-card-atlas-img]');
                    return Boolean(img?.complete && img.naturalWidth > 0);
                });
            }), { message: `等待「${name}」中可见的法术书卡面加载`, timeout: 30_000 }).toBe(true);
            await expect.poll(() => page.evaluate(() => {
                const panels = document.querySelectorAll('[data-testid="tutorial-overlay-card"],[data-testid="mage-wars-card-magnify-overlay"]');
                return [...panels].flatMap((panel) => panel.getAnimations({ subtree: true })).some((animation) => (
                    animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime)
                ));
            }), { message: `等待「${name}」的真实动效结束`, timeout: 8_000 }).toBe(false);
        }
        const beforeCapture = change === 'animation-phase' ? undefined : await snapshot(page);
        if (!captureStates.has(name)) {
            const after = beforeCapture ?? await snapshot(page);
            const inputs = after.visible.inputs.map(({ kind, target, trusted }) => `${kind} ${target}${trusted ? '' : ' (程序触发)'}`);
            steps.push({
                id: `${after.authoritative.step ?? 'endgame'}-step-${steps.length + 1}`,
                action: inputs.length ? `${inputs.join('；')}；观察${name}` : `观察${name}`,
                before, after,
                assertions: [
                    { name: '棋盘渲染', actual: after.visible.connected, expected: true },
                    ...(after.visible.gameOver ? [{ name: '有正式胜负结果', actual: Boolean(after.authoritative.winner), expected: true }] : []),
                ],
            });
            expect(after.visible.connected, name).toBe(true);
            before = after;
            return;
        }
        imageNumber += 1;
        const filename = `${String(imageNumber).padStart(2, '0')}-${name}.png`;
        const bytes = await page.screenshot({
            path: testInfo.outputPath('screenshots', filename),
            timeout: 15_000,
        });
        if (!compact) {
            await mkdir(`${lairEvidenceDir}/screenshots`, { recursive: true });
            await writeFile(`${lairEvidenceDir}/screenshots/${filename}`, bytes);
        }
        const after = beforeCapture ?? await snapshot(page);
        expect(after.visible.connected, name).toBe(true);
        const id = `${after.authoritative.step ?? 'endgame'}-${imageNumber}`;
        const inputs = after.visible.inputs.map(({ kind, target, trusted }) => `${kind} ${target}${trusted ? '' : ' (程序触发)'}`);
        steps.push({
            id, action: inputs.length ? `${inputs.join('；')}；观察${name}` : `观察${name}`, before, after,
            assertions: [
                { name: '棋盘渲染', actual: after.visible.connected, expected: true },
                ...(after.visible.gameOver ? [{ name: '有正式胜负结果', actual: Boolean(after.authoritative.winner), expected: true }] : []),
            ],
        });
        uiStates.push({ id: name, stepId: id, change, viewport: 'desktop', sha256: sha256(bytes), filename });
        before = after;
    };
    const finishEvidence = async (outcome: string) => {
        const sourceRun = process.env.PW_E2E_OUTPUT_DIR?.split(/[/\\]/).filter(Boolean).at(-1) ?? testInfo.testId;
        let identity: Awaited<ReturnType<typeof captureEvidenceSourceIdentity>>;
        try {
            identity = await captureEvidenceSourceIdentity(page, 'mage-wars');
        } catch (error) {
            await writeFile(testInfo.outputPath('diagnostic-behavior-trace.json'), JSON.stringify({
                gameId: 'mage-wars', evidenceCategory: 'tutorial', chainId, status: 'SOURCE-IDENTITY-FAILED',
                outcome, sourceRun, viewport: page.viewportSize(), captureContract: { sha256: sha256(captureContract) },
                steps, uiStates, sourceError: error instanceof Error ? error.message : String(error),
            }, null, 2));
            throw error;
        }
        const trace = {
            gameId: 'mage-wars', evidenceCategory: 'tutorial', chainId, status: 'PASS', outcome, sourceRun,
            sourceRevision: identity.sourceRevision, viewport: page.viewportSize(),
            captureContract: { sha256: sha256(captureContract) },
            steps, uiStates,
        };
        await writeFile(testInfo.outputPath('behavior-trace.json'), JSON.stringify(trace, null, 2));
        await writeFile(testInfo.outputPath('source-identity.json'), JSON.stringify(identity, null, 2));
        if (!compact) {
            await writeFile(`${lairEvidenceDir}/behavior-trace.json`, JSON.stringify(trace, null, 2));
            await writeFile(`${lairEvidenceDir}/source-identity.json`, JSON.stringify(identity, null, 2));
        }
        await releaseSource();
    };
    const step = async (id: string, image?: string) => {
        await expect(page.locator(`[data-tutorial-step="${id}"]`)).toBeVisible({ timeout: 35_000 });
        if (['bow-defense', 'approach-priestess', 'arcane-staff-attack', 'duel-18'].includes(id)) {
            await expect(page.getByTestId('mage-wars-arena-viewport')).toHaveAttribute('data-zoom-pan-target-state', 'settled');
            await expect.poll(async () => {
                const subject = id === 'bow-defense' ? field(page, wolf) : mage(page, '0');
                const [first, second, viewport, shelf] = await Promise.all([
                    subject.boundingBox(), mage(page, '1').boundingBox(),
                    page.getByTestId('mage-wars-arena-viewport').boundingBox(),
                    page.getByTestId('mage-wars-desktop-spellbook-shelf').boundingBox(),
                ]);
                if (!first || !second || !viewport || !shelf) return false;
                return [first, second].every((box) => box.x >= viewport.x && box.y >= viewport.y
                    && box.x + box.width <= viewport.x + viewport.width
                    && box.y + box.height <= Math.min(viewport.y + viewport.height, shelf.y));
            }, { message: `${id} 的双方对象必须完整可见` }).toBe(true);
        }
        if (image) await shot(image);
        else {
            const after = await snapshot(page);
            const inputs = after.visible.inputs.map(({ kind, target, trusted }) => `${kind} ${target}${trusted ? '' : ' (程序触发)'}`);
            steps.push({
                id: `${id}-step-${steps.length + 1}`,
                action: inputs.length ? `${inputs.join('；')}；进入教程步骤 ${id}` : `观察教程步骤 ${id}`,
                before,
                after,
                assertions: [{ name: '实际教程步骤', actual: after.authoritative.step, expected: id }],
            });
            before = after;
        }
    };
    const plan = async (id: string, cards: number[], image: string) => {
        await step(id);
        for (const card of cards) await bookCard(page, card);
        await shot(image);
        await click(page.getByTestId('mage-wars-plan-spells'));
    };
    const cast = async (id: string, card: number, target: Locator, image: string) => {
        await step(id);
        await click(prepared(page, card));
        await expect(page.getByTestId('mage-wars-arena-viewport')).toHaveAttribute('data-zoom-pan-target-state', 'settled');
        await expect(target).toBeInViewport();
        await shot(image);
        await click(target);
    };
    const moveMage = async (id: string, destination: string, image: string) => {
        await step(id);
        await click(mage(page, '0'));
        await shot(image);
        await click(zone(page, destination));
    };
    const next = () => click(page.getByTestId('tutorial-next-button'));
    const openHudPanel = async (id: 'settings' | 'action-log') => {
        const hud = page.getByTestId('fab-menu');
        const button = hud.locator(`button[data-fab-id="${id}"]`);
        if (!await button.isVisible()) await click(hud.locator('button[data-fab-id="chat"]'));
        await click(button);
        const panel = page.getByTestId(`fab-panel-${id}`);
        await expect(panel).toBeVisible();
        return { panel, close: async () => {
            await click(button);
            await expect(panel).toBeHidden();
        } };
    };
    const checkResponseLayout = async () => {
        const responseButtons = page.getByTestId('mage-wars-interaction-option');
        await expect(responseButtons.first()).toBeVisible();
        await expect(page.getByTestId('mage-wars-interaction-dock')).not.toContainText(/mwobj-/);
    };

    await playTutorialOpening(page, shot, undefined, (id) => step(id), compact ? '较矮窗口展示法术牌图例' : '读牌步骤包含法术牌图例');
    await step('guard-wolf', '第五回合守卫');
    await expect.poll(async () => (await readMatch(page))?.core?.turnNumber).toBe(5);
    await expect.poll(async () => (await readMatch(page))?.core?.objects[wolf]?.damage).toBe(3);
    const phase = page.locator('[data-testid="mage-wars-phase-progress-item"][data-phase-id="creatureAction"]');
    await phase.hover();
    await expect(page.getByTestId('info-tooltip')).toContainText('行动');
    await shot('阶段悬浮提示');
    await click(field(page, wolf));
    await shot('选中灰狼后显示守卫入口');
    await click(page.getByTestId('mage-wars-selected-unit-guard'));
    await step('heal-wolf');
    const healCard = prepared(page, 3402);
    const inspectHeal = healCard.locator('xpath=..').getByTestId('mage-wars-card-inspect-button');
    await page.mouse.move(500, 120);
    await expect(inspectHeal).toHaveCSS('opacity', '0');
    await healCard.hover();
    await expect(inspectHeal).toHaveCSS('opacity', '1');
    await click(inspectHeal);
    const preview = page.getByTestId('mage-wars-card-magnify-content');
    const closePreview = page.getByTestId('mage-wars-card-magnify-overlay-close');
    await expectReadableMageWarsPreview(preview);
    await expect(closePreview).toHaveCSS('opacity', '0');
    await shot('刚放大时叉号隐藏');
    await preview.hover();
    await expect(closePreview).toHaveCSS('opacity', '1');
    await shot('悬浮放大卡上才显示关闭');
    await click(closePreview);
    await click(healCard);
    await shot('治疗选择受伤灰狼');
    await Promise.all([
        page.waitForFunction(() => {
            const total = document.querySelector('[data-testid="mage-wars-fx-attack-dice-summary"]');
            const healed = document.querySelector('[data-testid="mage-wars-fx-healing-number"]');
            if (total?.textContent !== '4' || healed?.textContent !== '+3' || Number(getComputedStyle(healed).opacity) <= 0.7) return false;
            const dice = document.querySelectorAll('[data-testid="mage-wars-fx-attack-dice-content"] [data-roll-animation="settled"]');
            if (dice.length !== 5) return false;
            const range = document.createRange();
            range.selectNodeContents(healed);
            return range.getBoundingClientRect().width > 0;
        }, undefined, { polling: 'raf', timeout: 15_000 }),
        click(field(page, wolf)),
    ]);
    await shot('治疗骰总和四与灰狼飘字加三', 'animation-phase');
    await step('healing-result', '治疗四点实际恢复三点');
    await next();
    await expect(page.getByTestId('mage-wars-interaction-dock')).toBeVisible();
    await expect(page.getByTestId('tutorial-next-button')).toHaveCount(0);
    await step('guard-response');
    await checkResponseLayout();
    await shot('守卫后的反击选择');
    await click(option(page, compact ? 'pass' : 'counterstrike'));
    await step('pass-final', '最终快速施法按钮');
    expect((await readMatch(page))?.core?.objects[wolf]?.guarding).toBe(false);
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('check-discard');
    const discard = page.getByTestId('mage-wars-discard-pile');
    await click(discard.getByRole('button'));
    await expect(preview).toHaveAttribute('data-source-card-id', '3402');
    await expectReadableMageWarsPreview(preview);
    await shot('弃牌堆可打开用过的次级治疗');
    await preview.hover();
    await click(closePreview);
    await step('plan-summon');
    await expect.poll(async () => Number(await page.getByTestId('mage-wars-desktop-spellbook-shelf').getAttribute('data-visible-card-count')))
        .toBeGreaterThan(1);
    await bookCard(page, 2819, 'creature');
    if (compact) {
        await expect(prepared(page, 2819)).toBeVisible();
        const saved = (await readMatch(page))?.core;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForFrontendAssets(page, 45_000);
        await expect(page.getByText('继续上次教程？')).toBeVisible({ timeout: 30_000 });
        await click(page.getByRole('button', { name: '从上次继续' }));
        await waitForTestHarness(page, 20_000);
        await step('plan-summon');
        await expect(prepared(page, 2819)).toBeVisible();
        expect((await readMatch(page))?.core).toEqual(saved);
        await expect(page.getByTestId('mage-wars-fx-attack-dice')).toHaveCount(0);
        await shot('较矮窗口恢复同一局和未确认计划草稿');
    }
    await bookCard(page, 3403, 'incantation');
    await shot('准备召唤与觉醒');
    await click(page.getByTestId('mage-wars-plan-spells'));
    for (const [id, image] of [['pass-deploy', '结束空部署'], ['pass-priority', '保留优先快速施法']]) {
        await step(id, image);
        await click(page.getByTestId('mage-wars-turn-end'));
    }
    await step('pursue-unicorn');
    await click(field(page, wolf));
    await shot('灰狼追向相邻区域');
    await click(zone(page, 'a2'));
    await step('bite-unicorn');
    await click(field(page, wolf));
    await shot('玩家主动攻击独角兽');
    await test.step('攻击独角兽并结束灰狼行动', async () => {
        await markMedia('melee-start');
        await click(field(page, unicorn));
        await expect.poll(() => page.evaluate(() => {
            const panel = document.querySelector('[data-testid="mage-wars-fx-attack-dice"] > div')?.getBoundingClientRect();
            const bottom = document.querySelector('[data-testid="mage-wars-bottom-viewport-grid"]')?.getBoundingClientRect();
            return Boolean(panel && bottom && panel.left >= 0 && panel.right <= innerWidth
                && panel.top >= 0 && panel.bottom <= bottom.top && panel.bottom <= innerHeight);
        }), { message: '普通攻击骰盘应完整处于底栏上方和视口内' }).toBe(true);
        await step('end-wolf-action');
        await markMedia('melee-end');
        await click(page.getByTestId('mage-wars-turn-end'));
    }, { timeout: 55_000 });
    await step('board-navigation', '学习缩放和拖动战场');
    const viewportContent = page.getByTestId('mage-wars-arena-viewport-content');
    const cameraTransform = () => viewportContent.evaluate((element) => getComputedStyle(element).transform, undefined, { timeout: 5_000 });
    const originalCamera = await cameraTransform();
    const wheelPoint = await viewportContent.evaluate((content) => {
        const rect = content.getBoundingClientRect();
        for (let y = Math.max(0, rect.top) + 15; y < Math.min(innerHeight, rect.bottom) - 15; y += 30) {
            for (let x = Math.max(0, rect.left) + 15; x < Math.min(innerWidth, rect.right) - 15; x += 30) {
                const hit = document.elementFromPoint(x, y);
                if (hit && content.contains(hit) && !hit.closest('[data-testid="tutorial-overlay-card"]')) return { x, y };
            }
        }
        return null;
    });
    if (!wheelPoint) throw new Error('缩放教学时战场没有可操作的可见位置');
    await page.mouse.move(wheelPoint.x, wheelPoint.y);
    await page.mouse.wheel(0, -80);
    await expect.poll(cameraTransform).not.toBe(originalCamera);
    let stableCamera = await cameraTransform();
    await expect.poll(async () => {
        const nextCamera = await cameraTransform();
        const same = nextCamera === stableCamera;
        stableCamera = nextCamera;
        return same;
    }, { timeout: 5_000, intervals: [150] }).toBe(true);
    await next();
    await test.step('当前缩放下召唤，保持玩家视角', async () => {
        await step('summon-second-wolf');
        const summonZone = zone(page, 'a3');
        const zoomedCamera = await cameraTransform();
        const wasHittable = await findZoneClickPoint(summonZone);
        await click(prepared(page, 2819));
        await expect(summonZone).toHaveAttribute('data-zone-target-scope', 'zone');
        await expect(page.getByTestId('mage-wars-arena-viewport')).toHaveAttribute('data-zoom-pan-target-state', 'settled');
        const cameraBeforeSummon = await cameraTransform();
        if (wasHittable) expect(cameraBeforeSummon).toBe(zoomedCamera);
        const point = await findZoneClickPoint(summonZone);
        if (!point) throw new Error('召唤亮起区域在当前缩放和底栏遮挡下无可点位置');
        await shot('缩放后仍可点击兽王所在区域召唤');
        const summonPresentation = page.waitForFunction(() => {
            const prompt = document.querySelector<HTMLElement>('[data-testid="tutorial-overlay-card"]');
            const effect = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-summon"]');
            if (!prompt?.textContent?.includes('召唤正在结算') || !effect) return false;
            const fx = effect.getBoundingClientRect();
            return fx.width > 0 && fx.height > 0;
        }, undefined, { polling: 'raf', timeout: 15_000 });
        await page.mouse.click(point.x, point.y);
        await summonPresentation;
        await step('rouse-second-wolf');
        await page.waitForTimeout(250);
        expect(await cameraTransform()).toBe(cameraBeforeSummon);
    }, { timeout: 60_000 });
    await cast('rouse-second-wolf', 3403, field(page, secondWolf), '对新灰狼施放兽性觉醒');
    await step('end-summon-action');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('move-new-wolf');
    await click(field(page, secondWolf));
    await shot('新灰狼觉醒后移动');
    await click(zone(page, 'b3'));
    await step('end-new-wolf-action');
    await click(page.getByTestId('mage-wars-turn-end'));
    await plan('plan-wall-and-push', [25700, 3425], '准备荆棘墙与推斥');
    await moveMage('move-for-wall', 'a2', '兽王移动至墙边施法范围');
    await cast('place-wall', 25700, page.getByTestId('mage-wars-wall-edge-b1-b2'), '荆棘墙选择真实边界');
    await shot('选择荆棘墙延伸的相接边界');
    await click(page.getByTestId('mage-wars-wall-edge-b2-c2'));
    await step('skip-wolf-action');
    await click(field(page, wolf));
    const noAction = page.getByTestId('mage-wars-turn-end');
    await expect(noAction).toHaveAttribute('data-main-action-mode', 'creature-no-action');
    await shot('选择灰狼放弃一个完整行动');
    await click(noAction);
    await step('pass-repeated-windows', '读到重复交接说明后推进至第八回合');
    await next();
    await plan('plan-push', [3425], '再准备原力推斥');
    await moveMage('move-for-push', 'a1', '兽王靠近对手');
    await step('push-through-wall');
    await click(prepared(page, 3425));
    await click(mage(page, '1'));
    await expect(page.getByTestId('mage-wars-spell-cast-choice-dock')).not.toBeVisible();
    await shot('推斥选择墙另一侧');
    const zeroRollStarts = page.waitForFunction(() => {
        const first = document.querySelector('[data-testid="mage-wars-wall-attack-roll"]');
        return first?.querySelectorAll('[data-roll-animation="mage-wars-d6-tumble"]').length === 2
            && first.querySelector('[data-testid="mage-wars-wall-attack-roll-total"]')?.textContent === '0';
    }, undefined, { timeout: 10_000, polling: 'raf' });
    await markMedia('wall-start');
    await click(zone(page, 'b2'));
    await zeroRollStarts;
    const rolls = page.getByTestId('mage-wars-wall-attack-roll');
    await expect(rolls).toHaveCount(5);
    await expect(page.getByTestId('mage-wars-wall-attack-roll-total')).toHaveText(['0', '4', '2', '2', '2']);
    await expect(rolls.first().locator('[data-roll-animation="settled"]')).toHaveCount(2);
    await expect(rolls.first()).toBeVisible();
    await expect(page.getByTestId('mage-wars-fx-attack-dice')).toHaveCSS('opacity', '1');
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('攻击五次');
    await expect.poll(() => page.evaluate(() => {
        const groups = [...document.querySelectorAll('[data-testid="mage-wars-wall-attack-roll"]')];
        const totals = [...document.querySelectorAll<HTMLElement>('[data-testid="mage-wars-wall-attack-roll-total"]')];
        const overlay = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-dice"]');
        const dice = document.querySelector('[data-testid="mage-wars-wall-attack-rolls"]')?.getBoundingClientRect();
        const panel = document.querySelector('[data-testid="mage-wars-fx-attack-dice"] > div')?.getBoundingClientRect();
        const bottom = document.querySelector('[data-testid="mage-wars-bottom-viewport-grid"]')?.getBoundingClientRect();
        const target = document.querySelector('[data-testid="mage-wars-zone-mage-entity"][data-player-id="1"]')?.getBoundingClientRect();
        const damage = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-damage-float"]');
        const textRange = document.createRange();
        if (damage) textRange.selectNodeContents(damage);
        const damageText = damage ? textRange.getBoundingClientRect() : null;
        return Boolean(overlay && Number(getComputedStyle(overlay).opacity) >= 0.95)
            && groups.length === 5 && totals.length === 5 && totals.every((total) => Number(getComputedStyle(total).opacity) >= 0.95)
            && Boolean(panel && bottom && panel.left >= 0 && panel.right <= innerWidth && panel.top >= 0 && panel.bottom <= bottom.top && panel.bottom <= innerHeight)
            && groups.every((group) => {
                const box = group.getBoundingClientRect();
                return group.querySelectorAll('[data-roll-animation="settled"]').length === 2
                    && box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
            }) && Boolean(dice && dice.width > 0 && target && target.width > 0 && damage && damage.textContent?.includes('10')
                && Number(getComputedStyle(damage).opacity) > 0.7 && damageText && damageText.width > 0);
    }), { message: '五组墙体骰、各组合计、受击女祭司及实际伤害须在当前结算中可读' }).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'wall-dice.png') });
    await shot('荆棘五组独立掷骰含全空和双骰四点', 'animation-phase');
    await markMedia('wall-result');
    await expect(page.getByTestId('mage-wars-fx-attack-dice')).toHaveCount(0, { timeout: 10_000 });
    await markMedia('wall-end');
    if (process.env.PW_MW_TUTORIAL_WALL_ONLY === 'true') {
        await writeFile(testInfo.outputPath('source-identity.json'), JSON.stringify(await captureEvidenceSourceIdentity(page, 'mage-wars'), null, 2));
        await releaseSource();
        return;
    }
    await step('wall-rolls', '穿过荆棘后的规则说明');
    await click(page.getByTestId('tutorial-next-button'));
    await plan('plan-ward', [1901], '准备法力失效');
    await cast('set-ward', 1901, field(page, wolf), '结界伏在第一只灰狼身上');
    await step('pay-counter');
    await checkResponseLayout();
    await expect(page.getByTestId('mage-wars-interaction-card-comparison')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'counter-choice.png') });
    await shot(compact ? '紧凑窗口法力失效提示与付费按钮分开' : '法力失效提示与付费按钮分开');
    const beforeReveal = await openHudPanel('action-log');
    await expect(beforeReveal.panel).toContainText('伏下一张结界');
    await expect(beforeReveal.panel).not.toContainText('法力失效');
    await beforeReveal.close();
    await markMedia('counter-start');
    const counterVisible = Promise.all([
        expect(page.getByTestId('mage-wars-fx-spell-countered')).toBeVisible({ timeout: 5_000 }),
        expect(page.getByTestId('mage-wars-fx-spell-countered-target')).toBeVisible({ timeout: 5_000 }),
    ]);
    await click(option(page, 'reveal'));
    await counterVisible;
    await shot(compact ? '较矮窗口法力失效触发反制动画' : '法力失效触发反制动画拦截昏睡', 'animation-phase');
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'counter-fx.png') });
    await expect(page.getByTestId('mage-wars-fx-spell-countered')).toHaveCount(0, { timeout: 10_000 });
    await markMedia('counter-end');
    await step('plan-armor');
    const beforeLog = (await readMatch(page))?.core;
    const actionLog = await openHudPanel('action-log');
    const counter = actionLog.panel.getByTestId('hud-action-log-row').filter({ hasText: '被反制' });
    await expect(counter).toHaveCount(1);
    await expect(counter).toContainText('法力失效');
    await expect(actionLog.panel).not.toContainText(/mwobj-/);
    await actionLog.close();
    expect((await readMatch(page))?.core).toEqual(beforeLog);
    await plan('plan-armor', [3711], '准备护甲');
    await cast('equip-armor', 3711, mage(page, '0'), '装备巨熊皮甲');
    await moveMage('approach-cleric', 'a2', '兽王向牧师靠近');
    await plan('plan-fountain', [1710], '准备间歇喷泉');
    await cast('cast-fountain', 1710, field(page, 'mwobj-1-2811-1'), '玩家向牧师施放攻击法术');
    await step('plan-wand');
    expect((await readMatch(page))?.core?.objects[wolf]?.damage).toBeGreaterThanOrEqual(5);
    await plan('plan-wand', [3725], '准备法师魔杖');
    await step('bind-wand');
    await click(prepared(page, 3725));
    await click(mage(page, '0'));
    const firstBinding = page.locator('[data-testid="mage-wars-spell-cast-choice-option"][data-bound-spell-card-id="3408"]');
    await expect(firstBinding.locator('img')).toBeVisible();
    await shot('法师魔杖首绑选择');
    await click(firstBinding);
    await step('cast-bound-major-heal');
    await expect(attached(page, wand)).toBeVisible();
    await shot('选择魔杖作为治疗来源');
    await click(attached(page, wand));
    await click(page.getByTestId('mage-wars-selected-bound-spell-cast'));
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('点受伤的第一只灰狼');
    await expect(field(page, wolf)).toBeVisible();
    await shot('从法师魔杖施放初次绑定的单体治疗');
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'wand-tutorial.png') });
    await click(field(page, wolf));
    await page.waitForFunction(() => {
        const summary = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-dice-summary"]');
        const healing = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-healing-number"]');
        const dice = [...document.querySelectorAll<HTMLElement>('[data-testid="mage-wars-fx-attack-die-css-body"]')];
        const total = dice.reduce((sum, die) => sum + Number(die.dataset.settledFaceValue), 0);
        const content = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-dice-content"]')?.getBoundingClientRect();
        const panel = document.querySelector('[data-testid="mage-wars-fx-attack-dice"] > div')?.getBoundingClientRect();
        const bottom = document.querySelector('[data-testid="mage-wars-bottom-viewport-grid"]')?.getBoundingClientRect();
        return summary?.textContent === String(total) && Number(getComputedStyle(summary).opacity) > 0.9
            && healing && Number(getComputedStyle(healing).opacity) > 0.7
            && Boolean(content && content.width > 0 && content.height > 0 && panel && bottom
                && panel.left >= 0 && panel.right <= innerWidth && panel.top >= 0 && panel.bottom <= bottom.top && panel.bottom <= innerHeight)
            && dice.length === 8 && dice.every((die) => die.dataset.rollAnimation === 'settled'
                && !die.getAnimations().some((animation) => animation.playState === 'running'));
    }, undefined, { polling: 'raf', timeout: 15_000 });
    await shot('八颗治疗骰与实际恢复量', 'animation-phase');
    await step('rebind-wand');
    await click(attached(page, wand));
    await click(page.locator('[data-testid^="mage-wars-selected-object-ability-"]').filter({ hasText: '重新绑定' }));
    const rebind = page.locator('[data-testid="mage-wars-object-ability-choice-option"][data-bound-spell-card-id="3402"]');
    await expect(rebind.locator('img')).toBeVisible();
    await shot('法师魔杖改绑选择');
    await click(rebind);
    await step('first-upkeep', '精华汲取付费保住灰狼');
    await click(option(page, 'pay'));
    await plan('plan-lair', [2218], '准备巢穴');
    await cast('place-lair', 2218, zone(page, 'a2'), '放置巢穴');
    await step('second-upkeep', '精华汲取第二次放弃');
    await click(option(page, 'destroy'));
    await step('plan-lair-fox');
    if (compact) {
        const beforeLateRestore = await readMatch(page);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForFrontendAssets(page, 45_000);
        await expect(page.getByText('继续上次教程？')).toBeVisible({ timeout: 30_000 });
        await click(page.getByRole('button', { name: '从上次继续' }));
        await waitForTestHarness(page, 20_000);
        await step('plan-lair-fox');
        expect((await readMatch(page))?.core).toEqual(beforeLateRestore?.core);
        await expect(page.getByTestId('mage-wars-fx-attack-dice')).toHaveCount(0);
        const restoredCardImages = [
            field(page, lair),
            field(page, wolf),
            mage(page, '0'),
            mage(page, '1'),
            page.getByTestId('mage-wars-desktop-spellbook-shelf'),
        ];
        await expect.poll(async () => {
            const ready = await Promise.all(restoredCardImages.map((container) => (
                container.locator('img[data-card-atlas-img="true"]').evaluateAll((images) => (
                    images.length > 0 && images.every((image) => (
                        image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
                    ))
                ))
            )));
            return ready.every(Boolean);
        }, { timeout: 15_000, message: '恢复后等待巢穴、法师和可见法术书的真实牌图' }).toBe(true);
        await shot('较矮窗口从第十五回合恢复巢穴计划');
        if (process.env.PW_MW_TUTORIAL_COMPACT_FOCUS === 'true') {
            await assertNoFatalFrontendErrors([{ label: 'mage-wars-compact-tutorial', diagnostics }]);
            await finishEvidence('较矮窗口从真实入口到第十五回合，覆盖读牌、反制与两次刷新恢复。');
            return;
        }
    }
    await shot('计划阶段选择巢穴');
    await click(field(page, lair));
    await bookCard(page, 2812, 'all', () => shot('为巢穴选择法术'));
    await step('deploy-fox');
    await shot('巢穴已准备苦木林狐');
    await click(field(page, lair));
    await shot('从巢穴部署苦木林狐');
    await click(zone(page, 'a2'));
    await step('cast-bound-heal');
    await expect(attached(page, wand)).toBeVisible();
    await click(attached(page, wand));
    await click(page.getByTestId('mage-wars-selected-bound-spell-cast'));
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('点受伤的第一只灰狼');
    await expect(field(page, wolf)).toBeVisible();
    await shot('从法师魔杖施放次级治疗');
    await click(field(page, wolf));
    await step('opponent-public-view');
    await expect(attached(page, bow)).toBeVisible();
    const opponentPlans = page.getByTestId('mage-wars-opponent-prepared-mirror');
    await expect(opponentPlans).toContainText('对手已计划 1');
    await click(page.getByTestId('mage-wars-observe-player-button'));
    await step('back-to-self-view');
    await expect(discard).toHaveAttribute('data-discard-owner-role', 'opponent');
    await expect(opponentPlans).toContainText('对手已计划 1');
    await expect(opponentPlans).not.toContainText('单体治疗');
    await shot('查看女祭司公开长弓与准备牌隐私');
    await click(page.getByTestId('mage-wars-back-to-self-view'));
    await plan('plan-defense', [1809], '准备灵蛇反射');
    await cast('grant-wolf-defense', 1809, field(page, wolf), '为灰狼施放灵蛇反射');
    await step('bow-reveal-defense');
    await click(page.locator('[data-testid="mage-wars-interaction-option"][data-option-id="reveal"]').first());
    await step('bow-defense');
    await checkResponseLayout();
    await expect(page.getByTestId('mage-wars-interaction-card-comparison')).toBeVisible();
    await expect(mage(page, '1')).toBeVisible();
    await expect(field(page, wolf)).toBeVisible();
    await shot('远程攻击的防御选择');
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'bow-defense.png') });
    await markMedia('defense-start');
    await click(page.locator('[data-testid="mage-wars-interaction-option"][data-option-id^="defend-"]').first());
    await expect(page.getByTestId('mage-wars-fx-defense-roll')).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => {
        const opacity = await page.getByTestId('mage-wars-fx-defense-roll-outcome').evaluate((el) => Number(getComputedStyle(el).opacity)).catch(() => 0);
        return opacity >= 0.9;
    }, { timeout: 8_000, intervals: [100] }).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'defense-roll.png') });
    await expect(page.getByTestId('mage-wars-fx-defense-roll')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('mage-wars-fx-attack-dice')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'bow-attack-roll.png') });
    await expect(page.getByTestId('mage-wars-fx-attack-dice')).toHaveCount(0, { timeout: 10_000 });
    await markMedia('defense-end');
    await moveMage('approach-priestess', 'b2', '兽王走入同一格');
    await plan('plan-arcane-staff', [3704], '准备奥秘法杖');
    await cast('equip-arcane-staff', 3704, mage(page, '0'), '给兽王装备奥秘法杖');
    await step('arcane-staff-attack');
    await expect(attached(page, arcaneStaff)).toBeVisible();
    await expect(mage(page, '1')).toBeVisible();
    await click(attached(page, arcaneStaff));
    await shot('选择奥秘法杖近战攻击');
    await click(mage(page, '1'));
    await step('end-arcane-staff-attack');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('duel-18');
    await click(mage(page, '0'));
    await shot('法师亲自近战');
    await click(mage(page, '1'));
    await step('end-duel-18');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('advanced-intro', '进阶机制引导');
    await next();
    await plan('plan-vine-and-falcon', [2224, 2820], '准备藤蔓和猎鹰');
    await cast('bind-unicorn', 2224, field(page, unicorn), '藤蔓束缚独角兽');
    await cast('summon-falcon', 2820, zone(page, 'b2'), '召唤飞行猎鹰');
    await step('end-falcon-summon');
    await click(page.getByTestId('mage-wars-turn-end'));
    await plan('plan-flame-and-hydra', [1702, 2901], '准备烈焰爆弹和九头蛇');
    await markMedia('ranged-start');
    await cast('burn-priestess', 1702, mage(page, '1'), '烈焰爆弹攻击女祭司');
    await step('summon-hydra');
    await markMedia('ranged-end');
    await cast('summon-hydra', 2901, zone(page, 'b2'), '召唤九头蛇');
    await step('end-hydra-summon');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('observe-burn', '维持阶段的燃烧');
    await next();
    await plan('plan-teleport-and-familiar', [3410, 2905], '准备传送和花仙魔宠');
    await step('teleport-hydra');
    await click(prepared(page, 3410));
    await click(field(page, hydra));
    await expect(field(page, unicorn)).toBeVisible();
    await expect(field(page, hydra)).toBeVisible();
    await shot('传送九头蛇选择目的区域');
    const teleportPresentation = page.waitForFunction(() => {
        const prompt = document.querySelector<HTMLElement>('[data-testid="tutorial-overlay-card"]');
        const source = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-teleport-source-wake"]');
        const unicornCard = document.querySelector<HTMLElement>('[data-testid="mage-wars-zone-field-card"][data-object-id="mwobj-1-2814-1"]');
        if (!prompt?.textContent?.includes('九头蛇正在传送') || !source || !unicornCard) return false;
        const sourceRect = source.getBoundingClientRect();
        const unicornRect = unicornCard.getBoundingClientRect();
        return sourceRect.width > 0 && sourceRect.height > 0 && unicornRect.width > 0 && unicornRect.height > 0;
    }, undefined, { polling: 'raf', timeout: 15_000 });
    await click(zone(page, 'a2'));
    await teleportPresentation;
    await cast('summon-familiar', 2905, zone(page, 'b2'), '召唤花仙魔宠');
    await step('end-familiar-summon');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('hydra-triple-strike');
    await click(field(page, hydra));
    await click(page.locator('[data-testid="mage-wars-selected-attack-profile"][data-attack-profile-id="attack-1"]'));
    await expect(field(page, unicorn)).toBeVisible();
    await shot('九头蛇选择三重噬咬');
    await markMedia('hydra-start');
    await click(field(page, unicorn));
    for (let strike = 1; strike <= 3; strike += 1) {
        const title = page.getByTestId('mage-wars-fx-attack-dice-title').filter({ hasText: `${strike} / 3` }).first();
        await expect(title).toBeVisible({ timeout: 15_000 });
        await markMedia(`hydra-strike-${strike}`);
        if (strike === 2) {
            await page.waitForTimeout(750);
            await page.screenshot({ path: testInfo.outputPath('key-frames', 'hydra-strike-2.png') });
        }
    }
    await expect(page.getByTestId('mage-wars-fx-attack-dice')).toHaveCount(0, { timeout: 15_000 });
    await step('end-hydra-attack');
    await markMedia('hydra-end');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('plan-familiar-spell');
    await click(field(page, familiar));
    await bookCard(page, 1914);
    await step('stunned-fox', '圣光之柱让狐狸昏迷');
    await next();
    await step('stunned-fox-pass');
    await click(field(page, fox));
    await shot('昏迷的狐狸选择不行动');
    await page.screenshot({ path: testInfo.outputPath('key-frames', 'stunned-fox.png') });
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('end-stunned-fox');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('cast-familiar-spell');
    await click(field(page, familiar));
    await shot('花仙施放独立准备的结界');
    await click(field(page, wolf));
    await step('end-familiar-action');
    await click(page.getByTestId('mage-wars-turn-end'));
    await step('duel-finished', compact ? '较矮窗口完成同局教程' : '完成全部引导并继续同一局');
    const beforeFreePlay = (await readMatch(page))?.core;
    await next();
    await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
    expect((await readMatch(page))?.core).toEqual(beforeFreePlay);
    await shot(compact ? '较矮窗口退场后仍可操作原棋盘' : '引导退场保留第二十二回合原棋盘');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForFrontendAssets(page, 45_000);
    await expect(page.getByText('继续上次的对局？')).toBeVisible({ timeout: 30_000 });
    await click(page.getByRole('button', { name: '从上次继续' }));
    await waitForTestHarness(page, 20_000);
    await expect(board).toBeVisible();
    await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
    const restored = await readMatch(page);
    expect(restored?.core).toEqual(beforeFreePlay);
    expect(restored?.sys?.tutorial?.active).toBe(false);
    await context.storageState({ path: testInfo.outputPath('free-play-before-action.storage.json') });
    if (process.env.PW_MW_TUTORIAL_SAVE_FREE_PLAY) {
        await context.storageState({ path: process.env.PW_MW_TUTORIAL_SAVE_FREE_PLAY });
    }
    const eventCursor = restored?.sys?.eventStream?.nextId ?? 0;
    const endgame = page.getByTestId('endgame-overlay');
    const advance = page.locator('[data-testid="mage-wars-turn-end"]:enabled, [data-testid="mage-wars-plan-spells"]:enabled');
    const readyUnit = page.locator('[data-mage-wars-phase="creatureAction"][data-mage-wars-phase-actor-id="0"]')
        .locator([
            '[data-testid="mage-wars-zone-mage-entity"][data-player-id="0"][data-action-ready="true"][data-primary-action="true"]',
            '[data-testid="mage-wars-zone-field-card"][data-owner-side="seat-left"][data-action-ready="true"][data-primary-action-state="enabled"]:not([data-visual-held="true"])',
        ].join(', '));
    const pass = page.getByTestId('mage-wars-interaction-dock').getByRole('button', {
        name: /放弃|不防御|不反击|不支付|不展示|弃置|保持暗置/,
    });
    const opponentCompletedAction = async () => (await readMatch(page))?.sys?.eventStream?.entries.some(({ id, event }) => (
        id >= eventCursor && event.type === 'MW_PHASE_WINDOW_COMPLETED' && event.payload?.playerId === '1'
    )) ?? false;
    try {
        // 对手没有就绪生物时，规则会继续把行动交给玩家；实际推进到对手再次获得行动。
        for (let action = 0; action < 24 && !await opponentCompletedAction(); action += 1) {
            await expect(endgame.or(pass).or(advance).or(readyUnit).first()).toBeVisible({ timeout: 60_000 });
            if (await endgame.isVisible()) break;
            const cursor = (await readMatch(page))?.sys?.eventStream?.nextId ?? 0;
            if (!await pass.first().isVisible() && !await advance.first().isVisible()) {
                await click(readyUnit.first());
                await expect(page.getByTestId('mage-wars-turn-end')).toHaveAttribute('data-main-action-mode', 'creature-no-action');
            }
            await click(await pass.first().isVisible() ? pass.first() : advance.first());
            await expect.poll(async () => (await readMatch(page))?.sys?.eventStream?.nextId ?? 0).toBeGreaterThan(cursor);
        }
        await expect.poll(opponentCompletedAction, { timeout: 60_000 }).toBe(true);
    } catch (error) {
        await writeFile(testInfo.outputPath('free-play-ai-diagnostic.json'), JSON.stringify({ eventCursor, state: await readMatch(page) }, null, 2));
        await context.storageState({ path: testInfo.outputPath('free-play-after-action.storage.json') });
        throw error;
    }
    await shot(compact ? '较矮窗口对手行动后回到可操作界面' : '对手行动后回到可操作界面');
    steps[steps.length - 1].assertions.push({ name: '对手实际完成行动窗口', actual: await opponentCompletedAction(), expected: true });
    if (followToEnd) {
        for (let action = 0; action < 160 && !await endgame.isVisible(); action += 1) {
            await expect(endgame.or(pass).or(advance).or(readyUnit).first()).toBeVisible({ timeout: 30_000 });
            if (await endgame.isVisible()) break;
            const cursor = (await readMatch(page))?.sys?.eventStream?.nextId ?? 0;
            if (!await pass.first().isVisible() && !await advance.first().isVisible()) {
                await click(readyUnit.first());
                const turnAction = page.getByTestId('mage-wars-turn-end');
                await expect(turnAction, '点选就绪生物后应可提交不行动').toHaveAttribute('data-main-action-mode', 'creature-no-action');
                await expect(turnAction).toBeEnabled();
            }
            await click(await pass.first().isVisible() ? pass.first() : advance.first());
            await expect.poll(async () => (await readMatch(page))?.sys?.eventStream?.nextId ?? 0).toBeGreaterThan(cursor);
        }
        const playerWon = (await readMatch(page))?.core?.gameResult?.winner === '0';
        const result = endgame.getByText(playerWon ? /击败了对手的法师|兽王打出了最后一击/ : /兽王倒下了/);
        await expect(result).toHaveCSS('opacity', '1');
        await expect(page.getByTestId('tutorial-overlay-card')).toHaveCount(0);
        expect((await readMatch(page))?.sys?.eventStream?.entries.some(({ id, event }) => (
            id >= eventCursor && event.type === 'SYS_TUTORIAL_STARTED'
        ))).toBe(false);
        await shot(compact ? '较矮窗口真实自由对战的结局' : '真实自由对战的结局');
        await click(page.getByTestId('rematch-play-again'));
        await expect(endgame).toHaveCount(0);
        await expect(board).toHaveAttribute('data-mage-wars-turn-number', '1');
        await step('opening-goal', compact ? '较矮窗口再来一局从开局重新开始' : '再来一局从开局重新开始');
    }
    await assertNoFatalFrontendErrors([{ label: 'mage-wars-single-match-tutorial', diagnostics }]);
    await finishEvidence('从第一回合开局到第二十二回合完成引导，继续原对局并验证刷新后的对手行动。');
});
