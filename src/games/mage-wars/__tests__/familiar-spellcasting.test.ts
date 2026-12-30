import { describe, expect, it } from 'vitest';
import { createInitialSystemState, executePipeline } from '../../../engine/pipeline';
import type { MatchState, RandomFn } from '../../../engine/types';
import {
    getMageWarsSpellCardFromConfig,
    getPresetSpellbookCardIdsFromConfig,
    getPresetSpellbookCountFromConfig,
    getPresetSpellbookEntriesFromConfig,
} from '../data/configPackage';
import { MageWarsDomain, MAGE_WARS_COMMANDS, MAGE_WARS_EVENTS } from '../domain';
import { reduceEvent } from '../domain/reducer';
import { ARENA_ZONE_IDS, MAGE_IDS } from '../domain/ids';
import { getMageWarsObjectDefenseProfiles, isMageWarsObjectDefenseProfileReady } from '../domain/spellRules';
import type { MageWarsArenaObjectState, MageWarsCore } from '../domain/types';
import { engineConfig } from '../game';

const playerIds = ['0', '1'];
const fixedRandom: RandomFn = {
    random: () => 0.5,
    d: () => 3,
    range: (min: number) => min,
    shuffle: <T,>(array: T[]) => [...array],
};

function stateFor(core: MageWarsCore, phase: 'planning' | 'deployment' | 'initiativeQuickcast' | 'creatureAction'): MatchState<MageWarsCore> {
    return {
        core,
        sys: {
            ...createInitialSystemState(playerIds, engineConfig.systems, 'local:mage-wars-familiar-spellcasting'),
            phase,
        },
    };
}

function addObject(core: MageWarsCore, object: MageWarsArenaObjectState): MageWarsCore {
    return {
        ...core,
        objects: { ...core.objects, [object.id]: object },
        arena: core.arena.map((zone) => zone.id !== object.zoneId
            ? zone
            : { ...zone, objectIds: [...zone.objectIds, object.id] }),
    };
}

function sourceObject(
    id: string,
    sourceSpellCardId: 2905 | 2908 | 2218 | 2212,
    kind: 'creature' | 'conjuration',
    zoneId: typeof ARENA_ZONE_IDS[keyof typeof ARENA_ZONE_IDS],
    mana: number,
): MageWarsArenaObjectState {
    const source = getMageWarsSpellCardFromConfig(sourceSpellCardId)?.spellcastingSource;
    if (!source) throw new Error(`missing test source ${sourceSpellCardId}`);
    return {
        id,
        kind,
        ownerId: '0',
        sourceSpellCardId,
        sourceObjectId: `spell-${sourceSpellCardId}`,
        spellcastingSource: source,
        mana,
        name: sourceSpellCardId === 2905 ? '花仙魔宠菲蕾拉' : sourceSpellCardId === 2908 ? '乌鸦魔宠胡金' : sourceSpellCardId === 2218 ? '巢穴' : '战斗锻炉',
        zoneId,
        life: sourceSpellCardId === 2908 ? 5 : sourceSpellCardId === 2218 ? 13 : 6,
        damage: 0,
        armor: sourceSpellCardId === 2908 ? 0 : sourceSpellCardId === 2218 ? 3 : 1,
        actionReady: kind === 'creature',
        guarding: false,
        statusTokens: {},
    };
}

function ordinaryCreature(id: string, zoneId: typeof ARENA_ZONE_IDS[keyof typeof ARENA_ZONE_IDS]): MageWarsArenaObjectState {
    return {
        id,
        kind: 'creature',
        ownerId: '0',
        sourceSpellCardId: 2906,
        sourceObjectId: 'spell-2906',
        name: '野性山猫',
        zoneId,
        life: 4,
        damage: 2,
        armor: 0,
        actionReady: true,
        guarding: false,
        statusTokens: {},
    };
}

