import {expect, type Locator, type Page} from '@playwright/test';

/** 同一操作流程在移动浏览器上只发触屏事件，桌面只用鼠标。 */
export function campaignTutorialActions(page: Page, mobile: boolean) {
    const press = (target:Locator) => mobile ? target.tap() : target.click();
    const ui = (id:string) => page.getByTestId('qidahen-'+id);
    const click = (id:string) => press(ui(id));
    const next = () => press(page.getByTestId('tutorial-next-button'));
    const step = (id:string) => expect(page.locator('[data-tutorial-step="'+id+'"]')).toBeVisible({timeout:60_000});
    const card = async (id:string) => {
        if (mobile) return ui('hand-card-'+id).tap({position:{x:14,y:42}});
        await page.mouse.move(4,4);
        await ui('hand-card-'+id).click({position:{x:26,y:122}});
    };
    const option = (id:string) => click('turn-option-'+id);
    const confirm = () => click('turn-confirm');
    const pay = async (id:string) => {await card(id); await confirm();};
    const move = () => click('wheel-move-target-move-1-free');
    const region = async (id:string) => {
        const label = page.locator('[data-qh-label="city-region-'+id+'"]').first();
        await expect(label).toBeInViewport();
        await label.waitFor({state:'visible'});
        await expect.poll(async () => {
            const first = await label.boundingBox();
            await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
            return first && JSON.stringify(first) === JSON.stringify(await label.boundingBox());
        }).toBe(true);
        const box = (await label.boundingBox())!;
        const x=box.x+box.width/2, y=box.y+box.height/2;
        const blocker = await page.evaluate(({x,y}) => {
            const hit = document.elementFromPoint(x,y)
            ?.closest('.qh-dispatch, .qh-decision, [data-testid="tutorial-overlay-card"], [data-testid="fab-menu"], [data-testid="debug-toggle"]');
            return hit ? hit.getAttribute('data-testid') ?? hit.className : null;
        }, {x,y});
        expect(blocker, '地图标签被遮挡：'+id).toBeNull();
        if (mobile) await page.touchscreen.tap(x,y);
        else await page.mouse.click(x,y);
    };
    return {press,ui,click,next,step,card,option,confirm,pay,move,region};
}

