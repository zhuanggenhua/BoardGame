import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getQidahenPrintedLevel } from '../domain/troopCompat';
import { sculptArmy } from '../ui/armySculpture';
import { cameraPan, campaignTerrain, initialOrbit, projectGround, pickGround, PAD } from '../ui/campaignTerrain';
import { campaignLayout, deployCampaignModels, panCampaignLayout } from '../ui/campaignLayout';
import { Texture } from 'three';
import { createInitialCore } from '../domain/initialCoreSetup';
import { drawQidahenKoreaCards } from '../domain/koreaCardState';
import { discardQidahenHandCards } from '../domain/handCardState';
import { createCampaignGround, createCampaignLandmarks } from '../ui/campaignRelief';
import { QidahenKoreaZone } from '../ui/QidahenTopBar';
import { QIDAHEN_MAP_HEIGHT, QIDAHEN_MAP_WIDTH } from '../ui/mapRegions';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'zh-CN' }, t: (key: string) => key }) }));
afterEach(cleanup);

describe('七大恨立体战局', () => {
    it('全图先读地区，拉近或执行命令再展开人口与控制标记', () => {
        const core = createInitialCore(['0', '1', '2']);
        const renderMap = (zoom: number, view: 'terrain' | 'control', ids: string[] = []) => {
            const lens = { x: 640, y: 450, width: QIDAHEN_MAP_WIDTH / zoom, height: 710 / zoom, ...initialOrbit };
            const sites = [
                { regionId: 'song-jin', point: { x: 863, y: 523 }, anchor: { x: 863, y: 523 }, callout: false },
            ];
            return campaignLayout(lens, core.mapTokens, sites, null, view, new Set(ids));
        };
        const overview = renderMap(1.01, 'terrain');
        const names = overview.labels.map((l) => l.name);
        expect(names.length).toBeGreaterThan(0);
        expect(overview.tokens.filter((t) => t.type === 'control')).toHaveLength(0);
        expect(overview.populations).toHaveLength(0);
        expect(overview.tokens.filter((t) => t.type === 'army')).toHaveLength(
            core.mapTokens.filter((t) => t.type === 'army').length,
        );
        const middle = renderMap(1.45, 'terrain');
        expect(middle.labels.length).toBeGreaterThan(names.length);
        expect(middle.labels.length).toBeLessThan(39);
        const tactical = renderMap(2.3, 'terrain');
        expect(tactical.labels).toHaveLength(39);
        const far = renderMap(1.01, 'control');
        expect(far.labels.map(l=>l.name)).toEqual(names);
        expect(far.labels.some(l=>l.role==='city')).toBe(false);
        const political = renderMap(1.48, 'control');
        expect(political.labels).toHaveLength(39);
        expect(political.labels.filter((l) => l.role === 'land')).toHaveLength(32);
        expect(political.labels.filter((l) => l.role === 'point')).toHaveLength(3);
        expect(
            political.labels
                .filter((l) => l.role === 'city')
                .map((l) => l.name)
                .sort(),
        ).toEqual(['锦州', '山海关', '宁远', '皮岛'].sort());
        expect(Math.max(...political.labels.filter((l) => l.role === 'city').map((l) => l.font))).toBeLessThan(
            Math.min(...political.labels.filter((l) => l.role === 'land').map((l) => l.font)),
        );
        expect(political.tokens.filter((t) => t.type === 'control')).toHaveLength(0);
        expect(political.populations).toHaveLength(0);
        expect(tactical.tokens.filter(t=>t.type==='control')).toHaveLength(0);
        const close = renderMap(3, 'terrain');
        expect(close.tokens).toHaveLength(core.mapTokens.length);
        expect(close.populations).toHaveLength(1);
        const target = renderMap(1.01, 'terrain', ['song-jin']);
        expect(target.labels.find((l) => l.name === '皮岛')?.active).toBe(true);
        expect(target.populations[0].regionId).toBe('song-jin');
        for (const screen of [overview, middle, political, tactical, target]) {
            screen.labels.forEach((a, i) => {
                const conflict = screen.labels
                    .slice(i + 1)
                    .find(
                        (b) => Math.abs(a.y - b.y) < (a.h + b.h) / 2 && a.left < b.left + b.w && b.left < a.left + a.w,
                    );
                expect(conflict, a.name).toBeUndefined();
            });
        }
    });

    it('转向后平移沿用原布局，与逐个正投影的兵棋和标签保持一致', () => {
        const core = createInitialCore(['0', '1', '2']);
        const origin = {
            x: QIDAHEN_MAP_WIDTH / 2,
            y: QIDAHEN_MAP_HEIGHT / 2,
            width: 850,
            height: 480,
            yaw: -Math.PI / 6,
            tilt: 0.85,
        };
        const camera = { ...origin, x: 730, y: 380 };
        const layout = (lens: typeof origin) => campaignLayout(lens, core.mapTokens, [], null, 'control', new Set());
        const translated = panCampaignLayout(layout(origin), camera);
        const direct = layout(camera);
        for (const key of ['tokens', 'labels'] as const)
            direct[key].forEach((item, i) => {
                const current = translated[key][i];
                expect(current.id).toBe(item.id);
                expect(current.x).toBeCloseTo(item.x, 5);
                expect(current.y).toBeCloseTo(item.y, 5);
            });
    });

    it('内外长城过河时两侧缓降到水面，城道下不会出现垂直断崖', () => {
        const { altitude } = campaignTerrain();
        for (const [x, y, dx, dy] of [
            [177, 640, 0.8, -0.5],
            [202, 611, 1, 0],
        ]) {
            const section = Array.from({ length: 73 }, (_, i) => altitude(x + (i - 36) * dx, y + (i - 36) * dy));
            expect(Math.min(...section)).toBe(0);
            expect(section[0]).toBeGreaterThan(8);
            expect(section[72]).toBeGreaterThan(8);
            const step = section.slice(1).map((h, i) => Math.abs(h - section[i]));
            expect(Math.max(...step)).toBeLessThan(2);
        }
    });

    it('兵堆能从纸面引线回到本区时移除引线，既不放到海里，也不改动规则坐标', () => {
        const source = {
            id: 'guard',
            type: 'army' as const,
            location: 'field' as const,
            faction: 'ming' as const,
            regionId: 'city-region-28',
            x: 814 / QIDAHEN_MAP_WIDTH,
            y: 650 / QIDAHEN_MAP_HEIGHT,
        };
        const anchor = { x: 504, y: 621 };
        const choices = [{ x: 814, y: 650 }, anchor, { x: 548, y: 644 }, { x: 462, y: 607 }];
        const site = new Map([[source.regionId, { anchor, clearance: 22, candidates: choices }]]);
        const calls = [{ tokenId: 'guard', anchor }];
        const result = deployCampaignModels([source], site, new Set(), calls, null);
        expect(result.placed.has(source.id)).toBe(true);
        const x = result.tokens[0].x * QIDAHEN_MAP_WIDTH,
            y = result.tokens[0].y * QIDAHEN_MAP_HEIGHT;
        expect(campaignTerrain().altitude(x, y)).toBeGreaterThan(0);
        expect(Math.hypot(x - anchor.x, y - anchor.y)).toBeGreaterThan(28);
        expect(source.x * QIDAHEN_MAP_WIDTH).toBeCloseTo(814);
        expect(deployCampaignModels([source], site, new Set(['guard']), calls, null).placed.size).toBe(0);
    });

    it('四种军棋共用 TTS 方块轮廓，几何、法线、纹理坐标和厚度完整', () => {
        const sizes = new Set<number>();
        for (const kind of ['infantry', 'cavalry', 'artillery', 'standard'] as const) {
            const figure = sculptArmy(kind, 'ming');
            try {
                const n = figure.getAttribute('position').count;
                sizes.add(n);
                for (const key of ['position', 'normal', 'color', 'uv']) {
                    const data = figure.getAttribute(key);
                    expect(data.count).toBe(n);
                    expect(data.array.every(Number.isFinite)).toBe(true);
                }
                expect(figure.index?.array.every((i) => i < n)).toBe(true);
                figure.computeBoundingBox();
                const {min,max} = figure.boundingBox!;
                expect(max.x-min.x).toBeCloseTo(2);
                expect(max.y-min.y).toBeCloseTo(2);
                expect(max.z-min.z).toBeCloseTo(.5);
                expect(max.z+min.z).toBeCloseTo(0);
            } finally {
                figure.dispose();
            }
        }
        expect(sizes.size).toBe(1);
    });

    it('兵模转向不改变原印刷方向对应的等级，缺失等级时不补造', () => {
        expect([90, 0, 270, 180, undefined].map(getQidahenPrintedLevel)).toEqual([1, 2, 3, 4, undefined]);
    });

    it('山系覆盖全境，地形向规则边界外延伸，旋转时仍能看见远山', () => {
        const map = new Texture();
        const ground = createCampaignGround(map);
        try {
            ground.geometry.computeBoundingBox();
            const bounds = ground.geometry.boundingBox!;
            expect(bounds.max.x - bounds.min.x).toBeGreaterThanOrEqual(QIDAHEN_MAP_WIDTH + 2 * PAD);
            expect(bounds.max.y - bounds.min.y).toBeGreaterThanOrEqual(QIDAHEN_MAP_HEIGHT + 2 * PAD);
            expect(bounds.max.z - bounds.min.z).toBeGreaterThan(80);
            expect(ground.geometry.getAttribute('position').count).toBeGreaterThan(200000);
            expect(campaignTerrain().altitude(814, 650)).toBe(0);
            // 蓟镇南岸的可点陆地，以及海湾和登莱之间的航道。
            expect(campaignTerrain().altitude(616, 607)).toBeGreaterThan(0);
            expect(campaignTerrain().altitude(617, 646)).toBe(0);
            expect(campaignTerrain().altitude(849, 273)).toBe(0);
            expect(campaignTerrain().altitude(447.5, 427.5)).toBeGreaterThan(80);
            expect(campaignTerrain().altitude(863, 523)).toBeGreaterThan(0);
            expect(campaignTerrain().wood.some((w) => w > 0.75)).toBe(true);
        } finally {
            ground.geometry.dispose();
            ground.material.dispose();
            map.dispose();
        }
    });

    it('旋转后拾取仍命中视线上的地表，前山遮挡时选取更高的可见点', () => {
        for (const tilt of [0.32, initialOrbit.tilt, 1.04])
            for (const yaw of [-Math.PI / 6, 0, 1.4, Math.PI]) {
                const lens = { x: 682, y: 480, width: 814, height: 458, yaw, tilt };
                for (const point of [
                    { x: 199, y: 204 },
                    { x: 810, y: 650 },
                    { x: 290, y: 751 },
                    { x: 863, y: 523 },
                ]) {
                    const screen = projectGround(lens, point);
                    const hit = pickGround(lens, screen);
                    const check = projectGround(lens, hit);
                    expect(check.x).toBeCloseTo(screen.x, 1);
                    expect(check.y).toBeCloseTo(screen.y, 1);
                    const { altitude } = campaignTerrain();
                    expect(altitude(hit.x, hit.y)).toBeGreaterThanOrEqual(altitude(point.x, point.y) - 0.02);
                    if (point.x === 810 || (point.x === 863 && tilt === initialOrbit.tilt && yaw === 0)) {
                        expect(hit.x).toBeCloseTo(point.x, 2);
                        expect(hit.y).toBeCloseTo(point.y, 2);
                    }
                    if (point.x === 199 && tilt === 1.04 && yaw === Math.PI) {
                        // 缓坡已低于视线，不能把它误识别为遮挡。
                        expect(hit.y).toBeCloseTo(point.y, 2);
                    }
                }
            }
    });

    it('燕山前坡遮挡谷地时，拾取点不能穿过山峰', () => {
        const lens = { x: 450, y: 400, width: 814, height: 458, yaw: 0, tilt: 1.04 };
        const valley = { x: 445, y: 362.5 };
        const peak = { x: 445, y: 432.5 };
        const { altitude } = campaignTerrain();
        const lineHeight = altitude(valley.x, valley.y) + (peak.y - valley.y) / Math.tan(lens.tilt);
        expect(altitude(peak.x, peak.y)).toBeGreaterThan(lineHeight + 5);
        const hit = pickGround(lens, projectGround(lens, valley));
        expect(hit.y).toBeGreaterThan(peak.y);
        expect(altitude(hit.x, hit.y)).toBeGreaterThan(lineHeight);
    });

    it('转向和调低镜头后拖动仍跟随指针，应用世界裁剪后能复原屏幕位移', () => {
        const center = { x: -312, y: -183 };
        for (const yaw of [0, -Math.PI / 6, Math.PI / 2, Math.PI]) {
            const orbit = { yaw, tilt: 1.04 };
            const drag = { x: 51, y: -66 };
            const pan = cameraPan(drag, center, orbit, true);
            const actual = cameraPan(pan, center, orbit, false);
            expect(actual.x).toBeCloseTo(drag.x, 6);
            expect(actual.y).toBeCloseTo(drag.y, 6);
        }
    });

    it('城墙毁损会移除墙垛和守楼，但仍保留其他地标', () => {
        const solid = createCampaignLandmarks(new Set());
        const ruined = createCampaignLandmarks(new Set(['outer-wall', 'inner-wall']));
        try {
            const remaining = ruined.geometry.getAttribute('position');
            expect(remaining.count).toBeGreaterThan(0);
            expect(remaining.count).toBeLessThan(solid.geometry.getAttribute('position').count);
            expect(remaining.array.every(Number.isFinite)).toBe(true);
        } finally {
            for (const mesh of [solid, ruined]) {
                mesh.geometry.dispose();
                mesh.material.dispose();
            }
        }
    });

    it('空弃牌堆不可放大，弃牌后放大最新一张，回收后再次清空', () => {
        const start = createInitialCore(['0', '1', '2']);
        const onMagnify = vi.fn();
        const zone = (core: typeof start) => (
            <QidahenKoreaZone
                koreaDeckCount={core.koreaDeckCount}
                koreaCardBackSrc="qidahen/cards/backs/korea-deck-back"
                discardPile={core.koreaDiscardPile}
                onMagnify={onMagnify}
            />
        );
        const { rerender } = render(zone(start));
        const discard = () => screen.getByTestId('qidahen-korea-discard-pile') as HTMLButtonElement;
        expect(discard().disabled).toBe(true);
        const drawn = drawQidahenKoreaCards(start, 'jin', start.koreaDeckCount);
        const cards = drawn.handCards.filter((card) => card.originDeck === 'korea').slice(0, 2);
        const played = {
            ...drawn,
            ...discardQidahenHandCards(
                drawn,
                cards.map((card) => card.id),
            ),
        };
        rerender(zone(played));
        fireEvent.click(discard());
        expect(onMagnify).toHaveBeenCalledWith(expect.objectContaining({ previewRef: cards[1].previewRef }));
        rerender(zone(drawQidahenKoreaCards(played, 'ming', 2)));
        expect(discard().disabled).toBe(true);
    });
});
