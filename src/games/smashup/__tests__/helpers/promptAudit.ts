import { buildSmashUpReactionChoiceRequestOptions, SMASHUP_REACTION_CHOOSE_SOURCE_ID } from '../../domain/reactionTimingOpportunity';
import { getPromptVariant } from '../../ui/promptVariant';
import { collectSmashupInteractionAuditAuto, extractStringLiteral, extractSourceIdFromConfigObject } from './interactionAuditAuto';
import * as ts from 'typescript';
import { createHash } from 'node:crypto';
import { findNearestVariableDeclaration, extractSimpleChoiceConfig, getChoiceOptionsArg, isCreateSimpleChoiceCall } from './simpleChoiceAst';

export type PromptSite = {
    source?: string;
    location: string;
    target?: string;
    actor: string;
    options: string;
    config: string[];
    builder: string;
    dynamic: boolean;
    aliases?: string[];
    conditional?: boolean;
    program?: string;
    adapter?: string;
};

const field = (node: ts.ObjectLiteralElementLike) =>
    node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) ? node.name.text : undefined;

function getOptionSource(expr: ts.Expression | undefined, call: ts.CallExpression, file: ts.SourceFile): string {
    if (!expr) return '';
    // 只跟进当前文件的直接选项工厂。读取返回值，不把函数内其它提示的按钮算进来。
    if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
        const name = expr.expression.text;
        const factory = file.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === name);
        if (factory && ts.isFunctionDeclaration(factory) && factory.body) {
            const returns = factory.body.statements.filter(ts.isReturnStatement)
                .map(s => s.expression?.getText(file) ?? '');
            return [expr.getText(file), ...returns].join(' ');
        }
    }
    if (!ts.isIdentifier(expr)) return expr.getText(file);
    const declaration = findNearestVariableDeclaration(file, call, expr.text);
    const scope = declaration?.parent.parent.parent;
    if (!declaration || !scope || !(ts.isBlock(scope) || ts.isSourceFile(scope))) {
        return file.fileName.split('smashup').pop() + ':' + call.pos + ':' + expr.text;
    }
    const changes = scope.statements.filter(s => s.pos >= declaration.end && s.end <= call.getStart(file)
        && s.getText(file).includes(expr.text));
    const init = declaration.initializer;
    const initial = init && ts.isCallExpression(init) ? getOptionSource(init, call, file) : init?.getText(file);
    return [initial, ...changes.map(s => s.getText(file))].join(' ');
}

function getProgram(node: ts.Node, constants: Map<string, string>) {
    const program = ts.findAncestor(node, p => ts.isCallExpression(p) && ts.isIdentifier(p.expression)
        && p.expression.text === 'createPromptProgram');
    if (!program || !ts.isCallExpression(program)) return;
    const config = program.arguments[0];
    if (!config || !ts.isObjectLiteralExpression(config)) return;
    const get = (key: string) => {
        const prop = config.properties.find(p => field(p) === key);
        return prop && ts.isPropertyAssignment(prop) ? prop.initializer : undefined;
    };
    const id = get('sourceId');
    const aliases = get('interactionSourceIds');
    return {
        id: extractStringLiteral(id, constants) ?? undefined,
        aliases: aliases && ts.isArrayLiteralExpression(aliases)
            ? aliases.elements.map(a => extractStringLiteral(a, constants)).filter((id): id is string => !!id) : [],
    };
}

