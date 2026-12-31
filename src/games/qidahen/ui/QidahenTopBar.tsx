import { Envoy } from './CampaignDecision';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { OptimizedImage } from '../../../components/common/media/OptimizedImage';
import type { QidahenCore, QidahenFactionId } from '../domain/types';
import { QIDAHEN_OPTION_B_GEOMETRY } from './hudOptionBLayout';
import { CardPreviewFit, type QidahenMagnifyTarget } from './CardPreviewFit';

export interface QidahenFactionTone {
    bg: string;
    border: string;
    text: string;
    chip: string;
}

export const QidahenTopBar: React.FC<{
    core: QidahenCore;
    factionTones: Record<QidahenFactionId, QidahenFactionTone>;
    yearOpening?: boolean;
    replayActor?: QidahenFactionId;
    playback?: ReturnType<typeof import('./opponentPlayback').useOpponentPlayback>;
    onInspectFaction: (factionId: QidahenFactionId) => void;
}> = ({ core, factionTones, playback, replayActor, yearOpening = false, onInspectFaction }) => {
    const { t } = useTranslation('game-qidahen');

    return (
        <div
            className="qh-bar"
            data-testid="qidahen-player-float"
            data-tutorial-id="qidahen-player-float"
            data-ui-anchor="top-right"
            style={{ height: QIDAHEN_OPTION_B_GEOMETRY.topBarHeight }}
        >
            <span className="qh-year" data-testid="qidahen-imperial-year-badge">
                {core.currentYear}
            </span>
            <div className="qh-realms">
                {(['ming', 'mongol', 'jin'] as const).map((id) => {
                    const faction = core.factions[id];
                    const change=playback?.frame?.hands?.[id]??0;
                    const current = replayActor ? replayActor === id : yearOpening
                        ? core.currentFactionOrder[0] === id
                        : core.currentPlayer === faction.playerId;

                    const defeats = faction.characters
                        .filter((character) => character.defeatMarkers > 0)
                        .map(({ name, number, defeatMarkers: count }) =>
                            t('board.player.characterDefeatMarkers', { name, number, count }))
                        .join(' · ');

                    return (
                        <button
                            type="button"
                            key={id}
                            className="qh-realm"
                            data-testid={`qidahen-player-${id}`}
                            data-current={current || undefined}
                            aria-current={current}
                            aria-haspopup="dialog"
                            onClick={() => onInspectFaction(id)}
                        >
                            <Envoy faction={id} />
                            <OptimizedImage
                                src={factionTones[id].chip}
                                alt=""
                                className="qh-crest"
                                draggable={false}
                                placeholder={false}
                            />
                            <strong>{faction.name}</strong>
                            {current && (
                                <span className="qh-turn">
                                    {t(!replayActor && yearOpening ? 'board.player.yearFirst' : 'board.player.current')}
                                </span>
                            )}
                            {!!change && <span key={faction.handCount} className="qh-hand-transfer" aria-hidden="true">
                                {Array.from({length:Math.min(5,Math.abs(change))},(_,i)=>
                                    <OptimizedImage key={i} src={'qidahen/cards/backs/'+id+'-deck-back'} alt="" placeholder={false}
                                        className="qh-deal" style={{animationName:change>0?'qh-take-card':'qh-spend-card',
                                            animationDelay:i*.12+'s',animationPlayState:playback?.speed?'running':'paused'}}/>)}
                            </span>}
                            <span className="qh-stat">
                                {t('board.player.cards')}
                                <b key={faction.handCount}>{faction.handCount}<small>/{faction.handLimit}</small></b>
                            </span>
                            {faction.defeatMarkers > 0 && (
                                <span className="qh-losses">
                                    {t('board.player.defeatMarkers', { count: faction.defeatMarkers })}
                                </span>
                            )}
                            {defeats && (
                                <span className="qh-loss-detail" data-testid={`qidahen-character-markers-${id}`}>
                                    {defeats}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

const KOREA_CARD = { width: 46, height: 64, rawWidth: 476, rawHeight: 661 } as const;

export const QidahenKoreaZone: React.FC<{
    koreaDeckCount: number;
    discardPile: QidahenCore['koreaDiscardPile'];
    koreaCardBackSrc: string;
    onMagnify: (target: QidahenMagnifyTarget) => void;
    locale?: string;
}> = ({ koreaDeckCount, discardPile, koreaCardBackSrc, onMagnify, locale }) => {
    const { t } = useTranslation('game-qidahen');
    const discardPreview = discardPile.at(-1)?.previewRef;
    const discard = t('board.korea.discardPile');
    return (
        <div
            className="qh-korea"
            data-testid="qidahen-korea-zone"
            data-ui-anchor="right-deck-slot"
            style={{
                top: `calc(${QIDAHEN_OPTION_B_GEOMETRY.topBarHeight + 12}px + var(--qidahen-mobile-top-inset, 0px))`,
                right: QIDAHEN_OPTION_B_GEOMETRY.koreaZoneRight,
            }}
        >
            <div data-testid="qidahen-korea-draw-pile">
                {koreaDeckCount > 0 && (
                    <OptimizedImage
                        src={koreaCardBackSrc}
                        locale={locale}
                        alt=""
                        draggable={false}
                        style={{ width: KOREA_CARD.width, height: KOREA_CARD.height }}
                        placeholder={false}
                    />
                )}
                {t('board.korea.drawPile')} <b>{koreaDeckCount}</b>
            </div>
            <button
                type="button"
                hidden={discardPile.length === 0}
                disabled={!discardPreview}
                data-testid="qidahen-korea-discard-pile"
                onClick={() => discardPreview && onMagnify({
                    previewRef: discardPreview,
                    title: discard,
                    rawWidth: KOREA_CARD.rawWidth,
                    rawHeight: KOREA_CARD.rawHeight,
                })}
            >
                {discardPreview && (
                    <span className="relative block" style={{ width: KOREA_CARD.width, height: KOREA_CARD.height }}>
                        <CardPreviewFit previewRef={discardPreview} locale={locale} title={discard} {...KOREA_CARD} />
                    </span>
                )}
                {discard} <b>{discardPile.length}</b>
            </button>
        </div>
    );
};
