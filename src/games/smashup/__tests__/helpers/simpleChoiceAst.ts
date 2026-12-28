import * as ts from 'typescript';

export interface SimpleChoiceConfigInfo {
    sourceId: string;
    targetType?: string;
    buttonIntent?: string;
    genericIntent?: string;
    autoRefresh?: string;
    responseValidationMode?: string;
    revalidateOnRespond?: boolean;
    hasMulti: boolean;
    hasTargetType: boolean;
    hasButtonIntent: boolean;
    hasGenericIntent: boolean;
    hasAutoRefresh: boolean;
    hasResponseValidationMode: boolean;
    hasRevalidateOnRespond: boolean;
}

function unwrapExpression(expr: ts.Expression | undefined): ts.Expression | undefined {
    let current = expr;
    while (current) {
        if (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isTypeAssertionExpression(current)) {
            current = current.expression;
            continue;
        }
        return current;
    }
    return current;
}

function getPropertyName(name: ts.PropertyName): string | null {
    if (ts.isIdentifier(name)) return name.text;
    if (ts.isStringLiteral(name)) return name.text;
    if (ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
    return null;
}

function getExpressionName(expr: ts.Expression | undefined): string | undefined {
    const unwrapped = unwrapExpression(expr);
    if (!unwrapped) return undefined;
    if (ts.isIdentifier(unwrapped)) return unwrapped.text;
    if (ts.isPropertyAccessExpression(unwrapped)) return unwrapped.name.text;
    return undefined;
}

function getChoiceConfigArg(node: ts.CallExpression): ts.Expression | undefined {
    const callName = getExpressionName(node.expression);
    if (callName === 'resolveOrPrompt') return node.arguments[2];
    return node.arguments[4];
}

export function getChoiceOptionsArg(node: ts.CallExpression): ts.Expression | undefined {
    const callName = getExpressionName(node.expression);
    if (callName === 'resolveOrPrompt') return node.arguments[1];
    return node.arguments[3];
}

function extractStringLiteral(expr: ts.Expression | undefined): string | undefined {
    const unwrapped = unwrapExpression(expr);
    if (!unwrapped) return undefined;
    if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
        return unwrapped.text;
    }
    return undefined;
}

function extractBooleanLiteral(expr: ts.Expression | undefined): boolean | undefined {
    const unwrapped = unwrapExpression(expr);
    if (!unwrapped) return undefined;
    if (unwrapped.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (unwrapped.kind === ts.SyntaxKind.FalseKeyword) return false;
    return undefined;
}

// 从引用点沿词法作用域向上查找。不能读取兄弟函数的同名变量或穿透参数遮蔽。
export function findNearestVariableDeclaration(
    sourceFile: ts.SourceFile,
    referenceNode: ts.Node,
    name: string,
): ts.VariableDeclaration | undefined {
    const pos = referenceNode.getStart(sourceFile);
    for (let scope: ts.Node | undefined = referenceNode.parent; scope; scope = scope.parent) {
        if (ts.isFunctionLike(scope) && scope.parameters.some(param => ts.isIdentifier(param.name)
            && param.name.text === name)) return undefined;
        if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
        for (const statement of scope.statements) {
            if (!ts.isVariableStatement(statement)) continue;
            for (const declaration of statement.declarationList.declarations) {
                if (!ts.isIdentifier(declaration.name) || declaration.name.text !== name) continue;
                return declaration.end <= pos ? declaration : undefined;
            }
        }
    }
    return undefined;
}

function findEnclosingStatement(node: ts.Node): ts.Statement | undefined {
    let current: ts.Node | undefined = node;
    while (current) {
        if (ts.isStatement(current)) return current;
        current = current.parent;
    }
    return undefined;
}

function extractReturnedObjectLiteral(expr: ts.Expression | ts.ConciseBody): ts.ObjectLiteralExpression | undefined {
    const unwrapped = unwrapExpression(expr as ts.Expression);
    if (!unwrapped) return undefined;
    if (ts.isObjectLiteralExpression(unwrapped)) return unwrapped;

    if (ts.isBlock(expr)) {
        for (const statement of expr.statements) {
            if (!ts.isReturnStatement(statement)) continue;
            const returned = extractReturnedObjectLiteral(statement.expression as ts.Expression);
            if (returned) return returned;
        }
    }

    return undefined;
}

function collectPushedOptions(
    sourceFile: ts.SourceFile,
    variableDecl: ts.VariableDeclaration,
    variableName: string,
    callNode: ts.Node,
    seen: Set<number>,
    results: ts.ObjectLiteralExpression[]
): void {
    const declStatement = findEnclosingStatement(variableDecl);
    const callStatement = findEnclosingStatement(callNode);
    if (!declStatement || !callStatement || declStatement.parent !== callStatement.parent) return;
    if (!ts.isBlock(declStatement.parent) && !ts.isSourceFile(declStatement.parent)) return;

    const statements = declStatement.parent.statements;
    const declIndex = statements.indexOf(declStatement);
    const callIndex = statements.indexOf(callStatement);
    if (declIndex === -1 || callIndex === -1 || declIndex >= callIndex) return;

    const collectPushCalls = (node: ts.Node): void => {
        if (ts.isFunctionLike(node)) return;
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
            const expr = node.expression;
            if (ts.isIdentifier(expr.expression) && expr.expression.text === variableName && expr.name.text === 'push') {
                for (const arg of node.arguments) {
                    collectOptionObjectLiterals(sourceFile, arg, callNode, seen, results);
                }
            }
        }
        ts.forEachChild(node, collectPushCalls);
    };

    for (let i = declIndex + 1; i < callIndex; i++) {
        collectPushCalls(statements[i]);
    }
}

