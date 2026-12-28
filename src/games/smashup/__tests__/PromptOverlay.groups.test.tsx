import { collectPromptAudit } from './helpers/promptAudit';
import { getSmashUpDirectPromptExtraOptions, isSmashUpDirectPromptTargetOption } from '../ui/interactionMode';
import { cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../contexts/ToastContext';
import type { InteractionDescriptor, SimpleChoiceData } from '../../../engine/systems/InteractionSystem';
import { PromptOverlay } from '../ui/PromptOverlay';
import { respondCommand, respondOptionsCommand } from './helpers';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { defaultValue?: string }) => ({
            'factions.pirates.name': '海盗',
        }[key] ?? options?.defaultValue ?? key),
        i18n: { exists: () => false },
    }),
    initReactI18next: {
        type: '3rdParty',
        init: vi.fn(),
    },
}));

vi.mock('../../../components/common/media/CardPreview', () => ({
    CardPreview: ({ alt, title, className }: { alt?: string; title?: string; className?: string }) => (
        <div className={className} data-testid="mock-card-preview">{alt ?? title ?? 'card'}</div>
    ),
}));

function renderPromptOverlay(props: React.ComponentProps<typeof PromptOverlay>) {
    return render(
        <ToastProvider>
            <PromptOverlay {...props} />
        </ToastProvider>,
    );
}

const { prompts } = collectPromptAudit();
const members = new Map(prompts.operations.map(op => [op.key, op.members]));
const proofs = JSON.parse(readFileSync('evidence/smashup/interaction-accepted.json', 'utf8')) as Array<{ key: string; scope: string }>;
const verified = new Set(proofs.filter(row => !row.scope.startsWith('控件组件')).map(row => row.key));
const groups = prompts.controls.filter(group => !verified.has(group.key)).map(group => ({
    key: group.key, sourceId: members.get(group.bindings[0])![0],
}));

afterEach(cleanup);

// 每种控件只取一条真实 sourceId。测试输入按交互结构生成，不承担各牌的结算断言。
describe('共享弹窗提交', () => {
    for (const { key, sourceId } of groups) it(key, () => {
        const [, target, variant, selection, skip, display, intent, preview] = JSON.parse(key);
        const modes = selection === 'conditional' ? [false, true] : [selection !== 'single'];
        for (const multi of modes) {
            const cards = [{ uid: 'a', defId: 'dino_king_rex' }, { uid: 'b', defId: 'robot_warbot' }];
            const options: SimpleChoiceData['options'] = cards.map(({ uid, defId }, index) => {
                const mode = display === 'inferred' ? undefined : display === 'buttons' || (display === 'mixed' && index === 1) ? 'button' : 'card';
                const value = { index, ...(target === 'base' ? { baseIndex: index }
                    : target === 'minion' ? { minionUid: uid, baseIndex: index, defId }
                    : target === 'player' ? { playerId: String(index) }
                    : target.startsWith('field-') ? { fieldInteractionType: target.slice(6), minionUid: uid, baseIndex: index }
                    : target === 'button' ? { mode: uid } : { cardUid: uid, defId }) };
                return { id: uid, label: '选择' + uid, value, displayMode: mode, ...(preview ? { displayCard: { defId } } : {}) };
            });
            if (skip) options.push({ id: 'skip', label: '跳过', value: { skip: true }, displayMode: 'button' });
            const direct = ['base', 'minion', 'hand', 'ongoing', 'board', 'field-source-target', 'field-source-action'];
            if (!multi && direct.includes(target) && display !== 'buttons') {
                expect(isSmashUpDirectPromptTargetOption(options[0], target)).toBe(true);
                expect(getSmashUpDirectPromptExtraOptions(options, target).map(o => o.id)).toEqual(skip ? ['skip'] : []);
            }
            const interaction: InteractionDescriptor<SimpleChoiceData> = {
                id: 'choice', kind: 'simple-choice', playerId: '0',
                data: {
                    title: '选择目标', sourceId, targetType: target, options,
                    ...(intent ? target === 'button' ? { buttonIntent: intent } : { genericIntent: intent } : {}),
                    ...(multi ? { multi: { min: 2, max: 2, ordered: selection === 'ordered',
                        ...(selection === 'distinct' ? { distinctValueKeys: ['index'] } : {}) } } : {}),
                    ...(variant === 'reorder' ? { inspectedCards: cards, options: [
                        { id: 'ab', label: '原序', value: { targetPlayerId: '0', topUids: ['a','b'], bottomUids: [] } },
                        { id: 'ba', label: '反序', value: { targetPlayerId: '0', topUids: ['b','a'], bottomUids: [] } },
                    ] } : {}),
                },
            };
            for (const pass of skip ? [false, true] : [false]) {
                const dispatch = vi.fn();
                const view = renderPromptOverlay({ interaction, dispatch, playerID: '0' });
                const choose = (id: string) => {
                    const node = view.container.querySelector('[data-option-id="' + id + '"]') ?? screen.getByText(id === 'skip' ? '跳过' : '选择' + id);
                    fireEvent.click(node);
                };
                if (pass) choose('skip');
                else if (variant === 'reorder') fireEvent.click(screen.getByText('ui.deck_reorder_confirm'));
                else {
                    choose('b');
                    if (multi) {
                        expect(dispatch).not.toHaveBeenCalled();
                        choose('a');
                        fireEvent.click(screen.getByText(/ui\.confirm/));
                    }
                }
                const response = multi ? respondOptionsCommand(pass ? ['skip'] : ['b','a']) : respondCommand(pass ? 'skip' : variant === 'reorder' ? 'ab' : 'b');
                expect(dispatch).toHaveBeenCalledTimes(1);
                expect(dispatch).toHaveBeenCalledWith(response.type, { ...response.payload, interactionId: interaction.id });
                view.unmount();
            }
        }
    });
});
