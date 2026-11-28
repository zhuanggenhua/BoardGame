import {expect,test} from '@playwright/test';
import {getGameServerBaseURL,initContext} from '../helpers/common';
import {getMatchState} from '../helpers/state-injection';
import {chooseFateIdentity} from './identitySelection';
import type {FateDominationCore} from '../../src/games/fate-domination/domain';
import type {MatchState} from '../../src/engine/types';
import {GameTransportClient} from '../../src/engine/transport/client';

test.use({viewport:{width:1169,height:719}});
test('真实在线开局：调查目标、查看手牌并放回牌库顶',async({page,context})=>{
    const frames:string[]=[];
    page.on('websocket',socket=>socket.on('framereceived',frame=>{
        frames.push(typeof frame.payload==='string'?frame.payload:frame.payload.toString('utf8'));
    }));
    test.setTimeout(120000);await initContext(context);await page.goto('/');
    await page.locator('[data-game-id="fate-domination"] .platform-game-open').first().click();
    await page.getByTestId('game-details-open-create-room').first().click();
    const room=page.getByTestId('create-room-modal').last();await room.getByRole('button',{name:'3人',exact:true}).click();
    await room.getByRole('button',{name:/^加入 AI/}).click();await room.getByTestId('create-room-confirm-button').click();
    await page.waitForURL(/\/play\/fate-domination\/match\/[^/?]+\?playerID=0/);
    const matchId=decodeURIComponent(new URL(page.url()).pathname.split('/').at(-1)!);
    const read=async()=>await getMatchState(matchId,page) as MatchState<FateDominationCore>;
    await chooseFateIdentity(page,'master','m_waver');await chooseFateIdentity(page,'servant','servant-rider');
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async()=>(await read()).core.phase).toBe('outpost');
    const before=await read();
    await page.getByRole('button',{name:/抽牌堆/}).click();
    await expect(page.getByText(`抽牌堆剩余 ${before.core.players['0'].deck.length} 张`)).toBeVisible();
    await page.getByRole('button',{name:/抽牌堆/}).click();
    await expect.poll(()=>frames.some(frame=>frame.includes(before.core.players['0'].hand[0].id))).toBe(true);
    if(frames.some(frame=>frame.includes(before.core.players['0'].deck[0].id))){
        const paths:string[]=[];const visit=(value:unknown,path:string)=>{
            if(value===before.core.players['0'].deck[0].id){paths.push(path);return;}
            if(value && typeof value==='object')for(const [key,item] of Object.entries(value))visit(item,`${path}.${key}`);
        };
        for(const frame of frames){try{const start=frame.indexOf('[');if(start>=0)visit(JSON.parse(frame.slice(start)),'frame');}catch{/* binary framing is not JSON */}}
        console.log('[Fate privacy] 未抽牌出现的位置',paths.slice(0,10));
    }
    expect(frames.some(frame=>frame.includes(before.core.players['0'].deck[0].id)),'本人尚未抽到的牌不能出现在客户端网络数据').toBe(false);
    const credentials=await page.evaluate(id=>JSON.parse(localStorage.getItem(`match_creds_${id}`)!).credentials as string,matchId);
    let synced=false,seedDisclosed=false;
    const secondClient=new GameTransportClient({server:getGameServerBaseURL(),matchID:matchId,playerID:'0',credentials,onStateUpdate:(_state,_players,_meta,randomMeta)=>{if(!synced){synced=true;seedDisclosed=Boolean(randomMeta?.seed);}}});
    try {
        secondClient.connect();await expect.poll(()=>synced,{timeout:15000}).toBe(true);
        expect(seedDisclosed,'在线同步不能发送可复原暗置牌序的随机种子').toBe(false);
        let batchResult:unknown,batchError:string|undefined;
        expect(secondClient.sendBatch('fate-privacy-check',[{type:'INSPECT_CARD',payload:{cardId:before.core.players['0'].hand[0].id}}],value=>{batchResult=value;},error=>{batchError=error;})).toBe(true);
        await expect.poll(()=>Boolean(batchResult||batchError),{timeout:15000}).toBe(true);
        expect(batchError).toBeUndefined();
        expect(JSON.stringify(batchResult).includes(before.core.players['0'].deck[0].id),'批量确认不能泄漏本人牌库').toBe(false);
        expect(JSON.stringify(batchResult).includes(before.core.players['1'].hand[0].id),'批量确认不能泄漏对手手牌').toBe(false);
    }
    finally {secondClient.disconnect();}
    await page.getByRole('button',{name:'发动调查',exact:true}).click();
    const target=page.locator('[data-tutorial-id="fate-player-1"] .fd-runtime-avatar');
    await expect(target).toHaveClass(/is-investigation-target/);
    expect((await read()).core.players['1'].hand).toEqual(before.core.players['1'].hand);
    await page.screenshot({path:'temp/fate-investigation-target.png',animations:'disabled'});
    await target.click();const choice=page.getByTestId('fate-investigation-choice');await expect(choice).toBeVisible();
    await expect(choice).toContainText('AI 2 号位的牌库顶');
    await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
    const data=(await read()).sys.interaction.current!.data as {fateContext:{offered:Array<{id:string}>}};
    expect(data.fateContext.offered).toHaveLength(before.core.players['1'].hand.length);
    await page.screenshot({path:'temp/fate-investigation-choice.png',animations:'disabled'});
    const first=choice.locator('.fd-investigation-card > button:first-child').first();await first.hover();
    const magnify=first.locator('..').getByRole('button',{name:/^放大/});await magnify.click();
    await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
    expect((await read()).core.players['1'].hand).toEqual(before.core.players['1'].hand);
    await page.getByTestId('fate-runtime-inspection').hover();await page.getByTestId('fate-inspection-close').click();
    await first.click();
    await expect.poll(async()=>(await read()).core.players['1'].deck[0]?.id).toBe(data.fateContext.offered[0].id);
    const after=await read();expect(after.core.players['0'].investigationBlockedRound).toBe(before.core.round+1);
    expect(after.core.players['1'].hand).toHaveLength(before.core.players['1'].hand.length-1);
    await page.screenshot({path:'temp/fate-investigation-result.png',animations:'disabled'});
});
