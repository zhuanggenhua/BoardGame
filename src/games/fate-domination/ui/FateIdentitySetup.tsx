import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Check, Maximize2 } from 'lucide-react';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import { ImplementationStatusRibbon } from '../../../components/game/framework/ImplementationStatusRibbon';
import { FATE_MASTERS, FATE_SERVANTS } from '../data';
import { FATE_MASTER_REFERENCE_COMPONENTS } from '../data/masterReferenceComponents';
import './identity-setup.css';

type IdentityKind = 'master' | 'servant';
interface Props {
    masterId: string;
    servantId: string;
    masterCandidateIds?: readonly string[];
    servantCandidateIds?: readonly string[];
    available: (kind: IdentityKind, id: string) => boolean;
    onInspect: (asset: string, name: string) => void;
    onConfirm: (identities: { masterId: string; servantId: string }) => void;
    confirmEnabled: boolean;
}

type ReferenceKind = 'identity' | 'ability' | 'state' | 'resource' | 'item' | 'skill-attack' | 'attack' | 'independent-deck' | 'ascension' | 'seal' | 'servant-skill';
interface ReferenceCard { id: string; name: string; assetPath: string; kind: ReferenceKind; backAssetPath?: string }

/** 选择资料只读原卡，不把关联物件当作开局已持有或已激活的对局状态。 */
export function FateIdentitySetup({ masterId, servantId, masterCandidateIds, servantCandidateIds, available, onInspect, onConfirm, confirmEnabled }: Props) {
    const { t } = useTranslation('game-fate-domination');
    const [kind, setKind] = useState<IdentityKind>('master');
    const [chosen, setChosen] = useState<Partial<Record<IdentityKind, string>>>({});
    const [reading, setReading] = useState<{scope: string; id: string; back: boolean} | null>(null);
    const masterCandidates = masterCandidateIds?.length
        ? masterCandidateIds.map(id => FATE_MASTERS.find(item => item.id === id)).filter((item): item is (typeof FATE_MASTERS)[number] => Boolean(item))
        : FATE_MASTERS;
    const servantCandidates = servantCandidateIds?.length
        ? servantCandidateIds.map(id => FATE_SERVANTS.find(item => item.id === id)).filter((item): item is (typeof FATE_SERVANTS)[number] => Boolean(item))
        : FATE_SERVANTS;
    const master = masterCandidates.find(item => item.id === (chosen.master ?? masterId)) ?? masterCandidates[0] ?? FATE_MASTERS.find(item => item.id === masterId)!;
    const servant = servantCandidates.find(item => item.id === (chosen.servant ?? servantId)) ?? servantCandidates[0] ?? FATE_SERVANTS.find(item => item.id === servantId)!;
    const candidates = kind === 'master' ? masterCandidates : servantCandidates;
    const isDraftPool = kind === 'master' ? Boolean(masterCandidateIds?.length) : Boolean(servantCandidateIds?.length);
    const identity = kind === 'master' ? master : servant;
    const scope = `${kind}:${identity.id}`;
    const references: ReferenceCard[] = [
        {id:'identity',name:identity.name,assetPath:identity.assetPath,kind:'identity'},
        ...(kind === 'master' ? FATE_MASTER_REFERENCE_COMPONENTS[master.id] : (servant.skillCards ?? []).map((skill,index)=>({
            id:skill.id!,name:skill.name,assetPath:servant.skillAssetPaths[index],kind:'servant-skill' as const,
        }))),
    ];
    const current = references.find(card => reading?.scope === scope && card.id === reading.id) ?? references[0];
    const back = reading?.scope === scope && reading.id === current.id && reading.back && current.backAssetPath;
    const image = back ? current.backAssetPath! : current.assetPath;
    const referenceLabels: Record<ReferenceKind, string> = {
        identity: t('ui.identitySetup.references.identity'), ability: t('ui.identitySetup.references.ability'),
        state: t('ui.identitySetup.references.state'), resource: t('ui.identitySetup.references.resource'),
        item: t('ui.identitySetup.references.item'), 'skill-attack': t('ui.identitySetup.references.skillAttack'),
        attack: t('ui.identitySetup.references.attack'), 'independent-deck': t('ui.identitySetup.references.independentDeck'),
        ascension: t('ui.identitySetup.references.ascension'), seal: t('ui.identitySetup.references.seal'),
        'servant-skill': t('ui.identitySetup.references.servantSkill'),
    };
    const roleLabel = kind === 'master' ? t('ui.identitySetup.master') : t('ui.identitySetup.servant');
    const inProgress = t('common:status_tags.under_construction');
    return <section className={`fd-identity-setup${isDraftPool ? ' fd-identity-setup--draft' : ''}`} aria-label={t('ui.identitySetup.dialogLabel')} data-tutorial-id="fate-setup">
        <header className="fd-identity-heading">
            <div className="fd-identity-heading-main">
                <h1>{t('ui.identitySetup.title')}</h1>
                <nav role="tablist" aria-label={t('ui.identitySetup.identityType')}>
                    {(['master', 'servant'] as const).map(role => <button key={role} type="button" role="tab" aria-selected={kind === role} onClick={() => setKind(role)}>
                        {t(`ui.identitySetup.${role}`)}{chosen[role] && <Check size={15} aria-hidden="true"/>}
                    </button>)}
                </nav>
            </div>
            {isDraftPool && <p className="fd-identity-draft-hint">
                {t(kind === 'master' ? 'ui.identitySetup.chooseMasterDraft' : 'ui.identitySetup.chooseServantDraft', { count: candidates.length })}
            </p>}
        </header>
        {isDraftPool ? (
            <div className="fd-identity-draft-stage">
                <div className="fd-identity-draft-cards" role="tabpanel" data-count={candidates.length}
                    aria-label={kind === 'master' ? t('ui.identitySetup.masterCandidates') : t('ui.identitySetup.servantCandidates')}>
                    {candidates.map(candidate => {
                        const name = candidate.name;
                        const enabled = available(kind, candidate.id);
                        const selected = chosen[kind] === candidate.id;
                        const label = t('ui.identitySetup.selectCandidate', { role: roleLabel, name });
                        return <div key={candidate.id} className={`fd-identity-draft-slot${selected ? ' is-selected' : ''}${!enabled ? ' is-disabled' : ''}`}>
                            <div className="fd-identity-draft-slot-top">
                                {selected && <span className="fd-identity-draft-badge"><Check size={13} aria-hidden="true"/>{t('ui.identitySetup.selectedBadge')}</span>}
                                {!enabled && <span className="fd-identity-draft-badge is-taken">{t('ui.identitySetup.takenBadge')}</span>}
                            </div>
                            <div className="fd-identity-draft-card-wrap">
                                <button type="button" className="fd-identity-candidate fd-identity-draft-card"
                                    data-testid={`fate-setup-${kind}-${candidate.id}`} aria-label={label}
                                    aria-description={candidate.implementationStatus ? inProgress : undefined}
                                    aria-pressed={selected} disabled={!enabled}
                                    onClick={() => setChosen(current => ({ ...current, [kind]: candidate.id }))}>
                                    <OptimizedImage src={candidate.assetPath} alt={name}/>
                                    {candidate.implementationStatus && <ImplementationStatusRibbon
                                        label={inProgress} unit="clamp(10px, 1.5vh, 15px)"
                                        testId={`fate-identity-status-${candidate.id}`}
                                    />}
                                </button>
                                <button type="button" className="fd-identity-draft-zoom"
                                    aria-label={t('ui.identitySetup.enlargeCard', { name, side: '' })}
                                    onClick={() => onInspect(candidate.assetPath, name)}>
                                    <Maximize2 size={15} aria-hidden="true"/>
                                </button>
                            </div>
                        </div>;
                    })}
                </div>
                <section className="fd-identity-draft-shelf" aria-label={kind === 'master' ? t('ui.identitySetup.masterReferences') : t('ui.identitySetup.servantReferences')} data-testid="fate-identity-references" data-master-id={kind === 'master' ? master.id : undefined}>
                    <div className="fd-identity-draft-shelf-head">
                        <h3>{t(kind === 'master' ? 'ui.identitySetup.masterReferences' : 'ui.identitySetup.servantReferences')}</h3>
                        <span>{roleLabel}：{identity.name}</span>
                    </div>
                    <div className="fd-identity-draft-references">{references.map(card => <button key={card.id} type="button" className="fd-identity-draft-ref"
                        data-testid={`fate-identity-reference-${card.id}`} data-reference-kind={card.kind}
                        aria-label={t('ui.identitySetup.readCard', { name: card.name })}
                        onClick={() => onInspect(card.assetPath, card.name)}>
                        <OptimizedImage key={card.assetPath} src={card.assetPath} alt=""/>
                        <div className="fd-identity-draft-ref-meta">
                            <b>{card.name}</b>
                            <span>{referenceLabels[card.kind]}</span>
                        </div>
                    </button>)}</div>
                </section>
            </div>
        ) : (
            <div className="fd-identity-workspace">
                <section className="fd-identity-roster" aria-label={t('ui.identitySetup.roster')}>
                    <p>{t(kind === 'master' ? 'ui.identitySetup.chooseMaster' : 'ui.identitySetup.chooseServant')}</p>
                    <div className="fd-identity-candidates" role="tabpanel" aria-label={kind === 'master' ? t('ui.identitySetup.masterCandidates') : t('ui.identitySetup.servantCandidates')}>
                        {candidates.map(candidate => {
                            const name = candidate.name;
                            const enabled = available(kind, candidate.id);
                            const label = t('ui.identitySetup.selectCandidate', { role: roleLabel, name });
                            return <button key={candidate.id} type="button" className="fd-identity-candidate"
                                data-testid={`fate-setup-${kind}-${candidate.id}`} aria-label={label}
                                aria-description={candidate.implementationStatus ? inProgress : undefined}
                                aria-pressed={chosen[kind] === candidate.id} disabled={!enabled} onClick={() => setChosen(current => ({ ...current, [kind]: candidate.id }))}>
                                <div className="fd-identity-candidate-art">
                                    <OptimizedImage src={candidate.assetPath} alt=""/>
                                    {candidate.implementationStatus && <ImplementationStatusRibbon
                                        label={inProgress} unit="clamp(10px, 1.5vh, 15px)"
                                        testId={`fate-identity-status-${candidate.id}`}
                                    />}
                                </div>
                                <span>{name}</span>
                            </button>;
                        })}
                    </div>
                </section>
                <section className="fd-identity-reader" aria-label={t('ui.identitySetup.currentCharacter')}>
                    <h2>{identity.name}</h2>
                    <button type="button" className="fd-identity-reader-art" aria-label={t('ui.identitySetup.enlargeCard', { name: current.name, side: back ? t('ui.identitySetup.cardBackSide') : '' })} onClick={() => onInspect(image,current.name)}>
                        <OptimizedImage key={image} src={image} alt={current.name}/>
                        <Maximize2 size={18} aria-hidden="true"/>
                    </button>
                    {current.backAssetPath && <button type="button" className="fd-identity-flip" onClick={() => setReading({scope,id:current.id,back:!back})}>{back ? t('ui.identitySetup.viewFront') : t('ui.identitySetup.viewBack')}</button>}
                </section>
                <section className="fd-identity-reference-shelf" aria-label={kind === 'master' ? t('ui.identitySetup.masterReferences') : t('ui.identitySetup.servantReferences')} data-testid="fate-identity-references" data-master-id={kind === 'master' ? master.id : undefined}>
                    <h3>{t(kind === 'master' ? 'ui.identitySetup.masterReferences' : 'ui.identitySetup.servantReferences')}</h3>
                    <div className="fd-identity-references">{references.map(card=><button key={card.id} type="button" className="fd-identity-reference"
                        data-testid={`fate-identity-reference-${card.id}`} data-reference-kind={card.kind}
                        aria-label={t('ui.identitySetup.readCard', { name: card.name })} aria-pressed={current.id===card.id}
                        onClick={()=>setReading({scope,id:card.id,back:false})}>
                        <OptimizedImage key={card.assetPath} src={card.assetPath} alt=""/>
                        <b>{card.name}</b>
                        <span>{referenceLabels[card.kind]}</span>
                    </button>)}</div>
                </section>
            </div>
        )}
        <footer className="fd-identity-footer">
            <div className="fd-identity-party" aria-label={t('ui.identitySetup.selectedIdentities')}>
                <span>{t('ui.identitySetup.master')} <b>{chosen.master ? master.name : t('ui.identitySetup.notSelected')}</b></span>
                <span>{t('ui.identitySetup.servant')} <b>{chosen.servant ? servant.name : t('ui.identitySetup.notSelected')}</b></span>
            </div>
            {chosen.master && !chosen.servant && kind === 'master'
                ? <button type="button" className="fd-identity-confirm" onClick={() => setKind('servant')}>{t('ui.identitySetup.servant')}<ArrowRight size={20}/></button>
                : <button type="button" className="fd-identity-confirm" data-testid="fate-domination-primary-action"
                    disabled={!confirmEnabled || !chosen.master || !chosen.servant}
                    onClick={() => onConfirm({masterId: master.id, servantId: servant.id})}>{t('ui.identitySetup.complete')}<ArrowRight size={20}/></button>}
        </footer>
    </section>;
}
