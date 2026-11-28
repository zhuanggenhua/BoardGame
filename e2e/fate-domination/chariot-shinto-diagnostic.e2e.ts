import { expect, test } from '@playwright/test';
import { initContext } from '../helpers/common';
import { getMatchState, patchMatchState } from '../helpers/state-injection';
import { chooseFateIdentity } from './identitySelection';
import { fateMapCardHitAreasAreClear, sampleFateMapMotion } from './mapContinuityEvidence';
import type { FateDominationCore } from '../../src/games/fate-domination/domain';
import type { MatchState } from '../../src/engine/types';
import { FATE_SITUATIONS } from '../../src/games/fate-domination/data';

test.use({viewport:process.env.FATE_CHARIOT_WIDE === '1' ? {width:1600,height:900} : {width:1169,height:719}});
for (const manuallyZoom of [false,true]) test(`在线代表态：新都神威车轮目标与镜头${manuallyZoom?'保留手动调整':'自动恢复'}`,async({page,context})=>{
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
    const original=await read(),player=original.core.players['0'];
    const skill=player.skills.find(item=>item.id.startsWith('sc_iskandar_2:'))!;
    const rush=[...player.hand,...player.deck].find(card=>card.definitionId==='cardSurveil')!;
    expect(rush).toBeTruthy();
    const hand=player.hand.some(card=>card.id===rush.id)?player.hand:[...player.hand,rush];
    const deck=player.deck.filter(card=>card.id!==rush.id);
    const battlefield=structuredClone(original.core.battlefield);
    for(const place of Object.values(battlefield))place.playerIds=place.playerIds.filter(id=>id!=='0');
    const startLocation = manuallyZoom ? 'shinto' : 'miyama';
    battlefield[startLocation].playerIds.push('0');
    // 固有结界依法禁止离开，不能用它构造要求急行切换的代表态。
    const eventDeck=[...original.core.eventDeck];
    const currentEvents = structuredClone(original.core.currentEvents);
    for (const location of ['miyama', 'shinto'] as const) {
        const events = currentEvents[location];
        if (events.length < 2) {
            const extra = eventDeck.findIndex(event => event.name !== '固有结界');
            expect(extra).toBeGreaterThanOrEqual(0);
            events.push(eventDeck.splice(extra, 1)[0]);
        }
        for (let index = 0; index < events.length; index++) {
            if (events[index].name !== '固有结界') continue;
            const replacement = eventDeck.findIndex(event => event.name !== '固有结界');
            expect(replacement).toBeGreaterThanOrEqual(0);
            [events[index], eventDeck[replacement]] = [eventDeck[replacement], events[index]];
        }
        battlefield[location].eventCards = events;
    }
    const situation = FATE_SITUATIONS.find(card => card.id === 'sit1')!;
    await patchMatchState(matchId,{core:{phase:'action',currentPlayerId:'0',currentTurnIndex:original.core.turnOrder.indexOf('0'),battlefield,
        currentEvents,eventDeck,eventDeckCount:eventDeck.length,miyamaEvent:currentEvents.miyama[0],situation,
        situationDeck:original.core.situationDeck?.map(card => card.id === situation.id ? original.core.situation : card),shintoEventFaceDown:false,
        players:{'0':{...player,hand,deck,activeAttackIds:[rush.id],locationId:startLocation,deploymentSlot:null,activeSkills:[skill.id],isRevealed:true,usedAbilityIds:[],mana:8,normalAttackPlayed:true}}},
        sys:{...original.sys,turnOrder:original.core.turnOrder,currentPlayerIndex:original.core.turnOrder.indexOf('0')}},page);
    await expect.poll(async()=>(await read()).core.players['0'].locationId).toBe(startLocation);
    await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status','ready');
    await page.waitForTimeout(500);
    const cardHitAreasAreClear = (selector: string) => fateMapCardHitAreasAreClear(page.locator(selector));
    if (!manuallyZoom) {
        await page.getByRole('button', { name: '使用令咒', exact: true }).click();
        await page.getByRole('button', { name: /^令咒移动/ }).click();
        const destinations = page.locator('.fd-runtime-location[data-fate-destination]');
        console.log('移动目标命中', await destinations.evaluateAll(nodes => nodes.map(node => {
            const rect = (node.querySelector('.fd-recon-target-label') ?? node).getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return { destination: node.getAttribute('data-fate-destination'), rect: {x:rect.x,y:rect.y,width:rect.width,height:rect.height}, hit: hit?.outerHTML.slice(0,300) };
        })));
        await expect.poll(() => destinations.evaluateAll(nodes => nodes.length > 0 && nodes.every(node => {
            const bounds = (node.querySelector('.fd-recon-target-label') ?? node).getBoundingClientRect();
            return node.contains(document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2));
        }))).toBe(true);
        await expect.poll(() => cardHitAreasAreClear('button[data-fate-shinto-event]')).toBe(true);
        await page.getByRole('button', { name: '发动 神威车轮', exact: true }).hover();
        await expect(page.locator('.fd-inspection-hover')).toHaveCount(0);
        await page.screenshot({path:'temp/fate-shinto-move-and-events.png',animations:'disabled'});
        await page.getByTestId('fate-domination-location-shinto').click();
        await expect.poll(async () => (await read()).core.players['0'].locationId).toBe('shinto');
    }
    await expect.poll(() => cardHitAreasAreClear('button[data-fate-shinto-event]')).toBe(true);
    const pawn = page.getByRole('button', { name: '玩家1位于新都', exact: true });
    await expect.poll(() => pawn.evaluate(node => {
        const pawnBounds = node.getBoundingClientRect();
        return Array.from(document.querySelectorAll('.fd-runtime-hand-grid .fd-runtime-card')).every(card => {
            const bounds = card.getBoundingClientRect();
            return bounds.left >= pawnBounds.right || bounds.right <= pawnBounds.left
                || bounds.top >= pawnBounds.bottom || bounds.bottom <= pawnBounds.top;
        });
    })).toBe(true);
    const publicEvent = page.locator('button[data-fate-shinto-event]').first();
    await publicEvent.click();
    await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
    await page.getByTestId('fate-runtime-inspection').hover();
    await page.getByTestId('fate-inspection-close').click();
    if (!manuallyZoom) await page.screenshot({path:'temp/fate-shinto-clear-before-chariot.png',animations:'disabled'});
    const zoom=page.locator('.fd-runtime-camera-controls span');const initialZoom=await zoom.textContent();
    const chariot=page.getByRole('button',{name:'发动 神威车轮',exact:true});
    await sampleFateMapMotion(page,'temp/fate-chariot-focus-frames.json',async()=>{
        await chariot.click();
        await expect(page.locator('.fd-runtime-map-card-hit.is-chariot-target').first()).toBeVisible();
        await page.waitForTimeout(800);
    });
    await page.getByRole('button',{name:'发动 急行',exact:true}).click();
    await expect(page.locator('.fd-runtime-map-card-hit.is-chariot-target')).toHaveCount(0);
    await expect(page.getByTestId('fate-domination-location-recon')).toBeVisible();
    await chariot.click();
    await expect(page.locator('.fd-runtime-map-card-hit.is-chariot-target').first()).toBeVisible();
    await chariot.click();
    await expect(page.locator('.fd-runtime-map-card-hit.is-chariot-target')).toHaveCount(0);
    await expect(zoom).toHaveText(initialZoom!);
    await chariot.click();
    const target=page.locator('.fd-runtime-map-card-hit.is-chariot-target').first();await expect(target).toBeVisible();
    await expect.poll(() => cardHitAreasAreClear('.fd-runtime-map-card-hit.is-chariot-target')).toBe(true);
    await target.hover();
    const inspect=target.locator('..').getByRole('button',{name:/^放大/});await expect(inspect).toHaveCSS('opacity','1');
    await inspect.click();await expect(page.getByTestId('fate-runtime-inspection')).toBeVisible();
    await page.getByTestId('fate-runtime-inspection').hover();await page.getByTestId('fate-inspection-close').click();
    await page.screenshot({path:'temp/fate-chariot-shinto-diagnostic.png',animations:'disabled'});
    const targetZoom=await zoom.textContent();
    await sampleFateMapMotion(page,'temp/fate-chariot-selection-frames.json',async()=>{
        await target.click({timeout:6000});
        await expect(page.getByTestId('fate-chariot-choice')).toBeVisible();
        await expect.poll(() => page.getByTestId('fate-chariot-choice').evaluate(choice => {
            const power = document.querySelector('.fd-play-power');
            if (!power) return false;
            const a=choice.getBoundingClientRect(), b=power.getBoundingClientRect();
            return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
        })).toBe(true);
        await expect.poll(() => page.getByTestId('fate-chariot-choice').evaluate(choice => {
            const a=choice.getBoundingClientRect();
            return Array.from(document.querySelectorAll('[data-card-zone="active"]')).every(card=>{
                const b=card.getBoundingClientRect();
                return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
            });
        })).toBe(true);
        await expect(page.getByTestId('fate-domination-primary-action')).toHaveCount(0);
        await expect(zoom).toHaveText(targetZoom!);
        await page.waitForTimeout(800);
    });
    await page.screenshot({path:'temp/fate-chariot-offered-current.png',animations:'disabled'});
    await page.getByTestId('fate-chariot-choice').locator('.fd-chariot-card > button:first-child').first().click();
    await expect(page.getByTestId('fate-chariot-choice')).toHaveCount(0);
    const selected=(await read()).core.currentEvents!.shinto[0];
    const result=page.locator('button[data-fate-shinto-event]').first();
    await expect(result).toHaveAccessibleName(`检视${selected.name}`);
    await expect(result).toBeVisible();
    await expect.poll(() => cardHitAreasAreClear('button[data-fate-shinto-event]')).toBe(true);
    await page.screenshot({path:'temp/fate-chariot-shinto-result.png',animations:'disabled'});
    let expectedFinalZoom=initialZoom!;
    if(manuallyZoom){
        const point=await page.evaluate(()=>{
            const map=document.querySelector('.fd-runtime-map')!;
            for(let y=80;y<350;y+=20)for(let x=350;x<700;x+=20){
                const hit=document.elementFromPoint(x,y);
                if(hit && map.contains(hit) && !hit.closest('button'))return {x,y};
            }
            throw new Error('没有可用于真实滚轮缩放的地图空白位置');
        });
        await page.mouse.move(point.x,point.y);
        await page.mouse.wheel(0,400);
        await expect(zoom).not.toHaveText(targetZoom!);
        expectedFinalZoom=(await zoom.textContent())!;
    }
    await page.getByTestId('fate-domination-primary-action').click();
    await expect.poll(async()=>{const current=await read();return current.core.phase!=='action'||current.core.currentPlayerId!=='0';}).toBe(true);
    await expect(zoom).toHaveText(expectedFinalZoom);
    if (!manuallyZoom) {
        await expect.poll(() => cardHitAreasAreClear('button[data-fate-shinto-event]')).toBe(true);
        await page.screenshot({path:'temp/fate-shinto-clear-after-handoff.png',animations:'disabled'});
    }
});
