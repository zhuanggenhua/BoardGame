import { getMageWarsCardGlossary, type MageWarsConfigSpellCard } from '../data/configPackage';
import zh from '../../../../public/locales/zh-CN/game-mage-wars.json';
import en from '../../../../public/locales/en/game-mage-wars.json';

type KeywordId = keyof typeof zh.ui.cardKeywords & keyof typeof en.ui.cardKeywords;

export interface MageWarsKeywordExplanation { id: string; key: KeywordId; printedTerm?: string }
const glossary = getMageWarsCardGlossary().map(entry => {
    if (!Object.hasOwn(zh.ui.cardKeywords, entry.id) || !Object.hasOwn(en.ui.cardKeywords, entry.id)) {
        throw new Error(`Mage Wars glossary missing locale: ${entry.id}`);
    }
    return {...entry, id: entry.id as KeywordId};
});

export function mageWarsKeywordExplanations(card: MageWarsConfigSpellCard | undefined): MageWarsKeywordExplanation[] {
    if (!card) return [];
    // 只读取玩家可见的卡面字段，技术ID、素材路径不参与词条匹配。
    const printed = [card.typeLine, card.attackOrTraitLine, card.rulesText].filter(Boolean).join('\n');
    const attacks = card.combatProfiles?.attacks ?? [];
    return glossary.flatMap<MageWarsKeywordExplanation>(entry => {
        if (entry.kind === 'damage-modifier') {
            return entry.printedTerms.flatMap(term => {
                const match = printed.match(new RegExp(`${term}\\s*([+−-])\\s*(\\d+)`));
                return match ? [{id: `${entry.id}:${term}`, key: entry.id, printedTerm: `${term}${match[1] === '+' ? '+' : '−'}${match[2]}`}] : [];
            });
        }
        const matched = entry.printedTerms.some(term => printed.includes(term)) || (card.spellActionSpeed !== undefined && entry.spellActions.includes(card.spellActionSpeed)) || attacks.some(attack => (
            entry.profileActions.includes(attack.action) || entry.rangeKinds.includes(attack.rangeKind)
        ));
        return matched ? [{id: entry.id, key: entry.id}] : [];
    });
}
