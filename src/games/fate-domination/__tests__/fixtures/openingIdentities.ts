/** 三人规则场景由测试明确选择身份，避免把测试预设写进自动选角池。 */
import { FateDominationDomain } from '../../domain';
import type { FateDominationCore } from '../../domain/types';

/** 旧的战斗夹具依赖这三名御主，不随可选池扩大而改变其能力。 */
export function lockFateFixtureMasters(core: FateDominationCore): FateDominationCore {
    return ['m_ryuunosuke', 'm_iliya', 'm_waver'].reduce((state, masterId, index) => {
        const playerId = state.playerIds[index];
        return playerId ? FateDominationDomain.reduce(state, { type: 'MASTER_SELECTED', payload: { playerId, masterId }, timestamp: 0 }) : state;
    }, core);
}
export const fateFixtureOpening: Record<string, { identities: { masterId: string; servantId: string } }> = {
    '0': { identities: { masterId: 'm_shirou_emiya', servantId: 'servant-saber' } },
    '1': { identities: { masterId: 'm_shinji', servantId: 'servant-heracles' } },
    '2': { identities: { masterId: 'm_kariya', servantId: 'servant-gilgamesh' } },
    '3': { identities: { masterId: 'm_ryuunosuke', servantId: 'servant-sasaki' } },
    '4': { identities: { masterId: 'm_tokiomi', servantId: 'servant-caster' } },
    '5': { identities: { masterId: 'm_iliya', servantId: 'servant-hassan' } },
    '6': { identities: { masterId: 'm_sakura', servantId: 'servant-archer' } },
};

export const fateFixturePreparation = (playerId: string) => playerId === '2'
    ? { identities: { masterId: 'm_tokiomi', servantId: 'servant-gilgamesh' } } : {};
