import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { APIRequestContext } from '@playwright/test';
import mongoose, { Types } from 'mongoose';
import { expect, initHome, login, openGame, test } from './helpers/homeAcceptance';

const LIVE_EVIDENCE_DIR = join(process.cwd(), 'evidence', 'home-ui-option-a-live');
const SEED_ACCOUNT_PASSWORD = 'synthetic-home-acceptance-248';

async function saveShot(page: Parameters<typeof initHome>[0], filename: string) {
    await mkdir(LIVE_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({ path: join(LIVE_EVIDENCE_DIR, filename) });
}

async function seedSmashUpRoom(
    request: APIRequestContext,
    roomName: string,
    guestId: string,
    playerName: string,
    options?: { password?: string; full?: boolean },
) {
    const createRes = await request.post('/games/smashup/create', {
        data: {
            numPlayers: 2,
            playerName,
            setupData: {
                roomName,
                guestId,
                enableAi: false,
                ...(options?.password ? { password: options.password } : {}),
                setupSelections: {
                    expansions: ['titans', 'deckQuery', 'diy'],
                    teamMode: 'off',
                },
            },
        },
    });
    expect(createRes.ok()).toBe(true);
    const { matchID } = (await createRes.json()) as { matchID: string };
    if (options?.full) {
        const joinRes = await request.post(`/games/smashup/${matchID}/join`, {
            data: { playerID: '1', playerName: '泰坦对手' },
        });
        expect(joinRes.ok()).toBe(true);
    }
    return matchID;
}

test('Option A 桌面端：悬浮重连条、大杀四方多状态+泰坦扩房列表、详情弹窗与有数据收藏库全景验收', async ({ browser, accounts }, info) => {
    info.setTimeout(180_000);
    const mongoUri = process.env.MONGO_URI;
    const db = mongoUri ? await mongoose.createConnection(mongoUri).asPromise() : null;
    const createdChangelogs: Types.ObjectId[] = [];
    const mainCtx = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 1440, height: 900 } });

    try {
        const page = await mainCtx.newPage();
        // 预热冷编译后执行标准 initHome 检查
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await initHome(page);

        if (db) {
            await db.collection('users').updateOne({ _id: new Types.ObjectId(accounts.alice.id) }, { $set: { role: 'admin' } });
            const seedCtx = await browser.newContext({ baseURL: info.project.use.baseURL });
            try {
                const loginRes = await seedCtx.request.post('/auth/login', {
                    data: { account: accounts.alice.email, password: SEED_ACCOUNT_PASSWORD },
                });
                expect(loginRes.ok()).toBe(true);
                const { data: { token } } = (await loginRes.json()) as { data: { token: string } };
                const seeds = [
                    {
                        gameId: 'smashup',
                        title: '泰坦扩展与派系混搭平衡调整',
                        versionLabel: 'v1.4.2',
                        content: '## 核心更新\n\n- 正式开放泰坦扩展大厅筛选与房卡标签展示。\n- 优化牌堆可查与自定义派系在多人开黑时的同步性能。',
                    },
                    {
                        gameId: 'dicethrone',
                        title: '第一季英雄平衡性及投骰动画优化',
                        versionLabel: 'v1.8.0',
                        content: '## 对战体验升级\n\n- 调整暗影窃贼与圣骑士技能优先级结算。\n- 加快 2 人对战投骰反馈与响应窗口提示。',
                    },
                    {
                        gameId: 'summonerwars',
                        title: '新派系图腾召唤交互与棋盘提示完善',
                        versionLabel: 'v1.2.5',
                        content: '## 战棋体验改进\n\n- 增强召唤门位可落子高亮提示，并补齐移动端选格反馈。',
                    },
                ];
                for (const entry of seeds) {
                    const res = await seedCtx.request.post('/admin-api/game-changelogs', {
                        headers: { Authorization: `Bearer ${token}` },
                        data: { ...entry, published: true, pinned: entry.gameId === 'smashup' },
                    });
                    expect(res.status()).toBe(201);
                    const payload = (await res.json()) as { changelog: { id: string } };
                    createdChangelogs.push(new Types.ObjectId(payload.changelog.id));
                }
            } finally {
                await seedCtx.close();
            }
        }

        // 1. 通过真实服务端接口创建多状态大杀四方房间：公开(含泰坦扩)、密码房、满员对局中(观战)
        const publicMatchId = await seedSmashUpRoom(page.request, '泰坦扩展公开局', 'seed-host-1', '路人甲');
        const lockedMatchId = await seedSmashUpRoom(page.request, '泰坦密码开黑房', 'seed-host-2', '房主乙', { password: '9527' });
        const fullMatchId = await seedSmashUpRoom(page.request, '泰坦满员激战中', 'seed-host-3', '玩家丙', { full: true });

        // 2. 主玩家通过真实弹窗创建自己的「大杀四方（含泰坦扩）」房间并回到首页，呈现「最近游玩 + 悬浮重连条 + 等待队列」
        await openGame(page, 'modern', 'smashup', '大杀四方', false);
        await page.getByRole('button', { name: '创建房间', exact: true }).click();
        await page.getByTestId('create-room-name-input').fill('我的泰坦对局');
        const createdResp = page.waitForResponse(
            r => r.url().endsWith('/games/smashup/create') && r.request().method() === 'POST',
        );
        await page.getByTestId('create-room-confirm-button').click();
        const myRes = await createdResp;
        expect(myRes.ok()).toBe(true);
        const { matchID: myMatchId } = (await myRes.json()) as { matchID: string };
        await page.waitForURL(/\/play\/smashup\/match\//, { timeout: 25_000 });

        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('data-home-entry-style', 'modern', { timeout: 15_000 });

        const hero = page.locator('.platform-discover-hero');
        await expect(hero).toBeVisible();
        await expect(hero).toContainText('最近游玩');
        const queue = page.getByTestId('home-waiting-queue');
        await expect(queue).toContainText('正在等人开局');
        await expect(queue).toContainText('大杀四方', { timeout: 15_000 });

        const reconnectCard = page.getByTestId('home-active-match-card');
        await expect(reconnectCard).toBeVisible({ timeout: 15_000 });
        await expect(reconnectCard).toContainText(`#${myMatchId.slice(0, 4).toUpperCase()}`);
        await expect(page.getByTestId('home-active-match-leave')).toBeVisible();

        const sameRowHeader = await page.locator('.platform-catalog-header').evaluate(header => {
            const title = header.querySelector('.platform-catalog-title')?.getBoundingClientRect();
            const filter = header.querySelector('.platform-filter-trigger')?.getBoundingClientRect();
            const search = header.querySelector('.platform-catalog-tools')?.getBoundingClientRect();
            return Boolean(title && filter && search && Math.abs(title.y - filter.y) < 20 && Math.abs(filter.y - search.y) < 20);
        });
        expect(sameRowHeader).toBe(true);
        await page.waitForTimeout(250);
        await saveShot(page, '01-live-desktop-discover.png');

        // 3. 展开内联高级筛选
        await page.locator('.platform-filter-trigger').click();
        const inlineFilter = page.getByTestId('platform-inline-filter-panel');
        await expect(inlineFilter).toBeVisible();
        await inlineFilter.getByRole('button', { name: '2人', exact: true }).click();
        await inlineFilter.getByRole('button', { name: '竞争', exact: true }).click();
        await expect(inlineFilter).toContainText('匹配');
        await saveShot(page, '02-live-desktop-inline-filter.png');
        await inlineFilter.getByRole('button', { name: '清空', exact: true }).click();
        await inlineFilter.getByRole('button', { name: '收起', exact: true }).click();
        await expect(inlineFilter).toHaveCount(0);

        // 4. 打开「大杀四方」桌面详情弹窗，检查所有房间状态 + 泰坦扩标签 + 对齐的三按钮快捷栏
        await page.getByRole('button', { name: '大杀四方', exact: true }).last().click();
        const details = page.getByTestId('game-details-modal-root');
        await expect(details).toBeVisible();
        await expect(details.locator('.platform-details-expand-toggle')).toHaveCount(0);
        await expect(details.locator('.platform-details-primary')).toContainText('返回当前对局');
        await expect(details.locator('.platform-details-primary')).not.toContainText('#');
        await expect(details.locator(`[data-testid="room-list-item-${publicMatchId}"]`)).toContainText('泰坦');
        await expect(details.locator(`[data-testid="room-list-item-${publicMatchId}"]`)).toContainText('房主:');
        await expect(details.locator(`[data-testid="room-list-item-${lockedMatchId}"]`)).toContainText('密码房');
        await expect(details.locator(`[data-testid="room-list-item-${fullMatchId}"]`)).toContainText('对局中');
        await expect(details.locator(`[data-testid="room-list-item-${fullMatchId}"] [aria-label="观战"]`)).toBeVisible();
        await expect(details.locator(`[data-testid="room-list-item-${myMatchId}"]`)).toContainText('我的');
        await page.waitForTimeout(250);
        await saveShot(page, '03-live-desktop-game-details.png');

        // 销毁我的房间后，检查详情内的「对战 AI」入口 + 悬浮球展开新风格
        await page.getByTestId('game-details-close-button').click();
        await page.getByTestId('home-active-match-leave').click();
        const confirm = page.locator('[data-platform-dialog="confirm"]');
        await expect(confirm).toBeVisible();
        await confirm.getByRole('button', { name: /确认|确定|销毁/ }).last().click();
        await expect(reconnectCard).toHaveCount(0, { timeout: 15_000 });

        const fabMenu = page.getByTestId('fab-menu');
        await fabMenu.locator('button').first().click();
        await expect(page.getByTestId('fab-panel-settings')).toBeVisible();
        await page.waitForTimeout(200);
        await saveShot(page, '11-live-desktop-fab-menu.png');
        await fabMenu.locator('button').first().click();
        await expect(page.getByTestId('fab-panel-settings')).toHaveCount(0);

        await openGame(page, 'modern', 'dicethrone', '王权骰铸', false);
        await details.locator('.platform-details-quick-btn.is-ai').click();
        const createModal = page.getByTestId('create-room-modal');
        await expect(createModal).toBeVisible();
        await saveShot(page, '04-live-desktop-create-room-ai.png');
        await page.keyboard.press('Escape');
        await page.getByTestId('game-details-close-button').click();

        // 5. 登录 alice 收藏 4 款游戏，查看有数据的「收藏库」及「点击库中游戏」双栏详情视图
        await login(page, accounts.alice);
        for (const [id, title] of [
            ['smashup', '大杀四方'],
            ['dicethrone', '王权骰铸'],
            ['summonerwars', '召唤师战争'],
            ['cardia', '卡迪亚'],
        ] as const) {
            await openGame(page, 'modern', id, title, false);
            await details.getByRole('button', { name: `收藏：${title}`, exact: true }).click();
            await expect(details.getByRole('button', { name: `移出收藏：${title}`, exact: true })).toHaveAttribute('aria-pressed', 'true');
            await page.getByTestId('game-details-close-button').click();
            await expect(details).toHaveCount(0);
        }
        await page.getByRole('button', { name: '收藏库', exact: true }).click();
        await expect(page.locator('.platform-home-main--library')).toBeVisible();
        await expect(page.locator('.platform-library-list button')).toHaveCount(4);
        await page.mouse.move(10, 10);
        await page.waitForTimeout(250);
        await saveShot(page, '05-live-desktop-library.png');

        // 点击库中游戏（大杀四方）呈现左侧边栏 + 中间大厅 + 右侧独立更新日志
        await page.locator('.platform-library-list button', { hasText: '大杀四方' }).click();
        await expect(page).toHaveURL(/libraryGame=smashup/);
        await expect(page.locator('.platform-game-details--inline')).toBeVisible();
        await expect(page.locator('.platform-library-detail-updates')).toBeVisible();
        await page.waitForTimeout(250);
        await saveShot(page, '09-live-desktop-library-details.png');

        // 6. 个人主页
        await page.getByRole('button', { name: '个人主页', exact: true }).click();
        await expect(page.getByTestId('profile-page')).toBeVisible();
        await page.mouse.move(10, 10);
        await page.waitForTimeout(250);
        await saveShot(page, '06-live-desktop-profile.png');
    } finally {
        await mainCtx.close();
        if (db) {
            try {
                if (createdChangelogs.length > 0) {
                    await db.collection('gamechangelogs').deleteMany({ _id: { $in: createdChangelogs } });
                }
                await db.collection('users').updateOne({ _id: new Types.ObjectId(accounts.alice.id) }, { $set: { role: 'user' } });
            } finally {
                await db.close();
            }
        }
    }
});

