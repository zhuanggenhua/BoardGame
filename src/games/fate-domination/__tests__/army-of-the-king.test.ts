import { describe, expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import {
    cancelPrompt,
    createRespondToPromptCommand,
    getCurrentInteractionSummary,
    getPromptOptions,
} from '../../../engine/testing/interactionTestFacade';
import type { Command, MatchState } from '../../../engine/types';
import { FATE_SERVANT_BY_ID } from '../data';
import { DEMO_SITUATIONS } from '../data/demo-data';
import { FateDominationDomain } from '../domain';
import { resolveFateAttack } from '../domain/attackSelection';
import { emptyFateBattleResult } from '../domain/battleAwards';
import type { FateDominationCore } from '../domain';
import { buildArmyTemporaryCards, FATE_ARMY_CHOICE, FATE_ARMY_COUNT, isFateArmyChoice } from '../domain/armyChoice';
import { calculateFatePower } from '../domain/power';
import { buildFateAiLegalActions, chooseFateAiAction } from '../ai';
import { engineConfig } from '../game';

const playerIds = ['0', '1', '2'];

function setupIskandarArmy(seed = 'army-of-the-king') {
    const random = createSeededRandom(seed);
    let state: MatchState<FateDominationCore> = {
        core: FateDominationDomain.setup(playerIds, random),
        sys: createInitialSystemState(playerIds, engineConfig.systems, seed),
    };
    state.core.round = 4;
    state.core.phase = 'action';
    state.core.currentPlayerId = '0';
    state.core.situation = { ...DEMO_SITUATIONS[0] };
    const rider = FATE_SERVANT_BY_ID['servant-rider'];
    const player = state.core.players['0'];
    player.servantId = rider.id;
    player.skills = (rider.skillCards ?? []).map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    const armySkill = player.skills.find(skill => skill.id.startsWith('sc_iskandar_np'))!;
    player.activeSkills = [armySkill.id];
    player.usedAbilityIds = [];
    player.locationId = 'miyama';
    player.mana = 10;
    player.hand = [{ id: 'keep-b1', definitionId: 'cardB1' }];
    player.deck = [{ id: 'deck-b2', definitionId: 'cardB2' }];
    player.discard = [];
    state.core.battlefield.miyama.playerIds = ['0'];
    state.core.battlefield.miyama.eventCards = [];
    state.core.currentEvents.miyama = [];

    const run = (command: Command) => executePipeline(
        { domain: FateDominationDomain, systems: engineConfig.systems },
        state,
        command,
        random,
        playerIds,
    );
    const apply = (command: Command) => {
        const result = run(command);
        expect(result.success, `${command.type}: ${result.error ?? ''}`).toBe(true);
        state = result.state;
        return result;
    };

    return {
        armySkill,
        get state() { return state; },
        set state(next: MatchState<FateDominationCore>) { state = next; },
        run,
        apply,
    };
}

describe('伊斯坎达尔王之军势 sc_iskandar_np', () => {
    it('发动王之军势开启 0..5 分配交互，支持取消全额回滚魔力与次数', () => {
        const game = setupIskandarArmy('army-cancel-rollback');
        game.apply({ type: 'PLAY_SKILL', playerId: '0', payload: { skillId: game.armySkill.id } });

        const summary = getCurrentInteractionSummary(game.state);
        expect(isFateArmyChoice({ kind: summary.kind, data: { sourceId: summary.sourceId } } as never)).toBe(true);
        expect(summary.sourceId).toBe(FATE_ARMY_CHOICE);
        expect(getPromptOptions(game.state)).toHaveLength(FATE_ARMY_COUNT + 1);
        expect(game.state.core.players['0'].mana).toBe(10);

        const cancel = game.apply(cancelPrompt(game.state, { playerId: '0' }));
        expect(getCurrentInteractionSummary(cancel.state).id).toBeUndefined();
        expect(cancel.state.core.players['0'].mana).toBe(10);
        expect(cancel.state.core.players['0'].usedAbilityIds).toEqual([]);
        expect(cancel.state.core.players['0'].temporaryAttackIds ?? []).toEqual([]);
    });

    it('确认创造 5 张临时基础攻击后，扣费、立刻激活、参与威力结算并在回合结束彻底消失', () => {
        const game = setupIskandarArmy('army-confirm-and-cleanup');
        game.apply({ type: 'PLAY_SKILL', playerId: '0', payload: { skillId: game.armySkill.id } });

        game.apply(createRespondToPromptCommand(game.state, {
            playerId: '0',
            optionId: '3',
        }));

        const actor = game.state.core.players['0'];
        expect(actor.mana).toBe(10);
        expect(actor.usedAbilityIds).toContain(`${game.armySkill.id}:action`);
        expect(actor.temporaryAttackIds).toHaveLength(5);
        expect(actor.activeAttackIds).toHaveLength(5);

        const tempCards = actor.temporaryAttackIds!.map(id => actor.hand.find(card => card.id === id)!);
        expect(tempCards.filter(card => card.definitionId === 'cardB1')).toHaveLength(3);
        expect(tempCards.filter(card => card.definitionId === 'cardQ1')).toHaveLength(2);
        for (const id of actor.temporaryAttackIds!) {
            expect(resolveFateAttack(actor, id)?.definition.basePower).toBe(2);
        }
        expect(calculateFatePower(game.state.core, '0', actor.activeAttackIds)).toBe(10);

        // 回合结束清理：临时攻击不进入弃牌堆或牌库，仅原先那 1 张手牌保留在流程里
        const cleaned = FateDominationDomain.reduce(game.state.core, {
            type: 'BATTLE_RESOLVED',
            timestamp: 100,
            payload: { result: emptyFateBattleResult('0'), nextRound: 5 },
        });
        const nextActor = cleaned.players['0'];
        expect(nextActor.temporaryAttackIds ?? []).toEqual([]);
        expect(nextActor.activeAttackIds).toEqual([]);
        expect(nextActor.hand.some(card => card.id.includes(':temp:'))).toBe(false);
        expect(nextActor.discard.some(card => card.id.includes(':temp:'))).toBe(false);
        expect(nextActor.deck.some(card => card.id.includes(':temp:'))).toBe(false);
    });

    it('王之军势生成的临时牌视同正常激活攻击，受风王结界、命运之战等全局规则修正影响', () => {
        const game = setupIskandarArmy('army-power-rules');
        const cards = buildArmyTemporaryCards(game.armySkill.id, 'e0-u0', 5);
        game.state.core = FateDominationDomain.reduce(game.state.core, {
            type: 'FATE_TEMPORARY_ATTACKS_CREATED',
            timestamp: 10,
            payload: { playerId: '0', skillId: game.armySkill.id, cards },
        });
        expect(calculateFatePower(game.state.core, '0', game.state.core.players['0'].activeAttackIds)).toBe(10);

        // 命运之战：所有激活攻击威力+1 -> 5张临时牌每张变成3点 = 15
        game.state.core = FateDominationDomain.reduce(game.state.core, {
            type: 'FATE_RULE_MODIFIER_ATTACHED',
            timestamp: 20,
            payload: {
                modifier: {
                    id: 'fate-battle-mod',
                    kind: 'power-transform',
                    source: { sourceId: 'card5', effectId: 'fate-battle', ownerId: '1', controllerId: '1', holderId: '1' },
                    selector: 'attack',
                    attackTypes: ['力量'],
                    target: 'all-locations',
                    operation: 'add',
                    value: 1,
                    duration: 'round-end',
                    originEventId: 'e1',
                },
            },
        });
        expect(calculateFatePower(game.state.core, '0', game.state.core.players['0'].activeAttackIds)).toBe(15);

        // 阿尔托莉雅风王结界（sc_saber_2）把同战场力量攻击威力变为0 -> 5张临时力量牌变为0
        const saberSkill = FATE_SERVANT_BY_ID['servant-saber'].skillCards?.find(s => s.id === 'sc_saber_2');
        expect(saberSkill?.name).toBe('风王结界');
        game.state.core.players['1'].locationId = 'miyama';
        game.state.core = FateDominationDomain.reduce(game.state.core, {
            type: 'FATE_RULE_MODIFIER_ATTACHED',
            timestamp: 30,
            payload: {
                modifier: {
                    id: 'invisible-air',
                    kind: 'power-transform',
                    source: { sourceId: 'sc_saber_2:0', effectId: 'invisible-air', ownerId: '1', controllerId: '1', holderId: '1' },
                    selector: 'attack',
                    target: 'opponents-at-location',
                    locationId: 'miyama',
                    attackTypes: ['力量'],
                    operation: 'set',
                    value: 0,
                    duration: 'round-end',
                    originEventId: 'e2',
                },
            },
        });
        expect(calculateFatePower(game.state.core, '0', game.state.core.players['0'].activeAttackIds)).toBe(0);
    });

    it('AI 能枚举并选择非取消的王之军势分配选项', () => {
        const game = setupIskandarArmy('army-ai-choice');
        game.apply({ type: 'PLAY_SKILL', playerId: '0', payload: { skillId: game.armySkill.id } });
        const legalActions = buildFateAiLegalActions({ playerId: '0', state: game.state });
        expect(legalActions.filter(item => item.kind === 'army-choice')).toHaveLength(6);
        expect(legalActions.some(item => item.kind === 'army-cancel')).toBe(true);

        const picked = chooseFateAiAction({
            gameId: 'fate-domination',
            playerId: '0',
            visibleState: game.state,
            legalActions,
        });
        const chosen = legalActions.find(item => item.actionId === picked?.actionId);
        expect(chosen?.kind).toBe('army-choice');
    });
});
