import type { TutorialManifest } from '../../engine/types';
export const UnmatchedTutorial: TutorialManifest = {
    id: 'unmatched-basic',
    steps: [
        { id: 'opening', content: 'game-unmatched:tutorial.steps.opening', position: 'center', requireAction: false, hideOverlay: true },
        { id: 'maneuver', content: 'game-unmatched:tutorial.steps.maneuver', position: 'bottom', requireAction: true, hideOverlay: true, advanceOnEvents: [{ type: 'UNMATCHED_CHOICE_APPLIED', match: { actionSummary: 'maneuver' } }] },
        { id: 'movement', content: 'game-unmatched:tutorial.steps.movement', position: 'bottom', requireAction: true, hideOverlay: true, advanceOnEvents: [{ type: 'UNMATCHED_CHOICE_APPLIED', match: { actionSummary: 'moveFighter' } }] },
        { id: 'attack', content: 'game-unmatched:tutorial.steps.attack', position: 'bottom', requireAction: true, hideOverlay: true, advanceOnEvents: [{ type: 'UNMATCHED_CHOICE_APPLIED', match: { actionSummary: 'attack' } }] },
        { id: 'defense', content: 'game-unmatched:tutorial.steps.defense', position: 'bottom', requireAction: true, hideOverlay: true, advanceOnEvents: [{ type: 'UNMATCHED_CHOICE_APPLIED', match: { actionSummary: 'ChooseDefense' } }] },
        { id: 'unity-completion', content: 'game-unmatched:tutorial.steps.opening', position: 'center', requireAction: true, hideOverlay: true },
    ],
};
export default UnmatchedTutorial;
