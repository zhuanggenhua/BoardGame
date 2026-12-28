import { registerSimpleAbility, type AbilityContext } from '../domain/abilityRegistry';
import { buildStandardDrawEvents } from '../domain/abilityHelpers';
import { buildActionPlayedEvent } from '../domain/actionPlayEvent';
import { getActionReplacementRestrictionError } from '../domain/commands';
import { SU_COMMANDS } from '../domain/types';

export function registerGeckosMonetActivation(): void {
    registerSimpleAbility('geckos_monet', 'ongoingActivation', {
        validateUse: ctx => {
            const p = ctx.state.players[ctx.playerId];
            if (!p || p.actionsPlayed >= p.actionLimit) return '当前没有可替代的行动额度';
            const specific = p.actionsPlayed >= p.actionLimit - (p.specificExtraActionPlays?.length ?? 0) && (p.specificExtraActionPlays?.length ?? 0) > 0;
            return getActionReplacementRestrictionError(ctx.state, ctx.playerId, specific || p.actionsPlayed >= 1);
        },
        execute: (ctx: AbilityContext) => {
            const player = ctx.state.players[ctx.playerId];
            const ordinal = (player.actionCardsPlayedThisTurn ?? 0) + 1;
            const specific = player.actionsPlayed >= player.actionLimit - (player.specificExtraActionPlays?.length ?? 0)
                ? player.specificExtraActionPlays?.[0] : undefined;
            // 此事件表达“视为打出行动”的规则事实，没有实体卡从区域中离开。
            const fact = buildActionPlayedEvent({
                playerId: ctx.playerId, cardUid: `action-replacement:${ctx.cardUid}:${ctx.state.turnNumber}:${ordinal}`,
                defId: ctx.defId, actionPlayOrdinal: ordinal, timestamp: ctx.now,
                replacementSourceUid: ctx.cardUid, replacedSpecificCardUid: specific?.cardUid,
                isExtraAction: !!specific,
                sourceCommandType: SU_COMMANDS.ACTIVATE_MINION_ONGOING,
            });
            return { events: [fact, ...buildStandardDrawEvents(ctx.state, ctx.playerId, 1, ctx.random, ctx.now)] };
        },
    });
}
