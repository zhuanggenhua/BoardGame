import {test,expect} from '@playwright/test';
import {join} from 'node:path';
import {openBattleRoom} from './battleRoom';
import {buildQidahenActionWindowEntryState} from '../../src/games/qidahen/domain/actionWindowEntryState';
import {reduceQidahenTurnResolutionFact as apply} from '../../src/games/qidahen/domain/turnResolutionFacts';
import {getQidahenDispatchDraftTargets} from '../../src/games/qidahen/domain/wheelDispatchDraft';
import {beginQidahenWheelRecruitTrain,getQidahenWheelRecruitTrainChoices,resolveQidahenWheelRecruitTrainChoice as choose} from '../../src/games/qidahen/domain/wheelRecruitTrain';

if(process.platform==='win32')test.use({launchOptions:{args:['--enable-gpu','--use-angle=d3d11']}});
test('三席同步 · 暗棋调动、军屯、训练与暂停',async({browser,baseURL},info)=>{
    test.setTimeout(180000);
    const dir=process.env.CODEX_ARTIFACT_DIR??info.outputDir;
    console.log('media',dir);
    const {players,read,opening,inject}=await openBattleRoom(browser,baseURL,dir);
    try{
        const page=players[0].page;
        const actor='jin';
        expect(opening.factions[actor].playerId).not.toBe('0');
        let core={...opening,...buildQidahenActionWindowEntryState(actor,{selectedRegionId:opening.selectedRegionId}),currentPlayer:opening.factions[actor].playerId};
        const base=await read();
        const send=()=>inject({...base,core},0);
        const map=page.getByTestId('qidahen-campaign-relief');
        const watch=page.getByTestId('qidahen-watch');
        const shot=(name:string)=>page.screenshot({path:join(dir,name+'.jpg'),quality:92});
        await send();
        await expect(map).toHaveAttribute('data-rendered','true',{timeout:40000});
        await expect(page.getByTestId('qidahen-hand-zone')).toBeVisible();
        await expect(watch).toHaveCount(0);
        const hand=page.getByTestId('qidahen-hand-zone');
        const checkHand=async()=>{
            await expect(hand).toHaveCSS('overflow-y','hidden');
            await expect.poll(()=>hand.evaluate(el=>[el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth])).toEqual([0,0]);
        };
        await checkHand();
        const observe=async(kind:string)=>{
            await send();
            await expect(map).toHaveAttribute('data-order',kind,{timeout:10000});
            const pose=()=>map.getAttribute('data-pose');
            const a=await pose();
            await expect.poll(async()=>{const value=await pose();return !!value && value!==a;},{intervals:[80]}).toBe(true);
            await checkHand();
            if(kind==='turn'){
                await page.waitForTimeout(280);
                await watch.getByRole('button',{name:'暂停'}).click();
                await expect(watch).toHaveAttribute('data-speed','0');
                await page.waitForTimeout(150);
                const frozen=await pose();
                await shot(kind);
                await page.waitForTimeout(400);
                expect(await pose()).toBe(frozen);
                await watch.getByRole('button',{name:'继续'}).click();
            }else{
                await page.waitForTimeout(205);
                await shot(kind);
            }
            await expect(watch).toHaveCount(0,{timeout:12000});
            await expect(map).not.toHaveAttribute('data-order',kind);
            await shot(kind+'-done');
        };
        const move=core.pieces.flatMap(p=>p.faction===actor?getQidahenDispatchDraftTargets(core,actor,p.regionId,[p.id])
            .filter(t=>t.friendly).map(t=>({sourceRegionId:p.regionId,pieceIds:[p.id],regionId:t.regionId})):[])[0];
        expect(move).toBeTruthy();
        core=apply(core,{type:'TURN_RESOLUTION_APPLIED',timestamp:1001,payload:{frameId:'1',factionId:actor,fromStep:'dispatch-order',fact:{kind:'dispatch',...move}}});
        await observe('march');
        core=apply(core,{type:'TURN_RESOLUTION_APPLIED',timestamp:1002,payload:{frameId:'2',factionId:actor,fromStep:'farm-target',fact:{kind:'military-farm',regionId:move.regionId}}});
        await observe('raise');
        const select=choose(beginQidahenWheelRecruitTrain(core,'wheel',1003,true),'action:train',1004);
        const target=getQidahenWheelRecruitTrainChoices(select).find(t=>t.kind==='training-target');
        expect(target).toBeTruthy();
        core=choose(select,target!.id,1005);
        await observe('turn');
        const removed=core.pieces.find(p=>p.faction===actor&&p.regionId===move.regionId)!;
        core=apply(core,{type:'TURN_RESOLUTION_APPLIED',timestamp:1006,payload:{frameId:'3',factionId:actor,fromStep:'upkeep',
            fact:{kind:'upkeep',cardIds:[],removedPieceIds:[removed.id],task:{regionId:move.regionId,factionId:actor,location:'field',required:1,reason:'troops'}}}});
        await observe('remove');
        await page.setViewportSize({width:915,height:412});
        await checkHand();
        await shot('narrow');
    }finally{await Promise.all(players.map(p=>p.context.close()));}
});