export function isCreateSimpleChoiceCall(node: ts.Node): node is ts.CallExpression {
    if (!ts.isCallExpression(node)) return false;
    const callName = getExpressionName(node.expression);
    return callName === 'createSimpleChoice' || callName === 'createAbilityRuntimeSimpleChoice' || callName === 'resolveOrPrompt';
}

export function extractSimpleChoiceConfig(node: ts.CallExpression): SimpleChoiceConfigInfo {
    const arg5 = getChoiceConfigArg(node);
    if (!arg5) {
        return {
            sourceId: 'unknown',
            hasMulti: false,
            hasTargetType: false,
            hasButtonIntent: false,
            hasGenericIntent: false,
            hasAutoRefresh: false,
            hasResponseValidationMode: false,
            hasRevalidateOnRespond: false,
        };
    }

    const stringSourceId = extractStringLiteral(arg5);
    if (stringSourceId) {
        return {
            sourceId: stringSourceId,
            hasMulti: false,
            hasTargetType: false,
            hasButtonIntent: false,
            hasGenericIntent: false,
            hasAutoRefresh: false,
            hasResponseValidationMode: false,
            hasRevalidateOnRespond: false,
        };
    }

    const unwrapped = unwrapExpression(arg5);
    const unwrappedCallName = unwrapped && ts.isCallExpression(unwrapped)
        ? getExpressionName(unwrapped.expression)
        : undefined;
    const configObject = unwrapped && ts.isCallExpression(unwrapped) && (unwrappedCallName === 'buildFieldSourceTargetPromptConfig'
        || unwrappedCallName === 'buildFieldSourceActionPromptConfig')
        ? unwrapExpression(unwrapped.arguments[0] as ts.Expression | undefined)
        : unwrapped;
    const forcedTargetType =
        unwrappedCallName === 'buildFieldSourceTargetPromptConfig'
            ? 'field-source-target'
            : unwrappedCallName === 'buildFieldSourceActionPromptConfig'
                ? 'field-source-action'
                : undefined;

    if (!configObject || !ts.isObjectLiteralExpression(configObject)) {
        return {
            sourceId: 'unknown',
            targetType: forcedTargetType,
            hasMulti: false,
            hasTargetType: false,
            hasButtonIntent: false,
            hasGenericIntent: false,
            hasAutoRefresh: false,
            hasResponseValidationMode: false,
            hasRevalidateOnRespond: false,
        };
    }

    let sourceId = 'unknown';
    let targetType: string | undefined = forcedTargetType;
    let buttonIntent: string | undefined;
    let genericIntent: string | undefined;
    let autoRefresh: string | undefined;
    let responseValidationMode: string | undefined;
    let revalidateOnRespond: boolean | undefined;
    let hasMulti = false;
    for (const prop of configObject.properties) {
        if (!ts.isPropertyAssignment(prop)) continue;
        const name = getPropertyName(prop.name);
        if (name === 'sourceId') sourceId = extractStringLiteral(prop.initializer) ?? sourceId;
        if (name === 'targetType') targetType = extractStringLiteral(prop.initializer);
        if (name === 'buttonIntent') buttonIntent = extractStringLiteral(prop.initializer);
        if (name === 'genericIntent') genericIntent = extractStringLiteral(prop.initializer);
        if (name === 'autoRefresh') autoRefresh = extractStringLiteral(prop.initializer);
        if (name === 'responseValidationMode') responseValidationMode = extractStringLiteral(prop.initializer);
        if (name === 'revalidateOnRespond') revalidateOnRespond = extractBooleanLiteral(prop.initializer);
        if (name === 'multi') hasMulti = true;
    }

    return {
        sourceId,
        targetType,
        buttonIntent,
        genericIntent,
        autoRefresh,
        responseValidationMode,
        revalidateOnRespond,
        hasMulti,
        hasTargetType: !!targetType,
        hasButtonIntent: !!buttonIntent,
        hasGenericIntent: !!genericIntent,
        hasAutoRefresh: !!autoRefresh,
        hasResponseValidationMode: !!responseValidationMode,
        hasRevalidateOnRespond: revalidateOnRespond !== undefined,
    };
}

