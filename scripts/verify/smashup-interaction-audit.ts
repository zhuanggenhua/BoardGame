import { getAllCardDefs, getAllBaseDefs } from '../../src/games/smashup/data/cards';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { activationOperations, groupOperations, handOperations, planHandAudit } from '../../src/games/smashup/__tests__/helpers/handAudit';
import { getSmashUpVariantProfile, getSmashUpVariantSurfaceRelation, normalizeSmashUpVariantFamilyId } from '../../src/games/smashup/domain/variantBindings';
import { validatePodAbilities } from '../../src/games/smashup/abilities/podAutoMapping';
import { collectPromptAudit } from '../../src/games/smashup/__tests__/helpers/promptAudit';
import { getOngoingRuntimeRegistrationShape } from '../../src/games/smashup/domain/ongoingEffects';
import { getRegisteredActionCounter } from '../../src/games/smashup/domain/actionCounter';
import { initAllAbilities } from '../../src/games/smashup/abilities';
import { isSmashUpFactionImplementationInProgress } from '../../src/games/smashup/domain/ids';
import { getRegisteredAbilityKeys } from '../../src/games/smashup/domain/abilityRegistry';
import { getRegisteredInteractionHandlerIds } from '../../src/games/smashup/domain/abilityInteractionHandlers';

initAllAbilities();
const cards = getAllCardDefs();
const bases = getAllBaseDefs();
// 输入仅接收已复核且适用于当前实现的代表证据，不能用旧队列直接充当验收记录。
const revision = (paths: string[]) => {
    const hash = createHash('sha256');
    for (const path of paths) hash.update(path).update(readFileSync('src/games/smashup/' + path, 'utf8').replace(/\r\n/g, '\n'));
    return hash.digest('hex');
};
const shared = ['Board.tsx', 'domain/commands.ts', 'ui/interactionMode.ts',
    'domain/actionResolutionFrame.ts', 'domain/systems.ts', 'domain/reducer.ts', 'domain/index.ts'];
