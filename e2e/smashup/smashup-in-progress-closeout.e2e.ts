import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { test, expect } from '../framework';
import type { Browser } from '@playwright/test';
import { setChineseLocale } from '../helpers/common';
import { completeFactionSelection } from '../helpers/smashup';
import { getMatchState, injectMatchState } from '../helpers/state-injection';
import { setupTwoPlayerMatch, cleanupTwoPlayerMatch, waitForHandArea } from './smashup-helpers';
import type { MatchState } from '../../src/engine/types';
import type { SmashUpCore } from '../../src/games/smashup/domain/types';

const captureDirectory = process.env.SMASHUP_CLOSEOUT_CAPTURE_DIR
    ?? resolve('temp', 'smashup-closeout-staging', process.env.PW_E2E_SESSION_ID ?? String(process.pid));
mkdirSync(captureDirectory, {recursive:true});
const capturePath = (name: string) => resolve(captureDirectory, name);

// 正式双席房间，代表态仅建立操作前位置，不替代任何待验证玩家动作。
async function room(browser: Browser, baseURL: string) {
    const match = await setupTwoPlayerMatch(browser, baseURL, {skipImageGate:true,factionSelectionTimeout:60000});
    if (!match) throw new Error('双席在线房间创建失败');
    const {hostPage,guestPage,matchId} = match;
    hostPage.setDefaultTimeout(15000);
    guestPage.setDefaultTimeout(15000);
    await setChineseLocale(hostPage.context());
    await setChineseLocale(guestPage.context());
    await Promise.all([hostPage.reload(),guestPage.reload()]);
    await completeFactionSelection(hostPage,guestPage,['aliens','dinosaurs'],['wizards','ninjas']);
    await Promise.all([waitForHandArea(hostPage),waitForHandArea(guestPage)]);
    const read = async () => await getMatchState(matchId,hostPage) as MatchState<SmashUpCore>;
    // 随机起手可能没有随从；先通过真实按钮处理正常开局询问，再建立代表态。
    for (let round=0;round<2;round++) {
        const prompt=(await read()).sys.interaction?.current;
        if ((prompt?.data as {sourceId?:string}|undefined)?.sourceId!=='starting_hand_mulligan') break;
        const actor=prompt!.playerId==='0'?hostPage:guestPage;
        await actor.locator('[data-option-id="keep"]:visible').click();
        await expect.poll(async()=>(await read()).sys.interaction?.current?.id).not.toBe(prompt!.id);
    }
    const state = structuredClone(await read());
    Object.assign(state.core,{currentPlayerIndex:0,turnOrder:['0','1'],activePlayerId:'0',phase:'playCards'});
    Object.assign(state.sys,{currentPlayerIndex:0,turnOrder:['0','1'],phase:'playCards'});
    for (const id of ['0','1']) Object.assign(state.core.players[id],{
        hand:[],deck:[],discard:[],actionsPlayed:0,actionLimit:1,minionsPlayed:0,minionLimit:1,
        actionCardsPlayedThisTurn:0,extraCardsPlayedThisTurn:0,
    });
    state.core.players['0'].factions=['adolescent_epic_geckos','diy_killers'];
    state.core.bases=[{defId:'base_the_factory',minions:[],ongoingActions:[]}];
    return {...match,read,state,inject:()=>injectMatchState(matchId,state,hostPage)};
}
const card=(uid:string,defId:string,type:'action'|'minion'='minion')=>({uid,defId,type,owner:'0'});
const monet={uid:'monet',defId:'geckos_monet',owner:'0',controller:'0',basePower:4,powerCounters:0,powerModifier:0,tempPowerModifier:0,talentUsed:false,attachedActions:[]};

