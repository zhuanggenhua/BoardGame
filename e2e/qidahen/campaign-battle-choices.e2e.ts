import {test,expect,type Page} from '@playwright/test';
import {attachPageDiagnostics,assertNoFatalFrontendErrors,disableAudio,setChineseLocale} from '../helpers/common';
import {campaignTutorialActions,playToTacticReveal} from './campaignTutorialActions';
import type { QidahenCore } from '../../src/games/qidahen/domain/types';

test.use({viewport:{width:1600,height:900},launchOptions:{args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]}});
const read = (page:Page) => page.evaluate(()=>{
    const game = (window as any).__BG_TEST_HARNESS__.state.get();
    const core = game.core as QidahenCore;
    const region = core.regions.find(r=>r.id==='city-region-7')!;
    return {owner:region.controller,pop:region.population,step:game.sys.tutorial.step?.id,
        discard:core.handLimitDiscardSelection?.candidateCardIds,hand:core.factions.ming.handCount};
});
const setup = async (page:Page) => {
    page.setDefaultTimeout(45000);
    await setChineseLocale(page); await disableAudio(page);
    await page.addInitScript(()=>{(window as any).__E2E_TEST_MODE__=true;});
    return attachPageDiagnostics(page);
};

// 从同一份实战存档复盘不同决策，不注入棋局或掷骰结果。
test('叶赫 · 暗置不翻、撤军与两种劫掠',async ({page,browser},info)=>{
    test.setTimeout(720000);
    const diagnostics = await setup(page);
    await playToTacticReveal(page,false,async name=>{
        if(name.startsWith('04')) await page.screenshot({path:info.outputPath('sealed.jpg')});
    });
    const saved = await page.context().storageState();
    const url=page.url();
    const variants = [
        ['conceal','withdraw','withdraw:city-region-15'],
        ['reveal','occupy','occupy-plunder-defender-1'],
        ['reveal','occupy','occupy-plunder-1'],
    ] as const;
    for (const [reveal,mode,id] of variants) await test.step(id, async()=>{
        const resumed = id===variants[0][2] ? page : await browser.newPage({storageState:saved,viewport:{width:1600,height:900}});
        const log = resumed===page ? diagnostics : await setup(resumed);
        const {click,ui,step,card,option} = campaignTutorialActions(resumed,false);
        const shot=async(name:string)=>resumed.screenshot({path:info.outputPath(id.replace(':','-')+'-'+name+'.jpg')});
        try {
            if (resumed!==page) {
                await resumed.goto(url,{waitUntil:'domcontentloaded'});
                await resumed.getByRole('button',{name:'从上次继续',exact:true}).click();
            }
            await click('resolve-pending-action-tactic-'+reveal);
            await click('resolve-pending-action');
            for (const phase of ['artillery','cavalry','infantry']) await click('battle-lesson-'+phase);
            await step('occupy');
            const before=await read(resumed);
            await click('post-battle-mode-'+mode);
            await click('post-battle-choice-'+id);
            await expect(ui('post-battle-choice-'+id)).toHaveAttribute('aria-pressed','true');
            await shot('decision');
            await click('post-battle-confirm');
            await expect(ui('post-battle-confirm')).toBeHidden();
            if(id==='occupy-plunder-1'){
                const pair=(await read(resumed)).discard;
                expect(pair).toHaveLength(2);
                await expect(resumed.getByTestId('tutorial-overlay-content')).toContainText('每对牌留一张');
                await shot('pair');
                await card(pair![1]);
                await click('resolve-hand-limit-discard');
            }
            await step('battle-finish');
            if (mode==='withdraw') await expect(resumed.getByTestId('tutorial-overlay-content')).toContainText('未取得控制权');
            const after=await read(resumed);
            expect(after.owner).toBe(mode==='withdraw'?before.owner:'ming');
            expect(after.pop).toBe(before.pop-(mode==='withdraw'?0:1));
            expect(after.discard).toBeUndefined();
            if(mode==='occupy') expect(after.hand).toBe(before.hand+1);
            await shot('result');
            await option('finish-slot');
            await step('diplomacy-move');
            assertNoFatalFrontendErrors([{label:id,diagnostics:log}]);
        } catch(error) {
            console.log(id,await read(resumed),await resumed.locator('button:visible').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-testid')).filter(id=>id?.includes('post-battle')||id?.includes('resolve-'))));
            await shot('error'); throw error;
        } finally { if(resumed!==page) await resumed.close(); }
    });
});