const revisions = {
    hand: revision([...shared, 'ui/HandArea.tsx', 'domain/utils.ts', 'domain/playLegality.ts']),
    prompt: revision([...shared, 'ui/PromptOverlay.tsx', 'ui/promptVariant.ts', 'domain/abilityRuntime.ts', '../../engine/systems/InteractionSystem.ts']),
    activate: revision([...shared, 'domain/activationMetadata.ts', 'domain/reactionSession.ts']),
};
const stale: string[] = [];
const proofFlag = process.argv.indexOf('--accepted');
const proofs = new Map<string, { representative: string; scope: string }>();
const accepted = new Map<string, string>();
{
    const path = proofFlag === -1 ? 'evidence/smashup/interaction-accepted.json' : process.argv[proofFlag + 1];
    const entries: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(entries)) throw new Error('需要 [{ key, evidence, revision }]');
    for (const { key, evidence, revision, representative, scope, testDigest } of entries) {
        if (typeof key !== 'string' || typeof evidence !== 'string' || !statSync(evidence, { throwIfNoEntry: false })?.isFile() || proofs.has(key)) {
            throw new Error('证据缺失或合同重复：' + key);
        }
        if (typeof representative !== 'string' || !representative.trim() || typeof scope !== 'string' || !scope.trim()) {
            throw new Error('缺少代表对象或证据范围：' + key);
        }
        proofs.set(key, { representative, scope });
        const [kind] = JSON.parse(key);
        if (!Object.hasOwn(revisions, kind)) throw new Error('未知交互类型：' + key);
        const expected = revisions[kind as keyof typeof revisions];
        const digestChanged = testDigest !== undefined && testDigest !== createHash('sha256')
            .update(readFileSync(evidence, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
        if (revision !== expected || digestChanged) stale.push(key);
        else accepted.set(key, evidence);
    }
}
const ledgerPath = 'evidence/smashup/smashup-supplemental-audit-coverage-2026-11-22.md';
const remaining = new Set<string>();
const matrixFlag = process.argv.indexOf('--object-matrix');
const matrixPath = matrixFlag < 0 ? undefined : process.argv[matrixFlag + 1];
if (matrixFlag >= 0 && (!matrixPath || matrixPath.startsWith('--'))) throw new Error('--object-matrix 需要矩阵路径');
const matrixScope = new Set<string>();
const matrixIssues: Record<string, string[]> = {};
const matrixReleasePending: string[] = [];
// 台账是对象进度的唯一来源。按内容核对历史行，行号只用于人工定位。
const reused: string[] = [];
const outdated: string[] = [];
const files = new Map<string, string>();
function evidenceText(path: string) {
    if (!files.has(path)) {
        files.set(path, statSync(path, { throwIfNoEntry: false })?.isFile()
            ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : '');
    }
    return files.get(path)!;
}
function hasCurrentEvidence(id: string, fields: string[], rules: Record<string, { effectText?: string; abilityText?: string }>) {
    const match = /^历史复用 `([\w.-]+\.md):(\d+)` · ([a-f0-9]{16})$/.exec(fields[12]);
    const test = /^`([\w./-]+\.test\.ts):\d+` (.+)$/.exec(fields[11]);
    if (!match || !test || test[1].includes('..')) return false;
    const rule = rules[id]?.effectText ?? rules[id]?.abilityText;
    if (!rule || rule !== fields[9]) return false;
    const report = evidenceText('evidence/smashup/' + match[1]);
    const spec = evidenceText('src/games/smashup/__tests__/' + test[1]);
    if (!spec.includes(test[2])) return false;
    return report.split('\n').some(line => line.startsWith('|') && line.split('|')[1].match(/[a-zA-Z0-9_]+/g)?.includes(id)
        && createHash('sha256').update(line).digest('hex').slice(0, 16) === match[3]);
}
function currentChecks(fields: string[], rule: string) {
    if (!rule || fields[9] !== rule.replace(/\s+/g, ' ').trim()) return false;
    const links = fields[11].split(' · ');
    return links.every(link => {
        const ref = /^`([\w./-]+\.(?:test|e2e)\.ts):(\d+)` ([a-f0-9]{16})$/.exec(link);
        if (!ref || ref[1].includes('..')) return false;
        const root = ref[1].endsWith('.e2e.ts') ? 'e2e/smashup/' : 'src/games/smashup/__tests__/';
        const spec = evidenceText(root + ref[1]);
        return /^\s*(?:it|test)(?:\.each)?\s*\(/.test(spec.split('\n')[Number(ref[2]) - 1] ?? '')
            && createHash('sha256').update(spec).digest('hex').slice(0, 16) === ref[3];
    });
}
// 只复用同规则、同入口、同运行时绑定的领域结论。基地池和图集不参与卡牌判等。
const sharedCards = new Map<string, string>();
const sharedReused: string[] = [];
if (matrixPath) {
    const matrixText = evidenceText(matrixPath);
    const scope = /^审计派系：(.+)$/m.exec(matrixText)?.[1].split(',').map(id => id.trim());
    if (!scope?.length || new Set(scope).size !== scope.length) throw new Error('矩阵缺少固定派系范围');
    const en = JSON.parse(evidenceText('public/locales/en/game-smashup.json'));
    const zh = JSON.parse(evidenceText('public/locales/zh-CN/game-smashup.json'));
    const rules = { ...en.cards, ...en.bases };
    const chinese = { ...zh.cards, ...zh.bases };
    const definitions = new Map([...cards, ...bases].map(def => [def.id, def]));
    for (const line of matrixText.split('\n')) {
        const fields = line.split('|').map(value => value.trim());
        if (!definitions.has(fields[2])) continue;
        const id = fields[2];
        if (matrixScope.has(id)) throw new Error('对象矩阵重复：' + id);
        matrixScope.add(id);
        const digest = createHash('sha256').update(JSON.stringify([rules[id], chinese[id], definitions.get(id)])).digest('hex').slice(0, 16);
        const history = /^`([\w./-]+\.md):(\d+)` ([a-f0-9]{16})$/.exec(fields[10] ?? '');
        const historyRow = history && evidenceText(history[1]).split('\n')[Number(history[2]) - 1];
        const normalize = (name: string) => name.replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '').toLowerCase();
        const label = normalize(historyRow?.split('|')[1] ?? '');
        const namedContract = label.length >= 2 && [chinese[id]?.name, rules[id]?.name, definitions.get(id)?.name]
            .filter((name): name is string => typeof name === 'string').map(normalize)
            .some(name => name === label || name.endsWith(label) || label.endsWith(name) || label.includes(name));
        const historyValid = !!history && !!historyRow && (historyRow.includes(id) || namedContract)
            && createHash('sha256').update(historyRow).digest('hex').slice(0, 16) === history[3];
        const testFields = [...fields];
        // 使用同一个测试摘要校验器，旧表与实施中矩阵不维护第二套检查逻辑。
        const rule = rules[id]?.effectText ?? rules[id]?.abilityText;
        testFields[9] = rule?.replace(/\s+/g, ' ').trim();
        const issues = [
            ...(fields.length !== 14 ? ['列数异常'] : []),
            ...(fields[9] !== '已验收' ? ['待验收'] : []),
            ...(fields[12] !== digest ? ['规则或正式数据变化'] : []),
            ...(fields[8] !== (chinese[id]?.effectText ?? chinese[id]?.abilityText ?? '').replace(/\s+/g, ' ').replaceAll('|', '／').trim() ? ['当前中文文案变化'] : []),
            ...(!historyValid ? ['原合同引用失效'] : []),
            ...(!currentChecks(testFields, rule) ? ['当前行为用例失效'] : []),
        ];
        if (issues.length) {
            matrixIssues[id] = issues;
            remaining.add(id);
            outdated.push(id);
        } else reused.push(id);
    }
    if (!matrixScope.size) throw new Error('未读取到对象矩阵');
    const expected = [...definitions.values()].filter(def => def.faction && scope.includes(def.faction)).map(def => def.id);
    if (expected.length !== matrixScope.size || expected.some(id => !matrixScope.has(id))) throw new Error('矩阵未完整覆盖固定派系范围');
    for (const faction of scope) {
        const members = [...definitions.values()].filter(def => def.faction === faction);
        if (members.length && members.every(def => !remaining.has(def.id)) && isSmashUpFactionImplementationInProgress(faction)) {
            matrixReleasePending.push(faction);
        }
    }
}
if (!matrixPath && (process.argv.includes('--remaining') || process.argv.includes('--check'))) {
    const locale = JSON.parse(readFileSync('public/locales/en/game-smashup.json', 'utf8'));
    const rules = { ...locale.cards, ...locale.bases };
    const zh = JSON.parse(evidenceText('public/locales/zh-CN/game-smashup.json')).cards;
    // 同义译文需逐对核对，四段原文中任一段变化都撤销复用。
    const reviewed: Record<string, string> = JSON.parse(evidenceText('evidence/smashup/interaction-rule-equivalence.json'));
    const errors = validatePodAbilities();
    if (errors.length) throw new Error(errors.join('\n'));
    const byId = new Map(cards.map(card => [card.id, card]));
    const baseById = new Map(bases.map(base => [base.id, base]));
    // 无能力对象没有规则段，按印刷数值核对。只要出现能力文本就改用新规则。
    const ruleFor = (id: string): string => {
        const text = rules[id]?.effectText ?? rules[id]?.abilityText;
        if (text) return text;
        if (zh[id]?.effectText || zh[id]?.abilityText) return '';
        const card = byId.get(id);
        if (card?.type === 'minion' && !card.abilityTags?.length) return `No ability. Power ${card.power}.`;
        const base = baseById.get(id);
        return base ? `No ability. Breakpoint ${base.breakpoint}. VP ${base.vpAwards.join('/')}.` : '';
    };
    type Definition = typeof cards[number];
    const gameplay = ({ id: _id, name: _name, nameEn: _nameEn, faction: _faction, previewRef: _previewRef, ...data }: Definition) => data;
    for (const card of cards) {
        const id = normalizeSmashUpVariantFamilyId(card.id);
        if (id === card.id) continue;
        const original = byId.get(id);
        const profile = getSmashUpVariantProfile(card.faction);
        if (!original || !profile || profile.baseFactionId !== original.faction || profile.podFactionId !== card.faction) continue;
        const surfaces = ['ability', 'interaction', 'ongoing', 'powerModifier'] as const;
        if (surfaces.some(s => getSmashUpVariantSurfaceRelation(s, id, card.faction) !== 'shared')) continue;
        const texts = [rules, zh].flatMap(dict => [id, card.id].map(key => dict[key]?.effectText ?? dict[key]?.abilityText));
        if (!texts.every(Boolean)) continue;
        if ((texts[0] !== texts[1] || texts[2] !== texts[3])
            && reviewed[card.id] !== createHash('sha256').update(JSON.stringify(texts)).digest('hex')) continue;
        if (isDeepStrictEqual(gameplay(original), gameplay(card))
            && isDeepStrictEqual(handOperations(original), handOperations(card))
            && isDeepStrictEqual(activationOperations(original), activationOperations(card))) sharedCards.set(card.id, id);
    }
    const ledger = new Map<string, string[]>();
    const known = new Set([...cards, ...bases].map(def => def.id));
    const seen = new Set<string>();
    for (const line of readFileSync(ledgerPath, 'utf8').split(/\r?\n/)) {
        if (!/^\| (卡牌|基地) \|/.test(line)) continue;
        const fields = line.split('|').map(value => value.trim());
        const id = fields[3];
        if (fields.length !== 14 || !known.has(id) || seen.has(id) || !['待补审', '补审中', '补审完成'].includes(fields[8])) {
            throw new Error('补审表对象或状态异常：' + id);
        }
        seen.add(id);
        ledger.set(id, fields);
        if (fields[8] !== '补审完成') remaining.add(id);
        else if (fields[12]?.startsWith('领域核对')) {
            if (!currentChecks(fields, ruleFor(id))) {
                outdated.push(id);
                remaining.add(id);
            }
        } else if (fields[12]?.startsWith('历史复用')) {
            if (hasCurrentEvidence(id, fields, rules)) reused.push(id);
            else {
                outdated.push(id);
                remaining.add(id);
            }
        }
    }
    if (!seen.size) throw new Error('未读取到补审对象');
    for (const [id, fields] of ledger) {
        if (fields[8] !== '补审完成' || !fields[12].startsWith('同版复用')) continue;
        const source = sharedCards.get(id);
        const row = source && ledger.get(source);
        // 原版位于实施中清单时，静态矩阵本身不能作证，必须有核过的原版行为用例。
        if (source && !row && fields[12] === '同版复用 `' + source + '`（原版独立用例）'
            && currentChecks(fields, rules[id]?.effectText ?? rules[id]?.abilityText)
            && fields[11].split(' · ').every(link => {
                const [, file, line] = /^`([\w./-]+\.test\.ts):(\d+)`/.exec(link) ?? [];
                if (!file) return false;
                const lines = evidenceText('src/games/smashup/__tests__/' + file).split('\n');
                const start = Number(line) - 1;
                const end = lines.findIndex((text, index) => index > start && /^\s*(?:it|test)\s*\(/.test(text));
                const body = lines.slice(start, end < 0 ? undefined : end).join('\n');
                return body.match(/[a-zA-Z0-9_]+/g)?.includes(source) && body.includes('expect(');
            })) {
            sharedReused.push(id);
            continue;
        }
        if (source && row && !remaining.has(source) && fields[12] === '同版复用 `' + source + '`'
            && fields[9] === (rules[id]?.effectText ?? rules[id]?.abilityText)?.replace(/\s+/g, ' ').trim()
            && row[10] === fields[10] && row[11] === fields[11]) sharedReused.push(id);
        else {
            remaining.add(id);
            outdated.push(id);
        }
    }
}
// 旧报告中单纯出现 ID 不能证明结论。表格主列和正文提及分开索引，均不得自动核销。
function findHistoryCandidates(ids: ReadonlySet<string>) {
    const matches = new Map<string, { report: string; line: number; review: boolean }[]>();
    type Reference = { report: string; line: number; lines: number[]; revision: string; revised: boolean };
    const mentions = new Map<string, Reference[]>();
    if (!ids.size) return { matches, mentions };
    for (const name of readdirSync('evidence/smashup', { recursive: true, encoding: 'utf8' }).sort()) {
        const report = name.replaceAll('\\', '/');
        if (!report.endsWith('.md') || ledgerPath.endsWith('/' + report)
            || report.startsWith('2026-12-27-faction-')) continue;
        const body = evidenceText('evidence/smashup/' + report);
        const lines = body.split('\n');
        const revision = createHash('sha256').update(body).digest('hex').slice(0, 16);
        const revised = /旧结论失效|降级后当前状态|失效结论回写|撤销.{0,10}结论|结论.{0,8}(?:撤回|作废|降级)|不再作为.{0,10}依据/.test(body);
        const locations = new Map<string, number[]>();
        for (const [index, line] of lines.entries()) {
            const primary = line.startsWith('|')
                ? new Set(line.split('|')[1].match(/[a-zA-Z0-9_]+/g)) : undefined;
            for (const id of new Set(line.match(/[a-zA-Z0-9_]+/g))) {
                if (!ids.has(id)) continue;
                const hits = locations.get(id) ?? [];
                hits.push(index + 1);
                locations.set(id, hits);
                if (!primary?.has(id)) continue;
                const entries = matches.get(id) ?? [];
                entries.push({ report, line: index + 1,
                    review: revised || /未通过|待补|降级|失效|pending|blocked|partial/i.test(line) });
                matches.set(id, entries);
            }
        }
        for (const [id, lines] of locations) {
            const entries = mentions.get(id) ?? [];
            entries.push({ report, line: lines[0], lines, revision, revised });
            mentions.set(id, entries);
        }
    }
    return { matches, mentions };
}
const { matches: candidates, mentions } = findHistoryCandidates(remaining);
const objectQueue = [...remaining].map(id => ({
    id, history: candidates.get(id) ?? [], mentions: mentions.get(id) ?? [],
    sharedWith: sharedCards.get(id),
}));
const selected = (id: string) => matrixPath
    ? matrixScope.has(id) && (!process.argv.includes('--remaining') || remaining.has(id))
    : !process.argv.includes('--remaining') || remaining.has(id);
const plan = planHandAudit(cards, accepted);
const activations = groupOperations(cards, activationOperations, accepted);
const current = new Set([...plan.operations, ...activations.operations].map(op => op.key));

// 先匹配全库证据，再筛选本批对象。已完成的代表不能因筛选丢失。
const inScope = (operations: typeof plan.operations) => operations.map(op => ({
    ...op, ...(op.evidence && proofs.get(op.key)), members: op.members.filter(selected),
})).filter(op => op.members.length);
const hand = inScope(plan.operations);
const active = inScope(activations.operations);
// 单卡领域核对完成后，共享入口的证据仍可能因实现变化而失效。
const pending = [...plan.operations, ...activations.operations].filter(op => !op.evidence).map(op => op.key);
const outside = plan.outsideHand.filter(id => selected(id) && activations.outsideHand.includes(id));
const handlers = getRegisteredInteractionHandlerIds();
const { audit: { chains, warnings }, ids, sites, prompts } = collectPromptAudit();
for (const op of prompts.controls) {
    current.add(op.key);
    if (!accepted.has(op.key)) pending.push(op.key);
}
const promptMembers = new Map(prompts.operations.map(op => [op.key, op.members]));
for (const [key, proof] of proofs) {
    if (!accepted.has(key) || !current.has(key)) continue;
    const members = [...plan.operations, ...activations.operations].find(op => op.key === key)?.members
        ?? prompts.controls.find(op => op.key === key)?.bindings.flatMap(binding => promptMembers.get(binding) ?? []);
    if (!members?.includes(proof.representative)) throw new Error('代表对象与操作不匹配：' + key);
}
const obsolete = [...accepted.keys()].filter(key => !current.has(key));
const missing = [...ids].filter(id => !handlers.has(id));
const abilityKeys = [...getRegisteredAbilityKeys()].sort();
// 触发、反制与运行时 prompt 是另外的入口。只报告绑定，不把同一时机当成同一操作。
const otherEntries = outside.map(id => ({
    id,
    triggers: [...getOngoingRuntimeRegistrationShape(id).triggerTimings].sort(),
    counter: getRegisteredActionCounter(id)?.cardType,
    prompt: ids.has(id),
}));
const unclassified = otherEntries.filter(entry => !entry.triggers.length && !entry.counter && !entry.prompt);
const summary = {
    ...(matrixPath ? { objectMatrix: { path: matrixPath, total: matrixScope.size, issues: matrixIssues, releasePending: matrixReleasePending } } : {}),
    revisions, stale, history: { reused: reused.length, outdated, withTableRows: candidates.size, mentionsOnly: mentions.size - candidates.size, noExactId: remaining.size - mentions.size },
    sharedReused: sharedReused.length,
    cards: cards.filter(c => selected(c.id)).length, bases: bases.filter(b => selected(b.id)).length,
    handBindings: hand.reduce((sum, op) => sum + op.members.length, 0),
    handOperations: hand.length, outsideHand: plan.outsideHand.filter(selected).length,
    activationBindings: active.reduce((sum, op) => sum + op.members.length, 0),
    activationOperations: active.length, otherEntries, unclassified,
    pending: pending.length, obsolete,
    coverage: {
        hand: plan.operations.length, activation: activations.operations.length,
        controls: prompts.controls.length, verified: [...current].filter(key => accepted.has(key)).length,
    },
    global: {
        promptSites: sites.length, adapters: prompts.adapters.length, promptControls: prompts.controls.length, promptBindings: prompts.operations.length,
        unresolvedSites: prompts.unresolved.length, unmappedSources: prompts.unmapped.length,
        promptSources: ids.size, chainOrigins: chains.length, missing, warnings, abilityBindings: abilityKeys.length },
};
console.log(JSON.stringify(process.argv.includes('--json')
    ? { summary, objectQueue, hand, activations: active, pending,
        entryGroups: [...plan.operations, ...activations.operations].map(op => ({
            ...op, ...(op.evidence && proofs.get(op.key)),
        })),
        prompts: {
        ...prompts, controls: prompts.controls.map(op => ({ ...op, ...(accepted.has(op.key) && proofs.get(op.key)), evidence: accepted.get(op.key) })),
    }, promptSources: [...ids].sort(), chains, abilityKeys }
    : summary, null, 2));
if (missing.length || unclassified.length || prompts.unresolved.length || prompts.unmapped.length
    || (process.argv.includes('--check') && (pending.length || stale.length || obsolete.length || outdated.length || remaining.size || matrixReleasePending.length))) process.exitCode = 1;
