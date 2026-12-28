import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import type {
    AuditableInteractionSource,
    HandlerChainLink,
} from '../../../../engine/testing/interactionCompletenessAudit';

export interface InteractionAuditExtractionWarning {
    file: string;
    line: number;
    detail: string;
}

export interface InteractionAuditAutoResult {
    sources: AuditableInteractionSource[];
    chains: HandlerChainLink[];
    warnings: InteractionAuditExtractionWarning[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SMASHUP_DIR = path.resolve(__dirname, '..', '..');
const EXCLUDED_DIRS = new Set(['__tests__', 'data']);
const HELPER_SOURCE_ARG_INDEX = new Map<string, number>([
    // pirates.ts: buildMoveToBaseInteraction(..., interactionIdPrefix, sourceId, ...)
    ['buildMoveToBaseInteraction', 5],
    // fairies.ts: 历史 helper，保留兼容
    ['queueTransferSelfPrompt', 1],
    // fairies.ts: createTransferSelfAbilityProgram(sourceId, title, reason)
    ['createTransferSelfAbilityProgram', 0],
    // skeletons.ts: buildOptionalCounterPrompt(id, playerId, title, titleKey, sourceId, ...)
    ['buildOptionalCounterPrompt', 4],
    // yuanhou.ts: queueDeckMinionSearch(ctx, sourceId, title, params)
    ['queueDeckMinionSearch', 1],
    // yuanhou.ts: queueDiscardMinionSearch(ctx, sourceId, title, params)
    ['queueDiscardMinionSearch', 1],
    ['searchNamedMinion', 1],
]);

function listImplementationTsFiles(dir: string): string[] {
    const files: string[] = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (EXCLUDED_DIRS.has(entry.name)) continue;
            files.push(...listImplementationTsFiles(fullPath));
            continue;
        }
        if (entry.isFile() && entry.name.endsWith('.ts')) {
            files.push(fullPath);
        }
    }
    return files;
}

function getCallIdentifierName(call: ts.CallExpression): string | null {
    const expr = call.expression;
    if (ts.isIdentifier(expr)) return expr.text;
    if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.name)) return expr.name.text;
    return null;
}

function collectStringConstants(root: ts.Node): Map<string, string> {
    const constants = new Map<string, string>();

    const visit = (node: ts.Node) => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text !== 'sourceId') {
            const name = node.name.text;
            const value = node.initializer
                && (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer))
                ? node.initializer.text
                : null;
            if (value !== null) {
                constants.set(name, value);
            }
        }
        ts.forEachChild(node, visit);
    };

    visit(root);
    return constants;
}

