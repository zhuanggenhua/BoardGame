import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { getEvidenceScreenshotPath } from '../framework/evidenceScreenshots';
import { setChineseLocale, disableAudio, disableTutorial, attachPageDiagnostics, assertNoFatalFrontendErrors } from '../helpers/common';
import type { MatchState } from '../../src/engine/types';
import type { QidahenCore } from '../../src/games/qidahen/domain/types';
import { createInitialCore } from '../../src/games/qidahen/domain/initialCoreSetup';
import { syncQidahenRuntimeInteractionState } from '../../src/games/qidahen/domain/runtimeInteractions';
import { openBattleRoom } from './battleRoom';
type State = MatchState<QidahenCore>;
test('七大恨 · 三个剧本逐席核对等待、选卡与开局放行',async ({browser, baseURL}, info)=>{
    test.setTimeout(160000);
    const room = await openBattleRoom(browser, baseURL);
    try {
    const page = room.players[0].page;
    const set = async (state: State) => room.inject(syncQidahenRuntimeInteractionState(state), 0);
    await setChineseLocale(page);
    await disableAudio(page);
    await disableTutorial(page);
    const diagnostics = attachPageDiagnostics(page);
    await page.addInitScript(()=>{ (window as any).__E2E_TEST_MODE__ = true; });
    await page.setViewportSize({width:1920,height:1080});
    const ui = (id:string)=>page.getByTestId('qidahen-'+id);
    await expect(ui('board')).toBeVisible({timeout:40000});
    await page.waitForFunction(()=>(window as any).__BG_TEST_HARNESS__?.state?.isRegistered?.());
    const base = {...await room.read(), core: room.opening};
    for(const id of ['post-sarhu-1619','shanhaiguan-1622','dingmao-rebellion-1627'] as const){
        const initial=createInitialCore(['0','1','2'],id);
        for(const faction of initial.currentFactionOrder){
            const core=structuredClone(initial);
            const other=Object.values(core.factions).find(f=>f.playerId==='0')!;
            [other.playerId, core.factions[faction].playerId]=[core.factions[faction].playerId,other.playerId];
            await set({...base,core});
            const own=[...core.pendingScenarioCharacterChoices,...core.pendingScenarioArmamentChoices].filter(g=>g.factionId===faction);
            const panel=ui('inmatch-setup-overlay');
            await expect(panel).toHaveAttribute('data-phase',own.length?'choosing':'waiting');
            await expect(ui('static-map-scene')).toBeVisible();
            await expect(ui('action-wheel')).toHaveCount(0);
            await expect(ui('hand-row')).toHaveCount(0);
            await expect(panel.locator('[data-qidahen-inline-choice]')).toHaveCount(own.length);
            await expect(panel).not.toContainText('前置项');
            await expect(panel).not.toContainText('局内开局设置');
            if(!own.length) {
                await expect(panel.locator('button')).toHaveCount(0);
                await expect(ui('inmatch-setup-waiting')).toContainText('后金');
                await expect(ui('inmatch-setup-title')).toContainText(core.factions[faction].name);
            }
            for (const group of own){
                const kind='characterIds' in group?'character':'armament';
                const row=ui('inmatch-setup-'+kind+'-'+group.id);
                const buttons=row.locator('[data-testid*="-option-"]');
                await buttons.first().click();
                await expect(buttons.first()).toHaveAttribute('aria-pressed','true');
                await buttons.last().click();
                await expect(buttons.first()).toHaveAttribute('aria-pressed','false');
                await expect(buttons.last()).toHaveAttribute('aria-pressed','true');
            }
            for(const button of await panel.locator('button[data-testid]').all()) await expect(button).toBeInViewport({ratio:.98});
            await page.mouse.move(10,10);
            await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).filter(i=>i.src).map(i=>i.decode()));});
            const path=getEvidenceScreenshotPath(info, '开局-'+id+'-'+core.factions[faction].name,{requireChineseName:true,format:'png'});
            mkdirSync(dirname(path),{recursive:true});
            await page.screenshot({path,animations:'disabled'});
        }
    }
    await set(base);
    await expect(ui('inmatch-setup-overlay')).toHaveCount(0);
    await expect(ui('action-wheel')).toBeVisible();
    await assertNoFatalFrontendErrors([{label:'开局逐席',diagnostics}]);
    } finally {
        await Promise.allSettled(room.players.map(player => player.context.close()));
    }
});

test('七大恨 · 各席从本方看向前线，右拖反向旋转并复位', async ({ browser, baseURL }) => {
    test.setTimeout(180000);
    const room = await openBattleRoom(browser, baseURL);
    try {
        const state = syncQidahenRuntimeInteractionState({ ...await room.read(), core: room.opening });
        await room.inject(state, 0);
        for (const [faction, home] of [['ming', 0], ['mongol', -3 * Math.PI / 4], ['jin', 3 * Math.PI / 4]] as const) {
            const { page } = room.players.find(p => p.id === state.core.factions[faction].playerId)!;
            await page.bringToFront();
            const field = page.getByTestId('qidahen-campaign-relief');
            await expect(field).toBeVisible();
            await expect(field).toHaveAttribute('data-yaw', String(home));
            const { width, height } = page.viewportSize()!;
            await page.mouse.move(width * .45, height * .55);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(width * .55, height * .55, { steps: 8 });
            await page.mouse.up({ button: 'right' });
            await expect.poll(async () => Number(await field.getAttribute('data-yaw'))).toBeLessThan(home - .1);
            await page.getByTestId('qidahen-map-zoom-reset').click();
            await expect(field).toHaveAttribute('data-yaw', String(home));
        }
    } finally {
        await Promise.allSettled(room.players.map(player => player.context.close()));
    }
});
