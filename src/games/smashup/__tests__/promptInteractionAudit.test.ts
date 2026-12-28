import { describe, expect, it } from 'vitest';
import * as ts from 'typescript';
import { planPromptAudit, readPromptSites } from './helpers/promptAudit';

function sites(source: string) {
    return readPromptSites(ts.createSourceFile('test.ts', source, ts.ScriptTarget.Latest, true), new Map());
}
const choice = (id: string, options = 'buildTargets(state, playerId)', config = '', actor = 'playerId') =>
    "createSimpleChoice('id', " + actor + ", '标题', " + options + ", { sourceId: '" + id + "', targetType: 'minion', " + config + " });";
const ids = new Set(['a', 'b']);

describe('弹窗操作排审', () => {
    it('选项变量引用本地工厂时保留跳过按钮，并识别配置缺省的牌池展示', () => {
        const input = sites("function cards() {return [createSkipOption(), ...entries];}"
            + "const options = cards(); createSimpleChoice('id', pid, '标题', options, {sourceId:'a', targetType:'generic', genericIntent: params.config?.genericIntent ?? 'card-pool'});");
        const plan = planPromptAudit(input, ids, []);
        expect(JSON.parse(plan.controls[0].key).slice(4, 7)).toEqual([true, 'inferred', 'card-pool']);
    });
    it('对象参数传入的多选和单选按实际控件分开，相同多选仍复用', () => {
        const input = sites(`
            function ask(params) {
                return createSimpleChoice('id', params.playerId, '标题', params.options, {
                    ...params.config, sourceId: params.sourceId, targetType: 'generic',
                });
            }
            ask({ sourceId: 'a', options: buildCards(state), config: { multi: { min: 0, max: 2 } } });
            ask({ sourceId: 'b', options: buildCards(state) });
            ask({ sourceId: 'c', options: buildCards(state), config: { multi: { min: 0, max: 2 } } });
        `);
        const plan = planPromptAudit(input, new Set(['a', 'b', 'c']), []);
        expect(plan.controls.map(c => JSON.parse(c.key)[3]).sort()).toEqual(['multi', 'single']);
        expect(plan.operations.some(op => op.members.join() === 'a,c')).toBe(true);
    });
    it('共享候选、权限和提交步骤的多个来源只排一次，保留全部位置', () => {
        const input = sites(choice('a') + choice('b') + choice('a'));
        const { operations } = planPromptAudit(input, ids, []);
        expect(operations).toHaveLength(1);
        expect(operations[0].members).toEqual(['a', 'b']);
        expect(operations[0].locations).toHaveLength(3);
        expect(planPromptAudit([...input].reverse(), ids, []).operations).toEqual(operations);
    });
    it.each(['autoCancelOption: true', 'multi: { min: 1, max: 2 }', 'responseValidationMode: "live"',
        'autoRefresh: "field"', 'autoResolveIfSingle: false'])('同来源不同约束单列 %s', config => {
        expect(planPromptAudit(sites(choice('a') + choice('a', undefined, config)), ids, []).operations).toHaveLength(2);
    });
    it('工厂首选与次选共用控件但分别检查候选', () => {
        const input = sites("function pick(sourceId: string, second: boolean) {"
            + "createSimpleChoice('id', ctx.playerId, 'title', choices(ctx, second), {sourceId, targetType:'minion'});"
            + "} pick('a', false); pick('b', true);");
        const plan = planPromptAudit(input, ids, []);
        expect(plan.controls).toHaveLength(1);
        expect(plan.operations).toHaveLength(2);
    });
    it('本地工厂返回卡图时与内联卡图共用操作，不受函数内另一按钮干扰', () => {
        const input = sites("function cards() { const unused = { displayMode: 'button' };"
            + "return pool.map(card => ({ value: card, displayMode: 'card' })); }"
            + choice('a', 'cards()') + choice('b', "[{ displayMode: 'card' }]"));
        const plan = planPromptAudit(input, ids, []);
        expect(plan.controls).toHaveLength(1);
        expect(JSON.parse(plan.controls[0].key)[5]).toBe('cards');
    });
    it('不同接收人和后续交接不能混用', () => {
        const input = sites(choice('a') + choice('b') + choice('a', undefined, '', 'opponent'));
        expect(planPromptAudit(input, ids, [{ sourceId: 'a', producesSourceIds: ['b'] }]).operations).toHaveLength(3);
    });
    it('不能把同名形参错误追溯到其他函数或全局变量', () => {
        const input = sites('const options = globalOptions(); function old(){const options = other();}'
            + 'function current(options){' + choice('a', 'options') + '}');
        expect(input[0].options).not.toMatch(/globalOptions|other/);
    });
    it('同名局部变量取自不同候选集合时不能共用', () => {
        const a = 'function one(){const options = ownMinions(state);' + choice('a', 'options') + '}';
        const b = 'function two(){const options = otherMinions(state);' + choice('b', 'options') + '}';
        expect(planPromptAudit(sites(a + b), ids, []).operations).toHaveLength(2);
    });
    it('共用单选步骤但分审候选和交接，排序与普通多选分开', () => {
        const input = sites(choice('a', 'own(state)') + choice('b', 'opponent(state)')
            + choice('a', 'own(state)', 'multi: { min: 1, max: 2 }')
            + choice('a', 'own(state)', 'multi: { min: 1, max: 2, ordered: true }'));
        const plan = planPromptAudit(input, ids, [{ sourceId: 'a', producesSourceIds: ['b'] }]);
        expect(plan.controls).toHaveLength(3);
        expect(plan.operations).toHaveLength(4);
        expect(plan.controls.flatMap(control => control.bindings).sort()).toEqual(plan.operations.map(op => op.key).sort());
    });
    it('声明的动态别名共用一个建窗步骤，保留每个来源', () => {
        const input = sites("createPromptProgram({ sourceId: 'search', interactionSourceIds: ['a', 'b'], buildInteraction: ctx => {"
            + choice('a').replace("'a'", 'ctx.sourceId') + '}})');
        const result = planPromptAudit(input, new Set(['search', 'a', 'b']), []);
        expect(result.unmapped).toEqual([]);
        expect(result.operations[0].members).toEqual(['a', 'b']);
        expect(result.controls).toHaveLength(1);
    });
    it('ChoiceRequest 跨基地去重的多选与普通目标选择分开', () => {
        const input = sites(choice('a') + "createSimpleChoiceFromChoiceRequest({ sourceId: 'b', playerId, candidates: targets,"
            + "selection: { min: 0, max: 2, distinctValueKeys: ['baseIndex'] } }, { targetType: 'minion' });");
        const result = planPromptAudit(input, ids, []);
        expect(result.unmapped).toEqual([]);
        expect(result.controls.map(o => JSON.parse(o.key)[3]).sort()).toEqual(['distinct', 'single']);
    });
    it('重排和普通选择不能共用', () => {
        const id = 'super_spies_spy_reorder';
        const plan = planPromptAudit(sites(choice('a') + choice(id)), new Set(['a', id]), []);
        expect(plan.controls).toHaveLength(2);
    });
    it('缺来源和未定位的绑定保持可见', () => {
        const plan = planPromptAudit(sites(choice('a') + choice('b').replace("'b'", "ctx.sourceId")), ids, []);
        expect(plan.unresolved).toHaveLength(1);
        expect(plan.unmapped).toEqual(['b']);
    });
});
