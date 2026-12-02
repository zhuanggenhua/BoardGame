export type FateUiLayer = 'scene' | 'top' | 'rail' | 'self' | 'hand' | 'modal';

export interface FateLayerIsolation {
    activeLayers: readonly FateUiLayer[];
    dataAttributes: Record<string, string | undefined>;
    hideModal: boolean;
}

const ALL_LAYERS: readonly FateUiLayer[] = ['scene', 'top', 'rail', 'self', 'hand', 'modal'];
const LAYER_SET = new Set<FateUiLayer>(ALL_LAYERS);

/** 仅在显式携带测试隔离参数 `?fateUiLayers=...` 时隐藏非关联层，玩家正常界面保持全层显示。 */
export function resolveFateLayerIsolation(search?: string): FateLayerIsolation | null {
    const rawSearch = search ?? (typeof window !== 'undefined' ? window.location.search : '');
    if (!rawSearch) return null;
    const param = new URLSearchParams(rawSearch).get('fateUiLayers');
    if (param === null) return null;
    const active = new Set<FateUiLayer>();
    for (const token of param.split(',').map(item => item.trim().toLowerCase()).filter(Boolean)) {
        if (token === 'all') {
            for (const layer of ALL_LAYERS) active.add(layer);
        } else if (token === 'hud') {
            active.add('top');
            active.add('rail');
            active.add('self');
            active.add('hand');
        } else if (LAYER_SET.has(token as FateUiLayer)) {
            active.add(token as FateUiLayer);
        }
    }
    const activeLayers = ALL_LAYERS.filter(layer => active.has(layer));
    return {
        activeLayers,
        hideModal: !active.has('modal'),
        dataAttributes: {
            'data-fate-isolated-layers': activeLayers.join(','),
            'data-fate-hide-scene': active.has('scene') ? undefined : 'true',
            'data-fate-hide-top': active.has('top') ? undefined : 'true',
            'data-fate-hide-rail': active.has('rail') ? undefined : 'true',
            'data-fate-hide-self': active.has('self') ? undefined : 'true',
            'data-fate-hide-hand': active.has('hand') ? undefined : 'true',
            'data-fate-hide-modal': active.has('modal') ? undefined : 'true',
        },
    };
}
