import { QIDAHEN_ATLAS05_ORDINARY_HAND_CARD_RULES_SUMMARY_BY_DEF_ID as cardText } from '../domain/ordinaryHandCardIdentities';
import { useTranslation } from 'react-i18next';
import type { QidahenBattleRolls } from '../domain/types';
import type { Engagement } from './campaignBattle';

// 玩家提供的《七大恨规则》Ver 1.3 第 6 页，第五至七条节选，保留原文。
const excerpts = [
    "五、攻擊順位：雙方同時結算，野戰結算順位是炮兵>騎兵>步兵，城戰時是炮兵>騎兵、步兵。",
    "六、損傷判定：同階段計算骰出數字，每3 點造成1 損傷，損傷由最高等的單位承受，若等級相同由承受的玩家決定由哪個單位吸收傷害。炮兵不能承受傷害。",
    "七、勝負判定：剩餘部隊數較多的一方為勝方(不計算炮兵部隊)，若剩餘部隊相同則守方獲勝，攻方必須撤退。注意：避戰或所有騎兵宣告劫掠時，都不視為戰敗。"
];

export function BattleRulesExcerpt({ armor }: { armor?: number }) {
    const { t } = useTranslation('game-qidahen');
    return <div className="qh-dice-sheet qh-rule-excerpt" data-testid="qidahen-battle-rules">
        <strong>{t('board.battleRoll.lesson.citation')}</strong>
        {excerpts.map((text, index) => <div key={text}>
            <p lang="zh-Hant">{text}</p>
            {index === 1 && !!armor && <p className="qh-rule-card">
                <b>{t('board.battleRoll.lesson.card')}</b>
                {cardText['qidahen-atlas05-1619-cavalry-armor-alt']}
            </p>}
        </div>)}
    </div>;
}

type Stage = QidahenBattleRolls['stages'][number];

export function BattleLesson({ stage, field, armor, defender, beat }: {
    beat?: number;
    stage: Stage;
    field?: Engagement;
    armor?: number;
    defender: string;
}) {
    const { t } = useTranslation('game-qidahen');
    const dice = stage.attackerRolls;
    const first = dice[0];
    const cost = stage.blockedBy?.attacker ?? stage.defensesPaid?.attacker[0];
    if (stage.phase === 'artillery' && dice.length === 1 && !stage.defenderRolls.length &&
        first.modifiers?.armament && first.raw + first.modifiers.armament === first.value &&
        armor && cost === 3 + armor && field?.units.some(u => u.side === 'defender' && u.kind === 'cavalry') &&
        field.units.every(u => u.side !== 'defender' || u.kind !== 'infantry')) {
        return <span>{t('board.battleRoll.lesson.gun', {raw:first.raw, bonus:first.modifiers.armament, value:first.value})}
            <br/>{t('board.battleRoll.lesson.armor', {name:defender, armor, cost})}
            {!stage.attackerDamage && t('board.battleRoll.lesson.blocked')}</span>;
    }
    if (stage.phase === 'cavalry' && !dice.length && stage.blockedBy?.defender && !stage.defenderDamage && !stage.priorityNote) {
        return <span>{t('board.battleRoll.lesson.compare', {
            name:defender, points:stage.defenderTotal, cost:stage.blockedBy.defender,
        })}</span>;
    }
    const paid = stage.defensesPaid?.attacker;
    if (stage.phase === 'infantry' && first?.baseLevel && first.level > first.baseLevel &&
        dice.every(d => d.baseLevel === first.baseLevel && d.dieSides === first.dieSides && d.pieceId) &&
        new Set(dice.map(d => d.pieceId)).size === dice.length && !stage.defenderRolls.length &&
        paid?.length && paid.length === stage.attackerDamage) {
        if (beat && beat < paid.length) return <span>{t('board.battleRoll.lesson.step', {
            points:stage.attackerTotal-paid.slice(0,beat-1).reduce((a,b)=>a+b,0), cost:paid[beat-1],
            left:stage.attackerTotal-paid.slice(0,beat).reduce((a,b)=>a+b,0), name:defender,
        })}</span>;
        return <span>{t('board.battleRoll.lesson.upgrade', {
            count:dice.length, base:first.baseLevel, level:first.level, sides:first.dieSides,
        })}{dice.some(d => d.dieSides === 10 && d.raw === 10) && t('board.battleRoll.lesson.dieZero')}
        {beat == null && t('board.battleRoll.lesson.hit', {
            sum:stage.attackerTotal, hits:paid.length, left:stage.attackerTotal-paid.reduce((a,b)=>a+b,0),
        })}</span>;
    }
    return <span>{t(`board.battleRoll.tip.${stage.phase}`)}</span>;
}
