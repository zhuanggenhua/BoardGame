import { describe, expect, it } from 'vitest';
import { createInitialSystemState } from '../../../engine/pipeline';
import type { RandomFn } from '../../../engine/types';
import {
    getFormalStartingMageIdFromConfig,
    getPresetMageOrderFromConfig,
    getPresetMageSetupFromConfig,
    getPresetSpellbookCountFromConfig,
} from '../data/configPackage';
import { MageWarsDomain, MAGE_WARS_COMMANDS } from '../domain';
import { MAGE_IDS } from '../domain/ids';
import { engineConfig } from '../game';
import {
    buildMageWarsMageSetupData,
    mageWarsSetupProblem,
    buildMageWarsSetupOptions,
    getMageWarsSelectableMageIds,
    MAGE_WARS_SEAT_0_MAGE_SETUP_FIELD,
    MAGE_WARS_SEAT_0_SPELLBOOK_SETUP_FIELD,
    MAGE_WARS_SEAT_1_MAGE_SETUP_FIELD,
    normalizeMageWarsSpellbookEntries,
    resolveMageWarsSelectedMageIdForSeat,
    resolveMageWarsSpellbookEntriesForSeat,
} from '../roomSetup';

const fixedRandom: RandomFn = {
    random: () => 0.5,
    d: (max: number) => Math.max(1, Math.ceil(max / 2)),
    range: (min: number, max: number) => Math.floor((min + max) / 2),
    shuffle: <T,>(array: T[]) => [...array],
};

