import type { MatchState } from '../../../engine/types';
import type { MageWarsCore } from './types';

/** 把旧版含卡号的暗置对象 ID 与同一状态内全部引用一起迁移。 */
export function migrateMageWarsLegacyHiddenIds(state: MatchState<MageWarsCore>): MatchState<MageWarsCore> {
    const oldIds = new Map<string, string>();
    const usedIds = new Set<string>();
    const visited = new WeakSet<object>();
    const inspect = (value: unknown) => {
        if (!value || typeof value !== 'object' || visited.has(value)) return;
        visited.add(value);
        if (!Array.isArray(value)) {
            const object = value as Record<string, unknown>;
            if (typeof object.id === 'string') {
                usedIds.add(object.id);
                if (object.kind === 'enchantment' && object.revealed === false
                    && /^mwobj-[^-]+-\d+-\d+$/.test(object.id)
                    && !oldIds.has(object.id)) oldIds.set(object.id, String(object.ownerId));
            }
        }
        for (const child of Object.values(value)) inspect(child);
    };
    // 核心状态先于系统历史扫描，保证权威状态与各玩家视图生成同一映射。
    inspect(state.core);
    inspect(state.sys);
    if (oldIds.size === 0) return state;

    const replacements = new Map<string, string>();
    let sequence = 1;
    for (const [oldId, owner] of oldIds) {
        let nextId: string;
        do { nextId = `mwobj-${owner}-hidden-legacy-${sequence++}`; } while (usedIds.has(nextId));
        usedIds.add(nextId);
        replacements.set(oldId, nextId);
    }
    const orderedReplacements = [...replacements].sort(([left], [right]) => right.length - left.length);
    const rewriteString = (value: string) => {
        let result = value;
        for (const [oldId, nextId] of orderedReplacements) {
            const escapedId = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            result = result.replace(new RegExp(`${escapedId}(?![A-Za-z0-9_-])`, 'g'), nextId);
        }
        return result;
    };
    const clones = new WeakMap<object, unknown>();
    const rewrite = (value: unknown): unknown => {
        if (typeof value === 'string') return rewriteString(value);
        if (!value || typeof value !== 'object') return value;
        if (clones.has(value)) return clones.get(value);
        if (Array.isArray(value)) {
            const array: unknown[] = [];
            clones.set(value, array);
            value.forEach((item) => array.push(rewrite(item)));
            return array;
        }
        const prototype = Object.getPrototypeOf(value);
        if (prototype !== Object.prototype && prototype !== null) return value;
        const object: Record<string, unknown> = Object.create(prototype);
        clones.set(value, object);
        for (const [key, child] of Object.entries(value)) object[rewriteString(key)] = rewrite(child);
        return object;
    };
    return rewrite(state) as MatchState<MageWarsCore>;
}
