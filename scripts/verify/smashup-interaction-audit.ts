import { getAllCardDefs, getAllBaseDefs } from '../../src/games/smashup/data/cards';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { activationOperations, groupOperations, planHandAudit } from '../../src/games/smashup/__tests__/helpers/handAudit';
import { collectPromptAudit } from '../../src/games/smashup/__tests__/helpers/promptAudit';
import { getOngoingRuntimeRegistrationShape } from '../../src/games/smashup/domain/ongoingEffects';
import { getRegisteredActionCounter } from '../../src/games/smashup/domain/actionCounter';
import { initAllAbilities } from '../../src/games/smashup/abilities';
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
const shared = ['Board.tsx', 'domain/commands.ts', 'ui/interactionMode.ts'];
const revisions = {
    hand: revision([...shared, 'ui/HandArea.tsx', 'domain/utils.ts', 'domain/playLegality.ts']),
    prompt: revision([...shared, 'ui/PromptOverlay.tsx', 'ui/promptVariant.ts', 'domain/abilityRuntime.ts', '../../engine/systems/InteractionSystem.ts']),
    activate: revision([...shared, 'domain/activationMetadata.ts']),
};
const stale: string[] = [];
const proofFlag = process.argv.indexOf('--accepted');
const proofs = new Map<string, { representative: string; scope: string }>();
const accepted = new Map<string, string>();
{
    const path = proofFlag === -1 ? 'evidence/smashup/interaction-accepted.json' : process.argv[proofFlag + 1];
    const entries: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(entries)) throw new Error('需要 [{ key, evidence, revision }]');
    for (const { key, evidence, revision, representative, scope } of entries) {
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
        if (revision !== expected) stale.push(key);
        else accepted.set(key, evidence);
    }
}
const ledgerPath = 'evidence/smashup/smashup-supplemental-audit-coverage-2026-11-22.md';
const remaining = new Set<string>();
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
    return report.split('\n').some(line => line.startsWith('|') && line.split('|')[1].includes(id)
        && createHash('sha256').update(line).digest('hex').slice(0, 16) === match[3]);
}
if (process.argv.includes('--remaining')) {
    const locale = JSON.parse(readFileSync('public/locales/en/game-smashup.json', 'utf8'));
    const rules = { ...locale.cards, ...locale.bases };
    const known = new Set([...cards, ...bases].map(def => def.id));
    const seen = new Set<string>();
    for (const line of readFileSync(ledgerPath, 'utf8').split(/\r?\n/)) {
        if (!/^\| (卡牌|基地) \|/.test(line)) continue;
        const fields = line.split('|').map(value => value.trim());
        const id = fields[3];
        if (!known.has(id) || seen.has(id) || !['待补审', '补审中', '补审完成'].includes(fields[8])) {
            throw new Error('补审表对象或状态异常：' + id);
        }
        seen.add(id);
        if (fields[8] !== '补审完成') remaining.add(id);
        else if (fields[12]?.startsWith('历史复用')) {
            if (hasCurrentEvidence(id, fields, rules)) reused.push(id);
            else {
                outdated.push(id);
                remaining.add(id);
            }
        }
    }
    if (!seen.size) throw new Error('未读取到补审对象');
}
// 旧报告中单纯出现 ID 不能证明结论。表格主列和正文提及分开索引，均不得自动核销。
function findHistoryCandidates(ids: ReadonlySet<string>) {
    const matches = new Map<string, { report: string; line: number; review: boolean }[]>();
    const mentions = new Map<string, { report: string; line: number }[]>();
    if (!ids.size) return { matches, mentions };
    for (const name of readdirSync('evidence/smashup', { recursive: true }).sort()) {
        const report = name.replaceAll('\\', '/');
        if (!report.endsWith('.md') || ledgerPath.endsWith('/' + report)
            || report.startsWith('2026-12-27-faction-')) continue;
        const lines = readFileSync('evidence/smashup/' + report, 'utf8').split(/\r?\n/);
        const revised = lines.some(line => /旧结论失效|降级后当前状态|失效结论回写/.test(line));
        const first = new Map<string, number>();
        for (const [index, line] of lines.entries()) {
            const primary = line.startsWith('|') && /audit|matrix|coverage/i.test(report)
                ? new Set(line.split('|')[1].match(/[a-zA-Z0-9_]+/g)) : undefined;
            for (const id of new Set(line.match(/[a-zA-Z0-9_]+/g))) {
                if (!ids.has(id)) continue;
                if (!first.has(id)) first.set(id, index + 1);
                if (!primary?.has(id)) continue;
                const entries = matches.get(id) ?? [];
                entries.push({ report, line: index + 1,
                    review: revised || /未通过|待补|降级|失效|pending|blocked|partial/i.test(line) });
                matches.set(id, entries);
            }
        }
        for (const [id, line] of first) {
            const entries = mentions.get(id) ?? [];
            entries.push({ report, line });
            mentions.set(id, entries);
        }
    }
    return { matches, mentions };
}
const { matches: candidates, mentions } = findHistoryCandidates(remaining);
const objectQueue = [...remaining].map(id => ({
    id, history: candidates.get(id) ?? [], mentions: mentions.get(id) ?? [],
}));
const selected = (id: string) => !process.argv.includes('--remaining') || remaining.has(id);
const plan = planHandAudit(cards, accepted);
const activations = groupOperations(cards, activationOperations, accepted);
const current = new Set([...plan.operations, ...activations.operations].map(op => op.key));

// 先匹配全库证据，再筛选本批对象。已完成的代表不能因筛选丢失。
const inScope = (operations: typeof plan.operations) => operations.map(op => ({
    ...op, ...(op.evidence && proofs.get(op.key)), members: op.members.filter(selected),
})).filter(op => op.members.length);
const hand = inScope(plan.operations);
const active = inScope(activations.operations);
const pending = [...hand, ...active].filter(op => !op.evidence).map(op => op.key);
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
    revisions, stale, history: { reused: reused.length, outdated, withTableRows: candidates.size, mentionsOnly: mentions.size - candidates.size, noExactId: remaining.size - mentions.size },
    cards: cards.filter(c => selected(c.id)).length, bases: bases.filter(b => selected(b.id)).length,
    handBindings: hand.reduce((sum, op) => sum + op.members.length, 0),
    handOperations: hand.length, outsideHand: plan.outsideHand.filter(selected).length,
    activationBindings: active.reduce((sum, op) => sum + op.members.length, 0),
    activationOperations: active.length, otherEntries, unclassified,
    pending: pending.length, obsolete,
    global: {
        promptSites: sites.length, adapters: prompts.adapters.length, promptControls: prompts.controls.length, promptBindings: prompts.operations.length,
        unresolvedSites: prompts.unresolved.length, unmappedSources: prompts.unmapped.length,
        promptSources: ids.size, chainOrigins: chains.length, missing, warnings, abilityBindings: abilityKeys.length },
};
console.log(JSON.stringify(process.argv.includes('--json')
    ? { summary, objectQueue, hand, activations: active, pending, prompts: {
        ...prompts, controls: prompts.controls.map(op => ({ ...op, ...(accepted.has(op.key) && proofs.get(op.key)), evidence: accepted.get(op.key) })),
    }, promptSources: [...ids].sort(), chains, abilityKeys }
    : summary, null, 2));
if (missing.length || unclassified.length || prompts.unresolved.length || prompts.unmapped.length) process.exitCode = 1;
