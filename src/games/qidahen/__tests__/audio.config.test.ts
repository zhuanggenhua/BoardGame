import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { battleCue, orderCues, QIDAHEN_AUDIO_CONFIG, QIDAHEN_SOUNDS } from '../audio.config';
import type { QidahenBattleRolls } from '../domain/types';

describe('七大恨实物音效', () => {
    it('预载的实物音效在运行时表与两份完整表指向同一条音效', () => {
        const tables = [
            'src/assets/audio/registry-slim.json',
            'src/assets/audio/registry.json',
            'public/assets/common/audio/registry.json',
        ].map((path) => {
            const entries: { key: string; src: string; type: string }[] = JSON.parse(
                readFileSync(path, 'utf8'),
            ).entries;
            return new Map(entries.map((e) => [e.key, e]));
        });
        for (const key of Object.values(QIDAHEN_SOUNDS)) {
            expect(QIDAHEN_AUDIO_CONFIG.criticalSounds).toContain(key);
            for (const table of tables) {
                expect(table.get(key)?.type).toBe('sfx');
                expect(table.get(key)?.src).toBe(tables[0].get(key)?.src);
            }
        }
    });
    it('一次操作只在对应时点发声，战斗结算事件不提前播放撞击', () => {
        const resolve = (type: string) => QIDAHEN_AUDIO_CONFIG.feedbackResolver({ type }, { G: {}, ctx: {} });
        expect(resolve('PAYMENT_CARD_SELECTED')).toBe(QIDAHEN_SOUNDS.paper);
        expect(resolve('SELECTED_ACTION_EXECUTED')).toBeNull();
        expect(QIDAHEN_AUDIO_CONFIG.feedbackResolver({type:'WHEEL_MOVE_EXECUTED'}, {G:{},ctx:{replaying:true}})).toBeNull();
        expect(resolve('BATTLE_RESPONSE_EVENT_CARD_PLAYED')).toBe(QIDAHEN_SOUNDS.play);
        expect(resolve('TACTIC_CARD_PLAYED')).toBeNull();
        expect(resolve('REGION_SELECTED')).toBe(QIDAHEN_SOUNDS.place);
        expect(QIDAHEN_AUDIO_CONFIG.feedbackResolver({type:'REGION_SELECTED'}, {G:{},ctx:{battleActive:true}})).toBeNull();
        expect(resolve('WHEEL_MOVE_SELECTED')).toBeNull();
        expect(resolve('WHEEL_MOVE_EXECUTED')).toBe(QIDAHEN_SOUNDS.place);
        for (const event of ['PENDING_ACTION_RESOLVED', 'POST_BATTLE_DECISION_RESOLVED', 'QIDAHEN_BATTLE_ROLLED']) {
            expect(resolve(event)).toBeNull();
        }
    });
    it('放弃外交静音，确认友好按标记变化落子，真实兵牌和人口变动播放木件声', () => {
        const initial = {id:'region', population:2, troops:1};
        const state = (change:object = {}, replaying = false) => ({
            G:{regions:[{...initial,...change}],trainedTroopPieceIdsThisTurn:[]},ctx:{replaying},
        });
        const feedback = (changes:object, replaying = false) => {
            const before = state(), next = state(changes,replaying);
            return QIDAHEN_AUDIO_CONFIG.stateTriggers?.flatMap(t => t.condition(before,next)
                ? [t.resolveSound?.(before,next)].filter(Boolean) : []);
        };
        expect(feedback({})).toEqual([]);
        expect(feedback({diplomacyMarkerSide:'friendly'})).toEqual([QIDAHEN_SOUNDS.place]);
        expect(feedback({troops:2})).toEqual([QIDAHEN_SOUNDS.wood]);
        expect(feedback({population:3})).toEqual([QIDAHEN_SOUNDS.wood]);
        expect(feedback({population:3},true)).toEqual([]);
    });
    it('回放中印记和棋子分别落地，多枚棋子只响一次', () => {
        const cues=orderCues({actor:'ming',text:'',places:['a'],duration:2700,
            stamps:[{region:'a',src:'seal',remove:false}],census:{a:2},
            blocks:[{faction:'ming',count:3,to:'a'}]},false);
        expect(cues).toEqual([{ratio:.45,key:QIDAHEN_SOUNDS.place},{ratio:.8,key:QIDAHEN_SOUNDS.wood}]);
    });
    it('按实际参与的兵种和骰量选择音效，空轮与未造成伤害的白刃战不响刀声', () => {
        const foot = { troopKind: 'infantry' as const, level: 1, dieSides: 6, raw: 1, value: 1 };
        const stage: QidahenBattleRolls['stages'][number] = {
            phase: 'melee',
            attackerRolls: [foot],
            defenderRolls: [],
            attackerTotal: 1,
            defenderTotal: 0,
            attackerDamage: 0,
            defenderDamage: 0,
        };
        expect(battleCue(stage, 'roll')).toBe(QIDAHEN_SOUNDS.dice);
        expect(battleCue({ ...stage, attackerRolls: [] }, 'roll')).toBeNull();
        expect(battleCue({ ...stage, defenderRolls: [foot] }, 'roll')).toBe(QIDAHEN_SOUNDS.roll);
        expect(battleCue(stage, 'strike')).toBeNull();
        expect(battleCue({ ...stage, defenderDamage: 1 }, 'strike')).toBe(QIDAHEN_SOUNDS.steel);
        expect(
            battleCue({ ...stage, phase: 'artillery', attackerRolls: [{ ...foot, troopKind: 'artillery' }] }, 'strike'),
        ).toBe(QIDAHEN_SOUNDS.blast);
    });
});
