// e2e-harness-boundary: representative-state
import { mkdir, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { test, expect } from '../framework';
import { cleanupDTMatch, closeDebugPanelIfOpen, readyAndStartGame, selectCharacter, setupOnlineMatch, waitForGameBoard } from '../helpers/dicethrone';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { readPrivateFeedbackReplaysViaMongoSsh } from '../../.spec/skills/feedback-closeout/scripts/lib/private-replay-diagnostic.mjs';
import { waitForDiceThroneVisualIdle } from './bonus-dice-flow';
import { captureEvidenceSourceIdentity } from '../framework/sourceIdentity';

test('线上双人原始选骰前态：重掷确认后可重新确认骰面且页面不崩溃', async ({ browser }, info) => {
    test.setTimeout(180000);
    const match = await setupOnlineMatch(browser, info.project.use.baseURL as string, { characterSelectionTimeout: 90000 });
    if (!match) throw new Error('房间创建失败');
    const errors: string[] = [];
    match.hostPage.on('pageerror', error => errors.push(error.message));
    const out = `temp/feedback-closeout/online-20261221-current/骰面重选-${Date.now()}`;
    await mkdir(out, { recursive: true });
    try {
        await selectCharacter(match.hostPage, 'cursed_pirate');
        await selectCharacter(match.guestPage, 'tianshi');
        await readyAndStartGame(match.hostPage, match.guestPage);
        await Promise.all([waitForGameBoard(match.hostPage), waitForGameBoard(match.guestPage)]);
        await Promise.all([closeDebugPanelIfOpen(match.hostPage), closeDebugPanelIfOpen(match.guestPage)]);

        // 管理员私密回放仅在内存中解码；取故障前（未重掷）状态，不注入结果。
        const entry = readPrivateFeedbackReplaysViaMongoSsh(['6b26a95b28777c66be6dbaa7']).get('6b26a95b28777c66be6dbaa7');
        if (!entry?.privateReplay) throw new Error('原始现场回放读取失败');
        const replay = JSON.parse(gunzipSync(Buffer.from(entry.privateReplay, 'base64')).toString('utf8'));
        const stored = await getMatchState(match.matchId, match.hostPage) as any;
        const root = stored.G ?? stored;
        root.core = replay.state.core;
        // 不验撤回；原回放含约 1MB 撤回历史，保留测试房间自己的撤回状态。
        root.sys = { ...replay.state.sys, undo: root.sys.undo, matchId: root.sys.matchId,
            // 不重播历史 593 条表现事件；本链从原始未重掷状态开始采集新事件。
            eventStream: root.sys.eventStream };
        // 历史归档省略了可从座位与 activePlayerId 推导的测试注入必填字段。
        root.sys.turnOrder = Object.keys(root.core.players);
        root.sys.currentPlayerIndex = root.sys.turnOrder.indexOf(root.core.activePlayerId);
        root.core.phase = root.sys.phase;
        await injectMatchState(match.matchId, stored, match.hostPage);
        await expect.poll(async () => {
            const s = await getMatchState(match.matchId, match.hostPage) as any;
            return (s.G ?? s).sys.interaction.current?.data?.sourceId;
        }).toBe('card-give-hand');
        await expect(match.hostPage.getByTestId('dice-interaction-hint')).toBeVisible();
        await waitForDiceThroneVisualIdle(match.hostPage);
        // 归档保留了已宣告技能的公开特写；沿正式“继续”关闭后再操作骰盘。
        for (const page of [match.hostPage, match.guestPage]) {
            const continueButton = page.getByRole('button', { name: '继续', exact: true });
            if (await continueButton.isVisible()) await continueButton.click();
        }
        await expect(match.hostPage.getByTestId('die-button-4')).toHaveAttribute('data-clickable', 'true');
        await match.hostPage.screenshot({ path: `${out}/01-原始重掷前态.png` });
        await match.hostPage.getByTestId('die-button-4').click();
        await expect(match.hostPage.getByTestId('dice-interaction-confirm-button')).toBeEnabled();
        await match.hostPage.screenshot({ path: `${out}/02-选择对手骰子.png` });
        await match.hostPage.getByTestId('dice-interaction-confirm-button').click();
        await expect.poll(async () => {
            const s = await getMatchState(match.matchId, match.hostPage) as any;
            const current = s.G ?? s;
            return { phase: current.sys.phase, interaction: current.sys.interaction.current?.id ?? null,
                pending: current.core.pendingAttack, frames: current.sys.resolution?.frames?.length ?? 0,
                confirmed: current.core.rollConfirmed };
        }).toEqual({ phase: 'offensiveRoll', interaction: null, pending: null, frames: 0, confirmed: false });
        await expect(match.guestPage.locator('[data-tutorial-id="dice-confirm-button"]')).toBeEnabled();
        await match.guestPage.locator('[data-tutorial-id="dice-confirm-button"]').click();
        await expect.poll(async () => {
            const s = await getMatchState(match.matchId, match.hostPage) as any;
            return (s.G ?? s).core.rollConfirmed;
        }).toBe(true);
        await waitForDiceThroneVisualIdle(match.hostPage);
        const sourceIdentity = await captureEvidenceSourceIdentity(match.hostPage, 'dicethrone');
        await match.hostPage.screenshot({ path: `${out}/03-原交互关闭可继续.png` });
        await writeFile(`${out}/行为结果.json`, JSON.stringify({
            gameId: 'dicethrone', evidenceCategory: 'independent', source: '原始选骰前态恢复；仅覆盖后续真实点击链',
            actions: ['海盗选择对手第5颗骰子', '海盗确认重掷', '炽天使重新确认骰面'],
            result: '旧攻击续接清除、重掷交互关闭、进攻阶段保留并可重新确认', errors, sourceIdentity,
        }, null, 2));
        expect(errors).toEqual([]);
    } finally {
        await cleanupDTMatch(match);
    }
});
