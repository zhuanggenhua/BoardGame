import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { encodeLocalMatchSnapshot } from '../../src/engine/transport/localSessionCodec';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';
import { waitForQidahenVisualReady } from './visualReady';

test.use({ channel: 'chromium', launchOptions: { args: [] } });

test('PC 从合法出兵检查点点击地图兵堆并直接设置出动数量', async ({ page }) => {
    test.setTimeout(180_000);
    const checkpoint = process.env.QIDAHEN_LAYOUT_CHECKPOINT_PATH;
    const output = process.env.QIDAHEN_DISPATCH_EVIDENCE_DIR;
    if (!checkpoint || !output) throw new Error('Provide a legal dispatch-source checkpoint and evidence directory');
    const snapshot = JSON.parse(readFileSync(checkpoint, 'utf8'));
    expect(snapshot.state.sys.tutorial.step.id).toBe('dispatch-source');
    const encoded = encodeLocalMatchSnapshot(snapshot);
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page);
    await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(({ encoded, seed }) => {
        Object.assign(window, { __E2E_TEST_MODE__: true });
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect(page.locator('[data-tutorial-step="dispatch-source"]')).toBeVisible();
    const capture = async (name: string) => {
        await waitForQidahenVisualReady(page);
        await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        await page.screenshot({ path: resolve(output, `${name}.png`) });
    };
    const roster = page.getByTestId('qidahen-dispatch-roster');
    const quantityHintClearsSource = async () => {
        await expect(page.getByTestId('tutorial-overlay-content')).toHaveText('拖动滑条，或直接输入各组要出动的数量。');
        await expect(page.locator('[data-qidahen-dispatch-source="true"]').first()).toBeVisible();
        await expect(page.getByTestId('qidahen-map-population-city-region-15')).toBeVisible();
        await expect.poll(() => page.getByTestId('tutorial-overlay-card').evaluate(card => {
            const hint = card.getBoundingClientRect();
            const objects = document.querySelectorAll('[data-testid="qidahen-dispatch-roster"], [data-qidahen-dispatch-source="true"], [data-qidahen-dispatch-source="true"] [data-testid^="qidahen-army-stack-count-"], [data-qidahen-map-population-region="city-region-15"]');
            return [...objects].some(object => {
                const bounds = object.getBoundingClientRect();
                return hint.left < bounds.right && hint.right > bounds.left && hint.top < bounds.bottom && hint.bottom > bounds.top;
            });
        })).toBe(false);
    };
    const stack = page.locator('[data-qidahen-map-region-choice="true"][data-qidahen-map-token-region="city-region-15"]')
        .filter({ has: page.locator('[data-qidahen-army-stack-layers="true"]') }).first();
    await expect(stack.getByTestId(/^qidahen-army-stack-count-/)).toBeVisible();
    const backFaces = stack.locator('[data-qidahen-army-stack-layers] img');
    await expect(backFaces.first()).toBeVisible();
    const frontFace = stack.locator('img[aria-label]').first();
    await expect(frontFace).toHaveAttribute('data-debug-current-src', /units\//);
    const frontSource = await frontFace.getAttribute('data-debug-current-src');
    await expect(backFaces.first()).toHaveAttribute('data-debug-current-src', frontSource!);
    const liaodongPopulation = page.getByTestId('qidahen-map-population-city-region-15-liaodong');
    await expect(liaodongPopulation).toBeVisible();
    await expect.poll(() => liaodongPopulation.evaluate(population => {
        const bounds = population.getBoundingClientRect();
        const rim = 2 * bounds.width / Number.parseFloat(getComputedStyle(population).width);
        return [...document.querySelectorAll('[data-qidahen-map-token-region] [data-qidahen-army-stack-layers] > span')]
            .filter(layer => {
                const stackBounds = layer.getBoundingClientRect();
                return bounds.left - rim < stackBounds.right && bounds.right + rim > stackBounds.left
                    && bounds.top - rim < stackBounds.bottom && bounds.bottom + rim > stackBounds.top;
            }).map(layer => layer.closest('[data-qidahen-map-token-region]')?.getAttribute('data-testid'));
    }), '沈阳旁的人口牌外框与堆叠后层之间有间距').toEqual([]);
    await capture('01-map-stack');
    await stack.click();
    await expect(roster).toHaveAttribute('data-dispatch-step', 'dispatch-troops');
    await expect(roster.getByTestId('qidahen-turn-confirm')).toBeDisabled();
    await expect(roster.getByRole('spinbutton').first()).toHaveValue('0');
    await quantityHintClearsSource();
    await capture('02-quantity-ready');
    const back = roster.getByTestId('qidahen-turn-option-back');
    await back.click();
    await expect(roster).toHaveCount(0);
    await stack.click();
    await expect(roster).toHaveAttribute('data-dispatch-step', 'dispatch-troops');
    const group = roster.locator('[data-piece-ids*=" "]').first();
    const amount = group.getByRole('spinbutton');
    const slider = group.getByRole('slider');
    const upperBound = await amount.getAttribute('max');
    await amount.fill('999');
    await expect(amount).toHaveValue(upperBound!);
    await amount.fill('2');
    await expect(slider).toHaveValue('2');
    await capture('03-direct-quantity');
    await slider.press('ArrowLeft');
    await expect(amount).toHaveValue('1');
    await capture('04-slider-adjustment');
    await amount.fill('2');
    const readSelectedIds = () => roster.locator('[data-selected-piece-ids]').evaluateAll(items =>
        items.flatMap(item => (item.getAttribute('data-selected-piece-ids') ?? '').split(' ').filter(Boolean)).sort());
    const expectedIds = await readSelectedIds();
    const confirm = roster.getByTestId('qidahen-turn-confirm');
    await confirm.click();
    await expect(roster).toHaveAttribute('data-dispatch-step', 'dispatch-target');
    await expect(confirm).toHaveCount(0);
    await capture('05-choose-destination');
    const destinationPoint = () => page.evaluate(async () => {
        const path = '/src/games/qidahen/ui/mapGraph.ts';
        const { getQidahenRuntimeRegionAnchorTargetPoint } = await import(path);
        const point = getQidahenRuntimeRegionAnchorTargetPoint('city-region-7');
        const map = document.querySelector<HTMLElement>('[data-testid="qidahen-map-content"]')!;
        const bounds = map.getBoundingClientRect();
        return { x: bounds.left + point.x * bounds.width / map.offsetWidth, y: bounds.top + point.y * bounds.height / map.offsetHeight };
    });
    const point = await destinationPoint();
    await page.mouse.click(point.x, point.y);
    await expect(confirm).toHaveText('确认前往叶赫部');
    await capture('06-destination-selected');
    await back.click();
    await expect(roster).toHaveAttribute('data-dispatch-step', 'dispatch-troops');
    await expect(amount).toHaveValue('2');
    expect(await readSelectedIds()).toEqual(expectedIds);
    await quantityHintClearsSource();
    await capture('07-restored-selection');
    await confirm.click();
    await expect(roster).toHaveAttribute('data-dispatch-step', 'dispatch-target');
    await waitForQidahenVisualReady(page);
    const finalPoint = await destinationPoint();
    await page.mouse.click(finalPoint.x, finalPoint.y);
    await expect(confirm).toHaveText('确认前往叶赫部');
    await confirm.click();
    await expect.poll(() => page.evaluate(() => {
        const harness = Reflect.get(window, '__BG_TEST_HARNESS__');
        const battle = harness.state.get().core.pendingTargetAction;
        return battle ? { target: battle.targetRegionId, ids: battle.forceCommitments.flatMap((force: { selectedSpecialPieceIds?: string[] }) =>
            force.selectedSpecialPieceIds ?? []).sort() } : null;
    })).toEqual({ target: 'city-region-7', ids: expectedIds });
});
