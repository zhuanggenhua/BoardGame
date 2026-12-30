import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertNoFatalFrontendErrors, attachPageDiagnostics, disableAudio, setChineseLocale } from '../helpers/common';
import { annualEvidence, annualSource, annualState } from './annualCampaignEvidence';
import { campaignTutorialActions } from './campaignTutorialActions';
import { beginBattleRecording } from './battleRecording';
import { readQidahenTutorialProgressStatus } from './tutorialPersistence';
import { trackQidahenBlobUrls } from './blobUrlDiagnostics';

if (process.platform === 'win32' && process.env.PW_QIDAHEN_GPU === 'true') {
    test.use({channel:'chromium',launchOptions:{args:['--enable-gpu','--use-angle=d3d11']}});
}

async function checkpoint(page:Page) {
    await expect.poll(async()=>{
        const status=await readQidahenTutorialProgressStatus(page);
        return !!status.savedCoreHash && status.savedCoreHash===status.liveCoreHash && status.savedHistoryHash===status.liveHistoryHash;
    },{timeout:60000}).toBe(true);
    return readQidahenTutorialProgressStatus(page);
}

async function magnify(page:Page,mobile:boolean,open:()=>Promise<unknown>,capture:()=>Promise<unknown>) {
    const before=await annualState(page);
    await open();
    const overlay=page.getByTestId('qidahen-card-magnify-overlay');
    await expect(overlay).toBeVisible();
    const content=page.getByTestId('qidahen-card-magnify-content');
    await expect(content).toBeVisible();
    await expect.poll(()=>content.locator('img').evaluateAll(images=>images.length>0 && images.every(img=>(img as HTMLImageElement).naturalWidth>0))).toBe(true);
    await capture();
    const close=overlay.getByRole('button',{name:/关闭/});
    if(mobile){
        await overlay.tap({position:{x:12,y:20}});
    }else{
        const rect=(await content.boundingBox())!;
        await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
        await page.mouse.move(rect.x+rect.width/2+4,rect.y+rect.height/2);
        await expect(overlay.locator('[data-close-pointer-ready=true]')).toBeVisible();
        await close.click();
    }
    await expect(overlay).toBeHidden();
    const after=await annualState(page);
    expect(after.cards).toEqual(before.cards);
    expect(after.selection).toEqual(before.selection);
    expect(after.tutorialStepId).toEqual(before.tutorialStepId);
}