export function extractStringLiteral(
    expr: ts.Expression | undefined,
    constants?: Map<string, string>,
): string | null {
    if (!expr) return null;
    if (ts.isStringLiteral(expr)) return expr.text;
    if (ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text;
    if (ts.isTemplateExpression(expr)) {
        let text = expr.head.text;
        for (const span of expr.templateSpans) {
            const component = extractStringLiteral(span.expression, constants);
            if (component === null) return null;
            text += component + span.literal.text;
        }
        return text;
    }
    if (constants && ts.isIdentifier(expr)) return constants.get(expr.text) ?? null;
    return null;
}

function getPropertyName(name: ts.PropertyName): string | null {
    if (ts.isIdentifier(name)) return name.text;
    if (ts.isStringLiteral(name)) return name.text;
    if (ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
    return null;
}

function unwrapExpression(expr: ts.Expression | undefined): ts.Expression | undefined {
    let current = expr;
    while (current) {
        if (ts.isAsExpression(current) || ts.isParenthesizedExpression(current)) {
            current = current.expression;
            continue;
        }
        if ('isSatisfiesExpression' in ts && (ts as any).isSatisfiesExpression(current)) {
            current = (current as any).expression as ts.Expression;
            continue;
        }
        break;
    }
    return current;
}

export function extractSourceIdFromConfigObject(
    expr: ts.Expression | undefined,
    constants?: Map<string, string>,
): string | null {
    const unwrapped = unwrapExpression(expr);
    if (unwrapped && ts.isCallExpression(unwrapped) && ['buildFieldSourceTargetPromptConfig', 'buildFieldSourceActionPromptConfig'].includes(getCallIdentifierName(unwrapped) ?? '')) {
        return extractSourceIdFromConfigObject(unwrapped.arguments[0], constants);
    }
    if (!unwrapped || !ts.isObjectLiteralExpression(unwrapped)) return null;
    for (const prop of unwrapped.properties) {
        if (ts.isPropertyAssignment(prop)) {
            const name = getPropertyName(prop.name);
            if (name !== 'sourceId') continue;
            return extractStringLiteral(prop.initializer, constants);
        }
        if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === 'sourceId') {
            return extractStringLiteral(prop.name, constants);
        }
    }
    return null;
}

function hasDynamicSourceIdShorthand(expr: ts.Expression | undefined): boolean {
    const unwrapped = unwrapExpression(expr);
    if (!unwrapped || !ts.isObjectLiteralExpression(unwrapped)) return false;
    return unwrapped.properties.some((prop) =>
        ts.isShorthandPropertyAssignment(prop)
        && prop.name.text === 'sourceId',
    );
}

function isKnownDynamicSourceIdHelper(expr: ts.Expression | undefined): boolean {
    if (!expr) return false;
    if (ts.isIdentifier(expr) && expr.text === 'config') {
        return true;
    }
    return ts.isPropertyAccessExpression(expr) && expr.name.text === 'sourceId';
}

function isResolveOrPromptSourceIdPassthrough(expr: ts.Expression | undefined): boolean {
    const unwrapped = unwrapExpression(expr);
    if (!unwrapped || !ts.isObjectLiteralExpression(unwrapped)) return false;
    return unwrapped.properties.some((prop) => {
        if (!ts.isPropertyAssignment(prop)) return false;
        if (getPropertyName(prop.name) !== 'sourceId') return false;
        const initializer = prop.initializer;
        return ts.isPropertyAccessExpression(initializer)
            && ts.isIdentifier(initializer.expression)
            && ['config', 'params', 'args'].includes(initializer.expression.text)
            && initializer.name.text === 'sourceId';
    });
}

function extractStringArrayFromConfigObject(
    expr: ts.Expression | undefined,
    propertyName: string,
    constants?: Map<string, string>,
): string[] {
    if (!expr || !ts.isObjectLiteralExpression(expr)) return [];
    for (const prop of expr.properties) {
        if (!ts.isPropertyAssignment(prop)) continue;
        const name = getPropertyName(prop.name);
        if (name !== propertyName || !ts.isArrayLiteralExpression(prop.initializer)) continue;
        return prop.initializer.elements
            .map((element) => extractStringLiteral(element as ts.Expression, constants))
            .filter((value): value is string => !!value);
    }
    return [];
}

function pushWarning(
    warnings: InteractionAuditExtractionWarning[],
    sourceFile: ts.SourceFile,
    node: ts.Node,
    detail: string
): void {
    const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    warnings.push({
        file: path.relative(SMASHUP_DIR, sourceFile.fileName).replace(/\\/g, '/'),
        line: pos.line + 1,
        detail,
    });
}

function collectChoiceSourceIds(
    root: ts.Node,
    sourceFile: ts.SourceFile,
    warnings: InteractionAuditExtractionWarning[],
    constants: Map<string, string>,
): string[] {
    const ids = new Set<string>();

    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && getCallIdentifierName(node) === 'createSimpleChoice') {
            const rawConfig = node.arguments[4];
            const sourceArg = rawConfig && ts.isCallExpression(rawConfig)
                && ['buildFieldSourceTargetPromptConfig', 'buildFieldSourceActionPromptConfig'].includes(getCallIdentifierName(rawConfig) ?? '')
                ? rawConfig.arguments[0] : rawConfig;
            const sourceId =
                extractStringLiteral(sourceArg, constants)
                ?? extractSourceIdFromConfigObject(sourceArg, constants);
            if (sourceId) {
                ids.add(sourceId);
            } else if (sourceArg && ts.isObjectLiteralExpression(sourceArg)
                && sourceArg.properties.some(prop => ts.isPropertyAssignment(prop)
                    && getPropertyName(prop.name) === 'sourceId' && prop.initializer.getText(sourceFile) === 'context.sourceId')
                && ts.findAncestor(node, parent => ts.isCallExpression(parent)
                    && getCallIdentifierName(parent) === 'createPromptProgram'
                    && extractSourceIdFromConfigObject(parent.arguments[0], constants) === 'smashup_branching_choice')) {
                // context.sourceId 用于分支执行器，外层 program 的 sourceId 才是运行时恢复入口。
                ids.add('smashup_branching_choice');
            } else {
                // 允许 helper 通过形参传递 sourceId（由调用点静态提取）
                if (
                    (sourceArg && ts.isIdentifier(sourceArg) && sourceArg.text === 'sourceId')
                    || hasDynamicSourceIdShorthand(sourceArg)
                    || isKnownDynamicSourceIdHelper(sourceArg)
                    || isResolveOrPromptSourceIdPassthrough(sourceArg)
                ) {
                    ts.forEachChild(node, visit);
                    return;
                }
                pushWarning(
                    warnings,
                    sourceFile,
                    node,
                    'createSimpleChoice 的第5参数(sourceId)不是字符串字面量，无法自动审计'
                );
            }
        }
        ts.forEachChild(node, visit);
    };

    visit(root);
    return Array.from(ids);
}


