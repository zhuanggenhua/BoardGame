import './helpers/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import { FATE_MASTER_BY_ID } from '../data';
import { FateDominationDomain } from '../domain';
import { engineConfig } from '../game';
import { FateDominationBoard } from '../Board';
import { createRespondToPromptCommand } from '../../../engine/testing/interactionTestFacade';

vi.mock('../ui/FateMapSurface', () => ({ FateMapSurface: () => <div data-testid="shared-map"/> }));
vi.mock('../../../contexts/ToastContext', () => ({ useToast: () => ({ warning: vi.fn() }) }));
vi.mock('../../../contexts/RematchContext', () => ({ useRematch: () => ({ state: { votes: {}, ready: false, revision: 0 }, vote: vi.fn(), registerReset: vi.fn() }) }));
vi.mock('../../../lib/audio/useGameAudio', () => ({ useGameAudio: vi.fn(), playDeniedSound: vi.fn(), playSound: vi.fn() }));

it('死之艺术的实时选择在牌桌上可提交', () => {
    const ids = ['0', '1', '2'];
    const random = createSeededRandom('art-of-death-board');
    const state = { core: FateDominationDomain.setup(ids, random), sys: createInitialSystemState(ids, engineConfig.systems, 'art-board') };
    const player = state.core.players['0']; player.masterId = 'm_ryuunosuke'; player.locationId = 'miyama'; player.deploymentSlot = 0;
    player.skills = FATE_MASTER_BY_ID.m_ryuunosuke.skills!.map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    const skillId = player.skills.find(skill => skill.id.startsWith('s2:'))!.id; player.activeSkills = [skillId];
    state.core.phase = 'action'; state.core.currentPlayerId = '0'; state.core.battlefield.miyama.playerIds = ['0'];
    const result = executePipeline({ domain: FateDominationDomain, systems: engineConfig.systems }, state, { type: 'PLAY_SKILL', playerId: '0', payload: { skillId } }, random, ids);
    expect(result.success, String(result.error)).toBe(true);
    const dispatch = vi.fn();
    render(<FateDominationBoard {...({ G: result.state, dispatch, playerID: '0', isMultiplayer: true, matchData: [] } as never)} />);
    fireEvent.click(screen.getByRole('button', { name: '获得 2 点战果' }));
    const response = createRespondToPromptCommand(result.state, { playerId: '0', optionId: 'score' });
    expect(dispatch).toHaveBeenCalledWith(response.type, response.payload);
});
