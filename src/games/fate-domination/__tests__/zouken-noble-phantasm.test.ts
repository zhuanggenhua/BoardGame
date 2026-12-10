import { expect, it } from 'vitest';
import { createReplayAdapter } from '../../../engine/adapter';
import { FATE_SITUATIONS } from '../data';
import { FateDominationDomain } from '../domain';
import { canPlayAttack } from '../domain/movement';

it('间桐家的宗主无视局势的宝具禁令，其他御主仍受限制', () => {
    const adapter = createReplayAdapter(FateDominationDomain, 'zouken-noble-phantasm');
    const state = adapter.setup(['0', '1']);
    state.core.situation = FATE_SITUATIONS.find(item => item.id === 'sit7')!;
    state.core.players['0'].locationId = 'miyama';
    state.core.players['0'].masterId = 'm_zouken';
    state.core.battlefield.miyama.playerIds = ['0'];
    const card = { id: 'test-np', name: 'test', kind: 'attack', assetPath: '', manaCost: 0, basePower: 1, sourceStatus: 'verified', type: '宝具' } as const;
    expect(canPlayAttack(state.core, '0', card).valid).toBe(true);
    state.core.players['0'].masterId = 'm_waver';
    expect(canPlayAttack(state.core, '0', card)).toMatchObject({ valid: false, error: 'noblePhantasmForbidden' });
});
