import { scenarioData } from './scenario-data.mjs';
export const challenges = scenarioData.challenges;
export function challengeConfig(slug, difficulty = 'normal', selectedDeck = 'AliceDeck') {
  const challenge = challenges.find(c => c.slug === slug);
  if (!challenge || !challenge.modes[difficulty]) throw new RangeError('未知挑战或难度');
  const mode = challenge.modes[difficulty];
  return { boardId: challenge.battlefield, decks: mode.duelPlayers.map((p,i) => p.deck ?? (i === 0 ? selectedDeck : 'MedusaDeck')), bot: true, seed: 42,
    challenge: { slug, difficulty, scenarioName: mode.scenarioName, mode } };
}
export function challengeUnlocked(challenge, difficulty, _completed = []) {
  // Phase 3 明确开放全部双难度；完成记录仍独立用于成就与通关标记。
  return Boolean(challenge.modes[difficulty] && verifiedRuleScenarios.has(challenge.slug));
}
export function completeChallenge(storage, scenarioName) {
  const completed = JSON.parse(storage.getItem('unmatched.challenges') ?? '[]');
  if (!completed.includes(scenarioName)) completed.push(scenarioName);
  storage.setItem('unmatched.challenges', JSON.stringify(completed)); return completed;
}

export const verifiedRuleScenarios = new Set(['endlessvoyage','coldcase','castlesiege','saltandsoil','bouncer','highground','methodsofmadness','ascreechofharpies','excaliburswrath','theturning','brothersoffury','princeofthieves','deepintotheforest','inhiding','hiddenknowledge','wonderland','vanishingpoint','hideandseek','barrageofarrows','emptyyourmind','flowlikewater','ontheropes','ropeadope']);