export async function playThroughDiscard(page:Page, mobile:boolean, capture:(name:string)=>Promise<void>) {
    const {press,ui,click,next,step,card,option,confirm,pay,move,region} = campaignTutorialActions(page, mobile);
    await page.goto('/play/qidahen/tutorial/basic-opening',{waitUntil:'domcontentloaded'});
    await step('frontier-goal');
    if (mobile) expect(await page.evaluate(()=>matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0)).toBe(true);
    await capture('01-开局');
    await expect(ui('imperial-year-badge')).toContainText('1619');
    await next(); await step('frontier-target'); await next();
    await move(); await option('military-farm'); await region('15');
    await expect(ui('turn-confirm')).toBeEnabled();
    await expect(ui('turn-confirm')).toHaveText('军屯');
    await expect(ui('turn-confirm')).toHaveAccessibleName(/军屯.*辽北/);
    await capture('01a-军屯已选');
    const relief = ui('campaign-relief');
    await relief.evaluate(canvas => {
        const el = canvas as HTMLElement & { poses: Set<string>; growth: Set<string>; observer: MutationObserver };
        el.poses = new Set(); el.growth = new Set();
        el.observer = new MutationObserver(() => {
            if (el.dataset.order === 'raise' && el.dataset.pose) el.poses.add(el.dataset.pose);
            if (Number(el.dataset.censusProgress) > 0 && Number(el.dataset.censusProgress) < 1) el.growth.add(el.dataset.censusProgress!);
        });
        el.observer.observe(el, { attributes: true, attributeFilter: ['data-pose', 'data-census-progress'] });
    });
    await confirm();
    await option('reclaim'); await region('15-liaodong'); await confirm();
    await expect.poll(() => relief.evaluate(el => (el as HTMLElement & { growth: Set<string> }).growth.size)).toBeGreaterThan(1);
    await relief.evaluate(el => (el as HTMLElement & { poses: Set<string> }).poses.clear());
    await click('action-recruit'); await card('hand-3'); await click('action-payment-confirm');
    await region('15'); await click('recruit-choice-level-2-troops');
    for(const name of ['dongjiang','baoding','jizhen','yansui']) {
        const unit = page.locator('[data-qidahen-map-piece-id="ming-post-sarhu-1619-'+name+'-regular-infantry-lv1__compat__1"]');
        await expect(unit).toHaveAttribute('data-pending-committed-selectable','true');
        await expect(page.locator('[data-testid^="qidahen-map-guide-hit-target-"]')).toHaveCount(0);
        if (name === 'dongjiang') await capture('01b-地图撤兵');
        await press(unit);
        await expect(unit.and(page.locator('[data-pending-committed-selectable="true"]'))).toHaveCount(0);
    }
    await expect.poll(() => relief.evaluate(el => (el as HTMLElement & { poses: Set<string> }).poses.size)).toBeGreaterThan(1);
    await relief.evaluate(el => (el as HTMLElement & { observer: MutationObserver }).observer.disconnect());
    await option('finish-slot'); await step('midyear'); await next();
    await step('hand-limit'); await expect(ui('imperial-year-badge')).toContainText('1619');
    await capture('02-年中弃牌');
    const zone = ui('hand-zone');
    expect(await zone.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const cards = ui('hand-row').locator('.qidahen-hand-card');
    const edges = await cards.evaluateAll(nodes => [nodes[0].getBoundingClientRect().left, innerWidth - nodes[nodes.length-1].getBoundingClientRect().right]);
    expect(edges[0]).toBeGreaterThan((await ui('draw-anchor').boundingBox())!.width);
    const discard = (await ui('discard-anchor').boundingBox())!;
    expect(edges[1]).toBeGreaterThan(page.viewportSize()!.width - discard.x);
    await card('hand-1');
    for(let i=5;i<=7;i++) await card('deck-ming-'+i);
    // 旧版只允许点击教程预选牌。第五张改选未推荐牌，再撤选。
    await card('deck-ming-11');
    await expect(ui('hand-card-shell-deck-ming-11')).toHaveAttribute('data-qidahen-hand-card-selected','true');
    await expect.poll(() => page.getByTestId('tutorial-overlay-card').evaluate(el => {
        const tip = el.getBoundingClientRect();
        const raised = [...document.querySelectorAll('[data-qidahen-hand-card-selected=true]')];
        return raised.length === 5 && raised.every(card => {
            const rect = card.getBoundingClientRect();
            return tip.bottom <= rect.top || tip.right <= rect.left || tip.left >= rect.right;
        });
    })).toBe(true);
    await capture('02b-自选第五张');
    await card('deck-ming-11');
    await expect(ui('hand-card-shell-deck-ming-11')).not.toHaveAttribute('data-qidahen-hand-card-selected','true');
    for(let i=8;i<=9;i++) await card('deck-ming-'+i);
    await click('resolve-hand-limit-discard');
    await expect(ui('resolve-hand-limit-discard')).toBeHidden();
}

export async function playToTacticReveal(page:Page, mobile:boolean, capture:(name:string)=>Promise<void>) {
    const {press,ui,click,next,step,card,option,confirm,pay,move,region} = campaignTutorialActions(page, mobile);
    await playThroughDiscard(page, mobile, capture);
    await move(); await card('deck-ming-4');
    await step('upgrade-payment'); await card('deck-ming-10'); await click('action-payment-confirm');
    await option('dispatch'); await pay('deck-ming-11');
    await step('dispatch-source'); await capture('02-调度来源'); await region('15'); await step('dispatch-target');
    await expect(page.locator('.qh-destination-picker')).toHaveCount(0);
    await capture('02a-选地区');
    await region('7');
    await expect(ui('turn-confirm')).toHaveText('选择部队');
    await expect(ui('crossing')).toBeVisible();
    await expect(page.getByTestId('tutorial-overlay-content')).toContainText('选择部队');
    await capture('02c-渡河');
    await confirm(); await step('dispatch-troops');
    await expect(page.locator('.qh-dispatch h2')).toContainText('叶赫');
    await capture('03-出兵');
    for (const id of ['15', '7']) {
        const label = page.locator('[data-qh-label="city-region-'+id+'"]').first();
        await expect(label).toBeInViewport();
        await expect.poll(() => label.evaluate(el => {
            const box = el.getBoundingClientRect();
            return [...document.querySelectorAll('.qh-dispatch, [data-testid="tutorial-overlay-card"], .qh-hand')].some(node => {
                const r = node.getBoundingClientRect();
                return box.left < r.right && box.right > r.left && box.top < r.bottom && box.bottom > r.top;
            });
        }), '出兵路线被遮挡：'+id).toBe(false);
    }
    for(const unit of ['步兵','步兵','炮兵']) {
        await press(page.locator('.qh-muster-unit').filter({hasText:unit}).getByText('+',{exact:true}));
    }
    await expect(page.locator('.qh-dispatch header')).toContainText('步骑 2/2');
    await expect(page.locator('.qh-dispatch header')).toContainText('炮兵 1');
    await confirm(); await step('defender-response'); await next();
    await card('hand-2'); await click('confirm-tactic-card');
    await expect(ui('resolve-pending-action-tactic-conceal')).toBeEnabled();
    await expect(page.getByTestId('tutorial-overlay-content')).toContainText('决定是否翻开');
    await expect(page.getByTestId('tutorial-overlay-content')).toContainText('鸳鸯阵');
    await capture('04-战术牌');
}
