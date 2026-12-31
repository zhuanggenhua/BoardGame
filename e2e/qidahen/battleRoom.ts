import { expect, type Browser } from '@playwright/test';
import msgpackParser from 'socket.io-msgpack-parser';
import { getGameServerBaseURL, initContext, seedMatchCredentials, createGuestId, attachPageDiagnostics } from '../helpers/common';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { buildQidahenTutorialSetupData } from '../../src/games/qidahen/tutorialSetup';
import { QidahenDomain } from '../../src/games/qidahen/domain';
import { createTrackedRandom } from '../../src/engine/transport/trackedRandom';
import type { QidahenCore } from '../../src/games/qidahen/domain/types';
import type { MatchState } from '../../src/engine/types';

export async function openBattleRoom(browser: Browser,baseURL?:string,recordDir?:string,touch=false) {
    const players=await Promise.all(['0','1','2'].map(async id=>{
        const guestId=createGuestId('battle-'+id);
        const context=await browser.newContext({baseURL,hasTouch:touch,viewport:touch?{width:844,height:390}:{width:1600,height:900},recordVideo:recordDir&&id==='0'?{dir:recordDir,size:{width:1600,height:900}}:undefined});
        await initContext(context,{storageKey:guestId});
        await context.addInitScript(guest=>{
            localStorage.setItem('guest_id',guest);
            sessionStorage.setItem('guest_id',guest);
        },guestId);
        const page=await context.newPage();
        return {page,context,id,guestId,diagnostics:attachPageDiagnostics(page)};
    }));
    const host=players[0];
    const url=getGameServerBaseURL()+'/games/qidahen';
    const result=await host.page.request.post(url+'/create',{data:{
        numPlayers:3,setupData:{guestId:host.guestId,ownerKey:'guest:'+host.guestId,ownerType:'guest'},
    }});
    expect(result.ok()).toBeTruthy();
    const {matchID}=await result.json() as {matchID:string};
    let seed='';
    host.page.on('websocket',socket=>{
        if (!socket.url().includes('socket.io')) return;
        const decoder=new msgpackParser.Decoder();
        decoder.on('decoded',(packet:{nsp?:string;data?:unknown[]})=>{
            if(packet.nsp==='/game' && packet.data?.[0]==='state:sync' && packet.data[1]===matchID) {
                seed=(packet.data[4] as {seed?:string}|null)?.seed??seed;
            }
        });
        socket.on('framereceived',({payload})=>{if(!seed&&typeof payload!=='string')decoder.add(payload);});
    });
    let credentials='';
    for(const {id,context,guestId,page} of players){
        const joined=await page.request.post(url+'/'+matchID+'/'+(id==='0'?'claim-seat':'join'),{
            data:{playerID:id,playerName:'战局'+id,guestId,data:{guestId}},
        });
        expect(joined.ok()).toBeTruthy();
        const {playerCredentials}=await joined.json();
        if(id==='0')credentials=playerCredentials;
        await seedMatchCredentials(context,'qidahen',matchID,id,playerCredentials);
    }
    await Promise.all(players.map(async({page,id})=>{
        await page.goto('/play/qidahen/match/'+matchID+'?playerID='+id,{waitUntil:'domcontentloaded',timeout:100000});
        await expect(page.getByTestId('qidahen-board')).toBeVisible({timeout:90000});
    }));
    const access={playerId:'0',credentials};
    const read=async()=>await getMatchState(matchID,host.page,access) as MatchState<QidahenCore>;
    await expect.poll(()=>seed,{timeout:25000}).not.toBe('');
    const opening=QidahenDomain.setup(players.map(p=>p.id),createTrackedRandom(seed).random,buildQidahenTutorialSetupData('basic-opening')!.setupData);
    return {players,read,opening,seed,inject:async(state:MatchState<QidahenCore>,randomCursor:number)=>{
        const turnOrder=state.core.playerIds;
        const currentPlayerIndex=turnOrder.indexOf(state.core.currentPlayer);
        expect(currentPlayerIndex).toBeGreaterThanOrEqual(0);
        const sys={...state.sys,matchId:matchID,turnOrder,currentPlayerIndex};
        await injectMatchState(matchID,{...state,sys},undefined,access,{randomCursor});
    }};
}

