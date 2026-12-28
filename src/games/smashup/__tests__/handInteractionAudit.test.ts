import { describe, expect, it } from 'vitest';
import { getAllCardDefs } from '../data/cards';
import { collectLegalActionPlayTargets } from '../domain/playLegality';
import { makeBase, makeMinion, makeState } from './helpers';
import type { ActionCardDef } from '../domain/types';
import { activationOperations, handOperations, planHandAudit } from './helpers/handAudit';

const cards = getAllCardDefs();
const pod = cards.find(card => card.id === 'ghost_make_contact_pod') as ActionCardDef;
const original = cards.find(card => card.id === 'ghost_make_contact') as ActionCardDef;

describe('按手牌交互合同排审', () => {
    it('复用跨派系的同一操作，效果和文案不产生重复交互，门槛改变单独排审', () => {
        const sibling = { ...pod, id: 'another', faction: original.faction, onAttachmentLeavePlay: undefined };
        const key = handOperations(pod)[0];
        const { operations } = planHandAudit([pod, sibling, original, sibling], new Map([[key, 'proof']]));
        expect(operations).toHaveLength(2);
        expect(operations.find(op => op.evidence)?.members).toEqual(['another', pod.id]);
        expect(operations.filter(op => !op.evidence).map(op => op.members)).toEqual([[original.id]]);
    });

    it('同一张牌的计分窗口与普通出牌分别排审，候选与时机差异不可复用', () => {
        const before = { ...pod, responseWindowTiming: 'beforeScoring' } as const;
        const after = { ...pod, responseWindowTiming: 'afterScoring' } as const;
        expect(planHandAudit([before, after, { ...pod, playTargetMinionController: 'self' }]).operations).toHaveLength(4);
    });

    it('主动能力权限不同要分审，手牌计分入口不重复登记', () => {
        const talent = { kind: 'talent', zone: 'board', window: 'playCards' } as const;
        const a = activationOperations({ ...pod, activatableAbilities: [talent] });
        const b = activationOperations({ ...pod, activatableAbilities: [{ ...talent, userScope: 'currentPlayer' }] });
        expect(a).not.toEqual(b);
        expect(activationOperations({ ...pod, abilityTags: ['talent'],
            activatableAbilities: [{ ...talent, window: undefined, userScope: 'currentPlayer' }] })).toEqual(b);
        expect(activationOperations({ ...pod, subtype: 'special', specialTiming: 'beforeScoring' })).toEqual([]);
    });

    it('入侵两版复用相同目标校验和出牌证据', () => {
        const pair = cards.filter(card => ['alien_invasion', 'alien_invasion_pod'].includes(card.id));
        expect(pair).toHaveLength(2);
        expect(handOperations(pair[0])).toEqual(handOperations(pair[1]));
    });

    it('普通行动同组成员在同一局面的可提交目标必须一致', () => {
        const core = makeState({
            bases: [
                makeBase({ minions: [makeMinion('mine', 'test', '0', 2), makeMinion('other', 'test', '1', 5)] }),
                makeBase({ minions: [] }),
            ],
        });
        const { operations } = planHandAudit(cards);
        for (const { key, members } of operations) {
            const [, command, timing] = JSON.parse(key);
            if (command !== 'PLAY_ACTION' || timing !== 'playCards') continue;
            for (const effectiveHandSize of [1, 2]) {
                const targets = (defId: string) => {
                    const { mode, baseIndices, minionUids, firstError } =
                        collectLegalActionPlayTargets(core, '0', { defId, effectiveHandSize });
                    return { mode, baseIndices, minionUids, rejected: !!firstError };
                };
                const representative = targets(members[0]);
                for (const id of members.slice(1)) {
                    expect(targets(id), members[0] + ' / ' + id).toEqual(representative);
                }
            }
        }
    });

    it('所有注册定义均进入合同或显式列为手牌范围外，顺序无关', () => {
        const plan = planHandAudit(cards);
        expect(cards.length).toBeGreaterThan(0);
        expect(planHandAudit([...cards].reverse())).toEqual(plan);
        expect(new Set([...plan.operations.flatMap(op => op.members), ...plan.outsideHand]))
            .toEqual(new Set(cards.map(card => card.id)));
    });
});