test('在线代表态：点击莫奈替代行动抓牌，额度耗尽后入口关闭',async({browser},info)=>{
    test.setTimeout(150000);
    const m=await room(browser,info.project.use.baseURL as string);
    try {
        m.state.core.bases[0].minions=[monet];
        m.state.core.players['0'].deck=[card('draw','geckos_june')];
        await m.inject();
        const minion=m.hostPage.locator('[data-minion-uid="monet"]').first();
        const drawn=m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="draw"]');
        await expect(minion).toBeVisible();
        await expect(drawn).toHaveCount(0);
        await m.hostPage.screenshot({path:capturePath('莫奈-可发动.png')});
        await minion.click({position:{x:20,y:50}});
        await expect(drawn).toBeVisible();
        await expect.poll(async()=>{
            const s=await m.read();return [s.core.players['0'].actionsPlayed,s.core.players['0'].actionCardsPlayedThisTurn,s.core.bases[0].minions[0].uid];
        }).toEqual([1,1,'monet']);
        await expect(m.hostPage.getByTestId('prompt-overlay')).toHaveCount(0);
        await m.hostPage.screenshot({path:capturePath('莫奈-抓牌后.png')});
        await drawn.hover();
        await m.hostPage.getByTestId('su-hand-card-inspect-draw').click();
        await expect(m.hostPage.getByTestId('su-card-magnify-content')).toBeVisible();
        const atlasImage=m.hostPage.getByTestId('su-card-magnify-content').locator('img[data-card-atlas-img="true"]').first();
        await expect(atlasImage).toBeVisible();
        await atlasImage.evaluate(image=>(image as HTMLImageElement).decode());
        const atlasUrl=await atlasImage.evaluate(image=>(image as HTMLImageElement).currentSrc);
        expect(atlasUrl, '正式检视应消费当前神龟图集').toContain('half_the_battle_geckos');
        const asset = await m.hostPage.request.get(atlasUrl!);
        expect(asset.ok()).toBe(true);
        const bytes = await asset.body();
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const expected = readFileSync('public/assets/i18n/zh-CN/smashup/cards/compressed/half_the_battle_geckos.webp');
        expect(sha256).toBe(createHash('sha256').update(expected).digest('hex'));
        writeFileSync(capturePath('图集实际请求.json'), JSON.stringify({url:atlasUrl,bytes:bytes.length,sha256},null,2));
        await m.hostPage.screenshot({path:capturePath('爱普莉尔-修正规则牌面.png')});
    }finally{await cleanupTwoPlayerMatch(m);}
});

test('在线代表态：莫奈替代即时额外行动，取回的附着牌保留在手中',async({browser},info)=>{
    test.setTimeout(150000);
    const m=await room(browser,info.project.use.baseURL as string);
    try {
        m.state.core.bases[0].minions=[monet];
        Object.assign(m.state.core.players['0'],{
            hand:[card('over','diy_killers_is_it_over','action')],
            discard:[card('machete','diy_killers_machete','action')],deck:[card('draw','geckos_june')],
        });
        await m.inject();
        const source=m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="over"]');
        await expect(source).toBeVisible();await source.click();await source.click();
        // 候选的真实卡面自身是共享选择控件。
        await m.hostPage.locator('[data-discard-view-panel] [data-card-uid="machete"]').first().click();
        const replacement=m.hostPage.locator('[data-option-id="replace-action-monet"]:visible');
        await expect(replacement).toBeVisible();
        await m.hostPage.screenshot({path:capturePath('莫奈-即时行动替代选择.png')});
        await replacement.click();
        await expect(m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="draw"]')).toBeVisible();
        await expect(m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="machete"]')).toBeVisible();
        await expect(replacement).toHaveCount(0);
        await expect.poll(async()=>{const s=await m.read();return[s.core.players['0'].actionsPlayed,s.core.players['0'].actionLimit,s.core.players['0'].actionCardsPlayedThisTurn];}).toEqual([1,1,2]);
    }finally{await cleanupTwoPlayerMatch(m);}
});

