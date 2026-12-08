import { describe, expect, it } from 'vitest';
import { recordResult, summarizeStats, getAchievements } from '../ui/profile-store.mjs';
import { loadGameData } from '../data/gameDataLoader';
import { advanceMatch, applyDamageToFighter, createMatch, getMatchSnapshot, submitChoice } from '../domain/engine/engine/match.mjs';

describe('对局记录', () => {
  it('同一对局重复结算只计一次，累计实际统计并保留旧记录', () => {
    const storage = { data: new Map<string, string>(), getItem(key: string) { return this.data.get(key) ?? null; }, setItem(key: string, value: string) { this.data.set(key, value); } };
    const result = { matchId: 'room-1:0', hero: 'Alice', board: 'Marmoreal', won: true, heroesDefeated: 1, sidekicksDefeated: 2, cardsPlayed: 4 };
    recordResult(storage, result);
    const stats = recordResult(storage, result);
    expect(stats).toMatchObject({ matches: 1, wins: 1, heroesDefeated: 1, sidekicksDefeated: 2, cardsPlayed: 4 });
    expect(summarizeStats([{ hero: 'Alice', board: 'Marmoreal', won: false }])).toMatchObject({ cardsPlayed: 0, losses: 1 });
  });
  it('成就基于记录及挑战完成数计算进度', () => {
    const stats = summarizeStats([{ hero: 'Alice', board: 'Marmoreal', won: true, cardsPlayed: 3 }]);
    const achievements = getAchievements(stats, ['challenge-a']);
    expect(achievements.find((a: { id: string }) => a.id === 'first-win')).toMatchObject({ progress: 1, target: 1, unlocked: true });
    expect(achievements.find((a: { id: string }) => a.id === 'challenges')).toMatchObject({ progress: 1, unlocked: false });
  });
  it('真实伤害击败对方随从和英雄时归属于伤害来源', () => {
    const match = createMatch({ gameData: loadGameData(), autoPlaceFighters: true, players: [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }] });
    advanceMatch(match);
    const fighters = [...match.entitiesById.values()] as any[];
    const source = fighters.find(f => f.ownerId === 'P1' && f.entityName === 'Hero');
    const sidekick = fighters.find(f => f.ownerId === 'P2' && f.entityName === 'Sidekick');
    const hero = fighters.find(f => f.ownerId === 'P2' && f.entityName === 'Hero');
    applyDamageToFighter(match, { source, target: sidekick, amount: 100 });
    applyDamageToFighter(match, { source, target: hero, amount: 100 });
    expect(getMatchSnapshot(match, 'P1').stats.P1).toMatchObject({ heroesDefeated: 1, sidekicksDefeated: 1 });
  });
  it('通过正式行动打出计策牌后累计出牌数', () => {
    const players = [{ id: 'P1', deckId: 'AliceDeck' }, { id: 'P2', deckId: 'MedusaDeck' }];
    const match = createMatch({ gameData: loadGameData(), seed: 1, autoPlaceFighters: true, players });
    advanceMatch(match);
    submitChoice(match, { optionId: match.pendingSelection.options[0].id });
    const action = match.pendingSelection.options.find((option: { kind: string }) => option.kind === 'scheme');
    expect(action).toBeDefined();
    submitChoice(match, { kind: 'scheme', cardId: action.cardId, casterId: action.casterIds[0] });
    expect(getMatchSnapshot(match, 'P1').stats.P1.cardsPlayed).toBe(1);
  });
});
