// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { campaignFocusFrame, readCampaignObstacles, updateCampaignLabelVisibility } from '../ui/campaignSafeArea';

afterEach(() => document.body.replaceChildren());

function add(parent: HTMLElement, name: string, rect: DOMRect) {
    const el = document.createElement('div');
    el.className = name;
    el.getBoundingClientRect = () => rect;
    parent.append(el);
    return el;
}

it('地图在裁切舞台中按真实操作栏取景，选区时再扣除左右栏', () => {
    const map = new DOMRect(-200, -100, window.innerWidth + 400, window.innerHeight + 200);
    const root = add(document.body, 'qh-campaign', map);
    add(root, 'qh-bar', new DOMRect(0, 0, window.innerWidth, 38));
    const hand = add(root, 'qh-hand', new DOMRect(280, 600, 440, 200));
    hand.textContent = '手牌';
    add(root, 'qh-wheel', new DOMRect(10, 50, 135, 135));
    add(root, 'qh-decision', new DOMRect(760, 110, 235, 340));
    const hud = readCampaignObstacles();
    expect(campaignFocusFrame(map, hud, false)).toEqual({left:200, top:138, width:window.innerWidth, height:562});
    expect(campaignFocusFrame(map, hud, true)).toEqual({left:345, top:138, width:615, height:562});
});

it('被教程遮住的普通地名让位，目标保留，教程关闭后恢复', () => {
    const root = add(document.body, 'qh-campaign', new DOMRect());
    const guide = add(document.body, '', new DOMRect(128, 45, 300, 114));
    guide.dataset.tutorialLayout = '';
    const label = add(root, 'qh-place', new DOMRect(400, 70, 90, 20));
    label.dataset.qhLabel = 'liaobei';
    updateCampaignLabelVisibility(root, new Set());
    expect(label.hasAttribute('data-hud-covered')).toBe(true);
    updateCampaignLabelVisibility(root, new Set(['liaobei']));
    expect(label.hasAttribute('data-hud-covered')).toBe(false);
    guide.remove();
    updateCampaignLabelVisibility(root, new Set());
    expect(label.hasAttribute('data-hud-covered')).toBe(false);
});
