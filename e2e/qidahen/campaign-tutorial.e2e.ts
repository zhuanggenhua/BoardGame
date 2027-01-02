import {recordPointer} from '../framework/recordPointer';
import {writeFileSync} from 'node:fs';
import {test, expect} from '@playwright/test';
import {join} from 'node:path';
import {campaignTutorialActions,playThroughDiscard,playToTacticReveal} from './campaignTutorialActions';
import {expectArmyOutline, expectCampaignSurface, expectBattleDiePixels} from './campaignSelectionPixels';
import {setChineseLocale, disableAudio, attachPageDiagnostics, assertNoFatalFrontendErrors} from '../helpers/common';

if (process.platform === 'win32' && process.env.PW_QIDAHEN_GPU === 'true') {
    test.use({ launchOptions: { slowMo: process.env.PW_RECORD_VIDEO_FULL === 'true' ? 285 : 0, args: ['--enable-gpu', '--use-angle=d3d11'] } });
}

for (const touch of [false,true]) test.describe(touch ? '触屏横屏' : '桌面分屏', () => {
test.use({hasTouch:touch,isMobile:touch});
test('窗口切换时顶栏手牌贴边，教程不挡轮盘', async ({page}, info) => {
    test.setTimeout(120_000);
    await setChineseLocale(page);
    await disableAudio(page);
    const {step,next,move,option,region,ui} = campaignTutorialActions(page, touch);
    const sizes = touch ? [[844,390],[740,360]] : [[850,715],[700,714],[1280,720],[1520,680],[768,810]];
    await page.setViewportSize({width:sizes[0][0],height:sizes[0][1]});
    await page.goto('/play/qidahen/tutorial',{waitUntil:'domcontentloaded'});
    await step('frontier-goal');
    await next(); await step('frontier-target'); await next();
    await expect(ui('wheel-move-target-move-1-free')).toBeVisible();
    for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await expect.poll(() => page.evaluate(() => {
            const bounds = (selector:string) => document.querySelector(selector)?.getBoundingClientRect();
            const bar = bounds('.qh-bar'), hand = bounds('.qh-hand');
            const wheel = bounds('.qh-wheel'), tip = bounds('[data-testid=tutorial-overlay-card]');
            const fonts = Array.from(document.querySelectorAll<HTMLElement>('.qh-stat b,.qh-lens .qh-view'), el =>
                parseFloat(getComputedStyle(el).fontSize) * el.getBoundingClientRect().height / el.offsetHeight);
            return (bar && hand && wheel && tip && bar.top < 1 && bar.right >= innerWidth - 1
                && hand.top < innerHeight && hand.bottom >= innerHeight - 1
                && tip.left >= wheel.right && tip.left - wheel.right <= 26
                && tip.top < wheel.bottom && tip.bottom > wheel.top && tip.top >= bar.bottom - 1
                && document.querySelector('[data-testid=tutorial-anchor-arrow]')
                && fonts.length >= 5 && fonts.every(size => size >= 10.5)) || {fonts,bar,hand,wheel,tip};
        })).toBe(true);
        await expect(page.getByTestId('mobile-orientation-game-banner')).toHaveCount(0);
        const name = 'qidahen-layout-'+width+'x'+height+'.jpg';
        const dir = process.env.CODEX_ARTIFACT_DIR;
        await page.screenshot({path:dir ? join(dir,name) : info.outputPath(name),quality:92});
    }
    await move(); await option('military-farm'); await region('15');
    await expect(ui('turn-confirm')).toHaveAccessibleName(/军屯.*辽北/);
});
});

