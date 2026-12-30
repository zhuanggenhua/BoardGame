import type { MatchState } from '../../../engine/types';
import { createSimpleChoice, queueInteraction } from '../../../engine/systems/InteractionSystem';
import { getMageWarsSpellCardFromConfig } from '../data/configPackage';
import { MAGE_WARS_EVENTS as E } from './events';
import { MAGE_IDS } from './ids';
import { isMageWarsLimitedLifeArenaObject, isMageWarsSpellBindingStaffSpell, isMageWarsSpellBindingBindableSpell } from './spellRules';
import { getMageWarsPlayerSpellbookEntries, getMageWarsAvailableSpellbookCopyCount } from './spellbook';
import type { MageWarsCore, MageWarsEvent, MageWarsArenaObjectState } from './types';

export type MageGift =
    | { kind: 'pet' | 'reaper'; playerId: string; objectId: string; cost: number }
    | { kind: 'bind'; playerId: string; objectId: string }
    | { kind: 'curse'; playerId: string; cards: number[] }
    | { kind: 'heal'; playerId: string; objectId: string }
    | { kind: 'shield'; playerId: string; remaining: string[] };

export const MAGE_GIFT_SOURCE = 'mw.mage-gift';

function summonBond(core: MageWarsCore, object: MageWarsArenaObjectState): MageGift | undefined {
    if (object.kind !== 'creature') return;
    const mage = core.players[object.ownerId];
    const card = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
    if (!mage || !card?.level || card.attackOrTraitLine?.includes('传奇') || card.rulesText?.includes('传奇')) return;
    const kind = mage.mageId === MAGE_IDS.BEASTMASTER_APPRENTICE && card.typeLine?.includes('动物') ? 'pet'
        : mage.mageId === MAGE_IDS.WARLOCK_APPRENTICE && card.typeLine?.includes('恶魔') ? 'reaper' : undefined;
    if (!kind || Object.values(core.objects).some(o => o.bond?.playerId === mage.id)) return;
    return { kind, playerId: mage.id, objectId: object.id, cost: card.level + 1 };
}

// 生物和附属牌一起离场。诅咒归属必须在移除整组对象之前读取。
export function collectMageGifts(core: MageWarsCore, event: MageWarsEvent, before: MageWarsCore): MageWarsEvent[] {
    const offers: MageGift[] = [];
    if (event.type === E.ARENA_OBJECT_SUMMONED) {
        const bond = summonBond(core, event.payload.object);
        if (bond) offers.push(bond);
        // FAQ 第 11 页。别人施放的魔杖由接收者从自己的法术书选择绑定。
        const object = event.payload.object;
        if (object.kind === 'equipment' && object.cardOwnerId && object.cardOwnerId !== object.ownerId
            && object.boundSpellCardId === undefined) {
            const spell = getMageWarsSpellCardFromConfig(object.sourceSpellCardId);
            if (spell && isMageWarsSpellBindingStaffSpell(spell)) {
                offers.push({kind:'bind',playerId:object.ownerId,objectId:object.id});
            }
        }
    }
    if (event.type === E.ARENA_OBJECT_DEFEATED && before.objects[event.payload.objectId]?.kind === 'creature') {
        for (const mage of Object.values(core.players)) {
            if (mage.mageId !== MAGE_IDS.WARLOCK_APPRENTICE || mage.curseweaveRound === core.turnNumber) continue;
            const cards = Object.values(before.objects).filter(o => o.kind === 'enchantment'
                && o.anchoredToObjectId === event.payload.objectId && (o.cardOwnerId ?? o.ownerId) === mage.id
                && getMageWarsSpellCardFromConfig(o.sourceSpellCardId)?.typeLine?.includes('诅咒')).map(o => o.sourceSpellCardId);
            if (cards.length) offers.push({ kind: 'curse', playerId: mage.id, cards: [...new Set(cards)] });
        }
    }
    return offers.map(payload => ({type:E.MAGE_GIFT_AVAILABLE, payload,
        sourceCommandType:event.sourceCommandType, timestamp:event.timestamp}));
}

