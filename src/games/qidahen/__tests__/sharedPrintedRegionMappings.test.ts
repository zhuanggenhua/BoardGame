import { getQidahenRuntimeRegionIdsForPrintedRegionId, getQidahenPrintedRegionIdsForRuntimeRegionId } from '../ui/mapGraph';
import { describe, expect, it } from 'vitest';
import { buildQidahenSharedPrintedRegionMappings } from '../sharedPrintedRegionMappings';

describe('七大恨 shared printed 映射辅助层', () => {
    it('辽北辽东、敖汉辽西、顺天蓟镇各有独立印刷区，旧引导不产生错误合区', () => {
        const mappings = buildQidahenSharedPrintedRegionMappings({
            visiblePrintedRegionIds: ['city-region-15', 'city-region-19', 'city-region-28'],
            visibleRuntimeRegionIds: [
                'city-region-15',
                'city-region-15-liaodong',
                'city-region-19',
                'city-region-19-liaoxi',
                'city-region-28-jizhen',
                'city-region-28',
            ],
            runtimeGuideCandidates: [
                {
                    runtimeRegionId: 'city-region-15-liaodong',
                    printedRegionId: 'city-region-15',
                    label: '辽东',
                    source: 'workspace-candidate',
                    note: 'runtime only',
                },
            ],
        });

        expect(mappings).toEqual([]);
        for (const id of ['city-region-15','city-region-15-liaodong','city-region-19','city-region-19-liaoxi','city-region-28','city-region-28-jizhen']) {
            expect(getQidahenRuntimeRegionIdsForPrintedRegionId(id)).toEqual([id]);
            expect(getQidahenPrintedRegionIdsForRuntimeRegionId(id)).toEqual([id]);
        }
    });

    it('formal 行模型在不传工作区可见集合时不会误报 runtime-only 缺口', () => {
        const mappings = buildQidahenSharedPrintedRegionMappings();

        expect(mappings.every((mapping) => mapping.missingRuntimeOnlyGuideIds.length === 0)).toBe(true);
        expect(mappings.every((mapping) => mapping.runtimeGuideCandidates.length === 0)).toBe(true);
    });
});