test('Option A 移动端：4图标底栏、悬浮重连条、泰坦多状态抽屉与收藏库验收', async ({ browser, accounts }, info) => {
    info.setTimeout(150_000);
    const context = await browser.newContext({
        baseURL: info.project.use.baseURL,
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
    });

    try {
        const page = await context.newPage();
        await initHome(page);

        // 先通过轻量接口准备好他人泰坦房、加密房、满员观战房
        const publicId = await seedSmashUpRoom(page.request, '泰坦可见公开局', 'mob-seed-1', '路人甲');
        await seedSmashUpRoom(page.request, '泰坦密码房', 'mob-seed-2', '房主乙', { password: '888' });
        await seedSmashUpRoom(page.request, '泰坦满员激战中', 'mob-seed-3', '玩家丙', { full: true });

        // 手机端创建一个我的大杀四方房间后返回首页 -> 展示 4 图标底部栏 + 悬浮重连条 + 等待队列
        await page.locator('[data-game-id="smashup"] .platform-game-open').tap();
        const openDetails = page.getByTestId('game-details-modal-root');
        await expect(openDetails).toBeVisible({ timeout: 15_000 });
        await openDetails.locator('.platform-details-sticky-create').tap();
        await page.getByTestId('create-room-name-input').fill('我的掌上房间');
        const createdResp = page.waitForResponse(
            r => r.url().endsWith('/games/smashup/create') && r.request().method() === 'POST',
        );
        await page.getByTestId('create-room-confirm-button').tap();
        expect((await createdResp).ok()).toBe(true);
        await page.waitForURL(/\/play\/smashup\/match\//, { timeout: 25_000 });

        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('data-home-entry-style', 'modern', { timeout: 15_000 });

        await expect(page.locator('.platform-navigation button')).toHaveCount(4);
        const reconnectBar = page.getByTestId('home-active-match-card');
        await expect(reconnectBar).toBeVisible({ timeout: 15_000 });
        const navClearance = await page.evaluate(() => {
            const nav = document.querySelector('.platform-navigation')!.getBoundingClientRect();
            const card = document.querySelector('[data-testid="home-active-match-card"]')!.getBoundingClientRect();
            const fab = document.querySelector('.platform-global-fab')?.getBoundingClientRect();
            const fabClear = !fab || fab.bottom <= card.top + 1 || fab.left >= card.right - 1;
            return {
                noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
                aboveBottomBar: card.bottom <= nav.top + 1,
                fabClear,
            };
        });
        expect(navClearance).toEqual({ noOverflow: true, aboveBottomBar: true, fabClear: true });
        await page.waitForTimeout(200);
        await saveShot(page, '07-live-mobile-discover.png');

        // 销毁我的房间后打开「大杀四方」移动端底部抽屉，验证含泰坦扩展的多状态房卡列表与大展示空间
        await page.getByTestId('home-active-match-leave').tap();
        const confirm = page.locator('[data-platform-dialog="confirm"]');
        await expect(confirm).toBeVisible();
        await confirm.getByRole('button', { name: /确认|确定|销毁/ }).last().tap();
        await expect(reconnectBar).toHaveCount(0, { timeout: 15_000 });

        await openGame(page, 'modern', 'smashup', '大杀四方', true);
        const details = page.getByTestId('game-details-modal-root');
        await expect(details).toBeVisible();
        await expect(details.locator(`[data-testid="room-list-item-${publicId}"]`)).toContainText('泰坦');
        await expect(details.locator('.platform-details-sticky-create')).toContainText('创建房间');
        await expect(page.getByRole('button', { name: '创建房间', exact: true })).toHaveCount(1);
        const layoutOk = await details.evaluate(root => {
            const best = root.querySelector('.platform-details-players .is-best')?.getBoundingClientRect();
            const fav = root.querySelector('.platform-details-favorite')?.getBoundingClientRect();
            const main = root.querySelector('.platform-details-main')?.getBoundingClientRect();
            return {
                noOverflow: root.scrollWidth <= root.clientWidth + 1,
                aligned: Boolean(best && fav && Math.abs(best.y - fav.y) < 16),
                roomAreaTallEnough: Boolean(main && main.height >= 300),
            };
        });
        expect(layoutOk).toEqual({ noOverflow: true, aligned: true, roomAreaTallEnough: true });
        await saveShot(page, '08-live-mobile-details-drawer.png');
        await page.getByTestId('game-details-close-button').tap();

        // 3. 手机端登录并收藏 2 款游戏，点击底栏「收藏库」查看有数据的手机收藏页
        await login(page, accounts.bob);
        for (const [id, title] of [['smashup', '大杀四方'], ['dicethrone', '王权骰铸']] as const) {
            await page.locator(`[data-game-id="${id}"] .platform-game-open`).tap();
            await details.locator('.platform-details-favorite').tap();
            await expect(details.getByRole('button', { name: `移出收藏：${title}`, exact: true })).toHaveAttribute('aria-pressed', 'true');
            await page.getByTestId('game-details-close-button').tap();
        }
        await page.locator('.platform-navigation').getByRole('button', { name: '收藏库', exact: true }).tap();
        await expect(page.locator('.platform-home-main--library')).toBeVisible();
        await expect(page.locator('.platform-home-main--library .platform-game-card')).toHaveCount(2);
        await expect(page.locator('.platform-library-news')).toBeVisible();
        await page.waitForTimeout(250);
        await saveShot(page, '10-live-mobile-library.png');
    } finally {
        await context.close();
    }
});