for(const {name,width,height} of [{name:'desktop',width:1920,height:1080},{name:'mobile',width:915,height:412}]) {
    const mobile=name==='mobile';
    test.describe('七大恨 / tutorial / 真实连续年度流程 / '+name,()=>{
        test.use({viewport:{width,height},hasTouch:mobile,isMobile:mobile});
        test('从正式教程入口走完核心行动、年中、新年与次年训练',async({page,browser,baseURL})=>{
            test.setTimeout(1_800_000);
            page.setDefaultTimeout(30_000);
            await setChineseLocale(page);
            await disableAudio(page);
            await page.addInitScript(()=>{(window as any).__E2E_TEST_MODE__=true;});
            const diagnostics=attachPageDiagnostics(page);
            const {press,ui,click,next,step,card,option,confirm,pay,move,region}=campaignTutorialActions(page,mobile);
            const {dir,action,capture,media,complete,close}=await annualEvidence(page,name,baseURL!);
            const blobs=await trackQidahenBlobUrls(page,resolve(dir,'blob-url-diagnostics.json'));
            let alternateDrift:string[]=[];
            const state=()=>annualState(page);
            const troops=async(id:string)=>(await state()).regions[id].troops;
            const population=async(id:string)=>(await state()).regions[id].population;
            const info=async(id:string)=>{
                await step(id);await capture(id);await action(id,next);
            };
            try {
                console.info('ANNUAL_NAVIGATE',name);
                await page.goto('/play/qidahen/tutorial/basic-opening',{waitUntil:'domcontentloaded',timeout:90000});
                await info('frontier-goal');await info('frontier-target');
                await step('opening-move');await capture('opening-move');await action('免费前进一步',move);
                await capture('farm-action');
                await action('军屯',async()=>{
                    const before=await state();
                    await option('military-farm');await region('15');await confirm();
                    await expect.poll(()=>troops('city-region-15')).toBe(before.regions['city-region-15'].troops+1);
                    expect((await state()).hand).toBe(before.hand+2);
                });
                await capture('reclaim-action');await action('选择开垦',()=>option('reclaim'));
                await capture('reclaim-target');
                if(!mobile) {
                    // 另开同一真实存档，验证点兵牌也能选择地区，且分支结算不改变主局。
                    const saved=await checkpoint(page);
                    const context=await browser.newContext({viewport:{width,height},storageState:await page.context().storageState()});
                    try {
                        const branch=await context.newPage();
                        await branch.addInitScript(()=>{(window as any).__E2E_TEST_MODE__=true;});
                        const verify=await annualSource(branch,baseURL!,true);
                        await branch.goto(page.url(),{waitUntil:'domcontentloaded',timeout:90000});
                        await branch.getByRole('button',{name:'从上次继续',exact:true}).click({timeout:90000});
                        const b=campaignTutorialActions(branch,false);
                        await b.step('opening-farm-cycle');
                        expect((await checkpoint(branch)).liveCoreHash).toBe(saved.liveCoreHash);
                        const area='city-region-19-liaoxi';
                        const previous=(await annualState(branch)).regions[area].population;
                        const token=branch.locator('[data-qidahen-map-token-region="'+area+'"][data-qidahen-map-region-choice=true]').first();
                        await token.click();await expect(b.ui('turn-confirm')).toBeEnabled();await capture('callout-region-choice',branch);
                        await b.confirm();await expect.poll(async()=>(await annualState(branch)).regions[area].population).toBe(previous+1);
                        const alternate=await verify.verify();alternateDrift=alternate.drift;
                        writeFileSync(resolve(dir,'callout-branch-source-identity.json'),JSON.stringify(alternate));await verify.release();
                        expect((await checkpoint(page)).liveCoreHash).toBe(saved.liveCoreHash);
                    }finally{await context.close();}
                }
                await action('辽东开垦',async()=>{
                    const before=await population('city-region-15-liaodong');
                    await region('15-liaodong');await capture('reclaim-target-selected');await confirm();
                    await expect.poll(()=>population('city-region-15-liaodong')).toBe(before+1);
                });
                await capture('recruit-action');await action('征召军队',()=>click('action-recruit'));
                await capture('recruit-payment');
                await magnify(page,mobile,async()=>{
                    if(mobile) {
                        const rect=(await ui('hand-card-hand-3').boundingBox())!;
                        const session=await page.context().newCDPSession(page);
                        try{
                            await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+14,y:rect.y+42}]});
                            await expect(ui('card-magnify-overlay')).toBeVisible();
                            await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
                        }finally{await session.detach();}
                    }else{
                        await ui('hand-card-hand-3').hover({position:{x:26,y:122}});await capture('recruit-payment-hover');
                        await click('hand-card-magnify-hand-3');
                    }
                },()=>capture('recruit-payment-inspect'));
                await action('支付征召费用',async()=>{
                    await card('hand-3');await capture('recruit-confirm');await click('action-payment-confirm');
                });
                await capture('recruit-source');
                await action('辽北征召并收回兵牌',async()=>{
                    const before=await troops('city-region-15');
                    await region('15');await expect(ui('recruit-choice-level-2-troops')).toBeVisible();await capture('recruit-troops');
                    await click('recruit-choice-level-2-troops');
                    for(const origin of ['dongjiang','baoding','jizhen','yansui']) {
                        await click('recruit-choice-return:ming-post-sarhu-1619-'+origin+'-regular-infantry-lv1__compat__1');
                    }
                    await expect.poll(()=>troops('city-region-15')).toBe(before+6);
                });
                await action('轮盘收尾',()=>option('finish-slot'));await info('midyear');
                await step('hand-limit');await capture('hand-limit');
                await action('年中弃牌',async()=>{
                    await card('hand-1');for(let i=5;i<=9;i++)await card('deck-ming-'+i);
                    await click('resolve-hand-limit-discard');await step('battle-move');
                    expect((await state()).hand).toBe(15);
                });
                await action('推进到调度',move);await step('upgrade-card');await capture('upgrade-card');
                await action('升级军备',async()=>{
                    await card('deck-ming-4');await step('upgrade-payment');await card('deck-ming-10');await click('action-payment-confirm');
                });
                await action('支付调度费用',async()=>{await option('dispatch');await pay('deck-ming-11');});
                await step('dispatch-source');await capture('dispatch-source');
                await action('辽北出兵',async()=>{await region('15');await step('dispatch-target');});
                await capture('dispatch-target');
                await action('进攻叶赫部',async()=>{await region('7');await confirm();await step('dispatch-troops');});
                await capture('dispatch-troops');
                await action('步骑炮各一支',async()=>{
                    const roster=ui('dispatch-roster');
                    if(!mobile){
                        await option('back');await region('7');await confirm();
                        const infantry=roster.locator('[data-piece-ids]').filter({hasText:'步兵'}).first();
                        const amount=infantry.getByRole('spinbutton');
                        await amount.fill('2');await infantry.getByRole('slider').press('ArrowLeft');await expect(amount).toHaveValue('1');
                        await capture('dispatch-quantity-adjustment');await amount.fill('0');await expect(ui('turn-confirm')).toBeDisabled();
                    }
                    for(const kind of ['步兵','骑兵','炮兵']) {
                        await press(roster.locator('[data-piece-ids]').filter({hasText:kind}).getByText('+',{exact:true}).first());
                    }
                    await capture('dispatch-troops-selected');await confirm();await step('defender-response');
                });
                await info('defender-response');await step('battle-roll');await capture('tactic-card');
                await action('暗置与翻牌',async()=>{
                    await card('hand-2');await capture('tactic-card-selected');await click('confirm-tactic-card');
                    await expect(ui('resolve-pending-action-tactic-conceal')).toBeEnabled();await capture('tactic-reveal');
                    await click('resolve-pending-action-tactic-reveal');
                });
                await action('野战三兵种交战',async()=>{
                    const finish=await beginBattleRecording(page,dir);
                    await click('resolve-pending-action');
                    await expect(ui('battle-roll-sequence')).toBeVisible();
                    await expect(ui('battle-roll-context')).toHaveText('辽北 → 叶赫部');
                    await expect(ui('battle-table')).toHaveAttribute('data-table-renderer','miniatures');
                    await expect(ui('battle-roll-sequence')).toBeHidden({timeout:90000});
                    const recording=await finish();
                    for(const item of recording.pictures)media(item.id,item.path,'battle-roll',{change:'animation-phase'});
                    media('battle-real-time',recording.video,'battle-roll',{change:'animation-phase',frameCount:recording.frameCount,durationSeconds:recording.durationSeconds});
                    await step('occupy');
                });
                await capture('occupy');
                await action('检查战报并占领',async()=>{
                    const before=await state();
                    await click('review-battle');await expect(ui('post-battle-dice-summary')).toBeVisible();
                    await expect(ui('post-battle-dice-summary')).not.toContainText('未掷骰');await capture('occupy-report');
                    await click('review-battle');expect((await state()).regions).toEqual(before.regions);
                    await click('post-battle-mode-occupy');
                    await press(ui('post-battle-choice-list').getByRole('button').first());await click('post-battle-confirm');
                    await step('battle-finish');expect((await state()).regions['city-region-7'].controller).toBe('ming');
                });
                await capture('battle-finish');await action('战后收尾',()=>option('finish-slot'));
                await step('diplomacy-move');await action('前进到外交',move);
                await action('外交',async()=>{
                    await option('diplomacy');await expect(ui('diplomacy-target-city-region-2')).toBeEnabled();
                    await capture('diplomacy-target');await click('diplomacy-target-city-region-2');await confirm();
                    await capture('diplomacy-finish');await option('finish-diplomacy');
                });
                await capture('hire-action');
                await action('大同增援',async()=>{
                    const before=await troops('city-region-1');
                    await option('hire');await pay('deck-ming-12');await capture('hire-target');
                    await region('1');await confirm();await expect.poll(()=>troops('city-region-1')).toBe(before+2);
                });
                await action('保留手牌',async()=>{
                    await option('finish-slot');await capture('save-hand');await option('skip-hand');
                });
                await info('new-year');await step('maintain-shanhai');await capture('maintain-shanhai');
                await action('维护山海关',async()=>{
                    await option('maintain');await pay('deck-ming-13');await pay('deck-ming-14');
                });
                for(const id of ['jinzhou','ningyuan','inner-wall','outer-wall']) {
                    await step('abandon-'+id);await capture('abandon-'+id);await action('放弃维护 '+id,()=>option('abandon'));
                }
                const upkeep=new Set<string>();
                const cities:Record<string,string>={'city-region-1':'datong','city-region-7':'yehe','city-region-18':'pyongyang'};
                const payments=Array.from({length:8},(_,i)=>'deck-ming-'+(i+15)).concat(['korea-1','korea-2','korea-3']);
                for(const payment of payments) {
                    await expect(ui('hand-card-'+payment)).toBeEnabled({timeout:60000});
                    await expect.poll(async()=>(await state()).tutorialStepId).toMatch(/^season-upkeep-player-/);
                    const before=await state();
                    const id=before.focus!.replace('qidahen-map-region-focus-','');
                    const label=cities[id] && !upkeep.has(id)?'upkeep-'+cities[id]:null;
                    upkeep.add(id);
                    if(label)await capture(label);
                    await action('耗损 '+id+' '+payment,async()=>{
                        await card(payment);
                        if(label)await capture(label+'-selected');
                        if(label==='upkeep-yehe'){
                            const selected=()=>page.locator('[data-qidahen-hand-card-selected=true]').evaluateAll(els=>els.map(el=>el.getAttribute('data-testid')));
                            const current=await selected();
                            const scroll=async(direction:string)=>{
                                const control=ui('hand-scroll-'+direction);
                                for(let i=0;i<16&&await control.isVisible()&&await control.isEnabled();i++){
                                    const pos=await ui('hand-zone').evaluate(el=>el.scrollLeft);
                                    await press(control);await expect.poll(()=>ui('hand-zone').evaluate(el=>el.scrollLeft)).not.toBe(pos);
                                }
                            };
                            await scroll('right');
                            await expect(ui('hand-row').locator('[data-testid^="qidahen-hand-card-shell-"]').last()).toBeInViewport();
                            await capture('hand-scroll-end');expect(await selected()).toEqual(current);
                            await scroll('left');expect(await selected()).toEqual(current);
                            expect((await state()).cards).toEqual(before.cards);
                        }
                        await confirm();
                        await expect.poll(async()=>(await state()).cards).not.toContain(payment);
                        const after=await state();
                        expect(after.hand).toBe(before.hand-1);expect(after.regions[id].troops).toBe(before.regions[id].troops);
                    });
                }
                for(const id of ['xian-xing','city-region-18','city-region-29'])expect(upkeep.has(id),'朝鲜驻军 '+id).toBe(true);
                await step('claim-year');await capture('claim-year');
                await action('领取纪年卡',async()=>{
                    const handSize=await ui('hand-row').locator('[data-testid^="qidahen-hand-card-shell-"]').count();
                    const cost=Math.ceil(handSize/2);
                    await expect(ui('turn-option-claim')).toContainText('弃'+cost+'张手牌');
                    await option('claim');
                    for(let i=0;i<cost;i++){
                        await press(ui('hand-row').locator('[data-testid^="qidahen-hand-card-shell-"]').nth(i).locator('button').first());
                        await confirm();
                    }
                    await step('new-order');expect((await state()).claimed).toEqual([1301]);
                });
                await info('new-order');await step('year-character');await capture('year-character');
                await magnify(page,mobile,()=>click('turn-inspect-ming-yang-gao'),async()=>{
                    await expect.poll(()=>ui('high-resolution-card').locator('img').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBe(487);
                    await capture('year-character-inspect');
                });
                await action('任命杨镐',()=>option('ming-yang-gao'));
                await step('training-move');expect((await state()).year).toBe(1);
                await action('次年行动',move);await capture('training-action');
                await action('支付训练费用',async()=>{
                    await option('recruit-train');
                    await press(ui('hand-row').locator('[data-testid^="qidahen-hand-card-shell-"]').first().locator('button').first());
                    await click('wheel-recruit-train-payment-confirm');
                });
                await step('training-practice');await capture('training-kind');
                const recommended='[data-qidahen-tutorial-recommended=true][data-qidahen-map-piece-id]';
                for(let i=0;i<3;i++){
                    await action('训练 '+(i+1),async()=>{
                        await click('wheel-recruit-train-choice-action%3Atrain');
                        const unit=page.locator(recommended);
                        await expect(unit).toBeVisible();
                        await capture(['training-target','training-second-target','training-third-target'][i]);
                        const id=(await unit.getAttribute('data-qidahen-map-piece-id'))!;
                        const before=await state();await press(unit);
                        await expect.poll(async()=>(await state()).levels[id]).toBe(before.levels[id]+1);
                        expect((await state()).hand).toBe(before.hand);
                    });
                }
                await action('选择征兵',()=>click('wheel-recruit-train-choice-action%3Arecruit'));
                await capture('training-recruit-target');
                const saved=await checkpoint(page);
                await page.reload({waitUntil:'domcontentloaded'});
                await press(page.getByRole('button',{name:'从上次继续',exact:true}));await step('training-practice');
                const restored=await checkpoint(page);
                expect(restored.liveCoreHash).toBe(saved.liveCoreHash);expect(restored.liveHistoryHash).toBe(saved.liveHistoryHash);
                expect(restored.randomPolicy).toBe(saved.randomPolicy);expect(restored.randomCursor).toBe(saved.randomCursor);
                writeFileSync(resolve(dir,'late-progress.json'),JSON.stringify({status:'PASS',before:saved,after:restored}));
                await action('征兵并撤回原兵牌',async()=>{
                    const dest=process.env.QIDAHEN_ALT_TRAIN_REGION??'city-region-15-liaodong';
                    const before=await troops(dest);
                    await region(dest.replace(/^city-region-/,''));await click('wheel-recruit-train-choice-kind%3Ainfantry');
                    await expect(page.locator(recommended)).toBeVisible();await capture('replace-recruit');await press(page.locator(recommended));
                    const expanded=ui('army-region-magnify');
                    await expect(expanded.or(ui('wheel-recruit-train-choice-finish'))).toBeVisible();
                    if(await expanded.isVisible())await press(expanded.locator(recommended));
                    await expect.poll(()=>troops(dest)).toBe(before+1);
                    const after=await state();expect(after.practice?.actionsCompleted).toBe(4);expect(after.built).toBe(1);
                });
                await capture('training-finish');
                await action('结束训练',async()=>{
                    await click('wheel-recruit-train-choice-finish');await option('finish-slot');await option('skip-hand');
                });
                await info('finish');await expect(page.locator('[data-tutorial-step]')).toHaveCount(0);
                const final=await state();
                expect(final.active).toBe(false);expect(final.year).toBe(1);expect(final.claimed).toEqual([1301]);
                expect(final.regions['city-region-7'].controller).toBe('ming');
                expect(final.levels['ming-post-sarhu-1619-liaobei-regular-artillery-lv1__compat__1']).toBe(2);
                await action('继续本局',async()=>{
                    await move();await expect(ui('turn-option-finish-slot')).toBeEnabled();expect((await state()).active).toBe(false);
                });
                await capture('post-tutorial-continue');await assertNoFatalFrontendErrors([{label:name,diagnostics}]);
                expect(alternateDrift,'辽西开垦分支与当前工作树一致').toEqual([]);
                await complete();
            }catch(error){
                console.log('ANNUAL_FAILURE',String(error).slice(0,800));
                throw error;
            }finally{
                blobs();await close();
            }
        });
    });
}
