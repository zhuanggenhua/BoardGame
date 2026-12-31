import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QIDAHEN_OPEN_GATE_SURRENDER_INTERACTION_SOURCE_ID, QIDAHEN_SUPPLY_SOURCE } from '../domain/interactionSources';
import type { QidahenCore } from '../domain/types';
import { DecisionHeading } from './CampaignDecision';
import type { useFieldDecision } from './useFieldDecision';
import { getQidahenSetupCharacterPreview } from './setupCardPreviews';
import { QIDAHEN_ATLAS05_ORDINARY_HAND_CARD_IDENTITIES } from '../domain/ordinaryHandCardIdentities';
import { qidahenAtlas05OrdinaryHandPreview } from './cardAtlas';
import { CardPreview } from '../../../components/common/media/CardPreview';

type EventId = NonNullable<NonNullable<ReturnType<typeof useFieldDecision>>['event']>['eventCardDefId'];

// The active responder can change mid-event. Keep the artwork tied to the original card.
const eventScenes = {
    'qidahen-atlas05-1600-counter-spy-plot': 'intrigue',
    'qidahen-atlas05-1621-power-struggle-coup': 'coup',
    'qidahen-atlas05-1623-mongol-nobles-congress': 'council',
    'qidahen-atlas05-1630-ginseng-and-sable': 'trade',
    'qidahen-atlas05-1633-tribute-edict': 'edict',
} satisfies Record<EventId, string>;

export function FieldOrderButtons({decision, core}: {
    decision: NonNullable<ReturnType<typeof useFieldDecision>>; core: QidahenCore;
}) {
    const { t } = useTranslation('game-qidahen');
    const { data, selected, min, max, faction } = decision;
    const lastPicked = useRef<HTMLButtonElement>(null);
    const latest = selected.at(-1);
    useLayoutEffect(() => {
        lastPicked.current?.scrollIntoView({block:'nearest', inline:'nearest'});
    }, [latest]);
    const supply = data.sourceId === QIDAHEN_SUPPLY_SOURCE;
    const head = supply && !core.fieldOrder ? core.supplyQueue?.[0] : null;
    const context = head ? head.homeland ? head.homeland === 'bonus' ? '八旗增兵 · 可选'
        : '3 级步兵 · 还需部署 ' + core.supplyQueue!.filter(q=>q.homeland === 'base').length + ' 支'
        : core.regions.find(r=>r.id===head.regionId)?.name + (head.chooseBanner ? ' · 2 级 · 还剩 ' + core.supplyQueue!.length + ' 地' : ' · 增援')
        : data.subtitle;
    const count = data.multi ? '已选 ' + selected.length + ' / ' + max + (min === 0 ? ' · 可不选' : min !== max ? ' · 至少 ' + min : '') : '';
    const openGate = data.sourceId === QIDAHEN_OPEN_GATE_SURRENDER_INTERACTION_SOURCE_ID;
    const source = QIDAHEN_ATLAS05_ORDINARY_HAND_CARD_IDENTITIES.find(c => c.cardDefId === decision.event?.eventCardDefId);
    const [reading, setReading] = useState(false);
    const showCard = source && !decision.pieces.length && !decision.regionIds.length;
    return <section className="qh-decision qh-event" data-manuscript={showCard || undefined} data-testid={supply ? core.fieldOrder ? 'qidahen-field-order' : 'qidahen-event-supply' : 'qidahen-special-event'}>
        {showCard && <aside>
            {decision.event && <div aria-hidden="true" className="qh-event-scene" data-scene={eventScenes[decision.event.eventCardDefId]} />}
            <button type="button" aria-label={reading ? t('board.fieldDecision.collapseCard') : t('board.fieldDecision.inspectCard')} aria-expanded={reading}
                onClick={()=>setReading(!reading)} className="qh-original">
                <CardPreview previewRef={qidahenAtlas05OrdinaryHandPreview(source.atlasIndex)} className="w-full aspect-[487/672]" />
                <span>{reading ? t('board.fieldDecision.collapse') : t('board.fieldDecision.originalCard')}</span>
            </button>
        </aside>}
        <DecisionHeading faction={faction?.id} kicker={faction?.name + (supply ? ' · 军令' : ' · 事件')}
            title={data.titleKey ? t(data.titleKey, {defaultValue:openGate ? '权斗与政变' : data.title}) : data.title} />
        {context && <p>{context}</p>}
        <div className="qh-alternatives">{data.options.map(o => {
            const picked = selected.includes(o.id);
            const person = decision.characterTarget?.choices.find(c=>c.id === o.id);
            const card = decision.hand?.choices.find(c=>c.id === o.id);
            const identity = card?.cardDefId && QIDAHEN_ATLAS05_ORDINARY_HAND_CARD_IDENTITIES.find(c=>c.cardDefId === card.cardDefId);
            const id = person?.characterId ?? card?.cardId ?? o.id;
            const character = Object.values(core.factions).find(f => f.characters.some(c=>c.id === id));
            const preview = identity ? qidahenAtlas05OrdinaryHandPreview(identity.atlasIndex) :
                character && getQidahenSetupCharacterPreview(character.id, id);
            return <button type="button" ref={o.id === latest ? lastPicked : undefined} className="qh-alternative" key={o.id} aria-pressed={picked}
                data-testid={'qidahen-event-option-' + o.id} disabled={!decision.accepts(o.id)} onClick={()=>decision.toggle(o.id)}>
                {preview && <CardPreview previewRef={preview} className="float-left mr-3 w-[60px] aspect-[487/672]" />}
                <strong>{o.labelKey ? t(o.labelKey,{defaultValue:o.label}) : o.label}</strong>
                {o.description && <span>{o.description}</span>}
                {o.disabled && o.disabledReason && <span>{o.disabledReason}</span>}
            </button>;
        })}</div>
        <footer>
            <span role="status">{count}</span>
            {selected.length > 0 && <button type="button" onClick={decision.clear}>{t('board.turnChoice.clear')}</button>}
            <button type="button" data-testid="qidahen-event-confirm" disabled={!decision.canConfirm} onClick={decision.confirm}>
                {min === 0 && !selected.length ? t('board.fieldDecision.skipSelection') : t('board.fieldDecision.confirm')}
            </button>
        </footer>
    </section>;
}
