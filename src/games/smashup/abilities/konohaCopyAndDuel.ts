import { registerAbilityProgram, resolveOnPlay, resolveTalent, validateTalentUse, type AbilityContext } from '../domain/abilityRegistry';
import { buildMinionTargetOptions, findMinionOnBases } from '../domain/abilityHelpers';
import { createAbilityRuntimeContinuation, createAbilityRuntimeSimpleChoice, createBranchProgram, createEffectProgram, createPromptProgram } from '../domain/abilityRuntime';
import { startDuelWithEvents } from '../domain/duel';
import { grantedAbility } from '../domain/grantedAbility';
import { isCardSuppressed } from '../domain/ongoingEffects';
import { SU_EVENTS, type SmashUpCore, type SmashUpEvent } from '../domain/types';

const COPY = 'diy_konoha_kakashi';
const BATTLE = 'diy_konoha_final_valley_battle';

function copyOptions(core: SmashUpCore, ctx: AbilityContext) {
    const candidates = core.bases.flatMap((base, baseIndex) => base.minions
        .filter(m => m.uid !== ctx.cardUid && (grantedAbility(core, m) ?? m.defId) !== COPY)
        .map(m => ({ uid: m.uid, defId: m.defId, baseIndex })));
    return buildMinionTargetOptions(candidates, { state: core, sourcePlayerId: ctx.playerId,
        sourceDefId: COPY, sourceKind: 'nonAction', semanticRole: 'reference' });
}

function copiedId(ctx: AbilityContext) {
    const self = findMinionOnBases(ctx.state, ctx.cardUid);
    return self && grantedAbility(ctx.state, self.minion);
}

// Resolve after the metadata event commits, so copied prompts see the actual board.
const immediate = createEffectProgram<AbilityContext, SmashUpCore, SmashUpEvent>(ctx => {
    const core = ctx.matchState.core;
    const self = findMinionOnBases(core, ctx.cardUid);
    if (!self || grantedAbility(core, self.minion) !== ctx.defId || isCardSuppressed(core, ctx.cardUid)) return [];
    return resolveOnPlay(ctx.defId)?.({ ...ctx, state: core, baseIndex: self.baseIndex }) ?? [];
}, { stableId: 'smashup:granted-on-play:v1' });

const copyPrompt = createPromptProgram<AbilityContext>({
    sourceId: COPY,
    buildInteraction: ctx => {
        const interaction = createAbilityRuntimeSimpleChoice(`${COPY}_${ctx.now}`, ctx.playerId, '旗木卡卡西：选择要复制能力的随从',
            copyOptions(ctx.state, ctx), { sourceId: COPY, targetType: 'minion', titleKey: 'ui.diy_konoha_copy_title',
                responseValidationMode: 'live', autoResolveIfSingle: false });
        interaction.data.optionsGenerator = state => copyOptions(state.core as SmashUpCore, ctx);
        return interaction;
    },
    onResolve: ({ context, state, value, timestamp, random }) => {
        const uid = (value as { minionUid?: string }).minionUid;
        const self = findMinionOnBases(state.core, context.cardUid);
        if (!self || !uid || isCardSuppressed(state.core, context.cardUid) ||
            !copyOptions(state.core, context).some(o => o.value.minionUid === uid)) return { events: [] };
        const target = findMinionOnBases(state.core, uid);
        if (!target) return { events: [] };
        const defId = grantedAbility(state.core, target.minion) ?? target.minion.defId;
        const events: SmashUpEvent[] = [{
            type: SU_EVENTS.MINION_METADATA_UPDATED, timestamp,
            payload: { minionUid: context.cardUid, baseIndex: self.baseIndex, reason: COPY,
                metadataUpdate: { grantedAbility: defId, grantedAbilityTurn: state.core.turnNumber },
                readyGrantedTalent: Boolean(resolveTalent(defId)) },
        }];
        if (resolveOnPlay(defId)) {
            events.push(createAbilityRuntimeContinuation({
                matchState: state, state: state.core, cardUid: context.cardUid, playerId: context.playerId,
                baseIndex: self.baseIndex, defId, now: timestamp, random,
            }, immediate).createEvent(timestamp));
        }
        return { events };
    },
});

