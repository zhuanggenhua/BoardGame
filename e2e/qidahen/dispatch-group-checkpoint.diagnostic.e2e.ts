import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { disableAudio, setChineseLocale } from '../helpers/common';
import { qidahenTutorialProgressIdentity } from './tutorialPersistence';
import { waitForQidahenVisualReady } from './visualReady';

test.use({ channel: 'chromium', launchOptions: { args: [] } });
test('出兵时同等级兵堆增减数量并提交真实单位', async ({ page }) => {
    test.setTimeout(180_000);
    const checkpoint = process.env.QIDAHEN_DISPATCH_CHECKPOINT;
    const mixedForce = process.env.QIDAHEN_DISPATCH_SCENARIO === 'mixed-force';
    if (!checkpoint) throw new Error('须提供真实对局产生的出兵检查点');
    const encoded = readFileSync(checkpoint, 'utf8');
    const output = resolve('test-results/evidence-screenshots/_shared/qidahen-army-layout-diagnostic', process.env.QIDAHEN_DIAGNOSTIC_RUN_ID ?? 'dispatch-group');
    mkdirSync(output, { recursive: true });
    await setChineseLocale(page); await disableAudio(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(({ encoded, seed }) => {
        (window as any).__E2E_TEST_MODE__ = true;
        localStorage.setItem(`local_match_snapshot_v1:qidahen:${seed}`, encoded);
    }, { encoded, seed: qidahenTutorialProgressIdentity.seed });
    await page.goto('/play/qidahen/tutorial/basic-opening', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '从上次继续', exact: true }).click({ timeout: 90_000 });
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state.get()?.sys.tutorial.step?.id), { timeout: 60_000 }).toBe('dispatch-troops');
    const initialGroup = page.locator('[data-qidahen-dispatch-group="true"]').filter({ hasText: '0/' }).first();
    const groupId = await initialGroup.getAttribute('data-testid');
    if (!groupId) throw new Error('兵堆缺少稳定身份');
    const group = page.getByTestId(groupId);
    await expect(group).toBeVisible();
    await expect(group.locator('[data-qidahen-army-stack-layers]')).toBeVisible();
    await expect(group.getByTestId(/^qidahen-army-stack-count-/)).toHaveCount(0);
    await expect(page.getByTestId(/^qidahen-unit-level-/)).toHaveCount(0);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '01-group.png') });
    await group.getByRole('button', { name: '增加出兵数量' }).click();
    await expect(group).toHaveAttribute('data-qidahen-dispatch-group-count', '1');
    await group.getByRole('button', { name: '增加出兵数量' }).click();
    await expect(group).toHaveAttribute('data-qidahen-dispatch-group-count', '2');
    await group.getByRole('button', { name: '减少出兵数量' }).click();
    await expect(group).toHaveAttribute('data-qidahen-dispatch-group-count', '1');
    await group.getByRole('button', { name: '增加出兵数量' }).click();
    await expect(group).toHaveAttribute('data-qidahen-dispatch-group-count', '2');
    if (mixedForce) {
        await group.getByRole('button', { name: '减少出兵数量' }).click();
        await page.locator('[data-qidahen-dispatch-group="true"][data-qidahen-map-token-troop-kind="cavalry"]')
            .getByRole('button', { name: '增加出兵数量' }).click();
    }
    const ids = await page.evaluate(() => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return ['ming-post-sarhu-1619-liaobei-regular-artillery-lv1__compat__1']
            .map(pieceId => core.mapTokens.find((token: any) => token.pieceId === pieceId).id);
    });
    for (const id of ids) await page.getByTestId(`qidahen-map-token-${id}`).click();
    await expect(page.getByTestId('qidahen-turn-selected-count')).toContainText('3');
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '02-selected.png') });
    await page.getByTestId('qidahen-turn-confirm').click();
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__?.state.get()?.sys.tutorial.step?.id)).toBe('dispatch-target');
    await waitForQidahenVisualReady(page);
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const targetDiagnostic = await page.evaluate(async () => {
        const modulePath = '/src/games/qidahen/domain/turnResolutionOpportunities.ts';
        const { getQidahenTurnResolutionFrame } = await import(modulePath);
        const state = (window as any).__BG_TEST_HARNESS__.state.get();
        const frame = getQidahenTurnResolutionFrame(state);
        const tokens = [...document.querySelectorAll('[data-qidahen-map-piece-id]')].map(element => ({
            pieceId: element.getAttribute('data-qidahen-map-piece-id'),
            region: element.getAttribute('data-qidahen-map-token-region'),
            selected: element.getAttribute('data-pending-committed-selected'),
            label: element.getAttribute('aria-label'),
            text: element.textContent,
            stackSize: Number(element.getAttribute('data-qidahen-army-stack-size') ?? 1),
        }));
        return { selectedPieceIds: frame?.metadata.qidahenTurn.selectedPieceIds, tokens };
    });
    writeFileSync(resolve(output, 'target-diagnostic.json'), JSON.stringify(targetDiagnostic, null, 2));
    const visibleSelected = targetDiagnostic.tokens.filter(token => token.selected === 'true');
    expect(visibleSelected).toHaveLength(mixedForce ? 3 : 2);
    expect(visibleSelected.every(token => targetDiagnostic.selectedPieceIds.includes(token.pieceId))).toBe(true);
    expect(visibleSelected.map(token => token.stackSize).sort()).toEqual(mixedForce ? [1, 1, 1] : [1, 2]);
    if (!mixedForce) expect(visibleSelected.some(token => token.text?.includes('×2'))).toBe(true);
    const faceCountOverlap = await page.getByTestId(/^qidahen-army-stack-count-/).evaluateAll(counts => counts.flatMap(count => {
        const owner = count.closest('[data-qidahen-map-piece-id]')!;
        const region = owner.getAttribute('data-qidahen-map-token-region');
        if (region !== 'city-region-15') return [];
        const badge = count.getBoundingClientRect();
        return [...document.querySelectorAll('[data-qidahen-map-token-region="city-region-15"], [data-qidahen-map-population-region="city-region-15"]')]
            .flatMap(element => {
                const rect = element.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0 || badge.top >= rect.bottom || badge.bottom <= rect.top
                    || badge.left >= rect.right || badge.right <= rect.left) return [];
                return [{ count: count.getAttribute('data-testid'), obstacle: element.getAttribute('data-testid'),
                    badge: badge.toJSON(), bounds: rect.toJSON() }];
            });
    }));
    writeFileSync(resolve(output, 'target-layout-overlaps.json'), JSON.stringify(faceCountOverlap, null, 2));
    const positions = await page.evaluate(async () => {
        const modulePath = '/src/games/qidahen/ui/runtimeRegionOwnership.ts';
        const { buildQidahenRuntimeRegionIdByPixel } = await import(modulePath);
        const image = new Image();
        image.src = '/src/games/qidahen/data/region-mask.png';
        await image.decode();
        const { naturalWidth: width, naturalHeight: height } = image;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const owners = buildQidahenRuntimeRegionIdByPixel(context.getImageData(0, 0, width, height).data, width, height);
        const map = document.querySelector('[data-testid="qidahen-map-content"]')!.getBoundingClientRect();
        return [...document.querySelectorAll('[data-qidahen-map-token-region="city-region-15"], [data-qidahen-map-population-region="city-region-15"]')]
            .map(element => {
                const rect = element.getBoundingClientRect();
                const at = (screenX: number, screenY: number) => {
                    const x = Math.round((screenX - map.left) * width / map.width);
                    const y = Math.round((screenY - map.top) * height / map.height);
                    return { owner: owners[y * width + x], x, y };
                };
                return { id: element.getAttribute('data-testid'), selected: element.getAttribute('data-pending-committed-selected'),
                    ...at(rect.left + rect.width / 2, rect.top + rect.height / 2),
                    corners: [at(rect.left + 4, rect.top + 4), at(rect.right - 4, rect.top + 4), at(rect.left + 4, rect.bottom - 4), at(rect.right - 4, rect.bottom - 4)] };
            });
    });
    writeFileSync(resolve(output, 'target-layout-owners.json'), JSON.stringify(positions, null, 2));
    await page.screenshot({ path: resolve(output, '03-target.png') });
    expect(faceCountOverlap).toEqual([]);
    expect(positions).toHaveLength(mixedForce ? 6 : 5);
    expect(positions.filter(position => position.owner !== 'city-region-15'
        || position.corners.some(corner => corner.owner !== 'city-region-15'))).toEqual([]);
    const sourceUnselected = targetDiagnostic.tokens.filter(token => token.region === 'city-region-15' && token.selected !== 'true');
    expect(sourceUnselected.some(token => token.text?.includes(mixedForce ? '×6' : '×5'))).toBe(true);
    if (!mixedForce) expect(sourceUnselected.some(token => token.text?.includes('×2'))).toBe(true);
    const targetPoint = await page.evaluate(async () => {
        const graphPath = '/src/games/qidahen/ui/mapGraph.ts';
        const { getQidahenRuntimeRegionAnchorTargetPoint } = await import(graphPath);
        const point = getQidahenRuntimeRegionAnchorTargetPoint('city-region-7');
        const map = document.querySelector<HTMLElement>('[data-testid="qidahen-map-content"]')!;
        const rect = map.getBoundingClientRect();
        return { x: rect.x + point.x * rect.width / map.offsetWidth, y: rect.y + point.y * rect.height / map.offsetHeight };
    });
    await page.mouse.click(targetPoint.x, targetPoint.y);
    await page.getByTestId('qidahen-turn-confirm').click();
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.pendingTargetAction?.committedTroops)).toBe(3);
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.pendingTargetAction?.targetRegionId)).toBe('city-region-7');
    const beforeBattle = await page.evaluate((selectedIds: string[]) => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return {
            source: core.pieces.filter((piece: any) => piece.regionId === 'city-region-15' && !selectedIds.includes(piece.id))
                .map((piece: any) => ({ id: piece.id, regionId: piece.regionId, level: piece.level })),
            commitments: core.pendingTargetAction.forceCommitments,
        };
    }, targetDiagnostic.selectedPieceIds);
    expect(beforeBattle.commitments.flatMap((force: any) => force.selectedSpecialPieceIds ?? []).sort())
        .toEqual([...targetDiagnostic.selectedPieceIds].sort());
    writeFileSync(resolve(output, 'before-battle.json'), JSON.stringify(beforeBattle, null, 2));
    await expect(page.locator('[data-tutorial-step="defender-response"]')).toBeVisible({ timeout: 90_000 });
    await page.getByTestId('tutorial-next-button').click();
    await expect(page.locator('[data-tutorial-step="battle-roll"]')).toBeVisible({ timeout: 90_000 });
    await page.getByTestId('qidahen-resolve-pending-action').click();
    await expect(page.getByTestId('qidahen-battle-roll-sequence')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('qidahen-battle-roll-sequence')).toBeHidden({ timeout: 90_000 });
    await expect.poll(() => page.evaluate(() => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return Boolean(core.postBattleSelection || core.pendingTargetAction?.battleReport);
    }), { timeout: 90_000 }).toBe(true);
    const afterBattle = await page.evaluate((source: Array<{ id: string }>) => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return { source: source.map(({ id }) => {
            const piece = core.pieces.find((item: any) => item.id === id);
            return piece && { id: piece.id, regionId: piece.regionId, level: piece.level };
        }), postBattle: core.postBattleSelection, pending: core.pendingTargetAction };
    }, beforeBattle.source);
    expect(afterBattle.source).toEqual(beforeBattle.source);
    writeFileSync(resolve(output, 'after-battle.json'), JSON.stringify(afterBattle, null, 2));
    expect(afterBattle.postBattle?.committedTroops).toBe(3);
    expect(afterBattle.postBattle?.survivingTroops).toBe(3);
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '04-after-battle.png') });
    await page.getByTestId('qidahen-post-battle-mode-occupy').click();
    await page.getByTestId('qidahen-post-battle-choice-occupy').click();
    await page.getByTestId('qidahen-post-battle-confirm').click();
    await expect.poll(() => page.evaluate((selectedIds: string[]) => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        return selectedIds.map(id => core.pieces.find((piece: any) => piece.id === id)?.regionId);
    }, targetDiagnostic.selectedPieceIds)).toEqual(['city-region-7', 'city-region-7', 'city-region-7']);
    await expect.poll(() => page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get().core.regions
        .find((region: any) => region.id === 'city-region-7')?.controller)).toBe('ming');
    const afterOccupation = await page.evaluate(({ selected, source }) => {
        const core = (window as any).__BG_TEST_HARNESS__.state.get().core;
        const summarize = (id: string) => {
            const piece = core.pieces.find((item: any) => item.id === id);
            return piece && { id: piece.id, regionId: piece.regionId, level: piece.level };
        };
        return { selected: selected.map(summarize), source: source.map(({ id }) => summarize(id)),
            controller: core.regions.find((region: any) => region.id === 'city-region-7')?.controller };
    }, { selected: targetDiagnostic.selectedPieceIds as string[], source: beforeBattle.source as Array<{ id: string }> });
    expect(afterOccupation.source).toEqual(beforeBattle.source);
    writeFileSync(resolve(output, 'after-occupation.json'), JSON.stringify(afterOccupation, null, 2));
    await waitForQidahenVisualReady(page);
    await page.screenshot({ path: resolve(output, '05-after-occupation.png') });
});