function withMage(core: MageWarsCore, mageId: typeof MAGE_IDS[keyof typeof MAGE_IDS], mana: number): MageWarsCore {
    const spellbookEntries = getPresetSpellbookEntriesFromConfig(mageId);
    return {
        ...core,
        players: {
            ...core.players,
            '0': {
                ...core.players['0'],
                mageId,
                spellbookEntries,
                spellbookCount: getPresetSpellbookCountFromConfig(mageId),
                mana,
            },
        },
    };
}

describe('mage-wars familiar and spawn-point spellcasting', () => {
    it.each([
        { cardId: 2218, mageId: MAGE_IDS.BEASTMASTER_APPRENTICE, manaCost: 15, channeling: 2 },
        { cardId: 2212, mageId: MAGE_IDS.WARLOCK_APPRENTICE, manaCost: 8, channeling: 1 },
    ])('casts spawn-point card $cardId onto the arena before it can plan spells', ({ cardId, mageId, manaCost, channeling }) => {
        const core = withMage(MageWarsDomain.setup(playerIds, fixedRandom), mageId, 20);
        const state = stateFor({
            ...core,
            players: { ...core.players, '0': { ...core.players['0'], preparedSpellCardIds: [cardId], preparedSpellSlots: 1 } },
        }, 'initiativeQuickcast');
        const targetZoneId = ARENA_ZONE_IDS.A2;
        const cast = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            state,
            { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: { spellCardId: cardId, manaCost, targetZoneId } },
            fixedRandom,
            playerIds,
        );
        expect(cast.success, cast.error).toBe(true);
        expect(cast.state.core.players['0'].mana).toBe(20 - manaCost);
        expect(cast.state.core.players['0'].discardSpellCardIds).toEqual([]);
        expect(Object.values(cast.state.core.objects).find((object) => object.sourceSpellCardId === cardId)).toMatchObject({
            zoneId: targetZoneId, kind: 'conjuration', anchoredToZoneId: targetZoneId, mana: 0,
            spellcastingSource: { kind: 'spawn-point', phase: 'deployment', channeling },
        });
    });

    it('keeps source-card restrictions in the config package while standard spellbooks include their source cards', () => {
        expect(getMageWarsSpellCardFromConfig(2908)?.spellcastingSource).toEqual({
            abilityId: 'mw.source.2908.familiar',
            kind: 'familiar',
            phase: 'creatureAction',
            allowedSpellTypes: ['咒语'],
            maxSpellLevel: 2,
            channeling: 1,
        });
        expect(getMageWarsSpellCardFromConfig(2905)?.spellcastingSource).toMatchObject({
            kind: 'familiar', phase: 'creatureAction', allowedSpellTypes: ['结界'], channeling: 1,
        });
        expect(getMageWarsSpellCardFromConfig(2218)?.spellcastingSource).toEqual({
            abilityId: 'mw.source.2218.spawn-point',
            kind: 'spawn-point',
            phase: 'deployment',
            allowedSpellTypes: ['生物'],
            allowedTypeLineIncludes: ['动物'],
            channeling: 2,
        });
        expect(getMageWarsSpellCardFromConfig(2212)?.spellcastingSource).toEqual({
            abilityId: 'mw.source.2212.spawn-point',
            kind: 'spawn-point',
            phase: 'deployment',
            allowedSpellTypes: ['装备'],
            channeling: 1,
        });
        expect(getPresetSpellbookCardIdsFromConfig(MAGE_IDS.BEASTMASTER_APPRENTICE)).toContain(2218);
        expect(getPresetSpellbookCardIdsFromConfig(MAGE_IDS.WIZARD_APPRENTICE)).toContain(2908);
        expect(getPresetSpellbookCardIdsFromConfig(MAGE_IDS.WARLOCK_APPRENTICE)).toContain(2212);
    });

    it('plans and casts an equipment spell from Battle Forge during deployment', () => {
        const spellCardId = 3702;
        let core = withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.WARLOCK_APPRENTICE, 2);
        const forge = sourceObject('spawn-point-2212', 2212, 'conjuration', ARENA_ZONE_IDS.A1, 0);
        core = addObject(core, forge);

        const planned = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(core, 'planning'),
            {
                type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL,
                playerId: '0',
                payload: { objectId: forge.id, spellCardId },
            },
            fixedRandom,
            playerIds,
        );
        expect(planned.success).toBe(true);

        const cast = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(planned.state.core, 'deployment'),
            {
                type: MAGE_WARS_COMMANDS.CAST_SPELL,
                playerId: '0',
                payload: {
                    casterObjectId: forge.id,
                    spellCardId,
                    manaCost: 2,
                    targetPlayerId: '0',
                },
            },
            fixedRandom,
            playerIds,
        );

        expect(cast.success).toBe(true);
        expect(cast.state.core.objects[forge.id]).toMatchObject({
            preparedSpellCardId: undefined,
            mana: 0,
        });
        expect(cast.state.core.players['0'].mana).toBe(0);
        expect(cast.state.core.objects['mwobj-0-3702-1']).toMatchObject({
            sourceSpellCardId: spellCardId,
            anchoredToPlayerId: '0',
        });
    });

    it('lets the nature familiar plan an enchantment and limits her mana to its casting cost', () => {
        let core = withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.BEASTMASTER_APPRENTICE, 3);
        const familiar = { ...sourceObject('familiar-2905', 2905, 'creature', ARENA_ZONE_IDS.A2, 3), combatProfilesSource: 'config' as const };
        core = addObject(addObject(core, familiar), ordinaryCreature('enchantment-target', ARENA_ZONE_IDS.A2));
        const forbidden = MageWarsDomain.validate(stateFor(core, 'planning'), {
            type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL, playerId: '0', payload: { objectId: familiar.id, spellCardId: 3402 },
        });
        expect(forbidden.valid).toBe(false);
        const planned = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(core, 'planning'),
            { type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL, playerId: '0', payload: { objectId: familiar.id, spellCardId: 1914 } },
            fixedRandom, playerIds,
        );
        expect(planned.success, planned.error).toBe(true);
        const command = { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: {
            casterObjectId: familiar.id, spellCardId: 1914, manaCost: 2, targetObjectId: 'enchantment-target',
        } } as const;
        const insufficient = { ...planned.state.core, objects: { ...planned.state.core.objects, [familiar.id]: { ...planned.state.core.objects[familiar.id], mana: 0 } }, players: { ...planned.state.core.players, '0': { ...planned.state.core.players['0'], mana: 1 } } };
        expect(MageWarsDomain.validate(stateFor(insufficient, 'creatureAction'), command).error).toBe('insufficientMana');
        const cast = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(planned.state.core, 'creatureAction'), command, fixedRandom, playerIds,
        );
        expect(cast.success, cast.error).toBe(true);
        expect(cast.state.core.objects[familiar.id].mana).toBe(1);
        expect(cast.state.core.players['0'].mana).toBe(3);
        const enchantment = Object.values(cast.state.core.objects).find((object) => object.sourceSpellCardId === 1914)!;
        expect(enchantment).toMatchObject({ kind: 'enchantment', revealed: false, anchoredToObjectId: 'enchantment-target' });
        expect(enchantment.id).not.toContain('1914');
        const defense = getMageWarsObjectDefenseProfiles(familiar)[0];
        expect(defense).toMatchObject({ minRoll: 6, usesPerRound: null });
        expect(isMageWarsObjectDefenseProfileReady({ defenseUsesThisRound: { 'defense-0': 100 } }, defense)).toBe(true);
    });

    it('allows only a nature mage to summon the nature familiar', () => {
        const makeState = (mageId: typeof MAGE_IDS[keyof typeof MAGE_IDS]) => {
            const base = withMage(MageWarsDomain.setup(playerIds, fixedRandom), mageId, 20);
            const player = base.players['0'];
            return stateFor({ ...base, players: { ...base.players, '0': { ...player,
                spellbookEntries: [...(player.spellbookEntries ?? []), { spellCardId: 2905, count: 1 }],
                preparedSpellCardIds: [2905], preparedSpellSlots: 1,
            } } }, 'creatureAction');
        };
        const command = { type: MAGE_WARS_COMMANDS.CAST_SPELL, playerId: '0', payload: {
            spellCardId: 2905, manaCost: 12, targetZoneId: ARENA_ZONE_IDS.A3,
        } } as const;
        expect(MageWarsDomain.validate(makeState(MAGE_IDS.WIZARD_APPRENTICE), command).error).toBe('invalidMageRestriction');
        const summoned = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            makeState(MAGE_IDS.BEASTMASTER_APPRENTICE), command, fixedRandom, playerIds,
        );
        expect(summoned.success, summoned.error).toBe(true);
        expect(Object.values(summoned.state.core.objects).find((object) => object.sourceSpellCardId === 2905))
            .toMatchObject({ life: 6, armor: 0, spellcastingSource: { channeling: 1 } });
    });

    it('allows a familiar to replace its planned spell before the player submits planning', () => {
        let core = withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.WIZARD_APPRENTICE, 10);
        const familiar = sourceObject('replanning-familiar', 2908, 'creature', ARENA_ZONE_IDS.A2, 3);
        core = addObject(core, familiar);
        const player = core.players['0'];
        core = { ...core, players: { ...core.players, '0': { ...player,
            spellbookEntries: [{ spellCardId: 3402, count: 1 }, { spellCardId: 3403, count: 1 }],
        } } };
        const command = (spellCardId: number) => ({
            type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL, playerId: '0', payload: { objectId: familiar.id, spellCardId },
        } as const);
        const config = { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig };
        const first = executePipeline(config, stateFor(core, 'planning'), command(3402), fixedRandom, playerIds);
        expect(first.success, first.error).toBe(true);
        const second = executePipeline(config, first.state, command(3403), fixedRandom, playerIds);
        expect(second.success, second.error).toBe(true);
        expect(second.state.core.objects[familiar.id].preparedSpellCardId).toBe(3403);
        const submitted = { ...second.state, core: { ...second.state.core, phaseReadyPlayerIds: ['0'] } };
        expect(MageWarsDomain.validate(submitted, command(3402)).error).toBe('planningAlreadySubmitted');
        const cancel = { type: MAGE_WARS_COMMANDS.CANCEL_OBJECT_SPELL, playerId: '0', payload: { objectId: familiar.id } } as const;
        expect(MageWarsDomain.validate(submitted, cancel).error).toBe('planningAlreadySubmitted');
        const cancelled = executePipeline(config, second.state, cancel, fixedRandom, playerIds);
        expect(cancelled.success, cancelled.error).toBe(true);
        expect(cancelled.state.core.objects[familiar.id].preparedSpellCardId).toBeUndefined();
        expect(MageWarsDomain.validate(cancelled.state, command(3403)).valid).toBe(true);
    });

    it('plans and casts a familiar incantation from the familiar location with familiar-first payment', () => {
        const spellCardId = 3402;
        let core = withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.WIZARD_APPRENTICE, 2);
        const familiar = sourceObject('familiar-2908', 2908, 'creature', ARENA_ZONE_IDS.A2, 3);
        core = addObject(core, familiar);
        core = addObject(core, ordinaryCreature('healing-target', ARENA_ZONE_IDS.A2));

        const planned = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(core, 'planning'),
            {
                type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL,
                playerId: '0',
                payload: { objectId: familiar.id, spellCardId },
            },
            fixedRandom,
            playerIds,
        );
        expect(planned.success).toBe(true);
        expect(planned.state.core.players['0'].preparedSpellCardIds).toEqual([]);
        expect(planned.state.core.objects[familiar.id].preparedSpellCardId).toBe(spellCardId);
        expect(planned.state.sys.undo.snapshots).toHaveLength(1);
        const objectSpellLogEntry = planned.state.sys.actionLog.entries.find((entry) => (
            entry.kind === MAGE_WARS_EVENTS.OBJECT_SPELL_PLANNED
        ));
        expect(objectSpellLogEntry?.segments).toEqual([
            expect.objectContaining({
                type: 'i18n',
                key: 'actionLog.objectSpellPlanned',
                params: { objectId: familiar.name },
            }),
        ]);
        expect(JSON.stringify(objectSpellLogEntry?.segments)).not.toContain(String(spellCardId));
        expect(JSON.stringify(objectSpellLogEntry?.segments)).not.toContain('cardId');
        expect(MageWarsDomain.validate(stateFor(planned.state.core, 'deployment'), {
            type: MAGE_WARS_COMMANDS.CAST_SPELL,
            playerId: '0',
            payload: {
                casterObjectId: familiar.id,
                spellCardId,
                manaCost: 5,
                targetObjectId: 'healing-target',
            },
        }).error).toBe('wrongPhase');

        const cast = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(planned.state.core, 'creatureAction'),
            {
                type: MAGE_WARS_COMMANDS.CAST_SPELL,
                playerId: '0',
                payload: {
                    casterObjectId: familiar.id,
                    spellCardId,
                    manaCost: 5,
                    targetObjectId: 'healing-target',
                },
            },
            fixedRandom,
            playerIds,
        );

        expect(cast.success).toBe(true);
        expect(cast.events).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: MAGE_WARS_EVENTS.SPELL_CAST_RESOLVED,
                payload: expect.objectContaining({
                    caster: { kind: 'arena-object', objectId: familiar.id, ownerId: '0' },
                    objectManaCost: 3,
                    playerManaCost: 2,
                }),
            }),
        ]));
        expect(cast.state.core.objects[familiar.id]).toMatchObject({
            mana: 0,
            preparedSpellCardId: undefined,
            actionReady: false,
        });
        expect(cast.state.core.players['0'].mana).toBe(0);
        expect(cast.state.core.players['0'].discardSpellCardIds).toContain(spellCardId);
    });

    it.each([
        { spellCardId: 2222, reason: 'spellTypeNotAllowed' },
        { spellCardId: 2905, reason: 'spellTypeLineNotAllowed' },
    ])('巢穴不能准备非动物的法力灵花或花仙魔宠 $spellCardId', ({ spellCardId, reason }) => {
        const lair = sourceObject('lair', 2218, 'conjuration', ARENA_ZONE_IDS.A1, 2);
        const core = addObject(withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.BEASTMASTER_APPRENTICE, 20), lair);
        core.players['0'].spellbookEntries = [{ spellCardId, count: 1 }];
        core.players['0'].spellbookCount = 1;
        const result = MageWarsDomain.validate(stateFor(core, 'planning'), {
            type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL,
            playerId: '0',
            payload: { objectId: lair.id, spellCardId },
        });
        expect(result).toMatchObject({ valid: false, error: reason });
    });

    it('plans and casts a spawn-point animal in deployment using the spawn-point location', () => {
        const spellCardId = 2819;
        let core = withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.BEASTMASTER_APPRENTICE, 5);
        const spawnPoint = sourceObject('spawn-point-2218', 2218, 'conjuration', ARENA_ZONE_IDS.A1, 4);
        core = addObject(core, spawnPoint);

        const planned = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(core, 'planning'),
            {
                type: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL,
                playerId: '0',
                payload: { objectId: spawnPoint.id, spellCardId },
            },
            fixedRandom,
            playerIds,
        );
        expect(planned.success).toBe(true);

        const cast = executePipeline(
            { domain: engineConfig.domain, systems: engineConfig.systems, systemsConfig: engineConfig.systemsConfig },
            stateFor(planned.state.core, 'deployment'),
            {
                type: MAGE_WARS_COMMANDS.CAST_SPELL,
                playerId: '0',
                payload: {
                    casterObjectId: spawnPoint.id,
                    spellCardId,
                    manaCost: 9,
                    targetZoneId: ARENA_ZONE_IDS.A1,
                },
            },
            fixedRandom,
            playerIds,
        );

        expect(cast.success).toBe(true);
        expect(cast.state.core.objects[spawnPoint.id].mana).toBe(0);
        expect(cast.state.core.players['0'].mana).toBe(0);
        expect(cast.state.core.objects['mwobj-0-2819-1']).toMatchObject({
            sourceSpellCardId: spellCardId,
            zoneId: ARENA_ZONE_IDS.A1,
        });
    });

    it('returns an uncast object spell and refunds a countered object cast without leaking its identity', () => {
        const familiar = sourceObject('familiar-lifecycle', 2908, 'creature', ARENA_ZONE_IDS.A2, 3);
        const base = addObject(
            withMage(MageWarsDomain.setup(playerIds, fixedRandom), MAGE_IDS.WIZARD_APPRENTICE, 2),
            familiar,
        );
        const planned = reduceEvent(base, {
            type: MAGE_WARS_EVENTS.OBJECT_SPELL_PLANNED,
            payload: { ownerId: '0', objectId: familiar.id, spellCardId: 3402 },
            sourceCommandType: MAGE_WARS_COMMANDS.PLAN_OBJECT_SPELL,
            timestamp: 1,
        });
        const returned = reduceEvent(planned, {
            type: MAGE_WARS_EVENTS.OBJECT_SPELL_RETURNED,
            payload: { ownerId: '0', objectId: familiar.id, spellCardId: 3402, reason: 'turn-expired' },
            sourceCommandType: 'ADVANCE_PHASE',
            timestamp: 2,
        });
        expect(returned.objects[familiar.id].preparedSpellCardId).toBeUndefined();

        const destroyed = reduceEvent(planned, {
            type: MAGE_WARS_EVENTS.ARENA_OBJECT_DEFEATED,
            payload: { objectId: familiar.id, ownerId: '0' },
            sourceCommandType: 'mw:test_destroy_source',
            timestamp: 2,
        });
        expect(destroyed.objects[familiar.id]).toBeUndefined();
        expect(destroyed.players['0'].discardSpellCardIds).not.toContain(3402);

        const started = reduceEvent(planned, {
            type: MAGE_WARS_EVENTS.SPELL_CAST_STARTED,
            payload: {
                playerId: '0',
                caster: { kind: 'arena-object', objectId: familiar.id, ownerId: '0' },
                spellCardId: 3402,
                manaCost: 5,
                objectManaCost: 3,
                playerManaCost: 2,
                castMode: 'action',
            },
            sourceCommandType: MAGE_WARS_COMMANDS.CAST_SPELL,
            timestamp: 3,
        });
        const countered = reduceEvent(started, {
            type: MAGE_WARS_EVENTS.SPELL_COUNTERED,
            payload: {
                responseCardId: 1825,
                responseObjectId: 'counterspell',
                spellCardId: 3402,
                spellOwnerId: '0',
                manaCost: 5,
                caster: { kind: 'arena-object', objectId: familiar.id, ownerId: '0' },
                objectManaCost: 3,
                playerManaCost: 2,
            },
            sourceCommandType: MAGE_WARS_COMMANDS.CAST_SPELL,
            timestamp: 4,
        });
        expect(countered.objects[familiar.id].mana).toBe(3);
        expect(countered.objects[familiar.id].preparedSpellCardId).toBeUndefined();
        expect(countered.players['0'].discardSpellCardIds).not.toContain(3402);
        expect(countered.players['0'].mana).toBe(2);

        const hidden = MageWarsDomain.playerView?.(planned, '1');
        expect(hidden?.objects?.[familiar.id]).not.toHaveProperty('preparedSpellCardId');
        expect(hidden?.objects?.[familiar.id]).toMatchObject({ preparedSpellCount: 1 });
        expect(MageWarsDomain.playerView?.(planned, '0')?.objects?.[familiar.id]).toMatchObject({
            preparedSpellCardId: 3402,
        });
    });
});
