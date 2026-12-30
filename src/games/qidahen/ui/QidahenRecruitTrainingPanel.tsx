import { useTranslation } from 'react-i18next';
import { getQidahenWheelRecruitTrainChoices } from '../domain/wheelRecruitTrain';
import type { QidahenCore } from '../domain/types';


/** 选兵时保留地图中心，轮盘承担进度；教程负责解释选择。 */
export function RecruitMapProgress({core, guided}: {core: QidahenCore; guided: boolean}) {
    const {t} = useTranslation('game-qidahen');
    const progress = core.wheelRecruitTrainProgress;
    if (!progress) return null;
    const title = progress.phase === 'replace-recruit' ? 'board.wheelRecruitTrain.replaceTargetTitle'
        : progress.phase === 'choose-recruit-target' ? 'board.wheelRecruitTrain.recruitTargetTitle'
        : 'board.wheelRecruitTrain.trainingTargetTitle';
    return <section className="qh-training-progress" data-testid="qidahen-wheel-recruit-train-selection"
        data-tutorial-id="qidahen-wheel-recruit-train-selection">
        {!guided && <strong data-testid="qidahen-wheel-recruit-train-header">{t(title)}</strong>}
        <div role="status" data-testid="qidahen-wheel-recruit-train-progress">
            {t('board.wheelRecruitTrain.standardProgress', {completed:progress.actionsCompleted})}
            {progress.extraTrainingsCompleted > 0 && <> · {t('board.wheelRecruitTrain.extraProgress', {extra:progress.extraTrainingsCompleted})}</>}
        </div>
    </section>;
}

/** 此处仅承接模式、追加费用和完成；地区与部队候选由地图本体承接。 */
export function QidahenRecruitTrainingPanel({ core, canChoose, onChoose, recommendedChoiceId }: {
    core: QidahenCore;
    canChoose: (choiceId: string) => boolean;
    onChoose: (choiceId: string) => void;
    recommendedChoiceId?: string;
}) {
    const { t } = useTranslation('game-qidahen');
    const progress = core.wheelRecruitTrainProgress;
    if (!progress || progress.phase === 'payment') return null;
    if (progress.phase !== 'choose-recruit-kind' && progress.phase !== 'choose-action') return null;
    const standardProgress = t('board.wheelRecruitTrain.standardProgress', { completed: progress.actionsCompleted });
    const extraProgress = t('board.wheelRecruitTrain.extraProgress', { extra: progress.extraTrainingsCompleted });
    const controls = getQidahenWheelRecruitTrainChoices(core).filter(choice => choice.kind !== 'recruit-target' && choice.kind !== 'training-target' && choice.kind !== 'replace-recruit');
    const label = (id: string) => t(id === 'action:recruit' ? 'board.wheelRecruitTrain.recruitAction'
        : id === 'action:train' ? 'board.wheelRecruitTrain.trainingAction'
            : id === 'extra-training' ? 'board.wheelRecruitTrain.extraTraining' : 'board.wheelRecruitTrain.finish');
    return <section className="qh-decision" data-testid="qidahen-wheel-recruit-train-selection" data-tutorial-id="qidahen-wheel-recruit-train-selection">
        <h2 className="text-[16px] font-black text-[#fff3d6]" data-testid="qidahen-wheel-recruit-train-header">{progress.phase === 'choose-recruit-kind' ? core.regions.find(r=>r.id===progress.recruitDestination)?.name+' · 选择兵种' : t(progress.source === 'khan-edict' ? 'board.wheelRecruitTrain.khanTitle' : 'board.wheelRecruitTrain.title')}</h2>
        <div className="mt-1 text-[14px] text-[#e6cf9f]" data-testid="qidahen-wheel-recruit-train-progress">{t('board.wheelRecruitTrain.progress', { standard: standardProgress, extra: extraProgress })}</div>
        {controls.length ? <div className="mt-3 grid grid-cols-2 gap-2">{controls.map(choice => {
            const isFinish = choice.id === 'finish';
            return <button key={choice.id} type="button"
                data-testid={`qidahen-wheel-recruit-train-choice-${encodeURIComponent(choice.id)}`}
                data-tutorial-id={`qidahen-wheel-recruit-train-choice-${encodeURIComponent(choice.id)}`}
                data-qidahen-tutorial-recommended={choice.id === recommendedChoiceId ? 'true' : undefined}
                disabled={!canChoose(choice.id)} onClick={() => onChoose(choice.id)}
                className="qh-alternative" data-finish={isFinish || undefined}>{choice.kind==='recruit-kind'?choice.label:label(choice.id)}</button>;
        })}</div> : null}
    </section>;
}
