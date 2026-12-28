import { getCardDefActivatableAbilities } from '../../domain/activationMetadata';
import { getActionMinionTargetRule, getActionPlayTargetMode } from '../../domain/playLegality';
import type { CardDef } from '../../domain/types';
import {
    actionLikeExcludedPlayTargetMinionDefIds, actionLikeNeedsResponseWindowBase,
    actionLikePlayTargetMinionController, getActionLikeResponseWindowTiming,
} from '../../domain/utils';

// 仅覆盖从本人手牌提交到命令交接。结算产生的 prompt 由交互链审计独立追踪。
export function handOperations(def: CardDef) {
    const operations: string[] = [];
    const fusion = def.type === 'fusion';
    function add(command: string, timing: string, target: string, constraints: object) {
        operations.push(JSON.stringify(['hand', command, timing, target, { fusion, ...constraints }]));
    }
    if (def.type === 'minion' || fusion) {
        const gate = fusion ? def.minionPlayConstraint : def.playConstraint;
        add('PLAY_MINION', 'playCards', 'base', { gate });
        if (!fusion && def.playAsAction) add('PLAY_MINION', 'playCards', 'base', { gate, playAsAction: true });
        if (fusion ? def.minionBeforeScoringPlayable : def.beforeScoringPlayable) {
            add('PLAY_MINION', 'beforeScoring', 'scoringBase', {
                gate, own: !fusion && !!def.beforeScoringPlayableRequiresOwnMinion,
                limited: !!(fusion ? def.minionSpecialLimitGroup : def.specialLimitGroup),
            });
        }
    }
    if (def.type === 'action' || fusion) {
        const subtype = fusion ? def.actionSubtype : def.subtype;
        const tags = fusion ? def.actionAbilityTags : def.abilityTags;
        if (subtype !== 'special' || tags?.includes('onPlay')) {
            const target = getActionPlayTargetMode(def);
            add('PLAY_ACTION', 'playCards', target, {
                gate: fusion ? def.actionPlayConstraint : def.playConstraint,
                ...(target === 'minion' && {
                    attach: subtype === 'ongoing',
                    controller: actionLikePlayTargetMinionController(def),
                    exclude: [...actionLikeExcludedPlayTargetMinionDefIds(def)].sort(),
                    ownAction: !fusion && !!def.playTargetMinionRequiresOwnAction,
                }),
                // 独立的目标保护、力量门槛和消灭校验，见 playLegality。
                custom: getActionMinionTargetRule(def.id),
            });
        }
        const timing = getActionLikeResponseWindowTiming(def);
        if (timing) add('PLAY_ACTION', timing, actionLikeNeedsResponseWindowBase(def) ? 'scoringBase' : 'none', {
            limited: subtype === 'special' && !!(fusion ? def.actionSpecialLimitGroup : def.specialLimitGroup),
        });
    }
    return operations;
}

// 单独排主动能力入口。目标、后续选择和结算不由激活按钮的证据担保。
export function activationOperations(def: CardDef) {
    const faces = def.type === 'fusion' ? ['minion', 'action'] as const : [undefined];
    return faces.flatMap(face => {
        const abilities = getCardDefActivatableAbilities(def, { face });
        // 标签兼容层会再推导一个基础天赋。牌桌只有一个按钮，权限和次数取显式合同。
        const talents = abilities.filter(a => a.kind === 'talent' && a.zone === 'board'
            && (!a.window || a.window === 'playCards'));
        return abilities.flatMap(ability => {
            if (ability.zone === 'hand' && ability.kind === 'special' && (def.type === 'action' || def.type === 'fusion')
                && ability.window && ability.window === getActionLikeResponseWindowTiming(def)) return [];
            if (talents.includes(ability) && ability !== talents[0]) return [];
            const operation = ability === talents[0] ? {
                ...ability, window: 'playCards',
                userScope: talents.some(a => a.userScope === 'currentPlayer') ? 'currentPlayer' : 'controller',
                useLimit: talents.some(a => a.useLimit === 'repeatable') ? 'repeatable' : 'oncePerTurn',
            } : ability;
            const fields = Object.entries(operation).filter(([, value]) => value !== undefined)
                .sort(([a], [b]) => a.localeCompare(b));
            return [JSON.stringify(['activate', face ?? def.type, fields])];
        });
    });
}

export function planHandAudit(cards: readonly CardDef[], accepted = new Map<string, string>()) {
    return groupOperations(cards, handOperations, accepted);
}

export function groupOperations(cards: readonly CardDef[], read: (card: CardDef) => string[], accepted = new Map<string, string>()) {
    const groups = new Map<string, Set<string>>();
    const outsideHand: string[] = [];
    for (const card of cards) {
        const keys = read(card);
        if (!keys.length) outsideHand.push(card.id);
        for (const key of keys) {
            const members = groups.get(key) ?? new Set<string>();
            members.add(card.id);
            groups.set(key, members);
        }
    }
    const operations = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, members]) => ({
        key, members: [...members].sort(), evidence: accepted.get(key),
    }));
    return { operations, pending: operations.filter(op => !op.evidence), outsideHand: outsideHand.sort() };
}
