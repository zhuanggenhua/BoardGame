import { getCurrentPrompt as readCurrentMageWarsPrompt } from './helpers/domainFlowHarness';
import { expect, test } from 'vitest';
import { cast, place, prepared, respond } from './helpers/cardScenario';
import { MAGE_WARS_EVENTS as EVENTS } from '../domain/events';

test('1703 法师也能作为首击，正伤害后自愿选择，禁止重复、预填、代选和重复扣费', () => {
    const state = prepared(1703);
    for (let i = 1; i <= 6; i++) place(state, 'cat' + i, 2801, '1', {life: 20, armor: 0});
    expect(cast(state, {targetObjectId: 'cat1', chainLightningTargets: [{targetObjectId: 'cat2'}]}).success).toBe(false);
    let result = cast(state, {targetPlayerId: '1'});
    expect(result.success, result.error).toBe(true);
    expect(result.state.core.players['1'].damage).toBe(5);
    expect(respond(result.state, 'jump:cat1', '1').success).toBe(false);
    expect(respond(result.state, 'jump:1', '0').success).toBe(false);
    for (let i = 1; i <= 6; i++) {
        result = respond(result.state, 'jump:cat' + i, '0');
        expect(result.success, result.error).toBe(true);
        const roll = result.events.find(e => e.type === EVENTS.SPELL_ATTACK_ROLLED);
        expect(roll?.payload).toMatchObject({chainIndex: i, diceResults: Array(Math.max(1, 5-i)).fill(1)});
        expect(result.state.core.players['0'].mana).toBe(48);
        expect(respond(result.state, 'jump:cat1', '0').success).toBe(false);
    }
    expect(readCurrentMageWarsPrompt(respond(result.state, 'stop', '0').state)).toBeFalsy();
});

test('1703 护甲完全吸收后没有下一跳', () => {
    const state = prepared(1703);
    place(state, 'armor', 2801, '1', {life: 20, armor: 8});
    const result = cast(state, {targetObjectId: 'armor'});
    expect(result.success, result.error).toBe(true);
    expect(result.state.core.objects.armor.damage).toBe(0);
    expect(readCurrentMageWarsPrompt(result.state)).toBeFalsy();
});
