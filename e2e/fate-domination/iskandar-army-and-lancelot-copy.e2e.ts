import { waitForFateServantReferences } from './identitySelection';
import { expect, test } from '@playwright/test';
import { FATE_MASTER_BY_ID, FATE_SERVANT_BY_ID, FATE_SITUATIONS } from '../../src/games/fate-domination/data';
import { createFateAttackDeck } from '../../src/games/fate-domination/domain/setup';
import { isFateArmyChoice } from '../../src/games/fate-domination/domain/armyChoice';
import { createEvidenceScreenshotRun, getEvidenceScreenshotPathInDirectory } from '../framework/evidenceScreenshots';
import { releaseSourceSession, startSourceSession } from '../framework/sourceIdentity';
import { assertNoFatalFrontendErrors, attachPageDiagnostics, initContext } from '../helpers/common';
import { openFateRepresentativeBoard, type FateState } from './onlineRepresentativeBoard';

test.use({ viewport: { width: 1366, height: 768 } });

function prepareIskandarArmy({ core }: FateState) {
    core.phase = 'action';
    core.round = 4;
    core.turnOrder = ['0', '1', '2'];
    core.currentPlayerId = '0';
    core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] };
    core.battlefield.miyama.eventCards = [];
    core.battlefield.shinto.eventCards = [];

    const seats = [
        ['0', 'm_waver', 'servant-rider', 'miyama'],
        ['1', 'm_kirei', 'servant-cu-chulainn', 'shinto'],
        ['2', 'm_shirou_emiya', 'servant-saber', 'workshop'],
    ] as const;
    for (const [id, masterId, servantId, locationId] of seats) {
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        const deck = createFateAttackDeck(id, servantId);
        const hand = deck.splice(0, id === '0' ? 2 : 3);
        const skills = [...(master.skills ?? []), ...(servant.skillCards ?? [])]
            .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` }));
        const armySkill = skills.find(skill => skill.id.startsWith('sc_iskandar_np:'));
        Object.assign(core.players[id], {
            masterId,
            servantId,
            locationId,
            deploymentSlot: 0,
            mana: id === '0' ? 6 : master.initMana ?? 4,
            hand,
            deck,
            skills,
            activeSkills: id === '0' && armySkill ? [armySkill.id] : [],
            activeAttackIds: id === '0' ? [hand[0].id] : [],
            normalAttackPlayed: id === '0',
            isRevealed: id === '0',
        });
        core.battlefield[locationId].playerIds = [id];
    }
}

function prepareLancelotCopy({ core }: FateState) {
    core.phase = 'action';
    core.round = 5;
    core.turnOrder = ['0', '1', '2'];
    core.currentPlayerId = '0';
    core.currentTurnIndex = 0;
    core.situation = FATE_SITUATIONS.find(situation => situation.id === 'sit1')!;
    core.currentEvents = { miyama: [], shinto: [] };
    core.battlefield.miyama.eventCards = [];
    core.battlefield.shinto.eventCards = [];

    const seats = [
        ['0', 'm_kirei', 'servant-berserker', 'miyama'],
        ['1', 'm_waver', 'servant-saber', 'shinto'],
        ['2', 'm_shirou_emiya', 'servant-cu-chulainn', 'workshop'],
    ] as const;
    for (const [id, masterId, servantId, locationId] of seats) {
        const master = FATE_MASTER_BY_ID[masterId];
        const servant = FATE_SERVANT_BY_ID[servantId];
        const deck = createFateAttackDeck(id, servantId);
        const pick = (defId: string) => {
            const index = deck.findIndex(card => card.definitionId === defId);
            return deck.splice(index >= 0 ? index : 0, 1)[0];
        };
        const hand = id === '0'
            ? [pick('cardB4'), pick('cardQ2')]
            : deck.splice(0, 3);
        const skills = [...(master.skills ?? []), ...(servant.skillCards ?? [])]
            .map((skill, index) => ({ ...skill, id: `${skill.id ?? skill.name}:${index}` }));
        const martial = skills.find(skill => skill.id.startsWith('sc_lance_1:'));
        const excalibur = skills.find(skill => skill.id.startsWith('sc_saber_np:'));
        Object.assign(core.players[id], {
            masterId,
            servantId,
            locationId,
            deploymentSlot: id === '0' ? 0 : id === '1' ? 0 : 0,
            mana: id === '0' ? 8 : master.initMana ?? 4,
            commandSpells: 3,
            hand,
            deck,
            skills,
            activeSkills: id === '0' && martial ? [martial.id] : [],
            activeAttackIds: id === '0' ? [hand[0].id] : [],
            normalAttackPlayed: true,
            hasPassedAction: id !== '0',
            isRevealed: id === '1',
            revealedSkillIds: id === '1' && excalibur ? [excalibur.id] : [],
        });
        core.battlefield[locationId].playerIds = [id];
    }
}

test('选角界面全部14名从者可选并显示各自三张技能资料', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(120_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    const diagnostics = attachPageDiagnostics(page, 'batch1-identity-status');
    try {
        await openFateRepresentativeBoard(page, context, () => {});
        const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
        const capture = (name: string) => page.screenshot({
            path: getEvidenceScreenshotPathInDirectory(run.stagingDir, name, { requireChineseName: true }),
        });

        await expect(page.getByRole('button', { name: '选择御主韦伯·维尔维特' })).not.toHaveAttribute('aria-description', /实施中/);
        await expect(page.getByRole('button', { name: '选择御主言峰绮礼' })).not.toHaveAttribute('aria-description', /实施中/);
        await expect(page.getByRole('button', { name: '选择御主卫宫士郎' })).not.toHaveAttribute('aria-description', /实施中/);
        await capture('选角界面御主第一批已放行');

        await page.getByRole('tab', { name: '从者' }).click();
        const candidates = page.locator('[data-testid^="fate-setup-servant-"]');
        await expect(candidates).toHaveCount(14);
        const skillIds = new Set<string>();
        const unfinished: string[] = [];
        for (const candidate of await candidates.all()) {
            await expect(candidate).toBeEnabled();
            await candidate.click();
            await expect(candidate).toHaveAttribute('aria-pressed', 'true');
            const name = await candidate.getAttribute('aria-label');
            if ((await candidate.getAttribute('aria-description'))?.includes('实施中')
                || (await candidate.innerText()).includes('实施中')) unfinished.push(name ?? '');
            const servantId = (await candidate.getAttribute('data-testid'))!.slice('fate-setup-servant-'.length);
            const expected = FATE_SERVANT_BY_ID[servantId].skillCards!;
            expect(expected).toHaveLength(3);
            const shelf = page.getByTestId('fate-identity-references');
            await expect(shelf.locator('[data-reference-kind="servant-skill"]')).toHaveCount(3);
            for (const skill of expected) {
                await expect(shelf.getByTestId(`fate-identity-reference-${skill.id}`)).toBeVisible();
                skillIds.add(skill.id!);
            }
            await waitForFateServantReferences(page);
        }
        await capture('选角界面全部从者状态');
        expect(skillIds.size).toBe(42);
        expect(unfinished).toEqual([]);

        assertNoFatalFrontendErrors([{ label: 'batch1-identity-status', diagnostics }]);
    } finally {
        await releaseSourceSession(context);
    }
});

test('在线伊斯坎达尔王之军势展示真实追击/翻弄卡图并生成5张回合末清理的临时基础攻击', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(150_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    const diagnostics = attachPageDiagnostics(page, 'iskandar-army');
    try {
        const { read } = await openFateRepresentativeBoard(page, context, prepareIskandarArmy);
        const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
        const capture = (name: string) => page.screenshot({
            path: getEvidenceScreenshotPathInDirectory(run.stagingDir, name, { requireChineseName: true }),
        });

        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
        const activateArmy = page.getByRole('button', { name: '发动 王之军势', exact: true });
        await expect(activateArmy).toBeVisible();
        await activateArmy.click();

        const dialog = page.getByTestId('fate-army-choice');
        await expect(dialog).toBeVisible();
        expect(isFateArmyChoice((await read()).sys.interaction.current)).toBe(true);
        await expect(dialog.getByRole('button', { name: '增加 追击' }).first()).toBeVisible();
        await expect(dialog.getByRole('button', { name: '增加 翻弄' }).first()).toBeVisible();
        await expect(dialog.getByTestId('fate-army-count-strength')).toHaveText('3 张');
        await expect(dialog.getByTestId('fate-army-count-agility')).toHaveText('2 张');

        await dialog.getByRole('button', { name: '增加 追击' }).nth(1).click();
        await expect(dialog.getByTestId('fate-army-count-strength')).toHaveText('4 张');
        await expect(dialog.getByTestId('fate-army-count-agility')).toHaveText('1 张');
        await capture('王之军势实体选卡弹窗');

        await dialog.getByTestId('fate-army-confirm').click();
        await expect(dialog).toHaveCount(0);
        await expect.poll(async () => (await read()).core.players['0'].temporaryAttackIds?.length ?? 0).toBe(5);
        await expect(page.getByTestId('fate-play-area').getByText('临时', { exact: true })).toHaveCount(5);
        await capture('王之军势临时攻击已激活');

        assertNoFatalFrontendErrors([{ label: 'batch1-identity-status', diagnostics }]);
    } finally {
        await releaseSourceSession(context);
    }
});

test('在线兰斯洛特不为己之荣光与无穷的武练直接点击卡牌复制并正确计费与加威', async ({ page, context, baseURL }, testInfo) => {
    test.setTimeout(150_000);
    await initContext(context, { skipImageGate: false });
    await startSourceSession(context, baseURL!);
    const diagnostics = attachPageDiagnostics(page, 'lancelot-copy');
    try {
        const { read } = await openFateRepresentativeBoard(page, context, prepareLancelotCopy);
        const run = await createEvidenceScreenshotRun(testInfo, { requireChineseName: true });
        const capture = (name: string) => page.screenshot({
            path: getEvidenceScreenshotPathInDirectory(run.stagingDir, name, { requireChineseName: true }),
        });

        await expect(page.getByTestId('fate-pixi-map-canvas-host')).toHaveAttribute('data-map-resource-status', 'ready', { timeout: 45_000 });
        const gloryActivate = page.getByRole('button', { name: '发动 不为一己之荣光', exact: true });
        await expect(gloryActivate).toBeVisible();
        await gloryActivate.click();

        const excaliburTarget = page.getByRole('button', { name: '选择复制 誓约胜利之剑' });
        await expect(excaliburTarget).toBeVisible();
        await capture('不为己之荣光直接选卡复制');

        await excaliburTarget.click();
        await expect.poll(async () => (await read()).core.players['0'].commandSpells).toBe(2);
        expect((await read()).core.players['0'].mana).toBe(4);
        await expect(page.getByTestId('fate-play-area').getByText('复制', { exact: true })).toBeVisible();
        await capture('不为己之荣光代理生效');

        // 进入战斗阶段并直接点击卡牌复制自己场上的会心的一击（无穷的武练 +3 额外威力）
        await page.getByTestId('fate-domination-primary-action').click();
        await expect.poll(async () => (await read()).core.phase).toBe('battle');
        const martialActivate = page.getByRole('button', { name: '发动 无穷的武练', exact: true });
        await expect(martialActivate).toBeVisible();
        await martialActivate.click();

        const ownAttackTarget = page.getByRole('button', { name: '选择复制 追击' });
        await expect(ownAttackTarget).toBeVisible();
        await ownAttackTarget.click();
        // Terrain(3) + cardB1(2) + glory-copy sc_saber_np(12) + martial-copy cardB1(2+3=5) = 22
        await expect(page.getByTestId('fate-play-area')).toContainText('合计威力 22');
        await capture('无穷的武练战斗复制加三威力');

        assertNoFatalFrontendErrors([{ label: 'batch1-identity-status', diagnostics }]);
    } finally {
        await releaseSourceSession(context);
    }
});