export function collectOptionObjectLiterals(
    sourceFile: ts.SourceFile,
    optionsNode: ts.Node | undefined,
    callNode: ts.Node,
    seen: Set<number> = new Set(),
    results: ts.ObjectLiteralExpression[] = []
): ts.ObjectLiteralExpression[] {
    const expr = unwrapExpression(optionsNode as ts.Expression | undefined);
    if (!expr) return results;

    if (ts.isObjectLiteralExpression(expr)) {
        results.push(expr);
        return results;
    }

    if (ts.isArrayLiteralExpression(expr)) {
        for (const element of expr.elements) {
            if (ts.isSpreadElement(element)) {
                collectOptionObjectLiterals(sourceFile, element.expression, callNode, seen, results);
                continue;
            }
            collectOptionObjectLiterals(sourceFile, element, callNode, seen, results);
        }
        return results;
    }

    if (ts.isIdentifier(expr)) {
        const variableDecl = findNearestVariableDeclaration(sourceFile, callNode, expr.text);
        if (!variableDecl) return results;
        const declStart = variableDecl.getStart(sourceFile);
        if (seen.has(declStart)) return results;
        seen.add(declStart);

        collectOptionObjectLiterals(sourceFile, variableDecl.initializer, callNode, seen, results);
        collectPushedOptions(sourceFile, variableDecl, expr.text, callNode, seen, results);
        return results;
    }

    if (ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) && expr.expression.name.text === 'map') {
        const callback = expr.arguments[0];
        if (!callback || (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback))) {
            return results;
        }
        const returnedObject = extractReturnedObjectLiteral(callback.body);
        if (returnedObject) results.push(returnedObject);
    }

    return results;
}

export function inferDirectTargetTypeFromOptions(
    sourceFile: ts.SourceFile,
    optionsNode: ts.Node | undefined,
    callNode: ts.Node,
    seen: Set<number> = new Set(),
): 'minion' | 'base' | undefined {
    const expr = unwrapExpression(optionsNode as ts.Expression | undefined);
    if (!expr) return undefined;

    if (ts.isIdentifier(expr)) {
        const variableDecl = findNearestVariableDeclaration(sourceFile, callNode, expr.text);
        if (!variableDecl) return undefined;
        const declStart = variableDecl.getStart(sourceFile);
        if (seen.has(declStart)) return undefined;
        seen.add(declStart);
        return inferDirectTargetTypeFromOptions(sourceFile, variableDecl.initializer, callNode, seen);
    }

    if (ts.isCallExpression(expr)) {
        const calleeName = getExpressionName(expr.expression);
        if (calleeName === 'buildMinionTargetOptions') return 'minion';
        if (calleeName === 'buildBaseTargetOptions') return 'base';
    }

    return undefined;
}

export function expressionContainsCall(
    sourceFile: ts.SourceFile,
    optionsNode: ts.Node | undefined,
    callNode: ts.Node,
    callNames: readonly string[],
    seen: Set<number> = new Set(),
): boolean {
    const expr = unwrapExpression(optionsNode as ts.Expression | undefined);
    if (!expr) return false;

    if (ts.isArrayLiteralExpression(expr)) {
        return expr.elements.some((element) => {
            if (ts.isSpreadElement(element)) {
                return expressionContainsCall(sourceFile, element.expression, callNode, callNames, seen);
            }
            return expressionContainsCall(sourceFile, element, callNode, callNames, seen);
        });
    }

    if (ts.isIdentifier(expr)) {
        const variableDecl = findNearestVariableDeclaration(sourceFile, callNode, expr.text);
        if (!variableDecl) return false;
        const declStart = variableDecl.getStart(sourceFile);
        if (seen.has(declStart)) return false;
        seen.add(declStart);
        return expressionContainsCall(sourceFile, variableDecl.initializer, callNode, callNames, seen);
    }

    if (ts.isCallExpression(expr)) {
        const calleeName = getExpressionName(expr.expression);
        if (calleeName && callNames.includes(calleeName)) return true;
        return expr.arguments.some((arg) => expressionContainsCall(sourceFile, arg, callNode, callNames, seen));
    }

    if (ts.isConditionalExpression(expr)) {
        return expressionContainsCall(sourceFile, expr.whenTrue, callNode, callNames, seen)
            || expressionContainsCall(sourceFile, expr.whenFalse, callNode, callNames, seen);
    }

    if (ts.isBinaryExpression(expr)) {
        return expressionContainsCall(sourceFile, expr.left, callNode, callNames, seen)
            || expressionContainsCall(sourceFile, expr.right, callNode, callNames, seen);
    }

    if (ts.isObjectLiteralExpression(expr)) {
        return expr.properties.some((prop) => {
            if (ts.isSpreadAssignment(prop)) {
                return expressionContainsCall(sourceFile, prop.expression, callNode, callNames, seen);
            }
            if (!ts.isPropertyAssignment(prop)) return false;
            return expressionContainsCall(sourceFile, prop.initializer, callNode, callNames, seen);
        });
    }

    return false;
}
