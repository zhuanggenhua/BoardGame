// e2e-harness-boundary: representative-state
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { test, expect } from '../framework';
import { cleanupDTMatch, closeDebugPanelIfOpen, readyAndStartGame, selectCharacter, setupOnlineMatch, waitForGameBoard } from '../helpers/dicethrone';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { readPrivateFeedbackReplaysViaMongoSsh } from '../../.spec/skills/feedback-closeout/scripts/lib/private-replay-diagnostic.mjs';
import { waitForDiceThroneVisualIdle } from './bonus-dice-flow';
import { captureEvidenceSourceIdentity } from '../framework/sourceIdentity';

for (const count of [5, 1]) test(`防御代表态：选${count}骰后${count === 5 ? '完成' : '原确认'}可提交`, async ({ browser }, info) => {
    test.setTimeout(180000);
    const match = await setupOnlineMatch(browser, info.project.use.baseURL as string, { characterSelectionTimeout: 90000 });
    if (!match) throw new Error('房间创建失败');
    const errors: string[] = [];
    match.hostPage.on('pageerror', () => errors.push('pageerror'));
    const out = join(process.env.PW_TASK_ARTIFACT_DIR ?? info.outputDir, 'dice-done', info.testId);
    await mkdir(out, { recursive: true });
    try {
        await match.hostPage.setViewportSize({ width: 1920, height: 959 });
        await selectCharacter(match.hostPage, 'moon_elf');
        await selectCharacter(match.guestPage, 'paladin');
        await readyAndStartGame(match.hostPage, match.guestPage);
        await Promise.all([waitForGameBoard(match.hostPage), waitForGameBoard(match.guestPage)]);
        await Promise.all([closeDebugPanelIfOpen(match.hostPage), closeDebugPanelIfOpen(match.guestPage)]);

        const entry = readPrivateFeedbackReplaysViaMongoSsh(['6b35c12a74bd3b9b4b19b402']).get('6b35c12a74bd3b9b4b19b402');
        if (!entry?.privateReplay) throw new Error('原始现场回放读取失败');
        const replay = JSON.parse(gunzipSync(Buffer.from(entry.privateReplay, 'base64')).toString('utf8'));
        const stored = await getMatchState(match.matchId, match.hostPage) as any;
        const root = stored.G ?? stored;
        root.core = replay.state.core;
        root.sys = { ...replay.state.sys, undo: root.sys.undo, matchId: root.sys.matchId,
                eventStream: root.sys.eventStream };
        root.sys.turnOrder = Object.keys(root.core.players);
        root.sys.currentPlayerIndex = root.sys.turnOrder.indexOf(root.core.activePlayerId);
        root.core.phase = root.sys.phase;
        await injectMatchState(match.matchId, stored, match.hostPage);
        const page = match.hostPage;
        const capture = (file: string) => page.screenshot({
            path: join(out, file),
            mask: [page.getByTestId('hand-area')],
        });
        const readGame = async () => {
            const current = await getMatchState(match.matchId, page) as any;
            return current.G ?? current;
        };
        await expect.poll(async () => {
            const s = await readGame();
            return [s.sys.phase,s.sys.interaction.current?.data?.sourceId,s.sys.interaction.current?.playerId,s.core.rollDiceCount];
        }).toEqual(['defensiveRoll','card-just-this','0',5]);
        const hint=page.getByTestId('dice-interaction-hint');
        await expect(hint).toBeVisible();
        await waitForDiceThroneVisualIdle(page);
        for(const p of [page,match.guestPage]){
            const button=p.getByRole('button',{name:/^(继续|开始防御)$/});
            if(await button.isVisible())await button.click();
        }
        const defense = page.getByRole('button', {name: '开始防御',exact:true});
        if(await defense.isVisible())await defense.click();
        await expect(defense).toBeHidden();
        const tray=page.getByTestId('dicethrone-2d-dice-tray');
        const active=await readGame();
        const start=active.sys.eventStream.entries.at(-1)?.id ?? -1;
        await expect(tray.getByTestId('die-button-0')).toHaveAttribute('data-clickable','true');
        await capture('01-before.png');
        for(let i=0;i<count;i++){
            const die=tray.getByTestId('die-button-'+i);
            await die.click();
            await expect(die).toHaveAttribute('data-selected','true');
            if(i===0) await expect(hint).not.toHaveText('完成');
        }
        if (count === 5) {
            await expect(hint).toHaveText('完成');
            await expect(hint).toHaveRole('button');
        } else {
            await expect(hint).not.toHaveRole('button');
        }
        await expect(page.getByTestId('dice-interaction-confirm-button')).toBeEnabled();
        await capture('02-done.png');
        const submit = count === 5 ? hint : page.getByTestId('dice-interaction-confirm-button');
        // 骰盘与原确认都必须在玩家视口内，不依靠自动滚动或强制点击。
        await expect(submit).toBeInViewport({ ratio: 1 });
        if (count === 5) await expect(submit).toBeEnabled();
        const target=await submit.evaluate(el=>{
            const b=el.getBoundingClientRect();
            const x=b.left+b.width/2,y=b.top+b.height/2;
            const hit=document.elementFromPoint(x,y);
            return {x,y,inside:el.contains(hit),hit:hit?.closest('[data-testid]')?.getAttribute('data-testid')};
        });
        console.log('feedback-hit',target);
        await page.mouse.click(target.x,target.y);
        await capture('03-click.png');
        const result=async()=>{
            const s=await readGame();
            const events=s.sys.eventStream.entries.filter((e:any)=>e.id>start).map((e:any)=>e.event);
            return {active:Boolean(s.sys.interaction.current),
                    rerolls:events.filter((e:any)=>e.type==='DIE_REROLLED').map((e:any)=>e.payload.dieId).sort(),
                    played:s.core.players['0'].discard.some((card:any)=>card.id==='card-just-this'),
                    abilities:events.filter((e:any)=>e.type==='ABILITY_ACTIVATED').length};
        };
        console.log('feedback-result',await result(),'overlay',await page.getByTestId('board-magnify-overlay').count(),out);
        expect(target.inside).toBe(true);
        const expected = {active:false,rerolls:Array.from({length:count},(_,i)=>i),played:true,abilities:0};
        await expect.poll(result).toEqual(expected);
        await expect(hint).toBeHidden();
        await expect(page.getByTestId('board-magnify-overlay')).toHaveCount(0);
        await waitForDiceThroneVisualIdle(page);
        expect(await result()).toEqual(expected);
        await expect(page.getByTestId('board-magnify-overlay')).toHaveCount(0);
        await capture('04-after.png');
        const sourceIdentity=await captureEvidenceSourceIdentity(page,'dicethrone');
        await writeFile(out+'/result.json',JSON.stringify({gameId:'dicethrone',evidenceCategory:'independent',
            chainId: info.testId, viewport: page.viewportSize(),
            action: count === 5 ? '选择五颗骰子并点击完成' : '选择一颗骰子并点击原确认',
            target, result:await result(),errors,sourceIdentity},null,2));
        expect(errors).toEqual([]);
    } finally {
        await cleanupDTMatch(match);
    }
});
