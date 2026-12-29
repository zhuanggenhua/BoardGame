import type { QidahenFactionId, QidahenWheelMoveChoice, QidahenScenarioId } from './types';

const QIDAHEN_WHEEL_MOVE_CHOICES: QidahenWheelMoveChoice[] = [
    { id: 'move-1-free', label: '免费走 1', steps: 1, drawText: '对手不抽牌' },
    { id: 'move-2-one-opponent', label: '一名对手抽 2，走 2', steps: 2, drawText: '指定的对手抽 2' },
    { id: 'move-3-all-opponents', label: '所有对手抽 2，走 3', steps: 3, drawText: '每名对手各抽 2' },
];

export const getQidahenWheelMoveChoices = (scenarioId?: QidahenScenarioId): QidahenWheelMoveChoice[] => (
    QIDAHEN_WHEEL_MOVE_CHOICES.map(choice => scenarioId === 'dingmao-rebellion-1627' && choice.steps === 1
        ? { ...choice, singleStepDraw: 1, label: '对手抽 1，走 1', drawText: '对手抽 1' } : { ...choice })
);

export const getQidahenWheelMoveById = (
    moveId: string,
): QidahenWheelMoveChoice | undefined => (
    QIDAHEN_WHEEL_MOVE_CHOICES.find((choice) => choice.id === moveId)
);

export const buildQidahenWheelMoveSummary = (
    moveId: string,
    opponentFactionId?: QidahenFactionId,
    opponentFactionName?: string,
    scenarioId?: QidahenScenarioId,
): string => {
    const move = getQidahenWheelMoveChoices(scenarioId).find(choice => choice.id === moveId) ?? QIDAHEN_WHEEL_MOVE_CHOICES[0];
    const drawText = move.id === 'move-2-one-opponent' && opponentFactionId
        ? `${opponentFactionName ?? opponentFactionId} 抽 2`
        : move.drawText;
    return `${move.label}：${drawText}`;
};
