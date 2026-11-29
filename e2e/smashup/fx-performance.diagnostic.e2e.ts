import { test, expect } from '../framework';
import { mkdir, writeFile } from 'node:fs/promises';

test('真实出牌触发特效帧采样', async ({ page, game }) => {
    test.setTimeout(120000);
    await page.goto('http://localhost:7474/play/smashup');
    await page.waitForFunction(() => (window as any).__BG_TEST_HARNESS__?.state?.isRegistered());
    await game.setupScene({ gameId:'smashup', player0:{ factions:['pirates','ninjas'], hand:[{uid:'weak-hand-1',defId:'pirate_first_mate',type:'minion',owner:'0'}] }, player1:{ factions:['tricksters','aliens'], hand:[] }, bases:[{defId:'base_tortuga',minions:[{uid:'lep-1',defId:'trickster_leprechaun',owner:'1',controller:'1',basePower:5}]}], currentPlayer:'0', phase:'playCards' });
    await writeFile('C:/Users/zhuagenbao/AppData/Local/Temp/smashup-fx-synthetic-state.json', JSON.stringify(await page.evaluate(() => (window as any).__BG_TEST_HARNESS__.state.get())));
    if (process.env.SMASHUP_FX_SETUP_ONLY === '1') return;
    await page.waitForTimeout(3000);
    const client=await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate',{rate:4});
    await client.send('Tracing.start',{categories:'devtools.timeline,v8',transferMode:'ReturnAsStream'});
    await page.evaluate(()=>{ const f:Array<{t:number;gap:number}>=[]; (window as any).__fxFrames=f; (window as any).__fxSeen=false; (window as any).__fxStart=0; new MutationObserver(records=>{for(const record of records)for(const n of record.addedNodes)if(n instanceof Element && (n.matches('[data-testid^="smashup-triggered-fx-"]') || n.querySelector('[data-testid^="smashup-triggered-fx-"]'))) {if (!(window as any).__fxSeen) (window as any).__fxStart=performance.now(); (window as any).__fxSeen=true;}}).observe(document.body,{childList:true,subtree:true}); let last=0; const tick=(t:number)=>{if(last)f.push({t,gap:t-last});last=t;requestAnimationFrame(tick)}; requestAnimationFrame(tick); });
    await page.locator('[data-card-uid="weak-hand-1"]').click();
    await page.getByTestId('base-zone-0').click();
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => (window as any).__fxSeen)).toBe(true);
    const done=new Promise<any>(resolve=>client.once('Tracing.tracingComplete',resolve)); await client.send('Tracing.end'); const {stream}=await done; let trace=''; for(;;){const chunk=await client.send('IO.read',{handle:stream});trace+=chunk.data;if(chunk.eof)break;} await client.send('IO.close',{handle:stream});
    const { frames,start }=await page.evaluate(()=>({frames:(window as any).__fxFrames as Array<{t:number;gap:number}>,start:(window as any).__fxStart as number}));
    await mkdir('temp/smashup-performance',{recursive:true}); await writeFile('temp/smashup-performance/fx-trace.json',trace); await writeFile('temp/smashup-performance/fx-frames.json',JSON.stringify({frames,start}));
    const active=frames.filter(x=>x.t>=start&&x.t<start+1800); console.log('FX_FRAMES',JSON.stringify({n:active.length,max:Math.max(...active.map(x=>x.gap)),over33:active.filter(x=>x.gap>33).length}));
});