export interface MageGiftChoice { gift: MageGift; amount?: number }
function choices(core: MageWarsCore, gift: MageGift) {
    const mage = core.players[gift.playerId];
    const options: { id: string; label: string; labelKey: string; labelParams: { amount?: number; name?: string }; value: MageGiftChoice }[] = [];
    if (mage.defeated) return options;
    function add(id: string, amount?: number, name?: string) {
        const label = 'interaction.mageGift.' + (id === 'skip' ? 'skip' : gift.kind);
        options.push({ id, label, labelKey:label, labelParams: { amount, name }, value: { gift, amount } });
    }
    if (gift.kind === 'bind') {
        const wand = core.objects[gift.objectId];
        if (!wand || wand.anchoredToPlayerId !== mage.id || wand.boundSpellCardId !== undefined) return options;
        for (const {spellCardId} of getMageWarsPlayerSpellbookEntries(mage)) {
            const spell = getMageWarsSpellCardFromConfig(spellCardId);
            if (spell && isMageWarsSpellBindingBindableSpell(wand.sourceSpellCardId,spell)
                && getMageWarsAvailableSpellbookCopyCount(core,mage.id,spellCardId)>0) {
                add('bind:'+spellCardId,spellCardId,spell.name);
            }
        }
    } else if (gift.kind === 'curse') {
        if (mage.curseweaveRound !== core.turnNumber) {
            for (const card of gift.cards) if (mage.discardSpellCardIds.includes(card)) {
                add('curse:' + card, card, getMageWarsSpellCardFromConfig(card)?.name);
            }
        }
    } else if (gift.kind === 'heal') {
        if (!isMageWarsLimitedLifeArenaObject(core, mage)) {
            for (let n = Math.min(mage.damage, 2); n > 0; n--) add('heal:' + n, n);
        }
    } else if (gift.kind === 'shield') {
        if (mage.mana >= 2) add('shield', 2);
    } else {
        const object = core.objects[gift.objectId];
        const current = object && summonBond(core, object);
        if (current?.kind === gift.kind && (gift.kind === 'reaper' || mage.mana >= gift.cost)) {
            add(gift.kind, gift.cost, object.name);
        }
    }
    if (options.length) add('skip');
    return options;
}

export function offerMageGift(state: MatchState<MageWarsCore>, gift: MageGift, time: number) {
    const options = choices(state.core, gift);
    if (!options.length) return state;
    const id = ['mw-gift', gift.kind, gift.playerId, 'objectId' in gift ? gift.objectId : '', time].join('-');
    return queueInteraction(state,createSimpleChoice<MageGiftChoice>(id, gift.playerId,
        'interaction.mageGift.title', options, {sourceId:MAGE_GIFT_SOURCE, titleKey:'interaction.mageGift.title',
            targetType:'button', autoResolveIfSingle:false}));
}

export function applyMageGift(core: MageWarsCore, value: MageGiftChoice): MageWarsCore {
    const {gift, amount} = value;
    if (!amount || !choices(core,gift).some(o => o.value.amount === amount)) return core;
    const mage = {...core.players[gift.playerId]};
    const next = {...core, players:{...core.players, [mage.id]:mage}};
    if (gift.kind === 'bind') {
        next.objects = {...core.objects, [gift.objectId]:{...core.objects[gift.objectId], boundSpellCardId:amount}};
    } else if (gift.kind === 'curse') {
        mage.discardSpellCardIds = [...mage.discardSpellCardIds];
        mage.discardSpellCardIds.splice(mage.discardSpellCardIds.indexOf(amount),1);
        mage.curseweaveRound = core.turnNumber;
    } else if (gift.kind === 'heal') {
        mage.damage -= amount;
    } else if (gift.kind === 'shield') {
        mage.mana -= amount;
        mage.shieldRound = core.turnNumber;
    } else {
        if (gift.kind === 'pet') mage.mana -= amount;
        else mage.life -= amount;
        const object = core.objects[gift.objectId];
        const bonusLife = gift.kind === 'pet' && !isMageWarsLimitedLifeArenaObject(core,object) ? 3 : 0;
        next.objects = {...core.objects, [object.id]:{...object, bond:{kind:gift.kind,playerId:mage.id,bonusLife}}};
    }
    return next;
}