for (const [label, width, height] of [['手机横屏',915,412],['小屏',740,360],['桌面',1600,900]] as const) {
test.describe(label, () => {
    const mobile = label !== '桌面';
    const viewport = {width,height};
    test.use({viewport,hasTouch:mobile,isMobile:mobile});

test('年中弃牌可自由改选并确认', async ({page}, info) => {
    test.setTimeout(210_000);
    await setChineseLocale(page);
    await disableAudio(page);
    await playThroughDiscard(page,mobile, async name => {
        if (name !== '02b-自选第五张') return;
        const scratch = process.env.CODEX_ARTIFACT_DIR;
        const path = scratch ? join(scratch,'qidahen-campaign',label,name+'.png') : info.outputPath(name+'.png');
        await page.screenshot({path});
    });
});

if (mobile) test('触屏出兵 · 数量可读、增减可撤回', async ({page}, info) => {
    test.setTimeout(300_000);
    await setChineseLocale(page);
    await disableAudio(page);
    const diagnostics = attachPageDiagnostics(page);
    const {ui} = campaignTutorialActions(page, true);
    await playToTacticReveal(page, true, async name => {
        if (name !== '03-出兵') return;
        const infantry = page.locator('.qh-muster-unit').filter({hasText:'步兵'});
        const quantity = infantry.locator('input[type=number]');
        const effectiveSize = (element: HTMLElement) =>
            parseFloat(getComputedStyle(element).fontSize) * element.getBoundingClientRect().width / element.offsetWidth;
        expect(await quantity.evaluate(effectiveSize)).toBeGreaterThanOrEqual(15);
        expect(await infantry.locator('.qh-muster-piece').evaluate(effectiveSize)).toBeGreaterThanOrEqual(11.5);
        expect(await ui('turn-confirm').evaluate(effectiveSize)).toBeGreaterThanOrEqual(10.5);
        await infantry.getByText('+',{exact:true}).tap();
        await expect(quantity).toHaveValue('1');
        await expect(ui('turn-confirm')).toBeEnabled();
        const scratch = process.env.CODEX_ARTIFACT_DIR;
        const path = scratch ? join(scratch,'qidahen-campaign',label,'03a-增减.png') : info.outputPath('03a-增减.png');
        await page.screenshot({path});
        await infantry.getByText('−',{exact:true}).tap();
        await expect(quantity).toHaveValue('0');
        await expect(ui('turn-confirm')).toBeDisabled();
    });
    assertNoFatalFrontendErrors([{label:'触屏出兵增减', diagnostics}]);
});

// 一次导航、一个席位，所有选择经玩家可见控件提交。保留辽北七支兵的拥挤局面到次年。
test('七大恨 · 从大明开局打到次年训练并接管原局', async ({page}, info) => {
    test.setTimeout(600_000);
    page.setDefaultTimeout(30_000);
    await setChineseLocale(page);
    await disableAudio(page);
    const {press,ui,click,next,step,option,confirm,pay,move,region} = campaignTutorialActions(page, mobile);
    let originalMap: Awaited<ReturnType<import('@playwright/test').Locator['elementHandle']>> | undefined;
    let stopPointer: Awaited<ReturnType<typeof recordPointer>> | undefined;
    const capture = async (name:string) => {
        if (name === '01-开局' && process.env.PW_RECORD_VIDEO_FULL === 'true') stopPointer = await recordPointer(page);
        const relief = ui('campaign-relief');
        await expect(relief).toHaveAttribute('data-rendered', 'true');
        await expect(relief).toBeInViewport();
        originalMap ??= await relief.elementHandle();
        expect(await relief.evaluate((canvas, original) => canvas === original, originalMap), '换手不能重建棋盘').toBe(true);
        await expect(ui('draw-anchor')).toContainText('大明');
        if (name === '03-出兵') {
            await expect.poll(() => page.locator('.qh-muster-unit button').evaluateAll(buttons => {
                const tip = document.querySelector('[data-testid="tutorial-overlay-card"]')!.getBoundingClientRect();
                return buttons.some(button => {
                    const b = button.getBoundingClientRect();
                    return b.left < tip.right && b.right > tip.left && b.top < tip.bottom && b.bottom > tip.top;
                });
            }), '教程气泡不能遮挡兵种增减').toBe(false);
        }
        await page.evaluate(async () => {
            await Promise.allSettled(document.getAnimations()
                .filter(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity))
                .map(a => a.finished));
        });
        // 默认只保留失败用例的 outputPath，验收成功的媒体交给本轮临时目录管理。
        const scratch = process.env.CODEX_ARTIFACT_DIR;
        const path = scratch ? join(scratch,'qidahen-campaign', label, name+'.png') : info.outputPath(name+'.png');
        const surface = await page.screenshot({path});
        await expectCampaignSurface(surface);
        const wheel = ui('action-wheel-asset');
        const labels = wheel.locator('[data-testid^="qidahen-wheel-sector-label-"]');
        await expect(labels).toHaveCount(10);
        expect(await labels.evaluateAll(items => items.filter(label => {
            const bounds = label.parentElement!.getBoundingClientRect();
            const box = label.getBoundingClientRect();
            return !box.width || !box.height || box.left < bounds.left || box.right > bounds.right ||
                box.bottom > bounds.bottom || box.top < bounds.top;
        }).map(label=>label.textContent))).toEqual([]);
        if (mobile && name === '01-开局') {
            const stage = await ui('scene-stage').boundingBox();
            expect(stage!.x).toBeLessThanOrEqual(1);
            expect(stage!.x + stage!.width).toBeGreaterThanOrEqual(width - 1);
        }
        if (mobile && name === '03-出兵') {
            const add = await page.locator('.qh-muster-unit .qh-quantity button').last().boundingBox();
            expect(Math.min(add!.width, add!.height)).toBeGreaterThanOrEqual(24);
        }
        if (name === '03-出兵' || name === '05-战后处置') {
            const hint = page.getByTestId('tutorial-overlay-card');
            await expect(hint).toBeVisible();
            const panel = page.locator('.qh-dispatch, .qh-orders[data-aftermath]');
            expect(await panel.evaluate(aside => {
                const a = aside.getBoundingClientRect();
                return [...document.querySelectorAll('[data-testid="fab-menu"],[data-testid="debug-toggle"]')]
                    .filter(element => {
                        const b = element.getBoundingClientRect();
                        return b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
                    }).map(element => element.getAttribute('data-testid'));
            })).toEqual([]);
        }
        if (['01a-军屯已选', '02a-选地区', '06-外交'].includes(name)
            || mobile && (name === '03-出兵' || name === '05-战后处置')) {
            const hint = page.getByTestId('tutorial-overlay-card');
            await expect(hint).toBeVisible();
            expect(await hint.evaluate(card => {
                const a = card.getBoundingClientRect();
                return [...document.querySelectorAll('.qh-bar,.qh-pile,.qh-wheel,.qh-map-order,.qh-dispatch,.qh-envoys,.qh-orders[data-aftermath],[data-testid="qidahen-hand-row"],[data-qh-guide]')]
                    .filter(element => {
                        const b = element.getBoundingClientRect();
                        return b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
                    }).map(element => element.className);
            })).toEqual([]);
        }
        if (name === '05-战后处置') {
            const region = ui('map-region-focus-name');
            const id = await region.getAttribute('data-region-id');
            await expect.poll(() => page.evaluate(() => {
                const target = document.querySelector('[data-qh-label="city-region-7"]')?.getBoundingClientRect();
                const orders = document.querySelector('.qh-orders[data-aftermath]')?.getBoundingClientRect();
                return !!target && !!orders && target.left > 0 && target.right < orders.left && target.top > 0 && target.bottom < innerHeight;
            }), '战后叶赫部应在处置栏左侧').toBe(true);
            if (await page.locator(`[data-qh-label="${id}"]`).isVisible()) {
                await expect(region).toHaveCSS('opacity','0');
            }
        }
    };
    const diagnostics = attachPageDiagnostics(page);
    await playToTacticReveal(page,mobile,capture);
    await click('resolve-pending-action-tactic-reveal'); await click('resolve-pending-action');
    for (const phase of ['artillery','cavalry','infantry']) {
        const proceed = ui('battle-lesson-' + phase);
        await expect(proceed).toBeVisible({timeout:45000});
        const lesson = ui('battle-arena').locator('.qh-roll-lesson');
        if (phase === 'infantry') {
            await expect(lesson).toContainText('还剩 7 点');
            await expect(ui('battle-arena').locator('.qh-field-rank[data-lost=true] b')).toHaveText('2 → 1');
            await expect(proceed).toBeEnabled();
            await expect(ui('battle-arena').locator('.qh-field-rank[data-lost=true] b')).toHaveText('2 → 1 → 0');
        }
        if (process.env.PW_RECORD_VIDEO_FULL === 'true') await page.waitForTimeout(4100);
        if (phase === 'artillery') {
            await expect(lesson).toContainText('「骑兵铁甲」，每满 4 点才造成 1 点损伤');
            await click('rules-guide');
            await expect(ui('battle-rules')).toContainText('每3 點造成1 損傷');
            await expect(ui('battle-rules')).toContainText('骑兵部队防御等级 +1');
            if (process.env.PW_RECORD_VIDEO_FULL === 'true') await page.waitForTimeout(9000);
            await page.screenshot({path:join(process.env.CODEX_ARTIFACT_DIR ?? info.outputDir,'qidahen-campaign',label,'04-rules.png')});
            await click('rules-guide');
        }
        if (phase === 'cavalry') {
            await expect(lesson).toContainText('蒙古骑兵掷出 1 点。每满 3 点造成 1 点损伤，本次未造成损伤。');
        }
        if (phase === 'infantry') {
            await expect(lesson).toContainText('2 支 2 级步兵');
            await expect(lesson).toContainText('10 面骰');
            await expect(lesson).toContainText('0 算 10');
            await expect(lesson).toContainText('11 点造成 2 点损伤');
            const lessonTop = (await lesson.boundingBox())!.y;
            const bottom = await ui('battle-arena').locator('.qh-field-rank').evaluateAll(nodes =>
                Math.max(...nodes.map(n => n.getBoundingClientRect().bottom)));
            expect(bottom).toBeLessThan(lessonTop);
        }
        const guide = ui('dice-guide');
        const table = ui('battle-arena').getByRole('table', {name:'战力表'});
        await expect(guide).toHaveAttribute('aria-expanded','false');
        await expect(table).toHaveCount(0);
        await press(guide);
        await expect(table.getByRole('rowheader')).toHaveText('擲骰種類');
        await expect(table.getByRole('columnheader')).toHaveText(['等級 1','等級 2','等級 3','等級 4']);
        await expect(table.locator('td')).toHaveText(['6 面骰','8 面骰','10 面骰','12 面骰']);
        await expect(table.locator('td[data-active]').first()).toBeVisible();
        await expect(table).toBeInViewport({ratio:1});
        if (phase === 'infantry') {
            await expect(table.locator('td[data-active]')).toHaveText('10 面骰');
            const overlap = await ui('battle-arena').evaluate(arena => {
                const sheet = arena.querySelector('.qh-dice-sheet')!.getBoundingClientRect();
                return Array.from(arena.querySelectorAll('.qh-rolls, .qh-field-rank, .qh-roll-lesson button')).some(node => {
                    const box = node.getBoundingClientRect();
                    return box.left < sheet.right && box.right > sheet.left && box.top < sheet.bottom && box.bottom > sheet.top;
                });
            });
            expect(overlap, '查表不能遮挡骰子、等级或继续操作').toBe(false);
            await page.screenshot({path:join(process.env.CODEX_ARTIFACT_DIR ?? info.outputDir,'qidahen-campaign',label,'04-table.png')});
        }
        if (process.env.PW_RECORD_VIDEO_FULL === 'true') await page.waitForTimeout(1800);
        await press(guide);
        await expect(table).toHaveCount(0);
        const side = phase === 'cavalry' ? 'defender' : 'attacker';
        const results = ui('dice-results');
        await press(results);
        const history = ui('battle-arena').getByRole('table', {name:'骰果'});
        await expect(history.locator('tbody tr')).toHaveCount(['artillery','cavalry','infantry'].indexOf(phase)+1);
        await expect(history).toBeInViewport({ratio:1});
        if (phase === 'infantry') {
            await expect(history).toContainText('4 + 4');
            await page.screenshot({path:join(process.env.CODEX_ARTIFACT_DIR ?? info.outputDir,'qidahen-campaign',label,'04-results.png')});
        }
        if (process.env.PW_RECORD_VIDEO_FULL === 'true') await page.waitForTimeout(2300);
        await press(results);
        await expect(history).toHaveCount(0);
        const trays = ui('battle-side-' + side).locator('.qh-rolls');
        await expect(trays).toHaveCount(1);
        await expect(ui('battle-arena').locator('.qh-field-rank canvas')).toHaveCount(0);
        await expect(trays.locator('canvas').first()).toBeInViewport({ratio: 1});
        const fits = await trays.evaluate(node => {
            const box = node.getBoundingClientRect();
            return box.left >= innerWidth * .60 && box.right <= innerWidth &&
                Array.from(node.closest('.qh-battle')!.querySelectorAll('.qh-field-rank')).every(unit =>
                    unit.getBoundingClientRect().right <= box.left);
        });
        expect(fits, '右侧物理骰区不应遮挡参战单位').toBe(true);
        await expectBattleDiePixels(trays, phase);
        await expect(ui('battle-arena').locator('.qh-wait')).toHaveCount(1);
        const result = ui('battle-result-' + side);
        if (phase === 'infantry') {
            await expect(proceed).toContainText('选择战后行动');
            await expect(result).toContainText('合计 11');
            await expect(result).toContainText('4 + 4，余 3');
            await expect(result).toContainText('0（10）');
            await expect(ui('battle-arena').locator('[data-lost=true]').first()).toBeVisible();
        }
        if (phase === 'artillery') {
            await expect(result).toContainText('1 + 2 = 3');
            await expect(result).toContainText('合计 3');
        }
        if (process.env.PW_RECORD_VIDEO_FULL === 'true') await page.waitForTimeout(3400);
        const scratch = process.env.CODEX_ARTIFACT_DIR;
        await page.screenshot({path:join(scratch ?? info.outputDir,'qidahen-campaign',label,'04-'+phase+'.png')});
        await press(proceed);
    }
    await step('occupy');
    await expect(ui('field-verdict')).toContainText('幸存步骑');
    await expect(ui('field-verdict')).not.toContainText('防御');
    await expect(ui('post-battle-dice-summary')).toBeHidden();
    await click('review-battle');
    await expect(ui('post-battle-dice-summary')).toContainText('用去 4 + 4，余 3 点');
    await click('review-battle');
    await expect(ui('post-battle-dice-summary')).toBeHidden();
    if (process.env.PW_RECORD_VIDEO_FULL === 'true') await page.waitForTimeout(950);
    await capture('05-战后处置'); await click('post-battle-mode-occupy');
    await click('post-battle-choice-occupy');
    await expect(ui('post-battle-choice-occupy')).toHaveAttribute('aria-pressed','true');
    await click('post-battle-confirm'); await option('finish-slot');
    await step('diplomacy-move'); await move(); await option('diplomacy'); await capture('06-外交'); await region('2'); await confirm();
    await option('finish-diplomacy'); await option('hire'); await pay('deck-ming-12');
    await region('1'); await confirm(); await option('finish-slot'); await option('skip-hand');
    await step('new-year'); await expect(page.getByTestId('tutorial-next-button')).toBeEnabled({timeout:30_000}); await capture('07-新年'); await next(); await option('maintain');
    await expect(ui('turn-confirm')).toHaveText('确认弃牌');
    await pay('deck-ming-13');
    await expect(ui('turn-hand-payment')).toContainText('还需弃 1 张');
    await pay('deck-ming-14');
    for (const id of ['jinzhou','ningyuan','inner-wall','outer-wall']) {
        await step('abandon-'+id); await expect(ui('turn-option-abandon')).toBeInViewport();
        if (id === 'jinzhou') {
            await option('abandon');
            await step('abandon-ningyuan');
            await press(page.getByTestId('tutorial-previous-button'));
            await step('abandon-jinzhou');
            await expect(ui('turn-option-abandon')).toBeEnabled();
            await expect(ui('turn-choice')).toContainText('维护锦州');
            await capture('07c-锦州');
        }
        await option('abandon');
    }
    for(let i=15;i<=22;i++) {
        await expect(ui('army-region-magnify')).toBeHidden();
        await pay('deck-ming-'+i);
    }
    for(let i=1;i<=3;i++) await pay('korea-'+i);
    await step('claim-year');
    const handSize = await ui('hand-row').locator('.qidahen-hand-card').count();
    const cost = Math.ceil(handSize / 2);
    await expect(ui('turn-option-claim')).toContainText('弃'+cost+'张手牌');
    await option('claim');
    for(let index = 0; index < cost; index++) {
        await press(ui('hand-row').locator('.qidahen-hand-card').nth(index).locator('button').first());
        await confirm();
    }
    await step('new-order');
    await expect(page.getByTestId('tutorial-next-button')).toBeEnabled({timeout:30_000});
    await expect(ui('turn-option-ming-yang-gao')).toHaveCount(0);
    await capture('07a-新顺位');
    await next(); await step('year-character');
    await expect(ui('turn-option-ming-yang-gao')).toHaveText('');
    await capture('07b-选将');
    await option('ming-yang-gao');
    await step('training-move'); await expect(ui('imperial-year-badge')).toContainText('1620');
    await click('player-ming');
    await click('inspect-character-ming-yang-gao');
    await expect(ui('inspect-original')).toBeVisible();
    await expect(page.getByTestId('tutorial-overlay-card')).toBeHidden();
    await capture('07c-查看在场人物');
    await click('inspect-close');
    await step('training-move');
    await move(); await option('recruit-train');
    await press(ui('hand-row').locator('.qidahen-hand-card').first().locator('button').first());
    await click('wheel-recruit-train-payment-confirm');
    const recommended = '[data-qidahen-tutorial-recommended=true][data-qidahen-map-piece-id]';
    for (let i = 0; i < 3; i++) {
        await click('wheel-recruit-train-choice-action%3Atrain');
        await expect(page.locator(recommended)).toBeVisible();
        await expect(page.locator('.qh-wheel').getByTestId('qidahen-wheel-recruit-train-progress')).toBeVisible();
        await expect(ui('wheel-recruit-train-header')).toHaveCount(0);
        await expect.poll(async () => page.locator(recommended).evaluate(el => {
            const rect = el.getBoundingClientRect();
            const blockers = [...document.querySelectorAll('[data-testid="tutorial-overlay-card"], [data-testid="qidahen-wheel-recruit-train-selection"], .qh-decision')];
            return blockers.filter(blocker => {
                const b = blocker.getBoundingClientRect();
                return b.left < rect.right && b.right > rect.left && b.top < rect.bottom && b.bottom > rect.top;
            }).map(item => item.getAttribute('data-testid') ?? item.className);
        })).toEqual([]);
        if (!i) {
            await capture('08-训练');
            await expectArmyOutline(page.locator(recommended), 'recommended');
        }
        await press(page.locator(recommended));
    }
    await click('wheel-recruit-train-choice-action%3Arecruit');
    await region('15-liaodong');
    await click('wheel-recruit-train-choice-kind%3Ainfantry');
    await press(page.locator(recommended));
    const expanded = ui('army-region-magnify');
    await expect(expanded.or(ui('wheel-recruit-train-choice-finish'))).toBeVisible();
    if (await expanded.isVisible()) await press(expanded.locator(recommended));
    await click('wheel-recruit-train-choice-finish');
    await option('finish-slot'); await option('skip-hand');
    await step('finish'); await next();
    await expect(page.locator('[data-tutorial-step]')).toHaveCount(0);
    await expect(ui('imperial-year-badge')).toContainText('1620');
    // 自由对局里后金可能先攻辽东。只响应大明席位真实出现的战斗决策，不能替后金走轮盘。
    const wheel = ui('wheel-move-target-move-1-free');
    const responses = ['defender-fight', 'tactic-pass', 'absorb-0', 'rout'].map(id => ui('resolve-pending-action-' + id));
    for (let i = 0; i < 12; i++) {
        await expect.poll(async () => {
            if (await wheel.isVisible() && await wheel.isEnabled()) return true;
            for (const action of responses) if (await action.isVisible() && await action.isEnabled()) return true;
            return false;
        }, {timeout: 90000}).toBe(true);
        if (await wheel.isVisible() && await wheel.isEnabled()) break;
        await expect(ui('draw-anchor')).toContainText('大明');
        for (const action of responses) {
            if (!await action.isVisible() || !await action.isEnabled()) continue;
            if (action === responses[0]) await capture('08b-接管应战');
            await press(action);
            break;
        }
    }
    await expect(wheel).toBeEnabled();
    await move();
    await expect(ui('turn-option-finish-slot')).toBeEnabled();
    await capture('09-继续游戏');
    if (stopPointer) await page.waitForTimeout(1700);
    if (stopPointer) writeFileSync(join(process.env.CODEX_ARTIFACT_DIR ?? info.outputDir, label+'-clicks.json'),JSON.stringify(await stopPointer()));
    assertNoFatalFrontendErrors([{label:'七大恨连续教程',diagnostics}]);
});
});
}
