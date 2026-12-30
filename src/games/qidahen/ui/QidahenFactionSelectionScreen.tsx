import { Envoy } from './CampaignDecision';
import { QidahenArmyBlock } from './QidahenArmyBlock';
import { openingRoster, type Deployment } from '../domain/setupTroopChoices';
import { getQidahenTroopKindLabel } from '../domain/troopStacks';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import './opening.css';
import { applyQidahenScenarioRuntimeRegionPreset } from '../domain/scenarioRuntimeRegionPresets';
import { createInitialRuntimeRegionSummaries } from '../domain/initialCoreSeeds';
import type { QidahenCore, QidahenFactionId, QidahenScenarioId } from '../domain/types';
import { getQidahenScenarioPreset } from '../domain/scenarioPresets';
import {
    QIDAHEN_SCENARIO_SETUP_OPTIONS,
    getQidahenPlayableFactions,
    getQidahenScenarioVoteMeta,
} from '../roomSetup';
import { getQidahenScenarioCardPreview } from './setupCardPreviews';
import {
    QIDAHEN_FACTION_SELECT_COPY,
    QIDAHEN_FACTION_SELECT_IDS,
    QIDAHEN_SCENARIO_SHORT_NAME,
} from './factionSelectionCopy';

export const QidahenFactionSelectionScreen: React.FC<{
    drawMap: (regions: QidahenCore['regions'], faction: QidahenFactionId | null) => React.ReactNode;
    core: QidahenCore;
    playerID: string | null;
    playerNamesById: Record<string, string>;
    locale?: string;
    onCastScenarioVote: (scenarioId: QidahenScenarioId | null) => void;
    onSelectFaction: (factionId: QidahenFactionId, deployment: Deployment) => void;
}> = ({
    core, drawMap,
    playerID,
    playerNamesById,
    locale,
    onCastScenarioVote,
    onSelectFaction,
}) => {
    const { t } = useTranslation('game-qidahen');
    const scenarioVote = core.scenarioVote;
    const selectionState = core.factionSelection;
    const scenarioVotePending = scenarioVote != null;
    const factionSelectionPending = selectionState != null;
    const isHostViewer = scenarioVotePending && playerID === scenarioVote.hostPlayerId;
    const ownSelection = playerID ? selectionState?.selections[playerID] ?? null : null;
    const playableScenarioIds = new Set((scenarioVote?.options ?? []).map((option) => option.scenarioId));
    const scenarioOptions = QIDAHEN_SCENARIO_SETUP_OPTIONS.map((setupOption) => {
        const scenarioId = setupOption.value as QidahenScenarioId;
        const meta = getQidahenScenarioVoteMeta(scenarioId);
        return {
            scenarioId,
            label: QIDAHEN_SCENARIO_SHORT_NAME[scenarioId],
            fullLabel: meta.label,
            supportedPlayerCounts: meta.supportedPlayerCounts,
            isPlayable: scenarioVotePending ? playableScenarioIds.has(scenarioId) : scenarioId === core.scenarioId,
        };
    });
    const defaultDraftScenarioId = scenarioVotePending
        ? (scenarioOptions.find((option) => option.isPlayable)?.scenarioId ?? core.scenarioId)
        : core.scenarioId;
    const [deploying, setDeploying] = React.useState(false);
    const [drafts, setDrafts] = React.useState<Partial<Record<QidahenFactionId, Deployment>>>({});
    const [readCard, setReadCard] = React.useState(false);
    const [draftScenarioId, setDraftScenarioId] = React.useState<QidahenScenarioId>(defaultDraftScenarioId);
    const [draftFactionId, setDraftFactionId] = React.useState<QidahenFactionId | null>(ownSelection);

    React.useEffect(() => {
        if (!scenarioVotePending) {
            setReadCard(false);
            setDraftScenarioId(core.scenarioId);
        }
    }, [core.scenarioId, scenarioVotePending]);

    React.useEffect(() => {
        if (!selectionState || !draftFactionId) {
            return;
        }
        const ownerPlayerId = Object.entries(selectionState.selections).find(([, selectedFactionId]) => selectedFactionId === draftFactionId)?.[0] ?? null;
        if (ownerPlayerId && ownerPlayerId !== playerID) {
            setDraftFactionId(ownSelection);
        }
    }, [draftFactionId, ownSelection, playerID, selectionState]);

    const previewScenarioId = scenarioVotePending ? draftScenarioId : core.scenarioId;
    const regions = React.useMemo(() => applyQidahenScenarioRuntimeRegionPreset(createInitialRuntimeRegionSummaries(), previewScenarioId), [previewScenarioId]);
    if (!scenarioVotePending && !factionSelectionPending) return null;
    const playableFactionIds = new Set(getQidahenPlayableFactions(previewScenarioId));
    const startHandByFaction = getQidahenScenarioPreset(previewScenarioId).factions;
    const confirmedCount = selectionState ? Object.keys(selectionState.selections).length : 0;
    const totalSeats = core.playerIds.length;
    const playerCount = scenarioVote?.playerCount ?? totalSeats;
    const canConfirmFaction = Boolean(
        factionSelectionPending
        && playerID
        && draftFactionId
        && playableFactionIds.has(draftFactionId)
        && draftFactionId !== ownSelection,
    );
    const statusText = scenarioVotePending
        ? (isHostViewer
            ? t('board.factionSelection.confirmScenarioFirst', { defaultValue: '请先确认起始剧本设置卡' })
            : t('board.scenarioVote.waitingHost', { defaultValue: '等待房主选择' }))
        : draftFactionId
            ? (ownSelection === draftFactionId
                ? t('board.factionSelection.confirmedFaction', {
                    factionName: core.factions[draftFactionId].name,
                    defaultValue: '已确认 {{factionName}}',
                })
                : core.factions[draftFactionId].name)
            : t('board.factionSelection.chooseAvailable', { defaultValue: '请选择一个未被占用的阵营' });

    const focus = draftFactionId ?? playableFactionIds.values().next().value ?? 'ming';
    const copy = QIDAHEN_FACTION_SELECT_COPY[focus];
    const draft = drafts[focus] ?? {};
    const roster = openingRoster({...core, regions, scenarioId: previewScenarioId}, focus, draft);
    const counts = (id: QidahenFactionId) => regions.reduce((n, r) => n + (!r.isLogicalRegion && r.controller === id ? r.troops : 0), 0);
    const year = previewScenarioId.slice(-4);
    return <div className="qh-opening pointer-events-auto absolute inset-0" data-testid="qidahen-faction-selection-screen">
        {drawMap(regions, scenarioVotePending ? null : draftFactionId)}
        <div className="qh-ink-shade" />
        {!scenarioVotePending && draftFactionId && !deploying && !readCard &&
            <Envoy key={draftFactionId} faction={draftFactionId} />}
        <header>
            <span>{scenarioVotePending ? t('board.opening.spacedTitle') : <button data-testid="qidahen-scenario-menu-open" onClick={() => {setDeploying(false);setReadCard(v => !v);}}>{year} · {QIDAHEN_SCENARIO_SHORT_NAME[previewScenarioId]}{'\u3000'}{t('board.opening.inspectOriginal')}</button>}</span>
            <small data-testid="qidahen-scenario-vote-player-count">{scenarioVotePending ? t('board.opening.playerCount', { count: playerCount }) : t('board.opening.confirmedCount', { count: confirmedCount, total: totalSeats })}</small>
        </header>
        <main>
            <h1 data-testid="qidahen-faction-selection-title">{scenarioVotePending ? t('board.opening.chooseScenario') : t('board.opening.chooseFaction')}</h1>
            {scenarioVotePending ? <section data-testid="qidahen-scenario-vote-screen">
                {scenarioOptions.map(option => {
                    const picked = draftScenarioId === option.scenarioId;
                    return <button type="button" className="qh-epoch" key={option.scenarioId}
                        data-testid={`qidahen-scenario-vote-option-${option.scenarioId}`}
                        disabled={!isHostViewer || !option.isPlayable}
                        aria-pressed={picked} aria-label={option.fullLabel}
                        onClick={() => setDraftScenarioId(option.scenarioId)}>
                        <b>{option.scenarioId.slice(-4)}</b>
                        <span data-testid={picked ? 'qidahen-scenario-host-selected-' + option.scenarioId : undefined}>{option.label}</span>
                        {!option.isPlayable && <small data-testid={'qidahen-scenario-vote-locked-' + option.scenarioId}>{t('board.opening.unavailableScenario', { count: playerCount })}</small>}
                    </button>;
                })}
                <p key={year}>{t(`board.opening.chronicles.${previewScenarioId}`)}</p>
                <button className="qh-read" onClick={() => setReadCard(v => !v)}>{readCard ? t('board.opening.returnToMap') : t('board.opening.inspectScenario')}</button>
            </section> : <>
                <section className="qh-standards" data-testid="qidahen-faction-selection-options">
                    {QIDAHEN_FACTION_SELECT_IDS.map(factionId => {
                        const owner = Object.entries(selectionState?.selections ?? {}).find(([, f]) => f === factionId)?.[0];
                        const blocked = !playableFactionIds.has(factionId);
                        return <button key={factionId} type="button" data-testid={'qidahen-faction-option-' + factionId}
                            aria-pressed={draftFactionId === factionId} data-selected={draftFactionId === factionId}
                            disabled={!playerID || blocked || (!!owner && owner !== playerID)}
                            onClick={() => {setDraftFactionId(factionId); setReadCard(false); setDeploying(false);}}>
                            <QidahenArmyBlock faction={factionId} showcase className="qh-display"
                                kind={factionId === 'ming' ? 'artillery' : factionId === 'jin' ? 'infantry' : 'cavalry'} />
                            <b>{core.factions[factionId].name}</b>
                            <small>{blocked ? t('board.opening.notParticipating') : owner ? owner === playerID ? t('board.opening.ownConfirmed') : t('board.opening.playerConfirmed', { name: playerNamesById[owner] || t('board.opening.seat', { number: core.playerIds.indexOf(owner)+1 }) }) : t('board.opening.troopCount', { count: counts(factionId) })}</small>
                        </button>;
                    })}
                </section>
                <section className="qh-dossier" key={focus}>
                    <p>{copy.intro}</p>
                    <small>{t('board.opening.startHand', { count: startHandByFaction[focus]?.handCount })}{'\u3000'}{copy.facts}</small>
                    <div>{copy.actions.map(action => <button key={action.id} type="button" data-testid={'qidahen-faction-act-' + focus + '-' + action.id}>
                        {action.name}<span role="tooltip">{action.effect}</span></button>)}</div>
                </section>
                {draftFactionId && canConfirmFaction && <button className="qh-muster" data-testid="qidahen-open-roster"
                    onClick={() => {setDeploying(v=>!v);setReadCard(false);}}>{deploying ? t('board.opening.collapseRoster') : t('board.opening.adjustRoster')}</button>}
            </>}
        </main>
        {deploying && canConfirmFaction && <section className="qh-roster" data-testid="qidahen-opening-roster">
            <h2>{t('board.opening.rosterTitle')} <button onClick={() => setDrafts({...drafts,[focus]:{}})}>{t('board.opening.resetRoster')}</button></h2>
            <p>{roster.limits.map(l=><small key={l.label} style={{color:l.count>l.max?'#ff9278':undefined}}>{l.label} {l.count}/{l.max}</small>)}</p>
            <div>{roster.slots.map(s => <div key={s.key}>
                <b>{s.region}</b><small>{s.hire?t('board.opening.mercenary'):t('board.opening.regular')} · {t('board.opening.level', { level: s.level })}</small>
                {s.locked ? <span>{getQidahenTroopKindLabel(s.kind)}{'\u3000'}{t('board.opening.fixed')}</span> : roster.options.map(kind =>
                    <button key={kind} aria-pressed={kind === s.kind} onClick={() => setDrafts({...drafts,[focus]:{...draft,[s.key]:kind}})}>{getQidahenTroopKindLabel(kind)}</button>)}
            </div>)}</div>
            <footer><span role="status">{roster.error || t('board.opening.rosterHint')}</span>
                <button onClick={()=>setDeploying(false)}>{t('board.opening.finishRoster')}</button></footer>
        </section>}
        <footer data-testid={scenarioVotePending ? 'qidahen-scenario-vote-actions' : undefined}>
            {scenarioVotePending ? isHostViewer && <button className="qh-march" data-testid="qidahen-scenario-vote-confirm" disabled={!playableScenarioIds.has(draftScenarioId)} onClick={() => onCastScenarioVote(draftScenarioId)}>{t('board.opening.confirmScenario')}</button>
                : <button className="qh-march" data-testid="qidahen-faction-selection-confirm" disabled={!canConfirmFaction || !!roster.error} onClick={() => draftFactionId && onSelectFaction(draftFactionId,draft)}>{t('board.opening.confirmFaction')}</button>}
            <span data-testid="qidahen-faction-selection-status">{scenarioVotePending && isHostViewer ? t('board.opening.nextFaction') : scenarioVotePending ? statusText : roster.error || statusText}</span>
        </footer>
        {readCard && <button className="qh-manuscript" aria-label={t('board.opening.collapseOriginal')} onClick={() => setReadCard(false)}>
            <CardPreview previewRef={getQidahenScenarioCardPreview(previewScenarioId)} locale={locale} title={QIDAHEN_SCENARIO_SHORT_NAME[previewScenarioId]} style={{width:504,height:699}}/>
            {t('board.opening.clickToCollapse')}
        </button>}
    </div>;
};
