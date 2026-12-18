import '../../__tests__/helpers/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createReplayAdapter } from '../../../../engine/adapter';
import { FATE_SERVANTS, FATE_SITUATIONS } from '../../data';
import { FateDominationDomain } from '../../domain';
import { fateCopyCandidates } from '../../domain/copyEffects';
import { FateArmyChoice } from '../FateArmyChoice';
import { FateHandSurface } from '../FateHandSurface';

vi.mock('../../../../components/common/media/OptimizedImage', () => ({
    OptimizedImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock('../../../../components/common/media/CardPreview', () => ({
    CardPreview: ({ title }: { title: string }) => <div data-testid={`preview-${title}`}>{title}</div>,
}));

describe('王之军势与兰斯洛特直接选卡交互 UI', () => {
    it('FateArmyChoice 直接渲染追击/翻弄实体卡面与数量步进器，禁止纯文字/emoji 列表', () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        const onInspect = vi.fn();
        const interaction = {
            id: 'army-1',
            kind: 'simple-choice',
            playerId: '0',
            data: {
                sourceId: 'fate:army-choice',
                options: [0, 1, 2, 3, 4, 5].map(n => ({ id: String(n), label: `${n}`, value: String(n) })),
                fateContext: { playerId: '0', skillId: 'sc_iskandar_np:2', round: 4, generation: 'e1-u0', frameId: 'f1' },
            },
        };

        render(<FateArmyChoice interaction={interaction as never} onConfirm={onConfirm} onCancel={onCancel} onInspect={onInspect} />);

        expect(screen.getByTestId('preview-追击')).toBeInTheDocument();
        expect(screen.getByTestId('preview-翻弄')).toBeInTheDocument();
        expect(screen.getByTestId('fate-army-count-strength')).toHaveTextContent('3 张');
        expect(screen.getByTestId('fate-army-count-agility')).toHaveTextContent('2 张');

        fireEvent.click(screen.getAllByRole('button', { name: '增加 追击' })[1]);
        expect(screen.getByTestId('fate-army-count-strength')).toHaveTextContent('4 张');
        expect(screen.getByTestId('fate-army-count-agility')).toHaveTextContent('1 张');

        fireEvent.click(screen.getByTestId('fate-army-confirm'));
        expect(onConfirm).toHaveBeenCalledExactlyOnceWith('4');

        fireEvent.click(screen.getByRole('button', { name: '取消' }));
        expect(onCancel).toHaveBeenCalledOnce();
    });

    it('兰斯洛特不为己之荣光可在待激活技能上方直接点发动，并在手牌区直接高亮目标并在原费用格显示复制费用', () => {
        const adapter = createReplayAdapter(FateDominationDomain, 'lancelot-copy-ui');
        const state = adapter.setup(['0', '1', '2']);
        // 固定允许发动宝具的境遇，让用例聚焦兰斯洛特的复制交互。
        state.core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
        const berserker = FATE_SERVANTS.find(s => s.id === 'servant-berserker')!;
        const actor = state.core.players['0'];
        actor.servantId = berserker.id;
        actor.skills = berserker.skillCards!.map((s, idx) => ({ ...s, id: `${s.id}:${idx}` }));
        const glory = actor.skills.find(s => s.id.startsWith('sc_lance_3'))!;
        actor.hand = [{ id: 'my-b4', definitionId: 'cardB4' }];
        actor.activeAttackIds = ['my-b4'];
        state.core.phase = 'action';
        state.core.currentPlayerId = '0';

        const skills = berserker.skillCards!.map((s, idx) => {
            const instance = { ...s, id: `${s.id}:${idx}` };
            return {
                skill: instance,
                assetPath: berserker.skillAssetPaths[idx],
                available: false,
                abilityAvailable: instance.id === glory.id,
            };
        });

        const onPlaySkill = vi.fn();
        const onSelectTarget = vi.fn();
        const onCancel = vi.fn();
        const view = render(
            <FateHandSurface
                player={actor}
                power={5}
                skills={skills}
                canSelect={false}
                onSelect={vi.fn()}
                onPlaySkill={onPlaySkill}
                onInspect={vi.fn()}
            />,
        );

        const aboveBtn = screen.getByRole('button', { name: '发动 不为一己之荣光' });
        expect(aboveBtn).toHaveClass('fd-card-above-btn');
        fireEvent.click(aboveBtn);
        expect(onPlaySkill).toHaveBeenCalledExactlyOnceWith(glory.id);

        const candidates = fateCopyCandidates(state.core, '0', glory.id);
        const candidatesById = new Map(candidates.map(c => [c.cardId, c]));
        view.rerender(
            <FateHandSurface
                player={actor}
                power={5}
                skills={skills}
                canSelect={false}
                onSelect={vi.fn()}
                onPlaySkill={onPlaySkill}
                onInspect={vi.fn()}
                copyChoice={{ skillId: glory.id, candidatesById, onSelectTarget, onCancel }}
            />,
        );

        expect(screen.getByRole('button', { name: '取消' })).toBeInTheDocument();
        const targetCardBtn = screen.getByRole('button', { name: '选择复制 会心的一击' });
        expect(targetCardBtn).toHaveClass('is-copy-candidate');
        expect(targetCardBtn.querySelector('[data-cost-change="decrease"]')).toHaveTextContent('↓0');
        fireEvent.click(targetCardBtn);
        expect(onSelectTarget).toHaveBeenCalledExactlyOnceWith('my-b4');
    });
});
