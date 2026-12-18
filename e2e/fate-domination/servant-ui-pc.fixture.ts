import { expect } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import type { FateState } from './onlineRepresentativeBoard';
import { FATE_EVENTS } from '../../src/games/fate-domination/data';

/** 正式房间中的合法行动阶段代表态；卡牌和能力全部来自原始配置。 */
export function prepareServantUi(state: FateState, servantId = 'servant-rider', masterId = 'm_waver') {
    const { core } = state;
    Object.assign(core, { phase: 'action', round: 4, turnOrder: ['0', '1', '2'], currentPlayerId: '0', currentTurnIndex: 0,
        situation: FATE_SITUATIONS.find(situation => situation.id === 'sit1')!, currentEvents: { miyama: [], shinto: [] } });
    for (const field of Object.values(core.battlefield)) { field.playerIds = []; field.eventCards = []; }
    const seats = [['0', masterId, servantId, 'miyama'], ['1', masterId === 'm_shirou_emiya' ? 'm_rin' : 'm_shirou_emiya', servantId === 'servant-saber' ? 'servant-medusa' : 'servant-saber', 'shinto'], ['2', masterId === 'm_kirei' ? 'm_kayneth' : 'm_kirei', servantId === 'servant-cu-chulainn' ? 'servant-rider' : 'servant-cu-chulainn', 'workshop']] as const;
    for (const [id, masterId, servantId, locationId] of seats) {
        const master = FATE_MASTER_BY_ID[masterId], servant = FATE_SERVANT_BY_ID[servantId];
        const deck = createFateAttackDeck(id, servantId);
        const hand = deck.splice(0, 5);
        const skills = [...(master.skills ?? []), ...(servant.skillCards ?? [])].map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
        Object.assign(core.players[id], { masterId, servantId, locationId, deploymentSlot: 0, mana: id === '0' ? 9 : master.initMana ?? 4,
            commandSpells: master.initialCommandSpells ?? 3, hand, deck, skills, activeSkills: [], activeAttackIds: [], selectedAttackIds: [], normalAttackPlayed: false,
            hasPassedAction: id !== '0', isRevealed: true, revealedSkillIds: [] });
        core.battlefield[locationId].playerIds.push(id);
    }
}

export function activateServantSource(state: FateState, prefix: string) {
    const actor = state.core.players['0'];
    const skill = actor.skills.find(skill => skill.id.startsWith(`${prefix}:`));
    expect(skill, prefix).toBeTruthy();
    actor.activeSkills.push(skill!.id);
    actor.activeAttackIds = [actor.hand[0].id];
    actor.normalAttackPlayed = true;
    return skill!;
}

/** 战前代表态；窗口交给正式房间流水生成，不手工拼装 interaction/frame。 */
export function preparePostBattleUi(initial: FateState) {
    prepareServantUi(initial, 'servant-saber', 'm_shirou_emiya');
    const core = initial.core;
    core.phase = 'battle';
    core.players['0'].commandSpells = 2;
    core.players['0'].activeAttackIds = [core.players['0'].hand[0].id];
    core.players['1'].locationId = 'miyama';
    core.battlefield.miyama.playerIds = ['0', '1'];
    core.battlefield.shinto.playerIds = [];
    const objective = FATE_EVENTS.find(card => card.id === 'fuyuki_E12')!;
    core.currentEvents = { miyama: [objective], shinto: [] };
    core.battlefield.miyama.eventCards = [objective];
    core.eventDeck = FATE_EVENTS.filter(card => card.id !== objective.id);
    core.eventDeckCount = core.eventDeck.length;
    core.eventDiscard = [];
    core.eventDiscardCount = 0;
}
