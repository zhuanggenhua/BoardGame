import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';

export function FateSakuraStatus({ blackMud, grail }: { blackMud?: boolean; grail?: boolean }) {
    const { t } = useTranslation('game-fate-domination');
    if (!blackMud && !grail) return null;
    const badge = (asset: string, label: string, rule: string) =>
        <span className={`fd-orb ${asset}`} role="img" tabIndex={0} aria-label={label} title={label}>
            <OptimizedImage src={`fate-domination/master-components/m_sakura/${asset}`} alt=""/>
            <span className="fd-orb-tip" role="tooltip"><b>{label}</b> {rule}</span>
        </span>;
    return <span className="fd-sakura-status" role="status">
        {blackMud && badge('black-mud', t('ui.blackMud.active'), t(grail ? 'ui.blackMud.infinite' : 'ui.blackMud.rule'))}
        {grail && badge('corrupted-grail', t('ui.blackMud.grailActive'), t('ui.blackMud.infinite'))}
    </span>;
}