// Trace local prompt builders at their call sites. A parameter named sourceId
// is evidence only if it actually flows into a choice configuration.
function collectLocalPromptArguments(root: ts.Node, constants: Map<string, string>): string[] {
    const builders = new Map<string, { index: number; property?: string }>();
    const ids = new Set<string>();
    const walk = (node: ts.Node) => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'sourceId' && node.initializer && ts.isConditionalExpression(node.initializer)) {
            for (const branch of [node.initializer.whenTrue, node.initializer.whenFalse]) {
                const id = extractStringLiteral(branch, constants);
                if (id) ids.add(id);
            }
        }
        if (ts.isCallExpression(node) && ['createSimpleChoice', 'createAbilityRuntimeSimpleChoice', 'createPromptProgram'].includes(getCallIdentifierName(node) ?? '')) {
            const raw = unwrapExpression(node.arguments[getCallIdentifierName(node) === 'createPromptProgram' ? 0 : 4]);
            const config = raw && ts.isCallExpression(raw) ? raw.arguments[0] : raw;
            if (config && ts.isObjectLiteralExpression(config)) {
                for (const prop of config.properties) {
                    if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) continue;
                    if (getPropertyName(prop.name) !== 'sourceId') continue;
                    const expr = ts.isPropertyAssignment(prop) ? prop.initializer : prop.name;
                    if (ts.isConditionalExpression(expr)) {
                        for (const branch of [expr.whenTrue, expr.whenFalse]) {
                            const id = extractStringLiteral(branch, constants);
                            if (id) ids.add(id);
                        }
                    }
                    if (ts.isIdentifier(expr) && expr.text === 'sourceId') {
                        const scope = ts.findAncestor(node, ts.isBlock);
                        for (const statement of scope?.statements ?? []) {
                            if (!ts.isVariableStatement(statement)) continue;
                            for (const d of statement.declarationList.declarations) {
                                if (d.name.getText() !== expr.text) continue;
                                const id = extractStringLiteral(d.initializer, constants);
                                if (id) ids.add(id);
                            }
                        }
                    }
                    const ref = ts.isPropertyAccessExpression(expr) ? expr.expression : expr;
                    if (!ts.isIdentifier(ref)) continue;
                    const owner = ts.findAncestor(node, parent => ts.isFunctionDeclaration(parent)
                        && parent.parameters.some(param => ts.isIdentifier(param.name) && param.name.text === ref.text));
                    if (!owner || !ts.isFunctionDeclaration(owner) || !owner.name) continue;
                    const index = owner.parameters.findIndex(param => ts.isIdentifier(param.name) && param.name.text === ref.text);
                    builders.set(owner.name.text, { index, property: ts.isPropertyAccessExpression(expr) ? expr.name.text : undefined });
                }
            }
        }
        ts.forEachChild(node, walk);
    };
    walk(root);
    // Follow forwarding functions, e.g. queueTemporaryControlChoice -> queueMinionChoice.
    const calls: ts.CallExpression[] = [];
    const collect = (node: ts.Node) => {
        if (ts.isCallExpression(node)) calls.push(node);
        ts.forEachChild(node, collect);
    };
    collect(root);
    const usedByAbility = new Set<string>();
    const record = (expr: ts.Expression | undefined, node: ts.CallExpression) => {
        if (!expr) return;
        const id = extractStringLiteral(expr, constants);
        if (id && (!ts.isIdentifier(expr) || expr.text !== 'sourceId')) {
            ids.add(id);
            return;
        }
        const owner = ts.findAncestor(node, ts.isFunctionDeclaration);
        if (ts.isIdentifier(expr) && owner?.name) {
            const index = owner.parameters.findIndex(p => p.name.getText() === expr.text);
            if (index >= 0 && !builders.has(owner.name.text)) builders.set(owner.name.text, { index });
        }
        if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'defId') {
            const registration = ts.findAncestor(node, ancestor => ts.isCallExpression(ancestor)
                && ['registerSimpleAbility', 'registerAbility'].includes(getCallIdentifierName(ancestor) ?? ''));
            if (registration && ts.isCallExpression(registration)) {
                const defId = extractStringLiteral(registration.arguments[0], constants);
                if (defId) ids.add(defId);
            } else if (owner?.name) usedByAbility.add(owner.name.text);
        }
    };
    let previous = -1;
    while (previous !== builders.size) {
        previous = builders.size;
        for (const call of calls) {
            const name = getCallIdentifierName(call) ?? '';
            if (name === 'createTimingPoint') {
                const config = call.arguments[0];
                if (config && ts.isObjectLiteralExpression(config)) {
                    const source = config.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText() === 'source');
                    if (source && ts.isPropertyAssignment(source) && ts.isObjectLiteralExpression(source.initializer)) {
                        for (const prop of source.initializer.properties) {
                            if (ts.isPropertyAssignment(prop) && prop.name.getText() === 'id' && ts.isIdentifier(prop.initializer) && prop.initializer.text.endsWith('_SOURCE_ID')) record(prop.initializer, call);
                        }
                    }
                }
            }
            if (name === 'createSimpleChoiceFromChoiceRequest') {
                const block = ts.findAncestor(call, ts.isBlock);
                for (const statement of block?.statements ?? []) {
                    if (!ts.isVariableStatement(statement)) continue;
                    for (const d of statement.declarationList.declarations) {
                        if (d.name.getText() === 'sourceId') record(d.initializer, call);
                    }
                }
            }
            const spec = builders.get(name);
            if (spec) {
                const arg = unwrapExpression(call.arguments[spec.index]);
                if (!spec.property) record(arg, call);
                else if (spec.property === 'sourceId') {
                    const id = extractSourceIdFromConfigObject(arg, constants);
                    if (id) ids.add(id);
                }
            }
            if (['queueChoiceFromBase', 'buildScoringTitanMoveInteraction', 'createSimpleChoiceFromChoiceRequest'].includes(name)) {
                for (const arg of call.arguments) {
                    const sourceId = extractSourceIdFromConfigObject(arg, constants);
                    if (sourceId) ids.add(sourceId);
                }
            }
        }
    }
    for (const call of calls) {
        if (!['registerAbility', 'registerSimpleAbility'].includes(getCallIdentifierName(call) ?? '')) continue;
        if (!call.arguments[2] || !usedByAbility.has(call.arguments[2].getText())) continue;
        const id = extractStringLiteral(call.arguments[0], constants);
        if (id) ids.add(id);
    }
    return [...ids];
}

