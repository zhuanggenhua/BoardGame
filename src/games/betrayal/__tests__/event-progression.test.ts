import { expect, it } from 'vitest';
import type { MatchState } from '../../../engine/types';
import { BetrayalDomain, betrayalAiRuntime, engineConfig, type BetrayalCore } from '../game';
import type { BetrayalCommandMap } from '../commandTypes';
import { BETRAYAL_DISCOVERY_POOLS, isBetrayalOptionalHauntRollRuntimeSupported, type BetrayalTraitKey, type BetrayalUseEffectSeed } from '../scenarioConfig';
import { createBetrayalCommand, createBetrayalScriptedRandom, createStartedFirstScenarioCore } from '../testing/firstScenarioTestUtils';
import { discoverTestRoom, findTestRoomByVisualId, setTestRoomDiscoveryDeck, setNextEventSymbolRoomForTarget, setTestExplorerInventory, setTestOmenInventoryForHauntRoll } from './helpers/firstScenarioRuntimeHarness';
import { buildLatestDiscoveryDisplayEntry, resolveBetrayalLatestDiscoverySelectionPresentation, resolveBetrayalLatestDiscoveryPanelPresentation } from '../latestDiscoveryPresentation';
import { resolveEventRollConfirmationPresentation, resolveRecentRollAcknowledgementPresentation } from '../recentRollPresentation';

type Card = typeof BETRAYAL_DISCOVERY_POOLS.events[number];
type Route = {
    card: Card;
    total?: number;
    trait?: BetrayalTraitKey;
    accept?: boolean;
    item?: boolean;
    haunt?: boolean;
    checks?: number;
    damage: number[];
    floor?: 'upper' | 'basement';
    blockedPassage?: boolean;
    conservatory?: boolean;
};

function damageDice(effect: BetrayalUseEffectSeed): number {
    if (effect.mode === 'rolledDamage') return effect.dice;
    return effect.mode === 'compound' ? effect.effects.reduce((sum, child) => sum + damageDice(child), 0) : 0;
}

function routes(card: Card): Route[] {
    const e = card.effect;
    const cases: Route[] = [];
    const add = (route: Partial<Route>, count = 0) => {
        for (let n = 0; n < 3 ** count; n++) {
            const damage = Array.from({ length: count }, (_, i) => Math.floor(n / 3 ** i) % 3);
            cases.push({ card, ...route, damage });
        }
    };
    if (card.roll) {
        for (const branch of card.roll.branches) add({ total: branch.min }, damageDice(branch.effect));
    } else if (e?.mode === 'chooseTraitRoll') {
        for (const trait of e.allowedTraits) for (const branch of e.branches) {
            add({ trait, total: branch.min }, damageDice(branch.effect));
        }
    } else if (e?.mode === 'optionalEventRoll') {
        add({ accept: false });
        for (const branch of e.roll.branches) add({ accept: true, total: branch.min }, damageDice(branch.effect));
    } else if (e?.mode === 'optionalHauntRoll') {
        add({ accept: false }, damageDice(e.skippedOrStartedEffect));
        if (isBetrayalOptionalHauntRollRuntimeSupported(e.successHauntId)) {
            add({ accept: true, haunt: true });
            add({ accept: true, haunt: false });
        }
    } else if (e?.mode === 'optionalItemEffect') {
        add({ accept: true, item: true });
        for (const item of [true, false]) {
            if (e.declineEffect.mode === 'traitRoll') {
                for (const branch of e.declineEffect.branches) add({ accept: false, item, total: branch.min });
            } else add({ accept: false, item }, damageDice(e.declineEffect));
        }
    } else if (e?.mode === 'optionalEffect') {
        add({ accept: true });
        add({ accept: false });
    } else if (e?.mode === 'allTraitChecks') {
        for (let checks = 0; checks < 2 ** e.traits.length; checks++) add({ checks });
    } else add({});
    if (e?.mode === 'placeExplorerInNextFloorStartingRoom') {
        add({ floor: 'basement' });
        add({ floor: 'upper' });
    }
    if (e?.mode === 'compound' && e.effects.some(child => child.mode === 'placeExplorerInDiscoveredRoomByFloor' && child.requiredIfDiscoveredVisualIds?.includes('conservatory'))) {
        add({ conservatory: true });
    }
    if (card.roll?.branches.some(branch => branch.effect.mode === 'compound' && branch.effect.effects.some(child => child.mode === 'placeSecretPassageToken'))) {
        add({ floor: 'basement', total: 0, blockedPassage: true });
    }
    return cases;
}

function state(core: BetrayalCore): MatchState<BetrayalCore> {
    return { core, sys: {} as MatchState<BetrayalCore>['sys'] };
}