test('在线代表态：起源故事公开揭示非目标牌，合格牌入手且其他牌洗回',async({browser},info)=>{
    test.setTimeout(150000);
    const m=await room(browser,info.project.use.baseURL as string);
    try{
        Object.assign(m.state.core.players['0'],{hand:[card('origin','diy_killers_origin_story','action')],
            deck:[card('skip','diy_killers_machete','action'),card('target','diy_killers_jason'),card('tail','geckos_june')]});
        await m.inject();
        const source=m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="origin"]');
        await expect(source).toBeVisible();await source.click();await source.click();
        const reveal=m.hostPage.getByTestId('reveal-overlay');
        await expect(reveal).toBeVisible();
        await expect(reveal.getByTestId('reveal-card')).toHaveCount(2);
        await expect(m.guestPage.getByTestId('reveal-overlay')).toBeVisible();
        await m.hostPage.screenshot({path:capturePath('起源故事-公开揭示.png')});
        await m.hostPage.getByTestId('reveal-dismiss-btn').click();
        await expect(m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="target"]')).toBeVisible();
        await expect.poll(async()=>{
            const p=(await m.read()).core.players['0'];return{deck:p.deck.map(c=>c.uid).sort(),hand:p.hand.map(c=>c.uid),limit:p.actionLimit};
        }).toEqual({deck:['skip','tail'],hand:['target'],limit:2});
    }finally{await cleanupTwoPlayerMatch(m);}
});

test('在线代表态：沉默小丑从手牌打出后立即借打行动并收口',async({browser},info)=>{
    test.setTimeout(150000);
    const m=await room(browser,info.project.use.baseURL as string);
    try{
        m.state.core.players['0'].factions=['diy_clowns','aliens'];
        Object.assign(m.state.core.players['0'],{hand:[card('silent','diy_clowns_silent_clown')],
            discard:[card('scarf','diy_clowns_colorful_scarf','action')],deck:[card('draw','diy_clowns_mrs_clown')]});
        await m.inject();
        await m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="silent"]').click();
        await m.hostPage.locator('[data-base-index="0"]').first().click({position:{x:30,y:70}});
        const option=m.hostPage.locator('[data-discard-view-panel] [data-card-uid="scarf"]').first();
        await expect(option).toBeVisible();
        await m.hostPage.screenshot({path:capturePath('沉默小丑-打出后选择.png')});
        await option.click();
        await expect(m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="draw"]')).toBeVisible();
        await m.hostPage.getByRole('button',{name:'跳过',exact:true}).click();
        await expect(option).toHaveCount(0);
        await expect.poll(async()=>{const s=await m.read();return{inPlay:s.core.bases[0].minions.some(c=>c.uid==='silent'),actionCount:s.core.players['0'].actionCardsPlayedThisTurn};}).toEqual({inPlay:true,actionCount:1});
    }finally{await cleanupTwoPlayerMatch(m);}
});

test('在线代表态：小丑女先决定是否搜索，再弃掉所选行动并洗切剩余牌',async({browser},info)=>{
    test.setTimeout(150000);
    const m=await room(browser,info.project.use.baseURL as string);
    try{
        m.state.core.players['0'].factions=['diy_clowns','aliens'];
        Object.assign(m.state.core.players['0'],{hand:[card('girl','diy_clowns_clown_girl')],
            deck:[card('scarf','diy_clowns_colorful_scarf','action'),card('tail','diy_clowns_mrs_clown')]});
        await m.inject();
        await m.hostPage.getByTestId('su-hand-area').locator('[data-card-uid="girl"]').click();
        await m.hostPage.locator('[data-base-index="0"]').first().click({position:{x:30,y:70}});
        const search=m.hostPage.locator('[data-option-id="search"]:visible');
        await expect(search).toBeVisible();
        await m.hostPage.screenshot({path:capturePath('小丑女-搜索前决定.png')});
        await search.click();
        const panel=m.hostPage.getByTestId('prompt-card-grid');
        await expect(panel).toBeVisible();
        await expect(panel.locator('[data-option-id="card-0"]')).toBeVisible();
        await m.hostPage.screenshot({path:capturePath('小丑女-牌库选择.png')});
        await panel.locator('[data-option-id="card-0"]').click();
        await expect(panel).toHaveCount(0);
        await expect.poll(async()=>{
            const s=await m.read();return{deck:s.core.players['0'].deck.map(c=>c.uid).sort(),
                discard:s.core.players['0'].discard.map(c=>c.uid),prompt:s.sys.interaction?.current?.id??null};
        }).toEqual({deck:['tail'],discard:['scarf'],prompt:null});
    }finally{await cleanupTwoPlayerMatch(m);}
});