function collectDeclaredSourceIds(
    root: ts.Node,
    constants: Map<string, string>,
): string[] {
    const ids = new Set<string>();

    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
            const callName = getCallIdentifierName(node);
            if (callName && HELPER_SOURCE_ARG_INDEX.has(callName)) {
                const argIndex = HELPER_SOURCE_ARG_INDEX.get(callName)!;
                const sourceId = extractStringLiteral(node.arguments[argIndex], constants);
                if (sourceId) {
                    ids.add(sourceId);
                }
            }
            if (callName === 'resolveOrPrompt') {
                const sourceId = extractSourceIdFromConfigObject(node.arguments[2], constants);
                if (sourceId) {
                    ids.add(sourceId);
                }
            }
            if (callName === 'createPromptProgram') {
                const sourceId = extractSourceIdFromConfigObject(node.arguments[0], constants);
                if (sourceId) {
                    ids.add(sourceId);
                }
                for (const interactionSourceId of extractStringArrayFromConfigObject(node.arguments[0], 'interactionSourceIds', constants)) {
                    ids.add(interactionSourceId);
                }
            }
            if (callName === 'createAbilityRuntimeSimpleChoice') {
                const sourceId = extractSourceIdFromConfigObject(node.arguments[4], constants);
                if (sourceId) {
                    ids.add(sourceId);
                }
            }
        }
        ts.forEachChild(node, visit);
    };

    visit(root);
    return Array.from(ids);
}