// Run one command at a time. The convenience explorer also rolls and confirms on behalf of the player.
function step(core: BetrayalCore, type: keyof BetrayalCommandMap, payload: BetrayalCommandMap[keyof BetrayalCommandMap], dice: number[], tick: number, actor = '0') {
    const command = createBetrayalCommand(type, actor, payload, tick);
    const current = state(core);
    const validation = BetrayalDomain.validate(current, command);
    expect(validation.valid, type + ': ' + validation.error).toBe(true);
    const events = BetrayalDomain.execute(current, command, createBetrayalScriptedRandom(...dice));
    expect(events.length, type).toBeGreaterThan(0);
    return events.reduce((draft, event) => BetrayalDomain.reduce(draft, event), core);
}

function panelFor(core: BetrayalCore, closed: boolean, viewer = '0', readable = true) {
    const entry = buildLatestDiscoveryDisplayEntry(core);
    const dismissedLatestDiscoveryKey = closed && entry ? entry.key : null;
    const selection = resolveBetrayalLatestDiscoverySelectionPresentation({
        core, currentEntry: entry, queue: [], dismissedLatestDiscoveryKey,
        dismissedLatestDiscoveryKeys: new Set(closed && entry ? [entry.sourceKey] : []),
    });
    return resolveBetrayalLatestDiscoveryPanelPresentation({
        core, selection, dismissedLatestDiscoveryKey, dismissedRecentRollId: null,
        viewerPlayerId: viewer, inventoryActionPlayerId: viewer, hasRecentRollModifier: false,
        isConfirmedExorciseRoll: false, pendingEventChoice: core.pendingEventChoice,
        shouldShowHauntRevealCue: false, shouldPauseHauntBoardActions: false, scenarioReaderOpen: false,
        shouldShowScenarioStartOpening: false, latestDiscoverySearchRevealIndex: 0,
        eventRollConfirmation: resolveEventRollConfirmationPresentation(core, viewer),
        isRecentRollReadable: readable, t: key => key,
    });
}

