import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { captureEvidenceSourceIdentity } from '../framework/sourceIdentity';
import type { EvidenceScreenshotRun } from '../framework/evidenceScreenshots';
import type { FateState } from './onlineRepresentativeBoard';

const contractPath = path.resolve('e2e/fate-domination/masters-capture-contract.json');
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function snapshot(page: Page, read: () => Promise<FateState>) {
    const { core } = await read();
    return {
        visible: { url: page.url(), text: (await page.locator('body').innerText()).slice(0, 6000) },
        authoritative: { round: core.round, phase: core.phase, currentPlayerId: core.currentPlayerId, players: core.players },
    };
}

export async function beginMasterEvidence(page: Page, read: () => Promise<FateState>, run: EvidenceScreenshotRun, info: TestInfo) {
    const contract = await readFile(contractPath);
    return { page, read, run, info, contract, before: await snapshot(page, read) };
}

export async function finishMasterEvidence(evidence: Awaited<ReturnType<typeof beginMasterEvidence>>, assertion: { name: string; actual: unknown; expected: unknown }) {
    const { page, read, run, info, contract, before } = evidence;
    expect(assertion.actual, assertion.name).toEqual(assertion.expected);
    const after = await snapshot(page, read);
    const identity = await captureEvidenceSourceIdentity(page, 'fate-domination');
    const sourceRun = process.env.PW_E2E_SESSION_ID;
    if (!sourceRun) throw new Error('缺少端到端运行身份');
    const files = (await readdir(run.stagingDir)).filter(file => file.endsWith('.png')).sort();
    const uiStates = await Promise.all(files.map(async file => ({
        id: file, stepId: 'execute', change: 'interaction-mode', viewport: 'desktop',
        sha256: sha256(await readFile(path.join(run.stagingDir, file))),
    })));
    await writeFile(path.join(run.stagingDir, 'source-identity.json'), JSON.stringify(identity, null, 2));
    await writeFile(path.join(run.stagingDir, 'behavior-trace.json'), JSON.stringify({
        gameId: 'fate-domination', evidenceCategory: 'independent', chainId: info.title,
        sourceRun, sourceRevision: identity.sourceRevision, status: 'PASS', outcome: info.title,
        fixtureBoundary: '正式在线房间；连接前仅预置合法前态，后续由页面动作和游戏服结算。',
        captureContract: { sha256: sha256(contract) },
        steps: [{ id: 'execute', action: info.title, before, after, assertions: [assertion] }], uiStates,
    }, null, 2));
}