type DuelContext = AbilityContext & { firstUid?: string };
function duelOptions(core: SmashUpCore, ctx: DuelContext) {
    if (core.activeDuel) return [];
    const candidates = core.bases.flatMap((base, baseIndex) => {
        if (!base.minions.some(m => m.controller === ctx.playerId)) return [];
        if (ctx.firstUid && !base.minions.some(m => m.uid === ctx.firstUid)) return [];
        return base.minions.map(m => ({ uid: m.uid, defId: m.defId, baseIndex }));
    });
    const options = buildMinionTargetOptions(candidates, { state: core, sourcePlayerId: ctx.playerId,
        sourceDefId: BATTLE, sourceKind: 'action', effectType: 'affect', respectActionProtection: true });
    return options.filter(({ value }) => value.minionUid !== ctx.firstUid && options.some(other =>
        other.value.baseIndex === value.baseIndex && other.value.minionUid !== value.minionUid &&
        (!ctx.firstUid || other.value.minionUid === ctx.firstUid)));
}

function duelPrompt(sourceId: string, second: boolean): ReturnType<typeof createPromptProgram<DuelContext>> {
    return createPromptProgram<DuelContext>({
        sourceId,
        buildInteraction: ctx => {
            const interaction = createAbilityRuntimeSimpleChoice(`${sourceId}_${ctx.now}`, ctx.playerId,
                second ? '选择同一基地的另一个决斗随从' : '终末谷之战：选择第一个决斗随从',
                duelOptions(ctx.matchState.core, ctx), { sourceId, targetType: 'minion', autoResolveIfSingle: false,
                    responseValidationMode: 'live', titleKey: second ? 'ui.diy_konoha_duel_second_title' : 'ui.diy_konoha_duel_first_title' });
            interaction.data.optionsGenerator = state => duelOptions(state.core as SmashUpCore, ctx);
            return interaction;
        },
        onResolve: ({ state, context, value, timestamp, random }) => {
            const uid = (value as { minionUid?: string }).minionUid;
            if (!uid || !duelOptions(state.core, context).some(o => o.value.minionUid === uid)) return { events: [] };
            if (!context.firstUid) return { events: [], continuation: createAbilityRuntimeContinuation({
                ...context, state: state.core, matchState: state, now: timestamp, firstUid: uid, random,
            }, secondDuelist) };
            const result = startDuelWithEvents(state, {
                sourceId: BATTLE, sourcePlayerId: context.playerId, challengerMinionUid: context.firstUid,
                challengedMinionUid: uid, outcome: 'return_loser_to_source',
            }, timestamp);
            return { events: result.events, matchState: result.state };
        },
    });
}
const secondDuelist = duelPrompt('diy_konoha_final_valley_battle_second', true);

export function registerKonohaCopyAndDuel() {
    registerAbilityProgram(COPY, 'talent', {
        validateUse: ctx => {
            const defId = copiedId(ctx);
            if (!defId) return copyOptions(ctx.state, ctx).length ? null : '没有可复制的随从';
            if (defId === COPY || !resolveTalent(defId)) return '没有可发动的复制天赋';
            const result = validateTalentUse({ ...ctx, defId });
            return result.valid ? null : result.error ?? '无法发动此天赋';
        },
        program: createBranchProgram<AbilityContext, SmashUpCore, SmashUpEvent>({
            when: ctx => Boolean(copiedId(ctx)),
            then: createEffectProgram(ctx => {
                const defId = copiedId(ctx);
                return defId && defId !== COPY ? resolveTalent(defId)?.({ ...ctx, defId }) ?? [] : [];
            }),
            else: copyPrompt,
        }),
    });
    registerAbilityProgram(BATTLE, 'onPlay', { program: createBranchProgram<DuelContext, SmashUpCore, SmashUpEvent>({
        when: ctx => duelOptions(ctx.state, ctx).length > 0, then: duelPrompt(BATTLE, false),
        else: createEffectProgram(() => []),
    }) });
}
