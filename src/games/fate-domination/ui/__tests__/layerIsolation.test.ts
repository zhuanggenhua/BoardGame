import { describe, expect, it } from 'vitest';
import { resolveFateLayerIsolation } from '../layerIsolation';

describe('resolveFateLayerIsolation', () => {
    it('默认无隔离参数时返回 null，保持玩家完整界面', () => {
        expect(resolveFateLayerIsolation('')).toBeNull();
        expect(resolveFateLayerIsolation('?playerID=0')).toBeNull();
    });

    it('仅显式传 fateUiLayers=scene 时只显示场景层并隐藏非关联 HUD 与弹窗', () => {
        const isolation = resolveFateLayerIsolation('?playerID=0&fateUiLayers=scene');
        expect(isolation?.activeLayers).toEqual(['scene']);
        expect(isolation?.hideModal).toBe(true);
        expect(isolation?.dataAttributes).toEqual({
            'data-fate-isolated-layers': 'scene',
            'data-fate-hide-scene': undefined,
            'data-fate-hide-top': 'true',
            'data-fate-hide-rail': 'true',
            'data-fate-hide-self': 'true',
            'data-fate-hide-hand': 'true',
            'data-fate-hide-modal': 'true',
        });
    });

    it('传 fateUiLayers=hud 时展开所有前景锚点层并隐藏底层地图场景', () => {
        const isolation = resolveFateLayerIsolation('?fateUiLayers=hud');
        expect(isolation?.activeLayers).toEqual(['top', 'rail', 'self', 'hand']);
        expect(isolation?.dataAttributes['data-fate-hide-scene']).toBe('true');
        expect(isolation?.dataAttributes['data-fate-hide-hand']).toBeUndefined();
        expect(isolation?.dataAttributes['data-fate-hide-self']).toBeUndefined();
        expect(isolation?.dataAttributes['data-fate-hide-rail']).toBeUndefined();
    });
});
