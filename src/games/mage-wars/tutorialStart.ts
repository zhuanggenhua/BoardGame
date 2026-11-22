import { createSeededRandom, executeAutomaticSystemFlow, type PipelineConfig } from '../../engine/pipeline';
import type { MatchState } from '../../engine/types';
import { getPresetSpellbookEntriesFromConfig } from './data/configPackage';
import { type MageWarsCommand, type MageWarsCore, type MageWarsEvent } from './domain';
import { MAGE_IDS } from './domain/ids';
import { buildMageWarsMageSetupData } from './roomSetup';

export const MAGE_WARS_TUTORIAL_PLAYER = '0';
export const MAGE_WARS_TUTORIAL_OPPONENT = '1';
export const MAGE_WARS_TUTORIAL_WOLF = 'mwobj-0-2819-1';
export const MAGE_WARS_TUTORIAL_UNICORN = 'mwobj-1-2814-1';

export function buildMageWarsTutorialSetupData() {
    const beastmaster = MAGE_IDS.BEASTMASTER_APPRENTICE;
    const priestess = MAGE_IDS.PRIESTESS_APPRENTICE;
    const replaced = new Set([3415, 3420, 3725, 1812, 3423, 3405]);
    // 教程以合法自组法术书加入武器；移除未参与课程的牌以满足 120 点上限。
    const removedBeastmasterCards = new Set([2206, 2207, 2303, 2802, 2903, 2824, 1814, 3405, 2806, 3709, 3802]);
    const beastmasterSpellbook = getPresetSpellbookEntriesFromConfig(beastmaster)
        .filter(({ spellCardId }) => !removedBeastmasterCards.has(spellCardId));
    const priestessSpellbook = getPresetSpellbookEntriesFromConfig(priestess)
        .filter(({ spellCardId }) => !replaced.has(spellCardId));
    return buildMageWarsMageSetupData([beastmaster, priestess], [
        [...beastmasterSpellbook, ...[3704, 1702, 2901, 3410, 2905].map((spellCardId) => ({ spellCardId, count: 1 }))],
        [...priestessSpellbook, { spellCardId: 1815, count: 1 }],
    ]);
}

export function prepareMageWarsTutorialMatch(
    config: PipelineConfig<MageWarsCore, MageWarsCommand, MageWarsEvent>,
    base: MatchState<MageWarsCore>,
    playerIds: string[],
): MatchState<MageWarsCore> {
    const initial = executeAutomaticSystemFlow(config, base, createSeededRandom('mage-wars-tutorial-opening'), playerIds, { maxRounds: 10 }).state;
    return { core: initial.core, sys: { ...base.sys, phase: initial.sys.phase } };
}
