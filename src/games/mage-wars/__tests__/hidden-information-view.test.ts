import { describe, expect, it } from 'vitest';
import { applyPlayerViewToState } from '../../../engine/ai/playerView';
import { getUndoSnapshotCount } from '../../../engine/systems/UndoSystem';
import { stripStateForTransport } from '../../../engine/transport/stateProjection';
import { MAGE_WARS_EVENTS } from '../domain/events';
import { ARENA_ZONE_IDS, MAGE_IDS } from '../domain/ids';
import { engineConfig } from '../game';
import { migrateMageWarsLegacyHiddenIds } from '../domain/legacyHiddenIdMigration';
import { formatMageWarsActionEntry } from '../actionLog';
import { MAGE_WARS_COMMANDS } from '../domain/commands';
import { makeArenaObject, planCommand, runCommand, setupState, withArenaObject, withPlayerMage } from './helpers/domainFlowHarness';

describe('hidden information in player and spectator views', () => {
    it('sends book totals without sending other seats’ spell lists', () => {
        const state = setupState('planning');
        for (const viewer of ['0', '1', null]) {
            const view = stripStateForTransport(applyPlayerViewToState(engineConfig, state, viewer)) as typeof state;
            for (const id of state.core.playerOrder) {
                expect(view.core.players[id].spellbookCount).toBe(state.core.players[id].spellbookCount);
                expect(view.core.players[id].spellbookEntries).toEqual(id === viewer ? state.core.players[id].spellbookEntries : []);
            }
        }
    });

    it('keeps the new binding private in the arena and transported history', () => {
        const state = setupState('planning');
        state.core = withPlayerMage(state.core, '0', MAGE_IDS.WIZARD_APPRENTICE);
        const planned = runCommand(state, planCommand([3716]));
        expect(planned.success).toBe(true);
        const cast = runCommand({ ...planned.state, sys: { ...planned.state.sys, phase: 'initiativeQuickcast' } }, {
            type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0',
            payload: { spellCardId: 3716, manaCost: 5, targetPlayerId: '0', boundSpellCardId: 1704 },
        });
        expect(cast.success).toBe(true);
        for (const viewer of ['0', '1', null]) {
            const view = stripStateForTransport(applyPlayerViewToState(engineConfig, cast.state, viewer)) as typeof state;
            const staff = Object.values(view.core.objects).find(object => object.sourceSpellCardId === 3716);
            expect(staff).toBeDefined();
            expect(staff?.boundSpellCardId).toBe(viewer === '0' ? 1704 : undefined);
            if (viewer !== '0') expect(JSON.stringify(view.sys)).not.toContain('"boundSpellCardId":1704');
        }
    });

    it.each([1914, 1913])('hides the cast event of face-down enchantment %i', (cardId) => {
        const object = makeArenaObject('mwobj-0-hidden-20', '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: cardId, revealed: false,
        });
        const state = setupState('creatureAction');
        state.core = withArenaObject(state.core, object);
        state.sys.eventStream.entries = [{ id: 1, event: {
            type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
            payload: { playerId: '0', spellCardId: cardId }, timestamp: 1,
        } }, { id: 2, event: {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED, payload: { object }, timestamp: 2,
        } }];
        const log = formatMageWarsActionEntry({
            command: { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: {} },
            events: state.sys.eventStream.entries.map((entry) => entry.event), state,
        });
        expect(JSON.stringify(log)).not.toContain(String(cardId));
        expect(JSON.stringify(applyPlayerViewToState(engineConfig, state, '0').sys.eventStream)).toContain(String(cardId));
        for (const playerId of ['1', null]) {
            expect(JSON.stringify(applyPlayerViewToState(engineConfig, state, playerId).sys.eventStream)).not.toContain(String(cardId));
        }
        delete state.core.objects[object.id];
        expect(JSON.stringify(applyPlayerViewToState(engineConfig, state, '1').sys.eventStream)).not.toContain(String(cardId));
    });
    it.each([1901, 1913])('keeps card %i private across projected resync and undo snapshots', (cardId) => {
        const id = `mwobj-1-${cardId}-12`;
        const object = makeArenaObject(id, '1', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: cardId, name: '暗置测试结界', revealed: false,
            ...(cardId === 1913 ? { anchoredToZoneId: ARENA_ZONE_IDS.A2 } : { anchoredToPlayerId: '0' }),
        });
        const state = setupState('creatureAction');
        state.core = withArenaObject(state.core, object);
        state.sys.undo.snapshots = [{ core: state.core, sys: { pending: { targetObjectId: id } } }] as typeof state.sys.undo.snapshots;
        state.sys.eventStream.entries = [{ id: 1, event: {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED, payload: { object }, timestamp: 1,
        } }];
        const server = migrateMageWarsLegacyHiddenIds(state);
        const expectedId = Object.keys(server.core.objects)[0];
        const directView = applyPlayerViewToState(engineConfig, state, '0') as typeof state;
        const resyncView = applyPlayerViewToState(engineConfig, server, '0') as typeof state;
        expect(Object.keys(directView.core.objects)).toEqual(Object.keys(resyncView.core.objects));
        expect(directView.core.objects[expectedId]).toMatchObject(cardId === 1913 ? { anchoredToZoneId: ARENA_ZONE_IDS.A2 } : { anchoredToPlayerId: '0' });
        const snapshot = server.sys.undo.snapshots[0] as typeof state;
        expect(snapshot.core.objects[expectedId]).toBeDefined();
        expect(migrateMageWarsLegacyHiddenIds(snapshot).core.objects[expectedId]).toBeDefined();
        expect(JSON.stringify(server.sys.eventStream)).not.toContain(id);
        for (const viewer of ['0', null]) {
            const reconnected = applyPlayerViewToState(engineConfig, server, viewer) as typeof state;
            const transported = stripStateForTransport(reconnected) as typeof state;
            expect(transported.sys.undo.snapshots).toEqual([]);
            expect(getUndoSnapshotCount(transported.sys.undo)).toBe(1);
            expect(JSON.stringify(transported.sys.undo)).not.toContain(String(cardId));
            const restored = applyPlayerViewToState(engineConfig, { ...server, core: snapshot.core, sys: { ...server.sys, ...snapshot.sys } }, viewer) as typeof state;
            expect(JSON.stringify({ core: reconnected.core.objects, stream: reconnected.sys.eventStream, log: reconnected.sys.actionLog })).not.toContain(String(cardId));
            expect(JSON.stringify(restored.core.objects)).not.toContain(String(cardId));
        }
    });
    it('migrates legacy hidden IDs and all state references without changing the original state', () => {
        const oldId = 'mwobj-0-1901-1';
        const enchantment = makeArenaObject(oldId, '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1901, sourceObjectId: 'spell-card-1901',
            name: '法力失效', revealed: false, anchoredToPlayerId: '1',
        });
        const state = setupState('creatureAction');
        state.core = withArenaObject(state.core, enchantment);
        const longerId = 'mwobj-0-1901-10';
        state.core = withArenaObject(state.core, { ...enchantment, id: longerId });
        state.core = withArenaObject(state.core, makeArenaObject('mwobj-0-1901-100', '0', ARENA_ZONE_IDS.A2, {
            kind: 'creature', sourceSpellCardId: 1901,
        }));
        state.sys.eventStream.entries = [{ id: 1, event: {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED, payload: { object: enchantment }, timestamp: 1,
        } }];
        state.sys.undo.snapshots = [{ core: state.core, sys: { pending: { targetObjectId: oldId, interactionId: `mw-spell-response-${oldId}-0-42-reveal` } } }] as typeof state.sys.undo.snapshots;
        const migrated = migrateMageWarsLegacyHiddenIds(state);
        const migratedObject = Object.values(migrated.core.objects).find((object) => object.sourceSpellCardId === 1901)!;
        expect(migratedObject.id).not.toContain('1901');
        expect(migrated.core.arena.find((zone) => zone.id === ARENA_ZONE_IDS.A2)?.objectIds).toContain(migratedObject.id);
        expect(migrated.core.arena.find((zone) => zone.id === ARENA_ZONE_IDS.A2)?.objectIds)
            .toEqual(expect.arrayContaining(Object.keys(migrated.core.objects)));
        expect(JSON.stringify(migrated.sys.eventStream)).toContain(migratedObject.id);
        expect(JSON.stringify(migrated.sys.eventStream)).not.toContain(oldId);
        expect(JSON.stringify(migrated.sys.undo.snapshots)).not.toContain(`"${oldId}"`);
        expect(JSON.stringify(migrated.sys.undo.snapshots)).toContain(migratedObject.id);
        expect(JSON.stringify(migrated.sys.undo.snapshots)).toContain(`mw-spell-response-${migratedObject.id}-0-42-reveal`);
        expect(state.core.objects[oldId]).toBe(enchantment);
        expect(migrated.core.objects['mwobj-0-1901-100']?.id).toBe('mwobj-0-1901-100');
        const opponent = applyPlayerViewToState(engineConfig, state, '1') as typeof state;
        expect(JSON.stringify(opponent.core.objects[migratedObject.id])).not.toContain('1901');
        expect(Object.keys(opponent.core.objects)).toContain(migratedObject.id);
    });
    it('keeps planned spells and unrevealed enchantments private in core and event history', () => {
        const enchantment = makeArenaObject('hidden-enchantment', '0', ARENA_ZONE_IDS.A2, {
            kind: 'enchantment', sourceSpellCardId: 1901, sourceObjectId: 'spell-card-1901',
            name: '法力失效', rulesText: '隐藏规则', revealed: false, anchoredToPlayerId: '1',
        });
        const state = setupState('planning');
        state.core = withArenaObject(state.core, enchantment);
        state.core.players['0'].preparedSpellCardIds = [1901];
        state.sys.eventStream.entries = [
            { id: 1, event: { type: MAGE_WARS_EVENTS.SPELLS_PLANNED, payload: { playerId: '0', spellCardIds: [1901] }, timestamp: 1 } },
            { id: 2, event: { type: MAGE_WARS_EVENTS.ARENA_OBJECT_SUMMONED, payload: { object: enchantment }, timestamp: 2 } },
        ];
        const own = applyPlayerViewToState(engineConfig, state, '0') as typeof state;
        expect(own.core.objects[enchantment.id].sourceSpellCardId).toBe(1901);
        for (const playerId of ['1', null]) {
            const view = applyPlayerViewToState(engineConfig, state, playerId) as typeof state;
            expect(view.core.players['0'].preparedSpellCardIds).not.toContain(1901);
            expect(view.core.objects[enchantment.id]).toMatchObject({ revealed: false, anchoredToPlayerId: '1' });
            expect(JSON.stringify(view.core.objects[enchantment.id])).not.toContain('1901');
            expect(JSON.stringify(view.sys.eventStream.entries)).not.toContain('1901');
        }
    });
});
