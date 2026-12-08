/** 三人规则场景由测试明确选择身份，避免把测试预设写进自动选角池。 */
export const fateFixtureOpening: Record<string, { identities: { masterId: string; servantId: string } }> = {
    '0': { identities: { masterId: 'm_shirou_emiya', servantId: 'servant-saber' } },
    '1': { identities: { masterId: 'm_shinji', servantId: 'servant-heracles' } },
    '2': { identities: { masterId: 'm_kariya', servantId: 'servant-gilgamesh' } },
    '3': { identities: { masterId: 'm_ryuunosuke', servantId: 'servant-sasaki' } },
    '4': { identities: { masterId: 'm_tokiomi', servantId: 'servant-caster' } },
    '5': { identities: { masterId: 'm_iliya', servantId: 'servant-hassan' } },
    '6': { identities: { masterId: 'm_sakura', servantId: 'servant-archer' } },
};

export const fateFixturePreparation = (playerId: string) => playerId === '2' ? fateFixtureOpening['2'] : {};
