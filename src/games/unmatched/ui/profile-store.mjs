export const SETTINGS_DEFAULTS = Object.freeze({ locale: 'zh-CN', volume: 75, music: 75, animationSpeed: 1, hints: true, shadows: true, loweredHand: true, fighterBorderHighlights: false });
export function readStored(storage, key, fallback) {
  const raw = storage.getItem(key);
  if (!raw) return structuredClone(fallback);
  try { return JSON.parse(raw); } catch { return structuredClone(fallback); }
}
export function loadSettings(storage) { return { ...SETTINGS_DEFAULTS, ...readStored(storage, 'unmatched.settings', {}) }; }
export function saveSettings(storage, settings) { storage.setItem('unmatched.settings', JSON.stringify(settings)); }
export function recordResult(storage, result) {
  const history = readStored(storage, 'unmatched.history', []);
  if (result.matchId && history.some(entry => entry.matchId === result.matchId)) return summarizeStats(history);
  history.unshift({ ...result, date: new Date().toISOString() });
  storage.setItem('unmatched.history', JSON.stringify(history)); return summarizeStats(history);
}
export function summarizeStats(history) {
  const heroes = {}, maps = {};
  for (const r of history) {
    const h = heroes[r.hero] ??= { matches: 0, wins: 0 }; h.matches++; h.wins += Number(r.won);
    maps[r.board] = (maps[r.board] ?? 0) + 1;
  }
  return { matches: history.length, wins: history.filter(r => r.won).length, losses: history.filter(r => !r.won).length, heroes, maps,
    ...Object.fromEntries(['heroesDefeated', 'sidekicksDefeated', 'cardsPlayed'].map(key => [key, history.reduce((sum, row) => sum + (Number(row[key]) || 0), 0)])),
    favoriteHero: Object.keys(heroes).sort((a,b) => heroes[b].matches - heroes[a].matches)[0],
    favoriteMap: Object.keys(maps).sort((a,b) => maps[b] - maps[a])[0], history };
}
export function getAchievements(stats, completedChallenges = []) {
  const definitions = [
    ['first-match', 1, stats.matches], ['first-win', 1, stats.wins], ['wins', 10, stats.wins],
    ['heroes', 3, Object.values(stats.heroes).filter(hero => hero.wins > 0).length],
    ['challenges', 5, new Set(completedChallenges).size], ['cards', 100, stats.cardsPlayed],
    ['defeats', 10, stats.heroesDefeated + stats.sidekicksDefeated],
  ];
  return definitions.map(([id, target, progress]) => ({ id, target, progress, unlocked: progress >= target }));
}