function collectGrantExtraReasons(root: ts.Node, constants: Map<string, string>): string[] {
    const reasons = new Set<string>();
    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
            const callName = getCallIdentifierName(node);
            if (callName === 'grantExtraMinion' || callName === 'grantExtraAction') {
                const reason = extractStringLiteral(node.arguments[1], constants);
                if (reason) reasons.add(reason);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(root);
    return Array.from(reasons);
}

function handlerSourceIds(call: ts.CallExpression, source: ts.SourceFile, constants: Map<string, string>): string[] {
    const ref = call.arguments[0];
    const direct = extractStringLiteral(ref, constants) ?? extractSourceIdFromConfigObject(ref, constants);
    if (direct) return [direct];
    if (!ts.isIdentifier(ref)) return [];
    const loop = ts.findAncestor(call, node => ts.isForOfStatement(node));
    if (loop && ts.isForOfStatement(loop) && ts.isVariableDeclarationList(loop.initializer)
        && loop.initializer.declarations[0]?.name.getText() === ref.text) {
        let values: ts.Expression | undefined = loop.expression;
        if (ts.isIdentifier(values)) {
            const name = values.text;
            const owner = ts.findAncestor(loop, parent => ts.isBlock(parent) || ts.isSourceFile(parent));
            if (!owner || !(ts.isBlock(owner) || ts.isSourceFile(owner))) return [];
            values = owner.statements.filter(ts.isVariableStatement)
                .flatMap(statement => [...statement.declarationList.declarations])
                .find(declaration => declaration.name.getText() === name)?.initializer;
        }
        if (values && ts.isNewExpression(values) && values.expression.getText() === 'Set') values = values.arguments?.[0];
        if (!values || !ts.isArrayLiteralExpression(values)) return [];
        const ids = values.elements.map(item => extractStringLiteral(item, constants));
        return ids.every((id): id is string => !!id) ? ids : [];
    }
    const owner = ts.findAncestor(call, node => ts.isArrowFunction(node) || ts.isFunctionDeclaration(node));
    if (!owner || !ts.isArrowFunction(owner) || !ts.isVariableDeclaration(owner.parent)) return [];
    const name = owner.parent.name.getText();
    const index = owner.parameters.findIndex(p => p.name.getText() === ref.text);
    if (index < 0) return [];
    const ids: Array<string | null> = [];
    const walk = (node: ts.Node) => {
        if (ts.isCallExpression(node) && getCallIdentifierName(node) === name) {
            ids.push(extractStringLiteral(node.arguments[index], constants));
        }
        ts.forEachChild(node, walk);
    };
    walk(source);
    return ids.every((id): id is string => !!id) ? ids : [];
}

export function collectSmashupInteractionAuditAuto(
    inspectFile?: (file: ts.SourceFile, constants: Map<string, string>) => void,
): InteractionAuditAutoResult {
    const files = listImplementationTsFiles(SMASHUP_DIR);
    const warnings: InteractionAuditExtractionWarning[] = [];

    const allSourceIds = new Set<string>();
    const chainMap = new Map<string, Set<string>>();
    const handlerIds = new Set<string>();
    const extraReasonIds = new Set<string>();

    for (const filePath of files) {
        const content = fs.readFileSync(filePath, 'utf-8');
        const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
        const constants = collectStringConstants(sourceFile);
        inspectFile?.(sourceFile, constants);
        for (const id of collectLocalPromptArguments(sourceFile, constants)) allSourceIds.add(id);

        // 1) 全局提取 createSimpleChoice sourceId（作为审计输入源）
        for (const sourceId of collectChoiceSourceIds(sourceFile, sourceFile, warnings, constants)) {
            allSourceIds.add(sourceId);
        }
        // 1.1) helper / runtime helper / branching helper 调用中传入的静态 sourceId
        for (const sourceId of collectDeclaredSourceIds(sourceFile, constants)) {
            allSourceIds.add(sourceId);
        }
        // 1.2) grantExtra* 的 reason（部分交互由系统根据 reason 生成 sourceId）
        for (const reason of collectGrantExtraReasons(sourceFile, constants)) {
            extraReasonIds.add(reason);
            extraReasonIds.add(`${reason}_search`);
        }

        // 2) 提取 handler 链：registerInteractionHandler(sourceId, handlerFn)
        const visit = (node: ts.Node) => {
            if (ts.isCallExpression(node) && getCallIdentifierName(node) === 'createPromptProgram') {
                const config = unwrapExpression(node.arguments[0]);
                const id = extractSourceIdFromConfigObject(config, constants);
                if (id && config && ts.isObjectLiteralExpression(config)) {
                    const resolve = config.properties.find(prop =>
                        prop.name && getPropertyName(prop.name) === 'onResolve');
                    if (resolve) {
                        const next = chainMap.get(id) ?? new Set<string>();
                        for (const child of collectChoiceSourceIds(resolve, sourceFile, warnings, constants)) next.add(child);
                        for (const child of collectDeclaredSourceIds(resolve, constants)) next.add(child);
                        chainMap.set(id, next);
                    }
                }
            }
            if (!ts.isCallExpression(node) || !['registerInteractionHandler', 'registerAbilityRuntimePrompt'].includes(getCallIdentifierName(node) ?? '')) {
                ts.forEachChild(node, visit);
                return;
            }

            // createPromptProgram registers its declared sourceId and interactionSourceIds above.
            if (getCallIdentifierName(node) === 'registerAbilityRuntimePrompt' && ts.findAncestor(node, parent => ts.isFunctionDeclaration(parent) && parent.name?.text === 'createPromptProgram')) return;
            const resolvedIds = handlerSourceIds(node, sourceFile, constants);
            const handlerExpr = node.arguments[1];

            if (!resolvedIds.length) {
                pushWarning(warnings, sourceFile, node, 'registerInteractionHandler 第1参数不是字符串字面量');
                ts.forEachChild(node, visit);
                return;
            }

            if (!handlerExpr) {
                pushWarning(warnings, sourceFile, node, `handler="${resolvedIds.join(",")}" 缺少第2参数`);
                ts.forEachChild(node, visit);
                return;
            }

            // 记录所有显式注册的 handler，用于补齐 grantExtra* reason 推导出的隐式 sourceId
            for (const id of resolvedIds) handlerIds.add(id);

            const producedIds = [
                ...collectChoiceSourceIds(handlerExpr, sourceFile, warnings, constants),
                ...collectDeclaredSourceIds(handlerExpr, constants),
            ];
            for (const sourceId of resolvedIds) {
                const next = chainMap.get(sourceId) ?? new Set<string>();
                for (const id of producedIds) next.add(id);
                chainMap.set(sourceId, next);
            }

            ts.forEachChild(node, visit);
        };

        ts.forEachChild(sourceFile, visit);
    }

    // 仅将“存在 handler 的隐式 sourceId”纳入审计源，避免无意义噪音
    for (const implicitId of extraReasonIds) {
        if (handlerIds.has(implicitId)) {
            allSourceIds.add(implicitId);
        }
    }

    const sources: AuditableInteractionSource[] = Array.from(allSourceIds)
        .sort((a, b) => a.localeCompare(b))
        .map((id) => ({ id, name: id, interactionSourceIds: [id] }));

    const chains: HandlerChainLink[] = Array.from(chainMap.entries())
        .map(([sourceId, ids]) => ({
            sourceId,
            producesSourceIds: Array.from(ids).sort((a, b) => a.localeCompare(b)),
        }))
        .filter((item) => item.producesSourceIds.length > 0)
        .sort((a, b) => a.sourceId.localeCompare(b.sourceId));

    return { sources, chains, warnings };
}