// 不将文案、时间戳或具体卡名作为操作身份。保留候选、跳过、数量、权限和提交参数。
export function readPromptSites(file: ts.SourceFile, constants: Map<string, string>): PromptSite[] {
    const sites: PromptSite[] = [];
    const path = file.fileName.replaceAll('\\', '/').split('/games/smashup/').pop();
    const registrations = new Map<string, string[]>();
    const locations = (node: ts.Node) => {
        const pos = file.getLineAndCharacterOfPosition(node.getStart(file));
        return path + ':' + (pos.line + 1) + ':' + (pos.character + 1);
    };
    const calls = new Map<string, ts.CallExpression[]>();
    const index = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
            const name = node.expression.text;
            const entries = calls.get(name) ?? [];
            entries.push(node);
            calls.set(name, entries);
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)
            && ['registerAbility', 'registerSimpleAbility'].includes(node.expression.text)) {
            const [id,, fn] = node.arguments;
            if (fn && ts.isIdentifier(fn) && ts.isStringLiteralLike(id)) {
                registrations.set(fn.text, [...(registrations.get(fn.text) ?? []), id.text]);
            }
        }
        ts.forEachChild(node, index);
    };
    index(file);
    // 只跟踪实际传入 sourceId 参数的调用。相同助手的不同目标、候选或限制分别保留。
    function forwardedSites(node: ts.CallExpression, template: PromptSite, ref: ts.Expression | undefined, visited = new Set<ts.CallExpression>()): PromptSite[] {
        const owner = ts.findAncestor(node, ts.isFunctionDeclaration);
        if (!owner?.name || !ref) return [];
        const param = ts.isPropertyAccessExpression(ref) && ref.name.text === 'sourceId' ? ref.expression : ref;
        if (!ts.isIdentifier(param)) return [];
        const position = owner.parameters.findIndex(p => p.name.getText(file) === param.text);
        if (position < 0) return [];
        const argument = (call: ts.CallExpression, name: string) => {
            const i = owner.parameters.findIndex(p => p.name.getText(file) === name);
            return i < 0 ? undefined : call.arguments[i] ?? owner.parameters[i].initializer;
        };
        const result: PromptSite[] = [];
        for (const call of calls.get(owner.name.text) ?? []) {
            const arg = call.arguments[position];
            const id = param === ref ? resolveLocal(arg, call)[0] : extractSourceIdFromConfigObject(arg, constants);
            if (!id) {
                // 包装器仅透传来源时继续追到实际调用，避免相互递归。
                if (arg && ts.isIdentifier(arg) && !visited.has(call)) {
                    visited.add(call);
                    result.push(...forwardedSites(call, template, arg, visited));
                }
                continue;
            }
            // 既支持位置参数，也保留 { sourceId, options, config } 调用点的实际约束。
            const property = (name: string) => {
                if (param === ref || !arg || !ts.isObjectLiteralExpression(arg)) return;
                const prop = arg.properties.find(p => field(p) === name);
                if (prop && ts.isPropertyAssignment(prop)) return prop.initializer;
                if (prop && ts.isShorthandPropertyAssignment(prop)) return prop.name;
            };
            const target = template.target ?? extractStringLiteral(property('targetType') ?? argument(call, 'targetType'), constants) ?? undefined;
            const options = property('options') ?? property('targets') ?? argument(call, 'options') ?? argument(call, 'targets');
            const extra = property('config') ?? argument(call, 'config');
            const config = template.config.filter(c => c !== '...config' && c !== '...' + param.text + '.config');
            if (extra && ts.isObjectLiteralExpression(extra)) config.push(...extra.properties.map(p => p.getText(file)));
            // 同一工厂可以用开关决定候选或后续步骤，不能只按工厂正文合并。
            owner.parameters.forEach((p, i) => {
                const name = p.name.getText(file);
                if (i === position || ['options', 'targets', 'config', 'title', 'titleKey', 'titleParams', 'now'].includes(name)) return;
                const value = call.arguments[i] ?? p.initializer;
                if (value) config.push('argument.' + name + '=' + value.getText(file));
            });
            const actor = property('playerId')?.getText(file) ?? template.actor;
            result.push({ ...template, source: id, target, actor, config, location: locations(call),
                options: options ? getOptionSource(options, call, file) : template.options,
                dynamic: !target || !template.actor || !!extra && !ts.isObjectLiteralExpression(extra) });
        }
        return result;
    }
    function resolveLocal(expr: ts.Expression | undefined, node: ts.CallExpression): string[] {
        if (!expr) return [];
        if (ts.isIdentifier(expr)) {
            const declaration = findNearestVariableDeclaration(file, node, expr.text);
            if (declaration?.initializer && declaration.initializer.getStart(file) < node.getStart(file)) {
                const init = declaration.initializer;
                if (ts.isConditionalExpression(init)) {
                    return [init.whenTrue, init.whenFalse].map(value => extractStringLiteral(value, constants))
                        .filter((v): v is string => !!v);
                }
                const local = extractStringLiteral(init, constants);
                if (local) return [local];
            }
            if (expr.text === 'sourceId') return [];
        }
        const direct = extractStringLiteral(expr, constants);
        if (direct) return [direct];
        if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'defId') {
            const reg = ts.findAncestor(node, a => ts.isCallExpression(a) && ts.isIdentifier(a.expression)
                && ['registerAbility', 'registerSimpleAbility'].includes(a.expression.text));
            if (reg && ts.isCallExpression(reg)) {
                const id = extractStringLiteral(reg.arguments[0], constants);
                if (id) return [id];
            }
            const owner = ts.findAncestor(node, ts.isFunctionDeclaration);
            if (owner?.name) return registrations.get(owner.name.text) ?? [];
        }
        return [];
    }
    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'queueBranchingChoice') {
            const cfg = node.arguments[0];
            if (cfg && ts.isObjectLiteralExpression(cfg)) {
                const arg = (name: string) => {
                    const p = cfg.properties.find(prop => field(prop) === name);
                    return p && ts.isPropertyAssignment(p) ? p.initializer
                        : p && ts.isShorthandPropertyAssignment(p) ? p.name : undefined;
                };
                const actor = arg('playerId')?.getText(file);
                const target = arg('targetType') ? extractStringLiteral(arg('targetType'), constants) : 'button';
                const id = extractStringLiteral(arg('sourceId'), constants);
                sites.push({ location: locations(node), source: 'smashup_branching_choice', actor: actor ?? '',
                    target: target ?? undefined, builder: node.expression.text,
                    config: ['autoResolveIfSingle: false', 'branch: ' + id, 'upgrade: ' + arg('upgrade')?.getText(file)],
                    options: getOptionSource(arg('options'), node, file),
                    dynamic: !actor || !id || !target || !arg('options') });
            }
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'queueChoiceFromBase'
            && path === 'abilities/penguins.ts') {
            const [ctx,,, options, cfg] = node.arguments;
            if (cfg && ts.isObjectLiteralExpression(cfg)) {
                const source = extractSourceIdFromConfigObject(cfg, constants) ?? undefined;
                const prop = cfg.properties.find(p => field(p) === 'targetType');
                const target = prop && ts.isPropertyAssignment(prop) ? extractStringLiteral(prop.initializer, constants) ?? undefined : undefined;
                sites.push({ source, target, builder: node.expression.text, location: locations(node),
                    options: getOptionSource(options, node, file), actor: ctx.getText(file) + '.playerId',
                    config: cfg.properties.filter(p => !['sourceId', 'titleKey'].includes(field(p) ?? '')).map(p => p.getText(file)),
                    dynamic: !source || !target || !options });
            }
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)
            && node.expression.text === 'createSimpleChoiceFromChoiceRequest') {
            const [request, ui] = node.arguments;
            const obj = request && ts.isIdentifier(request)
                ? findNearestVariableDeclaration(file, node, request.text)?.initializer
                : request;
            const get = (value: ts.Expression | undefined, name: string) => {
                if (!value || !ts.isObjectLiteralExpression(value)) return;
                const prop = value.properties.find(p => field(p) === name);
                return prop && ts.isPropertyAssignment(prop) ? prop.initializer
                    : prop && ts.isShorthandPropertyAssignment(prop) ? prop.name : undefined;
            };
            const id = get(obj, 'sourceId');
            const program = getProgram(node, constants);
            const local = resolveLocal(id, node);
            const aliases = local.length ? local : program?.aliases;
            const source = aliases?.[0] ?? program?.id;
            const target = get(ui, 'targetType');
            const actor = get(obj, 'playerId')?.getText(file);
            const options = get(obj, 'candidates');
            const config: string[] = [];
            for (const value of [obj, ui]) {
                if (!value || !ts.isObjectLiteralExpression(value)) continue;
                for (const prop of value.properties) {
                    const name = field(prop);
                    if (name && !['title', 'titleKey', 'requestId', 'sourceId', 'candidates'].includes(name)) {
                        config.push(prop.getText(file));
                    }
                }
            }
            const kind = target && ts.isStringLiteralLike(target) ? target.text : undefined;
            sites.push({ location: locations(node), source, program: program?.id, aliases, actor: actor ?? '',
                options: getOptionSource(options, node, file), target: kind, builder: node.expression.text,
                dynamic: !source || !kind || !options || !actor, config: config.sort() });
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && path === 'abilities/kitty_cats.ts'
            && ['queueMinionChoice', 'queueTemporaryControlChoice'].includes(node.expression.text)) {
            const [ctx, id,,, target] = node.arguments;
            const temporary = node.expression.text === 'queueTemporaryControlChoice';
            const targetType = temporary || !target ? 'minion' : ts.isStringLiteralLike(target) ? target.text : undefined;
            const source = id && ts.isStringLiteralLike(id) ? id.text : undefined;
            const candidates = temporary ? node.arguments.slice(2).map(arg => arg.getText(file)).join(',')
                : getOptionSource(node.arguments[3], node, file);
            if (source) sites.push({ location: locations(node), source, target: targetType, actor: ctx.getText(file) + '.playerId',
                options: candidates, config: ['autoResolveIfSingle: false'], builder: node.expression.text,
                dynamic: !targetType || !candidates });
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'queuePrompt'
            && path === 'abilities/excellent_movies_teens.ts') {
            const [, player, id,, options,, target,, continuation,, cfg] = node.arguments;
            const aliases = resolveLocal(id, node);
            const source = aliases[0];
            const config = ['autoResolveIfSingle: false'];
            if (continuation) config.push('continuationContext: ' + continuation.getText(file));
            if (cfg && ts.isObjectLiteralExpression(cfg)) config.push(...cfg.properties.map(p => p.getText(file)));
            const targetType = target && ts.isStringLiteralLike(target) ? target.text : undefined;
            const site = { location: locations(node), source, aliases, target: targetType,
                actor: player?.getText(file) ?? '', options: getOptionSource(options, node, file), config: config.sort(),
                builder: 'queuePrompt', dynamic: !source || !targetType || !player || !options || !!cfg && !ts.isObjectLiteralExpression(cfg) };
            const expanded = !source ? forwardedSites(node, site, id) : [];
            if (expanded.length) sites.push(...expanded);
            else sites.push(site);
        }
        if (isCreateSimpleChoiceCall(node)) {
            const info = extractSimpleChoiceConfig(node);
            const builder = node.expression.getText(file).split('.').pop()!;
            const branching = builder === 'resolveOrPrompt';
            const input = node.arguments[branching ? 2 : 4];
            const raw = input && ts.isAsExpression(input) ? input.expression : input;
            const cfg = raw && ts.isCallExpression(raw) && info.targetType?.startsWith('field-source-')
                ? raw.arguments[0] : raw;
            const options = getChoiceOptionsArg(node);
            let source = info.sourceId === 'unknown' ? undefined : info.sourceId;
            let actor = branching ? node.arguments[0]?.getText(file) + '.playerId' : node.arguments[1]?.getText(file);
            let ref: ts.Expression | undefined;
            const config: string[] = [];
            let conditional = false;
            let dynamic = !cfg || !ts.isObjectLiteralExpression(cfg);
            if (cfg && ts.isObjectLiteralExpression(cfg)) {
                for (const prop of cfg.properties) {
                    const key = field(prop);
                    const value = ts.isPropertyAssignment(prop) ? prop.initializer : undefined;
                    if (key === 'sourceId') {
                        ref = value ?? (ts.isShorthandPropertyAssignment(prop) ? prop.name : undefined);
                        if (ref && ts.isIdentifier(ref) && ref.text === 'sourceId') {
                            const local = findNearestVariableDeclaration(file, node, ref.text);
                            if (local?.initializer && ts.isCallExpression(local.initializer)
                                && local.initializer.expression.getText(file) === 'getVariantScopedDefId') {
                                ref = local.initializer.arguments[1];
                            }
                            source ??= extractStringLiteral(local?.initializer, constants) ?? undefined;
                        } else source ??= extractStringLiteral(ref, constants) ?? undefined;
                        continue;
                    }
                    if (key === 'titleKey' || key === 'title' || key === 'titleParams') continue;
                    if (key === 'playerId' && branching) actor = value?.getText(file) ?? 'playerId';
                    if (ts.isSpreadAssignment(prop) && ts.isConditionalExpression(ts.isParenthesizedExpression(prop.expression) ? prop.expression.expression : prop.expression)) {
                        if (!/\b(?:titleKey|titleParams)\b/.test(prop.getText(file))) conditional = true;
                    } else if (!key) dynamic = true;
                    config.push(prop.getText(file));
                }
            }
            const program = getProgram(node, constants);
            const local = resolveLocal(ref, node);
            const aliases = !source && local.length ? local : !source && program?.aliases.length ? [...program.aliases] : [];
            source ??= aliases[0] ?? program?.id;
            if (program?.aliases.length && source === program.id && !aliases.length) aliases.push(...program.aliases);
            const site: PromptSite = {
                location: locations(node), aliases, conditional, program: program?.id,
                source, target: info.targetType, actor: actor ?? '', builder,
                options: getOptionSource(options, node, file), config: config.sort(),
                dynamic: dynamic || !actor || !source || !info.targetType || !options,
            };
            const owner = ts.findAncestor(node, ts.isFunctionDeclaration)?.name?.text;
            if (owner === 'resolveOrPrompt' && path === 'domain/abilityHelpers.ts'
                && ref?.getText(file) === 'config.sourceId') site.adapter = owner;
            const specialized = owner === 'queuePrompt' && path === 'abilities/excellent_movies_teens.ts'
                || owner === 'queueMinionChoice' && path === 'abilities/kitty_cats.ts';
            const targetProp = cfg && ts.isObjectLiteralExpression(cfg) && cfg.properties.find(p => field(p) === 'targetType');
            if (!site.target && targetProp && ts.isPropertyAssignment(targetProp) && source && !dynamic && actor && options) {
                const targets = (expr: ts.Expression): string[] => {
                    if (ts.isStringLiteralLike(expr)) return [expr.text];
                    if (ts.isConditionalExpression(expr)) return [...targets(expr.whenTrue), ...targets(expr.whenFalse)];
                    if (ts.isIdentifier(expr)) {
                        const init = findNearestVariableDeclaration(file, node, expr.text)?.initializer;
                        if (init && ts.isCallExpression(init) && ['getCreampuffActionTargetMode', 'getDiscardActionTargetMode']
                            .includes(init.expression.getText(file))) return ['base', 'minion'];
                    }
                    return [];
                };
                const modes = new Set(targets(targetProp.initializer));
                if (modes.size) {
                    for (const target of modes) {
                        sites.push({ ...site, target, dynamic: false, conditional: true });
                    }
                    ts.forEachChild(node, visit);
                    return;
                }
            }
            const forwarded = !source && !specialized ? forwardedSites(node, site, ref) : [];
            if (forwarded.length) sites.push(...forwarded);
            else if (!specialized) sites.push(site);
        }
        ts.forEachChild(node, visit);
    };
    visit(file);
    return sites;
}

