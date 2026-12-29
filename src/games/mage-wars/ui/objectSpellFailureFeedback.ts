import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import type { MageWarsArenaObjectState } from '../domain/types';

/** 将领域拒绝原因关联回当前来源与卡面的印刷规则，不在 UI 重判合法性。 */
export function getObjectSpellFailureContext(
    reason: string | undefined,
    source: MageWarsArenaObjectState | undefined,
    spellCardId: number | undefined,
) {
    if (!source || spellCardId === undefined || !reason
        || !['spellTypeNotAllowed', 'spellTypeLineNotAllowed', 'spellLevelNotAllowed', 'spellSchoolLineNotAllowed', 'sourceRequiresLivingCreature'].includes(reason)) return undefined;
    const sourceCard = getMageWarsSpellCardFromConfig(source.sourceSpellCardId);
    const spell = getMageWarsSpellCardFromConfig(spellCardId);
    if (!sourceCard?.rulesText || !spell) return undefined;
    return {
        sourceName: source.name,
        spellName: spell.name,
        spellType: spell.typeLine ?? spell.spellType,
        rulesText: sourceCard.rulesText,
    };
}
