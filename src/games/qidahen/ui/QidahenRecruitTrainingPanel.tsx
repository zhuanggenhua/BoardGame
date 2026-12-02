import { useTranslation } from 'react-i18next';
import { getQidahenWheelRecruitTrainChoices } from '../domain/wheelRecruitTrain';
import type { QidahenCore } from '../domain/types';
import { UI_STYLE, UI_SURFACE } from './qidahenTheme';

/** 此处仅承接模式、追加费用和完成；地区与部队候选由地图本体承接。 */
export function QidahenRecruitTrainingPanel({ core, canChoose, onChoose, recommendedChoiceId, onTutorialPrevious }: {
    core: QidahenCore;
    canChoose: (choiceId: string) => boolean;
    onChoose: (choiceId: string) => void;
    recommendedChoiceId?: string;
    onTutorialPrevious?: () => void;
}) {
    const { t } = useTranslation('game-qidahen');
    const { t: tutorialText } = useTranslation('tutorial');
    const progress = core.wheelRecruitTrainProgress;
    if (!progress || progress.phase === 'payment') return null;
    const choosingTrainingTarget = progress.phase === 'choose-training-target' || progress.phase === 'extra-training-target';
    const standardProgress = t('board.wheelRecruitTrain.standardProgress', { completed: progress.actionsCompleted });
    const extraProgress = t('board.wheelRecruitTrain.extraProgress', { extra: progress.extraTrainingsCompleted });
    const controls = getQidahenWheelRecruitTrainChoices(core).filter(choice => choice.kind !== 'recruit-target' && choice.kind !== 'training-target');
    const label = (id: string) => t(id === 'action:recruit' ? 'board.wheelRecruitTrain.recruitAction'
        : id === 'action:train' ? 'board.wheelRecruitTrain.trainingAction'
            : id === 'extra-training' ? 'board.wheelRecruitTrain.extraTraining' : 'board.wheelRecruitTrain.finish');
    return <section className={`mb-3 ${choosingTrainingTarget ? 'mt-5 w-max max-w-full self-end' : 'w-full'} rounded-[8px] border p-3.5 text-[15px] leading-6`}
        data-testid="qidahen-wheel-recruit-train-selection" data-tutorial-id="qidahen-wheel-recruit-train-selection"
        style={{
            borderColor: UI_STYLE.goldRimSoft,
            background: UI_SURFACE.ebonyDrawer,
            color: UI_STYLE.mapIvory,
            boxShadow: '0 12px 26px rgba(10,6,3,0.46), inset 0 1px 0 rgba(255,236,196,0.14)',
        }}>
        <h2 className="text-[16px] font-black text-[#fff3d6]" data-testid="qidahen-wheel-recruit-train-header">{t(progress.phase === 'choose-recruit-target' ? 'board.wheelRecruitTrain.recruitTargetTitle'
            : choosingTrainingTarget ? 'board.wheelRecruitTrain.trainingTargetTitle'
                : progress.source === 'khan-edict' ? 'board.wheelRecruitTrain.khanTitle' : 'board.wheelRecruitTrain.title')}</h2>
        <div className="mt-1 text-[14px] text-[#e6cf9f]" data-testid="qidahen-wheel-recruit-train-progress">{choosingTrainingTarget ? <>
            <div>{standardProgress}</div>
            {(progress.extraTrainingsCompleted > 0 || progress.phase === 'extra-training-target') && <div>{extraProgress}</div>}
        </> : t('board.wheelRecruitTrain.progress', { standard: standardProgress, extra: extraProgress })}</div>
        {onTutorialPrevious ? <button type="button" data-testid="tutorial-previous-button" onClick={onTutorialPrevious}
            className="mt-2 min-h-10 rounded-[5px] border px-3 text-sm font-bold transition hover:brightness-110"
            style={{ borderColor: UI_STYLE.goldRimSoft, background: UI_SURFACE.ghostBronzeBtn, color: UI_STYLE.mapIvory }}>{tutorialText('overlay.previous')}</button> : null}
        {controls.length ? <div className="mt-3 grid grid-cols-2 gap-2">{controls.map(choice => {
            const isFinish = choice.id === 'finish';
            return <button key={choice.id} type="button"
                data-testid={`qidahen-wheel-recruit-train-choice-${encodeURIComponent(choice.id)}`}
                data-tutorial-id={`qidahen-wheel-recruit-train-choice-${encodeURIComponent(choice.id)}`}
                data-qidahen-tutorial-recommended={choice.id === recommendedChoiceId ? 'true' : undefined}
                disabled={!canChoose(choice.id)} onClick={() => onChoose(choice.id)}
                className="min-h-11 rounded-[5px] border px-3 py-2 text-left font-bold transition hover:brightness-105 disabled:opacity-40"
                style={{
                    borderColor: isFinish ? UI_STYLE.cinnabarRim : '#b59b73',
                    background: isFinish ? UI_SURFACE.cinnabarCta : UI_SURFACE.parchmentOption,
                    color: isFinish ? '#fff6e2' : UI_STYLE.ink,
                    boxShadow: isFinish ? '0 3px 10px rgba(10,5,2,0.35)' : '0 2px 5px rgba(10,6,3,0.18)',
                    outline: choice.id === recommendedChoiceId ? '3px solid #fff8dc' : undefined,
                    outlineOffset: 2,
                }}>{label(choice.id)}</button>;
        })}</div> : null}
    </section>;
}
