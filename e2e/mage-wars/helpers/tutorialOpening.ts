import { expect, type Locator, type Page } from '@playwright/test';

type Act = (locator: Locator) => Promise<void>;

export async function playTutorialOpening(
    page: Page,
    capture: (name: string, change?: string) => Promise<void> = async () => {},
    act: Act = async (locator) => { await locator.click({ timeout: 15_000 }); },
    recordStep: (id: string) => Promise<void> = async () => {},
) {
    const wolf = page.locator('[data-testid="mage-wars-zone-field-card"][data-object-id="mwobj-0-2819-1"]');
    const unicorn = page.locator('[data-testid="mage-wars-zone-field-card"][data-object-id="mwobj-1-2814-1"]');
    const step = async (id: string, name?: string) => {
        await expect(page.locator(`[data-tutorial-step="${id}"]`)).toBeVisible({ timeout: 60_000 });
        if (name) {
            await capture(name);
        } else await recordStep(id);
    };
    const finish = () => act(page.getByTestId('mage-wars-turn-end'));
    const choose = async (cardId: number, category: string) => {
        await act(page.getByTestId(`mage-wars-spellbook-category-${category}`));
        const card = page.locator(`[data-testid="mage-wars-desktop-spellbook-card"][data-source-card-id="${cardId}"]`);
        const next = page.getByTestId('mage-wars-spellbook-next-page');
        while (!await card.isVisible() && !await next.isDisabled()) await act(next);
        await expect(card.locator('[data-card-atlas-img]')).toBeVisible({ timeout: 30_000 });
        await act(card);
    };
    await step('opening-goal', '开局认识双方与胜利目标');
    await act(page.getByTestId('tutorial-next-button'));
    await step('opening-plan-wolf');
    await choose(2819, 'creature');
    await capture('准备丛林灰狼');
    await act(page.getByTestId('mage-wars-plan-spells'));
    await step('opening-inspect-wolf');
    const preparedWolf = page.locator('[data-tutorial-id="mw-prepared-card-2819"]');
    const preview = page.getByTestId('mage-wars-card-magnify-content');
    if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
        const rect = await preparedWolf.boundingBox();
        if (!rect) throw new Error('准备好的灰狼不可见');
        const touch = await page.context().newCDPSession(page);
        await touch.send('Input.dispatchTouchEvent', {
            type: 'touchStart', touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
        });
        await expect(preview).toBeVisible();
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
    } else {
        await preparedWolf.hover();
        await act(preparedWolf.locator('xpath=..').getByTestId('mage-wars-card-inspect-button'));
    }
    await expect(preview).toHaveAttribute('data-source-card-id', '2819');
    await capture('首次放大检查准备牌');
    if (!await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await preview.hover();
    await act(page.getByTestId('mage-wars-card-magnify-overlay-close'));
    await step('opening-pass-deploy', '首次部署阶段');
    await finish();
    await step('opening-pass-priority', '首次快速施法阶段');
    await finish();
    await step('opening-summon-wolf');
    await act(page.locator('[data-tutorial-id="mw-prepared-card-2819"]'));
    await capture('选择召唤区域');
    await act(page.getByTestId('mage-wars-arena-zone-a3'));
    await step('opening-next-round', '交代对手召唤和下一回合');
    await act(page.getByTestId('tutorial-next-button'));
    await step('opening-wolf-moves');
    await act(wolf);
    await capture('灰狼第一次移动');
    await act(page.getByTestId('mage-wars-arena-zone-a2'));
    await step('opening-end-wolf');
    await finish();
    await step('opening-explain-repeat', '交代略过的重复行动');
    await act(page.getByTestId('tutorial-next-button'));
    await step('opening-wolf-retreats');
    await act(wolf);
    await expect.poll(async () => {
        const [prompt, card] = await Promise.all([
            page.getByTestId('tutorial-overlay-card').boundingBox(),
            wolf.boundingBox(),
        ]);
        if (!prompt || !card) return false;
        return prompt.x + prompt.width <= card.x || card.x + card.width <= prompt.x
            || prompt.y + prompt.height <= card.y || card.y + card.height <= prompt.y;
    }, { message: '撤回灰狼时教程提示不得遮挡已选中的灰狼' }).toBe(true);
    await capture('灰狼退回保护兽王');
    await act(page.getByTestId('mage-wars-arena-zone-a3'));
    await step('opening-end-retreat');
    await finish();
    await step('opening-explain-four', '交代独角兽接近后的新回合');
    await act(page.getByTestId('tutorial-next-button'));
    await step('opening-enemy-attack-result', '首次受到攻击后的结算解释');
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('灰狼实际受到 3 点伤害');
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('生命剩余 7 / 10');
    await act(page.getByTestId('tutorial-next-button'));
    await step('attack-bar-reading', '近战步骤包含攻击条图例');
    const diagram = page.getByRole('img', { name: /攻击条图例|attack bar/i });
    await expect(diagram).toBeVisible();
    await act(page.getByTestId('tutorial-next-button'));
    await step('opening-wolf-attacks');
    await expect.poll(async () => {
        const [prompt, first, second, shelf] = await Promise.all([
            page.getByTestId('tutorial-overlay-card').boundingBox(),
            wolf.boundingBox(),
            unicorn.boundingBox(),
            page.getByTestId('mage-wars-desktop-spellbook-shelf').boundingBox(),
        ]);
        if (!prompt || !first || !second || !shelf) return false;
        const overlaps = (a: typeof first, b: typeof first) =>
            a.x < b.x + b.width && b.x < a.x + a.width
            && a.y < b.y + b.height && b.y < a.y + a.height;
        return !overlaps(prompt, first) && !overlaps(prompt, second)
            && !overlaps(shelf, first) && !overlaps(shelf, second);
    }, { message: '首次攻击的双方卡牌须避开教程提示与法术书' }).toBe(true);
    await act(wolf);
    await capture('灰狼第一次攻击');
    await act(unicorn);
    await page.waitForFunction(() => {
        const summary = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-dice-summary"]');
        const damage = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-damage-float"]');
        const dice = [...document.querySelectorAll<HTMLElement>('[data-testid="mage-wars-fx-attack-die-css-body"]')];
        const diceContent = document.querySelector<HTMLElement>('[data-testid="mage-wars-fx-attack-dice-content"]')?.getBoundingClientRect();
        const subjects = [...document.querySelectorAll<HTMLElement>('[data-testid="mage-wars-zone-field-card"][data-object-id="mwobj-0-2819-1"], [data-testid="mage-wars-zone-field-card"][data-object-id="mwobj-1-2814-1"]')]
            .map((element) => element.getBoundingClientRect());
        return summary?.textContent === '4' && Number(getComputedStyle(summary).opacity) > 0.9
            && damage?.textContent?.includes('2') && Number(getComputedStyle(damage).opacity) > 0.7
            && diceContent && subjects.length === 2 && subjects.every((rect) => diceContent.right <= rect.left
                || rect.right <= diceContent.left || diceContent.bottom <= rect.top || rect.bottom <= diceContent.top)
            && dice.length === 4 && dice.every((die) => die.dataset.rollAnimation === 'settled'
                && die.dataset.settledFaceValue === '1'
                && !die.getAnimations().some((animation) => animation.playState === 'running'));
    }, undefined, { polling: 'raf', timeout: 15_000 });
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText(/看攻击骰|灰狼掷出.*合计 4 点/);
    await capture('首次攻击四点与实际伤害两点', 'animation-phase');
    await step('opening-end-attack');
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('合计 4 点');
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('独角兽护甲 2，挡住 2 点普通伤害');
    await expect(page.getByTestId('tutorial-overlay-card')).toContainText('实际受到 2 点伤害，生命剩余 7 / 9');
    await capture('首次主动攻击后的结算解释');
    await finish();
    await step('opening-explain-five', '交代攻击后进入第五回合');
    await act(page.getByTestId('tutorial-next-button'));
    await step('opening-plan-heal');
    await choose(3402, 'incantation');
    await capture('为受伤灰狼准备治疗');
    await act(page.getByTestId('mage-wars-plan-spells'));
    await step('guard-wolf', '独角兽威胁下的守卫');
}