const matrix = BETRAYAL_DISCOVERY_POOLS.events.flatMap(routes).map(route => ({
    ...route,
    label: [route.card.name, ...Object.entries(route).filter(([k]) => k !== 'card').map(([k,v]) => k + '=' + v)].join(' '),
}));
it('事件池每张牌都生成可推进路径', () => {
    expect(new Set(matrix.map(route => route.card.name)).size).toBe(BETRAYAL_DISCOVERY_POOLS.events.length);
});
const cases = matrix.flatMap(route => (route.floor ? [false] : [false, true]).map(chapel => ({ ...route, chapel })));
it.each(cases)('$label chapel=$chapel', route => {
    const { card, total, trait, damage, accept, checks } = route;
    let core = createStartedFirstScenarioCore();
    // Keep the actual explorer tracks for the normal run, including the low-stat boundary.
    if (route.item) setTestExplorerInventory(core, '0', [{ id: 'map', name: '地图', kind: 'item' }]);
    if (route.haunt !== undefined) setTestOmenInventoryForHauntRoll(core);
    core.drawOrder = ['event'];
    core.eventOrder = [card];
    core.deckCounts.event = 1;
    const roomId = route.floor === 'basement' ? 'basement-east' : route.floor === 'upper' ? 'upper-north' : 'ground-north';
    if (route.chapel) {
        setTestRoomDiscoveryDeck(core, [{ floor: 'ground', room: findTestRoomByVisualId('ground', 'chapel') }]);
    } else setNextEventSymbolRoomForTarget(core, roomId);
    if (route.floor) {
        core.currentExplorer.roomId = core.activeRoomId = route.floor + '-landing';
        if (route.blockedPassage) core.rooms.find(room => room.id === core.activeRoomId)!.markerTokens = ['secretPassage'];
    } else core = step(core, 'MOVE_TO_ROOM', { roomId: 'hallway' }, [], 1);
    if (route.conservatory) {
        discoverTestRoom(core, 'ground-south', '温室');
        core.rooms.find(room => room.id === 'ground-south')!.visualId = 'conservatory';
    }
    core = step(core, 'EXPLORE_ROOM', { roomId }, [], 2);
    expect(core.latestDiscovery?.title).toBe(card.name);
    let rolled = false;
    let damageRollSeen = false;
    let check = 0;
    let chose = false;
    const path: string[] = [];
    for (let tick = 3; tick < 30; tick++) {
        if (core.phase === 'haunt' || core.phase === 'endgame' || core.currentPlayer !== '0') break;
        const roll = core.recentRoll;
        const observer = panelFor(core, false, '1', false);
        if (observer.shouldShow) {
            // 旁观者只有在看到骰盘时才能发出可读信号，后续房间奖励不能再等待上一次骰盘。
            if (observer.shouldShowRoll) expect(observer.continueButton.eventRollReadable).toBe(false);
            else if (!core.pendingEventRollResolution && core.pendingCardResolutionQueue?.length) {
                expect(observer.continueButton.eventRollReadable).toBeUndefined();
            }
        }
        if (roll?.kind === 'eventRolledDamage') {
            damageRollSeen = true;
            expect(roll.dice).toEqual(damage);
            if (core.pendingDamageAllocation) {
                expect(BetrayalDomain.validate(state(core), createBetrayalCommand('END_TURN', '0', {})).valid).toBe(false);
            }
            expect(resolveRecentRollAcknowledgementPresentation(core, '0').canViewerAcknowledge).toBe(true);
            for (const closed of [false, true]) expect(panelFor(core, closed).shouldShowRecentRollReview).toBe(true);
        }
        if (core.pendingEventRollResolution && !core.recentAllTraitCheck) {
            const panel = panelFor(core, false);
            expect(panel.shouldShowRoll).toBe(true);
            expect(panel.continueButton.disabled).toBe(false);
        }
        const actor = core.pendingDamageAllocation?.playerId ?? '0';
        const commands = betrayalAiRuntime.buildLegalActions({ state: state(core), playerId: actor })
            .map(action => action.commands[0]);
        if (roll?.kind === 'eventRolledDamage') {
            expect(commands[0]?.type).toBe('ACKNOWLEDGE_RECENT_ROLL');
            const recovery = engineConfig.onlineAiRecovery.resolveSeatLegalOnlyRecovery({ state: state(core), phase: core.phase });
            expect(recovery).toMatchObject({ playerId: actor, command: { type: 'ACKNOWLEDGE_RECENT_ROLL' } });
        }
        const next = commands.find(c => c.type === 'END_TURN')
            ?? commands.find(c => !chose && accept !== undefined && c.type === 'RESOLVE_EVENT_CHOICE' && (c.payload as BetrayalCommandMap['RESOLVE_EVENT_CHOICE']).accept === accept)
            ?? commands.find(c => c.type === 'RESOLVE_EVENT_CHOICE' && (!trait || chose || (c.payload as BetrayalCommandMap['RESOLVE_EVENT_CHOICE']).trait === trait))
            ?? commands[0];
        if (!next) throw Error('无后续动作 ' + path.join(' → ') + ' ' + core.pendingEventChoice?.effect.mode);
        if (next.type === 'ACKNOWLEDGE_CARD_RESOLUTION') {
            const panel = panelFor(core, false);
            expect(panel.shouldShow, path.join(' → ')).toBe(true);
            expect(panel.canCurrentViewerAcknowledgeCardResolution || panel.canAdvanceSearch).toBe(true);
            expect(panel.continueButton.disabled).toBe(false);
        }
        if (next.type === 'ROLL_EVENT') expect(panelFor(core, false).canCurrentViewerStartEventRoll).toBe(true);
        let payload = next.payload as BetrayalCommandMap['RESOLVE_EVENT_CHOICE'];
        let dice = damage.length ? damage.map(pip => pip + 1) : Array(8).fill(1);
        if (next.type === 'RESOLVE_EVENT_CHOICE' && !chose) {
            if (accept !== undefined) payload = route.item && accept ? { accept, cardId: 'map', trait: 'knowledge' } : { ...payload, accept };
            if (trait) expect(payload.trait).toBe(trait);
            chose = true;
        }
        if (next.type === 'ROLL_EVENT' || next.type === 'RESOLVE_EVENT_CHOICE') {
            if (checks !== undefined && check < 4) dice = Array(8).fill((checks >> check++) & 1 ? 3 : 1);
            else if (total !== undefined && !rolled) dice = Array.from({ length: 8 }, (_, i) => 1 + Math.min(2, Math.max(0, total - i * 2)));
            else if (route.haunt) dice = Array(8).fill(3);
        }
        path.push(next.type);
        core = step(core, next.type as keyof BetrayalCommandMap, payload, dice, tick, actor);
        if (total !== undefined && !rolled && core.recentRoll) {
            expect(core.recentRoll.dice.reduce((a,b) => a+b, 0)).toBe(total);
            rolled = true;
        }
    }
    if (damage.length) expect(damageRollSeen, path.join(' → ')).toBe(true);
    if (total !== undefined) expect(rolled).toBe(true);
    if (accept !== undefined) expect(chose).toBe(true);
    if (checks !== undefined) expect(check).toBe(4);
    if (route.haunt !== undefined) expect(core.scenarioRuntime.hauntTriggered).toBe(route.haunt);
    if (!route.haunt) {
        expect(core.currentPlayer, path.join(' → ')).toBe('1');
        const first = betrayalAiRuntime.buildLegalActions({ state: state(core), playerId: '1' })[0]?.commands[0];
        if (!first) throw Error('交接后下一位没有合法动作 ' + path.join(' → '));
        step(core, first.type as keyof BetrayalCommandMap, first.payload as BetrayalCommandMap[keyof BetrayalCommandMap], [], 31, '1');
    }
});