describe('mage-wars room setup', () => {
    it.each(Object.values(MAGE_IDS))('标准书 %s 可原样开局',mage=>{
        const setup=buildMageWarsMageSetupData([mage,mage]);
        expect(mageWarsSetupProblem(setup)).toBeUndefined();
        expect(MageWarsDomain.setup(['0','1'],fixedRandom,setup).players['1'].spellbookCount).toBe(getPresetSpellbookCountFromConfig(mage));
    });
    it.each([
        ['invalidCopies', [{spellCardId:1813,count:4},{spellCardId:1911,count:3}]],
        ['invalidCopies', [{spellCardId:-36,count:1}]],
        ['invalidCopies', [{spellCardId:1703,count:0}]],
        ['restrictedSpell', [{spellCardId:1801,count:1}]],
        ['overBudget', [1703,2817,2802,2816,2806,3410,1701,2800,2803,2808].map(spellCardId=>({spellCardId,count:4}))],
    ] as const)('嵌套设置和领域开局都拒绝非法书 %s', (reason,book)=>{
        const setup={setupSelections:{mageWarsSeat1MageId:MAGE_IDS.BEASTMASTER_APPRENTICE,
            mageWarsSeat1SpellbookEntries:JSON.stringify(book)}};
        expect(mageWarsSetupProblem(setup)).toMatchObject({seat:2,reason});
        expect(()=>MageWarsDomain.setup(['0','1'],fixedRandom,setup)).toThrow(reason);
    });
    it('同印刷编号的神力加护合计最多六张，不能用不同卡号绕过', () => {
        const entries = [
            { spellCardId: 1911, count: 4 }, { spellCardId: 1813, count: 4 },
            { spellCardId: 1911, count: 1 }, { spellCardId: 1917, count: 2 },
        ];
        expect(normalizeMageWarsSpellbookEntries(entries)).toEqual([
            { spellCardId: 1813, count: 2 }, { spellCardId: 1911, count: 4 }, { spellCardId: 1917, count: 2 },
        ]);
    });
    it('exposes the four standard starting mages as setup options', () => {
        const setupOptions = buildMageWarsSetupOptions();
        const expectedMageIds = getPresetMageOrderFromConfig();

        expect(getMageWarsSelectableMageIds()).toEqual(expectedMageIds);
        expect(setupOptions[MAGE_WARS_SEAT_0_MAGE_SETUP_FIELD]).toMatchObject({
            type: 'select',
            labelKey: 'setup.seat0Mage.label',
            default: getFormalStartingMageIdFromConfig(0),
        });
        expect(setupOptions[MAGE_WARS_SEAT_1_MAGE_SETUP_FIELD]).toMatchObject({
            type: 'select',
            labelKey: 'setup.seat1Mage.label',
            default: getFormalStartingMageIdFromConfig(1),
        });
        const seat = setupOptions[MAGE_WARS_SEAT_0_MAGE_SETUP_FIELD];
        if (seat.type !== 'select') throw new Error('法师选择必须提供选项');
        expect(seat.options?.map((option) => option.value))
            .toEqual(expectedMageIds);
    });

    it('uses setupData selected mages to initialize player stats and spellbooks', () => {
        const setupData = buildMageWarsMageSetupData([
            MAGE_IDS.WARLOCK_APPRENTICE,
            MAGE_IDS.WIZARD_APPRENTICE,
        ]);

        const core = MageWarsDomain.setup(['0', '1'], fixedRandom, setupData);

        expect(core.players['0'].mageId).toBe(MAGE_IDS.WARLOCK_APPRENTICE);
        expect(core.players['1'].mageId).toBe(MAGE_IDS.WIZARD_APPRENTICE);
        for (const playerId of core.playerOrder) {
            const player = core.players[playerId];
            const setup = getPresetMageSetupFromConfig(player.mageId);
            expect(player.life).toBe(setup.startingLife);
            expect(player.mana).toBe(setup.startingMana);
            expect(player.channeling).toBe(setup.channeling);
            expect(player.baseMeleeDice).toBe(setup.baseMeleeDice);
            expect(player.spellbookCount).toBe(getPresetSpellbookCountFromConfig(player.mageId));
        }
    });

    it('falls back to configured default mages for invalid external setupData', () => {
        const setupData = {
            setupSelections: {
                [MAGE_WARS_SEAT_0_MAGE_SETUP_FIELD]: 'not-a-mage',
                [MAGE_WARS_SEAT_1_MAGE_SETUP_FIELD]: MAGE_IDS.WIZARD_APPRENTICE,
            },
        };

        expect(resolveMageWarsSelectedMageIdForSeat(setupData, 0)).toBe(getFormalStartingMageIdFromConfig(0));
        expect(resolveMageWarsSelectedMageIdForSeat(setupData, 1)).toBe(MAGE_IDS.WIZARD_APPRENTICE);

        const core = MageWarsDomain.setup(['0', '1'], fixedRandom, setupData);
        expect(core.players['0'].mageId).toBe(getFormalStartingMageIdFromConfig(0));
        expect(core.players['1'].mageId).toBe(MAGE_IDS.WIZARD_APPRENTICE);
    });

    it('normalizes custom spellbook entries from setupData and clamps invalid duplicate counts', () => {
        const setupData = {
            [MAGE_WARS_SEAT_0_SPELLBOOK_SETUP_FIELD]: JSON.stringify([
                { spellCardId: 2906, count: 4 },
                { spellCardId: 2906, count: 4 },
                { spellCardId: 999999, count: 2 },
                { spellCardId: 2819, count: -1 },
            ]),
        };

        expect(normalizeMageWarsSpellbookEntries(setupData[MAGE_WARS_SEAT_0_SPELLBOOK_SETUP_FIELD])).toEqual([
            { spellCardId: 2906, count: 6 },
        ]);
        expect(resolveMageWarsSpellbookEntriesForSeat(
            setupData,
            0,
            MAGE_IDS.BEASTMASTER_APPRENTICE,
        )).toEqual([{ spellCardId: 2906, count: 6 }]);
    });

    it('feeds custom spellbook setup data into runtime planning validation', () => {
        const setupData = buildMageWarsMageSetupData([
            MAGE_IDS.BEASTMASTER_APPRENTICE,
            MAGE_IDS.PRIESTESS_APPRENTICE,
        ], [
            [{ spellCardId: 2906, count: 1 }],
            [{ spellCardId: 2909, count: 1 }],
        ]);
        const core = MageWarsDomain.setup(['0', '1'], fixedRandom, setupData);
        const planningState = {
            core,
            sys: {
                ...createInitialSystemState(['0', '1'], engineConfig.systems, 'local:mage-wars-custom-spellbook'),
                phase: 'planning',
            },
        };

        expect(core.players['0'].spellbookEntries).toEqual([{ spellCardId: 2906, count: 1 }]);
        expect(core.players['0'].spellbookCount).toBe(1);
        expect(MageWarsDomain.validate(planningState, {
            type: MAGE_WARS_COMMANDS.PLAN_SPELLS,
            playerId: '0',
            payload: { spellCardIds: [2906] },
        })).toEqual({ valid: true });
        expect(MageWarsDomain.validate(planningState, {
            type: MAGE_WARS_COMMANDS.PLAN_SPELLS,
            playerId: '0',
            payload: { spellCardIds: [2906, 2906] },
        })).toMatchObject({ valid: false, error: 'tooManyPreparedSpellCopies' });
        expect(MageWarsDomain.validate(planningState, {
            type: MAGE_WARS_COMMANDS.PLAN_SPELLS,
            playerId: '0',
            payload: { spellCardIds: [2819] },
        })).toMatchObject({ valid: false, error: 'spellNotInPresetSpellbook' });
    });
});
