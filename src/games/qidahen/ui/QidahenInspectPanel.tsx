import { X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Envoy } from './CampaignDecision';
import { useTranslation } from 'react-i18next';
import { CardPreview } from '../../../components/common/media/CardPreview';
import type { QidahenCore, QidahenFactionId } from '../domain/types';
import {
    countQidahenControlledRuntimeRegions,
    getQidahenEffectiveVpByFaction,
    getQidahenPrestigeBonusByFaction,
    QIDAHEN_VICTORY_TARGETS,
} from '../domain/victoryResolution';
import { QidahenStatReadout } from './QidahenStatReadout';
import { getQidahenSetupCharacterPreview, getQidahenArmamentInspectView, listQidahenDevelopedArmaments } from './setupCardPreviews';

export type QidahenInspectTarget =
    | { kind: 'faction'; factionId: QidahenFactionId };

interface QidahenInspectPanelProps {
    core: QidahenCore;
    target: QidahenInspectTarget;
    locale?: string;
    onClose: () => void;
}

export const QidahenInspectPanel: React.FC<QidahenInspectPanelProps> = ({
    core,
    target,
    locale,
    onClose,
}) => {
    const { t } = useTranslation('game-qidahen');
    const panel = useRef<HTMLElement>(null);
    const [open, setOpen] = useState<string | null>(null);
    const faction = core.factions[target.factionId];
    const prestigeBonus = getQidahenPrestigeBonusByFaction(core)[faction.id];
    const arms = listQidahenDevelopedArmaments(faction.armaments).map(({id,name,level}) => ({
        id, name, level, ...getQidahenArmamentInspectView(id),
    }));
    const people = faction.characters.filter(c => c.inPlay).map(({id,name,number,defeatMarkers: count}) => ({
        id, name: count ? t('board.player.characterDefeatMarkers', { name, number, count }) : name,
        previewRef: getQidahenSetupCharacterPreview(faction.id,id),
    }));
    const detail = [...arms,...people].find(item => item.id === open);
    useEffect(() => {
        const outside = (e: PointerEvent) => {
            if (e.target instanceof Element && !panel.current?.contains(e.target) && !e.target.closest('.qh-realm')) onClose();
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            if (open) setOpen(null);
            else {
                document.querySelector<HTMLButtonElement>('[data-testid="qidahen-player-'+faction.id+'"]')?.focus();
                onClose();
            }
        };
        document.addEventListener('pointerdown', outside, true);
        window.addEventListener('keydown', escape, true);
        return () => {
            document.removeEventListener('pointerdown', outside, true);
            window.removeEventListener('keydown', escape, true);
        };
    }, [onClose, open, faction.id]);

    const entry = (item: typeof arms[number] | typeof people[number]) => {
        const level = 'level' in item ? item.level : undefined;
        return <button key={item.id} type="button"
            data-testid={'qidahen-inspect-' + (level ? 'armament-' : 'character-') + item.id}
            data-armament-level={level} disabled={!item.previewRef}
            aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? null : item.id)}>
            {item.previewRef && <CardPreview previewRef={item.previewRef} locale={locale} alt="" style={{width:65}} />}
            <span>{item.name}{level != null && <small>Lv.{level}</small>}</span>
        </button>;
    };
    return (
        <aside className="qh-register" ref={panel} data-testid="qidahen-inspect-overlay">
            <div data-testid="qidahen-inspect-panel" data-inspect-kind={target.kind} role="dialog" aria-label={faction.name}>
                <div data-testid={'qidahen-inspect-faction-'+faction.id}>
                    <header>
                        <Envoy faction={faction.id} />
                        <h2>{faction.name}</h2>
                        <button type="button" data-testid="qidahen-inspect-close" onClick={onClose}
                            aria-label={t('board.inspect.close', { defaultValue: '关闭' })}><X /></button>
                    </header>
                    <div className="qh-tally">
                        <QidahenStatReadout testId="qidahen-inspect-faction-stats"
                            tone={{ label: '#ccb990', value: '#ffeab7' }}
                            items={[
                                {
                                    testId: 'qidahen-inspect-stat-prestige',
                                    label: t('board.player.prestige'),
                                    value: `${getQidahenEffectiveVpByFaction(core, faction.id)}/${QIDAHEN_VICTORY_TARGETS.prestige}`,
                                },
                                {
                                    testId: 'qidahen-inspect-stat-territories',
                                    label: t('board.player.territories'),
                                    value: `${countQidahenControlledRuntimeRegions(core.regions, faction.id)}/${QIDAHEN_VICTORY_TARGETS.hegemony}`,
                                },
                                {
                                    testId: 'qidahen-inspect-stat-vp',
                                    label: t('board.inspect.statVp', { defaultValue: '胜利点' }),
                                    value: String(faction.vp),
                                },
                                {
                                    testId: 'qidahen-inspect-stat-hand',
                                    label: t('board.inspect.statHand', { defaultValue: '手牌' }),
                                    value: `${faction.handCount}/${faction.handLimit}`,
                                },
                                {
                                    testId: 'qidahen-inspect-stat-troops',
                                    label: t('board.inspect.statTroops', { defaultValue: '兵力' }),
                                    value: String(faction.troops),
                                },
                                {
                                    testId: 'qidahen-inspect-stat-grain',
                                    label: t('board.inspect.statGrain', { defaultValue: '粮' }),
                                    value: String(faction.grain),
                                },
                            ]}
                        />
                        <div className="mt-3">
                            {prestigeBonus > 0 && (
                                <span className="mr-4">
                                    {t('board.player.prestige')} {t('board.player.prestigeBonus', { bonus: prestigeBonus })}
                                </span>
                            )}
                            {t('board.player.territoriesTip')}
                        </div>
                    </div>
                    <section data-testid={'qidahen-inspect-armaments-'+faction.id}>
                        <h3>{t('board.inspect.armamentsTitle', { defaultValue: '军备' })}</h3>
                        {arms.length ? arms.map(entry) : t('board.player.armamentsUndeveloped', { defaultValue:'未开发' })}
                    </section>
                    <section>
                        <h3>{t('board.inspect.charactersTitle', { defaultValue: '人物' })}</h3>
                        {people.length ? people.map(entry) : t('board.inspect.charactersEmpty', { defaultValue:'场上暂无人物' })}
                    </section>
                </div>
            </div>
            {detail?.previewRef && <figure data-testid="qidahen-inspect-original">
                <CardPreview key={detail.id} previewRef={detail.previewRef} locale={locale} alt={detail.name} style={{width:390}} />
                {'rulesSummary' in detail && <figcaption>{detail.rulesSummary}</figcaption>}
            </figure>}
        </aside>
    );
};
