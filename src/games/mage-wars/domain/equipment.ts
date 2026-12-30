import type { MageWarsCore } from './types';
import { getMageWarsCombatTraitsFromConfig } from '../data/configPackage';

// 第 29 页。无论来自装备还是已展示的结界，一个生物只能有一道反伤屏障。
export function damageBarrierOn(core: MageWarsCore, hostId: string) {
    return Object.values(core.objects).find(o =>
        (o.anchoredToPlayerId ?? o.anchoredToObjectId) === hostId
        && (o.kind === 'equipment' || (o.kind === 'enchantment' && o.revealed))
        && getMageWarsCombatTraitsFromConfig(o.sourceSpellCardId)?.damageBarrier);
}

export function conflictsWithBarrier(core: MageWarsCore, hostId: string | undefined, cardId: number) {
    return !!hostId && !!getMageWarsCombatTraitsFromConfig(cardId)?.damageBarrier
        && !!damageBarrierOn(core, hostId);
}

// 原卡右侧的部位图标。双手武器占两处，魔杖的两个图标则是任选其一。
const slots = {
    3700:'chest', 3701:'weapon', 3702:'hands', 3703:'chest', 3704:'weapon', 3705:'cloak',
    3706:'weapon', 3707:'belt', 3708:'chest', 3709:'cloak', 3710:'weapon', 3711:'chest',
    3712:'head', 3713:'ring', 3714:'ring', 3715:'hands', 3716:'wand', 3719:'ring', 3720:'head',
    3721:'feet', 3722:'both', 3725:'wand', 3726:'neck', 3800:'neck', 3801:'ring', 3802:'ring', 3803:'ring',
} as const;
export type EquipmentSlot = Exclude<typeof slots[keyof typeof slots], 'ring' | 'wand'> | 'ring1' | 'ring2' | 'shield';

export function equipmentSlots(cardId: number): EquipmentSlot[] {
    const kind = slots[cardId as keyof typeof slots];
    if (kind === 'ring') return ['ring1', 'ring2'];
    if (kind === 'wand') return ['weapon', 'shield'];
    return kind ? [kind] : [];
}

function conflicts(a: EquipmentSlot, b: EquipmentSlot): boolean {
    return a === b || (a === 'both' && (b === 'weapon' || b === 'shield'))
        || (b === 'both' && (a === 'weapon' || a === 'shield'));
}

export function equipmentPlacements(core: MageWarsCore, wearer: string, cardId: number) {
    if (getMageWarsCombatTraitsFromConfig(cardId)?.damageBarrier
        && damageBarrierOn(core, wearer)?.kind === 'enchantment') return [];
    const worn = Object.values(core.objects).filter(o => o.kind === 'equipment' && o.anchoredToPlayerId === wearer);
    const used = new Map<string, EquipmentSlot>();
    // 旧局没有部位字段。先保留固定部位，再为可选部位找空位。
    const options = worn.map(o => ({ id: o.id, choices: o.equipmentSlot ? [o.equipmentSlot] : equipmentSlots(o.sourceSpellCardId) }));
    for (const { id, choices } of options.sort((a,b) => a.choices.length - b.choices.length)) {
        const slot = choices.find(s => !Array.from(used.values()).some(t => conflicts(s,t))) ?? choices[0];
        if (slot) used.set(id, slot);
    }
    return equipmentSlots(cardId).map(slot => ({
        slot,
        replaced: [...used].filter(([, current]) => conflicts(slot, current)).map(([id]) => id),
        duplicate: worn.some(o => o.sourceSpellCardId === cardId),
    })).sort((a,b) => a.replaced.length - b.replaced.length);
}

export function resolveEquipmentPlacement(core: MageWarsCore, wearer: string, cardId: number, requested?: EquipmentSlot) {
    const placements = equipmentPlacements(core, wearer, cardId);
    return requested === undefined ? placements[0] : placements.find(p => p.slot === requested);
}
