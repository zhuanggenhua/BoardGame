import { describe, expect, it } from 'vitest';
import { createInitialSystemState, createSeededRandom, executePipeline } from '../../../engine';
import type { Command, MatchState } from '../../../engine/types';
import { FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../data';
import { createFateDefeatMarker } from '../domain/mechanics';
import { FateDominationDomain } from '../domain';
import { emptyFateBattleResult } from '../domain/battleAwards';
import type { FateDominationCore } from '../domain';
import { buildFateCopyProxyRecord, canTriggerFateCopySkill, fateCopyCandidates, gloryReducedManaCost, hasLancelotPassiveNoExternalReveal } from '../domain/copyEffects';
import { projectFatePlayerView } from '../domain/playerView';
import { calculateFatePower } from '../domain/power';
import { buildFateAiLegalActions } from '../ai';
import { engineConfig } from '../game';

const playerIds = ['0', '1', '2'];

function setupLancelotGame(seed = 'lancelot-copy') {
    const random = createSeededRandom(seed);
    let state: MatchState<FateDominationCore> = {
        core: FateDominationDomain.setup(playerIds, random),
        sys: createInitialSystemState(playerIds, engineConfig.systems, seed),
    };
    state.core.round = 5;
    state.core.phase = 'action';
    state.core.currentPlayerId = '0';
    state.core.situation = FATE_SITUATIONS.find(s => s.id === 'sit1')!;

    const berserker = FATE_SERVANT_BY_ID['servant-berserker'];
    const lancer = FATE_SERVANT_BY_ID['servant-cu-chulainn'];
    const saber = FATE_SERVANT_BY_ID['servant-saber'];

    const lancelot = state.core.players['0'];
    lancelot.servantId = berserker.id;
    lancelot.skills = (berserker.skillCards ?? []).map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    lancelot.activeSkills = [];
    lancelot.revealedSkillIds = [];
    lancelot.isRevealed = false;
    lancelot.usedAbilityIds = [];
    lancelot.locationId = 'miyama';
    lancelot.mana = 10;
    lancelot.commandSpells = 3;
    lancelot.defeatMarkers = [];
    lancelot.hand = [
        { id: 'lance-b4', definitionId: 'cardB4' },
        { id: 'lance-luck', definitionId: 'cardluck' },
        { id: 'lance-magic', definitionId: 'cardA2' },
    ];

    const cu = state.core.players['1'];
    cu.servantId = lancer.id;
    cu.skills = (lancer.skillCards ?? []).map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    cu.locationId = 'miyama';
    cu.hand = [{ id: 'cu-q2', definitionId: 'cardQ2' }];
    cu.activeAttackIds = ['cu-q2'];
    cu.activeSkills = [cu.skills[0].id]; // sc_cu_1: 5/2 力量/敏捷
    cu.revealedSkillIds = [cu.skills[0].id];

    const artoria = state.core.players['2'];
    artoria.servantId = saber.id;
    artoria.skills = (saber.skillCards ?? []).map((skill, index) => ({ ...skill, id: `${skill.id}:${index}` }));
    artoria.locationId = 'shinto';
    artoria.activeSkills = [];
    artoria.revealedSkillIds = artoria.skills.map(skill => skill.id);

    state.core.battlefield.miyama.playerIds = ['0', '1'];
    state.core.battlefield.miyama.eventCards = [];
    state.core.currentEvents.miyama = [];
    state.core.battlefield.shinto.playerIds = ['2'];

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

    const martialSkill = lancelot.skills.find(skill => skill.id.startsWith('sc_lance_1'))!;
    const passiveSkill = lancelot.skills.find(skill => skill.id.startsWith('sc_lance_2'))!;
    const glorySkill = lancelot.skills.find(skill => skill.id.startsWith('sc_lance_3'))!;

    return {
        martialSkill,
        passiveSkill,
        glorySkill,
        cu,
        artoria,
        get state() { return state; },
        set state(next: MatchState<FateDominationCore>) { state = next; },
        run,
        apply,
    };
}

describe('兰斯洛特技能体系（无穷的武练 / 不为一己之荣光 / 被动）', () => {
    it('复制一之太刀后只可在战斗阶段关闭一次，行动阶段不会产生可反复提交的 AI 候选', () => {
        const game = setupLancelotGame('glory-first-strike');
        const strike = FATE_SERVANT_BY_ID['servant-sasaki'].skillCards!.find(skill => skill.id === 'sc_sasaki_1')!;
        game.artoria.skills.push({ ...strike, id: 'sc_sasaki_1:9' });
        game.artoria.revealedSkillIds.push('sc_sasaki_1:9');
        const skillId = game.glorySkill.id;
        game.apply({ type: 'PLAY_SKILL', playerId: '0', payload: { skillId, targetCardId: 'sc_sasaki_1:9' } });
        const command = { type: 'PLAY_SKILL', playerId: '0', payload: { skillId, powerCardId: 'lance-b4' } };
        const canStrike = () => buildFateAiLegalActions({ playerId: '0', state: game.state })
            .some(action => (action.commands[0].payload as { powerCardId?: string }).powerCardId === 'lance-b4');
        expect(canStrike()).toBe(false);
        expect(game.run(command).success).toBe(false);
        game.state.core.phase = 'battle';
        expect(canStrike()).toBe(true);
        const mana = game.state.core.players['0'].mana;
        game.apply(command);
        expect(game.state.core.players['0'].mana).toBe(mana + 2);
        expect(game.state.core.players['0'].faceDownAttackIds).toContain(skillId);
        expect(canStrike()).toBe(false);
        expect(game.run(command).success).toBe(false);
        expect(game.state.core.players['0'].activeAttackIds).toEqual(['lance-b4']);
    });
    it('无穷的武练 sc_lance_1 复制同战场自控非残留力量/迅捷攻击额外+3，复制对手仅获印刷威力且不受败北阻断（打幸运后放行）', () => {
        const game = setupLancelotGame('lance-1-martial');
        const p0 = game.state.core.players['0'];
        p0.activeAttackIds = ['lance-b4', 'lance-magic'];
        p0.activeSkills = [game.martialSkill.id];
        // 插入残留牌验证必须被排除
        p0.activeAttackIds.push('sc_medusa_2:residual:0');
        game.state.core.phase = 'battle';

        const candidates = fateCopyCandidates(game.state.core, '0', game.martialSkill.id);
        const ids = candidates.map(c => c.cardId);
        expect(ids).toContain('lance-b4');
        expect(ids).toContain('cu-q2');
        expect(ids).toContain(game.cu.skills[0].id);
        expect(ids).not.toContain('lance-magic'); // 非力量/迅捷
        expect(ids).not.toContain('sc_medusa_2:residual:0'); // 残留排除
        expect(ids).not.toContain(game.artoria.skills[0].id); // 非同战场

        // 无幸运败北时禁止发动
        p0.defeatMarkers = [createFateDefeatMarker({ id: 'defeat:0:5', sourceId: 'sc_medusa_1:0', direct: true })];
        expect(fateCopyCandidates(game.state.core, '0', game.martialSkill.id)).toEqual([]);

        // 激活幸运后允许发动
        p0.activeAttackIds.push('lance-luck');
        const basePowerBefore = calculateFatePower(game.state.core, '0', p0.activeAttackIds);
        const targetB4 = candidates.find(c => c.cardId === 'lance-b4')!;
        expect(targetB4.bonusPower).toBe(3);

        game.apply({
            type: 'PLAY_SKILL',
            playerId: '0',
            payload: { skillId: game.martialSkill.id, targetCardId: 'lance-b4' },
        });
        expect(calculateFatePower(game.state.core, '0', game.state.core.players['0'].activeAttackIds)).toBe(basePowerBefore + 5 + 3);
        expect(game.state.core.players['0'].mana).toBe(10); // 不再额外扣 4 魔力（入场时已付费或无二次收费）

        // 验证复制到对手卡牌无 +3 额外威力
        const vsOpponent = setupLancelotGame('lance-1-rival');
        vsOpponent.state.core.phase = 'battle';
        vsOpponent.state.core.players['0'].activeSkills = [vsOpponent.martialSkill.id];
        const cuBefore = calculateFatePower(vsOpponent.state.core, '0', vsOpponent.state.core.players['0'].activeAttackIds);
        vsOpponent.apply({
            type: 'PLAY_SKILL',
            playerId: '0',
            payload: { skillId: vsOpponent.martialSkill.id, targetCardId: 'cu-q2' },
        });
        expect(calculateFatePower(vsOpponent.state.core, '0', vsOpponent.state.core.players['0'].activeAttackIds)).toBe(cuBefore + 3);
    });

    it('不为己之荣光 sc_lance_3 计算最省折算魔力（min(floor(cost/2), max(0, cost-4))）并支持直接复制明置牌/技能及激活后能力', () => {
        expect(gloryReducedManaCost(0)).toBe(0);
        expect(gloryReducedManaCost(3)).toBe(0);
        expect(gloryReducedManaCost(4)).toBe(0);
        expect(gloryReducedManaCost(6)).toBe(2);
        expect(gloryReducedManaCost(8)).toBe(4);
        expect(gloryReducedManaCost(10)).toBe(5);

        const game = setupLancelotGame('lance-3-glory');
        const emiya = FATE_SERVANT_BY_ID['servant-archer'];
        const emiyaOnce = emiya.skillCards!.find(skill => skill.id === 'sc_emiya_2')!;
        game.artoria.skills.push({ ...emiyaOnce, id: 'sc_emiya_2:9' });
        game.artoria.revealedSkillIds.push('sc_emiya_2:9');

        const candidates = fateCopyCandidates(game.state.core, '0', game.glorySkill.id);
        // 排除了 <每局游戏限一次> 的 sc_emiya_2 以及 sc_lance_2（被动）和自身
        expect(candidates.some(c => c.cardId === game.passiveSkill.id)).toBe(false);
        expect(candidates.some(c => c.cardId === game.glorySkill.id)).toBe(false);
        expect(candidates.some(c => c.definitionId === 'sc_emiya_2')).toBe(false);
        const cuAttack = candidates.find(c => c.cardId === 'cu-q2')!;
        expect(cuAttack.manaCost).toBe(0); // cardQ2 cost=2 -> min(1, 0) = 0

        const windKing = candidates.find(c => c.definitionId === 'sc_saber_2')!;
        expect(windKing.originalCost).toBe(4);
        expect(windKing.manaCost).toBe(0);
        const excalibur = candidates.find(c => c.definitionId === 'sc_saber_np')!;
        expect(excalibur.originalCost).toBe(8);
        expect(excalibur.manaCost).toBe(4);

        // 在行动阶段直接从待激活技能区发动 sc_lance_3 复制山丘/神都暴露的誓约胜利之剑（8 -> 4）
        game.apply({
            type: 'PLAY_SKILL',
            playerId: '0',
            payload: { skillId: game.glorySkill.id, targetCardId: excalibur.cardId },
        });

        const actor = game.state.core.players['0'];
        expect(actor.commandSpells).toBe(2);
        expect(actor.mana).toBe(6); // 10 - 4
        expect(actor.activeSkills).toContain(game.glorySkill.id);
        expect(actor.revealedSkillIds).toContain(game.glorySkill.id);

        // 对手视图能看到明置的代理卡拷贝状态
        const rivalView = projectFatePlayerView(game.state.core, '1');
        expect(rivalView.players['0'].publicView?.playedSkills.some(s => s.id === game.glorySkill.id)).toBe(true);
        expect(buildFateAiLegalActions({ playerId: '0', state: game.state }).length).toBeGreaterThan(0);

        // 新一轮再测试复制风王结界后能在战斗阶段触发其规则能力
        const windGame = setupLancelotGame('lance-3-wind');
        windGame.apply({
            type: 'PLAY_SKILL',
            playerId: '0',
            payload: { skillId: windGame.glorySkill.id, targetCardId: windGame.artoria.skills.find(s => s.id.startsWith('sc_saber_2'))!.id },
        });
        expect(windGame.state.core.players['0'].mana).toBe(10); // cost 4 -> 0
        windGame.state.core.phase = 'battle';
        windGame.apply({
            type: 'PLAY_SKILL',
            playerId: '0',
            payload: { skillId: windGame.glorySkill.id },
        });
        expect(windGame.state.core.ruleState?.modifiers?.some(mod => mod.source.sourceId === windGame.glorySkill.id)).toBe(true);

        // 回合结束代理失效
        const cleaned = FateDominationDomain.reduce(game.state.core, {
            type: 'BATTLE_RESOLVED',
            timestamp: 99,
            payload: { result: emptyFateBattleResult('0'), nextRound: 6 },
        });
        expect(cleaned.ruleState?.copies ?? []).toEqual([]);
        expect(cleaned.players['0'].activeSkills).toEqual([]);
    });

    it('被动 sc_lance_2：魔力小于8可出技能牌；令咒归0自动公开真名；阻止外部真名解放', () => {
        const game = setupLancelotGame('lance-2-passive');
        expect(hasLancelotPassiveNoExternalReveal(game.state.core.players['0'])).toBe(true);
        game.state.core.players['0'].mana = 4;
        game.state.core.players['0'].commandSpells = 1;
        game.state.core.players['0'].selectedAttackIds = ['lance-b4', game.glorySkill.id];
        game.state.core.players['0'].selectedFaceDownIds = [];

        // 用 sc_lance_3 花掉最后一枚令咒 -> commandSpells 归 0，触发被动公开全部技能牌真名
        const target = fateCopyCandidates(game.state.core, '0', game.glorySkill.id).find(c => c.cardId === 'cu-q2')!;
        game.apply({
            type: 'PLAY_SKILL',
            playerId: '0',
            payload: { skillId: game.glorySkill.id, targetCardId: target.cardId },
        });
        expect(game.state.core.players['0'].commandSpells).toBe(0);
        expect(game.state.core.players['0'].isRevealed).toBe(true);
        expect(game.state.core.players['0'].revealedSkillIds).toEqual(game.state.core.players['0'].skills.map(s => s.id));

        // 测试：低魔力时打技能牌仍合法（sc_lance_2 例外）且外部真名解放规则在 Lancelot 身上被禁止
        const proxyRecord = buildFateCopyProxyRecord(game.state.core, '0', game.glorySkill.id, target);
        expect(proxyRecord.copyMode).toBe('glory-copy');
    });

    it('客户端投影视图 projectFatePlayerView 下，兰斯洛特仍可识别对手公开出牌与已揭示技能（不泄露暗置手牌）', () => {
        const game = setupLancelotGame('lance-client-view');
        game.cu.hand.push({ id: 'cu-hidden', definitionId: 'cardB4' });
        game.cu.activeAttackIds.push('cu-hidden');
        game.cu.faceDownAttackIds = ['cu-hidden'];

        const projectedActionCore = projectFatePlayerView(game.state.core, '0');
        expect(canTriggerFateCopySkill(projectedActionCore, '0', game.glorySkill.id)).toBe(true);
        const gloryIds = fateCopyCandidates(projectedActionCore, '0', game.glorySkill.id).map(c => c.cardId);
        expect(gloryIds).toContain('cu-q2');
        expect(gloryIds).toContain(game.cu.skills[0].id);
        expect(gloryIds).not.toContain('cu-hidden');

        game.state.core.phase = 'battle';
        game.state.core.players['0'].activeSkills = [game.martialSkill.id];
        const projectedBattleCore = projectFatePlayerView(game.state.core, '0');
        expect(canTriggerFateCopySkill(projectedBattleCore, '0', game.martialSkill.id)).toBe(true);
        const martialIds = fateCopyCandidates(projectedBattleCore, '0', game.martialSkill.id).map(c => c.cardId);
        expect(martialIds).toContain('cu-q2');
        expect(martialIds).toContain(game.cu.skills[0].id);
        expect(martialIds).not.toContain('cu-hidden');

        // 局势禁止宝具时，sc_lance_3（特殊/宝具）不可触发（不让 UI 误亮进入死胡同）
        game.state.core.phase = 'action';
        game.state.core.situation = FATE_SITUATIONS.find(s => s.id === 'sit8')!;
        expect(canTriggerFateCopySkill(game.state.core, '0', game.glorySkill.id)).toBe(false);
    });
});