type Chain = { sourceId: string; producesSourceIds: readonly string[] };

// 操作测试按玩家执行的步骤复用。候选条件、数量和交接仍在 bindings 中单独核验。
function surfaceKey(site: PromptSite) {
    const fields = site.config.join('\n');
    const options = site.options;
    const multi = /\bmulti\b/.test(fields) || (site.builder === 'createSimpleChoiceFromChoiceRequest'
        && /\bselection\s*:/.test(fields) && !/\bmax\s*:\s*1\b/.test(fields));
    const selection = site.conditional && multi ? 'conditional' : !multi ? 'single'
        : /ordered\s*:\s*true/.test(fields) ? 'ordered'
        : /distinctValueKeys/.test(fields) ? 'distinct'
        : /\bmulti\s*:\s*\{/.test(fields) ? 'multi' : 'conditional';
    const control = /createSkipOption|\bskip\s*:|__skip__|autoCancelOption\s*:\s*true|__cancel__/.test(fields + '\n' + options);
    const buttons = /displayMode\s*:\s*['"]button/.test(options);
    const cards = /displayMode\s*:\s*['"]card/.test(options);
    const display = buttons && cards ? 'mixed' : buttons ? 'buttons' : cards ? 'cards' : 'inferred';
    const intent = site.target === 'generic' ? fields.match(/genericIntent\s*:\s*['"]([^'"]+)/)?.[1]
        ?? fields.match(/genericIntent\s*:\s*[\w.]+\?\.genericIntent\s*\?\?\s*['"]([^'"]+)/)?.[1]
        : site.target === 'button' ? fields.match(/buttonIntent\s*:\s*['"]([^'"]+)/)?.[1] : undefined;
    return JSON.stringify(['prompt', site.target, getPromptVariant(site.source), selection, control, display, intent ?? '',
        /\bdisplayCard\s*:/.test(fields)]);
}

export function planPromptAudit(sites: PromptSite[], sources: ReadonlySet<string>, chains: readonly Chain[]) {
    const edges = new Map(chains.map(chain => [chain.sourceId, chain.producesSourceIds]));
    const mapped = new Set<string>();
    const surfaces = new Map<string, Set<string>>();
    const groups = new Map<string, {
        key: string; target: string; members: Set<string>; locations: string[];
        actor: string; builder: string; next: string[]; config: string[]; conditional?: boolean;
    }>();
    const unresolved: PromptSite[] = [];
    const adapters: PromptSite[] = [];
    for (const site of sites) {
        const { source, location, target, builder, actor, options, config } = site;
        // 框架转发点与调用方只算一次。保留适配器位置供回查。
        if (!target && ((site.program === 'smashup_branching_choice' && sites.some(s => s.builder === 'queueBranchingChoice'))
            || (!source && site.location.startsWith('domain/abilityRuntime.ts:') && sites.some(s => s.builder === 'createAbilityRuntimeSimpleChoice'))
            || (!source && site.adapter === 'resolveOrPrompt'))) {
            adapters.push(site);
            continue;
        }
        if (!source || !target || site.dynamic || !sources.has(source)) {
            unresolved.push(site);
            continue;
        }
        const bindings = new Set([source, ...(site.aliases ?? [])]);
        for (const id of bindings) mapped.add(id);
        if (site.program && sources.has(site.program)) mapped.add(site.program);
        const next = [...new Set([...bindings, site.program ?? ''].flatMap(id => edges.get(id) ?? []))].sort();
        const contract = JSON.stringify([builder, actor, target, getPromptVariant(source), options, config, next]);
        const key = createHash('sha256').update(contract).digest('hex');
        const surface = surfaceKey(site);
        const checks = surfaces.get(surface) ?? new Set<string>();
        checks.add(key);
        surfaces.set(surface, checks);
        const group = groups.get(key) ?? { key, target, actor, builder, next, config, conditional: site.conditional, members: new Set<string>(), locations: [] as string[] };
        for (const id of bindings) group.members.add(id);
        group.locations.push(location);
        groups.set(key, group);
    }
    const operations = [...groups.values()].map(group => ({
        ...group, members: [...group.members].sort(), locations: group.locations.sort(),
    })).sort((a, b) => a.key.localeCompare(b.key));
    const controls = [...surfaces].map(([key, bindings]) => ({ key, bindings: [...bindings].sort() }))
        .sort((a, b) => a.key.localeCompare(b.key));
    return { controls, operations, adapters, unresolved, unmapped: [...sources].filter(id => !mapped.has(id)).sort() };
}

export function collectPromptAudit() {
    const sites: PromptSite[] = [];
    const audit = collectSmashupInteractionAuditAuto((file, constants) => {
        sites.push(...readPromptSites(file, constants));
    });
    const { sources, chains } = audit;
    const ids = new Set([...sources.flatMap(source => source.interactionSourceIds),
        ...chains.flatMap(chain => chain.producesSourceIds)]);
    // sourceId 与卡牌是多对多关系，不按前缀猜归属。共享弹窗始终在全局去重。
    for (const phase of ['mandatory', 'optional'] as const) {
        const options = buildSmashUpReactionChoiceRequestOptions(phase);
        sites.push({
            source: SMASHUP_REACTION_CHOOSE_SOURCE_ID, builder: 'buildSmashUpReactionChoiceRequestOptions',
            location: 'domain/reactionTimingOpportunity.ts#' + phase, target: options.targetType,
            actor: 'reactionSession.activePlayerId', options: 'reaction opportunities',
            config: [JSON.stringify(options)], dynamic: !options.targetType,
        });
    }
    const prompts = planPromptAudit(sites, ids, chains);
    return { audit, ids, sites, prompts };
}
