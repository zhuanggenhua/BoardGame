import { INTERACTION_COMMANDS } from '../../../../engine/systems/InteractionSystem';
import { MAGE_WARS_COMMANDS as CMD } from '../../domain';
import { getMageWarsSpellCardFromConfig, getPresetMageSetupFromConfig } from '../../data/configPackage';
import { MAGE_IDS, type MageId } from '../../domain/ids';
import type { MageWarsCastSpellCommand } from '../../domain/commands';
import { setupState, runCommand, makeArenaObject, withArenaObject, withPlayerMage, PLAYER_ZERO_START_ZONE as zone } from './domainFlowHarness';
import { moveArenaOccupant } from '../../domain/utils';

export function prepared(card: number, mage: MageId = MAGE_IDS.WIZARD_APPRENTICE) {
    const state = setupState('creatureAction');
    state.core = withPlayerMage(state.core, '0', mage);
    const setup = getPresetMageSetupFromConfig(mage);
    Object.assign(state.core.players['0'], {
        life: setup.startingLife, channeling: setup.channeling, baseMeleeDice: setup.baseMeleeDice,
    });
    state.core = moveArenaOccupant(state.core, '1', state.core.players['1'].mageZoneId, zone);
    state.core.players['1'].mageZoneId = zone;
    Object.assign(state.core.players['0'], {
        mana: 60, preparedSpellSlots: 1, preparedSpellCardIds: [card],
        spellbookEntries: [{ spellCardId: card, count: 1 }],
    });
    return state;
}

export function place(state: ReturnType<typeof prepared>, id: string, card: number, owner = '0',
    changes: Parameters<typeof makeArenaObject>[3] = {}) {
    const s = getMageWarsSpellCardFromConfig(card)!;
    const equipment = s.spellType === '装备';
    const obj = makeArenaObject(id, owner, zone, {
        kind: equipment ? 'equipment' : s.spellType === '结界' ? 'enchantment' : s.spellType === '魔物' ? 'conjuration' : 'creature',
        sourceSpellCardId: card, sourceObjectId: s.objectId, name: s.name, typeLine: s.typeLine,
        attackOrTraitLine: s.attackOrTraitLine, rulesText: s.rulesText, schoolLine: s.schoolLine,
        ...(equipment ? { anchoredToPlayerId: owner, actionReady: false } : {}), ...changes,
    });
    state.core = withArenaObject(state.core, obj);
    return obj;
}

export function cast(state: ReturnType<typeof prepared>, overrides: Partial<MageWarsCastSpellCommand['payload']> = {}) {
    const spellCardId = state.core.players['0'].preparedSpellCardIds[0];
    const cost = getMageWarsSpellCardFromConfig(spellCardId)!.manaCost ?? 2;
    return runCommand(state, { type: CMD.CAST_SPELL, playerId: '0', payload: { spellCardId, manaCost: cost, ...overrides } });
}

export function respond(state: ReturnType<typeof prepared>, optionId: string, playerId = '1') {
    const interactionId = state.sys.interaction.current?.id;
    if (!interactionId) throw new Error('缺少交互 ' + optionId);
    return runCommand(state, { type: INTERACTION_COMMANDS.RESPOND, playerId,
        payload: { interactionId, optionId } });
}

/** 显式走过本局面无意使用的可选能力，同时保留两条命令产生的领域事件。 */
export function declineGift(first: ReturnType<typeof runCommand>) {
    const prompt = first.state.sys.interaction.current;
    if (!first.success || !prompt || !prompt.id.startsWith('mw-gift-')) throw new Error(first.error ?? '预期法师能力选择');
    const next = respond(first.state,'skip',prompt.playerId);
    if (!next.success) throw new Error(next.error);
    return { ...next, events:[...first.events,...next.events] };
}
