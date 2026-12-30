import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { QidahenCore } from '../../src/games/qidahen/domain/types';
import { QIDAHEN_ANNUAL_TUTORIAL } from '../../src/games/qidahen/annualTutorial';
import { annualEvidenceRoot } from './annualEvidenceRoot';
import { captureEvidenceSourceIdentity, startSourceSession } from '../framework/sourceIdentity';

const source = 'e2e/qidahen/qidahen-annual-tutorial.e2e.ts';
const capturePath = 'docs/games/qidahen/records/qidahen-annual-required-ui-states.json';
const checksum = (path:string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const contract = JSON.parse(readFileSync(capturePath,'utf8')) as {requiredStates:{chainId:string;uiStateId:string;viewport:string}[]};
const run = process.env.QIDAHEN_ANNUAL_RUN_ID ?? new Date().toISOString().replace(/[:.]/g,'-');

export async function annualSource(page:Page,frontend:string,branch=false) {
    // 使用托管 Vite 会话的真实响应快照，避免在 Playwright worker 里再启动一个 Vite 服务。
    const release=await startSourceSession(page.context(),frontend);
    const testFiles=[source,
        'e2e/qidahen/annualCampaignEvidence.ts','e2e/qidahen/campaignTutorialActions.ts','e2e/framework/sourceIdentity.ts',
        'e2e/qidahen/battleRecording.ts','e2e/qidahen/battleFramePixels.ts','e2e/qidahen/battleCaptureDiagnostics.ts',
        'e2e/qidahen/tutorialPersistence.ts','e2e/helpers/common.ts',
    ].map(path=>({path,hash:checksum(path)}));
    const required=[
        'src/games/qidahen/ui/printedProvinces.ts','src/games/qidahen/data/runtime-region-mask-regions.json',
        'src/games/qidahen/data/printed-map-occlusions.json','src/games/qidahen/qidahen-board.css', 'src/games/qidahen/campaign-ui.css','src/games/qidahen/map-cartography.css',
        'src/games/qidahen/annualTutorial.ts','src/games/qidahen/annualFarmTutorial.ts',
        'src/games/qidahen/annualHandActionTutorial.ts','src/games/qidahen/annualDiplomacyTutorial.ts',
        'src/games/qidahen/annualDispatchTutorial.ts','src/games/qidahen/annualSeasonTutorial.ts',
        'src/games/qidahen/annualBranchTutorial.ts','src/games/qidahen/Board.tsx',
        'src/engine/systems/TutorialSystem.ts','src/contexts/TutorialContext.tsx','public/locales/zh-CN/game-qidahen.json',
        ...branch ? [] : ['public/assets/i18n/zh-CN/qidahen/cards/inspect/compressed/ming-4.webp'],
    ];
    const verify=async()=>{
        const result=await captureEvidenceSourceIdentity(page,'qidahen');
        const served=result.frontendSourceIdentity.files as {path:string;hash:string}[];
        const files=served.map(file=>({path:file.path.replaceAll('\\','/'),hash:file.hash}));
        const unmapped=required.filter(path=>!files.some(file=>file.path.endsWith('/'+path)));
        expect(unmapped,'本局没有收到必要素材或源码').toEqual([]);
        const drift=required.filter(path=>checksum(path)!==files.find(file=>file.path.endsWith('/'+path))!.hash);
        if(!branch)expect(drift,'本局素材、教程或版图与工作树不一致，需要重跑').toEqual([]);
        expect(testFiles.filter(file=>file.hash!==checksum(file.path)),'验收脚本在本次运行期间改变').toEqual([]);
        return {...result,drift,status:'COMPLETE',method:'managed-browser-response-snapshot',files:[...files,...testFiles],unmapped};
    };
    return {verify,release};
}

// 不把浏览器里数十 MB 的历史和整棵棋局跨进程序列化。只读取行为断言真正使用的字段。
export const annualState = (page:Page) => page.evaluate(() => {
    type Live = { core:QidahenCore; sys:{tutorial:{active:boolean;step?:{id:string;highlightTarget?:string;allowedTargets?:string[]}}} };
    const {core,sys} = (window as unknown as {__BG_TEST_HARNESS__:{state:{get():Live}}}).__BG_TEST_HARNESS__.state.get();
    return {
        tutorialStepId:sys.tutorial.step?.id, active:sys.tutorial.active, focus:sys.tutorial.step?.highlightTarget,
        targets:sys.tutorial.step?.allowedTargets, phase:core.turnPhase, playerId:core.currentPlayer, wheel:core.actionWheelPosition,
        year:core.currentYearIndex, hand:core.factions.ming.handCount, cards:core.handCards.filter(c=>c.faction==='ming').map(c=>c.id),
        selection:core.selectedPaymentCardIds, claimed:core.chronology.claimedCardIds.ming, built:core.chronology.yearStats.ming.builtTroops,
        practice:core.wheelRecruitTrainProgress, regions:Object.fromEntries(core.regions.map(r=>[r.id,{controller:r.controller,troops:r.troops,population:r.population}])),
        levels:Object.fromEntries(core.pieces.map(p=>[p.id,p.level])), visible:document.body.innerText,
    };
});

export async function annualEvidence(page:Page,viewport:string,frontend:string) {
    const dir=resolve(annualEvidenceRoot('test-results/evidence-screenshots/_shared/qidahen-连续年度教程/'+run),viewport);
    mkdirSync(dir,{recursive:true});
    const identity=await annualSource(page,frontend);
    const session=await page.context().newCDPSession(page);
    await session.send('Performance.enable');
    const trace={gameId:'qidahen', evidenceCategory:'tutorial', sourceRun:run,status:'RUNNING', steps:[] as object[],uiStates:[] as {id:string;viewport:string}[],
        chainId:'qidahen-annual-'+viewport,sourceRevision:'annual-revision-'+QIDAHEN_ANNUAL_TUTORIAL.revision,browserContextId:run+':'+viewport,
        sourceIdentity:{} as object,captureContract:{path:capturePath,sha256:checksum(capturePath)},outcome:'',outcomeDetails:{} as object};
    const write=()=>writeFileSync(resolve(dir,'behavior-trace.json'),JSON.stringify(trace));
    let previous=-1;
    const performanceSamples:object[]=[];
    const media=(id:string,path:string,stepId:string,metadata:object={})=>{
        const item={id,path,stepId:stepId+'#'+(trace.steps.length+1),tutorialStepId:stepId,change:'panel',viewport,sha256:checksum(path),...metadata};
        trace.uiStates.push(item);
    };
    const capture=async(id:string,target=page)=>{
        console.info('ANNUAL_CAPTURE',id);
        const stepId=(await annualState(target)).tutorialStepId ?? 'post-tutorial-continue';
        await target.evaluate(async()=>{
            await document.fonts.ready;
            const images=[...document.images].filter(img=>{
                const b=img.getBoundingClientRect();
                return b.width && b.height && b.bottom>0 && b.right>0 && b.left<innerWidth && b.top<innerHeight && img.checkVisibility();
            });
            await Promise.all([...new Map(images.map(img=>[img.currentSrc||img.src,img])).values()].map(img=>img.decode()));
            await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
        });
        const path=resolve(dir,String(trace.uiStates.length).padStart(2,'0')+'-'+id+'.png');
        await target.screenshot({path,timeout:30000});
        media(id,path,stepId,target===page?{}:{provenance:'natural-checkpoint-independent-context'});
    };
    const action=async(label:string,perform:()=>Promise<unknown>)=>{
        const before=await annualState(page);
        const id=before.tutorialStepId??'post-tutorial-continue';
        const index=id==='post-tutorial-continue'?QIDAHEN_ANNUAL_TUTORIAL.steps.length:QIDAHEN_ANNUAL_TUTORIAL.steps.findIndex(s=>s.id===id);
        expect(index,'教程节点按清单顺序推进 '+id).toBeGreaterThanOrEqual(Math.max(0,previous));
        previous=index;
        console.info('ANNUAL_STEP',id,label);
        await perform();
        const beforeSerialized=JSON.stringify(before);
        await expect.poll(async()=>JSON.stringify(await annualState(page)),{message:'提交后没有可见或权威结果 '+label,timeout:30000}).not.toEqual(beforeSerialized);
        const after=await annualState(page);
        const metrics=await session.send('Performance.getMetrics');
        performanceSamples.push({step:id,at:Date.now(),metrics:Object.fromEntries(metrics.metrics.map(m=>[m.name,m.value]))});
        trace.steps.push({id:id+'#'+(trace.steps.length+1),tutorialStepId:id,action:label,
            before:{visible:{text:before.visible},authoritative:before},after:{visible:{text:after.visible},authoritative:after},
            assertions:[{name:'player-action-changed-board-or-prompt',actual:JSON.stringify(after)!==beforeSerialized,expected:true}]});
        write();
    };
    const complete=async()=>{
        trace.sourceIdentity=await identity.verify();
        for(const state of contract.requiredStates.filter(s=>s.chainId===trace.chainId)) {
            expect(trace.uiStates.some(item=>item.id===state.uiStateId && item.viewport===state.viewport),'未采集 '+state.uiStateId).toBe(true);
        }
        expect(checksum(capturePath)).toBe(trace.captureContract.sha256);
        const final=await annualState(page);
        trace.outcome='完成年度教程并在同局接受下一次轮盘输入';
        trace.outcomeDetails={tutorialActive:final.active,year:final.year,claimed:final.claimed,nextInputAccepted:true};
        trace.status='PASS';
    };
    const close=async()=>{
        if(trace.status!=='PASS')trace.status='FAIL';
        write();writeFileSync(resolve(dir,'browser-performance.json'),JSON.stringify(performanceSamples));
        await session.detach();await identity.release();
    };
    return {dir,action,media,capture,complete,close};
}
