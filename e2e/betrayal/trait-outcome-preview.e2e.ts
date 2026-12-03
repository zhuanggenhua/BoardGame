import { expect, test } from '@playwright/test';
import {
    assertNoFatalFrontendErrors,
    attachPageDiagnostics,
} from '../helpers/common';
import {
    clickBetrayalSceneFigure,
    createMedicalKitUseReadyRuntimeCore,
    createRuntimeCore,
    initBetrayalContext,
    injectCore,
    saveScreenshot,
    waitForBetrayalPageReady,
    warmBetrayalFrontend,
} from './betrayalTestHelpers';
import type { BetrayalCore, BetrayalTraitKey } from '../../src/games/betrayal/game';

const EVIDENCE_DIR = 'evidence/betrayal-core-interactions/trait-outcome-preview';
const DAMAGE_PREVIEW_SCREENSHOT = `${EVIDENCE_DIR}/01-伤害分配属性轨预览.jpg`;
const HEAL_PREVIEW_SCREENSHOT = `${EVIDENCE_DIR}/02-治疗目标属性轨预览.jpg`;

function setCurrentExplorerTraitTrack(
    core: BetrayalCore,
    trait: BetrayalTraitKey,
    values: number[],
    position: number,
    startPosition = position,
) {
    core.currentExplorer.traitTracks = {
        ...core.currentExplorer.traitTracks,
        [trait]: {
            trackId: `e2e-trait-preview-${trait}`,
            values: [...values],
            position,
            startPosition,
            criticalPosition: 0,
            skullPosition: -1,
            maxPosition: values.length - 1,
        },
    };
    core.currentExplorer.traits = {
        ...core.currentExplorer.traits,
        [trait]: values[position] ?? core.currentExplorer.traits[trait],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
}

const openBetrayalBoard = async (
    page: Parameters<typeof attachPageDiagnostics>[0],
    context: Parameters<typeof initBetrayalContext>[0],
    label: string,
) => {
    await initBetrayalContext(context);
    const diagnostics = attachPageDiagnostics(page, label);

    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    await page.goto('/play/betrayal', { waitUntil: 'domcontentloaded' });
    await waitForBetrayalPageReady(page);

    return diagnostics;
};

test.describe('山屋惊魂属性后果预览', () => {
    test('真实牌桌入口的通用伤害可把多点分配到同一属性轨并显示后果', async ({ page, context }) => {
        test.setTimeout(120000);
        const diagnostics = await openBetrayalBoard(
            page,
            context,
            'betrayal-trait-outcome-damage',
        );

        const core = createRuntimeCore();
        setCurrentExplorerTraitTrack(core, 'might', [1, 2, 3, 4, 5], 3);
        core.pendingEventChoice = {
            id: 'e2e-repeat-damage-choice',
            playerId: '0',
            sourceTitle: '伤害预览测试',
            effect: {
                mode: 'generalDamageChoice',
                amount: 2,
                allowedTraits: ['might', 'speed', 'knowledge', 'sanity'],
                recommendedAction: 'endTurn',
            },
        };

        await injectCore(page, core);
        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-event-choice-panel')).toBeVisible();

        await page.getByTestId('betrayal-event-choice-damage-might-increase').click();
        await expect(page.getByTestId('betrayal-event-choice-damage-might')).toHaveAttribute(
            'data-damage-selected-count',
            '1',
        );
        await expect(page.getByTestId('betrayal-event-choice-damage-might-selected-count')).toHaveText('1');
        await page.getByTestId('betrayal-event-choice-damage-might-decrease').click();
        await expect(page.getByTestId('betrayal-event-choice-damage-might')).toHaveAttribute(
            'data-damage-selected-count',
            '0',
        );
        await expect(page.getByTestId('betrayal-event-choice-damage-might-selected-count')).toHaveText('0');
        await page.getByTestId('betrayal-event-choice-damage-might-increase').click();
        await page.getByTestId('betrayal-event-choice-damage-might-increase').click();
        await expect(page.getByTestId('betrayal-event-choice-damage-might-selected-count')).toHaveText('2');
        const mightPreview = page.getByTestId('betrayal-event-choice-damage-might');
        await expect(mightPreview).toHaveAttribute('data-trait-preview-mode', 'damage');
        await expect(mightPreview).toHaveAttribute('data-trait-preview-step-count', '2');
        await expect(mightPreview).toHaveAttribute('data-trait-preview-locked', 'false');
        await expect(page.getByTestId('betrayal-event-choice-damage-traits')).not.toContainText(
            /承担\s*\d+\s*点|×\d|[+-]\s*\d+\s*步|[+-]\s*\d+\s*steps/i,
        );
        await expect(page.getByTestId('betrayal-event-choice-confirm')).toHaveCount(0);

        await saveScreenshot(page, DAMAGE_PREVIEW_SCREENSHOT);

        await page.getByTestId('betrayal-event-choice-accept').click();
        await expect(page.getByTestId('betrayal-event-choice-panel')).toHaveCount(0);
        await expect(page.getByTestId('betrayal-current-trait-track-might')).toHaveAttribute(
            'data-trait-track-position',
            '1',
        );

        assertNoFatalFrontendErrors([{ label: 'betrayal-trait-outcome-damage', diagnostics }]);
    });

    test('真实牌桌入口的急救包目标选择会预览治疗恢复至初始值', async ({ page, context }) => {
        test.setTimeout(120000);
        const diagnostics = await openBetrayalBoard(
            page,
            context,
            'betrayal-trait-outcome-heal',
        );

        const core = createMedicalKitUseReadyRuntimeCore();
        core.otherExplorers = core.otherExplorers.map((explorer) => {
            if (explorer.playerId !== '1') {
                return explorer;
            }

            const mightTrack = explorer.traitTracks.might;
            const speedTrack = explorer.traitTracks.speed;
            const mightPosition = mightTrack.criticalPosition;
            const speedPosition = Math.max(speedTrack.criticalPosition + 1, speedTrack.startPosition - 1);

            return {
                ...explorer,
                traits: {
                    ...explorer.traits,
                    might: mightTrack.values[mightPosition] ?? explorer.traits.might,
                    speed: speedTrack.values[speedPosition] ?? explorer.traits.speed,
                },
                traitTracks: {
                    ...explorer.traitTracks,
                    might: { ...mightTrack, position: mightPosition },
                    speed: { ...speedTrack, position: speedPosition },
                },
            };
        });

        await injectCore(page, core);
        await expect(page.getByTestId('betrayal-board')).toBeVisible({ timeout: 30000 });
        await expect(page.getByTestId('betrayal-inventory-medical-kit')).toBeVisible();

        await page.getByTestId('betrayal-inventory-medical-kit').click();
        await expect(page.getByTestId('betrayal-inventory-target-player-selector')).toHaveCount(0);
        await expect(page.getByTestId('betrayal-room-occupant-target-outline-hallway-1')).toHaveAttribute(
            'data-highlight-shape',
            'pentagon',
        );
        await clickBetrayalSceneFigure(page.getByTestId('betrayal-room-occupant-hallway-1'));

        const leftTraitCard = page.getByTestId('betrayal-current-traits');
        await expect(leftTraitCard).toHaveAttribute('data-player-id', '1');
        await expect(leftTraitCard).toHaveAttribute('data-heal-preview-active', 'true');
        await expect(page.getByTestId('betrayal-observed-mode-tag')).toHaveText('治疗目标');

        const targetExplorer = core.otherExplorers.find((explorer) => explorer.playerId === '1')!;
        const expectedMightSteps =
            targetExplorer.traitTracks.might.startPosition
            - targetExplorer.traitTracks.might.criticalPosition;
        const mightTrack = page.getByTestId('betrayal-current-trait-track-might');
        await expect(mightTrack).toHaveAttribute('data-trait-preview-mode', 'heal');
        await expect(mightTrack).toHaveAttribute('data-trait-preview-step-count', String(expectedMightSteps));
        await expect(mightTrack).toHaveAttribute(
            'data-trait-preview-target-position',
            String(targetExplorer.traitTracks.might.startPosition),
        );
        const speedTrack = page.getByTestId('betrayal-current-trait-track-speed');
        await expect(speedTrack).toHaveAttribute('data-trait-preview-mode', 'heal');
        await expect(speedTrack).toHaveAttribute('data-trait-preview-step-count', '0');

        await saveScreenshot(page, HEAL_PREVIEW_SCREENSHOT);

        assertNoFatalFrontendErrors([{ label: 'betrayal-trait-outcome-heal', diagnostics }]);
    });
});
