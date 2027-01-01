import { openBetrayalOnlineRoom } from './betrayalOnlineEntry';
// e2e-harness-boundary: representative-state
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import {
  assertNoFatalFrontendErrors,
  attachPageDiagnostics,
} from "../helpers/common";
import {
  type BetrayalCore,
  type BetrayalDiscoverySummary,
  type BetrayalRecentRollState,
  type BetrayalTraitKey,
  type BetrayalUseEffectSeed,
} from "../../src/games/betrayal/game";
import { canSmashMagicCamera } from "../../src/games/betrayal/hauntSpecialActionReadModel";
import { BETRAYAL_COMMANDS } from "../../src/games/betrayal/commands";
import { BETRAYAL_DISCOVERY_POOLS } from "../../src/games/betrayal/scenarioConfig";
import {
  DESKTOP_REFERENCE_VIEWPORT,
  MOBILE_LANDSCAPE_REFERENCE_VIEWPORT,
} from "../../src/shared/referenceViewports";
import {
  acknowledgePendingCardResolutions,
  applyBetrayalCommand,
  createHelpingHandsHauntCore,
  createFirstScenarioHauntCore,
  createBetrayalScriptedRandom,
} from "../../src/games/betrayal/testing/firstScenarioTestUtils";
import { createPendingDamageAllocation } from '../../src/games/betrayal/damageResolutionModel';
import {
  clickBetrayalSceneFigure,
  createMagicCameraHauntRuntimeCore,
  createRuntimeCore as createBaseRuntimeCore,
  initBetrayalContext,
  injectCore as injectRawCore,
  readVisibleNonSrText,
  saveScreenshot,
  setHarnessRandomQueue,
  expectVisiblePhysicalDiceBox,
  expectPhysicalDiceSeparated,
  expectPhysicalDiceStableAfterSettled,
  waitForPhysicalDiceSettled,
  waitForBetrayalPageReady,
  warmBetrayalFrontend,
} from "./betrayalTestHelpers";
import { createBetrayalDynamicEvidenceRecorder } from "./betrayalDynamicEvidence";
import { verifyMirrorOnlinePrivacy } from "./mirrorOnlinePrivacy";
import { verifyMirrorMonsterTieAndAttack } from "./mirrorMonsterCoverage";
import { createMirrorCurseRepresentativeCore, prepareMirrorCurseState, verifyMirrorCurse } from "./mirrorCurseCoverage";
import { prepareMirrorDefeatState, verifyMirrorDefeat } from "./mirrorDefeatCoverage";
import { verifyMirrorEventRoom } from "./mirrorEventRoomCoverage";

// 使用 injectCore / 固定牌序 / 骰值的用例是代表态消费链，
// 即使先走真实角色选择，也不证明事件自然抽取或完整自然黄金链。
const EVIDENCE_DIR = "evidence/山屋惊魂-事件牌页面承接E2E";
const ARMOR_EVIDENCE_DIR = "evidence/山屋惊魂-盔甲物理减伤完整链路";
const RADIO_EVIDENCE_DIR = "evidence/山屋惊魂-头戴耳机精神减伤完整链路";
const FLASHLIGHT_EVIDENCE_DIR = "evidence/山屋惊魂-手电筒事件检定加骰完整链路";
const LANTERN_EVIDENCE_DIR = "evidence/山屋惊魂-灯笼事件检定加骰完整链路";
const MAGIC_CAMERA_EVIDENCE_DIR =
  "evidence/山屋惊魂-魔法相机知识检定替代完整链路";
const MAGIC_CAMERA_HAUNT_OWNER_EVIDENCE_DIR =
  "evidence/山屋惊魂-魔法相机作祟归属完整链路";
const OMEN_BOOK_EVIDENCE_DIR = "evidence/山屋惊魂-书本非战斗检定替代完整链路";
const DUST_HAUNT_EVIDENCE_DIR = "evidence/山屋惊魂-灰尘作祟完整链路";
const CARD_CONFIRMATION_EVIDENCE_DIR =
  "evidence/山屋惊魂-物品预兆全员确认与飞行动画";
const DYNAMIC_EVIDENCE_DIR =
  `${EVIDENCE_DIR}/外星几何-动态流畅性证据`;

type EventChoiceCase = {
  title: string;
  screenshotSlug: string;
  buildCore: () => BetrayalCore;
  actions: string[];
  expectedTexts: string[];
  expectedVisibleTestIds?: string[];
  expectedRecentRollBeforeChoice?: string[];
  expectNoRecentRollBeforeChoice?: boolean;
  expectedRecentRollAfterChoice?: string[];
  expectDamageRollAfterChoice?: boolean;
  actionRandomQueue?: number[];
};

type BetrayalStateReaderWindow = Window & {
  __BG_TEST_HARNESS__?: {
    state?: {
      get?: () => { core: BetrayalCore };
    };
  };
};

function eventByName(name: string) {
  const event = BETRAYAL_DISCOVERY_POOLS.events.find(
    (candidate) => candidate.name === name,
  );
  if (!event) {
    throw new Error(`未找到山屋事件：${name}`);
  }
  return event;
}

type RollingScreencast = {
  latestBefore: (timestampMs: number) => Buffer | null;
  frames: () => Array<{ data: Buffer; capturedAtMs: number }>;
  stop: () => Promise<void>;
};

async function startRollingScreencast(page: Page): Promise<RollingScreencast> {
  const session = await page.context().newCDPSession(page);
  const frames: Array<{ data: Buffer; capturedAtMs: number }> = [];
  let stopped = false;
  session.on("Page.screencastFrame", (event: { data: string; sessionId: number }) => {
    if (stopped) return;
    frames.push({
      data: Buffer.from(event.data, "base64"),
      capturedAtMs: Date.now(),
    });
    if (frames.length > 120) frames.shift();
    void session
      .send("Page.screencastFrameAck", { sessionId: event.sessionId })
      .catch(() => undefined);
  });
  await session.send("Page.startScreencast", {
    format: "png",
    everyNthFrame: 1,
    maxWidth: 1920,
    maxHeight: 1080,
  });
  return {
    latestBefore: (timestampMs) => {
      for (let index = frames.length - 1; index >= 0; index -= 1) {
        const frame = frames[index];
        if (frame && frame.capturedAtMs <= timestampMs) return frame.data;
      }
      return null;
    },
    frames: () => frames.map((frame) => ({ ...frame })),
    stop: async () => {
      stopped = true;
      await session.send("Page.stopScreencast").catch(() => undefined);
      await session.detach().catch(() => undefined);
    },
  };
}

async function waitForVisibleRollingDiceFrame(
  page: Page,
  rollPanel: Locator,
  label: string,
  screenshotPath: string,
  isActionStarted: () => boolean,
  settledScreenshotPath?: string,
): Promise<{
  screenshot: Buffer;
  settledScreenshot?: Buffer;
  frames: Array<{ data: Buffer; capturedAtMs: number }>;
  state: {
    motion: string | null;
    resultStage: boolean;
    total: boolean;
    outcome: boolean;
    discoveryContinueVisible: boolean;
    rollContinueVisible: boolean;
  };
  settledState?: {
    motion: string | null;
    resultStage: boolean;
    total: boolean;
    outcome: boolean;
    discoveryContinueVisible: boolean;
    rollContinueVisible: boolean;
  };
}> {
  const screencastPromise = startRollingScreencast(page);
  let capturedScreenshot: Buffer | null = null;
  let capturedState: {
    motion: string | null;
    resultStage: boolean;
    total: boolean;
    outcome: boolean;
    discoveryContinueVisible: boolean;
    rollContinueVisible: boolean;
  } | null = null;
  try {
    const screencast = await screencastPromise;
    await expect
      .poll(
      async () => {
        if (!isActionStarted()) return "pending";
        if ((await rollPanel.count()) === 0) return "missing";
        try {
          const state = await rollPanel.evaluate((panel) => {
            const group = panel.querySelector<HTMLElement>(
              '[data-testid="betrayal-house-dice-3d-group"]',
            );
            const source = panel.querySelector<HTMLElement>(
              '[data-testid="betrayal-house-dice-physics-source"]',
            );
            if (!group || !source) {
              return {
                key: "missing",
                motion: null,
                resultStage: false,
                total: false,
                outcome: false,
                discoveryContinueVisible: false,
                rollContinueVisible: false,
              };
            }
            const motionType = source.getAttribute("data-dice-motion-type") ?? "";
            const engineReady = source.getAttribute("data-dice-engine-ready") === "true";
            const canvas = panel.querySelector<HTMLCanvasElement>("canvas");
            const canvasRect = canvas?.getBoundingClientRect();
            const canvasVisible = Boolean(
              canvas &&
                canvasRect &&
                canvasRect.width >= 160 &&
                canvasRect.height >= 120 &&
                canvas.dataset.skinsReady === "true",
            );
            const motion = group.getAttribute("data-dice-physics-motion");
            const isVisible = (selector: string) => {
              const element = panel.querySelector<HTMLElement>(selector);
              if (!element || element.getClientRects().length === 0) return false;
              const style = window.getComputedStyle(element);
              return style.display !== "none" && style.visibility !== "hidden";
            };
            const resultStage = isVisible('[data-testid="betrayal-recent-roll-result-stage"]');
            const total = isVisible('[data-testid="betrayal-recent-roll-total"]');
            const outcome = isVisible('[data-testid="betrayal-recent-roll-outcome"]');
            const discoveryContinueVisible = (() => {
              const element = document.querySelector<HTMLElement>(
                '[data-testid="betrayal-discovery-continue"]',
              );
              return Boolean(element && element.getClientRects().length > 0);
            })();
            const rollContinueVisible = (() => {
              const element = document.querySelector<HTMLElement>(
                '[data-testid="betrayal-roll-continue"]',
              );
              return Boolean(element && element.getClientRects().length > 0);
            })();
            return {
              key:
                !engineReady || !canvasVisible
                  ? "pending"
                  : motion === "rolling" &&
                      (motionType === "roll" || canvas?.dataset.diceVisualSettled === "false") &&
                      !resultStage &&
                      !total &&
                      !outcome &&
                      !discoveryContinueVisible &&
                      !rollContinueVisible
                    ? "roll:rolling:true"
                    : "pending",
              motion,
              resultStage,
              total,
              outcome,
              discoveryContinueVisible,
              rollContinueVisible,
            };
          });
          if (state.key === "roll:rolling:true" && !capturedScreenshot) {
            capturedState = {
              motion: state.motion,
              resultStage: state.resultStage,
              total: state.total,
              outcome: state.outcome,
              discoveryContinueVisible: state.discoveryContinueVisible,
              rollContinueVisible: state.rollContinueVisible,
            };
            const rollingFrame = screencast.latestBefore(Date.now());
            if (rollingFrame) {
              capturedScreenshot = /\.png$/i.test(screenshotPath)
                ? await sharp(rollingFrame).png().toBuffer()
                : await sharp(rollingFrame)
                    .jpeg({ quality: 90 })
                    .toBuffer();
              mkdirSync(dirname(screenshotPath), { recursive: true });
              writeFileSync(screenshotPath, capturedScreenshot);
            } else {
              capturedScreenshot = await saveScreenshot(page, screenshotPath, {
                waitMs: 0,
                prepare: false,
              });
            }
          }
          return state.key;
        } catch {
          return "missing";
        }
      },
      {
        timeout: 30000,
        intervals: [5, 10, 20, 40, 80, 160],
        message: label + " 必须先进入滚动中且物理骰子已可见，再采集滚动帧。",
      },
      )
      .toBe("roll:rolling:true");
    if (!capturedScreenshot || !capturedState) {
      throw new Error(`${label} 未能在 rolling 状态采集截图。`);
    }
    let settledScreenshot: Buffer | undefined;
    let settledState:
      | {
          motion: string | null;
          resultStage: boolean;
          total: boolean;
          outcome: boolean;
          discoveryContinueVisible: boolean;
          rollContinueVisible: boolean;
        }
      | undefined;
    if (settledScreenshotPath) {
      await expect
        .poll(
          async () => {
            if ((await rollPanel.count()) === 0) return "missing";
            try {
              const state = await rollPanel.evaluate((panel) => {
                const group = panel.querySelector<HTMLElement>(
                  '[data-testid="betrayal-house-dice-3d-group"]',
                );
                const source = panel.querySelector<HTMLElement>(
                  '[data-testid="betrayal-house-dice-physics-source"]',
                );
                const canvas = panel.querySelector<HTMLCanvasElement>("canvas");
                const canvasRect = canvas?.getBoundingClientRect();
                const canvasVisible = Boolean(
                  canvas &&
                    canvasRect &&
                    canvasRect.width >= 160 &&
                    canvasRect.height >= 120 &&
                    canvas.dataset.skinsReady === "true",
                );
                if (!group || !source) {
                  return {
                    key: "missing",
                    motion: null,
                    resultStage: false,
                    total: false,
                    outcome: false,
                    discoveryContinueVisible: false,
                    rollContinueVisible: false,
                  };
                }
                const motion = group.getAttribute("data-dice-physics-motion");
                const settled = source.getAttribute("data-dice-settled") === "true";
                const resultStage = Boolean(
                  panel.querySelector('[data-testid="betrayal-recent-roll-result-stage"]'),
                );
                const total = Boolean(
                  panel.querySelector('[data-testid="betrayal-recent-roll-total"]'),
                );
                const outcome = Boolean(
                  panel.querySelector('[data-testid="betrayal-recent-roll-outcome"]'),
                );
                const discoveryContinueVisible = (() => {
                  const element = document.querySelector<HTMLElement>(
                    '[data-testid="betrayal-discovery-continue"]',
                  );
                  return Boolean(element && element.getClientRects().length > 0);
                })();
                const rollContinueVisible = (() => {
                  const element = document.querySelector<HTMLElement>(
                    '[data-testid="betrayal-roll-continue"]',
                  );
                  return Boolean(element && element.getClientRects().length > 0);
                })();
                return {
                  key:
                    settled &&
                    canvasVisible &&
                    motion === "settled" &&
                    resultStage &&
                    total
                      ? "roll:settled:true"
                      : "pending",
                  motion,
                  resultStage,
                  total,
                  outcome,
                  discoveryContinueVisible,
                  rollContinueVisible,
                };
              });
              if (state.key === "roll:settled:true" && !settledScreenshot) {
                settledState = {
                  motion: state.motion,
                  resultStage: state.resultStage,
                  total: state.total,
                  outcome: state.outcome,
                  discoveryContinueVisible: state.discoveryContinueVisible,
                  rollContinueVisible: state.rollContinueVisible,
                };
                const settledFrame = screencast.latestBefore(Date.now());
                if (settledFrame) {
                  settledScreenshot = /\.png$/i.test(settledScreenshotPath)
                    ? await sharp(settledFrame).png().toBuffer()
                    : await sharp(settledFrame)
                        .jpeg({ quality: 90 })
                        .toBuffer();
                  mkdirSync(dirname(settledScreenshotPath), { recursive: true });
                  writeFileSync(settledScreenshotPath, settledScreenshot);
                } else {
                  settledScreenshot = await saveScreenshot(page, settledScreenshotPath, {
                    waitMs: 0,
                    prepare: false,
                  });
                }
              }
              return state.key;
            } catch {
              return "missing";
            }
          },
          {
            timeout: 30000,
            intervals: [5, 10, 20, 40, 80, 160],
            message: label + " 必须在自动推进前采集含稳定骰面的停稳结果帧。",
          },
        )
        .toBe("roll:settled:true");
      if (!settledScreenshot || !settledState) {
        throw new Error(`${label} 未能在自动推进前采集停稳截图。`);
      }
    }
    return {
      screenshot: capturedScreenshot,
      settledScreenshot,
      frames: screencast.frames(),
      state: capturedState,
      settledState,
    };
  } finally {
    const screencast = await screencastPromise.catch(() => null);
    await screencast?.stop();
  }
}

function saveItemRollingFrameSequence(
  itemName: string,
  frames: Array<{ data: Buffer; capturedAtMs: number }>,
): string | null {
  if (process.env.BETRAYAL_SAVE_ITEM_VIDEO_FRAMES !== "1" || frames.length < 2) {
    return null;
  }
  const runId = `${Date.now()}-${itemName}`;
  const frameDir = `artifacts/betrayal-item-roll-frames-current/${runId}`;
  mkdirSync(frameDir, { recursive: true });
  const metadata = frames.map((frame, index) => {
    const fileName = `${String(index).padStart(4, "0")}.png`;
    writeFileSync(`${frameDir}/${fileName}`, frame.data);
    return { fileName, capturedAtMs: frame.capturedAtMs };
  });
  writeFileSync(
    `${frameDir}/frames.json`,
    JSON.stringify({ itemName, frames: metadata }, null, 2),
    "utf8",
  );
  return frameDir;
}
function cloneGroundRoomTemplate(
  room: BetrayalCore["roomDiscoveryOrderByFloor"]["ground"][number],
): BetrayalCore["roomDiscoveryOrderByFloor"]["ground"][number] {
  return {
    ...room,
    tags: [...room.tags],
    doorways: [...room.doorways],
  };
}

function pinGroundNorthToEventRoom(core: BetrayalCore, visualId = "kitchen") {
  const roomTemplate = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.ground.find(
    (room) => room.visualId === visualId,
  );
  if (!roomTemplate || roomTemplate.discoverySymbol !== "event") {
    throw new Error(`山屋 E2E 夹具缺少一层事件房：${visualId}`);
  }

  const orderedGroundRooms = [
    cloneGroundRoomTemplate(roomTemplate),
    ...core.roomDiscoveryOrderByFloor.ground
      .filter((room) => room.visualId !== visualId)
      .map(cloneGroundRoomTemplate),
  ];
  core.roomDiscoveryOrderByFloor = {
    ...core.roomDiscoveryOrderByFloor,
    ground: orderedGroundRooms,
  };
  core.roomDiscoveryDeck = [
    ...orderedGroundRooms.map((room) => ({
      floor: "ground" as const,
      room: cloneGroundRoomTemplate(room),
    })),
    ...core.roomDiscoveryOrderByFloor.upper.map((room) => ({
      floor: "upper" as const,
      room: {
        ...room,
        tags: [...room.tags],
        doorways: [...room.doorways],
      },
    })),
    ...core.roomDiscoveryOrderByFloor.basement.map((room) => ({
      floor: "basement" as const,
      room: {
        ...room,
        tags: [...room.tags],
        doorways: [...room.doorways],
      },
    })),
  ];
}

function branchEffect(eventName: string, min: number): BetrayalUseEffectSeed {
  const event = eventByName(eventName);
  const branch = event.roll?.branches.find(
    (candidate) => candidate.min === min,
  );
  if (!branch) {
    throw new Error(`未找到山屋事件分支：${eventName} min=${min}`);
  }
  return branch.effect;
}

function allPassEffect(eventName: string): BetrayalUseEffectSeed {
  const event = eventByName(eventName);
  if (event.effect?.mode !== "allTraitChecks") {
    throw new Error(`山屋事件不是四属性检定：${eventName}`);
  }
  return event.effect.allPassEffect;
}

function createPendingChoiceCore(
  sourceTitle: string,
  effect: BetrayalUseEffectSeed,
  options: {
    id: string;
    acceptLabel?: string;
    declineLabel?: string;
    roomId?: string;
    traits?: Partial<Record<BetrayalTraitKey, number>>;
    possessionItems?: { id: string; name: string; kind: "item" }[];
  },
) {
  const core = createRuntimeCore();
  core.currentExplorer = {
    ...core.currentExplorer,
    roomId: options.roomId ?? core.currentExplorer.roomId,
    traits: {
      ...core.currentExplorer.traits,
      ...options.traits,
    },
    inventory: [],
  };
  core.activeRoomId = core.currentExplorer.roomId;
  core.currentExplorerTraits = { ...core.currentExplorer.traits };
  core.currentExplorerInventory = [];
  if (options.possessionItems) {
    core.possessionOrderByKind.item = [...options.possessionItems];
  }
  core.pendingEventChoice = {
    id: options.id,
    playerId: "0",
    sourceTitle,
    acceptLabel: options.acceptLabel,
    declineLabel: options.declineLabel,
    effect,
  };
  return core;
}

function createExploredEventChoiceCore(
  eventName: string,
  options?: {
    traits?: Partial<Record<BetrayalTraitKey, number>>;
    rollDice?: number[];
  },
) {
  const event = eventByName(eventName);
  let core = createRuntimeCore();
  core.drawOrder = ["event"];
  core.eventOrder = [event];
  core.deckCounts.event = core.eventOrder.length;
  pinGroundNorthToEventRoom(core);
  core.currentExplorer = {
    ...core.currentExplorer,
    traits: {
      ...core.currentExplorer.traits,
      ...options?.traits,
    },
    inventory: [],
  };
  core.currentExplorerTraits = { ...core.currentExplorer.traits };
  core.currentExplorerInventory = [];
  core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.MOVE_TO_ROOM, "0", {
    roomId: "hallway",
  });
  core = options?.rollDice
    ? applyBetrayalCommand(
        core,
        BETRAYAL_COMMANDS.EXPLORE_ROOM,
        "0",
        { roomId: "ground-north" },
        100,
        createBetrayalScriptedRandom(...options.rollDice),
      )
    : applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, "0", {
        roomId: "ground-north",
      });
  if (core.pendingEventChoice?.sourceTitle !== eventName) {
    throw new Error(`未能生成事件待选态：${eventName}`);
  }
  return core;
}

function eventEffect(eventName: string): BetrayalUseEffectSeed {
  const effect = eventByName(eventName).effect;
  if (!effect) {
    throw new Error(`山屋事件没有直接效果：${eventName}`);
  }
  return effect;
}

async function readCurrentCore(page: Page): Promise<BetrayalCore> {
  return page.evaluate(() => {
    const snapshot = (
      window as BetrayalStateReaderWindow
    ).__BG_TEST_HARNESS__?.state?.get?.();
    if (!snapshot) {
      throw new Error("山屋 E2E 无法读取当前核心状态");
    }
    return snapshot.core;
  });
}

async function finalizePendingEventRollForAllPlayers(
  page: Page,
  message = "事件骰确认后必须进入正式事件结果",
  finalRollRandomQueue: number[] = [],
) {
  const pending = await page.evaluate(() => {
    const snapshot = (
      window as BetrayalStateReaderWindow
    ).__BG_TEST_HARNESS__?.state?.get?.();
    const resolution = snapshot?.core?.pendingEventRollResolution;
    if (!resolution) return null;
    return {
      requiredPlayerIds: resolution.requiredPlayerIds ?? snapshot?.core?.playerIds ?? [],
      acknowledgedPlayerIds: resolution.acknowledgedPlayerIds ?? [],
    };
  });
  if (!pending) throw new Error("事件骰没有待确认状态，不能进入二次伤害骰流程");

  const viewerPlayerId = new URL(page.url(), "http://local.test").searchParams.get("playerID") ?? "0";
  const requiredPlayerIds = pending.requiredPlayerIds.filter(
    (playerId) => !pending.acknowledgedPlayerIds.includes(playerId),
  );
  if (requiredPlayerIds.some((playerId) => playerId !== viewerPlayerId)) {
    throw new Error(
      `${message}：待确认玩家 ${requiredPlayerIds.join(",")} 不属于当前真实页面 ${viewerPlayerId}；未同步未结算状态，也未代点其它玩家。`,
    );
  }
  if (finalRollRandomQueue.length > 0) {
    await setHarnessRandomQueue(page, finalRollRandomQueue);
  }
  const visibleRollPanel = page
    .locator('[data-testid="betrayal-recent-roll-panel"]:visible')
    .last();
  await expect(
    visibleRollPanel,
    `${viewerPlayerId}页面必须先显示真实事件骰工作台，再允许玩家确认`,
  ).toBeVisible();
  await waitForPhysicalDiceSettled(visibleRollPanel);
  const confirmButton = page.getByTestId("betrayal-discovery-continue");
  await expect(confirmButton, `${viewerPlayerId}必须从自己的页面确认事件骰`).toBeVisible();
  await expect(confirmButton).toBeEnabled();
  await expect(confirmButton).toContainText(/确认/);
  await confirmButton.click();
  await expect
    .poll(async () => (await readCurrentCore(page)).pendingEventRollResolution ?? null, { message })
    .toBeNull();
}

async function resolveVisibleDamageAllocation(
  page: Page,
  traits: BetrayalTraitKey[],
  screenshotPath?: string,
) {
  const allocationPanel = page.getByTestId("betrayal-damage-allocation-panel");
  await expect(allocationPanel).toBeVisible();
  const selectedCounts = new Map<BetrayalTraitKey, number>();
  for (const trait of traits) {
    const traitCard = page.getByTestId(
      `betrayal-damage-allocation-trait-${trait}`,
    );
    const increaseButton = page.getByTestId(
      `betrayal-damage-allocation-trait-${trait}-increase`,
    );
    await expect(traitCard).toBeEnabled();
    await expect(increaseButton).toBeEnabled();
    await increaseButton.click();
    const nextCount = (selectedCounts.get(trait) ?? 0) + 1;
    selectedCounts.set(trait, nextCount);
    await expect(traitCard).toHaveAttribute(
      "data-damage-selected-count",
      String(nextCount),
    );
    await expect(traitCard).toHaveAttribute(
      "data-trait-preview-step-count",
      String(nextCount),
    );
    await expect(
      page.getByTestId(`betrayal-damage-allocation-trait-${trait}-selected-count`),
    ).toHaveText(String(nextCount));
    const previewPositions = await traitCard.evaluate((element) => ({
      current: Number(element.getAttribute("data-trait-preview-current-position")),
      target: Number(element.getAttribute("data-trait-preview-target-position")),
    }));
    expect(previewPositions.target).toBeLessThan(previewPositions.current);
    await expect(traitCard).not.toContainText(/承担\s*\d+\s*点|×\d|[+-]\s*\d+\s*步|[+-]\s*\d+\s*steps/i);
  }
  await expect(page.getByTestId("betrayal-damage-allocation-traits")).not.toContainText(
    /承担\s*\d+\s*点|×\d|[+-]\s*\d+\s*步|[+-]\s*\d+\s*steps/i,
  );
  await expect(
    page.getByTestId("betrayal-damage-allocation-confirm"),
  ).toBeEnabled();
  if (screenshotPath) {
    await saveScreenshot(page, screenshotPath);
  }
  await page.getByTestId("betrayal-damage-allocation-confirm").click();
  await expect(page.getByTestId("betrayal-damage-allocation-panel")).toHaveCount(0);
}

async function acknowledgeVisibleEventDamageRoll(page: Page, message: string) {
  await expect(page.getByTestId("betrayal-damage-allocation-panel")).toHaveCount(0);
  const confirmButton = page.getByTestId("betrayal-roll-continue");
  await expect(confirmButton).toBeVisible();
  await expect(confirmButton).toContainText(/确认/);
  await confirmButton.click();
  await expect
    .poll(async () => (await readCurrentCore(page)).recentRoll ?? null, {
      message,
    })
    .toBeNull();
}

function buildVisibleTraitTrack(
  trait: BetrayalTraitKey,
  value: number,
): BetrayalCore["currentExplorer"]["traitTracks"][BetrayalTraitKey] {
  const values = [1, 2, 3, 4, 5];
  const position = values.indexOf(value);
  if (position < 0) {
    throw new Error(`山屋 E2E 属性轨不支持 ${trait}=${value}`);
  }
  return {
    trackId: `event-choice-e2e-${trait}`,
    values,
    position,
    startPosition: position,
    criticalPosition: 0,
    skullPosition: -1,
    maxPosition: values.length - 1,
  };
}

function setCurrentExplorerVisibleTrait(
  core: BetrayalCore,
  trait: BetrayalTraitKey,
  value: number,
): void {
  core.currentExplorer.traitTracks = {
    ...core.currentExplorer.traitTracks,
    [trait]: buildVisibleTraitTrack(trait, value),
  };
  core.currentExplorer.traits = {
    ...core.currentExplorer.traits,
    [trait]: value,
  };
  core.currentExplorerTraits = { ...core.currentExplorer.traits };
}

function findE2eExplorer(
  core: BetrayalCore,
  playerId: string,
): BetrayalCore["currentExplorer"] {
  const explorer = [core.currentExplorer, ...core.otherExplorers].find(
    (candidate) => candidate.playerId === playerId,
  );
  if (!explorer) {
    throw new Error(`山屋 E2E 无法找到玩家 ${playerId} 的探险者`);
  }
  return explorer;
}

function traitTrackPosition(
  core: BetrayalCore,
  playerId: string,
  trait: BetrayalTraitKey,
): number {
  return findE2eExplorer(core, playerId).traitTracks[trait].position;
}

function physicalTraitTotal(core: BetrayalCore, playerId: string): number {
  const explorer = findE2eExplorer(core, playerId);
  return explorer.traits.might + explorer.traits.speed;
}

function mentalTraitTotal(core: BetrayalCore, playerId: string): number {
  const explorer = findE2eExplorer(core, playerId);
  return explorer.traits.knowledge + explorer.traits.sanity;
}

async function dismissDiscoveryPanel(page: Page) {
  const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
  const viewerPlayerId = new URL(page.url(), "http://local.test").searchParams.get("playerID") ?? "0";
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (!(await discoveryPanel.isVisible().catch(() => false))) {
      return;
    }
    const coreBeforeClick = await readCurrentCore(page);
    const pendingCard = coreBeforeClick.pendingCardResolutionQueue?.[0];
    const pendingRoll = coreBeforeClick.pendingEventRollResolution;
    const pendingResolution = pendingCard ?? pendingRoll;
    if (pendingResolution) {
      const requiredPlayerIds = pendingResolution.requiredPlayerIds?.length
        ? pendingResolution.requiredPlayerIds
        : [pendingResolution.playerId];
      const acknowledgedPlayerIds = new Set(pendingResolution.acknowledgedPlayerIds ?? []);
      const unacknowledgedPlayerIds = requiredPlayerIds.filter(
        (playerId) => !acknowledgedPlayerIds.has(playerId),
      );
      if (unacknowledgedPlayerIds.some((playerId) => playerId !== viewerPlayerId)) {
        throw new Error(
          `发现牌需要其它玩家确认：${unacknowledgedPlayerIds.join(",")}；当前页面只能由玩家 ${viewerPlayerId} 完成自己的确认。`,
        );
      }
    }
    const continueButton = page.getByTestId("betrayal-discovery-continue");
    await expect(
      continueButton,
      "发现牌浮层必须提供当前玩家可点击的继续/确认按钮。",
    ).toBeVisible();
    await expect(continueButton).toBeEnabled();
    await continueButton.click();
    await expect
      .poll(
        async () => {
          const core = await readCurrentCore(page);
          return JSON.stringify({
            card: core.pendingCardResolutionQueue?.map((item) => ({
              id: item.id,
              acknowledgedPlayerIds: item.acknowledgedPlayerIds,
            })) ?? [],
            roll: core.pendingEventRollResolution
              ? {
                  rollId: core.pendingEventRollResolution.rollId,
                  acknowledgedPlayerIds: core.pendingEventRollResolution.acknowledgedPlayerIds,
                }
              : null,
            visible: await discoveryPanel.isVisible().catch(() => false),
          });
        },
        { message: "玩家真实点击后发现确认状态或可见窗口必须推进" },
      )
      .not.toBe(JSON.stringify({
        card: coreBeforeClick.pendingCardResolutionQueue?.map((item) => ({
          id: item.id,
          acknowledgedPlayerIds: item.acknowledgedPlayerIds,
        })) ?? [],
        roll: coreBeforeClick.pendingEventRollResolution
          ? {
              rollId: coreBeforeClick.pendingEventRollResolution.rollId,
              acknowledgedPlayerIds: coreBeforeClick.pendingEventRollResolution.acknowledgedPlayerIds,
            }
          : null,
        visible: true,
      }));
  }
  await expect(discoveryPanel, "最多 12 次玩家确认后发现牌应收口").toBeHidden();
}

function createRuntimeCore(): BetrayalCore {
  const core = createBaseRuntimeCore();
  core.seatControllers = Object.fromEntries(
    core.playerIds.map((playerId, index) => [
      playerId,
      index === 0
        ? { type: "human" as const }
        : { type: "local-ai" as const, minimumActionDelayMs: 0 },
    ]),
  );
  return core;
}

async function confirmGroundNorthRoomPlacement(page: Page) {
  await expect(page.getByTestId("betrayal-room-ground-north")).toHaveAccessibleName(
    /未探索.*一层.*可探索/,
    { timeout: 15000 },
  );
  await expect(page.getByTestId("betrayal-room-explore-target-ground-north")).toBeVisible({
    timeout: 15000,
  });
  await page.getByTestId("betrayal-room-ground-north").click();
  const placementPanel = page.getByTestId("betrayal-room-placement-panel");
  await expect(placementPanel).toBeVisible({ timeout: 30000 });
  const confirmButton = page.getByTestId("betrayal-room-placement-confirm");
  await expect(confirmButton).toBeEnabled();
  await confirmButton.click();
  await expect(placementPanel).toBeHidden({ timeout: 30000 });
}

async function injectLatestDiscoverySync(
  page: Page,
  sourceCore: BetrayalCore,
  discovery: BetrayalDiscoverySummary,
  ownerPlayerId: string,
  syncId: string,
  recentRoll: BetrayalRecentRollState | null = null,
) {
  const nextCore: BetrayalCore = {
    ...sourceCore,
    latestDiscovery: { ...discovery },
    latestDiscoveryOwnerPlayerId: ownerPlayerId,
    recentRoll: recentRoll
      ? {
          ...recentRoll,
          dice: [...recentRoll.dice],
          consumedRabbitFootCardIds: [...recentRoll.consumedRabbitFootCardIds],
          branchThresholds: recentRoll.branchThresholds?.map((branch) => ({
            ...branch,
            effect: { ...branch.effect },
          })),
        }
      : null,
    activityLog: [
      {
        id: `queued-discovery-${syncId}`,
        text: `玩家 ${ownerPlayerId} 触发 ${discovery.title}`,
        tone: discovery.tone,
      },
      ...sourceCore.activityLog,
    ],
  };
  await injectCore(page, nextCore);
  return nextCore;
}

async function expectQueuedDiscoveryReadable(
  page: Page,
  title: string,
  detailText: string,
  label: string,
) {
  const visibleRollPanel = page.locator(
    '[data-testid="betrayal-recent-roll-panel"]:visible',
  ).last();
  if (await visibleRollPanel.count()) {
    await waitForPhysicalDiceSettled(visibleRollPanel);
  }
  const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
  await expect(discoveryPanel, `${label}发现牌浮层必须可见`).toBeVisible();
  await expect(discoveryPanel, `${label}必须显示正确发现牌`).toHaveAttribute(
    "aria-label",
    `事件牌 ${title}`,
  );
  await expect(
    page.getByTestId("betrayal-discovery-detail"),
    `${label}发现牌详情必须可读`,
  ).toContainText(detailText);
  await expect(
    page.getByTestId("betrayal-discovery-continue"),
    `${label}必须提供明确关闭入口`,
  ).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1200);
  await expect(
    discoveryPanel,
    `${label}不能因为同步/计时只出现一瞬间`,
  ).toHaveAttribute("aria-label", `事件牌 ${title}`);
}

async function expectQueuedDiscoveryRoll(
  page: Page,
  options: {
    label: string;
    sourceTitle: string;
    rollLabel: string;
    totalText: string;
    diceValues: string;
    rabbitFootTargetsVisible?: boolean;
  },
) {
  const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
  const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
  await expect(discoveryPanel, `${options.label}发现牌必须标明投掷来源`).toHaveAttribute(
    "aria-label",
    `事件牌 ${options.sourceTitle}`,
  );
  await expect(rollPanel, `${options.label}投掷结果必须同屏可见`).toBeVisible();
  await waitForPhysicalDiceSettled(rollPanel);
  const settledCore = await readCurrentCore(page);
  expect(
    settledCore.recentRoll?.sourceTitle,
    `${options.label}运行态投掷来源必须对应当前展示牌`,
  ).toBe(options.sourceTitle);
  await expect(rollPanel, `${options.label}检定类型必须正确`).toContainText(
    options.rollLabel,
  );
  await expect(
    rollPanel,
    `${options.label}总点数必须保持自己的快照`,
  ).toContainText(options.totalText);
  await expect(
    rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    `${options.label}骰子明细不能被后续同步覆盖`,
  ).toHaveAttribute("data-dice-rule-values", options.diceValues);
  await expect(
    page.getByTestId("betrayal-rabbit-foot-dice"),
    `${options.label}不能在不可修改的历史/对方投掷上露出兔脚改骰目标`,
  ).toHaveCount(options.rabbitFootTargetsVisible ? 1 : 0);
}

async function settleVisibleDiscoveryRollIfPresent(page: Page) {
  const rollPanel = page.locator(
    '[data-testid="betrayal-recent-roll-panel"]:visible',
  ).last();
  if (await rollPanel.count()) {
    await waitForPhysicalDiceSettled(rollPanel);
  }
}

async function expectHauntGoalCardAndScenarioBook(
  page: Page,
  options: {
    cardNumber: number;
    title: string;
    goalTexts: string[];
    primaryActionText?: string;
    actionHintTexts?: string[];
    actionScreenshotPath?: string;
    bookTexts: string[];
    firstProgressText: string;
    nextBookTexts?: string[];
    screenshotPath: string;
  },
) {
  const goalCard = page.getByTestId("betrayal-haunt-goal-card");
  await expect(
    goalCard,
    "作祟牌桌不得重复显示第二张作祟目标卡",
  ).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-haunt-goal-open-book"),
    "牌桌上只能保留一个剧本书入口",
  ).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-haunt-command-banner"),
    "作祟开始后不得再出现常驻作祟指挥横幅",
  ).toHaveCount(0);
  await expect(page.getByTestId("betrayal-haunt-command-title")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-haunt-command-next")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-haunt-command-cue")).toHaveCount(0);

  const scenarioReaderDialog = page.getByTestId(
    "betrayal-scenario-reader-dialog",
  );
  await expect(
    scenarioReaderDialog,
    "稳定作祟牌桌不应重复弹出剧本书；重开剧本应由牌桌短入口承接",
  ).toHaveCount(0);
  const openScenarioButton = page.getByTestId("betrayal-open-scenario");
  await expect(
    openScenarioButton,
    "作祟牌桌必须保留可手动查阅剧本书的入口",
  ).toBeVisible();
  await openScenarioButton.click();
  await expect(scenarioReaderDialog).toBeVisible();
  await expect(scenarioReaderDialog).toContainText(`剧本${options.cardNumber}`);
  await expect(scenarioReaderDialog).toContainText(options.title);
  await expect(page.getByTestId("betrayal-reference-overlay")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-reference-toggle")).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-scenario-reader-header-progress"),
  ).toHaveText(options.firstProgressText);
  await expect(
    page.getByTestId("betrayal-scenario-reader-footer-progress"),
  ).toHaveText(options.firstProgressText);
  const scenarioBook = page.getByTestId("betrayal-scenario-book");
  await expect(scenarioBook).toBeVisible();
  const scenarioPage = page.getByTestId("betrayal-scenario-objective-page");
  for (const text of options.bookTexts) {
    await expect(scenarioPage).toContainText(text);
  }
  if (options.nextBookTexts?.length) {
    await page.getByTestId("betrayal-scenario-reader-next-zone").click();
    const turningSheet = page.getByTestId(
      "betrayal-scenario-book-turning-sheet",
    );
    await expect(turningSheet).toBeVisible();
    await expect(
      page.getByTestId("betrayal-scenario-reader-header-progress"),
    ).toHaveText("2/2");
    await expect(
      page.getByTestId("betrayal-scenario-reader-footer-progress"),
    ).toHaveText("2/2");
    for (const text of options.nextBookTexts) {
      await expect(scenarioPage).toContainText(text);
    }
    await expect(turningSheet).toHaveCount(0, { timeout: 5000 });
  } else {
    await expect(
      page.getByTestId("betrayal-scenario-reader-next-zone"),
      "当前身份可见的剧本末页不得出现可用翻页入口",
    ).toBeDisabled();
  }
  await saveScreenshot(page, options.screenshotPath);
  await page.getByTestId("betrayal-scenario-reader-close").click();
  await expect(scenarioReaderDialog).toBeHidden();
  await expect(page.getByTestId("betrayal-board")).toBeVisible();
  await expect(
    page.getByTestId("betrayal-haunt-command-banner"),
    "关闭剧本书回到牌桌后仍不得出现常驻作祟横幅",
  ).toHaveCount(0);
  const primaryAction = page.getByTestId("betrayal-action-use");
  await expect(primaryAction).toBeVisible();
  if (options.primaryActionText) {
    await expect(primaryAction).not.toHaveAttribute(
      "data-haunt-primary-action-mode",
      "unavailable",
    );
    await expect(primaryAction).toContainText(options.primaryActionText);
  }
  const primaryBox = await primaryAction.boundingBox();
  expect(primaryBox, "作祟主动作必须保留真实底部按钮尺寸").not.toBeNull();
  if (primaryBox) {
    expect(primaryBox.height, "作祟主按钮必须满足触控尺寸").toBeGreaterThan(44);
  }
  for (const text of options.goalTexts) {
    await expect(page.getByTestId("betrayal-board")).toContainText(text);
  }
  for (const text of options.actionHintTexts ?? []) {
    await expect(page.getByTestId("betrayal-action-cue")).toContainText(text);
  }
  if (options.actionScreenshotPath) {
    await saveScreenshot(page, options.actionScreenshotPath);
  }
}

async function expectMobileHauntScenarioBook(
  page: Page,
  options: {
    headerText: string;
    firstPageTexts: string[];
    firstProgressText: string;
    lastPageTexts?: string[];
    firstScreenshotPath: string;
    lastScreenshotPath?: string;
    closedScreenshotPath: string;
  },
) {
  await page.setViewportSize(MOBILE_LANDSCAPE_REFERENCE_VIEWPORT);
  await expect(
    page.getByTestId("betrayal-desktop-layout"),
  ).toBeVisible();
  await page.getByTestId("betrayal-open-scenario").click();

  const dialog = page.getByTestId("betrayal-scenario-reader-dialog");
  const book = dialog.getByTestId("betrayal-scenario-book");
  const closeButton = dialog.getByTestId("betrayal-scenario-reader-close");
  const previousButton = dialog.getByTestId(
    "betrayal-scenario-reader-prev-zone",
  );
  const nextButton = dialog.getByTestId("betrayal-scenario-reader-next-zone");
  await expect(dialog).toBeVisible();
  await expect(book).toBeVisible();
  await expect(dialog).toContainText(options.headerText);
  await expect(
    dialog.getByTestId("betrayal-scenario-reader-header-progress"),
  ).toHaveText(options.firstProgressText);
  await expect(
    dialog.getByTestId("betrayal-scenario-reader-footer-progress"),
  ).toHaveText(options.firstProgressText);
  await expect(previousButton).toBeDisabled();
  if (options.lastPageTexts) {
    await expect(nextButton).toBeEnabled();
  } else {
    await expect(nextButton).toBeDisabled();
  }

  for (const [label, target] of [
    ["关闭剧本", closeButton],
    ["上一页", previousButton],
    ["下一页", nextButton],
  ] as const) {
    const box = await target.boundingBox();
    expect(box, `${label}必须有真实触控热区`).not.toBeNull();
    expect(
      box?.width ?? 0,
      `${label}触控宽度不能小于44px`,
    ).toBeGreaterThanOrEqual(44);
    expect(
      box?.height ?? 0,
      `${label}触控高度不能小于44px`,
    ).toBeGreaterThanOrEqual(44);
  }

  const leaveButton = page.getByRole("button", { name: "离开", exact: true });
  if (await leaveButton.isVisible()) {
    const leaveBox = await leaveButton.boundingBox();
    expect(leaveBox, "全局离开按钮必须有真实布局尺寸").not.toBeNull();
    if (leaveBox) {
      const coveredByScenarioReader = await page.evaluate(
        ({ x, y }) =>
          Boolean(
            document
              .elementFromPoint(x, y)
              ?.closest('[data-testid="betrayal-scenario-reader-dialog"]'),
          ),
        {
          x: leaveBox.x + leaveBox.width / 2,
          y: leaveBox.y + leaveBox.height / 2,
        },
      );
      expect(
        coveredByScenarioReader,
        "打开剧本时，全局离开按钮不能盖住书页或翻页按钮",
      ).toBe(true);
    }
  }

  for (const text of options.firstPageTexts) {
    await expect(book).toContainText(text);
  }
  const expectVisiblePagesFit = async (label: string) => {
    const pageScrollers = book.locator(".custom-scrollbar");
    const visiblePages = book.locator(
      'section[data-testid^="betrayal-scenario-book-page-"]:not([data-testid*="blank"])',
    );
    const visiblePageCount = await visiblePages.count();
    expect(
      visiblePageCount,
      `${label}至少要显示一页正文`,
    ).toBeGreaterThan(0);
    await expect(
      pageScrollers,
      `${label}每个可见正文页都必须有滚动容器`,
    ).toHaveCount(visiblePageCount);
    const overflow = await pageScrollers.evaluateAll((elements) =>
      elements.map((element) => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
      })),
    );
    for (const [index, size] of overflow.entries()) {
      expect(
        size.scrollHeight,
        `${label}第${index + 1}页正文不能被隐藏滚动裁切`,
      ).toBeLessThanOrEqual(size.clientHeight + 2);
    }
  };
  await expectVisiblePagesFit("剧本首页");
  await saveScreenshot(page, options.firstScreenshotPath);

  if (options.lastPageTexts && options.lastScreenshotPath) {
    await nextButton.click();
    const turningSheet = dialog.getByTestId(
      "betrayal-scenario-book-turning-sheet",
    );
    await expect(turningSheet).toBeVisible();
    await expect(
      dialog.getByTestId("betrayal-scenario-reader-header-progress"),
    ).toHaveText("2/2");
    await expect(
      dialog.getByTestId("betrayal-scenario-reader-footer-progress"),
    ).toHaveText("2/2");
    for (const text of options.lastPageTexts) {
      await expect(book).toContainText(text);
    }
    await expect(turningSheet).toHaveCount(0, { timeout: 5000 });
    await expectVisiblePagesFit("剧本末页");
    await expect(nextButton).toBeDisabled();
    await saveScreenshot(page, options.lastScreenshotPath);
  } else {
    for (const text of options.firstPageTexts) {
      await expect(book).toContainText(text);
    }
    await expectVisiblePagesFit("剧本唯一页");
  }

  await closeButton.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("betrayal-board")).toBeVisible();
  await saveScreenshot(page, options.closedScreenshotPath);
}

async function expectDiscoveryResultKeepsTableChrome(page: Page, label: string) {
  await expect(
    page.getByTestId("betrayal-action-rail"),
    `${label}PC 事件结算态必须保留桌面行动栏，不能把周边 UI 整体隐藏`,
  ).toBeVisible();
  await expect(
    page.getByTestId("betrayal-status-rail"),
    `${label}PC 事件结算态必须保留右侧牌堆/弃牌状态栏`,
  ).toBeVisible();
  await expect(
    page.getByTestId("betrayal-phase-chip"),
    `${label}PC 事件结算态必须保留阶段 chip`,
  ).toBeVisible();
  const metrics = await page.evaluate(() => {
    const rectOf = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`missing ${selector}`);
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      content: rectOf('[data-testid="betrayal-discovery-panel-content"]'),
      actionRail: rectOf('[data-testid="betrayal-action-rail"]'),
      statusRail: rectOf('[data-testid="betrayal-status-rail"]'),
      phaseChip: rectOf('[data-testid="betrayal-phase-chip"]'),
    };
  });
  expect(
    metrics.statusRail.right,
    `${label}PC 右侧状态栏必须在视口内`,
  ).toBeLessThanOrEqual(metrics.viewport.width + 1);
  expect(
    metrics.content.right,
    `${label}PC 事件结算层必须给右侧状态栏让位`,
  ).toBeLessThanOrEqual(metrics.statusRail.left - 2);
  expect(
    metrics.content.bottom,
    `${label}PC 事件结算层必须避开底部行动栏`,
  ).toBeLessThanOrEqual(metrics.actionRail.top + 4);
  expect(
    metrics.phaseChip.bottom,
    `${label}PC 阶段 chip 必须保留在事件结算层上方`,
  ).toBeLessThanOrEqual(metrics.content.top + 4);
}

async function expectDiscoveryContinueAtPanelBottom(page: Page) {
  await expect(
    page.getByTestId("betrayal-discovery-panel-main"),
    "发现结果主内容必须先挂载",
  ).toBeVisible({ timeout: 30000 });
  await expect(
    page.getByTestId("betrayal-discovery-continue"),
    "发现结果必须先挂载返回牌桌按钮",
  ).toBeVisible({ timeout: 30000 });
  await expect(
    page.getByTestId("betrayal-discovery-panel-content"),
    "发现结果内容容器必须先挂载",
  ).toBeVisible({ timeout: 30000 });
  const metrics = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-panel-main"]',
    );
    const button = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-continue"]',
    );
    const content = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-panel-content"]',
    );
    if (!main || !button || !content) {
      throw new Error("发现结果面板缺少主内容、返回牌桌按钮或内容容器");
    }
    const rectsOf = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          };
        })
        .filter((rect) => rect.width > 40 && rect.height > 40);
    const mainRect = main.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const card = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-card-front-atlas"]',
    );
    const cardRect = card?.getBoundingClientRect() ?? null;
    const hit = document.elementFromPoint(
      buttonRect.left + buttonRect.width / 2,
      buttonRect.top + buttonRect.height / 2,
    );
    return {
      actionPosition: button.dataset.discoveryActionPosition,
      actionSurface: button.dataset.discoveryActionSurface,
      mainTop: Math.round(mainRect.top),
      mainBottom: Math.round(mainRect.bottom),
      mainCenterX: Math.round(mainRect.left + mainRect.width / 2),
      mainCenterY: Math.round(mainRect.top + mainRect.height / 2),
      buttonTop: Math.round(buttonRect.top),
      buttonBottom: Math.round(buttonRect.bottom),
      buttonLeft: Math.round(buttonRect.left),
      buttonRight: Math.round(buttonRect.right),
      contentBottom: Math.round(contentRect.bottom),
      contentCenterX: Math.round(contentRect.left + contentRect.width / 2),
      buttonCenterX: Math.round(buttonRect.left + buttonRect.width / 2),
      buttonCenterY: Math.round(buttonRect.top + buttonRect.height / 2),
      card: cardRect
        ? {
            left: Math.round(cardRect.left),
            right: Math.round(cardRect.right),
            top: Math.round(cardRect.top),
            bottom: Math.round(cardRect.bottom),
            centerX: Math.round(cardRect.left + cardRect.width / 2),
          }
        : null,
      buttonHitTestId:
        hit?.closest<HTMLElement>("button")?.dataset.testid ??
        (hit as HTMLElement | null)?.dataset?.testid ??
        "",
      roomShells: rectsOf('[data-testid^="betrayal-room-shell-"]'),
    };
  });
  const overlapArea = (
    a: {
      left: number;
      right: number;
      top: number;
      bottom: number;
    },
    b: {
      left: number;
      right: number;
      top: number;
      bottom: number;
    },
  ) => {
    const width = Math.max(
      0,
      Math.min(a.right, b.right) - Math.max(a.left, b.left),
    );
    const height = Math.max(
      0,
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    );
    return width * height;
  };
  expect(
    metrics.actionPosition,
    "无投骰发现牌确认按钮必须在卡牌外的底部动作区，不能塞进正式卡面",
  ).toBe("bottom");
  expect(metrics.buttonTop).toBeGreaterThanOrEqual(metrics.mainBottom - 1);
  expect(
    metrics.actionSurface,
    "底部确认必须是卡外独立动作坞，不能退回透明贴房间牌",
  ).toBe("card-external-dock");
  expect(metrics.contentBottom - metrics.buttonBottom).toBeLessThanOrEqual(2);
  expect(metrics.card, "确认按钮外置检查必须读到正式事件牌").not.toBeNull();
  expect(
    metrics.buttonTop,
    "确认按钮必须低于正式事件牌，不能压在卡面文字或图像上",
  ).toBeGreaterThanOrEqual(metrics.card!.bottom + 6);
  expect(
    Math.abs(metrics.buttonCenterX - metrics.contentCenterX),
    "返回牌桌按钮必须居中贴在发现面板底部动作区",
  ).toBeLessThanOrEqual(2);
  expect(
    metrics.buttonHitTestId,
    "确认按钮中心点必须真实命中按钮本体，不能被其它浮层盖住",
  ).toBe("betrayal-discovery-continue");
  const buttonRect = {
    left: metrics.buttonLeft,
    right: metrics.buttonRight,
    top: metrics.buttonTop,
    bottom: metrics.buttonBottom,
  };
  expect(
    overlapArea(buttonRect, metrics.card!),
    "确认按钮不得与正式事件牌卡面重叠",
  ).toBe(0);
  const buttonOverlappedRooms = metrics.roomShells.filter(
    (room) => overlapArea(buttonRect, room) > 0,
  );
  expect(
    buttonOverlappedRooms,
    "确认/返回按钮不得贴在或压住房间牌",
  ).toEqual([]);
}

async function expectEffectOnlyDiscoveryContinue(page: Page, label: string) {
  const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
  await expect(discoveryPanel, `${label}发现结果面板必须可见`).toBeVisible();
  const continueButton = page.getByTestId("betrayal-discovery-continue");
  await expect(continueButton, `${label}必须有返回牌桌按钮`).toBeVisible();
  await expect(continueButton, `${label}返回牌桌按钮必须可点击`).toBeEnabled();
  const metrics = await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-continue"]',
    );
    const content = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-panel-content"]',
    );
    if (!button || !content) {
      throw new Error("效果结果面板缺少内容容器或返回牌桌按钮");
    }
    const buttonRect = button.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const hit = document.elementFromPoint(
      buttonRect.left + buttonRect.width / 2,
      buttonRect.top + buttonRect.height / 2,
    );
    return {
      actionPosition: button.dataset.discoveryActionPosition,
      actionSurface: button.dataset.discoveryActionSurface,
      buttonWidth: buttonRect.width,
      buttonTop: buttonRect.top,
      buttonBottom: buttonRect.bottom,
      contentTop: contentRect.top,
      contentBottom: contentRect.bottom,
      buttonHitTestId:
        hit?.closest<HTMLElement>("button")?.dataset.testid ??
        (hit as HTMLElement | null)?.dataset?.testid ??
        "",
    };
  });
  expect(metrics.actionPosition, `${label}返回牌桌按钮必须在底部动作区`).toBe(
    "bottom",
  );
  expect(metrics.actionSurface, `${label}返回牌桌按钮必须在卡外动作坞`).toBe(
    "card-external-dock",
  );
  expect(metrics.buttonWidth, `${label}返回牌桌按钮宽度不足`).toBeGreaterThanOrEqual(
    176,
  );
  expect(metrics.buttonBottom, `${label}按钮必须位于结果容器底部`).toBeLessThanOrEqual(
    metrics.contentBottom + 2,
  );
  expect(metrics.buttonTop, `${label}按钮不能跑到结果容器顶部之外`).toBeGreaterThanOrEqual(
    metrics.contentTop,
  );
  expect(metrics.buttonHitTestId, `${label}按钮中心点必须命中按钮本体`).toBe(
    "betrayal-discovery-continue",
  );
}

async function expectDiscoveryResolutionLedgerTraceOnly(
  discoveryPanel: Locator,
  label: string,
) {
  const resolutionLedger = discoveryPanel.getByTestId(
    "betrayal-discovery-resolution-steps",
  );
  await expect(
    resolutionLedger,
    `${label}确认队列只能作为隐藏追踪，不能可见复写结果正文`,
  ).toBeHidden();
  await expect(resolutionLedger).toHaveAttribute("aria-hidden", "true");
  await expect(resolutionLedger).toHaveAttribute(
    "data-ui-role",
    "nonvisual-resolution-ledger",
  );
}

async function expectEventChoiceKeepsTurnBlocked(page: Page, label: string) {
  const core = await readCurrentCore(page);
  expect(core.currentPlayer, `${label}当前行动者仍应是发现玩家`).toBe("0");
  expect(core.currentExplorer.playerId, `${label}当前探索者仍应是 0 号`).toBe(
    "0",
  );
  expect(
    core.pendingEventChoice?.playerId,
    `${label}事件必须仍归 0 号处理`,
  ).toBe("0");
  await expect(
    page.getByTestId("betrayal-action-rail"),
    `${label}事件待选态应保留 PC 同构行动栏，不应把其它桌面 UI 整体隐藏`,
  ).toBeVisible();
}

async function expectDiscoveryResultKeepsTurnBlocked(
  page: Page,
  label: string,
  options: { effectOnly?: boolean } = {},
) {
  const core = await readCurrentCore(page);
  expect(core.currentPlayer, `${label}当前行动者不能提前切到下一位`).toBe("0");
  expect(
    core.currentExplorer.playerId,
    `${label}当前探索者仍应是发现玩家`,
  ).toBe("0");
  expect(core.turnEndedByDiscovery, `${label}发现后只能进入结束回合等待`).toBe(
    true,
  );
  expect(core.recommendedAction, `${label}推荐动作必须是结束回合`).toBe(
    "endTurn",
  );
  await expectDiscoveryResultKeepsTableChrome(page, label);
  if (options.effectOnly) {
    await expectEffectOnlyDiscoveryContinue(page, label);
  } else {
    await expectDiscoveryContinueAtPanelBottom(page);
  }
}

async function expectMobileDiceBoxStable(rollPanel: Locator, label: string) {
  const diceGroup = rollPanel.getByTestId("betrayal-house-dice-3d-group");
  const before = await diceGroup.boundingBox();
  await rollPanel.page().waitForTimeout(600);
  const after = await diceGroup.boundingBox();
  if (!before || !after) {
    throw new Error(`${label}无法读取骰子盒尺寸`);
  }
  const canvas = rollPanel.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const canvasSize = await canvas.evaluate((node) => ({
    width: node.clientWidth,
    height: node.clientHeight,
  }));
  expect(canvasSize.height, `${label}骰子画布逻辑高度不足`).toBeGreaterThanOrEqual(
    120,
  );
  expect(after.height, `${label}骰子盒不能变成小块`).toBeGreaterThanOrEqual(
    64,
  );
  expect(
    Math.abs(after.height - before.height),
    `${label}骰子盒高度不能持续变小`,
  ).toBeLessThanOrEqual(8);
  expect(
    Math.abs(after.width - before.width),
    `${label}骰子盒宽度不能持续变小`,
  ).toBeLessThanOrEqual(8);
}

async function expectMobilePrimaryMapFocus(page: Page, label: string) {
  const core = await readCurrentCore(page);
  const activeRoom = page.getByTestId(
    `betrayal-room-shell-${core.currentExplorer.roomId}`,
  );
  await expect(activeRoom).toBeVisible();
  await expect
    .poll(
      async () => {
        const box = await activeRoom.boundingBox();
        if (!box) return "missing-room";
        const viewport = page.viewportSize();
        if (!viewport) return "missing-viewport";
        const canvasTransform = await page
          .getByTestId("betrayal-room-canvas")
          .evaluate((element) => getComputedStyle(element).transform);
        const roomGridBox = await page
          .getByTestId("betrayal-room-grid")
          .boundingBox();
        const roomCanvasBox = await page
          .getByTestId("betrayal-room-canvas")
          .boundingBox();
        const layoutMetrics = await page.evaluate(() => {
          const inspect = (selector: string) => {
            const element = document.querySelector<HTMLElement>(selector);
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              top: rect.top,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height,
              cssHeight: style.height,
              cssMinHeight: style.minHeight,
              cssMaxHeight: style.maxHeight,
            };
          };
          return {
            visualViewportHeight: window.visualViewport?.height ?? null,
            board: inspect('[data-testid="betrayal-board"]'),
            layout: inspect('[data-testid="betrayal-desktop-layout"]'),
            roomGrid: inspect('[data-testid="betrayal-room-grid"]'),
            shell: inspect(".mobile-board-shell"),
          };
        });
        const fits =
          box.width >= 96 * Math.min(
            (layoutMetrics.shell?.width ?? viewport.width) / 1920,
            (layoutMetrics.shell?.height ?? viewport.height) / 1080,
          ) &&
          box.height >= 96 * Math.min(
            (layoutMetrics.shell?.width ?? viewport.width) / 1920,
            (layoutMetrics.shell?.height ?? viewport.height) / 1080,
          ) &&
          box.x >= (layoutMetrics.shell?.left ?? 0) + 4 &&
          box.x + box.width <=
            (layoutMetrics.shell?.right ?? viewport.width) - 4 &&
          box.y >= (layoutMetrics.shell?.top ?? 0) + 4 &&
          box.y + box.height <=
            (layoutMetrics.shell?.bottom ?? viewport.height) - 52 * Math.min(
              (layoutMetrics.shell?.width ?? viewport.width) / 1920,
              (layoutMetrics.shell?.height ?? viewport.height) / 1080,
            );
        return fits
          ? "ok"
          : JSON.stringify({
              currentExplorerRoomId: core.currentExplorer.roomId,
              box,
              viewport,
              canvasTransform,
              roomGridBox,
              roomCanvasBox,
              layoutMetrics,
            });
      },
      {
        message: `${label}当前房间必须以可读尺寸完整聚焦在行动栏上方`,
        timeout: 5000,
      },
    )
    .toBe("ok");
}

async function expectMobileEventChoiceLayout(page: Page, label: string) {
  const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
  const eventChoiceBackdrop = page.getByTestId(
    "betrayal-event-choice-backdrop",
  );
  const rollPanel = page.getByTestId("betrayal-recent-roll-panel");
  const mobileActionRail = page.getByTestId("betrayal-action-rail");
  const mobileStatusHud = page.getByTestId("betrayal-left-status-rail");
  const mobilePhaseChip = page.getByTestId("betrayal-phase-chip");
  const mobileRightStatusRail = page.getByTestId("betrayal-status-rail");
  await expect(page.locator("html")).toHaveAttribute(
    "data-mobile-layout-preset",
    "board-shell",
  );
  await expect(eventChoiceBackdrop).toHaveAttribute(
    "data-scene-visibility",
    "interactive-map",
  );
  await expect(
    mobileActionRail,
    `${label}事件待选态必须保留移动端行动栏，不能把其它 UI 整体隐藏`,
  ).toBeVisible();
  await expect(
    mobileStatusHud,
    `${label}事件待选态必须保留 PC 左侧探索者信息承载，不能换成文字 HUD`,
  ).toBeVisible();
  await expect(
    mobileStatusHud.getByTestId("betrayal-current-traits"),
    `${label}移动端必须复用 PC 当前探索者属性面板`,
  ).toBeVisible();
  await expect(
    mobileStatusHud.getByTestId("betrayal-current-ability"),
    `${label}移动端不能丢失 PC 探索者能力信息`,
  ).toBeVisible();
  await expect(
    mobileStatusHud.locator('[data-testid^="betrayal-current-trait-row-"]'),
    `${label}移动端必须用 PC 属性条承接四项属性，而不是另写文字摘要`,
  ).toHaveCount(4);
  await expect(
    mobileStatusHud.locator(
      '[data-testid="betrayal-observed-explorer-panel"][data-player-id]',
    ),
    `${label}移动端必须保留 PC 探索者人物面板，而不是把左上面板改成地图 token`,
  ).toBeVisible();
  await expect(
    mobilePhaseChip,
    `${label}移动端必须保留 PC 同源阶段 chip，而不是无声隐藏阶段 UI`,
  ).toBeVisible();
  await expect(
    mobileRightStatusRail,
    `${label}移动端必须保留 PC 右侧牌堆/弃牌/参考入口状态栏，不能只保留弹窗本体`,
  ).toBeVisible();
  await expect(
    mobileRightStatusRail.locator("#betrayal-decks-section"),
    `${label}移动端右侧状态栏必须继续显示 PC 同源牌堆/弃牌区`,
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        eventChoicePanel
          .getByTestId("betrayal-event-choice-card-front-atlas")
          .locator("img")
          .evaluate((img) => {
            const image = img as HTMLImageElement;
            const style = window.getComputedStyle(image);
            return {
              complete: image.complete,
              naturalWidth: image.naturalWidth,
              naturalHeight: image.naturalHeight,
              opacity: Number(style.opacity),
              currentSrc: image.getAttribute("data-debug-current-src"),
              renderedSrc: image.getAttribute("data-debug-rendered-src"),
              objectUrl: image.getAttribute("data-debug-object-url"),
              localFetch: image.getAttribute("data-debug-local-fetch"),
              browserCurrentSrc: image.currentSrc,
              browserSrc: image.src,
            };
          })
          .catch(() => null),
      {
        message: `${label}事件牌截图前必须等真实牌图渲染，不能用灰色占位图收口`,
        timeout: 30000,
      },
    )
    .toEqual(
      expect.objectContaining({
        complete: true,
        naturalWidth: expect.any(Number),
        naturalHeight: expect.any(Number),
        opacity: 1,
      }),
    );
  const eventCardImageMetrics = await eventChoicePanel
    .getByTestId("betrayal-event-choice-card-front-atlas")
    .locator("img")
    .evaluate((img) => {
      const image = img as HTMLImageElement;
      return {
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      };
    });
  expect(
    eventCardImageMetrics.naturalWidth,
    `${label}事件牌图片必须有真实宽度，不能是未加载占位`,
  ).toBeGreaterThan(0);
  expect(
    eventCardImageMetrics.naturalHeight,
    `${label}事件牌图片必须有真实高度，不能是未加载占位`,
  ).toBeGreaterThan(0);
  await expect(rollPanel).toHaveAttribute(
    "data-roll-panel-style",
    "open-table-transparent",
  );
  await expect(
    rollPanel.getByTestId("betrayal-recent-roll-result-stage"),
  ).toHaveAttribute("data-result-layout", "split-primary-total");
  await expect(
    rollPanel.getByTestId("betrayal-recent-roll-result-stage"),
  ).toHaveAttribute("data-result-surface", "open-transparent");
  await expect(rollPanel.getByTestId("betrayal-recent-roll-stage-surface")).toHaveCount(0);
  await expect(rollPanel.getByTestId("betrayal-recent-roll-breakdown")).toContainText("骰面合计");
  await expect(rollPanel.getByTestId("betrayal-recent-roll-breakdown")).toContainText("加值");
  await expect(
    rollPanel.getByTestId("betrayal-recent-roll-outcome"),
  ).toBeVisible();

  const metrics = await page.evaluate(() => {
    const rectOf = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`missing ${selector}`);
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        centerX: rect.left + rect.width / 2,
        centerY: rect.top + rect.height / 2,
      };
    };
    const rectsOf = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).map(
        (element) => {
          const rect = element.getBoundingClientRect();
          return {
            testId: element.dataset.testid ?? "",
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          };
        },
      );
    const rectOrNull = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return null;
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const diceGroup = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-event-choice-panel"] [data-testid="betrayal-house-dice-3d-group"]',
    );
    const diceCanvas = diceGroup?.querySelector<HTMLCanvasElement>("canvas") ?? null;
    const diceCanvasTestId = diceCanvas?.dataset.testid;
    type DiceSnapshot = {
      canvas?: { clientWidth?: number; clientHeight?: number } | null;
      dice?: Array<{
        layout?: {
          x: number;
          y: number;
          width: number;
          height: number;
          visualWidth?: number;
          visualHeight?: number;
        } | null;
      }>;
    };
    const diceDebugRegistry = (
      window as typeof window & {
        __diceBoxThreeDebug?: Record<
          string,
          () => DiceSnapshot | null
        >;
      }
    ).__diceBoxThreeDebug;
    const diceSnapshotReader = diceCanvasTestId
      ? diceDebugRegistry?.[diceCanvasTestId]
      : undefined;
    const diceSnapshot = diceSnapshotReader?.() ?? null;
    const diceCanvasRect = diceCanvas?.getBoundingClientRect() ?? null;
    const diceCanvasScaleX =
      diceCanvasRect && diceSnapshot?.canvas?.clientWidth
        ? diceCanvasRect.width / diceSnapshot.canvas.clientWidth
        : 1;
    const diceCanvasScaleY =
      diceCanvasRect && diceSnapshot?.canvas?.clientHeight
        ? diceCanvasRect.height / diceSnapshot.canvas.clientHeight
        : 1;
    const renderedDiceBounds = (diceSnapshot?.dice ?? [])
      .map((die) => die.layout)
      .filter(
        (layout): layout is NonNullable<typeof layout> => Boolean(layout),
      )
      .map((layout) => {
        const visualWidth = layout.visualWidth ?? layout.width;
        const visualHeight = layout.visualHeight ?? layout.height;
        const centerX =
          (diceCanvasRect?.left ?? 0) + layout.x * diceCanvasScaleX;
        const centerY =
          (diceCanvasRect?.top ?? 0) + layout.y * diceCanvasScaleY;
        return {
          left: centerX - (visualWidth * diceCanvasScaleX) / 2,
          right: centerX + (visualWidth * diceCanvasScaleX) / 2,
          top: centerY - (visualHeight * diceCanvasScaleY) / 2,
          bottom: centerY + (visualHeight * diceCanvasScaleY) / 2,
        };
      });
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      shell: rectOf(".mobile-board-shell"),
      backdrop: rectOf('[data-testid="betrayal-event-choice-backdrop"]'),
      backdropColor: getComputedStyle(
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-event-choice-backdrop"]',
        )!,
      ).backgroundColor,
      panel: rectOf('[data-testid="betrayal-event-choice-panel"]'),
      panelBackgroundColor: getComputedStyle(
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-event-choice-panel"]',
        )!,
      ).backgroundColor,
      rollBackgroundColor: getComputedStyle(
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-recent-roll-panel"]',
        )!,
      ).backgroundColor,
      resultStageBackgroundColor: getComputedStyle(
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-recent-roll-result-stage"]',
        )!,
      ).backgroundColor,
      card: rectOf('[data-testid="betrayal-event-choice-card-front-atlas"]'),
      roll: rectOf('[data-testid="betrayal-recent-roll-panel"]'),
      diceGroup: rectOf(
        '[data-testid="betrayal-event-choice-panel"] [data-testid="betrayal-house-dice-3d-group"]',
      ),
      renderedDiceBounds,
      resultStage: rectOf(
        '[data-testid="betrayal-event-choice-panel"] [data-testid="betrayal-recent-roll-result-stage"]',
      ),
      confirm: rectOrNull('[data-testid="betrayal-event-choice-confirm"]'),
      phaseChip: rectOf('[data-testid="betrayal-phase-chip"]'),
      mobileActionRail: rectOf('[data-testid="betrayal-action-rail"]'),
      mobileActionControls: rectsOf(
        '[data-testid="betrayal-action-rail"] button',
      ),
      mobileStatusHud: rectOf(
        '[data-testid="betrayal-left-status-rail"]',
      ),
      mobileStatusTraitsPanel: rectOf(
        '[data-testid="betrayal-left-status-rail"] [data-testid="betrayal-current-traits"]',
      ),
      mobileStatusTraits: rectsOf(
        '[data-testid="betrayal-left-status-rail"] [data-testid^="betrayal-current-trait-row-"]',
      ),
      mobileRightStatusRail: rectOf('[data-testid="betrayal-status-rail"]'),
      mobileRightDeckSection: rectOf("#betrayal-decks-section"),
      traitChoiceHitTargets: rectsOf(
        'button[data-testid^="betrayal-event-choice-trait-"]',
      ).map((rect) => {
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(
          centerX,
          centerY,
        ) as HTMLElement | null;
        const hitButton = hit?.closest<HTMLElement>(
          'button[data-testid^="betrayal-event-choice-trait-"]',
        );
        const stack = document
          .elementsFromPoint(centerX, centerY)
          .slice(0, 8)
          .map((element) => {
            const htmlElement = element as HTMLElement;
            const style = getComputedStyle(htmlElement);
            return {
              tagName: htmlElement.tagName,
              testId: htmlElement.dataset.testid ?? "",
              ariaLabel: htmlElement.getAttribute("aria-label") ?? "",
              role: htmlElement.getAttribute("role") ?? "",
              className:
                typeof htmlElement.className === "string"
                  ? htmlElement.className.slice(0, 180)
                  : "",
              pointerEvents: style.pointerEvents,
              zIndex: style.zIndex,
              overflow: style.overflow,
            };
          });
        return {
          testId: rect.testId,
          hitTestId: hitButton?.dataset.testid ?? hit?.dataset.testid ?? "",
          hitTagName: hit?.tagName ?? "",
          centerX,
          centerY,
          stack,
        };
      }),
      traitChoices: rectsOf(
        'button[data-testid^="betrayal-event-choice-trait-"]',
      ),
    };
  });

  expect(metrics.viewport, `${label}必须在标准手机横屏视口验证`).toEqual(
    MOBILE_LANDSCAPE_REFERENCE_VIEWPORT,
  );
  const shellScale = Math.min(
    metrics.shell.width / 1920,
    metrics.shell.height / 1080,
  );
  expect(
    metrics.shell.width,
    `${label}固定画布必须有可见宽度`,
  ).toBeGreaterThan(0);
  expect(
    metrics.shell.height,
    `${label}固定画布必须有可见高度`,
  ).toBeGreaterThan(0);
  expect(
    metrics.shell.left,
    `${label}固定画布左边界必须位于视口内`,
  ).toBeGreaterThanOrEqual(-1);
  expect(
    metrics.shell.right,
    `${label}固定画布右边界必须位于视口内`,
  ).toBeLessThanOrEqual(metrics.viewport.width + 1);
  expect(
    metrics.shell.top,
    `${label}固定画布上边界必须位于视口内`,
  ).toBeGreaterThanOrEqual(-1);
  expect(
    metrics.shell.bottom,
    `${label}固定画布下边界必须位于视口内`,
  ).toBeLessThanOrEqual(metrics.viewport.height + 1);
  expect(
    metrics.shell.width / metrics.shell.height,
    `${label}固定画布必须保持 1920x1080 等比`,
  ).toBeCloseTo(1920 / 1080, 2);
  expect(
    metrics.backdrop.left,
    `${label}阻塞层左边界必须跟随固定画布`,
  ).toBeGreaterThanOrEqual(metrics.shell.left - 1);
  expect(
    metrics.backdrop.right,
    `${label}阻塞层右边界必须跟随固定画布`,
  ).toBeLessThanOrEqual(metrics.shell.right + 1);
  expect(
    metrics.backdrop.top,
    `${label}阻塞层上边界必须跟随固定画布`,
  ).toBeGreaterThanOrEqual(metrics.shell.top - 1);
  expect(
    metrics.backdrop.bottom,
    `${label}阻塞层下边界必须跟随固定画布`,
  ).toBeLessThanOrEqual(metrics.shell.bottom + 1);
  expect(
    metrics.backdropColor,
    `${label}移动端事件弹窗应沿用 PC 的开放桌面口径，不额外压暗地图`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.panelBackgroundColor,
    `${label}移动端事件选择面板不能再加专属黑底，必须和 PC 一样是开放桌面叠层`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.rollBackgroundColor,
    `${label}移动端事件投骰区不能靠黑底承接，必须保留透明物理骰盘`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.resultStageBackgroundColor,
    `${label}移动端投骰结果条不能再加黑底，必须保留透明开放叠层`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.panel.width,
    `${label}主选择层不能横向溢出固定画布`,
  ).toBeLessThanOrEqual(metrics.shell.width - 8 * shellScale);
  expect(
    metrics.panel.height,
    `${label}主选择层不能竖向盖满固定画布`,
  ).toBeLessThanOrEqual(metrics.shell.height - 72 * shellScale);
  expect(
    metrics.mobileActionRail.bottom,
    `${label}PC 同源行动栏必须留在固定画布内`,
  ).toBeLessThanOrEqual(metrics.shell.bottom + 1);
  expect(
    metrics.panel.bottom,
    `${label}事件弹窗必须避开底部行动栏，不能靠隐藏行动栏解决重叠`,
  ).toBeLessThanOrEqual(metrics.mobileActionRail.top + 4);
  expect(
    metrics.mobileStatusHud.left,
    `${label}PC 同源状态栏必须完整留在视口内`,
  ).toBeGreaterThanOrEqual(-1);
  expect(
    metrics.mobileStatusHud.top,
    `${label}PC 同源状态栏必须完整留在视口内`,
  ).toBeGreaterThanOrEqual(-1);
  expect(
    metrics.mobileStatusHud.right,
    `${label}PC 同源状态栏必须完整留在视口内`,
  ).toBeLessThanOrEqual(metrics.viewport.width + 1);
  expect(
    metrics.mobileStatusHud.bottom,
    `${label}PC 同源状态栏必须完整留在视口内`,
  ).toBeLessThanOrEqual(metrics.viewport.height + 1);
  expect(
    metrics.mobileStatusHud.right,
    `${label}移动端 PC 同源探索者面板必须给事件横排面板让位，不能盖住事件牌`,
  ).toBeLessThanOrEqual(metrics.panel.left - 6);
  expect(
    metrics.mobileStatusHud.bottom,
    `${label}移动端 PC 同源探索者面板不能压住底部行动栏`,
  ).toBeLessThanOrEqual(metrics.mobileActionRail.top + 4);
  expect(
    metrics.mobileRightStatusRail.right,
    `${label}PC 右侧状态栏必须完整留在视口内`,
  ).toBeLessThanOrEqual(metrics.viewport.width + 1);
  expect(
    metrics.mobileRightStatusRail.left,
    `${label}PC 右侧状态栏必须完整留在视口内`,
  ).toBeGreaterThanOrEqual(-1);
  expect(metrics.mobileActionControls.length).toBeGreaterThan(0);
  for (const actionControl of metrics.mobileActionControls) {
    const overlapWidth = Math.max(
      0,
      Math.min(actionControl.right, metrics.mobileRightStatusRail.right) -
        Math.max(actionControl.left, metrics.mobileRightStatusRail.left),
    );
    const overlapHeight = Math.max(
      0,
      Math.min(actionControl.bottom, metrics.mobileRightStatusRail.bottom) -
        Math.max(actionControl.top, metrics.mobileRightStatusRail.top),
    );
    expect(
      overlapWidth * overlapHeight,
      `${label}${actionControl.testId}不能被 PC 右侧状态栏盖住`,
    ).toBe(0);
  }
  expect(
    metrics.panel.right,
    `${label}事件弹窗必须给 PC 右侧牌堆/弃牌状态栏让位，不能靠隐藏右侧 UI 解决重叠`,
  ).toBeLessThanOrEqual(metrics.mobileRightStatusRail.left - 2);
  expect(
    metrics.mobileRightStatusRail.width,
    `${label}PC 右侧状态栏必须实际渲染`,
  ).toBeGreaterThan(0);
  expect(
    metrics.mobileRightDeckSection.height,
    `${label}右侧牌堆/弃牌区必须可见，不得只保留空壳`,
  ).toBeGreaterThan(20 * shellScale);
  expect(
    metrics.mobileStatusTraitsPanel.width,
    `${label}PC 同源属性面板必须实际渲染`,
  ).toBeGreaterThan(20 * shellScale);
  for (const statusTrait of metrics.mobileStatusTraits) {
    expect(
      statusTrait.width,
      `${label}${statusTrait.testId}必须是 PC 同源属性条，不得退回文字 HUD`,
    ).toBeGreaterThan(20 * shellScale);
    expect(
      statusTrait.height,
      `${label}${statusTrait.testId}必须可读，不得只放 sr-only`,
    ).toBeGreaterThan(7);
  }
  expect(
    metrics.phaseChip.top,
    `${label}移动端阶段 chip 必须留在视口内`,
  ).toBeGreaterThanOrEqual(0);
  expect(
    metrics.phaseChip.bottom,
    `${label}移动端阶段 chip 必须避开事件面板主阅读区`,
  ).toBeLessThanOrEqual(metrics.panel.top + 4);
  expect(
    metrics.card.width,
    `${label}事件牌必须实际渲染`,
  ).toBeGreaterThan(40 * shellScale);
  expect(
    metrics.roll.left,
    `${label}投骰区必须给事件牌让出左侧阅读区`,
  ).toBeGreaterThanOrEqual(metrics.card.right + 4);
  expect(
    metrics.roll.width,
    `${label}投骰区必须只承载骰盘和结果，不能挤掉两侧 PC 同源 UI`,
  ).toBeLessThanOrEqual(metrics.shell.width * 0.72);
  expect(metrics.renderedDiceBounds.length, `${label}必须读取每颗可见骰子的实际落点`).toBeGreaterThan(0);
  for (const [index, die] of metrics.renderedDiceBounds.entries()) {
    expect(
      die.left,
      `${label}第 ${index + 1} 颗物理骰必须位于事件牌右侧，不能压住卡面：${JSON.stringify({ die, card: metrics.card, roll: metrics.roll, actionRail: metrics.mobileActionRail })}`,
    ).toBeGreaterThanOrEqual(metrics.card.right + 1);
    expect(
      die.right,
      `${label}第 ${index + 1} 颗物理骰必须留在投骰结果区内`,
    ).toBeLessThanOrEqual(metrics.roll.right + 4);
    expect(
      die.bottom,
      `${label}第 ${index + 1} 颗物理骰必须避开底部行动栏`,
    ).toBeLessThanOrEqual(metrics.mobileActionRail.top + 4);
  }
  expect(
    metrics.resultStage.left,
    `${label}投骰结果必须收在投骰区内，不能和属性/确认列拆成另一套远端区域`,
  ).toBeGreaterThanOrEqual(metrics.roll.left - 4);
  expect(
    metrics.resultStage.right,
    `${label}投骰结果必须收在投骰区内，不能伸进属性/确认列或右侧状态栏`,
  ).toBeLessThanOrEqual(metrics.roll.right + 4);
  expect(
    metrics.resultStage.bottom,
    `${label}投骰结果必须停留在投骰区内，不能压到底部行动栏附近`,
  ).toBeLessThanOrEqual(metrics.roll.bottom + 4);
  expect(
    metrics.roll.height,
    `${label}投骰区不能成为全屏居中大块`,
  ).toBeLessThanOrEqual(metrics.shell.height * 0.78);
  if (metrics.confirm) {
    expect(
      metrics.confirm.width,
      `${label}确认/接受按钮触控宽度不足`,
    ).toBeGreaterThanOrEqual(120 * shellScale);
    expect(
      metrics.confirm.height,
      `${label}确认/接受按钮触控高度不足`,
    ).toBeGreaterThanOrEqual(44 * shellScale);
    expect(
      metrics.confirm.left,
      `${label}确认/接受按钮必须在投骰区右侧的同源选择列内，不能覆盖骰盘/结果`,
    ).toBeGreaterThanOrEqual(metrics.roll.right - 4);
    expect(
      metrics.confirm.right,
      `${label}确认/接受按钮不能漂到右侧 HUD 或底栏`,
    ).toBeLessThanOrEqual(metrics.panel.right + 4);
  }
  const traitChoices = [...metrics.traitChoices].sort(
    (a, b) => a.left - b.left,
  );
  if (traitChoices.length > 0) {
    expect(
      traitChoices[0].top,
      `${label}属性选择必须留在事件工作区内，不能压到阶段 chip 或地图顶部`,
    ).toBeGreaterThanOrEqual(metrics.panel.top - 4);
    expect(
      traitChoices[0].left,
      `${label}属性选择必须在投骰区右侧的同源选择列内，不能另起一套移动端布局`,
    ).toBeGreaterThanOrEqual(metrics.roll.right - 4);
  }
  for (const choice of traitChoices) {
    expect(
      choice.height,
      `${label}${choice.testId}触控高度不足`,
    ).toBeGreaterThanOrEqual(44 * shellScale);
  }
  for (const hitTarget of metrics.traitChoiceHitTargets) {
    expect(
      hitTarget.hitTestId,
      `${label}${hitTarget.testId}中心点必须真实命中属性按钮，不能被底层房间主视区截获：${JSON.stringify(
        hitTarget,
      )}`,
    ).toBe(hitTarget.testId);
  }
  if (traitChoices.length > 1) {
    const firstChoice = traitChoices[0];
    for (let index = 1; index < traitChoices.length; index += 1) {
      const previous = traitChoices[index - 1];
      const current = traitChoices[index];
      expect(
        Math.abs(current.top - firstChoice.top),
        `${label}属性选项应保持 PC 同构横排，不能改成手机竖排`,
      ).toBeLessThanOrEqual(8);
      expect(
        current.left,
        `${label}属性选项应从左到右横向展开`,
      ).toBeGreaterThan(previous.left);
      expect(
        current.left - previous.right,
        `${label}属性选项横向间距过大`,
      ).toBeLessThanOrEqual(24);
    }
  }
}

async function expectDesktopEventChoiceLayout(page: Page, label: string) {
  const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
  const eventChoiceBackdrop = page.getByTestId(
    "betrayal-event-choice-backdrop",
  );
  const rollPanel = page.getByTestId("betrayal-recent-roll-panel");
  await expect(
    page.getByTestId("betrayal-action-rail"),
    `${label}PC 事件待选态必须保留底部行动栏，不能把桌面 UI 整体隐藏`,
  ).toBeVisible();
  await expect(
    page.getByTestId("betrayal-status-rail"),
    `${label}PC 事件待选态必须保留右侧牌堆/弃牌状态栏`,
  ).toBeVisible();
  await expect(
    page.getByTestId("betrayal-current-traits"),
    `${label}PC 事件待选态必须保留左侧探索者属性面板`,
  ).toBeVisible();
  await expect(
    page.getByTestId("betrayal-phase-chip"),
    `${label}PC 事件待选态必须保留阶段 chip`,
  ).toBeVisible();
  await expect(eventChoiceBackdrop).toHaveAttribute(
    "data-scene-visibility",
    "interactive-map",
  );
  await expect(rollPanel).toHaveAttribute(
    "data-roll-panel-style",
    "open-table-transparent",
  );
  await expect(
    rollPanel.getByTestId("betrayal-recent-roll-result-stage"),
  ).toHaveAttribute("data-result-surface", "open-transparent");

  const metrics = await page.evaluate(() => {
    const rectOf = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`missing ${selector}`);
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const rectsOf = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).map(
        (element) => {
          const rect = element.getBoundingClientRect();
          return {
            testId: element.dataset.testid ?? "",
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          };
        },
      );
    const rectOrNull = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return null;
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const computedBackground = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`missing ${selector}`);
      }
      return getComputedStyle(element).backgroundColor;
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      backdrop: rectOf('[data-testid="betrayal-event-choice-backdrop"]'),
      backdropColor: computedBackground(
        '[data-testid="betrayal-event-choice-backdrop"]',
      ),
      panel: rectOf('[data-testid="betrayal-event-choice-panel"]'),
      panelBackgroundColor: computedBackground(
        '[data-testid="betrayal-event-choice-panel"]',
      ),
      rollBackgroundColor: computedBackground(
        '[data-testid="betrayal-recent-roll-panel"]',
      ),
      resultStageBackgroundColor: computedBackground(
        '[data-testid="betrayal-recent-roll-result-stage"]',
      ),
      card: rectOf('[data-testid="betrayal-event-choice-card-front-atlas"]'),
      roll: rectOf('[data-testid="betrayal-recent-roll-panel"]'),
      diceGroup: rectOf(
        '[data-testid="betrayal-event-choice-panel"] [data-testid="betrayal-house-dice-3d-group"]',
      ),
      resultStage: rectOf(
        '[data-testid="betrayal-event-choice-panel"] [data-testid="betrayal-recent-roll-result-stage"]',
      ),
      confirm: rectOrNull('[data-testid="betrayal-event-choice-confirm"]'),
      choiceHitTargets: [
        ...Array.from(
          document.querySelectorAll<HTMLElement>(
            'button[data-testid^="betrayal-event-choice-trait-"]',
          ),
        ),
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-event-choice-confirm"]',
        ),
      ]
        .filter((element): element is HTMLElement => Boolean(element))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const elementStyle = getComputedStyle(element);
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          const hit = document.elementFromPoint(
            centerX,
            centerY,
          ) as HTMLElement | null;
          const hitControl = hit?.closest<HTMLElement>(
            'button[data-testid^="betrayal-event-choice-trait-"], button[data-testid="betrayal-event-choice-confirm"]',
          );
          const stack = document
            .elementsFromPoint(centerX, centerY)
            .slice(0, 8)
            .map((stackElement) => {
              const htmlElement = stackElement as HTMLElement;
              const style = getComputedStyle(htmlElement);
              return {
                tagName: htmlElement.tagName,
                testId: htmlElement.dataset.testid ?? "",
                ariaLabel: htmlElement.getAttribute("aria-label") ?? "",
                className:
                  typeof htmlElement.className === "string"
                    ? htmlElement.className.slice(0, 180)
                    : "",
                pointerEvents: style.pointerEvents,
                zIndex: style.zIndex,
              };
            });
          return {
            testId: element.dataset.testid ?? "",
            elementClassName:
              typeof element.className === "string"
                ? element.className.slice(0, 240)
                : "",
            elementPointerEvents: elementStyle.pointerEvents,
            elementZIndex: elementStyle.zIndex,
            elementRect: {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height,
            },
            ancestors: Array.from(
              (() => {
                const ancestors: HTMLElement[] = [];
                let current: HTMLElement | null = element.parentElement;
                while (current && ancestors.length < 8) {
                  ancestors.push(current);
                  current = current.parentElement;
                }
                return ancestors;
              })(),
            ).map((ancestor) => {
              const ancestorRect = ancestor.getBoundingClientRect();
              const ancestorStyle = getComputedStyle(ancestor);
              return {
                tagName: ancestor.tagName,
                testId: ancestor.dataset.testid ?? "",
                className:
                  typeof ancestor.className === "string"
                    ? ancestor.className.slice(0, 240)
                    : "",
                pointerEvents: ancestorStyle.pointerEvents,
                zIndex: ancestorStyle.zIndex,
                overflow: ancestorStyle.overflow,
                rect: {
                  left: ancestorRect.left,
                  right: ancestorRect.right,
                  top: ancestorRect.top,
                  bottom: ancestorRect.bottom,
                  width: ancestorRect.width,
                  height: ancestorRect.height,
                },
              };
            }),
            hitTestId: hitControl?.dataset.testid ?? hit?.dataset.testid ?? "",
            hitTagName: hit?.tagName ?? "",
            centerX,
            centerY,
            stack,
          };
        }),
      traitChoices: rectsOf(
        'button[data-testid^="betrayal-event-choice-trait-"]',
      ),
      actionRail: rectOf('[data-testid="betrayal-action-rail"]'),
      statusRail: rectOf('[data-testid="betrayal-status-rail"]'),
      currentTraits: rectOf('[data-testid="betrayal-current-traits"]'),
      phaseChip: rectOf('[data-testid="betrayal-phase-chip"]'),
    };
  });
  expect(
    metrics.backdropColor,
    `${label}PC 事件选择层不能靠黑底遮住地图和 HUD`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.panelBackgroundColor,
    `${label}PC 事件选择面板必须是开放桌面叠层，不能变成实心弹窗`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.rollBackgroundColor,
    `${label}PC 投骰区不能加黑底`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.resultStageBackgroundColor,
    `${label}PC 投骰结果区不能加黑底`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.backdrop.left,
    `${label}PC 事件选择层必须给左侧探索者 HUD 留出真实工作区，不能整屏覆盖`,
  ).toBeGreaterThanOrEqual(metrics.currentTraits.right - 16);
  expect(
    metrics.backdrop.right,
    `${label}PC 事件选择层必须给右侧状态栏留出真实工作区，不能整屏覆盖`,
  ).toBeLessThanOrEqual(metrics.statusRail.left + 16);
  expect(
    metrics.phaseChip.bottom,
    `${label}PC 阶段 chip 必须保留在事件选择工作区上方`,
  ).toBeLessThanOrEqual(metrics.backdrop.top + 4);
  expect(
    metrics.panel.bottom,
    `${label}PC 事件选择工作区必须避开底部行动栏`,
  ).toBeLessThanOrEqual(metrics.actionRail.top + 4);
  expect(
    metrics.panel.width,
    `${label}PC 事件牌工作区不能被移动端紧凑尺寸压小，必须保留桌面可读宽度`,
  ).toBeGreaterThanOrEqual(1040);
  expect(
    metrics.panel.width,
    `${label}PC 事件牌工作区必须仍避让左右 HUD，不能横向散出桌面主舞台`,
  ).toBeLessThanOrEqual(1120);
  expect(
    Math.abs(metrics.roll.top - metrics.card.top),
    `${label}PC 事件牌和投骰区必须是同一个开放工作区，不能上下散落到地图中央`,
  ).toBeLessThanOrEqual(18);
  expect(
    metrics.roll.height,
    `${label}PC 投骰区不能继续占用大半屏导致结果和按钮散落`,
  ).toBeLessThanOrEqual(metrics.viewport.height * 0.5);
  expect(
    metrics.roll.left,
    `${label}PC 投骰区必须位于事件牌右侧`,
  ).toBeGreaterThanOrEqual(metrics.card.right + 4);
  expect(
    metrics.roll.right,
    `${label}PC 投骰区必须覆盖骰盘和结果本体，不能把结果散到独立远端区域`,
  ).toBeGreaterThanOrEqual(metrics.resultStage.right - 4);
  expect(
    metrics.diceGroup.left,
    `${label}PC 透明骰盘必须仍在事件牌右侧，不能回到地图中心散落`,
  ).toBeGreaterThanOrEqual(metrics.card.right + 2);
  expect(
    metrics.resultStage.left,
    `${label}PC 投骰结果必须收在投骰区内，不能和选择按钮形成两套远端锚点`,
  ).toBeGreaterThanOrEqual(metrics.roll.left - 4);
  expect(
    metrics.resultStage.right,
    `${label}PC 投骰结果必须收在投骰区内，不能伸进选择/确认列`,
  ).toBeLessThanOrEqual(metrics.roll.right + 4);
  if (metrics.confirm) {
    expect(
      metrics.confirm.left,
      `${label}PC 确认/接受按钮必须位于投骰结果右侧的同一决策列，不能压住骰盘或结果`,
    ).toBeGreaterThanOrEqual(metrics.roll.right + 8);
    expect(
      metrics.confirm.right,
      `${label}PC 确认/接受按钮必须留在事件工作区内，不能漂到右侧状态栏`,
    ).toBeLessThanOrEqual(metrics.panel.right + 2);
  }
  expect(
    metrics.resultStage.bottom,
    `${label}PC 投骰结果必须停留在事件工作区内，不能压到底部行动栏附近`,
  ).toBeLessThanOrEqual(metrics.actionRail.top - 60);
  if (metrics.confirm) {
    expect(
      metrics.confirm.bottom,
      `${label}PC 确认/接受按钮必须停留在事件工作区内，不能游离到底部行动栏附近`,
    ).toBeLessThanOrEqual(metrics.actionRail.top - 40);
  }
  expect(
    metrics.card.width,
    `${label}PC 事件牌不能被压成移动端卡宽，必须维持桌面可读牌面`,
  ).toBeGreaterThanOrEqual(230);
  const traitChoices = [...metrics.traitChoices].sort(
    (a, b) => a.left - b.left,
  );
  if (traitChoices.length > 0) {
    expect(
      traitChoices[0].top,
      `${label}PC 属性选择必须留在事件工作区内，不能散到阶段 chip 或地图顶部`,
    ).toBeGreaterThanOrEqual(metrics.panel.top - 4);
    expect(
      traitChoices[0].left,
      `${label}PC 属性选择必须位于投骰区右侧的决策列，不能散到地图中央`,
    ).toBeGreaterThanOrEqual(metrics.roll.right + 8);
    expect(
      traitChoices[0].right,
      `${label}PC 属性选择必须留在事件工作区内，不能漂到右侧状态栏`,
    ).toBeLessThanOrEqual(metrics.panel.right + 2);
    expect(
      traitChoices[0].width,
      `${label}PC 属性按钮不能退回移动端窄按钮`,
    ).toBeGreaterThanOrEqual(92);
    expect(
      traitChoices[0].height,
      `${label}PC 属性按钮不能退回移动端矮按钮`,
    ).toBeGreaterThanOrEqual(56);
  }
  for (const hitTarget of metrics.choiceHitTargets) {
    expect(
      hitTarget.hitTestId,
      `${label}${hitTarget.testId}中心点必须真实命中该控件，不能被透明容器或房间主视区截获：${JSON.stringify(
        hitTarget,
      )}`,
    ).toBe(hitTarget.testId);
  }
  if (traitChoices.length > 1) {
    const firstChoice = traitChoices[0];
    for (let index = 1; index < traitChoices.length; index += 1) {
      const previous = traitChoices[index - 1];
      const current = traitChoices[index];
      expect(
        Math.abs(current.top - firstChoice.top),
        `${label}PC 属性选项必须保持同一工作区内的横排选择，不得散成另一套远端排布`,
      ).toBeLessThanOrEqual(8);
      expect(
        current.left,
        `${label}PC 属性选项应从左到右横向展开`,
      ).toBeGreaterThan(previous.left);
      expect(
        current.left - previous.right,
        `${label}PC 属性选项横向间距过大，说明选择区和结果列没有贴合`,
      ).toBeLessThanOrEqual(32);
    }
  }
}

async function expectEventMapTargetSelectionForeground(
  page: Page,
  label: string,
  targetTestId: string,
  roomTestId: string,
) {
  await expect(
    page.getByTestId("betrayal-event-choice-panel"),
    `${label}进入地图目标选择态后，事件牌/骰盘/结果特写必须退场，不能顶着特写选房间`,
  ).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-event-choice-backdrop"),
    `${label}目标选择态不能留下透明前景层，只靠 pointer-events 穿透完成点击`,
  ).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-event-choice-card-front-atlas"),
    `${label}目标选择态不能继续显示事件牌特写遮挡地图目标`,
  ).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-recent-roll-panel"),
    `${label}目标选择态不能继续显示骰盘/结果特写遮挡地图目标`,
  ).toHaveCount(0);

  const target = page.getByTestId(targetTestId);
  await expect(target, `${label}必须露出真实地图房间候选`).toBeVisible();
  await expect
    .poll(
      async () =>
        page.evaluate(
          ({ targetTestId: targetId, roomTestId: roomId }) => {
            const targetElement = document.querySelector<HTMLElement>(
              `[data-testid="${targetId}"]`,
            );
            if (!targetElement) {
              return "missing-target";
            }
            const rect = targetElement.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) {
              return JSON.stringify({ state: "empty-target", rect });
            }
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            const hit = document.elementFromPoint(
              centerX,
              centerY,
            ) as HTMLElement | null;
            const hitTarget = hit?.closest<HTMLElement>(
              `[data-testid="${targetId}"], [data-testid="${roomId}"]`,
            );
            if (hitTarget) {
              return "ok";
            }
            const stack = document
              .elementsFromPoint(centerX, centerY)
              .slice(0, 8)
              .map((element) => {
                const htmlElement = element as HTMLElement;
                const style = getComputedStyle(htmlElement);
                return {
                  tagName: htmlElement.tagName,
                  testId: htmlElement.dataset.testid ?? "",
                  ariaLabel: htmlElement.getAttribute("aria-label") ?? "",
                  pointerEvents: style.pointerEvents,
                  zIndex: style.zIndex,
                };
              });
            return JSON.stringify({
              state: "blocked",
              centerX,
              centerY,
              targetRect: {
                left: rect.left,
                right: rect.right,
                top: rect.top,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
              },
              hitTestId: hit?.dataset.testid ?? "",
              hitTagName: hit?.tagName ?? "",
              stack,
            });
          },
          { targetTestId, roomTestId },
        ),
      {
        message: `${label}目标房间中心点必须真实命中地图房间本体，不能被事件特写/透明前景层挡住`,
        timeout: 5000,
      },
    )
    .toBe("ok");
  await expect
    .poll(
      async () =>
        page.evaluate(
          ({ targetTestId: targetId, roomTestId: roomId }) => {
            const targetElement = document.querySelector<HTMLElement>(
              `[data-testid="${targetId}"]`,
            );
            if (!targetElement) {
              return "missing-target";
            }
            const targetRect = targetElement.getBoundingClientRect();
            const overlapArea = (a: DOMRect, b: DOMRect) => {
              const width = Math.max(
                0,
                Math.min(a.right, b.right) - Math.max(a.left, b.left),
              );
              const height = Math.max(
                0,
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
              );
              return width * height;
            };
            const blockers = Array.from(
              document.querySelectorAll<HTMLElement>("button"),
            )
              .filter((element) => {
                const testId = element.dataset.testid ?? "";
                if (testId === targetId || testId === roomId) {
                  return false;
                }
                if (element.closest(`[data-testid="${roomId}"]`)) {
                  return false;
                }
                const style = getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return (
                  style.display !== "none" &&
                  style.visibility !== "hidden" &&
                  rect.width > 0 &&
                  rect.height > 0 &&
                  overlapArea(targetRect, rect) > 1
                );
              })
              .map((element) => {
                const rect = element.getBoundingClientRect();
                return {
                  testId: element.dataset.testid ?? "",
                  text: element.textContent?.trim() ?? "",
                  rect: {
                    left: rect.left,
                    right: rect.right,
                    top: rect.top,
                    bottom: rect.bottom,
                    width: rect.width,
                    height: rect.height,
                  },
                };
              });
            return blockers.length === 0
              ? "ok"
              : JSON.stringify({
                  state: "overlapped-controls",
                  targetRect: {
                    left: targetRect.left,
                    right: targetRect.right,
                    top: targetRect.top,
                    bottom: targetRect.bottom,
                    width: targetRect.width,
                    height: targetRect.height,
                  },
                  blockers,
                });
          },
          { targetTestId, roomTestId },
        ),
      {
        message: `${label}目标房间矩形不能被脚本查阅、行动栏或其它非当前步骤按钮压住`,
        timeout: 5000,
      },
    )
    .toBe("ok");
}

async function expectAtlasFrameImageRendered(
  atlasFrame: Locator,
  label: string,
) {
  await expect
    .poll(
      async () =>
        atlasFrame
          .locator("img")
          .evaluate((img) => {
            const image = img as HTMLImageElement;
            const style = window.getComputedStyle(image);
            return {
              complete: image.complete,
              naturalWidth: image.naturalWidth,
              naturalHeight: image.naturalHeight,
              opacity: Number(style.opacity),
              currentSrc: image.getAttribute("data-debug-current-src"),
              renderedSrc: image.getAttribute("data-debug-rendered-src"),
              objectUrl: image.getAttribute("data-debug-object-url"),
              localFetch: image.getAttribute("data-debug-local-fetch"),
              browserCurrentSrc: image.currentSrc,
              browserSrc: image.src,
            };
          })
          .catch(() => null),
      {
        message: `${label}截图前必须等真实牌图渲染，不能用灰色占位图收口`,
        timeout: 30000,
      },
    )
    .toEqual(
      expect.objectContaining({
        complete: true,
        naturalWidth: expect.any(Number),
        naturalHeight: expect.any(Number),
        opacity: 1,
      }),
    );
  const metrics = await atlasFrame.locator("img").evaluate((img) => {
    const image = img as HTMLImageElement;
    return {
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
    };
  });
  expect(metrics.naturalWidth, `${label}图片必须有真实宽度`).toBeGreaterThan(0);
  expect(metrics.naturalHeight, `${label}图片必须有真实高度`).toBeGreaterThan(
    0,
  );
}

async function expectMobileDiscoveryRollLayout(page: Page, label: string) {
  type RectLike = {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
  const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
  await expect(rollPanel).toHaveAttribute(
    "data-roll-panel-style",
    "open-table-transparent",
  );
  await expect(
    rollPanel.getByTestId("betrayal-recent-roll-result-stage"),
  ).toHaveAttribute("data-result-surface", "open-transparent");
  await expect(
    page.getByTestId("betrayal-left-status-rail"),
  ).toBeVisible();
  await expect(page.getByTestId("betrayal-status-rail")).toBeVisible();
  await expect(page.getByTestId("betrayal-phase-chip")).toBeVisible();
  await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
  const metrics = await page.evaluate(() => {
    const rectOf = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`missing ${selector}`);
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        centerX: rect.left + rect.width / 2,
        centerY: rect.top + rect.height / 2,
      };
    };
    const rectsOf = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).map(
        (element) => {
          const rect = element.getBoundingClientRect();
          return {
            testId: element.dataset.testid ?? "",
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
            centerX: rect.left + rect.width / 2,
            centerY: rect.top + rect.height / 2,
          };
        },
      );
    const optionalRectOf = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        return null;
      }
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        centerX: rect.left + rect.width / 2,
        centerY: rect.top + rect.height / 2,
      };
    };
    const discoveryPanel = document.querySelector<HTMLElement>(
      '[data-testid="betrayal-discovery-panel"]',
    );
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      shell: rectOf(".mobile-board-shell"),
      backdropColor: discoveryPanel
        ? getComputedStyle(discoveryPanel).backgroundColor
        : "",
      contentBackgroundColor: getComputedStyle(
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-discovery-panel-content"]',
        )!,
      ).backgroundColor,
      content: rectOf('[data-testid="betrayal-discovery-panel-content"]'),
      card: rectOf('[data-testid="betrayal-discovery-card-front-atlas"]'),
      roll: rectOf(
        '[data-testid="betrayal-discovery-panel"] [data-testid="betrayal-recent-roll-panel"]',
      ),
      diceGroup: rectOf(
        '[data-testid="betrayal-discovery-panel"] [data-testid="betrayal-house-dice-3d-group"]',
      ),
      resultStage: rectOf(
        '[data-testid="betrayal-discovery-panel"] [data-testid="betrayal-recent-roll-result-stage"]',
      ),
      resultStageBackgroundColor: getComputedStyle(
        document.querySelector<HTMLElement>(
          '[data-testid="betrayal-discovery-panel"] [data-testid="betrayal-recent-roll-result-stage"]',
        )!,
      ).backgroundColor,
      button: rectOf('[data-testid="betrayal-discovery-continue"]'),
      roomShells: rectsOf('[data-testid^="betrayal-room-shell-"]').filter(
        (rect) => rect.width > 40 && rect.height > 40,
      ),
      scenarioButton: optionalRectOf('[data-testid="betrayal-open-scenario"]'),
      mobileStatusHud: rectOf(
        '[data-testid="betrayal-left-status-rail"]',
      ),
      mobileRightStatusRail: rectOf('[data-testid="betrayal-status-rail"]'),
      mobileActionRail: rectOf('[data-testid="betrayal-action-rail"]'),
      phaseChip: rectOf('[data-testid="betrayal-phase-chip"]'),
    };
  });
  const overlapArea = (a: RectLike, b: RectLike) => {
    const width = Math.max(
      0,
      Math.min(a.right, b.right) - Math.max(a.left, b.left),
    );
    const height = Math.max(
      0,
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    );
    return width * height;
  };
  const shellScale = Math.min(
    metrics.shell.width / 1920,
    metrics.shell.height / 1080,
  );

  expect(
    metrics.backdropColor,
    `${label}结算层必须沿用 PC 开放桌面口径，不能用全屏深色遮罩把其它 UI 吃掉`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.contentBackgroundColor,
    `${label}结算内容容器不能再加移动端专属黑底，必须保持 PC 开放桌面叠层`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.resultStageBackgroundColor,
    `${label}投骰结果条不能再加移动端专属黑底，必须保持 PC 开放桌面叠层`,
  ).toBe("rgba(0, 0, 0, 0)");
  expect(
    metrics.content.width,
    `${label}结算层不能横向溢出固定画布`,
  ).toBeLessThanOrEqual(metrics.shell.width - 8 * shellScale);
  expect(
    metrics.content.height,
    `${label}结算层必须给牌桌留出呼吸空间`,
  ).toBeLessThanOrEqual(metrics.shell.height - 72 * shellScale);
  expect(
    metrics.mobileStatusHud.right,
    `${label}左侧 PC 同源探索者面板必须仍可见且给结算层让位`,
  ).toBeLessThanOrEqual(metrics.card.left - 6);
  expect(
    metrics.mobileRightStatusRail.left,
    `${label}右侧 PC 同源牌堆/弃牌状态栏必须仍可见且给结算层让位`,
  ).toBeGreaterThanOrEqual(metrics.roll.right + 2);
  expect(
    metrics.content.bottom,
    `${label}结算层必须避开底部行动栏，不能靠隐藏行动栏解决重叠`,
  ).toBeLessThanOrEqual(metrics.mobileActionRail.top + 4);
  const buttonOverlappedRooms = metrics.roomShells.filter(
    (room) => overlapArea(metrics.button, room) > 0,
  );
  expect(
    buttonOverlappedRooms,
    `${label}返回牌桌按钮不得和底部房间卡重叠`,
  ).toEqual([]);
  if (metrics.scenarioButton) {
    expect(
      overlapArea(metrics.button, metrics.scenarioButton),
      `${label}返回牌桌按钮不得和剧本入口重叠`,
    ).toBe(0);
  }
  expect(
    metrics.phaseChip.bottom,
    `${label}阶段 chip 必须保留在结算层上方`,
  ).toBeLessThanOrEqual(metrics.content.top + 4);
  expect(
    metrics.card.width,
    `${label}结算后事件牌仍需可读`,
  ).toBeGreaterThan(40 * shellScale);
  expect(
    metrics.roll.left,
    `${label}投骰结果必须在牌旁让位，而不是压住牌面`,
  ).toBeGreaterThan(metrics.card.right);
  expect(
    metrics.resultStage.top >= metrics.diceGroup.bottom - 8 ||
      metrics.resultStage.left >= metrics.diceGroup.right - 8,
    `${label}投骰结果文字必须与骰盘错开，不能压回骰盘或地图中心`,
  ).toBe(true);
  expect(
    overlapArea(metrics.resultStage, metrics.button),
    `${label}投骰结果文字必须避开返回牌桌按钮`,
  ).toBe(0);
  expect(
    metrics.resultStage.right,
    `${label}投骰结果列不能伸进右侧牌堆/弃牌状态栏`,
  ).toBeLessThanOrEqual(metrics.content.right + 2);
  expect(
    metrics.roll.height,
    `${label}投骰结果不能变成全屏大块`,
  ).toBeLessThanOrEqual(metrics.shell.height * 0.78);
  expect(
    metrics.button.width,
    `${label}继续按钮不能小到难点`,
  ).toBeGreaterThanOrEqual(72 * shellScale);
  expect(
    metrics.button.height,
    `${label}继续按钮触控高度不足`,
  ).toBeGreaterThanOrEqual(44 * shellScale);
}

type DirectRollEventFullChainCase = {
  title: string;
  eventName: string;
  screenshotSlug: string;
  traits?: Partial<Record<BetrayalTraitKey, number>>;
  randomQueue: number[];
  expectedDiscoveryRollTexts?: string[];
  expectedDetailTexts: string[];
  expectedDiceCount: string;
  expectedSubtotal: string;
  expectedDirectDamage?: {
    damageKind: "physical" | "mental";
    amount: number;
    allocationTraits: BetrayalTraitKey[];
  };
  expectedEventRolledDamage?: {
    sourceEventDice: number[];
    sourceEventTotal: number;
    sourceEventLabel: string;
    damageRandomQueue: number[];
    damageKind: "physical" | "mental";
    damageDice: number[];
    pendingOriginalAmount: number;
    pendingAmount: number;
    allocationTraits: BetrayalTraitKey[];
  };
  postRollChoice?: {
    targetRoomId: string;
  };
  setupCore?: (core: BetrayalCore) => void;
  assertClosed?: (page: Page) => Promise<void>;
};

async function runDirectRollEventFullChain(
  page: Page,
  eventCase: DirectRollEventFullChainCase,
) {
  test.setTimeout(120000);
  const diagnostics = attachPageDiagnostics(
    page,
    `betrayal-event-choice-${eventCase.screenshotSlug}`,
  );
  const screenshotBase = `${EVIDENCE_DIR}/${eventCase.screenshotSlug}`;
  const eventCard = eventByName(eventCase.eventName);
  const core = createRuntimeCore();
  core.drawOrder = ["event"];
  core.eventOrder = [eventCard];
  core.deckCounts.event = core.eventOrder.length;
  pinGroundNorthToEventRoom(core);
  core.currentExplorer = {
    ...core.currentExplorer,
    traits: {
      ...core.currentExplorer.traits,
      ...eventCase.traits,
    },
    inventory: [],
  };
  core.currentExplorerTraits = { ...core.currentExplorer.traits };
  core.currentExplorerInventory = [];
  eventCase.setupCore?.(core);

  await injectCore(page, core);
  await expect(page.getByTestId("betrayal-board")).toBeVisible({
    timeout: 30000,
  });
  const beforeEventCore = await readCurrentCore(page);

  await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
    "data-direct-target",
    "true",
  );
  await page.getByTestId("betrayal-room-hallway").click();
  await expect(
    page.getByTestId("betrayal-room-ground-north"),
  ).toHaveAccessibleName(/未探索.*一层.*可探索/);
  await expect(
    page.getByTestId("betrayal-room-explore-target-ground-north"),
  ).toBeVisible();
  await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

  await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
  await expect(
    page.getByTestId("betrayal-room-explore-target-ground-north"),
  ).toBeVisible();
  await expect(
    page.getByTestId("betrayal-room-explore-target-ground-south"),
  ).toBeVisible();

  await setHarnessRandomQueue(page, eventCase.randomQueue);
  await confirmGroundNorthRoomPlacement(page);
  await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
  const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
  await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
  await expect(discoveryPanel).toHaveAttribute(
    "aria-label",
    new RegExp(`事件牌 ${eventCase.eventName}`),
  );
  await expect(
    page.getByTestId("betrayal-discovery-card-front-atlas"),
  ).toBeVisible();
  await expect(page.getByTestId("betrayal-discovery-top-banner")).toHaveCount(
    0,
  );
  const discoveryDetail = page.getByTestId("betrayal-discovery-visible-detail");
  const discoveryDetailText = page.getByTestId("betrayal-discovery-detail");
  await expect(discoveryDetail).toContainText("请按事件牌要求投掷");
  await expect(discoveryDetailText).toContainText("事件牌已公开");
  const eventRollStart = page.getByTestId("betrayal-event-roll-start");
  await expect(eventRollStart).toBeVisible();
  await expect(eventRollStart).toBeEnabled();
  await eventRollStart.click();
  const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
  await expect(rollPanel).toBeVisible();
  await waitForPhysicalDiceSettled(rollPanel);
  await expect(discoveryDetail).toHaveCount(0);
  await saveScreenshot(page, `${screenshotBase}-03-事件牌翻出已有检定.jpg`);
  await expect(
    page.getByTestId("betrayal-house-dice-3d-group"),
  ).toHaveAttribute("data-dice-count", eventCase.expectedDiceCount);
  await expect(
    page.getByTestId("betrayal-house-dice-3d-group"),
  ).toHaveAttribute("data-dice-rule-subtotal", eventCase.expectedSubtotal);
  await expectVisiblePhysicalDiceBox(rollPanel);
  await expectPhysicalDiceStableAfterSettled(rollPanel);
  await expectPhysicalDiceSeparated(rollPanel, {
    minDiceCount: Number(eventCase.expectedDiceCount),
  });
  await saveScreenshot(
    page,
    eventCase.expectedEventRolledDamage
      ? `${screenshotBase}-04-事件骰停稳等待确认.jpg`
      : `${screenshotBase}-04-骰盘停稳直接结算.jpg`,
  );

  const visibleResultText = await readVisibleNonSrText(rollPanel);
  for (const expectedText of eventCase.expectedDetailTexts) {
    expect(
      visibleResultText,
      `${eventCase.eventName}停稳后的玩家可见骰盘结果必须包含“${expectedText}”`,
    ).toContain(expectedText);
  }
  await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
  if (eventCase.expectedEventRolledDamage) {
    const expectedDamage = eventCase.expectedEventRolledDamage;
    const beforeFinalizeCore = await readCurrentCore(page);
    expect(beforeFinalizeCore.recentRoll).toMatchObject({
      kind: "eventDiceRoll",
      sourceTitle: eventCase.eventName,
      dice: expectedDamage.sourceEventDice,
      latestLabel: expectedDamage.sourceEventLabel,
    });
    expect(beforeFinalizeCore.pendingEventRollResolution).toMatchObject({
      sourceTitle: eventCase.eventName,
    });

    await finalizePendingEventRollForAllPlayers(
      page,
      `${eventCase.eventName}事件骰确认后必须切换到独立伤害骰`,
      expectedDamage.damageRandomQueue,
    );
    const expectedPendingDamageKindLabel =
      expectedDamage.damageKind === "physical" ? "物理伤害" : "精神伤害";
    const expectedDamageEffectText = `实际效果：造成 ${expectedDamage.pendingAmount} 点${expectedPendingDamageKindLabel}`;
    const afterFinalizeCore = await readCurrentCore(page);
    expect(afterFinalizeCore.recentRoll).toMatchObject({
      kind: "eventRolledDamage",
      sourceTitle: eventCase.eventName,
      rollLabel: "重新投掷的伤害骰",
      dice: expectedDamage.damageDice,
      passiveBonus: 0,
      latestLabel: `造成 ${expectedDamage.pendingAmount} 点${expectedPendingDamageKindLabel}`,
      sourceEventRoll: {
        kind: "eventDiceRoll",
        sourceTitle: eventCase.eventName,
        dice: expectedDamage.sourceEventDice,
        total: expectedDamage.sourceEventTotal,
        latestLabel: expectedDamage.sourceEventLabel,
      },
    });
    expect(afterFinalizeCore.recentRoll?.eventEffectSnapshot).toBeUndefined();
    expect(afterFinalizeCore.recentRoll?.eventRolledDamageResults).toEqual([{
      damageKind: expectedDamage.damageKind,
      rolls: expectedDamage.damageDice,
      total: expectedDamage.pendingOriginalAmount,
      appliedAmount: expectedDamage.pendingAmount,
    }]);
    expect(afterFinalizeCore.pendingDamageAllocation).toMatchObject({
      sourceTitle: eventCase.eventName,
      damageKind: expectedDamage.damageKind,
      originalAmount: expectedDamage.pendingOriginalAmount,
      amount: expectedDamage.pendingAmount,
    });

    const damageRollPanel = page.getByTestId("betrayal-recent-roll-panel");
    const damageDiceTotal = expectedDamage.damageDice.reduce(
      (sum, value) => sum + value,
      0,
    );
    await expect(damageRollPanel).toHaveAttribute(
      "data-visible-dice-source",
      "event-rolled-damage",
    );
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-source-title"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-outcome"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-description"),
    ).toHaveText(expectedDamage.sourceEventLabel);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-description"),
    ).toHaveAttribute("data-result-role", "event-damage-description");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-effect"),
    ).toHaveText(expectedDamageEffectText);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-effect"),
    ).toHaveAttribute("data-result-role", "event-damage-effect");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-total"),
    ).toContainText(`伤害骰合计 ${damageDiceTotal}`);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-total"),
    ).not.toContainText(/骰面合计|加值/);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-damage-dice"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-effect-damage"),
    ).toHaveCount(0);
    const damageRollVisibleText = await readVisibleNonSrText(damageRollPanel);
    expect(damageRollVisibleText).not.toContain(eventCase.eventName);
    expect(
      damageRollVisibleText.split(expectedDamage.sourceEventLabel).length - 1,
    ).toBe(1);
    expect(damageRollVisibleText.split(expectedDamageEffectText).length - 1).toBe(1);
    expect(damageRollVisibleText).not.toContain(
      `待分配 ${expectedDamage.pendingAmount} 点${expectedPendingDamageKindLabel}`,
    );
    expect(damageRollVisibleText).not.toContain("重新投掷的伤害骰");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-breakdown"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-reroll-prompt-outside-dice"),
    ).toHaveAttribute("aria-hidden", "true");
    await expect(
      damageRollPanel.getByTestId("betrayal-reroll-prompt-outside-dice"),
    ).toHaveText("");
    await expect(
      damageRollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", String(expectedDamage.damageDice.length));
    await expect(
      damageRollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", String(damageDiceTotal));
    await expectVisiblePhysicalDiceBox(damageRollPanel);
    await waitForPhysicalDiceSettled(damageRollPanel);
    await expectPhysicalDiceSeparated(damageRollPanel, {
      minDiceCount: expectedDamage.damageDice.length,
      minNormalizedCenterDistance: expectedDamage.damageDice.length > 1 ? undefined : 0,
      minNormalizedCenterSpan: expectedDamage.damageDice.length > 1 ? undefined : 0,
    });
    await expect(page.getByTestId("betrayal-damage-allocation-panel")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-05-重新投掷伤害骰.jpg`);
    await acknowledgeVisibleEventDamageRoll(
      page,
      `${eventCase.eventName}伤害骰确认后才进入伤害分配`,
    );

    const allocationPanel = page.getByTestId("betrayal-damage-allocation-panel");
    await expect(allocationPanel).toBeVisible();
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).toContainText(eventCase.eventName);
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).toHaveAttribute("data-visible-source-owner", "panel");
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).not.toHaveClass(/sr-only/);
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-amount"),
    ).toContainText(`${expectedDamage.pendingAmount} 点`);
    await resolveVisibleDamageAllocation(
      page,
      expectedDamage.allocationTraits,
      `${screenshotBase}-06-伤害分配面板.jpg`,
    );
    const afterAllocationCore = await readCurrentCore(page);
    expect(afterAllocationCore.pendingDamageAllocation).toBeNull();
    await saveScreenshot(page, `${screenshotBase}-07-结算结果可见.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
    await eventCase.assertClosed?.(page);
    await saveScreenshot(page, `${screenshotBase}-08-关闭后.jpg`);

    assertNoFatalFrontendErrors([
      { label: `betrayal-event-choice-${eventCase.screenshotSlug}`, diagnostics },
    ]);
    return;
  }
  await saveScreenshot(
    page,
    `${screenshotBase}-05-${eventCase.expectedDirectDamage ? "伤害分配前结果" : "结算结果可见"}.jpg`,
  );

  if (eventCase.expectedDirectDamage) {
    const expectedDamage = eventCase.expectedDirectDamage;
    const continueButton = page.getByTestId("betrayal-discovery-continue");
    await expect(continueButton).toBeVisible();
    await expect(continueButton).toHaveText("返回牌桌");
    await continueButton.click();
    const allocationPanel = page.getByTestId("betrayal-damage-allocation-panel");
    await expect(allocationPanel).toBeVisible();
    const beforeAllocationCore = await readCurrentCore(page);
    expect(beforeAllocationCore.pendingDamageAllocation).toMatchObject({
      sourceTitle: eventCase.eventName,
      playerId: "0",
      damageKind: expectedDamage.damageKind,
      amount: expectedDamage.amount,
    });
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-amount"),
    ).toContainText(`${expectedDamage.amount} 点`);
    await resolveVisibleDamageAllocation(
      page,
      expectedDamage.allocationTraits,
      `${screenshotBase}-06-玩家分配伤害.jpg`,
    );
    const afterAllocationCore = await readCurrentCore(page);
    expect(afterAllocationCore.pendingDamageAllocation).toBeNull();
    const expectedLosses = new Map<BetrayalTraitKey, number>();
    for (const trait of expectedDamage.allocationTraits) {
      expectedLosses.set(trait, (expectedLosses.get(trait) ?? 0) + 1);
    }
    for (const [trait, amount] of expectedLosses) {
      expect(
        traitTrackPosition(afterAllocationCore, "0", trait),
        `${eventCase.eventName}玩家确认分配后${trait}轨必须实际后退 ${amount} 格`,
      ).toBe(traitTrackPosition(beforeEventCore, "0", trait) - amount);
    }
    await saveScreenshot(page, `${screenshotBase}-07-伤害分配完成.jpg`);
  }

  await dismissDiscoveryPanel(page);
  await expect(page.getByTestId("betrayal-board")).toBeVisible();
  await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
  if (eventCase.postRollChoice) {
    await expect(page.getByTestId("betrayal-event-choice-panel")).toBeVisible();
    await page.getByTestId(`betrayal-room-${eventCase.postRollChoice.targetRoomId}`).click();
    await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.roomId)
      .toBe(eventCase.postRollChoice.targetRoomId);
  }
  await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
  await eventCase.assertClosed?.(page);
  await saveScreenshot(
    page,
    `${screenshotBase}-${eventCase.expectedDirectDamage ? "08" : "06"}-关闭后.jpg`,
  );

  assertNoFatalFrontendErrors([
    { label: `betrayal-event-choice-${eventCase.screenshotSlug}`, diagnostics },
  ]);
}

const directRollFullChainCases: DirectRollEventFullChainCase[] = [
  {
    title: "标本剥制伤害和障碍物直接结算",
    eventName: "标本剥制",
    screenshotSlug: "标本剥制-完整链路",
    traits: { might: 2 },
    randomQueue: [0, 0],
    expectedDetailTexts: ["受到 1 点物理伤害", "放置障碍物"],
    expectedDiceCount: "2",
    expectedSubtotal: "0",
    expectedDirectDamage: {
      damageKind: "physical",
      amount: 1,
      allocationTraits: ["speed"],
    },
      assertClosed: async (page) => {
      await expect(
        page.getByTestId("betrayal-room-marker-ground-north-obstacle"),
      ).toHaveAttribute("data-three-marker-ready", "");
    },
  },
  {
    title: "小丑房间精神伤害直接结算",
    eventName: "小丑房间",
    screenshotSlug: "小丑房间-完整链路",
    traits: { sanity: 4 },
    randomQueue: [0, 0, 0, 0],
    expectedDetailTexts: ["受到 2 点精神伤害"],
    expectedDiceCount: "4",
    expectedSubtotal: "0",
    expectedDirectDamage: {
      damageKind: "mental",
      amount: 2,
      allocationTraits: ["sanity", "sanity"],
    },
  },
  {
    title: "咬一口物理伤害直接结算",
    eventName: "咬一口！",
    screenshotSlug: "咬一口-完整链路",
    traits: { might: 2 },
    randomQueue: [0.5, 0.5],
    expectedDetailTexts: ["受到 1 点物理伤害"],
    expectedDiceCount: "2",
    expectedSubtotal: "2",
    expectedDirectDamage: {
      damageKind: "physical",
      amount: 1,
      allocationTraits: ["speed"],
    },
  },
  {
    title: "电话铃声伤害分支确认后重新投骰",
    eventName: "电话铃声",
    screenshotSlug: "电话铃声-完整链路",
    randomQueue: [0, 0],
    expectedDetailTexts: ["受到两颗骰子的物理伤害"],
    expectedDiceCount: "2",
    expectedSubtotal: "0",
    expectedEventRolledDamage: {
      sourceEventDice: [0, 0],
      sourceEventTotal: 0,
      sourceEventLabel: "受到两颗骰子的物理伤害",
      damageRandomQueue: [0.99, 0.99],
      damageKind: "physical",
      damageDice: [2, 2],
      pendingOriginalAmount: 4,
      pendingAmount: 3,
      allocationTraits: ["might", "speed", "speed"],
    },
    assertClosed: async (page) => {
      await expect(
        page.getByTestId("betrayal-room-occupant-ground-north-0"),
      ).toBeVisible();
    },
  },
  {
    title: "嘎吱的木门移动直接结算",
    eventName: "嘎吱的木门",
    screenshotSlug: "嘎吱的木门-完整链路",
    traits: { knowledge: 4 },
    randomQueue: [0.99, 0.99, 0.99, 0.99],
    expectedDetailTexts: ["放置到任意上层或地面层板块"],
    expectedDiceCount: "4",
    expectedSubtotal: "8",
    postRollChoice: { targetRoomId: "hallway" },
    assertClosed: async (page) => {
      await expect(
        page.getByTestId("betrayal-room-occupant-hallway-0"),
      ).toBeVisible();
    },
  },
  {
    title: "小机器人抽物品直接结算",
    eventName: "小机器人",
    screenshotSlug: "小机器人-完整链路",
    traits: { knowledge: 4 },
    randomQueue: [0.99, 0.99, 0.99, 0.99],
    expectedDetailTexts: ["抽取一张物品卡"],
    expectedDiceCount: "4",
    expectedSubtotal: "8",
    setupCore: (core) => {
      const huntingKnife = BETRAYAL_DISCOVERY_POOLS.possessions.item.find(
        (card) => card.id === "hunting-knife",
      );
      if (!huntingKnife) {
        throw new Error("山屋物品池缺少砍刀");
      }
      core.possessionOrderByKind.item = [huntingKnife];
    },
    assertClosed: async (page) => {
      await expect(
        page.getByTestId("betrayal-inventory-row-item"),
      ).toContainText("砍刀");
      await expect(
        page
          .locator('button[data-testid^="betrayal-inventory-hunting-knife-"]')
          .first(),
      ).toBeVisible();

      const settledCore = await readCurrentCore(page);
      await assertReadyForStateInjection(
        page,
        "小机器人事件结算后的房间移动代表态",
      );
      const grandStaircase = settledCore.rooms.find(
        (room) => room.id === "grand-staircase",
      );
      const roomShape = settledCore.rooms.find(
        (room) => room.id === "ground-north",
      ) ?? grandStaircase;
      if (!grandStaircase || !roomShape) {
        throw new Error("山屋移动录屏夹具缺少大阶梯房间");
      }
      const laboratory = {
        ...roomShape,
        id: "laboratory",
        name: "实验室",
        floor: "ground" as const,
        x: 1,
        y: 2,
        connectedRoomIds: ["grand-staircase"],
        entryRoomId: "grand-staircase",
        entryEdge: "east" as const,
        orientationTurns: 0 as const,
        state: "discovered" as const,
        hint: "仪器和试剂暗示这里会触发危险事件",
        tags: ["一层", "危险"],
        discoveryReward: null,
        visualId: "laboratory",
        doorways: [
          { edge: "east" as const, connectsToRoomId: "grand-staircase" },
        ],
        backVisualId: "backGround",
      };
      const movementCore: BetrayalCore = {
        ...settledCore,
        rooms: [
          ...settledCore.rooms.map((room) =>
            room.id === "grand-staircase"
              ? {
                  ...room,
                  connectedRoomIds: Array.from(
                    new Set([...room.connectedRoomIds, "laboratory"]),
                  ),
                  doorways: [
                    ...room.doorways,
                    { edge: "west" as const, connectsToRoomId: "laboratory" },
                  ],
                }
              : room,
          ),
          laboratory,
        ],
        currentPlayer: "0",
        activePlayerId: null,
        currentExplorer: {
          ...settledCore.currentExplorer,
          roomId: "grand-staircase",
        },
        activeRoomId: "grand-staircase",
        turnStartSpeed: 5,
        movesRemaining: 5,
        turnEndedByDiscovery: false,
        recommendedAction: "move",
        latestDiscovery: null,
        recentRoll: null,
        pendingEventRollResolution: null,
        pendingCardResolutionQueue: [],
      };
      await injectCore(page, movementCore);
      await expect(page.getByTestId("betrayal-room-grand-staircase")).toBeVisible();
      await expect(page.getByTestId("betrayal-room-laboratory")).toHaveAttribute(
        "data-direct-target",
        "true",
      );
      const laboratoryRoom = page.getByTestId("betrayal-room-laboratory");
      await expect(laboratoryRoom).toBeVisible();
      await expect(laboratoryRoom).toBeEnabled();
      await laboratoryRoom.click();
      await expect(
        page.getByTestId("betrayal-room-occupant-laboratory-0"),
      ).toBeVisible();
    },
  },
  {
    title: "最深的壁橱抽物品直接结算",
    eventName: "最深的壁橱",
    screenshotSlug: "最深的壁橱-完整链路",
    traits: { speed: 4 },
    randomQueue: [0.99, 0.99, 0.99, 0.99],
    expectedDetailTexts: ["抽取一张物品卡"],
    expectedDiceCount: "4",
    expectedSubtotal: "8",
    setupCore: (core) => {
      const camera = BETRAYAL_DISCOVERY_POOLS.possessions.item.find(
        (card) => card.id === "camera",
      );
      if (!camera) {
        throw new Error("山屋物品池缺少魔法相机");
      }
      core.possessionOrderByKind.item = [camera];
    },
    assertClosed: async (page) => {
      await expect(
        page.getByTestId("betrayal-inventory-row-item"),
      ).toContainText("魔法相机");
    },
  },
  {
    title: "磁带播放器知识奖励直接结算",
    eventName: "磁带播放器",
    screenshotSlug: "磁带播放器-完整链路",
    traits: { sanity: 4 },
    randomQueue: [0.99, 0.99, 0.99, 0.99],
    expectedDetailTexts: ["获得 1 点知识"],
    expectedDiceCount: "4",
    expectedSubtotal: "8",
  },
  {
    title: "在你背后神志奖励直接结算",
    eventName: "在你背后！",
    screenshotSlug: "在你背后-完整链路",
    traits: { speed: 4 },
    randomQueue: [0.99, 0.99, 0.99, 0.99],
    expectedDetailTexts: ["获得 1 点神志"],
    expectedDiceCount: "4",
    expectedSubtotal: "8",
  },
  {
    title: "一种怪异的感觉力量损失直接结算",
    eventName: "一种怪异的感觉",
    screenshotSlug: "一种怪异的感觉-完整链路",
    randomQueue: [0, 0],
    expectedDetailTexts: ["失去 1 点力量"],
    expectedDiceCount: "2",
    expectedSubtotal: "0",
  },
  {
    title: "葬礼神志奖励直接结算",
    eventName: "葬礼",
    screenshotSlug: "葬礼-完整链路",
    traits: { sanity: 4 },
    randomQueue: [0.99, 0.99, 0.99, 0.99],
    expectedDetailTexts: ["获得 1 点神志"],
    expectedDiceCount: "4",
    expectedSubtotal: "8",
  },
];

const cases: EventChoiceCase[] = [
  {
    title: "上古旧宅",
    screenshotSlug: "上古旧宅-属性目标通用伤害",
    buildCore: () =>
      createExploredEventChoiceCore("上古旧宅", {
        traits: { speed: 4, might: 4, knowledge: 4, sanity: 4 },
      }),
    actions: [
      "betrayal-event-choice-trait-might",
      "betrayal-room-hallway",
      "betrayal-event-choice-damage-might-increase",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: ["力量检定", "放置到门厅", "通用伤害 1（力量）"],
    expectNoRecentRollBeforeChoice: true,
    actionRandomQueue: [0.6, 0.6, 0.6, 0.6],
  },
  {
    title: "肉质苔癣",
    screenshotSlug: "肉质苔癣-跳过可选效果",
    buildCore: () =>
      createPendingChoiceCore("肉质苔癣", eventEffect("肉质苔癣"), {
        id: "e2e-flesh-moss-choice",
        acceptLabel: "大口吸入芳香",
        declineLabel: "不吸入芳香",
      }),
    actions: ["betrayal-event-choice-decline"],
    expectedTexts: ["无事发生"],
  },
  {
    title: "大宅饿了",
    screenshotSlug: "大宅饿了-选择属性跳过作祟",
    buildCore: () =>
      createPendingChoiceCore("大宅饿了", eventEffect("大宅饿了"), {
        id: "e2e-hungry-house-choice",
        acceptLabel: "进行作祟检定",
        declineLabel: "跳过作祟检定",
      }),
    actions: [
      "betrayal-event-choice-trait-knowledge",
      "betrayal-event-choice-decline",
    ],
    expectedTexts: ["知识 +1"],
  },
  {
    title: "蜘蛛！",
    screenshotSlug: "蜘蛛-属性相邻房间",
    buildCore: () =>
      createExploredEventChoiceCore("蜘蛛！", {
        traits: { sanity: 4, speed: 4 },
        rollDice: [2, 2, 2, 2],
      }),
    actions: [
      "betrayal-event-choice-trait-speed",
      "betrayal-room-hallway",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: ["速度 +1", "放置到门厅"],
    expectedRecentRollBeforeChoice: [
      "神志检定",
      "总点数 4",
      "获得 1 点神志或速度",
    ],
  },
  {
    title: "吊死鬼",
    screenshotSlug: "吊死鬼-奖励属性",
    buildCore: () =>
      createPendingChoiceCore("吊死鬼", allPassEffect("吊死鬼"), {
        id: "e2e-hanging-tree-trait-choice",
      }),
    actions: [
      "betrayal-event-choice-trait-knowledge",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: ["知识 +1"],
  },
  {
    title: "一条秘密通道",
    screenshotSlug: "一条秘密通道-第二目标板块",
    buildCore: () =>
      createPendingChoiceCore("一条秘密通道", branchEffect("一条秘密通道", 5), {
        id: "e2e-secret-passage-room-choice",
        roomId: "ground-north",
        traits: { knowledge: 4 },
      }),
    actions: [
      "betrayal-room-hallway",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: [
      "在当前板块放置秘密通道标志物",
      "在门厅放置秘密通道标志物",
      "知识 +1",
    ],
  },
  {
    title: "脑状食品",
    screenshotSlug: "脑状食品-奖励属性",
    buildCore: () =>
      createPendingChoiceCore("脑状食品", branchEffect("脑状食品", 5), {
        id: "e2e-brain-food-reward-choice",
      }),
    actions: [
      "betrayal-event-choice-trait-speed",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: ["速度 +1"],
  },
  {
    title: "脑状食品",
    screenshotSlug: "脑状食品-通用伤害属性",
    buildCore: () =>
      createPendingChoiceCore("脑状食品", branchEffect("脑状食品", 0), {
        id: "e2e-brain-food-damage-choice",
      }),
    actions: [
      "betrayal-event-choice-damage-might-increase",
      "betrayal-event-choice-damage-knowledge-increase",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: ["通用伤害 2（力量、知识）"],
  },
  {
    title: "夜幕众星",
    screenshotSlug: "夜幕众星-选择检定属性",
    buildCore: () =>
      createExploredEventChoiceCore("夜幕众星", {
        traits: { knowledge: 4 },
      }),
    actions: [
      "betrayal-event-choice-trait-knowledge",
      "betrayal-event-choice-confirm",
    ],
    expectedTexts: ["知识检定", "治疗知识"],
    expectNoRecentRollBeforeChoice: true,
    actionRandomQueue: [0.1, 0.1, 0.1, 0.1],
  },
  {
    title: "一抹鲜红",
    screenshotSlug: "一抹鲜红-跳过作祟伤害",
    buildCore: () =>
      createPendingChoiceCore("一抹鲜红", eventEffect("一抹鲜红"), {
        id: "e2e-crimson-splash-choice",
        acceptLabel: "进行作祟检定",
        declineLabel: "跳过作祟检定",
      }),
    actions: ["betrayal-event-choice-decline"],
    expectedTexts: ["物理伤害"],
    expectDamageRollAfterChoice: true,
  },
  {
    title: "一瓶微尘",
    screenshotSlug: "一瓶微尘-跳过作祟双属性",
    buildCore: () =>
      createPendingChoiceCore("一瓶微尘", eventEffect("一瓶微尘"), {
        id: "e2e-dusty-vial-choice",
        acceptLabel: "进行作祟检定",
        declineLabel: "跳过作祟检定",
      }),
    actions: ["betrayal-event-choice-decline"],
    expectedTexts: ["力量 -1", "神志 +1"],
  },
  {
    title: "说“茄子”！",
    screenshotSlug: "说茄子-跳过作祟抽物品",
    buildCore: () =>
      createPendingChoiceCore("说“茄子”！", eventEffect("说“茄子”！"), {
        id: "e2e-say-cheese-choice",
        acceptLabel: "进行作祟检定",
        declineLabel: "跳过作祟检定",
        possessionItems: [{ id: "camera", name: "魔法相机", kind: "item" }],
      }),
    actions: ["betrayal-event-choice-decline"],
    expectedTexts: ["抽取一张物品卡"],
    expectedVisibleTestIds: ["betrayal-inventory-row-item"],
  },
];

async function startBetrayalScenarioFromRealEntry(
  page: Page,
  playerId: string | null = "0",
  withThreeHumanPlayers = false,
  extraQuery = "",
) {
  const playerSetup = withThreeHumanPlayers
    ? "players=3&seat0=human&seat1=human&seat2=human&"
    : playerId === null
      ? "players=3&seat0=human&seat1=local-ai&seat2=local-ai&"
      : `players=3&${[0, 1, 2]
          .map((seat) => `seat${seat}=${String(seat) === playerId ? "human" : "local-ai"}`)
          .join("&")}&`;
  const playerQuery = playerId === null ? "" : `playerID=${playerId}`;
  const query = `${playerSetup}${playerQuery}${
    extraQuery ? `${playerQuery ? "&" : ""}${extraQuery}` : ""
  }`;
  await page.goto(`/play/betrayal?${query}`, {
    waitUntil: "domcontentloaded",
  });
  await waitForBetrayalPageReady(page);
  await completeBetrayalScenarioFromRealEntry(page);
  await assertReadyForStateInjection(
    page,
    "真实剧本开局结算后",
    playerId ?? "0",
  );
}

async function completeBetrayalScenarioFromRealEntry(page: Page) {
  await expect(page.getByTestId("betrayal-character-select-screen")).toBeVisible();

  const characterConfirm = page.getByTestId("betrayal-character-confirm");
  await characterConfirm.click();
  // 快速开始使用当前提议的剧本。

  const openingStage = page.getByTestId(
    "betrayal-start-scenario-opening-stage",
  );
  const readStartState = async () => {
    if (await openingStage.isVisible().catch(() => false)) return "opening";
    if (!(await page.getByTestId("betrayal-character-select-screen").isVisible().catch(() => false))
        && await page.getByTestId("betrayal-board").isVisible().catch(() => false)) return "playing";
    if (!(await characterConfirm.isVisible().catch(() => false))) return "waiting";
    if (!(await characterConfirm.isEnabled().catch(() => false))) return "waiting";
    const text = (await characterConfirm.textContent()) ?? "";
    if (text.includes("确认此剧本卡")) return "confirm-card";
    if (text.includes("开始剧本")) return "start";
    return "waiting";
  };
  let startState = await expect
    .poll(readStartState, { timeout: 30000 })
    .not.toBe("waiting")
    .then(readStartState);
  if (startState === "confirm-card") {
    await characterConfirm.click();
    startState = await expect
      .poll(readStartState, { timeout: 30000 })
      .not.toBe("waiting")
      .then(readStartState);
  }
  if (startState === "start") await characterConfirm.click();

  if (startState !== "playing") {
    await expect(openingStage).toBeVisible({ timeout: 30000 });
    await page.getByTestId("betrayal-start-scenario-opening-continue").click();
    await expect(openingStage).toHaveCount(0);
  }
  await expect(page.getByTestId("betrayal-board")).toBeVisible();
  await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
    "data-direct-target",
    "true",
  );
}

async function assertReadyForStateInjection(
  page: Page,
  label: string,
  expectedPlayerId = "0",
  expectedPhase: BetrayalCore["phase"] = "preHaunt",
) {
  await expect(page.getByTestId("betrayal-board"), `${label} 注入前牌桌必须可见`).toBeVisible();
  await expect(page.getByTestId("betrayal-board"), `${label} 注入前动画必须收口`).toHaveAttribute(
    "data-betrayal-visual-busy",
    "false",
  );
  await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-room-placement-panel")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-scenario-reader-dialog")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-haunt-reveal-cue")).toHaveCount(0);
  await expect(page.getByTestId("betrayal-visual-transition-blocker")).toHaveCount(0);
  const settledCore = await readCurrentCore(page);
  expect(settledCore.phase).toBe(expectedPhase);
  expect(settledCore.currentPlayer).toBe(expectedPlayerId);
  expect(settledCore.pendingCardResolutionQueue ?? []).toHaveLength(0);
  expect(settledCore.pendingEventChoice).toBeNull();
  expect(settledCore.pendingEventRollStart).toBeNull();
  expect(settledCore.pendingEventRollResolution).toBeNull();
  return settledCore;
}

async function injectCore(
  page: Page,
  core: BetrayalCore,
  label = "事件牌交互代表态",
  expectedPhase: BetrayalCore["phase"] = "preHaunt",
) {
  const currentCore = await readCurrentCore(page);
  const settledCore = await assertReadyForStateInjection(
    page,
    label,
    currentCore.currentPlayer,
    expectedPhase,
  );
  expect(
    JSON.stringify(await readCurrentCore(page)),
    `${label} 注入前运行时已变化：必须在最新一次结算门禁后立即注入`,
  ).toBe(JSON.stringify(settledCore));
  await injectRawCore(page, core);
}

// Independent presentation fixtures. No assertion about how the player drew a card.
for (const spatial of [true, false]) test("木乃伊分支审图 · " + (spatial ? "读牌与地图选择" : "逐张复核事件选择"), async ({page, context}) => {
  test.setTimeout(420000);
  await initBetrayalContext(context);
  await page.setViewportSize({width:1600,height:900});
  await warmBetrayalFrontend(context);
  await openBetrayalOnlineRoom(page, context);
  await waitForBetrayalPageReady(page);
  const output = "evidence/manor-branches/" + (process.env.MANOR_AUDIT ?? "current");
  const panel = page.getByTestId("betrayal-event-choice-panel");
  for (const item of cases) {
    if (spatial !== ["蜘蛛！", "一条秘密通道"].includes(item.title)) continue;
    await test.step(item.screenshotSlug, async () => {
      const core = item.buildCore();
      await injectRawCore(page, core);
      await expect(panel).toHaveAttribute("aria-label", item.title, {timeout:15000});
      await expect(panel).toBeVisible();
      if (item.expectedRecentRollBeforeChoice) await waitForPhysicalDiceSettled(page.getByTestId("betrayal-recent-roll-panel"));
      const first = item.actions[0];
      const button = page.getByTestId(first);
      if (item.title === "蜘蛛！") {
        const outcome = panel.getByTestId("betrayal-recent-roll-outcome");
        await expect(outcome).toContainText("获得 1 点神志或速度");
        const card = panel.getByTestId("betrayal-event-choice-card-front-atlas");
        const bounds = await card.boundingBox();
        expect.soft(bounds?.width ?? 0).toBeGreaterThan(340);
        const resultBox = await outcome.boundingBox();
        expect.soft(bounds && resultBox && resultBox.x - bounds.x - bounds.width).toBeGreaterThan(480);
        const legible = await outcome.evaluate(node => {
          const rect = node.getBoundingClientRect();
          if (parseFloat(getComputedStyle(node).fontSize) < 18) return false;
          for (let el: HTMLElement | null = node; el; el = el.parentElement) {
            if (getComputedStyle(el).overflowY === "visible") continue;
            const area = el.getBoundingClientRect();
            if (rect.top < area.top - 1 || rect.bottom > area.bottom + 1 || el === node && el.scrollHeight > el.clientHeight + 1) return false;
          }
          return true;
        });
        expect.soft(legible).toBe(true);
        const lineCount = await outcome.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el.firstChild!);
          return range.getClientRects().length;
        });
        expect.soft(lineCount, "属性奖励保持整句").toBe(1);
        await saveScreenshot(page, output + "/蜘蛛读牌.png", {waitMs:550});
        await button.click({timeout:25000});
        await panel.getByTestId("betrayal-event-read").click();
        await expect(outcome).toBeVisible();
        await button.click();
        await expect(panel.getByTestId("betrayal-event-read")).toBeVisible();
      } else if (first.includes("-trait-") && await button.isVisible() && await button.isEnabled()) {
        await button.click({timeout:25000});
      }
      await saveScreenshot(page, output + "/" + item.screenshotSlug + ".png", {waitMs:550});
      const clipped = await panel.evaluate(node => [...node.querySelectorAll('button')].filter(el =>
        el.offsetWidth && el.scrollWidth > el.clientWidth + 2
      ).map(el => el.textContent));
      expect.soft(clipped,item.title).toEqual([]);
      const box = await panel.boundingBox();
      expect.soft(box && box.x >= -1 && box.y >= -1 && box.x+box.width <= 1601 && box.y+box.height <= 901,item.title).toBeTruthy();
      if (item.title === "蜘蛛！") {
        await page.getByTestId("betrayal-room-hallway").click({timeout:15000});
        const result = page.getByTestId("betrayal-discovery-panel");
        await expect(result).toContainText("速度 +1");
        await expect(result).toContainText("放置到门厅");
        const face = await result.getByTestId("betrayal-discovery-card-front-atlas").boundingBox();
        const text = await result.getByTestId("betrayal-discovery-visible-detail").boundingBox();
        expect.soft(face && text && face.width > 340 && face.x + face.width + 480 < text.x).toBeTruthy();
        await saveScreenshot(page,output+"/蜘蛛结算.png",{waitMs:500});
        await page.getByTestId("betrayal-discovery-continue").click();
      }
      if (item.title === "一条秘密通道") {
        await button.click({timeout:15000});
        await expect(page.getByTestId("betrayal-discovery-panel")).toContainText("在门厅放置秘密通道标志物",{timeout:15000});
        await saveScreenshot(page,output+"/密道已选.png",{waitMs:500});
        await page.getByTestId("betrayal-discovery-continue").click();
      }
    });
  }
});

test.describe("山屋惊魂事件牌真实页面选择承接", () => {
  test.beforeEach(async ({ page, context }, testInfo) => {
    test.setTimeout(180000);
    await initBetrayalContext(context);
    await page.setViewportSize({ width: 1600, height: 900 });
    await warmBetrayalFrontend(context);
    await startBetrayalScenarioFromRealEntry(page, /^(镜中英雄|镜中正确破咒)/.test(testInfo.title) ? "1" : "0");
  });

  test("镜中正确破咒使用天使之羽后可进入胜利终局", async ({ page }) => {
    page.setDefaultTimeout(15000);
    const { core, trait, omen } = prepareMirrorCurseState(createMirrorCurseRepresentativeCore(), true);
    core.currentExplorer.inventory.push({ id: 'angel-feather', name: '天使之羽', kind: 'item' });
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
    await injectCore(page, core, '镜中天使之羽胜利代表态');
    await page.getByTestId('betrayal-scenario-reader-close').click();
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    await page.getByTestId('betrayal-inventory-angel-feather').click();
    await page.getByTestId('betrayal-inventory-roll-total-6').click();
    await page.getByTestId('betrayal-action-use').click();
    await expect.poll(async () => (await readCurrentCore(page)).nextNonCombatTraitRollTotalReplacement?.selectedTotal).toBe(6);
    const panel = page.getByTestId('betrayal-mirror-haunt');
    await panel.getByLabel('破咒属性').selectOption(trait);
    await panel.getByLabel('破咒预兆').selectOption(omen.id);
    await saveScreenshot(page, 'evidence/manor-branches/current/镜中破咒.png');
    await panel.getByRole('button', { name: '破咒' }).click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll.getByTestId('betrayal-replaced-roll-notice')).toContainText('天使之羽');
    await expect(roll.getByTestId('betrayal-house-dice-3d-group')).toHaveCount(0);
    await expect(roll).toContainText('破咒成功');
    await saveScreenshot(page, 'evidence/manor-branches/current/破咒成功.png');
    await page.getByTestId('betrayal-exorcise-roll-continue').click();
    await expect(page.getByTestId('betrayal-endgame-screen')).toBeVisible();
    const film = page.getByTestId('betrayal-endgame-ending-narration').locator('video');
    await expect(film).toHaveAttribute('src', /mirror-freed[.]mp4/);
    await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(.4);
    await page.getByTestId('betrayal-endgame-ending-continue').click();
    const report = page.getByTestId('betrayal-endgame-result-report');
    await expect(report).toHaveCSS('background-image', /mirror[.]webp/);
    await expect(report).toContainText('镜中回望');
    await expect(report.locator('.house-verdict')).not.toContainText('叛徒');
    await saveScreenshot(page, 'evidence/manor-branches/current/镜中终局.png');
  });

  test("镜中破咒使用天使之羽后不显示或重投假骰", async ({ context }) => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startBetrayalScenarioFromRealEntry(page, '1');
    const { core, trait, omen } = prepareMirrorCurseState(createMirrorCurseRepresentativeCore(), true);
    core.currentExplorer.inventory.push(
      { id: 'angel-feather', name: '天使之羽', kind: 'item' },
      { id: 'rope', name: '兔脚', kind: 'item' },
    );
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
    await injectCore(page, core, '镜中天使之羽代表态');
    await page.getByTestId('betrayal-scenario-reader-close').click();
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    await page.getByTestId('betrayal-inventory-angel-feather').click();
    await page.getByTestId('betrayal-inventory-roll-total-4').click();
    await page.getByTestId('betrayal-action-use').click();
    await expect.poll(async () => (await readCurrentCore(page)).nextNonCombatTraitRollTotalReplacement?.selectedTotal).toBe(4);
    const panel = page.getByTestId('betrayal-mirror-haunt');
    await panel.getByLabel('破咒属性').selectOption(trait);
    await panel.getByLabel('破咒预兆').selectOption(omen.id);
    await panel.getByRole('button', { name: '破咒' }).click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll.getByTestId('betrayal-replaced-roll-notice')).toContainText('天使之羽');
    await expect(roll.getByTestId('betrayal-house-dice-3d-group')).toHaveCount(0);
    await expect(roll).not.toContainText('骰面合计');
    expect((await readCurrentCore(page)).recentRoll?.totalWasReplaced).toBe(true);
    await saveScreenshot(page, 'temp/betrayal-p3-mirror-feather-no-dice.jpg');
    await expect(page.getByTestId('betrayal-roll-continue')).toBeEnabled();
    await page.getByTestId('betrayal-roll-continue').click();
  });

  test("叛徒兔脚重投拍照后夺取本质", async ({ context }) => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startBetrayalScenarioFromRealEntry(page, '1');
    const core = createMagicCameraHauntRuntimeCore('1');
    const explorers = [core.currentExplorer, ...core.otherExplorers];
    core.currentExplorer = explorers.find((explorer) => explorer.playerId === '1')!;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== '1')
      .map((explorer) => explorer.playerId === '0' ? { ...explorer, roomId: 'hallway' } : explorer);
    core.currentPlayer = '1';
    core.activePlayerId = null;
    core.currentExplorer.roomId = 'hallway';
    core.currentExplorerRoomId = 'hallway';
    core.activeRoomId = 'hallway';
    core.scenarioRuntime.magicCamera!.heroEssencePlayerIds = ['0'];
    core.scenarioRuntime.magicCamera!.capturedEssencePlayerIds = ['2'];
    core.usedCardIdsThisTurn = [];
    core.recommendedAction = 'use';
    core.currentExplorer.inventory.push({ id: 'rope', name: '兔脚', kind: 'item' });
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
    setCurrentExplorerVisibleTrait(core, 'speed', 3);
    await injectCore(page, core, '相机拍照兔脚重投代表态');
    const reader = page.getByTestId('betrayal-scenario-reader-close');
    if (await reader.isVisible()) await reader.click();
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    await setHarnessRandomQueue(page, [0.99, 0.99, 0]);
    await page.getByTestId('betrayal-action-use').click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toContainText('拍照失败');
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-2').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).scenarioRuntime.magicCamera?.capturedEssencePlayerIds).toContain('0');
    await expect(roll).toContainText('夺取本质');
    await saveScreenshot(page, 'temp/betrayal-p3-camera-photo-rabbit.jpg');
  });

  test("兔脚重投砸毁魔法相机后更新相机状态", async ({ context }) => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startBetrayalScenarioFromRealEntry(page, '0');
    const core = createMagicCameraHauntRuntimeCore('1');
    const explorers = [core.currentExplorer, ...core.otherExplorers];
    core.currentExplorer = explorers.find((explorer) => explorer.playerId === '0')!;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== '0');
    core.currentPlayer = '0';
    core.activePlayerId = null;
    core.currentExplorer.roomId = 'hallway';
    core.activeRoomId = 'hallway';
    core.currentExplorerRoomId = 'hallway';
    core.otherExplorers = core.otherExplorers.map((explorer) => explorer.playerId === '1' ? { ...explorer, roomId: 'hallway' } : explorer);
    const rabbit = { id: 'rope', name: '兔脚', kind: 'item' as const };
    core.currentExplorer.inventory.push(rabbit);
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
    setCurrentExplorerVisibleTrait(core, 'sanity', 3);
    await injectCore(page, core, '相机作祟兔脚重投代表态');
    const reader = page.getByTestId('betrayal-scenario-reader-close');
    if (await reader.isVisible()) await reader.click();
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    await setHarnessRandomQueue(page, [0.99, 0.99, 0]);
    await page.getByTestId('betrayal-action-use').click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toContainText('摧毁失败');
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-2').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).scenarioRuntime.magicCamera?.cameraDestroyed).toBe(true);
    await expect(roll).toContainText('相机摧毁');
    await saveScreenshot(page, 'temp/betrayal-p3-camera-smash-rabbit.jpg');
  });

  test("镜中破咒幸运硬币成功后先分配精神伤害", async ({ context }) => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startBetrayalScenarioFromRealEntry(page, '1');
    const { core, trait, omen } = prepareMirrorCurseState(createMirrorCurseRepresentativeCore(), true);
    const track = core.currentExplorer.traitTracks[trait];
    const position = track.values.findIndex((value) => value >= 4);
    expect(position).toBeGreaterThanOrEqual(0);
    track.position = position;
    core.currentExplorer.traits[trait] = track.values[position]!;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    const coin = { id: 'lucky-coin', name: '幸运硬币', kind: 'item' as const };
    core.currentExplorer.inventory.push(coin);
    core.currentExplorerInventory.push({ ...coin });
    core.turnStartInventoryCardIds.push(coin.id);
    await injectCore(page, core, '镜中破咒幸运硬币代表态');
    await page.getByTestId('betrayal-scenario-reader-close').click();
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    const panel = page.getByTestId('betrayal-mirror-haunt');
    await panel.getByLabel('破咒属性').selectOption(trait);
    await panel.getByLabel('破咒预兆').selectOption(omen.id);
    await setHarnessRandomQueue(page, [0.99, 0.99, ...Array(12).fill(0)]);
    await panel.getByRole('button', { name: '破咒' }).click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await waitForPhysicalDiceSettled(roll);
    const initialDice = (await readCurrentCore(page)).recentRoll?.dice ?? [];
    expect(initialDice.length).toBeGreaterThanOrEqual(4);
    expect(initialDice.reduce((sum, value) => sum + value, 0)).toBe(4);
    await page.getByTestId('betrayal-inventory-lucky-coin').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-2').click();
    await setHarnessRandomQueue(page, [0.99, ...Array(12).fill(0)]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    const allocation = page.getByTestId('betrayal-damage-allocation-panel');
    await expect(allocation).toBeVisible();
    const afterRoll = await readCurrentCore(page);
    expect(afterRoll.phase).toBe('haunt');
    const amount = afterRoll.pendingDamageAllocation?.amount ?? 0;
    expect(amount).toBeGreaterThan(0);
    for (let index = 0; index < amount; index += 1) {
      await page.getByTestId('betrayal-damage-allocation-trait-knowledge-increase').click();
    }
    await saveScreenshot(page, 'temp/betrayal-p3-mirror-coin-damage.jpg');
    await page.getByTestId('betrayal-damage-allocation-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).endgameResult?.outcome).toBe('survivors');
  });

  test("怪异的镜子破咒失败后兔脚重投可获胜", async ({ context }) => {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startBetrayalScenarioFromRealEntry(page, '1');
    const { core, trait, omen } = prepareMirrorCurseState(createMirrorCurseRepresentativeCore(), true);
    core.rooms = core.rooms.map((room) => room.id === core.currentExplorer.roomId
      ? { ...room, markerTokens: [...(room.markerTokens ?? []), 'blessing'] } : room);
    const rabbit = { id: 'rope', name: '兔脚', kind: 'item' as const };
    core.currentExplorer.inventory.push(rabbit);
    core.currentExplorerInventory.push({ ...rabbit });
    core.turnStartInventoryCardIds.push(rabbit.id);
    await injectCore(page, core, "镜中破咒兔脚代表态");
    const reader = page.getByTestId('betrayal-scenario-reader-close');
    await expect(reader).toBeVisible({ timeout: 15000 });
    await reader.click();
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    const panel = page.getByTestId('betrayal-mirror-haunt');
    await panel.getByLabel('破咒属性').selectOption(trait);
    await panel.getByLabel('破咒预兆').selectOption(omen.id);
    await setHarnessRandomQueue(page, [0.99, 0.99, ...Array(12).fill(0)]);
    await panel.getByRole('button', { name: '破咒' }).click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toBeVisible();
    await waitForPhysicalDiceSettled(roll);
    await expect(roll).toContainText('祝福');
    const initialDice = (await readCurrentCore(page)).recentRoll?.dice ?? [];
    expect(initialDice.length).toBeGreaterThanOrEqual(3);
    expect(initialDice.slice(0, 3)).toEqual([2, 2, 0]);
    expect(initialDice.reduce((sum, value) => sum + value, 0)).toBe(4);
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-2').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).endgameResult?.outcome).toBe('survivors');
    await expect(roll).toContainText('破咒成功');
    await saveScreenshot(page, 'temp/betrayal-p3-mirror-rabbit-win.jpg');
  });

  test("秘密通道从杂物间跨楼层移动并支付障碍费用", async ({ page }) => {
    const core = createRuntimeCore();
    const closet = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.basement.find((room) => room.name === "杂物间")!;
    core.rooms = core.rooms.map((room) => room.id === "basement-east"
      ? { ...room, name: closet.name, hint: closet.hint, tags: closet.tags, visualId: closet.visualId, doorways: closet.doorways, discoveryEffect: closet.discoveryEffect, state: "discovered", markerTokens: ["secretPassage", "obstacle"] }
      : room.id === "entrance-hall" ? { ...room, markerTokens: ["secretPassage"] } : room);
    core.currentExplorer = { ...core.currentExplorer, roomId: "basement-east" };
    core.activeRoomId = "basement-east";
    core.movesRemaining = 3;
    await injectCore(page, core, "秘密通道双标记代表态");
    await expect(page.getByTestId("betrayal-room-marker-basement-east-secret-passage")).toHaveAttribute("data-three-marker-ready", "");
    await page.getByTestId("betrayal-room-floor-up").click();
    const destination = page.getByTestId("betrayal-room-entrance-hall");
    await expect(destination).toHaveAttribute("data-direct-target", "true");
    await destination.click();
    await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.roomId).toBe("entrance-hall");
    expect((await readCurrentCore(page)).movesRemaining).toBe(1);
    await saveScreenshot(page, "temp/betrayal-p2-secret-passage-cross-floor.jpg");
  });

  test("秘密通道在同楼层不相邻房间间移动", async ({ page }) => {
    const core = createRuntimeCore();
    const closet = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.basement.find((room) => room.name === "杂物间")!;
    const crawlspace = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.basement.find((room) => room.name === "爬行空间")!;
    core.rooms = core.rooms.map((room) => room.id === "basement-east"
      ? { ...room, name: closet.name, hint: closet.hint, tags: closet.tags, visualId: closet.visualId, doorways: closet.doorways, discoveryEffect: closet.discoveryEffect, state: "discovered", markerTokens: ["secretPassage", "obstacle"] }
      : room.id === "basement-south"
        ? { ...room, name: crawlspace.name, hint: crawlspace.hint, tags: crawlspace.tags, visualId: crawlspace.visualId, doorways: crawlspace.doorways, state: "discovered", markerTokens: ["secretPassage"] }
        : room);
    core.currentExplorer = { ...core.currentExplorer, roomId: "basement-east" };
    core.activeRoomId = "basement-east";
    core.movesRemaining = 3;
    await injectCore(page, core, "同楼层秘密通道代表态");
    const destination = page.getByTestId("betrayal-room-basement-south");
    await expect(destination).toHaveAttribute("data-direct-target", "true");
    await destination.click();
    await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.roomId).toBe("basement-south");
    expect((await readCurrentCore(page)).movesRemaining).toBe(1);
    await saveScreenshot(page, "temp/betrayal-p2-secret-passage-same-floor.jpg");
  });

  test("怪异的镜子从事件牌触发 7 号作祟", async ({ page, context, browser, baseURL }) => {
    test.setTimeout(420000);
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [eventByName("怪异的镜子"), eventByName("断手")];
    core.deckCounts.event = 2;
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = { ...core.currentExplorer, inventory: BETRAYAL_DISCOVERY_POOLS.possessions.omen.slice(0, 4) };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    await injectCore(page, core, "怪异的镜子触发代表态");
    await page.getByTestId("betrayal-room-hallway").click();
    await confirmGroundNorthRoomPlacement(page);
    const eventChoice = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoice).toHaveAttribute("aria-label", "怪异的镜子");
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    const rollPanel = page.getByTestId("betrayal-discovery-panel").getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(rollPanel);
    await finalizePendingEventRollForAllPlayers(page, "怪异的镜子作祟检定确认");
    const triggered = await readCurrentCore(page);
    expect(triggered.scenarioRuntime.hauntCardNumber).toBe(7);
    expect(triggered.scenarioRuntime.uponReflection?.secretCombination).toBeTruthy();
    await saveScreenshot(page, "temp/betrayal-p3-mirror-trigger.jpg");

    await page.close();
    const hintPage = await context.newPage();
    await startBetrayalScenarioFromRealEntry(hintPage);
    // 代表态准备：用正式确认命令完成原快照中尚未收口的牌面队列。
    const settled = acknowledgePendingCardResolutions(triggered);
    const explorers = [settled.currentExplorer, ...settled.otherExplorers];
    const revealer = explorers.find((explorer) => explorer.playerId === "0")!;
    const hintTurn = {
      ...settled,
      currentPlayer: "0",
      activePlayerId: "0",
      currentExplorer: revealer,
      otherExplorers: explorers.filter((explorer) => explorer.playerId !== "0"),
      activeRoomId: revealer.roomId,
      currentExplorerTraits: { ...revealer.traits },
      currentExplorerInventory: [...revealer.inventory],
      turnEndedByDiscovery: false,
    };
    await injectCore(hintPage, hintTurn, "作祟后揭秘者提示回合代表态");
    const returnToBoard = hintPage.getByRole("button", { name: "返回牌桌" });
    const mirrorPanel = hintPage.getByTestId("betrayal-mirror-haunt");
    await expect.poll(async () => await returnToBoard.isVisible() || await mirrorPanel.isVisible(), { timeout: 15000 }).toBe(true);
    if (await returnToBoard.isVisible()) await returnToBoard.click();
    await expect(mirrorPanel.getByTestId("betrayal-mirror-secret")).toBeVisible();
    await mirrorPanel.getByLabel("镜中提示事件牌").selectOption("断手");
    await mirrorPanel.getByLabel("镜中提示目标").selectOption("1");
    await mirrorPanel.getByRole("button", { name: "给予镜中提示" }).click();
    await expect.poll(async () => (await readCurrentCore(hintPage)).scenarioRuntime.uponReflection?.hintedEvents.length).toBe(1);
    expect((await readCurrentCore(hintPage)).scenarioRuntime.uponReflection?.hintedEvents[0]).toMatchObject({ eventName: "断手", targetPlayerId: "1" });
    await expect(mirrorPanel.getByRole("status")).toContainText("本回合提示已给出");
    await saveScreenshot(hintPage, "temp/betrayal-p3-mirror-hint.jpg");
    await hintPage.close();
    await verifyMirrorOnlinePrivacy(browser, baseURL, hintTurn);
  });

  test("镜中怪物平手移动与神志攻击代表态", async ({ page }) => {
    const initial = createRuntimeCore();
    initial.drawOrder = ["event"];
    initial.eventOrder = [eventByName("怪异的镜子"), eventByName("断手")];
    initial.deckCounts.event = 2;
    pinGroundNorthToEventRoom(initial);
    initial.currentExplorer = { ...initial.currentExplorer, inventory: BETRAYAL_DISCOVERY_POOLS.possessions.omen.slice(0, 4) };
    initial.currentExplorerInventory = [...initial.currentExplorer.inventory];
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_EVENT_CHOICE, '0', { accept: true }, 100, createBetrayalScriptedRandom(3, 3, 2, 2));
    core = acknowledgePendingCardResolutions(core);
    const explorers = [core.currentExplorer, ...core.otherExplorers];
    const revealer = explorers.find((explorer) => explorer.playerId === '0')!;
    core = { ...core, currentPlayer: '0', activePlayerId: '0', currentExplorer: revealer,
      otherExplorers: explorers.filter((explorer) => explorer.playerId !== '0'), activeRoomId: revealer.roomId,
      currentExplorerTraits: { ...revealer.traits }, currentExplorerInventory: [...revealer.inventory], turnEndedByDiscovery: false };
    await verifyMirrorMonsterTieAndAttack(page, core, injectCore, readCurrentCore);
  });

  for (const correct of [false, true]) {
    test(`镜中英雄${correct ? "正确组合破咒获胜" : "错误组合只得到否定反馈"}代表态`, async ({ page }) => {
      test.setTimeout(240000);
      const core = createMirrorCurseRepresentativeCore();
      await verifyMirrorCurse(page, core, correct, injectCore, readCurrentCore);
    });
  }

  test("镜中怪物击倒最后英雄后作祟获胜代表态", async ({ page }) => {
    test.setTimeout(180000);
    await verifyMirrorDefeat(page, createMirrorCurseRepresentativeCore(), injectCore, readCurrentCore);
  });

  test('镜中怪物击倒英雄后头骨可用兔脚重投', async ({ context }) => {
    test.setTimeout(180000);
    const page = await context.newPage();
    await startBetrayalScenarioFromRealEntry(page, '1');
    const prepared = prepareMirrorDefeatState(createMirrorCurseRepresentativeCore());
    let core = prepared.core;
    const monster = prepared.monster;
    const hero = core.otherExplorers.find((explorer) => explorer.playerId === '1')!;
    hero.traitTracks.knowledge = { ...hero.traitTracks.knowledge, values: Array(16).fill(4), position: 14,
      startPosition: 14, criticalPosition: 0, skullPosition: -1, maxPosition: 15 };
    hero.traits.knowledge = 4;
    hero.traitTracks.sanity = { ...hero.traitTracks.sanity, values: [1], position: 0,
      startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0 };
    hero.traits.sanity = 1;
    hero.inventory = [
      { id: 'skull', name: '头骨', kind: 'omen' }, { id: 'rope', name: '兔脚', kind: 'item' },
    ];
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.MONSTER_ATTACK_HERO, '0',
      { monsterId: monster.id, targetPlayerId: '1' }, 100, createBetrayalScriptedRandom(3, 1, 1, 1, 1, 1, 1));
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.ACKNOWLEDGE_RECENT_ROLL, '0', {});
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.RESOLVE_DAMAGE_ALLOCATION, '1',
      { traits: ['sanity', 'knowledge'] }, 101, createBetrayalScriptedRandom(3, 1, 1));
    core.seatControllers['1'] = { type: 'human' };
    expect(core.endgameResult).toBeNull();
    expect(core.recentRoll?.kind).toBe('deathPrevention');
    await injectCore(page, core, '镜中怪物攻击后头骨失败待重投代表态');
    const reader = page.getByTestId('betrayal-scenario-reader-close');
    if (await reader.isVisible()) await reader.click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toBeVisible();
    await waitForPhysicalDiceSettled(roll);
    await saveScreenshot(page, 'temp/betrayal-p3-mirror-monster-skull-before.jpg');
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-1').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).scenarioRuntime.deadExplorerPlayerIds.includes('1')).toBe(false);
    await expect(page.getByTestId('betrayal-endgame-screen')).toHaveCount(0);
    await saveScreenshot(page, 'temp/betrayal-p3-mirror-monster-skull-saved.jpg');
    await page.getByTestId('betrayal-roll-continue').click();
    await expect.poll(async () => (await readCurrentCore(page)).recentRoll).toBeNull();
    expect((await readCurrentCore(page)).endgameResult).toBeNull();
  });

  test("镜中正式在线最后英雄死亡代表态", async ({ page, browser, baseURL }) => {
    test.setTimeout(420000);
    await page.close();
    await verifyMirrorOnlinePrivacy(browser, baseURL, createMirrorCurseRepresentativeCore(), 'defeat');
  });

  test("镜中英雄发现事件房间不抽牌且继续回合代表态", async ({ page }) => {
    await verifyMirrorEventRoom(page, createMirrorCurseRepresentativeCore(), injectCore, readCurrentCore);
  });

  test("赤红杰克最后英雄被一罐器官击败后进入叛徒终局", async ({ page }) => {
    test.setTimeout(60000);
    const core = createRuntimeCore();
    core.phase = 'haunt';
    core.scenarioRuntime.hauntTriggered = true;
    core.scenarioRuntime.hauntCardNumber = 1;
    core.scenarioRuntime.hauntScenarioCardId = 'crimson-jack-returns';
    core.scenarioRuntime.traitorPlayerId = '2';
    core.scenarioRuntime.deadExplorerPlayerIds = ['1'];
    for (const trait of ['might', 'sanity'] as const) {
      core.currentExplorer.traitTracks[trait] = { trackId: `event-death-${trait}`, values: [1], position: 0,
        startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0 };
      core.currentExplorer.traits[trait] = 1;
    }
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    const event = eventByName("一罐器官");
    core.eventOrder = [event];
    core.deckCounts.event = 1;
    core.latestDiscovery = { kind: 'event', title: event.name, summary: '等待神志检定', detail: '神志检定：等待投骰', tone: 'accent' };
    core.latestDiscoveryOwnerPlayerId = '0';
    core.pendingEventRollStart = { playerId: '0', roomId: core.currentExplorer.roomId, sourceTitle: event.name, eventDescription: event.description };
    core.pendingEventRollResolution = null;
    core.recentRoll = null;
    await injectCore(page, core, "赤红杰克事件死亡代表态");
    await setHarnessRandomQueue(page, [0]);
    await page.getByTestId("betrayal-event-roll-start").click({ timeout: 10000 });
    await waitForPhysicalDiceSettled(page.getByTestId("betrayal-recent-roll-panel"));
    await page.getByTestId("betrayal-discovery-continue").click({ timeout: 10000 });
    await expect.poll(async () => (await readCurrentCore(page)).endgameResult?.outcome).toBe('traitor');
    const endgame = page.getByTestId("betrayal-endgame-screen");
    await expect(endgame).toBeVisible();
    await saveScreenshot(page, "temp/betrayal-p3-jack-event-defeat.jpg");
  });

  for (const eventName of ["一罐器官", "不可能的房间"] as const) {
    test(`${eventName}成功分支遇到空物品牌堆时提示并继续`, async ({ page }) => {
      test.setTimeout(60000);
      const core = createRuntimeCore();
      core.drawOrder = ["event"];
      core.eventOrder = [eventByName(eventName)];
      core.deckCounts.event = 1;
      core.possessionOrderByKind.item = [];
      core.deckCounts.item = 0;
      pinGroundNorthToEventRoom(core);
      let ready = applyBetrayalCommand(core, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
      ready = applyBetrayalCommand(ready, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' }, 100,
        createBetrayalScriptedRandom(3, 3, 3, 3, 3, 3));
      await injectCore(page, ready, `${eventName}物品牌堆耗尽代表态`);
      await expect.poll(async () => (await readCurrentCore(page)).latestDiscovery?.detail).toContain("物品牌堆已空");
      await expect(page.getByTestId("betrayal-discovery-panel")).toContainText("物品牌堆已空");
      expect((await readCurrentCore(page)).deckCounts.item).toBe(0);
      await saveScreenshot(page, `temp/betrayal-p3-empty-item-${eventName}.jpg`);
      await page.getByRole("button", { name: "返回牌桌" }).click({ timeout: 10000 });
      await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    });
  }

  for (const scenario of ['顽石', '援手'] as const) test(`${scenario}作祟断手伤害后头骨可用兔脚救回`, async ({ page }) => {
    test.setTimeout(90000);
    const initial = createRuntimeCore();
    initial.phase = 'haunt';
    initial.scenarioRuntime.hauntTriggered = true;
    initial.scenarioRuntime.hauntCardNumber = scenario === '顽石' ? 5 : 12;
    initial.scenarioRuntime.traitorPlayerId = null;
    initial.scenarioRuntime.deadExplorerPlayerIds = scenario === '顽石' ? ['1', '2'] : ['2'];
    if (scenario === '援手') {
      const helping = createHelpingHandsHauntCore();
      initial.scenarioRuntime.hauntScenarioCardId = helping.scenarioRuntime.hauntScenarioCardId;
      initial.scenarioRuntime.helpingHands = helping.scenarioRuntime.helpingHands;
      initial.otherExplorers.find((explorer) => explorer.playerId === '1')!.inventory = [
        { id: 'strange-amulet', name: '奇异护符', kind: 'item' },
      ];
    }
    initial.currentExplorer.traitTracks.might = { trackId: 'stone-hand-might', values: [1], position: 0,
      startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0 };
    initial.currentExplorer.traits.might = 1;
    initial.currentExplorerTraits = { ...initial.currentExplorer.traits };
    initial.currentExplorer.inventory = [
      { id: 'armor', name: '盔甲', kind: 'omen' },
      { id: 'skull', name: '头骨', kind: 'omen' }, { id: 'rope', name: '兔脚', kind: 'item' },
    ];
    initial.currentExplorerInventory = [...initial.currentExplorer.inventory];
    initial.turnStartInventoryCardIds = initial.currentExplorer.inventory.map((card) => card.id);
    initial.drawOrder = ['event'];
    initial.eventOrder = [eventByName('断手')];
    initial.deckCounts.event = 1;
    pinGroundNorthToEventRoom(initial);
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
    await injectCore(page, core, `${scenario}作祟断手事件代表态`);
    await page.getByTestId('betrayal-event-choice-confirm').click();
    await setHarnessRandomQueue(page, [0.99, 0, 0]);
    await resolveVisibleDamageAllocation(page, ['might']);
    const discoveryContinue = page.getByTestId('betrayal-discovery-continue');
    if (await discoveryContinue.isVisible()) await discoveryContinue.click();
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toBeVisible();
    await waitForPhysicalDiceSettled(roll);
    expect((await readCurrentCore(page)).endgameResult).toBeNull();
    await saveScreenshot(page, `temp/betrayal-p3-${scenario === '顽石' ? 'stone' : 'helping'}-hand-skull-before.jpg`);
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-1').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).scenarioRuntime.deadExplorerPlayerIds.includes('0')).toBe(false);
    await saveScreenshot(page, `temp/betrayal-p3-${scenario === '顽石' ? 'stone' : 'helping'}-hand-skull-saved.jpg`);
    await page.getByTestId('betrayal-roll-continue').click();
    await expect.poll(async () => (await readCurrentCore(page)).recentRoll).toBeNull();
    expect((await readCurrentCore(page)).endgameResult).toBeNull();
  });

  test('炸药多目标先处理头骨重投再结算下一人伤害', async ({ page }) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(15000);
    let core = createHelpingHandsHauntCore();
    const explorers = [core.currentExplorer, ...core.otherExplorers];
    core.currentPlayer = '0';
    core.currentExplorer = explorers.find((explorer) => explorer.playerId === '0')!;
    core.otherExplorers = explorers.filter((explorer) => explorer.playerId !== '0');
    core.currentExplorer.roomId = 'hallway';
    core.activeRoomId = 'hallway';
    core.scenarioRuntime.deadExplorerPlayerIds = ['2'];
    const other = core.otherExplorers.find((explorer) => explorer.playerId === '1')!;
    other.roomId = 'hallway';
    core.currentExplorer.inventory = [
      { id: 'dynamite', name: '炸药', kind: 'item' }, { id: 'skull', name: '头骨', kind: 'omen' },
      { id: 'rope', name: '兔脚', kind: 'item' },
    ];
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = core.currentExplorer.inventory.map((card) => card.id);
    other.inventory = [{ id: 'strange-amulet', name: '奇异护符', kind: 'item' }];
    for (const explorer of [core.currentExplorer, other]) {
      explorer.traitTracks.speed = { ...explorer.traitTracks.speed, values: [1], position: 0,
        startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0 };
      explorer.traits.speed = 1;
      const values = explorer.playerId === '0' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5, 6];
      explorer.traitTracks.might = { ...explorer.traitTracks.might, values, position: values.length - 1,
        startPosition: values.length - 1, criticalPosition: 0, skullPosition: -1, maxPosition: values.length - 1 };
      explorer.traits.might = values.at(-1)!;
    }
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.HAUNT_ATTACK, '0',
      { target: 'dynamite-room', weaponCardId: 'dynamite', targetRoomId: 'hallway' },
      100, createBetrayalScriptedRandom(1, 1));
    core.seatControllers = {
      ...core.seatControllers,
      '0': { type: 'human' },
      '1': { type: 'local-ai', minimumActionDelayMs: 0 },
    };
    await injectCore(page, core, '炸药双目标伤害队列代表态');
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) {
      await intro.click();
    }
    await expect(intro).toBeHidden();
    const reader = page.getByTestId('betrayal-scenario-reader-close');
    if (await reader.isVisible()) await reader.click();
    await setHarnessRandomQueue(page, [0.99, 0, 0]);
    await resolveVisibleDamageAllocation(page, ['might', 'might', 'might', 'might']);
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toBeVisible();
    await waitForPhysicalDiceSettled(roll);
    expect((await readCurrentCore(page)).endgameResult).toBeNull();
    await saveScreenshot(page, 'temp/betrayal-p3-dynamite-queue-skull.jpg');
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-1').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => {
      const recentRoll = (await readCurrentCore(page)).recentRoll;
      return { die: recentRoll?.dice[1], nextPlayer: recentRoll?.deathPrevention?.queuedDamageAllocation?.playerId };
    }).toEqual({ die: 2, nextPlayer: '1' });
    await page.getByTestId('betrayal-roll-continue').click();
    await expect.poll(async () => (await readCurrentCore(page)).otherExplorers
      .find((explorer) => explorer.playerId === '1')!.traitTracks.might.position, { timeout: 30000 }).toBeLessThan(5);
    await expect.poll(async () => (await readCurrentCore(page)).pendingDamageAllocation, { timeout: 30000 }).toBeNull();
    const settled = await readCurrentCore(page);
    expect(settled.scenarioRuntime.deadExplorerPlayerIds).not.toContain('0');
    expect(settled.otherExplorers.find((explorer) => explorer.playerId === '1')!.traitTracks.might.position).toBeLessThan(5);
    expect(settled.endgameResult).toBeNull();
    await saveScreenshot(page, 'temp/betrayal-p3-dynamite-queue-settled.jpg');
  });

  test('木乃伊叛徒头骨失败后兔脚重投不会产生杰克之灵', async ({ context, page: initialPage }) => {
    test.setTimeout(90000);
    await initialPage.close();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startBetrayalScenarioFromRealEntry(page, '2');
    const core = createFirstScenarioHauntCore();
    const traitorId = core.scenarioRuntime.traitorPlayerId!;
    expect(traitorId).toBe('2');
    const traitor = [core.currentExplorer, ...core.otherExplorers].find((explorer) => explorer.playerId === traitorId)!;
    traitor.inventory = [{ id: 'skull', name: '头骨', kind: 'omen' }, { id: 'rope', name: '兔脚', kind: 'item' }];
    traitor.traitTracks.might = { ...traitor.traitTracks.might, values: [1], position: 0,
      startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0 };
    traitor.traits.might = 1;
    core.pendingDamageAllocation = createPendingDamageAllocation({ id: 'mummy-traitor-skull', explorer: traitor,
      sourceTitle: '事件伤害', damageKind: 'physical', amount: 1, allowSkull: true });
    core.activePlayerId = traitorId;
    core.seatControllers = { ...core.seatControllers, [traitorId]: { type: 'human' } };
    await injectCore(page, core, '木乃伊叛徒待分配伤害代表态');
    const intro = page.getByTestId('betrayal-turn-intro-skip');
    if (await intro.isVisible()) await intro.click();
    await expect(intro).toBeHidden();
    const reader = page.getByTestId('betrayal-scenario-reader-close');
    if (await reader.isVisible()) await reader.click();
    await setHarnessRandomQueue(page, [0.99, 0, 0]);
    await resolveVisibleDamageAllocation(page, ['might']);
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    await expect(roll).toBeVisible();
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-0').click();
    await setHarnessRandomQueue(page, [0]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).recentRoll?.dice[0]).toBe(0);
    const result = await readCurrentCore(page);
    expect(result.scenarioRuntime.deadExplorerPlayerIds).toContain(traitorId);
    expect(result.scenarioRuntime.jackSpiritReleased).toBe(false);
    expect(result.recentRoll?.kind).toBe('deathPrevention');
    await page.waitForTimeout(2000);
    const awaitingConfirmation = await readCurrentCore(page);
    expect(awaitingConfirmation.activePlayerId).toBe(traitorId);
    expect(awaitingConfirmation.recentRoll?.kind).toBe('deathPrevention');
    expect(awaitingConfirmation.recentRoll?.acknowledgedPlayerIds ?? []).not.toContain(traitorId);
    await saveScreenshot(page, 'temp/betrayal-p4-mummy-skull-before-confirm.jpg');
    await page.getByTestId('betrayal-roll-continue').click();
    await expect.poll(async () => (await readCurrentCore(page)).recentRoll).toBeNull();
    const confirmed = await readCurrentCore(page);
    expect(confirmed.scenarioRuntime.deadExplorerPlayerIds).toContain(traitorId);
    expect(confirmed.scenarioRuntime.jackSpiritReleased).toBe(false);
    await saveScreenshot(page, 'temp/betrayal-p4-mummy-skull-confirmed.jpg');
  });

  test("断手物品牌堆耗尽时提示并继续伤害结算", async ({ page }) => {
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [eventByName("断手")];
    core.deckCounts.event = 1;
    core.possessionOrderByKind.item = [];
    core.deckCounts.item = 0;
    pinGroundNorthToEventRoom(core);
    await injectCore(page, core, "断手物品牌堆耗尽代表态");
    await page.getByTestId("betrayal-room-hallway").click();
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveAttribute("aria-label", "断手");
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect.poll(async () => (await readCurrentCore(page)).latestDiscovery?.detail).toContain("物品牌堆已空");
    await expect(page.getByTestId("betrayal-discovery-panel")).toContainText("物品牌堆已空");
    expect((await readCurrentCore(page)).pendingDamageAllocation).toMatchObject({ sourceTitle: "断手", originalAmount: 2 });
    await saveScreenshot(page, "temp/betrayal-p3-empty-item-hand.jpg");
  });

  test("游魂拒绝埋葬并检定成功时空物品牌堆可继续", async ({ page }) => {
    test.setTimeout(60000);
    const initial = createRuntimeCore();
    initial.drawOrder = ["event"];
    initial.eventOrder = [eventByName("游魂")];
    initial.deckCounts.event = 1;
    initial.possessionOrderByKind.item = [];
    initial.deckCounts.item = 0;
    initial.currentExplorer.inventory = [];
    initial.currentExplorerInventory = [];
    pinGroundNorthToEventRoom(initial);
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
    await injectCore(page, core, "游魂空物品牌堆代表态");
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-event-choice-decline").click();
    await waitForPhysicalDiceSettled(page.getByTestId("betrayal-recent-roll-panel"));
    await page.getByTestId("betrayal-discovery-continue").click({ timeout: 10000 });
    await expect.poll(async () => (await readCurrentCore(page)).latestDiscovery?.detail).toContain("物品牌堆已空");
    const result = await readCurrentCore(page);
    expect(result.deckCounts.item).toBe(0);
    expect(result.currentExplorer.inventory).toHaveLength(0);
    await saveScreenshot(page, "temp/betrayal-p3-ghost-empty-item.jpg");
  });

  for (const eventName of ["轮到约拿了", "游魂"] as const) {
    test(`${eventName}选择物品后显示弃置或埋葬结果`, async ({ page }) => {
      test.setTimeout(60000);
      const initial = createRuntimeCore();
      initial.drawOrder = ["event"];
      initial.eventOrder = [eventByName(eventName)];
      initial.deckCounts.event = 1;
      initial.possessionOrderByKind.item = initial.possessionOrderByKind.item.filter((card) => card.id !== "radio");
      initial.deckCounts.item = initial.possessionOrderByKind.item.length;
      const beforeCount = initial.deckCounts.item;
      initial.currentExplorer.inventory = [{ id: "radio", name: "头戴耳机", kind: "item" }];
      initial.currentExplorerInventory = [...initial.currentExplorer.inventory];
      pinGroundNorthToEventRoom(initial);
      let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
      core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
      await injectCore(page, core, `${eventName}选择物品代表态`);
      await page.getByTestId("betrayal-event-choice-card-radio").click();
      if (eventName === "游魂") await page.getByTestId("betrayal-event-choice-trait-might").click();
      await page.getByTestId("betrayal-event-choice-confirm").click();
      await expect.poll(async () => (await readCurrentCore(page)).pendingEventChoice).toBeNull();
      const expectedVerb = eventName === "游魂" ? "埋葬" : "弃置";
      await expect.poll(async () => (await readCurrentCore(page)).latestDiscovery?.detail).toContain(`${expectedVerb}头戴耳机`);
      const result = await readCurrentCore(page);
      expect(result.currentExplorer.inventory.some((card) => card.id === "radio")).toBe(false);
      expect(result.deckCounts.item).toBe(beforeCount + (eventName === "游魂" ? 1 : 0));
      if (eventName === "游魂") expect(result.possessionOrderByKind.item.at(-1)?.id).toBe("radio");
      await saveScreenshot(page, `temp/betrayal-p3-${eventName}-item-feedback.jpg`);
    });

    test(`${eventName}没有合格物品时提示并可继续`, async ({ page }) => {
      const initial = createRuntimeCore();
      initial.drawOrder = ["event"];
      initial.eventOrder = [eventByName(eventName)];
      initial.deckCounts.event = 1;
      initial.currentExplorer.inventory = eventName === "轮到约拿了" ? [{ id: "hunting-knife", name: "砍刀", kind: "item" }] : [];
      initial.currentExplorerInventory = [...initial.currentExplorer.inventory];
      pinGroundNorthToEventRoom(initial);
      let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
      core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
      await injectCore(page, core, `${eventName}无合格物品代表态`);
      const choice = page.getByTestId("betrayal-event-choice-panel");
      await expect(choice).toContainText("没有符合条件的物品，请选择另一项继续");
      await expect(page.getByTestId("betrayal-event-choice-confirm")).toBeDisabled();
      await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99]);
      await page.getByTestId("betrayal-event-choice-decline").click();
      await expect.poll(async () => (await readCurrentCore(page)).pendingEventChoice).toBeNull();
      if (eventName === "轮到约拿了") {
        await expect.poll(async () => (await readCurrentCore(page)).pendingDamageAllocation?.damageKind).toBe("mental");
      } else {
        await waitForPhysicalDiceSettled(page.getByTestId("betrayal-recent-roll-panel"));
        await page.getByTestId("betrayal-discovery-continue").click({ timeout: 15000 });
        await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.inventory.length).toBe(1);
      }
      await saveScreenshot(page, `temp/betrayal-p3-no-item-${eventName === "游魂" ? "ghost" : "jonah"}.jpg`);
    });
  }

  test("祝福房间事件检定显示额外骰子来源", async ({ page }) => {
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [eventByName("摇曳灯光")];
    core.deckCounts.event = 1;
    pinGroundNorthToEventRoom(core);
    let eventCore = applyBetrayalCommand(core, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    eventCore = applyBetrayalCommand(eventCore, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' });
    eventCore.rooms = eventCore.rooms.map((room) => room.id === eventCore.currentExplorer.roomId
      ? { ...room, markerTokens: [...(room.markerTokens ?? []), "blessing"] } : room);
    await injectCore(page, eventCore, "祝福房间事件检定代表态");
    const choice = page.getByTestId("betrayal-event-choice-panel");
    await expect(choice).toHaveAttribute("aria-label", "摇曳灯光");
    await page.getByTestId("betrayal-event-choice-trait-speed").click();
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(page.getByTestId("betrayal-recent-roll-modifier-effect")).toContainText("祝福");
    const result = await readCurrentCore(page);
    expect(result.recentRoll?.roomBlessingExtraDice).toBe(1);
    await saveScreenshot(page, "temp/betrayal-p3-blessing-event-roll.jpg");
  });

  test('地狱蝙蝠无相邻目标时提示并留在原地', async ({ page }) => {
    const initial = createRuntimeCore();
    initial.drawOrder = ['event'];
    initial.eventOrder = [eventByName('地狱蝙蝠')];
    initial.deckCounts.event = 1;
    pinGroundNorthToEventRoom(initial);
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' },
      100, createBetrayalScriptedRandom(3, 3, 3, 3));
    core.rooms = core.rooms.map((room) => room.id === core.currentExplorer.roomId
      ? { ...room, connectedRoomIds: [], doorways: room.doorways.map((doorway) => ({ ...doorway, connectsToRoomId: undefined })) } : room);
    await injectCore(page, core, '地狱蝙蝠无相邻目标代表态');
    const rollConfirm = page.getByTestId('betrayal-roll-continue');
    if (await rollConfirm.isVisible()) await rollConfirm.click();
    await expect(page.getByTestId('betrayal-event-target-instruction')).toContainText('没有符合条件的目标板块');
    await saveScreenshot(page, 'temp/betrayal-p3-bats-no-target.jpg');
    await page.getByTestId('betrayal-event-choice-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).pendingEventChoice).toBeNull();
    const settled = await readCurrentCore(page);
    expect(settled.currentExplorer.roomId).toBe('ground-north');
    expect(settled.latestDiscovery?.detail).toContain('没有可选的相邻板块');
  });

  test("地狱蝙蝠不能把跨区域秘密通道当作相邻板块", async ({ page }) => {
    const initial = createRuntimeCore();
    initial.drawOrder = ["event"];
    initial.eventOrder = [eventByName("地狱蝙蝠")];
    initial.deckCounts.event = 1;
    pinGroundNorthToEventRoom(initial);
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' }, 100, createBetrayalScriptedRandom(3, 3, 3, 3));
    core.rooms = core.rooms.map((room) => room.id === core.currentExplorer.roomId || room.id === 'basement-landing'
      ? { ...room, markerTokens: ['secretPassage'] } : room);
    await injectCore(page, core, "地狱蝙蝠秘密通道目标代表态");
    const rollConfirm = page.getByTestId("betrayal-roll-continue");
    if (await rollConfirm.isVisible()) {
      await expect(rollConfirm).toBeEnabled();
      await rollConfirm.click();
    }
    await expect(page.getByTestId("betrayal-event-target-instruction")).toContainText("秘密通道两端不视为相邻");
    await expect(page.getByTestId("betrayal-room-entrance-hall")).toHaveAttribute("title", "该板块不符合当前事件的区域或相邻条件。");
    await expect(page.getByTestId("betrayal-room-floor-down")).toBeDisabled({ timeout: 15000 });
    expect((await readCurrentCore(page)).currentExplorer.roomId).toBe("ground-north");
    await saveScreenshot(page, "temp/betrayal-p3-bats-invalid-passage.jpg");
    await page.getByTestId("betrayal-room-hallway").click();
    await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.roomId).toBe("hallway");
  });

  for (const eventCase of [
    { name: "秘密升降机", hint: "其他区域中已发现", target: "upper-landing", upper: true },
    { name: "花团锦簇", hint: "已发现温室时须选择温室", target: "hallway", upper: false },
    { name: "一声呼救", hint: "当前区域中已发现", target: "hallway", upper: false },
  ] as const) {
    test(`${eventCase.name}说明合法目标并从地图选择`, async ({ page }) => {
      const initial = createRuntimeCore();
      initial.drawOrder = ["event"];
      initial.eventOrder = [eventByName(eventCase.name)];
      initial.deckCounts.event = 1;
      pinGroundNorthToEventRoom(initial);
      let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
      core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' }, 100, createBetrayalScriptedRandom(3, 3, 3, 3));
      await injectCore(page, core, `${eventCase.name}目标选择代表态`);
      const rollConfirm = page.getByTestId("betrayal-roll-continue");
      if (await rollConfirm.isVisible()) {
        await expect(rollConfirm).toBeEnabled();
        await rollConfirm.click();
      }
      await expect(page.getByTestId("betrayal-event-target-instruction")).toContainText(eventCase.hint);
      if (eventCase.upper) await page.getByTestId("betrayal-room-floor-up").click();
      await page.getByTestId(`betrayal-room-${eventCase.target}`).click();
      if (eventCase.name === "花团锦簇") {
        await expect(page.getByTestId("betrayal-event-choice-panel")).toBeVisible();
        const beforeMight = (await readCurrentCore(page)).currentExplorer.traitTracks.might.position;
        await page.getByTestId("betrayal-event-choice-damage-might-increase").click();
        await page.getByTestId("betrayal-event-choice-confirm").click();
        await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.roomId).toBe(eventCase.target);
        expect((await readCurrentCore(page)).currentExplorer.traitTracks.might.position).toBe(beforeMight - 1);
      } else {
        await expect.poll(async () => (await readCurrentCore(page)).currentExplorer.roomId).toBe(eventCase.target);
        expect((await readCurrentCore(page)).pendingCardResolutionQueue).toEqual([]);
        await expect(page.getByTestId("betrayal-discovery-panel")).toBeHidden();
        await expect(page.getByTestId("betrayal-action-endTurn")).toBeEnabled();
      }
      await saveScreenshot(page, `${process.env.CODEX_ARTIFACT_DIR ?? test.info().outputDir}/betrayal-p3-event-target-${eventCase.name}.jpg`);
    });
  }

  test("着火的人依次结算物理和精神伤害", async ({ page }) => {
    const initial = createRuntimeCore();
    initial.drawOrder = ["event"];
    initial.eventOrder = [eventByName("着火的人")];
    initial.deckCounts.event = 1;
    setCurrentExplorerVisibleTrait(initial, 'sanity', 1);
    setCurrentExplorerVisibleTrait(initial, 'might', 5);
    setCurrentExplorerVisibleTrait(initial, 'knowledge', 5);
    pinGroundNorthToEventRoom(initial);
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' }, 100, createBetrayalScriptedRandom(1, 3, 2));
    expect(core.pendingDamageAllocation).toMatchObject({ damageKind: 'physical', amount: 2 });
    await injectCore(page, core, "着火的人双伤害代表态");
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    if (await roll.isVisible()) {
      await waitForPhysicalDiceSettled(roll);
      const confirmRoll = page.getByTestId('betrayal-roll-continue');
      if (await confirmRoll.isVisible()) await confirmRoll.click({ timeout: 15000 });
    }
    await expect(page.getByTestId('betrayal-damage-allocation-panel')).toBeVisible();
    await expect.poll(async () => (await readCurrentCore(page)).pendingDamageAllocation?.damageKind).toBe('physical');
    await page.getByTestId('betrayal-damage-allocation-trait-might-increase').click();
    await page.getByTestId('betrayal-damage-allocation-trait-might-increase').click();
    await saveScreenshot(page, 'temp/betrayal-p3-burning-physical.jpg');
    await page.getByTestId('betrayal-damage-allocation-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).pendingDamageAllocation?.damageKind).toBe('mental');
    await page.getByTestId('betrayal-damage-allocation-trait-knowledge-increase').click();
    await saveScreenshot(page, 'temp/betrayal-p3-burning-mental.jpg');
    await page.getByTestId('betrayal-damage-allocation-confirm').click();
    const settled = await readCurrentCore(page);
    expect(settled.pendingDamageAllocation).toBeNull();
    expect(settled.currentExplorer.traitTracks.might.position).toBe(core.currentExplorer.traitTracks.might.position - 2);
    expect(settled.currentExplorer.traitTracks.knowledge.position).toBe(core.currentExplorer.traitTracks.knowledge.position - 1);
  });

  test('着火的人减伤后头骨获救并确认再分配精神伤害代表态', async ({ page }) => {
    const initial = createRuntimeCore();
    initial.phase = 'haunt';
    initial.scenarioRuntime.hauntTriggered = true;
    initial.scenarioRuntime.hauntCardNumber = 1;
    initial.scenarioRuntime.hauntScenarioCardId = 'crimson-jack-returns';
    initial.scenarioRuntime.traitorPlayerId = '2';
    initial.drawOrder = ['event'];
    initial.eventOrder = [eventByName('着火的人')];
    initial.deckCounts.event = 1;
    setCurrentExplorerVisibleTrait(initial, 'sanity', 1);
    initial.currentExplorer.traitTracks.might = { ...initial.currentExplorer.traitTracks.might,
      values: [1], position: 0, startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0 };
    initial.currentExplorer.traits.might = 1;
    initial.currentExplorerTraits = { ...initial.currentExplorer.traits };
    initial.currentExplorer.inventory = [
      { id: 'armor', name: '盔甲', kind: 'omen' },
      { id: 'skull', name: '头骨', kind: 'omen' },
      { id: 'rope', name: '兔脚', kind: 'item' },
    ];
    initial.currentExplorerInventory = initial.currentExplorer.inventory.map((card) => ({ ...card }));
    pinGroundNorthToEventRoom(initial);
    let core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.MOVE_TO_ROOM, '0', { roomId: 'hallway' });
    core = applyBetrayalCommand(core, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'ground-north' }, 100, createBetrayalScriptedRandom(1, 3, 2));
    expect(core.pendingDamageAllocation).toMatchObject({ damageKind: 'physical', amount: 1, originalAmount: 2 });
    await injectCore(page, core, '着火的人减伤与头骨队列代表态');
    const roll = page.getByTestId('betrayal-recent-roll-panel');
    if (await roll.isVisible()) {
      await waitForPhysicalDiceSettled(roll);
      const continueRoll = page.getByTestId('betrayal-roll-continue');
      if (await continueRoll.isVisible()) await continueRoll.click();
    }
    await setHarnessRandomQueue(page, [0.99, 0, 0]);
    await resolveVisibleDamageAllocation(page, ['might']);
    await expect(roll).toBeVisible();
    await waitForPhysicalDiceSettled(roll);
    expect((await readCurrentCore(page)).pendingDamageAllocation).toBeNull();
    await page.getByTestId('betrayal-inventory-rope').click();
    await page.getByTestId('betrayal-house-dice-reroll-target-1').click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId('betrayal-roll-modifier-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).scenarioRuntime.deadExplorerPlayerIds.includes('0')).toBe(false);
    expect((await readCurrentCore(page)).pendingDamageAllocation).toBeNull();
    await saveScreenshot(page, 'temp/betrayal-p4-burning-skull-before-confirm.jpg');
    await page.getByTestId('betrayal-roll-continue').click();
    await expect.poll(async () => (await readCurrentCore(page)).pendingDamageAllocation?.damageKind).toBe('mental');
    await saveScreenshot(page, 'temp/betrayal-p4-burning-mental.jpg');
    await resolveVisibleDamageAllocation(page, ['knowledge']);
    await expect.poll(async () => (await readCurrentCore(page)).pendingDamageAllocation).toBeNull();
  });

  test("秘密通道事件无第二目标时提示并结算其他效果", async ({ page }) => {
    const initial = createRuntimeCore();
    initial.drawOrder = ['event'];
    initial.eventOrder = [eventByName('一条秘密通道')];
    initial.deckCounts.event = 1;
    initial.currentExplorer.roomId = 'basement-landing';
    initial.activeRoomId = 'basement-landing';
    initial.rooms = initial.rooms.map((room) => room.id === 'basement-landing'
      ? { ...room, markerTokens: ['secretPassage'] } : room);
    const chasm = BETRAYAL_DISCOVERY_POOLS.roomDiscoveryByFloor.basement.find((room) => room.visualId === 'chasm')!;
    initial.roomDiscoveryDeck = [{ floor: 'basement', room: cloneGroundRoomTemplate(chasm) }];
    initial.roomDiscoveryOrderByFloor.basement = [cloneGroundRoomTemplate(chasm)];
    const core = applyBetrayalCommand(initial, BETRAYAL_COMMANDS.EXPLORE_ROOM, '0', { roomId: 'basement-east' }, 100, createBetrayalScriptedRandom(1, 1, 1, 1));
    const beforeSanity = core.currentExplorer.traitTracks.sanity.position;
    await injectCore(page, core, '秘密通道无第二目标代表态');
    const rollConfirm = page.getByTestId('betrayal-roll-continue');
    if (await rollConfirm.isVisible()) {
      await expect(rollConfirm).toBeEnabled();
      await rollConfirm.click({ timeout: 15000 });
    }
    await expect(page.getByTestId('betrayal-event-target-instruction')).toContainText('没有符合条件的目标板块');
    await saveScreenshot(page, 'temp/betrayal-p3-secret-passage-no-target.jpg');
    await expect(page.getByTestId('betrayal-event-choice-confirm')).toBeEnabled();
    await page.getByTestId('betrayal-event-choice-confirm').click();
    await expect.poll(async () => (await readCurrentCore(page)).pendingEventChoice).toBeNull();
    const settled = await readCurrentCore(page);
    expect(settled.rooms.find((room) => room.id === 'basement-east')?.markerTokens).toContain('secretPassage');
    expect(settled.currentExplorer.traitTracks.sanity.position).toBe(beforeSanity - 1);
    expect(settled.latestDiscovery?.detail).toContain('没有符合条件的目标板块');
  });

  test("真实开局结算后允许注入代表态，且之后的目标操作由玩家完成", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-settlement-safe-representative-state",
    );
    const screenshotBase = `${EVIDENCE_DIR}/状态注入边界`;
    await expect(page.getByTestId("betrayal-character-select-screen")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-start-scenario-opening-stage")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(page.getByTestId("betrayal-room-occupant-hallway-0")).toBeVisible();
    await expect(page.getByTestId("betrayal-board")).toHaveAttribute(
      "data-betrayal-visual-busy",
      "false",
    );
    const settledCore = await assertReadyForStateInjection(page, "脑状食品玩家链");
    expect(settledCore.currentExplorer.roomId).toBe("hallway");
    await saveScreenshot(page, `${screenshotBase}-01-玩家移动到门厅走廊后牌桌稳定.jpg`);

    const representativeCore = { ...settledCore };
    representativeCore.eventOrder = [eventByName("脑状食品")];
    representativeCore.deckCounts = {
      ...representativeCore.deckCounts,
      event: 1,
    };
    representativeCore.drawOrder = ["event"];
    pinGroundNorthToEventRoom(representativeCore);
    await injectCore(page, representativeCore, "脑状食品玩家移动结算后准备探索");

    await expect(page.getByTestId("betrayal-room-ground-north")).toHaveAccessibleName(
      /未探索.*一层.*可探索/,
    );
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-02-未知事件房可探索.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await page.getByTestId("betrayal-room-ground-north").click();
    const placementPanel = page.getByTestId("betrayal-room-placement-panel");
    await expect(placementPanel).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-04-玩家选择未知房间等待放置确认.jpg`);

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-room-placement-confirm").click();
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible();
    await expect(discoveryPanel).toHaveAttribute("aria-label", /事件牌 脑状食品/);
    await expect(discoveryPanel.getByTestId("betrayal-discovery-card-front-atlas")).toBeVisible();
    await expect(discoveryPanel.getByTestId("betrayal-discovery-detail")).toContainText(
      "事件牌已公开，等待投掷",
    );
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    await saveScreenshot(page, `${screenshotBase}-05-脑状食品翻出等待玩家投掷.jpg`);

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    let eventRollStarted = false;
    const rollingFramePromise = waitForVisibleRollingDiceFrame(
      page,
      rollPanel,
      "状态注入边界-脑状食品",
      `${screenshotBase}-06-脑状食品骰子真实滚动中.jpg`,
      () => eventRollStarted,
    );
    await eventRollStart.click();
    eventRollStarted = true;
    await expect(rollPanel).toBeVisible();
    const { screenshot: rollingScreenshot, state: rollingState } =
      await rollingFramePromise;
    expect(rollingState.motion).toBe("rolling");
    expect(rollingState.resultStage).toBe(false);
    expect(rollingState.total).toBe(false);
    expect(rollingState.outcome).toBe(false);
    expect(rollingState.discoveryContinueVisible).toBe(false);
    expect(rollingState.rollContinueVisible).toBe(false);
    await expect(rollPanel).toContainText("力量检定");

    await waitForPhysicalDiceSettled(rollPanel);
    const rollCore = await readCurrentCore(page);
    const rollTotal = rollCore.recentRoll?.dice.reduce((sum, value) => sum + value, 0) ?? 0;
    expect(rollTotal, "脑状食品达到奖励属性分支所需的5点阈值").toBeGreaterThanOrEqual(5);
    await expect(rollPanel).toContainText(`总点数 ${rollTotal}`);
    await expect(rollPanel).toContainText("获得 1 点力量或速度");
    const rollContinue = discoveryPanel.getByTestId("betrayal-discovery-continue");
    await expect(rollContinue).toBeVisible();
    await expect(rollContinue).toBeEnabled();
    const settledScreenshot = await saveScreenshot(
      page,
      `${screenshotBase}-07-脑状食品骰子停稳等待玩家确认.jpg`,
      { waitMs: 300 },
    );
    expect(Buffer.compare(rollingScreenshot, settledScreenshot)).not.toBe(0);

    await rollContinue.click();
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "脑状食品");
    await expect(page.getByTestId("betrayal-event-choice-trait-might")).toBeVisible();
    await expect(page.getByTestId("betrayal-event-choice-trait-speed")).toBeVisible();
    await expect(page.getByTestId("betrayal-event-choice-confirm")).toBeDisabled();
    await saveScreenshot(page, `${screenshotBase}-08-玩家确认检定后选择力量或速度.jpg`);

    const speedBeforeCore = await readCurrentCore(page);
    const speedBeforePosition = speedBeforeCore.currentExplorer.traitTracks.speed.position;
    await page.getByTestId("betrayal-event-choice-trait-speed").click();
    await expect(page.getByTestId("betrayal-event-choice-confirm")).toBeEnabled();
    await saveScreenshot(page, `${screenshotBase}-09-速度候选已高亮等待确认.jpg`);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden();
    await expect(discoveryPanel).toBeVisible();
    const resultCore = await readCurrentCore(page);
    expect(resultCore.currentExplorer.traitTracks.speed.position).toBe(
      speedBeforePosition + 1,
    );
    expect(resultCore.currentExplorer.traits.speed).toBe(5);
    await expect(discoveryPanel.getByTestId("betrayal-discovery-detail")).toContainText("速度 +1");
    await saveScreenshot(page, `${screenshotBase}-10-玩家选择速度后属性加一结果可见.jpg`);

    await discoveryPanel.getByTestId("betrayal-discovery-continue").click();
    await expect(discoveryPanel).toHaveCount(0);
    await expect(eventChoicePanel).toHaveCount(0);
    await expect(page.getByTestId("betrayal-board")).toHaveAttribute(
      "data-betrayal-visual-busy",
      "false",
    );
    const finalCore = await readCurrentCore(page);
    expect(finalCore.phase).toBe("preHaunt");
    expect(finalCore.currentPlayer).toBe("0");
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeEnabled();
    await saveScreenshot(page, `${screenshotBase}-11-结果关闭并返回可操作牌桌.jpg`);
    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-settlement-safe-representative-state", diagnostics },
    ]);
  });

  test("真实开局结算后注入三人真人代表态，连续发现由当前玩家逐张关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-sequential-discovery-results-after-end-turn",
    );
    const screenshotBase = `${EVIDENCE_DIR}/_temporary/${Date.now()}-连续发现结果`;
    await startBetrayalScenarioFromRealEntry(page, null);
    const settledOpeningCore = await assertReadyForStateInjection(
      page,
      "连续发现测试的真实剧本开局",
      "0",
    );
    expect(settledOpeningCore.pendingCardResolutionQueue ?? []).toHaveLength(0);
    await saveScreenshot(page, `${screenshotBase}-00-真实剧本开局结算后的牌桌.jpg`);

    const threePlayerRepresentativeCore = createRuntimeCore();
    expect(threePlayerRepresentativeCore.phase).toBe("preHaunt");
    expect(threePlayerRepresentativeCore.currentPlayer).toBe("0");
    expect(threePlayerRepresentativeCore.playerIds).toEqual(["0", "1", "2"]);
    threePlayerRepresentativeCore.seatControllers = Object.fromEntries(
      threePlayerRepresentativeCore.playerIds.map((playerId) => [
        playerId,
        { type: "human" as const },
      ]),
    );
    await injectCore(page, threePlayerRepresentativeCore);
    const readyRepresentativeCore = await assertReadyForStateInjection(
      page,
      "三人真人连续发现代表态",
      "0",
    );
    await saveScreenshot(page, `${screenshotBase}-01-三人真人代表态玩家零可结束回合.jpg`);
    const firstDiscovery: BetrayalDiscoverySummary = {
      kind: "event",
      title: "外星几何",
      summary: "即时生效",
      detail: "知识检定 5：你看懂了；知识 +1。",
      tone: "accent",
    };
    const secondDiscovery: BetrayalDiscoverySummary = {
      kind: "event",
      title: "标本剥制",
      summary: "即时生效",
      detail: "把这张卡交给当前探险者阅读。",
      tone: "accent",
    };
    const thirdDiscovery: BetrayalDiscoverySummary = {
      kind: "event",
      title: "蜘蛛！",
      summary: "选择结算",
      detail: "神志检定后选择神志或速度奖励。",
      tone: "accent",
    };
    const firstRoll: BetrayalRecentRollState = {
      id: "queued-roll-alien-geometry",
      kind: "eventTraitCheck",
      playerId: "1",
      sourceTitle: "外星几何",
      trait: "knowledge",
      rollLabel: "知识检定",
      dice: [0, 1, 0],
      passiveBonus: 0,
      latestLabel: "知识 +1",
      consumedRabbitFootCardIds: [],
      branchThresholds: [
        {
          min: 1,
          label: "知识 +1",
          effect: {
            mode: "trait",
            trait: "knowledge",
            amount: 1,
            recommendedAction: "endTurn",
          },
        },
      ],
    };
    const secondRoll: BetrayalRecentRollState = {
      id: "queued-roll-taxidermy",
      kind: "eventTraitCheck",
      playerId: "1",
      sourceTitle: "标本剥制",
      trait: "might",
      rollLabel: "力量检定",
      dice: [2, 1, 1],
      passiveBonus: 0,
      latestLabel: "没有受伤",
      consumedRabbitFootCardIds: [],
    };
    const thirdRoll: BetrayalRecentRollState = {
      id: "queued-roll-spider-current",
      kind: "eventTraitCheck",
      playerId: "1",
      sourceTitle: "蜘蛛！",
      trait: "sanity",
      rollLabel: "神志检定",
      dice: [2, 2, 1],
      passiveBonus: 0,
      latestLabel: "获得 1 点神志或速度",
      consumedRabbitFootCardIds: [],
    };

    const openingCore = readyRepresentativeCore;
    expect(openingCore.phase).toBe("preHaunt");
    expect(openingCore.currentPlayer).toBe("0");
    await page.getByTestId("betrayal-action-endTurn").click();
    await expect
      .poll(
        async () => {
          const core = await readCurrentCore(page);
          return {
            currentPlayer: core.currentPlayer,
            currentExplorerPlayerId: core.currentExplorer.playerId,
          };
        },
        {
          message: "必须先从我方结束回合进入其他玩家行动",
          timeout: 10000,
        },
      )
      .toEqual({
        currentPlayer: "1",
        currentExplorerPlayerId: "1",
      });
    await assertReadyForStateInjection(page, "玩家 1 的第一张发现结果", "1");

    await injectLatestDiscoverySync(
      page,
      await readCurrentCore(page),
      firstDiscovery,
      "1",
      "外星几何",
      firstRoll,
    );
    await expectQueuedDiscoveryReadable(page, "外星几何", "知识 +1", "第一张");
    await expectQueuedDiscoveryRoll(page, {
      label: "第一张",
      sourceTitle: "外星几何",
      rollLabel: "知识检定",
      totalText: "总点数 1",
      diceValues: "0,1,0",
    });
    await saveScreenshot(page, `${screenshotBase}-02-玩家一发现结果持续可读.jpg`);
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    const firstClosedCore = await assertReadyForStateInjection(
      page,
      "玩家一关闭发现展示后的牌桌",
      "1",
    );
    expect(firstClosedCore.currentPlayer).toBe("1");
    await page.getByTestId("betrayal-action-endTurn").click();
    await expect
      .poll(async () => (await readCurrentCore(page)).currentPlayer, {
        message: "玩家一必须通过结束回合真实交给玩家二",
        timeout: 10000,
      })
      .toBe("2");
    const secondTurnCore = await assertReadyForStateInjection(
      page,
      "玩家一结束回合后的牌桌",
      "2",
    );

    await injectLatestDiscoverySync(
      page,
      secondTurnCore,
      secondDiscovery,
      "2",
      "标本剥制",
      { ...secondRoll, playerId: "2" },
    );
    await expectQueuedDiscoveryReadable(page, "标本剥制", "当前探险者", "第二张");
    await expectQueuedDiscoveryRoll(page, {
      label: "第二张",
      sourceTitle: "标本剥制",
      rollLabel: "力量检定",
      totalText: "总点数 4",
      diceValues: "2,1,1",
    });
    await saveScreenshot(page, `${screenshotBase}-03-玩家二发现结果持续可读.jpg`);
    await page.getByTestId("betrayal-discovery-continue").click();

    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    const secondClosedCore = await assertReadyForStateInjection(
      page,
      "玩家二关闭发现展示后的牌桌",
      "2",
    );
    expect(secondClosedCore.currentPlayer).toBe("2");
    await page.getByTestId("betrayal-action-endTurn").click();
    await expect
      .poll(async () => (await readCurrentCore(page)).currentPlayer, {
        message: "玩家二必须通过结束回合真实交回玩家零",
        timeout: 10000,
      })
      .toBe("0");
    const thirdTurnCore = await assertReadyForStateInjection(
      page,
      "玩家二结束回合后的牌桌",
      "0",
    );
    await injectLatestDiscoverySync(
      page,
      thirdTurnCore,
      thirdDiscovery,
      thirdTurnCore.currentPlayer,
      "蜘蛛",
      { ...thirdRoll, playerId: thirdTurnCore.currentPlayer },
    );
    await expectQueuedDiscoveryReadable(page, "蜘蛛！", "神志检定", "第三张");
    await expectQueuedDiscoveryRoll(page, {
      label: "第三张",
      sourceTitle: "蜘蛛！",
      rollLabel: "神志检定",
      totalText: "总点数 5",
      diceValues: "2,2,1",
      rabbitFootTargetsVisible: false,
    });
    await saveScreenshot(page, `${screenshotBase}-04-玩家零发现结果持续可读.jpg`);
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    const finalTurnCore = await readCurrentCore(page);
    await assertReadyForStateInjection(
      page,
      "玩家零关闭发现展示后的牌桌",
      "0",
    );
    expect(finalTurnCore.currentPlayer).toBe("0");
    await saveScreenshot(page, `${screenshotBase}-05-全部关闭后回到牌桌.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-sequential-discovery-results-after-end-turn", diagnostics },
    ]);
  });

  for (const eventCase of cases) {
    test(`${eventCase.title} 能在真实浏览器页面完成事件选择：${eventCase.screenshotSlug}`, async ({
      page,
    }) => {
      test.setTimeout(120000);
      const diagnostics = attachPageDiagnostics(
        page,
        `betrayal-event-choice-${eventCase.screenshotSlug}`,
      );
      const screenshotBase = `${EVIDENCE_DIR}/${eventCase.screenshotSlug}`;

      await injectCore(page, eventCase.buildCore());
      await expect(page.getByTestId("betrayal-board")).toBeVisible({
        timeout: 30000,
      });
      const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
      await expect(eventChoicePanel).toHaveAttribute(
        "aria-label",
        eventCase.title,
      );
      await expect(eventChoicePanel).toHaveAttribute(
        "data-layout",
        "main-stage",
      );
      await expect(eventChoicePanel).toHaveAttribute(
        "data-surface",
        "open-table",
      );
      await expect(
        page
          .getByTestId("betrayal-event-choice-card-front-atlas")
          .or(page.getByTestId("betrayal-event-choice-card-front-missing")),
      ).toBeVisible();
      if (eventCase.expectedRecentRollBeforeChoice) {
        const rollPanel = page.getByTestId("betrayal-recent-roll-panel");
        await expect(rollPanel).toBeVisible();
        await waitForPhysicalDiceSettled(rollPanel);
        for (const expectedRollText of eventCase.expectedRecentRollBeforeChoice) {
          await expect(rollPanel).toContainText(expectedRollText);
        }
      }
      if (eventCase.expectNoRecentRollBeforeChoice) {
        await expect(
          page.getByTestId("betrayal-recent-roll-panel"),
        ).toHaveCount(0);
      }
      const panelSurface = await eventChoicePanel.evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          backgroundColor: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          borderTopWidth: style.borderTopWidth,
        };
      });
      expect(panelSurface.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(panelSurface.backgroundImage).toBe("none");
      expect(panelSurface.borderTopWidth).toBe("0px");

      const optionMetrics = await page.evaluate(() => {
        const selectors = [
          'button[data-testid^="betrayal-event-choice-trait-"]',
          'button[data-testid^="betrayal-event-choice-damage-"]',
          'button[data-testid="betrayal-event-choice-confirm"]',
          'button[data-testid="betrayal-event-choice-decline"]',
        ];
        return selectors.flatMap((selector) =>
          Array.from(document.querySelectorAll<HTMLElement>(selector))
            .filter((element) => {
              const rect = element.getBoundingClientRect();
              const style = getComputedStyle(element);
              return (
                rect.width > 0 &&
                rect.height > 0 &&
                style.display !== "none" &&
                style.visibility !== "hidden"
              );
            })
            .map((element) => {
              const rect = element.getBoundingClientRect();
              const style = getComputedStyle(element);
              return {
                testId: element.dataset.testid ?? "",
                width: rect.width,
                height: rect.height,
                fontSize: Number.parseFloat(style.fontSize),
              };
            }),
        );
      });
      const roomTargetCount = await page
        .locator('[data-testid^="betrayal-room-event-choice-target-"]')
        .count();
      expect(
        optionMetrics.length + roomTargetCount,
        `${eventCase.title} 必须至少有一个真实可点击选择载体：面板选项或地图目标本体`,
      ).toBeGreaterThan(0);
      for (const metric of optionMetrics) {
        const isTraitButton =
          metric.testId.startsWith("betrayal-event-choice-trait-") ||
          metric.testId.startsWith("betrayal-event-choice-damage-");
        expect(
          metric.height,
          `${metric.testId} 高度不足，不是可读可点的大选项`,
        ).toBeGreaterThanOrEqual(isTraitButton ? 76 : 72);
        expect(
          metric.width,
          `${metric.testId} 宽度不足，不是可读可点的大选项`,
        ).toBeGreaterThanOrEqual(isTraitButton ? 168 : 160);
        expect(
          metric.fontSize,
          `${metric.testId} 字号不足，不是可读可点的大选项`,
        ).toBeGreaterThanOrEqual(isTraitButton ? 24 : 18);
      }
      await saveScreenshot(page, `${screenshotBase}-选择前.jpg`);

      if (eventCase.actionRandomQueue) {
        await setHarnessRandomQueue(page, eventCase.actionRandomQueue);
      }
      for (const [actionIndex, testId] of eventCase.actions.entries()) {
        if (testId === "betrayal-event-choice-confirm") {
          await expect(
            page.getByTestId(testId),
            `${eventCase.title} 选择完成后确认按钮必须可见且可用`,
          ).toBeEnabled();
          await saveScreenshot(
            page,
            `${screenshotBase}-选择确认前-${String(actionIndex + 1).padStart(2, "0")}.jpg`,
          );
        }
        await page.getByTestId(testId).click();
      }

      await expect(page.getByTestId("betrayal-event-choice-panel")).toBeHidden({
        timeout: 30000,
      });
      if (eventCase.expectDamageRollAfterChoice) {
        const damageRollPanel = page.getByTestId("betrayal-recent-roll-panel");
        await expect(damageRollPanel).toBeVisible({ timeout: 30000 });
        await waitForPhysicalDiceSettled(damageRollPanel);
        for (const expectedText of eventCase.expectedTexts) {
          await expect(
            damageRollPanel,
            `${eventCase.title} 伤害结算必须显示结果文本：${expectedText}`,
          ).toContainText(expectedText);
        }
        await saveScreenshot(page, `${screenshotBase}-伤害结果确认前.jpg`);
        await acknowledgeVisibleEventDamageRoll(
          page,
          `${eventCase.title} 伤害结果确认后必须回到牌桌`,
        );
        await expect(page.getByTestId("betrayal-board")).toBeVisible();
        await saveScreenshot(page, `${screenshotBase}-伤害确认后回牌桌.jpg`);
        assertNoFatalFrontendErrors([
          {
            label: `betrayal-event-choice-${eventCase.screenshotSlug}`,
            diagnostics,
          },
        ]);
        return;
      }
      const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
      await expect(discoveryPanel).toBeVisible();
      await settleVisibleDiscoveryRollIfPresent(page);
      await expectDiscoveryResolutionLedgerTraceOnly(
        discoveryPanel,
        `${eventCase.title} 结算结果`,
      );
      for (const expectedText of eventCase.expectedTexts) {
        await expect(
          page.locator("body"),
          `${eventCase.title} 结算后页面必须能读到结果文本：${expectedText}`,
        ).toContainText(expectedText);
      }
      if (eventCase.expectedRecentRollAfterChoice) {
        for (const expectedRollText of eventCase.expectedRecentRollAfterChoice) {
          await expect(
            page.locator("body"),
            `${eventCase.title} 结算后页面必须能读到检定结果文本：${expectedRollText}`,
          ).toContainText(expectedRollText);
        }
      }
      for (const testId of eventCase.expectedVisibleTestIds ?? []) {
        await expect(page.getByTestId(testId)).toBeVisible();
      }
      if (eventCase.title === "说“茄子”！") {
        await expect(
          page.getByTestId("betrayal-inventory-row-item"),
        ).toContainText("魔法相机");
      }
      await saveScreenshot(page, `${screenshotBase}-结算后.jpg`);
      assertNoFatalFrontendErrors([
        {
          label: `betrayal-event-choice-${eventCase.screenshotSlug}`,
          diagnostics,
        },
      ]);
    });
  }

  test("上古旧宅真实链路从探索翻牌到选择结算关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-上古旧宅-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/上古旧宅-完整链路`;
    const oldMansion = eventByName("上古旧宅");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [oldMansion];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        speed: 4,
        might: 4,
        knowledge: 4,
        sanity: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "上古旧宅");
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-trait-speed"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-might"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-03-事件牌翻出选择前.jpg`);

    await page.getByTestId("betrayal-event-choice-trait-might").click();
    await expect(
      page.getByTestId("betrayal-room-event-choice-target-hallway"),
    ).toBeVisible();
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-event-choice-damage-might"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-04-选择目标后待选伤害.jpg`);
    await setHarnessRandomQueue(page, [0.6, 0.6, 0.6, 0.6]);
    await page.getByTestId("betrayal-event-choice-damage-might-increase").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    await expect(
      page.locator("body"),
      "上古旧宅结算后页面必须能读到力量检定结果",
    ).toContainText("力量检定");
    await expect(page.locator("body")).toContainText("放置到门厅");
    await expect(page.locator("body")).toContainText("通用伤害 1（力量）");
    await saveScreenshot(page, `${screenshotBase}-05-结算后.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("betrayal-room-hallway")).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-06-关闭后.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-上古旧宅-完整链路", diagnostics },
    ]);
  });

  test("夜幕众星真实链路从探索翻牌到选择结算关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-夜幕众星-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/夜幕众星-完整链路`;
    const nightStars = eventByName("夜幕众星");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [nightStars];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "夜幕众星");
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-trait-might"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-speed"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-knowledge"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-sanity"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-03-事件牌翻出选择前.jpg`);

    await setHarnessRandomQueue(page, [0.1, 0.1, 0.1, 0.1]);
    await page.getByTestId("betrayal-event-choice-trait-knowledge").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    await expect(
      page.locator("body"),
      "夜幕众星结算后页面必须能读到知识检定结果",
    ).toContainText("知识检定");
    await expect(page.locator("body")).toContainText("治疗知识");
    await saveScreenshot(page, `${screenshotBase}-05-结算后.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("betrayal-room-hallway")).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-06-关闭后.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-夜幕众星-完整链路", diagnostics },
    ]);
  });

  test("肉质苔癣真实链路从探索翻牌到选择吸入投骰再选属性结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-肉质苔癣-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/肉质苔癣-完整链路`;
    const fleshMoss = eventByName("肉质苔癣");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [fleshMoss];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        might: 4,
        speed: 4,
        knowledge: 4,
        sanity: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "肉质苔癣");
    await expect(eventChoicePanel).toHaveAttribute(
      "data-surface",
      "open-table",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-trait-knowledge"),
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).toContainText("不吸入芳香");
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("大口吸入芳香");
    const initialSurface = await eventChoicePanel.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        borderTopWidth: style.borderTopWidth,
      };
    });
    expect(initialSurface.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(initialSurface.backgroundImage).toBe("none");
    expect(initialSurface.borderTopWidth).toBe("0px");
    const initialOptionMetrics = await page.evaluate(() =>
      ["betrayal-event-choice-decline", "betrayal-event-choice-confirm"].map(
        (testId) => {
          const element = document.querySelector<HTMLElement>(
            `[data-testid="${testId}"]`,
          );
          if (!element) {
            throw new Error(`缺少事件选项按钮：${testId}`);
          }
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            testId,
            width: rect.width,
            height: rect.height,
            fontSize: Number.parseFloat(style.fontSize),
          };
        },
      ),
    );
    for (const metric of initialOptionMetrics) {
      expect(metric.width, `${metric.testId} 宽度不足`).toBeGreaterThanOrEqual(
        160,
      );
      expect(metric.height, `${metric.testId} 高度不足`).toBeGreaterThanOrEqual(
        72,
      );
      expect(
        metric.fontSize,
        `${metric.testId} 字号不足`,
      ).toBeGreaterThanOrEqual(18);
    }
    await saveScreenshot(page, `${screenshotBase}-03-事件牌翻出可选择吸入.jpg`);

    await setHarnessRandomQueue(page, [3, 3]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toHaveCount(0);
    const rollPanel = page.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await expect(rollPanel).toContainText("投 2 颗骰子");
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(rollPanel).toContainText("总点数 4");
    await expect(rollPanel).toContainText("获得 1 点任意属性");
    await expect(
      page.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "2");
    await expect(
      page.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "4");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 2 });
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeEnabled();
    await saveScreenshot(page, `${screenshotBase}-04-吸入后投骰结果待确认.jpg`);
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(eventChoicePanel).toBeVisible();
    await expect(page.getByTestId("betrayal-event-choice-decline")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "肉质苔癣投骰后只剩属性奖励选择，不应再要求额外确认按钮",
    ).toHaveCount(0);
    for (const trait of ["might", "speed", "knowledge", "sanity"]) {
      await expect(
        page.getByTestId(`betrayal-event-choice-trait-${trait}`),
      ).toBeVisible();
    }
    const traitColors = await page.evaluate(() =>
      ["might", "speed", "knowledge", "sanity"].map((trait) => {
        const element = document.querySelector<HTMLElement>(
          `[data-testid="betrayal-event-choice-trait-${trait}"]`,
        );
        if (!element) {
          throw new Error(`缺少属性选项：${trait}`);
        }
        const style = getComputedStyle(element);
        return {
          trait,
          borderColor: style.borderColor,
          backgroundColor: style.backgroundColor,
          color: style.color,
        };
      }),
    );
    expect(
      new Set(traitColors.map((metric) => metric.borderColor)).size,
    ).toBeGreaterThan(1);
    expect(
      new Set(traitColors.map((metric) => metric.backgroundColor)).size,
    ).toBeGreaterThan(1);
    const scrollCheck = await eventChoicePanel
      .locator(".custom-scrollbar")
      .evaluate((node) => {
        const element = node as HTMLElement;
        element.scrollTop = element.scrollHeight;
        return {
          scrollTop: element.scrollTop,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
        };
      });
    expect(scrollCheck.scrollHeight).toBeGreaterThanOrEqual(
      scrollCheck.clientHeight,
    );
    await expect(
      page.getByTestId("betrayal-event-choice-trait-knowledge"),
    ).toBeVisible();
    const afterRollCore = await readCurrentCore(page);
    expect(afterRollCore.pendingEventChoice?.sourceTitle).toBe("肉质苔癣");
    expect(afterRollCore.pendingEventChoice?.effect.mode).toBe("chosenTrait");
    expect(afterRollCore.currentExplorer.traits.knowledge).toBe(4);
    expect(afterRollCore.recentRoll?.kind).toBe("eventDiceRoll");
    expect(afterRollCore.recentRoll?.dice).toEqual([2, 2]);
    await saveScreenshot(
      page,
      `${screenshotBase}-04-选择吸入后骰盘停稳并出现属性选项.jpg`,
    );

    const knowledgePositionBeforeChoice = (await readCurrentCore(page)).currentExplorer.traitTracks.knowledge.position;
    await page.getByTestId("betrayal-event-choice-trait-knowledge").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("知识 +1");
    await expect(page.getByTestId("betrayal-discovery-visible-detail")).toContainText(
      "知识 +1",
    );
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeEnabled();
    await expect(page.getByTestId("betrayal-discovery-continue")).toContainText(
      "确认",
    );
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.pendingEventChoice).toBeNull();
    expect(afterSettleCore.currentExplorer.traits.knowledge).toBe(4);
    expect(afterSettleCore.currentExplorer.traitTracks.knowledge.position).toBe(
      knowledgePositionBeforeChoice + 1,
    );
    expect(afterSettleCore.recentRoll?.sourceTitle).toBe("肉质苔癣");
    await saveScreenshot(
      page,
      `${screenshotBase}-05-选择知识奖励后结算结果可见.jpg`,
    );

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traitTracks.knowledge.position).toBe(
      knowledgePositionBeforeChoice + 1,
    );
    await saveScreenshot(page, `${screenshotBase}-06-关闭后回牌桌.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-肉质苔癣-完整链路", diagnostics },
    ]);
  });

  test("一瓶微尘真实链路从探索翻牌到选择作祟检定投骰结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-一瓶微尘-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/一瓶微尘-完整链路`;
    const dustyVial = eventByName("一瓶微尘");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [dustyVial];
    pinGroundNorthToEventRoom(core);
    core.deckCounts = { ...core.deckCounts, event: core.eventOrder.length };
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        might: 4,
        sanity: 4,
      },
      inventory: [
        { id: "omen-book", name: "书本", kind: "omen" },
        { id: "dog", name: "狗", kind: "omen" },
      ],
    };
    core.otherExplorers = core.otherExplorers.map((explorer) => ({
      ...explorer,
      roomId: "hallway",
      traits: {
        ...explorer.traits,
        knowledge: 5,
        sanity: 5,
      },
    }));
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "一瓶微尘");
    await expect(eventChoicePanel).toHaveAttribute(
      "data-surface",
      "open-table",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("进行作祟检定");
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).toContainText("跳过作祟检定");
    const initialSurface = await eventChoicePanel.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        borderTopWidth: style.borderTopWidth,
      };
    });
    expect(initialSurface.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(initialSurface.backgroundImage).toBe("none");
    expect(initialSurface.borderTopWidth).toBe("0px");
    const optionMetrics = await page.evaluate(() =>
      ["betrayal-event-choice-decline", "betrayal-event-choice-confirm"].map(
        (testId) => {
          const element = document.querySelector<HTMLElement>(
            `[data-testid="${testId}"]`,
          );
          if (!element) {
            throw new Error(`缺少事件选项按钮：${testId}`);
          }
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            testId,
            width: rect.width,
            height: rect.height,
            fontSize: Number.parseFloat(style.fontSize),
          };
        },
      ),
    );
    for (const metric of optionMetrics) {
      expect(metric.width, `${metric.testId} 宽度不足`).toBeGreaterThanOrEqual(
        160,
      );
      expect(metric.height, `${metric.testId} 高度不足`).toBeGreaterThanOrEqual(
        72,
      );
      expect(
        metric.fontSize,
        `${metric.testId} 字号不足`,
      ).toBeGreaterThanOrEqual(18);
    }
    const beforeChoiceCore = await readCurrentCore(page);
    expect(beforeChoiceCore.pendingEventChoice?.sourceTitle).toBe("一瓶微尘");
    expect(beforeChoiceCore.currentExplorer.traits.might).toBe(4);
    expect(beforeChoiceCore.currentExplorer.traits.sanity).toBe(4);
    const sanityPositionBeforeChoice = beforeChoiceCore.currentExplorer.traitTracks.sanity.position;
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出可选择作祟检定.jpg`,
    );

    await setHarnessRandomQueue(page, [0.1, 0.1, 0.1, 0.1, 0.1, 0.1]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible();
    await expectDiscoveryResolutionLedgerTraceOnly(
      discoveryPanel,
      "一瓶微尘作祟检定结算",
    );
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 一瓶微尘/,
    );
    await expect(page.getByTestId("betrayal-discovery-top-banner")).toHaveCount(
      0,
    );
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(rollPanel);
    const afterRollCore = await readCurrentCore(page);
    const rolledDice = afterRollCore.recentRoll?.dice ?? [];
    const rolledSubtotal = rolledDice.reduce((sum, pip) => sum + pip, 0);
    expect(rolledDice.length).toBeGreaterThan(0);
    expect(rolledDice.every((pip) => pip === 0)).toBe(true);
    await expect(rollPanel).toContainText(`总点数 ${rolledSubtotal}`);
    await expect(
      page.getByTestId("betrayal-discovery-continue"),
      "一瓶微尘结算必须给当前玩家提供确认入口",
    ).toBeEnabled();
    await expect(page.getByTestId("betrayal-discovery-continue")).toContainText(
      "确认",
    );
    const rollBreakdown = rollPanel.getByTestId(
      "betrayal-recent-roll-breakdown",
    );
    await expect(rollBreakdown).toContainText(`骰面合计 ${rolledSubtotal}`);
    await expect(rollBreakdown).toContainText("加值 0");
    await expect(rollBreakdown).toContainText(`总点数 ${rolledSubtotal}`);
    const diceGroup = discoveryPanel.getByTestId(
      "betrayal-house-dice-3d-group",
    );
    await expect(diceGroup).toHaveAttribute(
      "data-dice-count",
      String(rolledDice.length),
    );
    await expect(diceGroup).toHaveAttribute(
      "data-dice-rule-subtotal",
      String(rolledSubtotal),
    );
    const diceTraySurface = rollPanel.getByTestId(
      "betrayal-house-dice-tray-surface",
    );
    await expect(diceTraySurface).toHaveAttribute(
      "data-dice-tray-surface",
      "transparent",
    );
    await expectVisiblePhysicalDiceBox(rollPanel);
    await expectPhysicalDiceStableAfterSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, {
      minDiceCount: rolledDice.length,
    });
    expect(afterRollCore.pendingEventChoice).toBeNull();
    expect(afterRollCore.phase).toBe("preHaunt");
    expect(afterRollCore.scenarioRuntime.hauntTriggered).toBe(false);
    expect(afterRollCore.currentExplorer.traits.might).toBe(4);
    expect(afterRollCore.currentExplorer.traits.sanity).toBe(4);
    expect(afterRollCore.currentExplorer.traitTracks.sanity.position).toBe(
      sanityPositionBeforeChoice,
    );
    expect(afterRollCore.recentRoll?.sourceTitle).toBe("一瓶微尘");
    expect(afterRollCore.recentRoll?.rollLabel).toBe("作祟检定");
    await saveScreenshot(
      page,
      `${screenshotBase}-04-选择作祟检定后骰盘停稳.jpg`,
    );

    await expect(rollPanel).toContainText("总点数 0");
    await expect(rollPanel).toContainText("神志 +1");
    await expect(rollPanel).not.toContainText("力量 -1");
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await saveScreenshot(page, `${screenshotBase}-05-神志奖励结算结果可见.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traitTracks.sanity.position).toBe(
      sanityPositionBeforeChoice + 1,
    );
    await saveScreenshot(page, `${screenshotBase}-06-关闭后回牌桌.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-一瓶微尘-完整链路", diagnostics },
    ]);
  });

  test("物品和预兆由当前玩家确认后飞入获得者持有区", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-possession-gain-multi-view-confirmation",
    );
    const screenshotBase = `${CARD_CONFIRMATION_EVIDENCE_DIR}/全员确认与飞行`;
    const cases = [
      {
        kind: "item" as const,
        title: "急救包",
        cardId: "medical-kit",
        summary: "获得物品",
        detail: "已加入持有区：急救包",
        stepKind: "drawn-card" as const,
        kindLabel: "物品牌",
      },
      {
        kind: "omen" as const,
        title: "书本",
        cardId: "omen-book",
        summary: "获得预兆",
        detail: "已加入持有区：书本",
        stepKind: "drawn-card" as const,
        kindLabel: "预兆牌",
      },
    ];

    for (const cardCase of cases) {
      await assertReadyForStateInjection(
        page,
        `${cardCase.title}持有确认前的真实牌桌`,
      );
      await assertReadyForStateInjection(
        page,
        `${cardCase.title}确认段`,
      );
      const baseCore = createRuntimeCore();
      const inventoryCard = cardCase.cardId
        ? [{ id: cardCase.cardId, name: cardCase.title, kind: cardCase.kind }]
        : [];
      baseCore.currentExplorer = {
        ...baseCore.currentExplorer,
        traits: { ...baseCore.currentExplorer.traits, might: 4, sanity: 4 },
        inventory: inventoryCard,
      };
      baseCore.currentExplorerTraits = { ...baseCore.currentExplorer.traits };
      baseCore.currentExplorerInventory = inventoryCard;
      baseCore.latestDiscovery = {
        kind: cardCase.kind,
        title: cardCase.title,
        summary: cardCase.summary,
        detail: cardCase.detail,
        tone: "accent",
      };
      baseCore.latestDiscoveryOwnerPlayerId = "0";
      baseCore.pendingCardResolutionQueue = [{
        id: `e2e-${cardCase.kind}-resolution`,
        playerId: "0",
        requiredPlayerIds: ["0"],
        acknowledgedPlayerIds: [],
        deckKind: cardCase.kind,
        cardId: cardCase.cardId,
        cardName: cardCase.title,
        discoveryTitle: cardCase.title,
        stepKind: cardCase.stepKind,
        text: cardCase.detail,
        index: 1,
        total: 1,
      }];

      await injectCore(page, baseCore);
      const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
      await expect(discoveryPanel).toBeVisible();
      await expect(discoveryPanel).toHaveAttribute(
        "aria-label",
        new RegExp(cardCase.title),
      );
      await expect(
        discoveryPanel.getByTestId("betrayal-discovery-card-front-atlas"),
      ).toHaveAttribute("aria-label", cardCase.title);
      const confirm = page.getByTestId("betrayal-discovery-continue");
      await expect(confirm).toBeEnabled();
      await expect(confirm).toHaveText(
        cardCase.kind === "item" ? "返回牌桌" : "确认 0/1",
      );
      await saveScreenshot(
        page,
        `${screenshotBase}-${cardCase.kindLabel}-00-当前玩家确认前.jpg`,
      );

      await expect(
        page.getByTestId(`betrayal-inventory-${cardCase.cardId}`),
        `${cardCase.title}确认前不能提前显示在持有区`,
      ).toHaveCount(0);
      await confirm.click();
      if (cardCase.kind === "item" || cardCase.kind === "omen") {
        const kindLabel = cardCase.kind === "item" ? "物品" : "预兆";
        const gainTransitionBlocker = page.getByTestId(
          "betrayal-visual-transition-blocker",
        );
        await expect(gainTransitionBlocker).toBeVisible();
        await expect(gainTransitionBlocker).toHaveAttribute(
          "data-transition-kind",
          "possession-gain",
        );
        await expect(gainTransitionBlocker).toHaveAttribute(
          "data-transition-target-testid",
          "betrayal-explorer-figure-token-0",
        );
        await expect(gainTransitionBlocker).toHaveAttribute(
          "data-transition-ready",
          "true",
        );
        await expect(page.getByTestId("betrayal-board")).toHaveAttribute(
          "data-betrayal-visual-busy",
          "true",
        );
        await expect(
          page.getByTestId(`betrayal-inventory-${cardCase.cardId}`),
        ).toHaveCount(0);
        const gainTransition = page.locator(
          '[data-testid^="betrayal-visual-transition-transition-"]',
        );
        await expect(gainTransition).toBeVisible();
        await expect(gainTransition).toHaveAttribute(
          "data-transition-kind",
          "possession-gain",
        );
        await expect(gainTransition).toHaveAttribute(
          "data-transition-phase",
          "moving",
        );
        await expect(gainTransition).toHaveAttribute(
          "data-transition-token-visible",
          "true",
        );
        await saveScreenshot(
          page,
          `${screenshotBase}-${kindLabel}-01-当前玩家确认后飞行动画.jpg`,
        );
        await expect(gainTransitionBlocker).toHaveCount(0);
        await expect(page.getByTestId("betrayal-board")).toHaveAttribute(
          "data-betrayal-visual-busy",
          "false",
        );
        await expect(
          page.getByTestId(`betrayal-inventory-${cardCase.cardId}`),
        ).toBeVisible();
        const settledCore = await readCurrentCore(page);
        const recipient = [
          settledCore.currentExplorer,
          ...settledCore.otherExplorers,
        ].find((explorer) => explorer.playerId === "0");
        expect(
          recipient?.inventory.some((card) => card.id === cardCase.cardId),
          `${cardCase.title} 最终必须落到实际获得者玩家 0 的持有物状态`,
        ).toBe(true);
        await saveScreenshot(
          page,
          `${screenshotBase}-${kindLabel}-02-动画结束落入持有区.jpg`,
        );
      }
      await expect
        .poll(async () => (await readCurrentCore(page)).pendingCardResolutionQueue)
        .toEqual([]);
      await expect(discoveryPanel).toBeHidden();
      await expect(page.getByTestId("betrayal-board")).toBeVisible();
    }
    assertNoFatalFrontendErrors([
      { label: "betrayal-possession-gain-multi-view-confirmation", diagnostics },
    ]);
  });

  test("当前43张事件牌都能进入同一发现面板并由当前玩家真实确认收口", async ({
    page,
  }) => {
    test.setTimeout(240000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-card-confirmation-matrix",
    );

    for (const [index, event] of BETRAYAL_DISCOVERY_POOLS.events.entries()) {
      await assertReadyForStateInjection(
        page,
        `第 ${index + 1} 张事件牌确认前的真实牌桌`,
      );
      const core = createRuntimeCore();
      core.currentExplorer = {
        ...core.currentExplorer,
        roomId: "kitchen",
        inventory: [],
      };
      core.currentExplorerTraits = { ...core.currentExplorer.traits };
      core.currentExplorerInventory = [];
      core.latestDiscovery = {
        kind: "event",
        title: event.name,
        summary: "事件结算",
        detail: event.effect?.mode
          ? `事件效果：${event.effect.mode}`
          : "事件牌已公开，等待玩家确认",
        tone: "accent",
      };
      core.latestDiscoveryOwnerPlayerId = "0";
      core.pendingCardResolutionQueue = [{
        id: `e2e-event-matrix-${index}`,
        playerId: "0",
        requiredPlayerIds: ["0"],
        acknowledgedPlayerIds: [],
        deckKind: "event",
        cardName: event.name,
        discoveryTitle: event.name,
        stepKind: "event-effect",
        text: core.latestDiscovery.detail,
        index: 1,
        total: 1,
      }];

      await injectCore(page, core);
      const panel = page.getByTestId("betrayal-discovery-panel");
      await expect(panel, `事件牌「${event.name}」必须显示发现面板`).toBeVisible();
      await expect(panel).toHaveAttribute("aria-label", `事件牌 ${event.name}`);
      const confirm = panel.getByTestId("betrayal-discovery-continue");
      await expect(confirm).toBeEnabled();
      await expect(confirm).toContainText("确认");
      await confirm.click();

      await expect.poll(() => readCurrentCore(page)).toMatchObject({
        pendingCardResolutionQueue: [],
      });
      await expect(panel).toHaveCount(0);
    }

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-card-confirmation-matrix", diagnostics },
    ]);
  });

  test("一瓶微尘跳过作祟后由当前玩家关闭已结算结果", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-dusty-vial-decline-single-player-close",
    );
    const screenshotBase = `${EVIDENCE_DIR}/_temporary/${Date.now()}-一瓶微尘-跳过作祟-玩家关闭结果`;
    await assertReadyForStateInjection(page, "一瓶微尘跳过作祟选择前牌桌");

    const core = createPendingChoiceCore(
      "一瓶微尘",
      eventEffect("一瓶微尘"),
      {
        id: "e2e-dusty-vial-decline-single-player-close",
        acceptLabel: "进行作祟检定",
        declineLabel: "跳过作祟检定",
        traits: { might: 4, sanity: 4 },
      },
    );
    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveAttribute(
      "aria-label",
      "一瓶微尘",
    );
    await saveScreenshot(page, `${screenshotBase}-01-跳过作祟选择前.jpg`);
    await page.getByTestId("betrayal-event-choice-decline").click();
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 一瓶微尘/,
    );
    await expect(discoveryPanel).toContainText("力量 -1");
    await expect(discoveryPanel).toContainText("神志 +1");
    const resultCore = await readCurrentCore(page);
    expect(resultCore.pendingEventChoice).toBeNull();
    expect(resultCore.currentExplorer.traits.might).toBe(3);
    expect(resultCore.currentExplorer.traits.sanity).toBe(5);
    const close = discoveryPanel.getByTestId("betrayal-discovery-continue");
    await expect(close).toBeEnabled();
    await saveScreenshot(page, `${screenshotBase}-02-属性结算结果等待关闭.jpg`);
    await close.click();
    await expect(discoveryPanel).toHaveCount(0);
    await expect(page.getByTestId("betrayal-board")).toHaveAttribute(
      "data-betrayal-visual-busy",
      "false",
    );
    const closedCore = await readCurrentCore(page);
    expect(closedCore.pendingCardResolutionQueue).toEqual([]);
    expect(closedCore.currentExplorer.traits.might).toBe(3);
    expect(closedCore.currentExplorer.traits.sanity).toBe(5);
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-03-关闭结果返回可操作牌桌.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-dusty-vial-decline-single-player-close", diagnostics },
    ]);
  });

  test("一瓶微尘成功进入灰尘后可寻找解药并完成疾病交换同意", async ({
    page,
  }) => {
    test.setTimeout(180000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-一瓶微尘-灰尘成功链路",
    );
    await startBetrayalScenarioFromRealEntry(page, null);
    const screenshotBase = `${DUST_HAUNT_EVIDENCE_DIR}/_temporary/${Date.now()}-一瓶微尘-灰尘成功链路`;
    const dustyVial = eventByName("一瓶微尘");
    const settledCore = await assertReadyForStateInjection(
      page,
      "三名真人玩家真实开局结算后准备一瓶微尘",
    );
    const core: BetrayalCore = { ...settledCore };
    const hallway = core.rooms.find((room) => room.id === "hallway");
    if (!hallway) {
      throw new Error("灰尘 E2E 缺少门厅板块");
    }
    hallway.discoveryReward = "omen";
    core.drawOrder = ["event"];
    core.eventOrder = [dustyVial];
    core.deckCounts = { ...settledCore.deckCounts, event: core.eventOrder.length };
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        might: 4,
        knowledge: 5,
        sanity: 5,
      },
      inventory: [
        { id: "omen-book", name: "书本", kind: "omen" },
        { id: "dog", name: "狗", kind: "omen" },
        { id: "skull", name: "头骨", kind: "omen" },
      ],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-01-选择未知房间.jpg`);

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "一瓶微尘");
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("进行作祟检定");
    await saveScreenshot(
      page,
      `${screenshotBase}-02-一瓶微尘可选择作祟检定.jpg`,
    );

    await setHarnessRandomQueue(
      page,
      [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99],
    );
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    const dustRollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(dustRollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(dustRollPanel);
    await expect(discoveryPanel.getByTestId("betrayal-discovery-continue")).toBeVisible();
    await finalizePendingEventRollForAllPlayers(
      page,
      "一瓶微尘作祟检定结果必须由所有玩家确认后进入灰尘作祟牌桌",
    );
    await expect
      .poll(
        async () => {
          const nextCore = await readCurrentCore(page);
          return {
            phase: nextCore.phase,
            hauntCardNumber: nextCore.scenarioRuntime.hauntCardNumber,
            hasDust: Boolean(nextCore.scenarioRuntime.dust),
          };
        },
        {
          message: "一瓶微尘作祟检定成功后必须进入灰尘作祟牌桌",
          timeout: 10000,
        },
      )
      .toMatchObject({
        phase: "haunt",
        hauntCardNumber: 3,
        hasDust: true,
      });
    const currentHauntCore = await readCurrentCore(page);
    expect(currentHauntCore.phase).toBe("haunt");
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    expect(
      currentHauntCore.scenarioRuntime.dust?.sicknessTokensByPlayerId["0"],
    ).toHaveLength(3);
    const scenarioReaderDialog = page.getByTestId(
      "betrayal-scenario-reader-dialog",
    );
    await expect(
      scenarioReaderDialog,
      "灰尘作祟触发这个状态变化后必须承接一次剧本阅读，不能只把读法入口留在牌桌上",
    ).toBeVisible();
    await expect(
      scenarioReaderDialog.getByTestId("betrayal-scenario-opening-stage"),
    ).toBeVisible();
    await expect(
      scenarioReaderDialog.getByTestId("betrayal-scenario-opening-cinematic"),
    ).toBeVisible();
    await expect(scenarioReaderDialog).toContainText("剧本3");
    await expect(scenarioReaderDialog).toContainText("灰尘");
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await saveScreenshot(
      page,
      `${screenshotBase}-03-作祟成功后灰尘剧本阅读承接.jpg`,
    );
    await page.getByTestId("betrayal-scenario-reader-close").click();
    await expect(scenarioReaderDialog).toHaveCount(0);
    await expect(page.getByTestId("betrayal-open-scenario")).toBeVisible();
    await expect(
      page.getByTestId("betrayal-haunt-reveal-cue"),
      "剧本阅读已承接本次作祟揭示，关闭后不重复弹出横幅",
    ).toHaveCount(0);
    await expect(page.getByTestId("betrayal-dust-progress-strip")).toBeVisible();
    await expect(
      page.getByTestId("betrayal-action-use"),
      "关闭剧本后灰尘作祟主动作必须回到牌桌入口",
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-action-trade"),
      "关闭剧本后疾病交换入口必须回到牌桌动作区",
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-attack-weapon-selector")).toHaveCount(0);
    await expect(page.getByText("交换疾病").first()).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-03a-关闭剧本后回到牌桌并显示灰尘进度.jpg`);

    const dustActionCore = await readCurrentCore(page);
    dustActionCore.seatControllers = Object.fromEntries(
      dustActionCore.playerIds.map((playerId) => [
        playerId,
        { type: "human" as const },
      ]),
    );
    const hallwayAfterHaunt = dustActionCore.rooms.find(
      (room) => room.id === "hallway",
    );
    if (!hallwayAfterHaunt) {
      throw new Error("灰尘 E2E 成功态缺少门厅板块");
    }
    hallwayAfterHaunt.discoveryReward = "omen";
    hallwayAfterHaunt.state = "discovered";
    const dustExplorers = [
      dustActionCore.currentExplorer,
      ...dustActionCore.otherExplorers,
    ];
    const dustActor =
      dustExplorers.find((explorer) => explorer.playerId === "0") ??
      dustActionCore.currentExplorer;
    const currentActorId = dustActor.playerId;
    dustActionCore.currentExplorer = {
      ...dustActor,
      roomId: "hallway",
      traits: {
        ...dustActor.traits,
        knowledge: 5,
        sanity: 5,
      },
    };
    dustActionCore.otherExplorers = dustExplorers
      .filter((explorer) => explorer.playerId !== currentActorId)
      .map((explorer, index) => ({
        ...explorer,
        roomId: index === 0 ? "hallway" : explorer.roomId,
        traits: {
          ...explorer.traits,
          knowledge: Math.max(explorer.traits.knowledge, 5),
          sanity: Math.max(explorer.traits.sanity, 5),
        },
      }));
    dustActionCore.currentPlayer = currentActorId;
    dustActionCore.activeRoomId = "hallway";
    dustActionCore.currentExplorerTraits = {
      ...dustActionCore.currentExplorer.traits,
    };
    dustActionCore.currentExplorerInventory = [
      ...dustActionCore.currentExplorer.inventory,
    ];
    dustActionCore.movesRemaining = 4;
    dustActionCore.usedCardIdsThisTurn = [];
    dustActionCore.recommendedAction = "use";
    dustActionCore.pendingEventChoice = null;
    dustActionCore.latestDiscovery = null;
    dustActionCore.latestDiscoveryOwnerPlayerId = null;
    dustActionCore.recentRoll = null;
    dustActionCore.turnEndedByDiscovery = false;
    dustActionCore.activePlayerId = null;
    if (dustActionCore.scenarioRuntime.dust) {
      dustActionCore.scenarioRuntime.dust = {
        ...dustActionCore.scenarioRuntime.dust,
        researchRoomIds: [],
        exchangedSicknessThisTurnPlayerIds: [],
        pendingSicknessExchange: undefined,
      };
    }
    const exchangeTarget = dustActionCore.otherExplorers.find(
      (explorer) =>
        explorer.playerId !== currentActorId && explorer.roomId === "hallway",
    );
    const exchangeTargetId = exchangeTarget?.playerId ?? null;
    const exchangeTargetActionText = exchangeTarget
      ? `点${exchangeTarget.displayName}交换疾病`
      : null;
    expect(exchangeTargetId).toBeTruthy();
    expect(exchangeTargetActionText).toBeTruthy();
    await injectCore(
      page,
      dustActionCore,
      "灰尘剧本阅读关闭并完成作祟结算后准备寻找解药与疾病交换",
      "haunt",
    );
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(
      page.getByTestId(`betrayal-room-occupant-hallway-${currentActorId}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`betrayal-room-occupant-hallway-${exchangeTargetId}`),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-action-use"),
      "灰尘作祟主动作必须由底部作祟动作入口承接",
    ).toBeVisible();
    await expectHauntGoalCardAndScenarioBook(page, {
      cardNumber: 3,
      title: "灰尘",
      goalTexts: ["剧本3", "研究", "疾病标记", "交换疾病"],
      primaryActionText: "寻找解药",
      actionHintTexts: ["寻找解药"],
      actionScreenshotPath: `${screenshotBase}-04a-灰尘底部作祟主动作可见.jpg`,
      bookTexts: ["剧本3", "灰尘", "研究标记", "交换疾病"],
      firstProgressText: "1/2",
      nextBookTexts: ["灰尘路线"],
      screenshotPath: `${screenshotBase}-04b-灰尘目标卡打开剧本书.jpg`,
    });
    await saveScreenshot(
      page,
      `${screenshotBase}-04-灰尘牌桌显示寻找解药入口.jpg`,
    );
    await expectMobileHauntScenarioBook(page, {
      headerText: "剧本3",
      firstPageTexts: ["灰尘", "研究标记", "交换疾病"],
      firstProgressText: "1/2",
      lastPageTexts: ["灰尘路线"],
      firstScreenshotPath: `${screenshotBase}-04c-移动横屏灰尘剧本首页.jpg`,
      lastScreenshotPath: `${screenshotBase}-04d-移动横屏灰尘剧本末页.jpg`,
      closedScreenshotPath: `${screenshotBase}-04e-移动横屏关闭剧本回牌桌.jpg`,
    });
    await page.setViewportSize({ width: 1920, height: 1080 });

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-action-use").click();
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText("寻找解药");
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText("研究标记");
    await expect
      .poll(
        async () => {
          const nextCore = await readCurrentCore(page);
          return {
            researchRoomIds:
              nextCore.scenarioRuntime.dust?.researchRoomIds ?? [],
            recentRollSource: nextCore.recentRoll?.sourceTitle ?? null,
          };
        },
        {
          message: "灰尘寻找解药成功后必须在门厅放置研究标记",
          timeout: 10000,
        },
      )
      .toMatchObject({
        researchRoomIds: expect.arrayContaining(["hallway"]),
        recentRollSource: "寻找解药",
      });
    await saveScreenshot(
      page,
      `${screenshotBase}-05-寻找解药放置ResearchToken.jpg`,
    );

    await page.getByTestId("betrayal-roll-continue").click();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-trade")).toContainText(
      "交换疾病",
    );
    await expect(page.getByTestId("betrayal-action-use")).toContainText(
      "治愈灰尘",
    );
    await page.getByTestId("betrayal-action-trade").click();
    await expect(page.getByTestId("betrayal-action-use")).toContainText(
      exchangeTargetActionText!,
    );
    await expect(page.getByTestId("betrayal-action-use")).toBeDisabled();
    await expect(page.getByTestId("betrayal-action-use")).toHaveAttribute(
      "data-haunt-targeting-status",
      "true",
    );
    await expect(
      page.locator('[data-testid="betrayal-haunt-target-cancel"]:visible'),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-cue")).toContainText(
      exchangeTargetActionText!,
    );
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-haunt-target-room",
      "true",
    );
    await expect(page.getByTestId("betrayal-status-rail")).toBeVisible();
    const targetToken = page.getByTestId(
      `betrayal-room-occupant-hallway-${exchangeTargetId}`,
    );
    await expect(targetToken).toHaveAttribute("data-direct-target", "true");
    await expect(targetToken).toHaveAttribute(
      "data-haunt-target-hitbox",
      "true",
    );
    const sicknessTargetBox = await targetToken.boundingBox();
    if (!sicknessTargetBox) {
      throw new Error("交换疾病目标必须有可量到的点击热区");
    }
    expect(sicknessTargetBox.width).toBeGreaterThanOrEqual(44);
    expect(sicknessTargetBox.height).toBeGreaterThanOrEqual(44);
    const sicknessTargetCue = page.getByTestId(
      `betrayal-room-occupant-target-cue-hallway-${exchangeTargetId}`,
    );
    await expect(
      sicknessTargetCue,
      "交换疾病目标态必须在目标旁显示动作后果提示",
    ).toContainText(exchangeTargetActionText!);
    const sicknessTargetCueBox = await sicknessTargetCue.boundingBox();
    if (!sicknessTargetCueBox) {
      throw new Error("交换疾病目标旁提示必须有可量到的布局尺寸");
    }
    expect(
      sicknessTargetCueBox.y + sicknessTargetCueBox.height,
      "交换疾病目标旁提示不得覆盖队友 token 命中区",
    ).toBeLessThanOrEqual(sicknessTargetBox.y + 2);
    await expect(page.getByTestId("betrayal-action-cue")).toContainText(
      exchangeTarget?.displayName ?? "",
    );
    await saveScreenshot(page, `${screenshotBase}-06a-交换疾病对象旁提示.jpg`);
    await clickBetrayalSceneFigure(targetToken);
    await expect
      .poll(
        async () => {
          const nextCore = await readCurrentCore(page);
          return {
            activePlayerId: nextCore.activePlayerId,
            pendingTarget:
              nextCore.scenarioRuntime.dust?.pendingSicknessExchange
                ?.targetPlayerId ?? null,
            pendingRequester:
              nextCore.scenarioRuntime.dust?.pendingSicknessExchange
                ?.requesterPlayerId ?? null,
          };
        },
        {
          message: "点击同房探索者后必须生成等待对方同意的疾病交换请求",
          timeout: 10000,
        },
      )
      .toMatchObject({
        activePlayerId: exchangeTargetId,
        pendingTarget: exchangeTargetId,
        pendingRequester: currentActorId,
      });
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText("请求交换疾病标记");
    await expect(
      page.getByTestId("betrayal-recent-roll-panel"),
      "交换请求成立后，发起方不得重新看到已经关闭的寻找解药投骰结果",
    ).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-06-疾病交换请求等待同意.jpg`);

    const pendingExchangeCore = await readCurrentCore(page);
    const targetPage = await page.context().newPage();
    const targetDiagnostics = attachPageDiagnostics(targetPage);
    await targetPage.setViewportSize({ width: 1600, height: 900 });
    await startBetrayalScenarioFromRealEntry(
      targetPage,
      exchangeTargetId,
    );
    await injectCore(
      targetPage,
      pendingExchangeCore,
      "疾病交换请求已在发起方结算后同步到接收方视角",
    );
    await expect(targetPage.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(
      targetPage.getByTestId("betrayal-recent-roll-panel"),
      "交换请求接收方不得先处理请求者遗留的寻找解药投骰结果",
    ).toHaveCount(0);
    await expect(
      targetPage.getByTestId("betrayal-sickness-exchange-banner"),
    ).toHaveAttribute("data-sickness-exchange-state", "incoming");
    await saveScreenshot(
      targetPage,
      `${screenshotBase}-07-疾病交换目标视角等待同意.jpg`,
    );

    await targetPage.getByTestId("betrayal-sickness-exchange-accept").click();
    await expect
      .poll(
        async () => {
          const nextCore = await readCurrentCore(targetPage);
          return {
            activePlayerId: nextCore.activePlayerId,
            pendingExchange:
              nextCore.scenarioRuntime.dust?.pendingSicknessExchange ?? null,
            usedCardIdsThisTurn: nextCore.usedCardIdsThisTurn,
            latestLog: nextCore.activityLog[0]?.text ?? "",
          };
        },
        {
          message: "接收方同意后疾病交换必须结算并清空等待态",
          timeout: 10000,
        },
      )
      .toMatchObject({
        activePlayerId: null,
        pendingExchange: null,
        usedCardIdsThisTurn: expect.arrayContaining(["sickness-exchange"]),
        latestLog: expect.stringContaining("同意了"),
      });
    await expect(
      targetPage.getByTestId("betrayal-sickness-exchange-banner"),
    ).toHaveCount(0);
    await expect(
      targetPage.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText("同意了");
    await saveScreenshot(
      targetPage,
      `${screenshotBase}-08-疾病交换同意后回到牌桌.jpg`,
    );

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-event-choice-一瓶微尘-灰尘成功链路",
        diagnostics,
      },
      {
        label: "betrayal-event-choice-一瓶微尘-灰尘目标视角",
        diagnostics: targetDiagnostics,
      },
    ]);
    await targetPage.close();
  });

  test("大宅饿了真实链路从探索翻牌到跳过作祟选择属性结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-大宅饿了-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/大宅饿了-完整链路`;
    const helpingHandsEvent = eventByName("大宅饿了");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [helpingHandsEvent];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        might: 4,
        speed: 4,
        knowledge: 4,
        sanity: 4,
      },
      inventory: [
        { id: "omen-book", name: "书本", kind: "omen" },
        { id: "dog", name: "狗", kind: "omen" },
      ],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "大宅饿了");
    await expect(eventChoicePanel).toHaveAttribute(
      "data-surface",
      "open-table",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("进行作祟检定");
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).toContainText("跳过作祟检定");
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).toBeDisabled();
    for (const trait of ["might", "speed", "knowledge", "sanity"]) {
      await expect(
        page.getByTestId(`betrayal-event-choice-trait-${trait}`),
      ).toBeVisible();
    }
    const initialSurface = await eventChoicePanel.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        borderTopWidth: style.borderTopWidth,
      };
    });
    expect(initialSurface.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(initialSurface.backgroundImage).toBe("none");
    expect(initialSurface.borderTopWidth).toBe("0px");
    const optionMetrics = await page.evaluate(() =>
      [
        "betrayal-event-choice-trait-might",
        "betrayal-event-choice-trait-speed",
        "betrayal-event-choice-trait-knowledge",
        "betrayal-event-choice-trait-sanity",
        "betrayal-event-choice-decline",
        "betrayal-event-choice-confirm",
      ].map((testId) => {
        const element = document.querySelector<HTMLElement>(
          `[data-testid="${testId}"]`,
        );
        if (!element) {
          throw new Error(`缺少事件选项控件：${testId}`);
        }
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          testId,
          width: rect.width,
          height: rect.height,
          fontSize: Number.parseFloat(style.fontSize),
        };
      }),
    );
    for (const metric of optionMetrics) {
      expect(metric.width, `${metric.testId} 宽度不足`).toBeGreaterThanOrEqual(
        120,
      );
      expect(metric.height, `${metric.testId} 高度不足`).toBeGreaterThanOrEqual(
        72,
      );
      expect(
        metric.fontSize,
        `${metric.testId} 字号不足`,
      ).toBeGreaterThanOrEqual(18);
    }
    const traitColors = await page.evaluate(() =>
      ["might", "speed", "knowledge", "sanity"].map((trait) => {
        const element = document.querySelector<HTMLElement>(
          `[data-testid="betrayal-event-choice-trait-${trait}"]`,
        );
        if (!element) {
          throw new Error(`缺少属性选项：${trait}`);
        }
        const style = getComputedStyle(element);
        return {
          trait,
          borderColor: style.borderColor,
          backgroundColor: style.backgroundColor,
        };
      }),
    );
    expect(
      new Set(traitColors.map((metric) => metric.borderColor)).size,
    ).toBeGreaterThan(1);
    expect(
      new Set(traitColors.map((metric) => metric.backgroundColor)).size,
    ).toBeGreaterThan(1);
    const beforeChoiceCore = await readCurrentCore(page);
    expect(beforeChoiceCore.pendingEventChoice?.sourceTitle).toBe("大宅饿了");
    expect(beforeChoiceCore.pendingEventChoice?.effect.mode).toBe(
      "optionalHauntRoll",
    );
    expect(beforeChoiceCore.currentExplorer.traits.knowledge).toBe(4);
    const knowledgePositionBefore =
      beforeChoiceCore.currentExplorer.traitTracks.knowledge.position;
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出可选择作祟检定.jpg`,
    );

    await page.getByTestId("betrayal-event-choice-trait-knowledge").click();
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).not.toBeDisabled();
    const scrollCheck = await eventChoicePanel
      .locator(".custom-scrollbar")
      .evaluate((node) => {
        const element = node as HTMLElement;
        element.scrollTop = element.scrollHeight;
        return {
          scrollTop: element.scrollTop,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
        };
      });
    expect(scrollCheck.scrollHeight).toBeGreaterThanOrEqual(
      scrollCheck.clientHeight,
    );
    await expect(
      page.getByTestId("betrayal-event-choice-trait-knowledge"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await saveScreenshot(
      page,
      `${screenshotBase}-04-选择知识奖励后准备跳过作祟.jpg`,
    );

    await page.getByTestId("betrayal-event-choice-decline").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible();
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 大宅饿了/,
    );
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(page.getByTestId("betrayal-discovery-visible-detail")).toHaveCount(0);
    await expect(discoveryDetail).toContainText("跳过作祟检定");
    await expect(discoveryDetail).toContainText("知识 +1");
    await expect(discoveryDetail).not.toContainText("力量 +1");
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.pendingEventChoice).toBeNull();
    expect(afterSettleCore.phase).toBe("preHaunt");
    expect(afterSettleCore.scenarioRuntime.hauntTriggered).toBe(false);
    expect(afterSettleCore.currentExplorer.traits.might).toBe(4);
    expect(afterSettleCore.currentExplorer.traits.knowledge).toBe(4);
    expect(afterSettleCore.recentRoll).toBeNull();
    await saveScreenshot(page, `${screenshotBase}-05-知识奖励结算结果可见.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traitTracks.knowledge.position).toBe(
      knowledgePositionBefore + 1,
    );
    await saveScreenshot(page, `${screenshotBase}-06-关闭后回牌桌.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-大宅饿了-完整链路", diagnostics },
    ]);
  });
  test("说茄子真实链路从探索翻牌到作祟失败抽物品关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-说茄子-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/说茄子-完整链路`;
    const sayCheese = eventByName("说“茄子”！");
    const camera = BETRAYAL_DISCOVERY_POOLS.possessions.item.find(
      (card) => card.id === "camera",
    );
    if (!camera) {
      throw new Error("山屋物品池缺少魔法相机");
    }
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [sayCheese];
    pinGroundNorthToEventRoom(core);
    core.possessionOrderByKind.item = [camera];
    core.currentExplorer = {
      ...core.currentExplorer,
      inventory: [
        { id: "omen-book", name: "书本", kind: "omen" },
        { id: "dog", name: "狗", kind: "omen" },
      ],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "说“茄子”！");
    await expect(eventChoicePanel).toHaveAttribute(
      "data-surface",
      "open-table",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("进行作祟检定");
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).toContainText("跳过作祟检定");
    const beforeChoiceCore = await readCurrentCore(page);
    expect(beforeChoiceCore.pendingEventChoice?.sourceTitle).toBe("说“茄子”！");
    expect(
      beforeChoiceCore.currentExplorer.inventory.some(
        (card) => card.name === "魔法相机",
      ),
    ).toBe(false);
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出可选择作祟检定.jpg`,
    );

    await setHarnessRandomQueue(page, [0.1, 0.1]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 说“茄子”！/,
    );
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await expect(rollPanel).toContainText("作祟检定");
    await waitForPhysicalDiceSettled(rollPanel);
    const beforeRollConfirmationCore = await readCurrentCore(page);
    const rollDice = beforeRollConfirmationCore.recentRoll?.dice ?? [];
    const rollTotal =
      rollDice.reduce((sum, pip) => sum + pip, 0) +
      (beforeRollConfirmationCore.recentRoll?.passiveBonus ?? 0);
    const rollDiceCount = rollDice.length;
    expect(rollDiceCount).toBeGreaterThan(0);
    expect(rollTotal).toBeGreaterThanOrEqual(0);
    expect(rollTotal).toBeLessThan(
      beforeRollConfirmationCore.scenarioRuntime.hauntRollThreshold,
    );
    await expect(rollPanel).toContainText(`总点数 ${rollTotal}`);
    const diceGroup = discoveryPanel.getByTestId(
      "betrayal-house-dice-3d-group",
    );
    await expect(diceGroup).toHaveAttribute(
      "data-dice-count",
      String(rollDiceCount),
    );
    await expect(diceGroup).toHaveAttribute(
      "data-dice-rule-subtotal",
      String(rollTotal),
    );
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, {
      minDiceCount: rollDiceCount,
    });
    await saveScreenshot(
      page,
      `${screenshotBase}-04-选择作祟检定后骰盘停稳.jpg`,
    );

    await expect(page.getByTestId("betrayal-discovery-continue")).toBeVisible();
    await finalizePendingEventRollForAllPlayers(
      page,
      "说茄子失败结果须由当前玩家确认后才抽取物品",
    );

    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.pendingEventChoice).toBeNull();
    expect(afterSettleCore.phase).toBe("preHaunt");
    expect(afterSettleCore.scenarioRuntime.hauntTriggered).toBe(false);
    const settledRollTotal =
      (afterSettleCore.recentRoll?.dice ?? []).reduce(
        (sum, pip) => sum + pip,
        0,
      ) + (afterSettleCore.recentRoll?.passiveBonus ?? 0);
    expect(settledRollTotal).toBeLessThan(
      afterSettleCore.scenarioRuntime.hauntRollThreshold,
    );
    expect(afterSettleCore.currentExplorer.inventory.some(
      (card) => card.name === "魔法相机",
    )).toBe(true);
    expect(afterSettleCore.recentRoll?.sourceTitle).toBe("说“茄子”！");
    expect(afterSettleCore.pendingCardResolutionQueue).toEqual([]);
    const drawnCards = afterSettleCore.recentRoll?.eventEffectSnapshot?.drawnCards;
    expect(drawnCards).toHaveLength(1);
    expect(drawnCards?.[0]).toMatchObject({ name: "魔法相机", kind: "item" });
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await expect(page.getByTestId("betrayal-inventory-row-item")).toContainText(
      "魔法相机",
    );
    await saveScreenshot(page, `${screenshotBase}-05-玩家确认后魔法相机进入持有区并回牌桌.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("betrayal-inventory-row-item")).toContainText(
      "魔法相机",
    );
    await saveScreenshot(page, `${screenshotBase}-06-牌桌恢复可操作.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-说茄子-完整链路", diagnostics },
    ]);
  });

  test("说茄子真实链路触发作祟时由魔法相机持有者成为叛徒", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-魔法相机作祟归属完整链路",
    );
    const screenshotBase = `${MAGIC_CAMERA_HAUNT_OWNER_EVIDENCE_DIR}/_temporary/${Date.now()}-魔法相机作祟归属`;
    const sayCheese = eventByName("说“茄子”！");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [sayCheese];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      inventory: [
        { id: "omen-book", name: "书本", kind: "omen" },
        { id: "dog", name: "狗", kind: "omen" },
        { id: "mask", name: "面具", kind: "omen" },
      ],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.otherExplorers = core.otherExplorers.map((explorer) =>
      explorer.playerId === "1"
        ? {
            ...explorer,
            inventory: [{ id: "camera", name: "魔法相机", kind: "item" }],
          }
        : explorer,
    );

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    const initialCore = await readCurrentCore(page);
    expect(initialCore.currentExplorer.playerId).toBe("0");
    expect(
      initialCore.otherExplorers
        .find((explorer) => explorer.playerId === "1")
        ?.inventory.some((card) => card.id === "camera"),
    ).toBe(true);
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "说“茄子”！");
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("进行作祟检定");
    const beforeChoiceCore = await readCurrentCore(page);
    expect(beforeChoiceCore.pendingEventChoice?.sourceTitle).toBe("说“茄子”！");
    expect(beforeChoiceCore.scenarioRuntime.hauntTriggered).toBe(false);
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出可选择作祟检定.jpg`,
    );

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(rollPanel).toContainText("作祟检定");
    await expect(rollPanel).toContainText("剧本33");
    const detailText = (await rollPanel.textContent()) ?? "";
    const rollMatch = detailText.match(/总点数\s*(\d+)/);
    expect(rollMatch?.[1]).toBeTruthy();
    const rollTotal = Number(rollMatch?.[1]);
    await saveScreenshot(
      page,
      `${screenshotBase}-04-选择作祟检定后触发作祟.jpg`,
    );

    await finalizePendingEventRollForAllPlayers(
      page,
      "魔法相机作祟检定结果必须由所有玩家确认后进入剧本",
    );

    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.phase).toBe("haunt");
    expect(afterSettleCore.scenarioRuntime.hauntTriggered).toBe(true);
    expect(rollTotal).toBeGreaterThanOrEqual(
      afterSettleCore.scenarioRuntime.hauntRollThreshold,
    );
    expect(afterSettleCore.scenarioRuntime.hauntCardNumber).toBe(33);
    expect(afterSettleCore.scenarioRuntime.hauntRevealerPlayerId).toBe("0");
    expect(afterSettleCore.scenarioRuntime.traitorPlayerId).toBe("1");
    expect(afterSettleCore.scenarioRuntime.hauntTriggerLabel).toBe(
      "说“茄子”！",
    );
    const scenarioReader = page.getByTestId(
      "betrayal-scenario-reader-dialog",
    );
    await expect(scenarioReader).toBeVisible();
    await expect(scenarioReader).toContainText("剧本33");
    await expect(scenarioReader).toContainText("镜头里的影子");
    await expect(scenarioReader).toContainText("你是英雄：英雄剧本书");
    expect(
      afterSettleCore.activityLog.some(
        (entry) =>
          entry.text.includes("剧本33") && entry.text.includes("说“茄子”！"),
      ),
    ).toBe(true);
    await saveScreenshot(
      page,
      `${screenshotBase}-05-作祟结算后打开英雄剧本.jpg`,
    );

    await page.getByTestId("betrayal-scenario-reader-close").click();
    await expect(scenarioReader).toHaveCount(0);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    const postHauntRollPanel = page.getByTestId("betrayal-recent-roll-panel");
    if (await postHauntRollPanel.isVisible().catch(() => false)) {
      await waitForPhysicalDiceSettled(postHauntRollPanel);
      const returnToBoard = page.getByTestId("betrayal-roll-continue");
      await expect(returnToBoard).toBeVisible();
      await expect(returnToBoard).toContainText("返回牌桌");
      await returnToBoard.click();
      await expect(postHauntRollPanel).toHaveCount(0);
    }
    const closedCore = await readCurrentCore(page);
    expect(closedCore.phase).toBe("haunt");
    expect(closedCore.scenarioRuntime.traitorPlayerId).toBe("1");
    const smashReadyCore: BetrayalCore = {
      ...closedCore,
      usedCardIdsThisTurn: [],
      recentRoll: null,
    };
    const cameraHolderId = smashReadyCore.scenarioRuntime.traitorPlayerId;
    const smashRoomId = smashReadyCore.currentExplorer.roomId;
    smashReadyCore.currentExplorer = {
      ...smashReadyCore.currentExplorer,
      traits: {
        ...smashReadyCore.currentExplorer.traits,
        sanity: 6,
      },
    };
    smashReadyCore.otherExplorers = smashReadyCore.otherExplorers.map(
      (explorer) =>
        explorer.playerId === cameraHolderId
          ? { ...explorer, roomId: smashRoomId }
          : explorer,
    );
    smashReadyCore.currentExplorerTraits = {
      ...smashReadyCore.currentExplorer.traits,
    };
    await injectCore(
      page,
      smashReadyCore,
      "作祟剧本阅读关闭并返回稳定牌桌后准备魔法相机目标",
      "haunt",
    );
    const injectedSmashReadyCore = await readCurrentCore(page);
    const injectedCameraHolderId =
      injectedSmashReadyCore.scenarioRuntime.magicCamera?.cameraHolderPlayerId;
    const injectedTraitor = [
      injectedSmashReadyCore.currentExplorer,
      ...injectedSmashReadyCore.otherExplorers,
    ].find((explorer) => explorer.playerId === cameraHolderId);
    expect(injectedCameraHolderId).toBe(cameraHolderId);
    expect(injectedTraitor?.roomId).toBe(
      injectedSmashReadyCore.currentExplorer.roomId,
    );
    expect(
      injectedTraitor?.inventory.some((card) => card.id === "camera"),
    ).toBe(true);
    expect(
      canSmashMagicCamera(
        injectedSmashReadyCore,
        injectedSmashReadyCore.currentExplorer,
      ),
    ).toBe(true);
    await expectHauntGoalCardAndScenarioBook(page, {
      cardNumber: 33,
      title: "魔法相机",
      goalTexts: ["剧本33", "砸毁魔法相机"],
      primaryActionText: "砸毁魔法相机",
      actionHintTexts: ["砸毁魔法相机"],
      actionScreenshotPath: `${screenshotBase}-06a-魔法相机底部作祟主动作可见.jpg`,
      bookTexts: [
        "你是英雄：英雄剧本书",
        "魔法相机",
        "本质",
        "幻影摄影师",
        "砸毁魔法相机",
      ],
      firstProgressText: "1/1",
      screenshotPath: `${screenshotBase}-06b-魔法相机目标卡打开剧本书.jpg`,
    });
    await expectMobileHauntScenarioBook(page, {
      headerText: "你是英雄：英雄剧本书",
      firstPageTexts: ["魔法相机", "本质", "幻影摄影师", "砸毁魔法相机"],
      firstProgressText: "1/1",
      firstScreenshotPath: `${screenshotBase}-06c-移动横屏魔法相机剧本首页.jpg`,
      closedScreenshotPath: `${screenshotBase}-06e-移动横屏关闭剧本回牌桌.jpg`,
    });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await saveScreenshot(page, `${screenshotBase}-06-关闭后进入作祟牌桌.jpg`);
    await expect(
      page.getByTestId("betrayal-action-use"),
      "砸毁魔法相机必须由底部作祟动作入口承接",
    ).toBeVisible();

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-action-use").click();
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText("砸毁了魔法相机");
    await expect
      .poll(
        async () => {
          const nextCore = await readCurrentCore(page);
          return nextCore.scenarioRuntime.magicCamera?.cameraDestroyed ?? false;
        },
        {
          message: "点击作祟主动作后英雄必须能砸毁魔法相机",
          timeout: 10000,
        },
      )
      .toBe(true);
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toBeVisible();
    await expect(
      page.getByTestId("betrayal-haunt-command-banner"),
      "砸毁相机的阻塞投骰结果未确认前，不得提前显示下一作祟动作",
    ).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-07-主动作砸毁魔法相机.jpg`);

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-event-choice-魔法相机作祟归属完整链路",
        diagnostics,
      },
    ]);
  });

  test("一抹鲜红真实链路从探索翻牌到作祟失败速度奖励关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-一抹鲜红-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/一抹鲜红-完整链路`;
    const crimsonSplash = eventByName("一抹鲜红");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [crimsonSplash];
    core.deckCounts.event = core.eventOrder.length;
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        speed: 4,
      },
      inventory: [
        { id: "omen-book", name: "书本", kind: "omen" },
        { id: "dog", name: "狗", kind: "omen" },
      ],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await confirmGroundNorthRoomPlacement(page);
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "一抹鲜红");
    await expect(eventChoicePanel).toHaveAttribute(
      "data-surface",
      "open-table",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
    ).toContainText("进行作祟检定");
    await expect(
      page.getByTestId("betrayal-event-choice-decline"),
    ).toContainText("跳过作祟检定");
    const beforeChoiceCore = await readCurrentCore(page);
    expect(beforeChoiceCore.pendingEventChoice?.sourceTitle).toBe("一抹鲜红");
    expect(beforeChoiceCore.currentExplorer.traits.speed).toBe(4);
    const speedTrackPositionBefore =
      beforeChoiceCore.currentExplorer.traitTracks.speed.position;
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出可选择作祟检定.jpg`,
    );

    await setHarnessRandomQueue(page, [0.1, 0.1]);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible();
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 一抹鲜红/,
    );
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await expect(rollPanel).toContainText("作祟检定");
    await waitForPhysicalDiceSettled(rollPanel);
    const afterRollCore = await readCurrentCore(page);
    const rollDice = afterRollCore.recentRoll?.dice ?? [];
    const rollTotal =
      rollDice.reduce((sum, pip) => sum + pip, 0) +
      (afterRollCore.recentRoll?.passiveBonus ?? 0);
    const rollDiceCount = rollDice.length;
    expect(rollDiceCount).toBeGreaterThan(0);
    expect(rollTotal).toBeGreaterThanOrEqual(0);
    expect(rollTotal).toBeLessThan(
      afterRollCore.scenarioRuntime.hauntRollThreshold,
    );
    await expect(rollPanel).toContainText(`总点数 ${rollTotal}`);
    const diceGroup = discoveryPanel.getByTestId(
      "betrayal-house-dice-3d-group",
    );
    await expect(diceGroup).toHaveAttribute(
      "data-dice-count",
      String(rollDiceCount),
    );
    await expect(diceGroup).toHaveAttribute(
      "data-dice-rule-subtotal",
      String(rollTotal),
    );
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, {
      minDiceCount: rollDiceCount,
    });
    await saveScreenshot(
      page,
      `${screenshotBase}-04-选择作祟检定后骰盘停稳.jpg`,
    );

    await expect(rollPanel).toContainText(`总点数 ${rollTotal}`);
    await expect(rollPanel).toContainText("速度 +1");
    await expect(rollPanel).not.toContainText("物理伤害");
    const settledBeforeConfirmCore = await readCurrentCore(page);
    expect(settledBeforeConfirmCore.pendingEventChoice).toBeNull();
    expect(settledBeforeConfirmCore.phase).toBe("preHaunt");
    expect(settledBeforeConfirmCore.scenarioRuntime.hauntTriggered).toBe(false);
    const settledRollTotal =
      (settledBeforeConfirmCore.recentRoll?.dice ?? []).reduce(
        (sum, pip) => sum + pip,
        0,
      ) + (settledBeforeConfirmCore.recentRoll?.passiveBonus ?? 0);
    expect(settledRollTotal).toBeLessThan(
      settledBeforeConfirmCore.scenarioRuntime.hauntRollThreshold,
    );
    expect(settledBeforeConfirmCore.recentRoll?.sourceTitle).toBe("一抹鲜红");
    await saveScreenshot(page, `${screenshotBase}-05-速度奖励结算结果可见.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traitTracks.speed.position).toBe(
      speedTrackPositionBefore + 1,
    );
    expect(closedCore.currentExplorerTraits.speed).toBe(
      closedCore.currentExplorer.traits.speed,
    );
    await saveScreenshot(page, `${screenshotBase}-06-关闭后回牌桌.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-一抹鲜红-完整链路", diagnostics },
    ]);
  });

  test("吊死鬼代表态从探索翻牌到四项检定后选奖励关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-吊死鬼-完整链路",
    );
    const screenshotBase =
      "evidence/山屋惊魂-吊死鬼黄金端到端-20261012-r8/吊死鬼-完整链路";
    const hangingTree = eventByName("吊死鬼");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [hangingTree];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        might: 3,
        speed: 3,
        knowledge: 3,
        sanity: 3,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.png`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await setHarnessRandomQueue(page, Array(12).fill(0.99));
    await page.getByTestId("betrayal-room-ground-north").click();
    const placementPanel = page.getByTestId("betrayal-room-placement-panel");
    await expect(placementPanel).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByTestId("betrayal-room-placement-confirm"),
    ).toBeEnabled();
    await saveScreenshot(
      page,
      `${screenshotBase}-03-未知房间已选中等待放置确认.png`,
    );
    await page.getByTestId("betrayal-room-placement-confirm").click();
    await expect(placementPanel).toBeHidden({ timeout: 30000 });
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "吊死鬼");
    await expect(eventChoicePanel).toHaveAttribute(
      "data-surface",
      "open-table",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-all-trait-check"),
    ).toHaveCount(0);
    const traits = [
      ["might", "力量"],
      ["speed", "速度"],
      ["knowledge", "知识"],
      ["sanity", "神志"],
    ] as const;
    for (const [trait] of traits) {
      await expect(
        page.getByTestId(`betrayal-event-choice-trait-${trait}`),
      ).toBeVisible();
    }
    const beforeRewardCore = await readCurrentCore(page);
    expect(beforeRewardCore.pendingEventChoice?.sourceTitle).toBe("吊死鬼");
    expect(beforeRewardCore.recentAllTraitCheck).toBeNull();
    expect(beforeRewardCore.currentExplorer.traits.knowledge).toBe(3);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "吊死鬼四项检定未完成前不应显示最终确认",
    ).toHaveCount(0);
    await saveScreenshot(
      page,
      `${screenshotBase}-04-事件牌翻出等待逐项检定.png`,
    );

    await setHarnessRandomQueue(page, Array(12).fill(0.99));
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    const rollPanel = page.locator('[data-testid="betrayal-recent-roll-panel"]:visible').last();
    for (const [index, [trait, label]] of traits.entries()) {
      const traitButton = page.getByTestId(
        `betrayal-event-choice-trait-${trait}`,
      );
      await expect(traitButton).toBeVisible();
      await expect(traitButton).toBeEnabled();
      const nextActionLabel = index < traits.length - 1
        ? `进行${traits[index + 1][1]}检定`
        : "选择奖励属性";
      const settledScreenshotPath = `${screenshotBase}-${String(index + 5).padStart(2, "0")}-${label}检定停稳-${nextActionLabel}.png`;
      await traitButton.click();
      await expect(eventChoicePanel).toBeVisible({ timeout: 30000 });

      await expect(rollPanel).toBeVisible();
      await expect(rollPanel).toContainText(`${label}检定`);

      const settledCore = await readCurrentCore(page);
      expect(settledCore.recentAllTraitCheck?.results).toHaveLength(index + 1);
      expect(
        settledCore.recentAllTraitCheck?.results[index]?.trait,
      ).toBe(trait);
      expect(settledCore.pendingEventChoice).toBeNull();
      expect(settledCore.pendingEventRollResolution?.requiresPlayerAdvance).toBe(
        true,
      );
      await waitForPhysicalDiceSettled(rollPanel);
      await saveScreenshot(page, settledScreenshotPath, { waitMs: 300 });
      if (index < traits.length - 1) {
        const nextTrait = traits[index + 1][0];
        await expect(page.getByTestId(`betrayal-event-choice-trait-${nextTrait}`)).toBeEnabled();
      }
    }

    await expect(eventChoicePanel).toBeVisible();
    const allTraitPanel = page.getByTestId(
      "betrayal-event-choice-all-trait-check",
    );
    await page.getByTestId("betrayal-event-choice-trait-knowledge").click();
    await expect(page.getByTestId("betrayal-event-choice-confirm")).toBeEnabled();
    const rewardSelectedCore = await readCurrentCore(page);
    expect(rewardSelectedCore.currentExplorer.traits.knowledge).toBe(3);
    expect(rewardSelectedCore.recentAllTraitCheck?.results).toHaveLength(4);

    await saveScreenshot(page, `${screenshotBase}-09-四项检定完成选择奖励.png`);
    await page.getByTestId("betrayal-event-choice-confirm").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(discoveryPanel).toHaveCount(0);
    await expect(eventChoicePanel).toHaveCount(0);
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.pendingEventChoice).toBeNull();
    expect(afterSettleCore.pendingEventRollResolution).toBeNull();
    expect(afterSettleCore.currentExplorer.traits.knowledge).toBe(4);
    expect(afterSettleCore.recentAllTraitCheck?.results).toHaveLength(4);
    expect(afterSettleCore.recentAllTraitCheck?.results.every((result) => result.passed)).toBe(true);
    await saveScreenshot(page, `${screenshotBase}-10-知识奖励确认后回到牌桌.png`);

    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-11-确认后回牌桌.png`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-吊死鬼-完整链路", diagnostics },
    ]);
  });

  test("木乃伊审图 · 直接检定保留房间视野", async ({ page }) => {
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [eventByName("外星几何")];
    pinGroundNorthToEventRoom(core);
    core.deckCounts.event = 1;
    core.currentExplorer.traits.knowledge = 3;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    await injectCore(page, core);
    await page.getByTestId("betrayal-room-hallway").click();
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-event-roll-start").click();
    const panel = page.getByTestId("betrayal-discovery-panel");
    const roll = panel.getByTestId("betrayal-recent-roll-panel");
    await waitForPhysicalDiceSettled(roll);
    await expect(roll.getByTestId("betrayal-recent-roll-outcome")).toBeVisible();
    const face = await panel.getByTestId("betrayal-discovery-card-front-atlas").boundingBox();
    const dice = await roll.boundingBox();
    expect.soft(face && dice && face.width >= 320 && dice.x - face.x - face.width > 480).toBeTruthy();
    await saveScreenshot(page, "evidence/manor-branches/" + (process.env.MANOR_AUDIT ?? "current") + "/外星几何.png", {waitMs:500});
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(panel).toHaveCount(0);
  });

  test("外星几何真实链路从探索翻牌到投掷事件结算关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-外星几何-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/外星几何-完整链路`;
    const alienGeometry = eventByName("外星几何");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [alienGeometry];
    pinGroundNorthToEventRoom(core);
    core.deckCounts.event = core.eventOrder.length;
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 3,
        speed: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    const dynamicRecorder = createBetrayalDynamicEvidenceRecorder({
      stableDir: DYNAMIC_EVIDENCE_DIR,
      page,
    });
    await dynamicRecorder.start();
    let dynamicEvidencePassed = false;
    let dynamicEvidenceFinalizeError: unknown = null;

    try {

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    dynamicRecorder.mark("卡牌特写开始");
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expectDiscoveryResolutionLedgerTraceOnly(
      discoveryPanel,
      "外星几何自动投骰结算",
    );
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 外星几何/,
    );
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-top-banner")).toHaveCount(
      0,
    );
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    dynamicRecorder.mark("卡牌特写交互入口可见");
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出投掷入口.jpg`,
    );

    dynamicRecorder.mark("物理骰子开始");
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99]);
    await eventRollStart.click();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible({ timeout: 30000 });
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-label"),
    ).toHaveText("知识检定");
    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-thresholds"),
    ).toBeVisible();
    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-outcome"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "3");
    await expect(
      page.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "6");
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(page.getByTestId("betrayal-discovery-visible-detail")).toHaveCount(0);
    await expect(discoveryDetail).toContainText(/知识\s*\+1|获得\s*1\s*点知识/);
    await expect(discoveryDetail).not.toContainText(
      /判定要求|知识检定|投\s*3\s*颗骰子|总点数/,
    );
    await saveScreenshot(
      page,
      `${screenshotBase}-04-投掷后描述不重复检定结果.jpg`,
    );

    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-total"),
    ).toContainText("总点数");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await expectPhysicalDiceStableAfterSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 3 });
    await saveScreenshot(page, `${screenshotBase}-05-骰盘停稳直接结算.jpg`);
    dynamicRecorder.mark("物理骰子结束");

    await expect(discoveryDetail).toBeVisible();
    await expect(discoveryDetail).toContainText(/知识\s*\+1|获得\s*1\s*点知识/);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await saveScreenshot(page, `${screenshotBase}-06-结算结果可见.jpg`);

    const discoveryCoreBeforeBlockedMapClick = await readCurrentCore(page);
    const roomGrid = page.getByTestId("betrayal-room-grid");
    const activePanTargetBeforeBlockedMapClick = await roomGrid.getAttribute(
      "data-zoom-pan-active-target",
    );
    const blockedRoom = page.getByTestId("betrayal-room-ground-north");
    const blockedRoomBox = await blockedRoom.boundingBox();
    expect(blockedRoomBox, "发现特写存在时地图房间仍应有可验证的底层对象").not.toBeNull();
    await page.mouse.click(
      blockedRoomBox!.x + blockedRoomBox!.width / 2,
      blockedRoomBox!.y + blockedRoomBox!.height / 2,
    );
    await expect(
      discoveryPanel,
      "禁止背景关闭时，点击地图不能穿透发现特写",
    ).toBeVisible();
    expect(await roomGrid.getAttribute("data-zoom-pan-active-target")).toBe(
      activePanTargetBeforeBlockedMapClick,
    );
    const discoveryCoreAfterBlockedMapClick = await readCurrentCore(page);
    expect(discoveryCoreAfterBlockedMapClick.activeRoomId).toBe(
      discoveryCoreBeforeBlockedMapClick.activeRoomId,
    );
    expect(discoveryCoreAfterBlockedMapClick.latestDiscovery?.title).toBe(
      discoveryCoreBeforeBlockedMapClick.latestDiscovery?.title,
    );

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toHaveCount(0);
    dynamicRecorder.mark("卡牌特写稳定退场");
    await saveScreenshot(page, `${screenshotBase}-07-关闭后.jpg`);

    const roomGridAfterDismiss = page.getByTestId("betrayal-room-grid");
    const roomCanvasAfterDismiss = page.getByTestId("betrayal-room-canvas");
    const dragStartRoom = page.getByTestId("betrayal-room-ground-north");
    const dragStartRoomBox = await dragStartRoom.boundingBox();
    expect(dragStartRoomBox, "房间本体必须存在，才能验证实体起点拖拽").not.toBeNull();
    const canvasTransformBeforeRoomDrag = await roomCanvasAfterDismiss.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    const dragStartX = dragStartRoomBox!.x + dragStartRoomBox!.width / 2;
    const dragStartY = dragStartRoomBox!.y + dragStartRoomBox!.height / 2;
    dynamicRecorder.mark("房间拖拽开始");
    await page.mouse.move(dragStartX, dragStartY);
    await page.mouse.down();
    await page.mouse.move(dragStartX - 180, dragStartY + 48, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(
        () =>
          roomCanvasAfterDismiss.evaluate(
            (element) => getComputedStyle(element).transform,
          ),
        { timeout: 5000 },
      )
      .not.toBe(canvasTransformBeforeRoomDrag);
    await expect(
      page.getByTestId("betrayal-room-preview-overlay"),
      "从房间本体拖拽后不能误触发房间放大",
    ).not.toBeVisible();
    await expect(roomGridAfterDismiss).toHaveAttribute(
      "data-zoom-pan-target-state",
      expect.any(String),
    );
    await saveScreenshot(page, `${screenshotBase}-08-房间本体拖拽.jpg`);
    dynamicRecorder.mark("房间拖拽稳定收口");

    const previewRoomBox = await dragStartRoom.boundingBox();
    expect(previewRoomBox, "拖拽后房间本体仍应保留可点击区域").not.toBeNull();
    const previewClickPoint = {
      x: previewRoomBox!.x + 18,
      y: previewRoomBox!.y + 18,
    };
    expect(
      await page.evaluate(({ x, y }) => {
        return document
          .elementFromPoint(x, y)
          ?.closest<HTMLElement>('[data-testid="betrayal-room-ground-north"]')
          ?.getAttribute("data-testid");
      }, previewClickPoint),
    ).toBe("betrayal-room-ground-north");
    await page.mouse.click(previewClickPoint.x, previewClickPoint.y);
    await expect(
      page.getByTestId("betrayal-room-preview-overlay"),
      "非操作态普通房间点击应打开预览",
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-09-房间点击放大.jpg`);
    await page.getByTestId("betrayal-room-preview-card").click();
    await expect(
      page.getByTestId("betrayal-room-preview-overlay"),
    ).not.toBeVisible();

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-外星几何-完整链路", diagnostics },
    ]);
    dynamicEvidencePassed = true;
    } finally {
      try {
        await dynamicRecorder.stop();
        if (dynamicEvidencePassed) {
          const dynamicEvidence = await dynamicRecorder.finalize({
            testFile: "e2e/betrayal/event-choice-coverage.e2e.ts",
            testTitle: "外星几何真实链路从探索翻牌到投掷事件结算关闭",
            entry: "/play/betrayal",
            flowMode: "representative-state",
            stateInjection:
              "createRuntimeCore + pinGroundNorthToEventRoom + injectCore + scripted random queue",
            playerActions: [
              "直接点击地图门厅房间移动",
              "直接点击地图问号选择未知房间",
              "点击投掷事件骰",
              "等待物理骰子运动到停稳结果",
              "确认并关闭事件特写",
              "从房间本体拖拽地图",
              "点击普通房间打开预览并关闭预览",
            ],
            segments: [
              {
                key: "card-spotlight",
                label: "事件卡特写出现、投掷交互、结果承接、稳定退场",
                startMarker: "卡牌特写开始",
                endMarker: "卡牌特写稳定退场",
                fileName: "外星几何-卡牌特写完整过程.gif",
                evidence: [
                  `${screenshotBase}-03-事件牌翻出投掷入口.jpg`,
                  `${screenshotBase}-06-结算结果可见.jpg`,
                  `${screenshotBase}-07-关闭后.jpg`,
                ],
              },
              {
                key: "physical-dice",
                label: "物理骰子从运动中到停稳结果",
                startMarker: "物理骰子开始",
                endMarker: "物理骰子结束",
                fileName: "外星几何-物理骰子完整过程.gif",
                evidence: [
                  `${screenshotBase}-05-骰盘停稳直接结算.jpg`,
                ],
              },
              {
                key: "room-drag",
                label: "房间本体起点拖拽、地图移动、稳定收口",
                startMarker: "房间拖拽开始",
                endMarker: "房间拖拽稳定收口",
                fileName: "外星几何-房间本体拖拽完整过程.gif",
                evidence: [
                  `${screenshotBase}-08-房间本体拖拽.jpg`,
                  `${screenshotBase}-09-房间点击放大.jpg`,
                ],
              },
            ],
            screenshots: [
              `${screenshotBase}-03-事件牌翻出投掷入口.jpg`,
              `${screenshotBase}-05-骰盘停稳直接结算.jpg`,
              `${screenshotBase}-06-结算结果可见.jpg`,
              `${screenshotBase}-07-关闭后.jpg`,
              `${screenshotBase}-08-房间本体拖拽.jpg`,
              `${screenshotBase}-09-房间点击放大.jpg`,
            ],
            assertions: [
              "发现特写存在时地图点击不穿透",
              "事件牌特写出现投掷入口且结果层不重复描述检定过程",
              "物理骰子可见、分离且最终停稳",
              "事件特写关闭后地图恢复可交互",
              "房间本体作为拖拽起点时地图 transform 真实改变",
              "拖拽完成不误开预览，普通房间点击可打开预览",
            ],
          });
          console.log(
            `[Betrayal dynamic evidence] promoted ${dynamicEvidence?.manifestPath ?? "unknown"}`,
          );
        }
      } catch (error) {
        if (dynamicEvidencePassed) {
          dynamicEvidenceFinalizeError = error;
        } else {
          console.error(
            `[Betrayal dynamic evidence] diagnostic-only: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
    }
    if (dynamicEvidenceFinalizeError) throw dynamicEvidenceFinalizeError;
  });

  for (const directRollCase of directRollFullChainCases) {
    test(`${directRollCase.title}真实链路从探索翻牌到投骰结算关闭`, async ({
      page,
    }) => {
      await runDirectRollEventFullChain(page, directRollCase);
    });
  }

  test("盔甲真实链路从电话铃声翻牌到物理伤害减伤结算关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-盔甲物理减伤完整链路",
    );
    const screenshotBase = ARMOR_EVIDENCE_DIR;
    const phoneCall = eventByName("电话铃声");
    const armorCard = BETRAYAL_DISCOVERY_POOLS.possessions.omen.find(
      (card) => card.id === "armor",
    );
    if (!armorCard) {
      throw new Error("山屋预兆池缺少盔甲");
    }
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(page.getByTestId("betrayal-room-occupant-hallway-0")).toBeVisible();
    const settledCore = await assertReadyForStateInjection(
      page,
      "盔甲事件检定前的玩家移动",
    );
    const core = { ...settledCore };
    core.drawOrder = ["event"];
    core.eventOrder = [phoneCall];
    core.deckCounts = { ...settledCore.deckCounts, event: 1 };
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      inventory: [{ ...armorCard }],
    };
    setCurrentExplorerVisibleTrait(core, "might", 4);
    setCurrentExplorerVisibleTrait(core, "speed", 4);
    setCurrentExplorerVisibleTrait(core, "knowledge", 4);
    setCurrentExplorerVisibleTrait(core, "sanity", 4);
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = ["armor"];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    const armorShell = page.getByTestId("betrayal-inventory-armor-shell");
    await expect(armorShell).toBeVisible();
    await expect(armorShell).toHaveAttribute(
      "data-rules-summary",
      /受到物理伤害 -1/,
    );
    const beforeCore = await readCurrentCore(page);
    const physicalBefore = physicalTraitTotal(beforeCore, "0");
    const mightPositionBefore = traitTrackPosition(beforeCore, "0", "might");
    const speedPositionBefore = traitTrackPosition(beforeCore, "0", "speed");
    expect(physicalBefore).toBe(8);
    await saveScreenshot(page, `${screenshotBase}/01-盔甲减伤前牌桌可操作.jpg`);

    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await setHarnessRandomQueue(page, [0, 0]);
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 电话铃声/,
    );
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("事件牌已公开，等待投掷");
    await expect(page.getByTestId("betrayal-event-roll-start")).toBeEnabled();
    await saveScreenshot(
      page,
      `${screenshotBase}/03-电话铃声翻出等待玩家投掷.jpg`,
    );

    await page.getByTestId("betrayal-event-roll-start").click();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(discoveryDetail).toContainText(
      "投 2 颗骰子：受到两颗骰子的物理伤害",
    );
    await expect(discoveryDetail).toContainText("受到两颗骰子的物理伤害");
    await expect(rollPanel.getByTestId("betrayal-recent-roll-outcome")).toHaveText(
      "受到两颗骰子的物理伤害",
    );
    await expect(rollPanel.getByTestId("betrayal-recent-roll-total")).toContainText(
      "总点数 0",
    );
    await expect(rollPanel.getByTestId("betrayal-recent-roll-total")).not.toContainText(
      "伤害骰合计",
    );
    await expect(rollPanel.getByTestId("betrayal-recent-roll-damage-dice")).toHaveCount(0);
    await expect(rollPanel).toHaveAttribute("data-visible-dice-source", "recent-roll");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "2");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "0");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 2 });
    await saveScreenshot(page, `${screenshotBase}/04-物理事件骰停稳等待确认.jpg`);

    const beforeFinalizeCore = await readCurrentCore(page);
    expect(beforeFinalizeCore.recentRoll).toMatchObject({
      kind: "eventDiceRoll",
      sourceTitle: "电话铃声",
      dice: [0, 0],
      latestLabel: "受到两颗骰子的物理伤害",
    });
    expect(beforeFinalizeCore.recentRoll?.eventRolledDamageResults).toBeUndefined();
    expect(beforeFinalizeCore.pendingEventRollResolution).toMatchObject({
      sourceTitle: "电话铃声",
    });
    expect(physicalTraitTotal(beforeFinalizeCore, "0")).toBe(physicalBefore);
    expect(traitTrackPosition(beforeFinalizeCore, "0", "might")).toBe(
      mightPositionBefore,
    );
    expect(traitTrackPosition(beforeFinalizeCore, "0", "speed")).toBe(
      speedPositionBefore,
    );

    await finalizePendingEventRollForAllPlayers(
      page,
      "电话铃声物理伤害分支确认后必须重新投掷两颗伤害骰",
      [0.99, 0.99],
    );
    const afterFinalizeCore = await readCurrentCore(page);
    expect(afterFinalizeCore.recentRoll).toMatchObject({
      kind: "eventRolledDamage",
      sourceTitle: "电话铃声",
      rollLabel: "重新投掷的伤害骰",
      dice: [2, 2],
      passiveBonus: 0,
      latestLabel: "造成 3 点物理伤害",
      sourceEventRoll: {
        kind: "eventDiceRoll",
        sourceTitle: "电话铃声",
        dice: [0, 0],
        total: 0,
        latestLabel: "受到两颗骰子的物理伤害",
      },
    });
    expect(afterFinalizeCore.recentRoll?.eventEffectSnapshot).toBeUndefined();
    expect(afterFinalizeCore.recentRoll?.eventRolledDamageResults).toEqual([{
      damageKind: "physical",
      rolls: [2, 2],
      total: 4,
      appliedAmount: 3,
    }]);
    expect(afterFinalizeCore.pendingDamageAllocation).toMatchObject({
      sourceTitle: "电话铃声",
      playerId: "0",
      damageKind: "physical",
      amount: 3,
      originalAmount: 4,
      allowedTraits: ["might", "speed"],
    });
    expect(physicalTraitTotal(afterFinalizeCore, "0")).toBe(physicalBefore);
    expect(traitTrackPosition(afterFinalizeCore, "0", "might")).toBe(
      mightPositionBefore,
    );
    expect(traitTrackPosition(afterFinalizeCore, "0", "speed")).toBe(
      speedPositionBefore,
    );

    const damageRollPanel = page.getByTestId("betrayal-recent-roll-panel");
    await expect(damageRollPanel).toHaveAttribute(
      "data-visible-dice-source",
      "event-rolled-damage",
    );
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-source-title"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-outcome"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-description"),
    ).toHaveText(
      "受到两颗骰子的物理伤害",
    );
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-description"),
    ).toHaveAttribute("data-result-role", "event-damage-description");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-effect"),
    ).toHaveText("实际效果：造成 3 点物理伤害");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-effect"),
    ).toHaveAttribute("data-result-role", "event-damage-effect");
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-total")).toContainText(
      "伤害骰合计 4",
    );
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-total")).not.toContainText(
      "事件总点数 0",
    );
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-total")).not.toContainText(
      /骰面合计|加值/,
    );
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-damage-dice")).toHaveCount(0);
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-effect-damage")).toHaveCount(0);
    const damageRollVisibleText = await readVisibleNonSrText(damageRollPanel);
    expect(damageRollVisibleText).not.toContain("电话铃声");
    expect((damageRollVisibleText.match(/受到两颗骰子的物理伤害/g) ?? [])).toHaveLength(1);
    expect((damageRollVisibleText.match(/实际效果：造成 3 点物理伤害/g) ?? [])).toHaveLength(1);
    expect(damageRollVisibleText).not.toContain("待分配 3 点物理伤害");
    expect(damageRollVisibleText).not.toContain("重新投掷的伤害骰");
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-breakdown")).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-reroll-prompt-outside-dice"),
    ).toHaveAttribute("aria-hidden", "true");
    await expect(
      damageRollPanel.getByTestId("betrayal-reroll-prompt-outside-dice"),
    ).toHaveText("");
    await expect(
      damageRollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "2");
    await expect(
      damageRollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "4");
    await expectVisiblePhysicalDiceBox(damageRollPanel);
    await waitForPhysicalDiceSettled(damageRollPanel);
    await expectPhysicalDiceSeparated(damageRollPanel, { minDiceCount: 2 });
    await expect(page.getByTestId("betrayal-damage-allocation-panel")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}/05-重新投掷两颗物理伤害骰.jpg`);
    await acknowledgeVisibleEventDamageRoll(
      page,
      "电话铃声物理伤害骰确认后才进入伤害分配",
    );

    const allocationPanel = page.getByTestId("betrayal-damage-allocation-panel");
    await expect(allocationPanel).toBeVisible();
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-source")).toContainText(
      "电话铃声",
    );
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).toHaveAttribute("data-visible-source-owner", "panel");
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).not.toHaveClass(/sr-only/);
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-player")).toContainText(
      "伊莎·瓦伦西亚",
    );
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-amount")).toContainText(
      "3 点物理伤害",
    );
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-reduction")).toContainText(
      "盔甲",
    );
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-might"),
    ).toBeEnabled();
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-speed"),
    ).toBeEnabled();
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-knowledge"),
    ).toHaveCount(0);
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-sanity"),
    ).toHaveCount(0);

    await resolveVisibleDamageAllocation(
      page,
      ["might", "might", "speed"],
      `${screenshotBase}/06-盔甲减伤后物理伤害分配面板.jpg`,
    );
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.pendingDamageAllocation).toBeNull();
    const armoredExplorer = findE2eExplorer(afterSettleCore, "0");
    expect(armoredExplorer.traitTracks.might.position).toBe(
      mightPositionBefore - 2,
    );
    expect(armoredExplorer.traitTracks.speed.position).toBe(
      speedPositionBefore - 1,
    );
    await expect(armorShell).toHaveAttribute(
      "data-rules-summary",
      /受到物理伤害 -1/,
    );
    await saveScreenshot(page, `${screenshotBase}/07-盔甲减伤结算结果可见.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const closedCore = await readCurrentCore(page);
    expect(traitTrackPosition(closedCore, "0", "might")).toBe(
      mightPositionBefore - 2,
    );
    expect(traitTrackPosition(closedCore, "0", "speed")).toBe(
      speedPositionBefore - 1,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}/08-关闭后回牌桌状态清空.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-盔甲物理减伤完整链路", diagnostics },
    ]);
  });

  test("头戴耳机真实链路从电话铃声翻牌到精神伤害减伤结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-头戴耳机精神减伤完整链路",
    );
    const screenshotBase = `${RADIO_EVIDENCE_DIR}/_temporary/${Date.now()}-头戴耳机-电话铃声精神减伤`;
    const phoneCall = eventByName("电话铃声");
    const radioCard = BETRAYAL_DISCOVERY_POOLS.possessions.item.find(
      (card) => card.id === "radio",
    );
    if (!radioCard) {
      throw new Error("山屋物品池缺少头戴耳机");
    }
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(page.getByTestId("betrayal-room-occupant-hallway-0")).toBeVisible();
    const settledCore = await assertReadyForStateInjection(
      page,
      "头戴耳机事件检定前的玩家移动",
    );
    const core = { ...settledCore };
    core.drawOrder = ["event"];
    core.eventOrder = [phoneCall];
    core.deckCounts = { ...settledCore.deckCounts, event: 1 };
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      inventory: [{ ...radioCard }],
    };
    setCurrentExplorerVisibleTrait(core, "might", 4);
    setCurrentExplorerVisibleTrait(core, "speed", 4);
    setCurrentExplorerVisibleTrait(core, "knowledge", 4);
    setCurrentExplorerVisibleTrait(core, "sanity", 4);
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = ["radio"];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    const radioShell = page.getByTestId("betrayal-inventory-radio-shell");
    await expect(radioShell).toBeVisible();
    await expect(radioShell).toHaveAttribute(
      "data-rules-summary",
      /受到精神伤害 -1/,
    );
    const beforeCore = await readCurrentCore(page);
    const mentalBefore = mentalTraitTotal(beforeCore, "0");
    const knowledgePositionBefore = traitTrackPosition(beforeCore, "0", "knowledge");
    const sanityPositionBefore = traitTrackPosition(beforeCore, "0", "sanity");
    expect(mentalBefore).toBe(8);
    await saveScreenshot(
      page,
      `${screenshotBase}/01-头戴耳机减伤前牌桌可操作.jpg`,
    );

    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await setHarnessRandomQueue(page, [0.5, 0.5]);
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 电话铃声/,
    );
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("等待投掷");
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    await saveScreenshot(
      page,
      `${screenshotBase}/03-电话铃声翻出等待投掷.jpg`,
    );

    await setHarnessRandomQueue(page, [0.5, 0.5]);
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    let eventRollStarted = false;
    const rollingFramePromise = waitForVisibleRollingDiceFrame(
      page,
      rollPanel,
      "头戴耳机-电话铃声精神伤害",
      `${screenshotBase}/04-精神事件骰真实滚动中.jpg`,
      () => eventRollStarted,
    );
    await eventRollStart.click();
    eventRollStarted = true;
    await expect(rollPanel).toBeVisible();
    const { screenshot: rollingScreenshot, state: rollingState } =
      await rollingFramePromise;
    expect(rollingState.motion).toBe("rolling");
    expect(rollingState.resultStage).toBe(false);
    expect(rollingState.total).toBe(false);
    expect(rollingState.outcome).toBe(false);
    expect(rollingState.discoveryContinueVisible).toBe(false);
    expect(rollingState.rollContinueVisible).toBe(false);
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(rollPanel.getByTestId("betrayal-recent-roll-outcome")).toHaveText(
      "受到一颗骰子的精神伤害",
    );
    await expect(rollPanel.getByTestId("betrayal-recent-roll-total")).toContainText(
      "总点数 2",
    );
    await expect(rollPanel.getByTestId("betrayal-recent-roll-total")).not.toContainText(
      "伤害骰合计",
    );
    await expect(rollPanel.getByTestId("betrayal-recent-roll-damage-dice")).toHaveCount(0);
    await expect(rollPanel).toHaveAttribute("data-visible-dice-source", "recent-roll");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "2");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "2");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 2 });
    const settledScreenshot = await saveScreenshot(
      page,
      `${screenshotBase}/05-精神事件骰停稳等待全员确认.jpg`,
      { waitMs: 300 },
    );
    expect(Buffer.compare(rollingScreenshot, settledScreenshot)).not.toBe(0);

    const beforeFinalizeCore = await readCurrentCore(page);
    expect(beforeFinalizeCore.recentRoll).toMatchObject({
      kind: "eventDiceRoll",
      sourceTitle: "电话铃声",
      dice: [1, 1],
      latestLabel: "受到一颗骰子的精神伤害",
    });
    expect(beforeFinalizeCore.recentRoll?.eventRolledDamageResults).toBeUndefined();
    expect(beforeFinalizeCore.pendingEventRollResolution).toMatchObject({
      sourceTitle: "电话铃声",
    });
    expect(mentalTraitTotal(beforeFinalizeCore, "0")).toBe(mentalBefore);

    await finalizePendingEventRollForAllPlayers(
      page,
      "电话铃声精神伤害分支确认后必须重新投掷一颗伤害骰",
      [0.99],
    );
    const afterFinalizeCore = await readCurrentCore(page);
    expect(afterFinalizeCore.recentRoll).toMatchObject({
      kind: "eventRolledDamage",
      sourceTitle: "电话铃声",
      rollLabel: "重新投掷的伤害骰",
      dice: [2],
      passiveBonus: 0,
      latestLabel: "造成 1 点精神伤害",
      sourceEventRoll: {
        kind: "eventDiceRoll",
        sourceTitle: "电话铃声",
        dice: [1, 1],
        total: 2,
        latestLabel: "受到一颗骰子的精神伤害",
      },
    });
    expect(afterFinalizeCore.recentRoll?.eventEffectSnapshot).toBeUndefined();
    expect(afterFinalizeCore.recentRoll?.eventRolledDamageResults).toEqual([{
      damageKind: "mental",
      rolls: [2],
      total: 2,
      appliedAmount: 1,
    }]);
    expect(afterFinalizeCore.pendingDamageAllocation).toMatchObject({
      sourceTitle: "电话铃声",
      playerId: "0",
      damageKind: "mental",
      amount: 1,
      originalAmount: 2,
      allowedTraits: ["knowledge", "sanity"],
    });
    expect(mentalTraitTotal(afterFinalizeCore, "0")).toBe(mentalBefore);

    const damageRollPanel = page.getByTestId("betrayal-recent-roll-panel");
    await expect(damageRollPanel).toHaveAttribute(
      "data-visible-dice-source",
      "event-rolled-damage",
    );
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-source-title"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-outcome"),
    ).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-description"),
    ).toHaveText(
      "受到一颗骰子的精神伤害",
    );
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-description"),
    ).toHaveAttribute("data-result-role", "event-damage-description");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-effect"),
    ).toHaveText("实际效果：造成 1 点精神伤害");
    await expect(
      damageRollPanel.getByTestId("betrayal-recent-roll-event-effect"),
    ).toHaveAttribute("data-result-role", "event-damage-effect");
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-total")).toContainText(
      "伤害骰合计 2",
    );
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-total")).not.toContainText(
      "事件总点数 2",
    );
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-total")).not.toContainText(
      /骰面合计|加值/,
    );
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-damage-dice")).toHaveCount(0);
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-effect-damage")).toHaveCount(0);
    const mentalDamageRollVisibleText = await readVisibleNonSrText(damageRollPanel);
    expect(mentalDamageRollVisibleText).not.toContain("电话铃声");
    expect((mentalDamageRollVisibleText.match(/受到一颗骰子的精神伤害/g) ?? [])).toHaveLength(1);
    expect((mentalDamageRollVisibleText.match(/实际效果：造成 1 点精神伤害/g) ?? [])).toHaveLength(1);
    expect(mentalDamageRollVisibleText).not.toContain("待分配 1 点精神伤害");
    expect(mentalDamageRollVisibleText).not.toContain("重新投掷的伤害骰");
    await expect(damageRollPanel.getByTestId("betrayal-recent-roll-breakdown")).toHaveCount(0);
    await expect(
      damageRollPanel.getByTestId("betrayal-reroll-prompt-outside-dice"),
    ).toHaveAttribute("aria-hidden", "true");
    await expect(
      damageRollPanel.getByTestId("betrayal-reroll-prompt-outside-dice"),
    ).toHaveText("");
    await expect(
      damageRollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "1");
    await expect(
      damageRollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "2");
    await expectVisiblePhysicalDiceBox(damageRollPanel);
    await waitForPhysicalDiceSettled(damageRollPanel);
    await expectPhysicalDiceSeparated(damageRollPanel, {
      minDiceCount: 1,
      minNormalizedCenterDistance: 0,
      minNormalizedCenterSpan: 0,
    });
    await expect(page.getByTestId("betrayal-damage-allocation-panel")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}/06-重新投掷一颗精神伤害骰.jpg`);
    await acknowledgeVisibleEventDamageRoll(
      page,
      "电话铃声精神伤害骰确认后才进入伤害分配",
    );

    const allocationPanel = page.getByTestId("betrayal-damage-allocation-panel");
    await expect(allocationPanel).toBeVisible();
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-source")).toContainText(
      "电话铃声",
    );
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).toHaveAttribute("data-visible-source-owner", "panel");
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-source"),
    ).not.toHaveClass(/sr-only/);
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-amount")).toContainText(
      "1 点精神伤害",
    );
    await expect(allocationPanel.getByTestId("betrayal-damage-allocation-reduction")).toContainText(
      "头戴耳机",
    );
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-knowledge"),
    ).toBeEnabled();
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-sanity"),
    ).toBeEnabled();
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-might"),
    ).toHaveCount(0);
    await expect(
      allocationPanel.getByTestId("betrayal-damage-allocation-trait-speed"),
    ).toHaveCount(0);

    await resolveVisibleDamageAllocation(
      page,
      ["knowledge"],
      `${screenshotBase}/07-头戴耳机减伤后精神伤害分配面板.jpg`,
    );
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.pendingDamageAllocation).toBeNull();
    expect(mentalTraitTotal(afterSettleCore, "0")).toBe(mentalBefore - 1);
    const protectedExplorer = findE2eExplorer(afterSettleCore, "0");
    expect(protectedExplorer.traitTracks.knowledge.position).toBe(
      knowledgePositionBefore - 1,
    );
    expect(protectedExplorer.traitTracks.sanity.position).toBe(
      sanityPositionBefore,
    );
    await expect(radioShell).toHaveAttribute(
      "data-rules-summary",
      /受到精神伤害 -1/,
    );
    await saveScreenshot(
      page,
      `${screenshotBase}/08-头戴耳机减伤结算结果可见.jpg`,
    );

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const closedCore = await readCurrentCore(page);
    expect(mentalTraitTotal(closedCore, "0")).toBe(mentalBefore - 1);
    expect(traitTrackPosition(closedCore, "0", "knowledge")).toBe(
      knowledgePositionBefore - 1,
    );
    expect(traitTrackPosition(closedCore, "0", "sanity")).toBe(
      sanityPositionBefore,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}/09-关闭后回牌桌状态清空.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-头戴耳机精神减伤完整链路", diagnostics },
    ]);
  });

  async function runEventTraitCheckExtraDiceFullChain(
    page: Page,
    options: {
      itemId: "flashlight" | "lantern";
      itemName: "手电筒" | "灯笼";
      evidenceDir: string;
    },
  ) {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      `betrayal-event-choice-${options.itemName}事件检定加骰完整链路`,
    );
    const settledCore = await assertReadyForStateInjection(
      page,
      `${options.itemName}真实剧本开局结算后准备事件检定`,
    );
    const alienGeometry = eventByName("外星几何");
    const core: BetrayalCore = { ...settledCore };
    core.drawOrder = ["event"];
    core.eventOrder = [alienGeometry];
    pinGroundNorthToEventRoom(core);
    core.deckCounts = { ...settledCore.deckCounts, event: core.eventOrder.length };
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 3,
      },
      inventory: [{ id: options.itemId, name: options.itemName, kind: "item" }],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = [options.itemId];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    const itemShell = page.getByTestId(
      `betrayal-inventory-${options.itemId}-shell`,
    );
    await expect(itemShell).toBeVisible();
    await expect(itemShell).toHaveAttribute(
      "data-rules-summary",
      /事件属性检定额外投 2 骰/,
    );
    await saveScreenshot(
      page,
      `${options.evidenceDir}/01-${options.itemName}加骰前牌桌可操作.jpg`,
    );

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();
    await saveScreenshot(page, `${options.evidenceDir}/02-选择未知房间前.jpg`);

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 外星几何/,
    );
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("事件牌已公开，等待投掷");
    await expect(discoveryDetail).toContainText("请按事件牌要求投掷");
    await saveScreenshot(
      page,
      `${options.evidenceDir}/03-外星几何翻出等待投掷.jpg`,
    );

    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    let eventRollStarted = false;
    const rollingFramePromise = waitForVisibleRollingDiceFrame(
      page,
      rollPanel,
      options.itemName,
      `${options.evidenceDir}/04-滚动中-结果未提前出现.jpg`,
      () => eventRollStarted,
    );
    await eventRollStart.click();
    eventRollStarted = true;
    await expect(rollPanel).toBeVisible();
    const {
      screenshot: rollingScreenshot,
      frames: rollingFrames,
      state: rollingState,
    } = await rollingFramePromise;
    saveItemRollingFrameSequence(options.itemName, rollingFrames);
    expect(rollingState.motion, `${options.itemName} 滚动截图必须采到 rolling 状态。`).toBe(
      "rolling",
    );
    expect(
      rollingState.resultStage,
      `${options.itemName} 滚动截图时不得出现结果层。`,
    ).toBe(false);
    expect(rollingState.total, `${options.itemName} 滚动截图时不得出现总点数。`).toBe(false);
    expect(rollingState.outcome, `${options.itemName} 滚动截图时不得出现结果结论。`).toBe(false);
    expect(
      rollingState.discoveryContinueVisible,
      `${options.itemName} 滚动截图时不得出现返回牌桌按钮。`,
    ).toBe(false);
    expect(
      rollingState.rollContinueVisible,
      `${options.itemName} 滚动截图时不得出现通用返回按钮。`,
    ).toBe(false);
    await expect(rollPanel).toContainText("知识检定");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "5");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "10");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 5 });
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-physics-motion", "settled");
    await expect(
      page.getByTestId("betrayal-discovery-continue"),
      `${options.itemName} 骰盘停稳后必须显示玩家可点击的返回牌桌入口。`,
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-discovery-continue"),
    ).toBeEnabled();
    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-modifier-effect"),
    ).toContainText(`${options.itemName}已生效`);
    const settledScreenshot = await saveScreenshot(
      page,
      `${options.evidenceDir}/05-5骰事件检定骰盘停稳-返回牌桌可见-物品效果已生效.jpg`,
      { waitMs: 300 },
    );
    expect(
      Buffer.compare(rollingScreenshot, settledScreenshot),
      `${options.itemName} 滚动帧与停稳帧必须是不同画面。`,
    ).not.toBe(0);
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(discoveryPanel).toBeHidden({ timeout: 30000 });
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.recentRoll?.dice).toHaveLength(5);
    expect(afterSettleCore.currentExplorer.traits.knowledge).toBe(4);
    await expect(itemShell).toHaveAttribute(
      "data-rules-summary",
      /事件属性检定额外投 2 骰/,
    );
    await saveScreenshot(
      page,
      `${options.evidenceDir}/06-返回牌桌后加骰结算结果可见.jpg`,
    );

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traits.knowledge).toBe(4);
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await saveScreenshot(
      page,
      `${options.evidenceDir}/07-关闭后回牌桌状态清空.jpg`,
    );

    assertNoFatalFrontendErrors([
      {
        label: `betrayal-event-choice-${options.itemName}事件检定加骰完整链路`,
        diagnostics,
      },
    ]);
  }

  test("手电筒真实链路从外星几何翻牌到事件检定额外加骰结算关闭", async ({
    page,
  }) => {
    await runEventTraitCheckExtraDiceFullChain(page, {
      itemId: "flashlight",
      itemName: "手电筒",
      evidenceDir: FLASHLIGHT_EVIDENCE_DIR,
    });
  });

  test("灯笼真实链路从外星几何翻牌到事件检定额外加骰结算关闭", async ({
    page,
  }) => {
    await runEventTraitCheckExtraDiceFullChain(page, {
      itemId: "lantern",
      itemName: "灯笼",
      evidenceDir: LANTERN_EVIDENCE_DIR,
    });
  });

  test("魔法相机真实链路从外星几何翻牌到知识检定改用神志结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-魔法相机知识检定替代完整链路",
    );
    const settledCore = await assertReadyForStateInjection(
      page,
      "魔法相机真实剧本开局结算后准备外星几何",
    );
    const alienGeometry = eventByName("外星几何");
    const core: BetrayalCore = { ...settledCore };
    core.drawOrder = ["event"];
    core.eventOrder = [alienGeometry];
    pinGroundNorthToEventRoom(core);
    core.deckCounts = { ...settledCore.deckCounts, event: core.eventOrder.length };
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 3,
        sanity: 5,
      },
      inventory: [{ id: "camera", name: "魔法相机", kind: "item" }],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = ["camera"];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    const cameraShell = page.getByTestId("betrayal-inventory-camera-shell");
    await expect(cameraShell).toBeVisible();
    await expect(cameraShell).toHaveAttribute(
      "data-rules-summary",
      /知识检定可用神志替代/,
    );
    await expect(page.getByTestId("betrayal-action-use")).toBeDisabled();
    await saveScreenshot(
      page,
      `${MAGIC_CAMERA_EVIDENCE_DIR}/01-魔法相机替代前牌桌可操作.jpg`,
    );

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();
    await saveScreenshot(
      page,
      `${MAGIC_CAMERA_EVIDENCE_DIR}/02-选择未知房间前.jpg`,
    );

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 外星几何/,
    );
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("事件牌已公开，等待投掷");
    await expect(discoveryDetail).toContainText("请按事件牌要求投掷");
    await saveScreenshot(
      page,
      `${MAGIC_CAMERA_EVIDENCE_DIR}/03-外星几何翻出等待投掷.jpg`,
    );

    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    let eventRollStarted = false;
    const rollingFramePromise = waitForVisibleRollingDiceFrame(
      page,
      rollPanel,
      "魔法相机",
      `${MAGIC_CAMERA_EVIDENCE_DIR}/04-滚动中-结果未提前出现.jpg`,
      () => eventRollStarted,
    );
    await eventRollStart.click();
    eventRollStarted = true;
    await expect(rollPanel).toBeVisible();
    const {
      screenshot: rollingScreenshot,
      frames: rollingFrames,
      state: rollingState,
    } = await rollingFramePromise;
    saveItemRollingFrameSequence("魔法相机", rollingFrames);
    expect(rollingState.motion, "魔法相机滚动截图必须采到 rolling 状态。").toBe(
      "rolling",
    );
    expect(rollingState.resultStage, "魔法相机滚动截图时不得出现结果层。").toBe(
      false,
    );
    expect(rollingState.total, "魔法相机滚动截图时不得出现总点数。").toBe(false);
    expect(rollingState.outcome, "魔法相机滚动截图时不得出现结果结论。").toBe(false);
    expect(rollingState.discoveryContinueVisible, "魔法相机滚动截图时不得出现返回牌桌按钮。").toBe(false);
    expect(rollingState.rollContinueVisible, "魔法相机滚动截图时不得出现通用返回按钮。").toBe(false);
    await expect(rollPanel).toContainText("知识检定");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "5");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "10");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 5 });
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-physics-motion", "settled");
    await expect(
      page.getByTestId("betrayal-discovery-continue"),
      "魔法相机骰盘停稳后必须显示返回牌桌入口。",
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeEnabled();
    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-modifier-effect"),
    ).toContainText("魔法相机已生效");
    const settledScreenshot = await saveScreenshot(
      page,
      `${MAGIC_CAMERA_EVIDENCE_DIR}/05-5骰相机替代检定骰盘停稳-返回牌桌可见-物品效果已生效.jpg`,
      { waitMs: 300 },
    );
    expect(
      Buffer.compare(rollingScreenshot, settledScreenshot),
      "魔法相机滚动帧与停稳帧必须是不同画面。",
    ).not.toBe(0);
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(discoveryPanel).toBeHidden({ timeout: 30000 });
    const afterSettleCore = await readCurrentCore(page);
    expect(afterSettleCore.recentRoll?.dice).toHaveLength(5);
    expect(afterSettleCore.currentExplorer.traits.knowledge).toBe(4);
    expect(afterSettleCore.currentExplorer.traits.sanity).toBe(5);
    expect(afterSettleCore.currentExplorer.inventory).toContainEqual({
      id: "camera",
      name: "魔法相机",
      kind: "item",
    });
    expect(afterSettleCore.usedCardIdsThisTurn).not.toContain("camera");
    await expect(cameraShell).toHaveAttribute(
      "data-rules-summary",
      /知识检定可用神志替代/,
    );
    await saveScreenshot(
      page,
      `${MAGIC_CAMERA_EVIDENCE_DIR}/06-返回牌桌后魔法相机替代检定结算结果可见.jpg`,
    );

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traits.knowledge).toBe(4);
    expect(closedCore.currentExplorer.traits.sanity).toBe(5);
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await saveScreenshot(
      page,
      `${MAGIC_CAMERA_EVIDENCE_DIR}/07-关闭后回牌桌状态清空.jpg`,
    );

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-event-choice-魔法相机知识检定替代完整链路",
        diagnostics,
      },
    ]);
  });

  test("书本真实链路从本体使用到小丑房间非战斗检定替代结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-书本非战斗检定替代完整链路",
    );
    const settledCore = await assertReadyForStateInjection(
      page,
      "书本真实剧本开局结算后准备小丑房间",
    );
    const clownRoom = eventByName("小丑房间");
    const core: BetrayalCore = { ...settledCore };
    core.drawOrder = ["event"];
    core.eventOrder = [clownRoom];
    pinGroundNorthToEventRoom(core);
    core.deckCounts = { ...settledCore.deckCounts, event: core.eventOrder.length };
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 5,
        sanity: 2,
      },
      inventory: [{ id: "omen-book", name: "书本", kind: "omen" }],
    };
    setCurrentExplorerVisibleTrait(core, "knowledge", 5);
    setCurrentExplorerVisibleTrait(core, "sanity", 2);
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = ["omen-book"];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    const bookCard = page.getByTestId("betrayal-inventory-omen-book");
    const bookShell = page.getByTestId("betrayal-inventory-omen-book-shell");
    await expect(bookCard).toBeVisible();
    await expect(bookShell).toHaveAttribute(
      "data-rules-summary",
      /下一次非战斗检定可用知识替换/,
    );
    await expect(page.getByTestId("betrayal-action-use")).toBeDisabled();
    await saveScreenshot(
      page,
      `${OMEN_BOOK_EVIDENCE_DIR}/01-书本使用前牌桌可操作.jpg`,
    );

    await bookCard.click();
    await expect(
      page.getByTestId("betrayal-selected-inventory-card-name"),
    ).toContainText("书本");
    await expect(page.getByTestId("betrayal-action-use")).toBeEnabled();
    await saveScreenshot(
      page,
      `${OMEN_BOOK_EVIDENCE_DIR}/02-书本本体已选中准备使用.jpg`,
    );

    await page.getByTestId("betrayal-action-use").click();
    await expect(
      page.getByTestId("betrayal-selected-inventory-card-name"),
    ).toHaveCount(0);
    const afterUseCore = await readCurrentCore(page);
    expect(afterUseCore.currentExplorer.traits.sanity).toBe(1);
    expect(afterUseCore.usedCardIdsThisTurn).toContain("omen-book");
    expect(afterUseCore.nextNonCombatTraitReplacement).toMatchObject({
      playerId: "0",
      sourceCardId: "omen-book",
      replacementTrait: "knowledge",
    });
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText("本回合下一次非战斗检定可用知识替换");

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(
      page,
      `${OMEN_BOOK_EVIDENCE_DIR}/03-书本已使用并选择未知房间前.jpg`,
    );

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(discoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 小丑房间/,
    );
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("事件牌已公开，等待投掷");
    await expect(discoveryDetail).toContainText("请按事件牌要求投掷");
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    let eventRollStarted = false;
    const rollingFramePromise = waitForVisibleRollingDiceFrame(
      page,
      rollPanel,
      "书本",
      `${OMEN_BOOK_EVIDENCE_DIR}/04-滚动中-结果未提前出现.jpg`,
      () => eventRollStarted,
    );
    await eventRollStart.click();
    eventRollStarted = true;
    await expect(rollPanel).toBeVisible();
    const {
      screenshot: rollingScreenshot,
      frames: rollingFrames,
      state: rollingState,
    } = await rollingFramePromise;
    saveItemRollingFrameSequence("书本", rollingFrames);
    expect(rollingState.motion, "书本滚动截图必须采到 rolling 状态。").toBe(
      "rolling",
    );
    expect(rollingState.resultStage, "书本滚动截图时不得出现结果层。").toBe(false);
    expect(rollingState.total, "书本滚动截图时不得出现总点数。").toBe(false);
    expect(rollingState.outcome, "书本滚动截图时不得出现结果结论。").toBe(false);
    expect(rollingState.discoveryContinueVisible, "书本滚动截图时不得出现返回牌桌按钮。").toBe(false);
    expect(rollingState.rollContinueVisible, "书本滚动截图时不得出现通用返回按钮。").toBe(false);
    await expect(rollPanel).toContainText("神志检定");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "5");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "10");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, { minDiceCount: 5 });
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-physics-motion", "settled");
    await expect(rollPanel).toContainText("总点数 10");
    await expect(
      page.getByTestId("betrayal-discovery-continue"),
      "书本替代检定骰盘停稳后必须显示返回牌桌入口。",
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeEnabled();
    await expect(
      rollPanel.getByTestId("betrayal-recent-roll-modifier-effect"),
    ).toContainText("书本已使用");
    const settledScreenshot = await saveScreenshot(
      page,
      `${OMEN_BOOK_EVIDENCE_DIR}/05-小丑房间5骰神志检定停稳-返回牌桌可见-物品效果已生效.jpg`,
      { waitMs: 300 },
    );
    expect(
      Buffer.compare(rollingScreenshot, settledScreenshot),
      "书本滚动帧与停稳帧必须是不同画面。",
    ).not.toBe(0);
    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(discoveryPanel).toBeHidden({ timeout: 30000 });
    const afterRollCore = await readCurrentCore(page);
    expect(afterRollCore.recentRoll?.dice).toHaveLength(5);
    expect(afterRollCore.currentExplorer.traits.sanity).toBe(1);
    expect(afterRollCore.nextNonCombatTraitReplacement).toBeNull();
    await expect(bookShell).toHaveAttribute(
      "data-rules-summary",
      /知识检定 \+1/,
    );
    await saveScreenshot(
      page,
      `${OMEN_BOOK_EVIDENCE_DIR}/06-返回牌桌后书本替代检定结算结果可见.jpg`,
    );

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentExplorer.traits.sanity).toBe(1);
    expect(closedCore.nextNonCombatTraitReplacement).toBeNull();
    await expect(
      page.getByTestId("betrayal-room-occupant-ground-north-0"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await saveScreenshot(
      page,
      `${OMEN_BOOK_EVIDENCE_DIR}/07-关闭后回牌桌状态清空.jpg`,
    );

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-event-choice-书本非战斗检定替代完整链路",
        diagnostics,
      },
    ]);
  });

  test("片刻希望探索事件真实放置三维祝福祭坛", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(page, "betrayal-event-blessing-3d");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [eventByName("片刻希望")];
    pinGroundNorthToEventRoom(core);
    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute("data-direct-target", "true");
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(page.getByTestId("betrayal-room-ground-north")).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(page.getByTestId("betrayal-room-explore-target-ground-north")).toBeVisible();
    await confirmGroundNorthRoomPlacement(page);
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId("betrayal-discovery-detail")).toContainText("祝福");
    const marker = page.getByTestId("betrayal-room-marker-ground-north-blessing");
    await expect(marker).toHaveAttribute("data-three-marker-ready", "", { timeout: 30000 });
    await discoveryPanel.getByTestId("betrayal-discovery-continue").click();
    await expect(discoveryPanel).toHaveCount(0, { timeout: 30000 });
    await saveScreenshot(page, `${EVIDENCE_DIR}/片刻希望-真实放置祝福祭坛.jpg`);
    await expect(page.getByTestId("betrayal-visual-transition-blocker")).toHaveCount(0, { timeout: 30000 });
    const grid = page.getByTestId("betrayal-room-grid");
    const beforeZoom = Number(await grid.getAttribute("data-zoom"));
    const bounds = (await marker.getAttribute("data-tutorial-screen-bounds"))!.split(",").map(Number);
    await page.mouse.move((bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2);
    await page.mouse.wheel(0, -450);
    await expect.poll(async () => Number(await grid.getAttribute("data-zoom"))).toBeGreaterThan(beforeZoom * 1.1);
    await saveScreenshot(page, `${EVIDENCE_DIR}/片刻希望-玩家放大祝福祭坛.jpg`);
    assertNoFatalFrontendErrors([{ label: "betrayal-event-blessing-3d", diagnostics }]);
  });

  test("一条秘密通道真实链路从探索翻牌到检定后选房间结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-一条秘密通道-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/一条秘密通道-完整链路`;
    const secretPassage = eventByName("一条秘密通道");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [secretPassage];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 4,
        sanity: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await eventRollStart.click();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(rollPanel).toContainText("知识检定");
    await expect(rollPanel).toContainText(
      "在任意另一板块放置另一个秘密通道标志物",
    );
    await expect(discoveryPanel.getByTestId("betrayal-discovery-continue")).toBeVisible();
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出并完成知识检定.jpg`,
    );
    await finalizePendingEventRollForAllPlayers(
      page,
      "一条秘密通道知识检定确认后必须进入第二目标板块选择",
    );
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute(
      "aria-label",
      "一条秘密通道",
    );
    await expect(
      page.getByTestId("betrayal-room-event-choice-target-hallway"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "一条秘密通道没有二选一语义，最终提交应由真实房间点击完成，不能先露出额外确认按钮",
    ).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-04-知识检定后选择第二板块.jpg`);

    await page.getByTestId("betrayal-room-hallway").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("在当前板块放置秘密通道标志物");
    await expect(discoveryDetail).toContainText("在门厅放置秘密通道标志物");
    await expect(discoveryDetail).toContainText("知识 +1");
    const resultContinue = discoveryPanel.getByTestId("betrayal-discovery-continue");
    await expect(resultContinue).toBeVisible();
    await expect(resultContinue).toContainText(/确认/);
    await expect(
      page.getByTestId("betrayal-room-marker-ground-north-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await expect(
      page.getByTestId("betrayal-room-marker-hallway-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await saveScreenshot(page, `${screenshotBase}-05-结算结果可见.jpg`);

    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-marker-ground-north-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await expect(
      page.getByTestId("betrayal-room-marker-hallway-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await saveScreenshot(page, `${screenshotBase}-06-关闭后.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-一条秘密通道-完整链路", diagnostics },
    ]);
  });

  test("移动端横屏一条秘密通道完整链路从移动探索到选择结算关闭", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-mobile-secret-passage-full-chain",
    );
    const screenshotBase = `${EVIDENCE_DIR}/移动端横屏-一条秘密通道-完整链路`;
    const secretPassage = eventByName("一条秘密通道");
    const core = createRuntimeCore();
    core.drawOrder = ["event"];
    core.eventOrder = [secretPassage];
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        knowledge: 4,
        sanity: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await page.setViewportSize(MOBILE_LANDSCAPE_REFERENCE_VIEWPORT);
    await startBetrayalScenarioFromRealEntry(
      page,
      "0",
      false,
      "bgForceCoarsePointer=1",
    );
    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator("html")).toHaveAttribute(
      "data-mobile-layout-preset",
      "board-shell",
    );
    await expect(
      page.getByTestId("betrayal-desktop-layout"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-move")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await expectMobilePrimaryMapFocus(page, "移动端一条秘密通道初始牌桌");
    await saveScreenshot(page, `${screenshotBase}-01-移动端牌桌入口.jpg`);

    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-occupant-hallway-0"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-02-移动后可探索.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await eventRollStart.click();
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(rollPanel).toContainText("知识检定");
    await expect(rollPanel).toContainText("总点数 8");
    await expect(rollPanel).toContainText(
      "在任意另一板块放置另一个秘密通道标志物",
    );
    await expect(discoveryPanel.getByTestId("betrayal-discovery-continue")).toBeVisible();
    await expectMobileDiscoveryRollLayout(page, "移动端一条秘密通道事件检定结果");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, {
      minDiceCount: 4,
      minCanvasClientWidth: 240,
      minCanvasClientHeight: 200,
    });
    await expectMobileDiceBoxStable(rollPanel, "移动端一条秘密通道选择态");
    await finalizePendingEventRollForAllPlayers(
      page,
      "移动端一条秘密通道知识检定确认后必须进入第二目标板块选择",
    );
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "一条秘密通道");
    await expect(page.getByTestId("betrayal-room-event-choice-target-hallway")).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "移动端一条秘密通道没有二选一语义，最终提交应由真实房间点击完成，不能先露出额外确认按钮",
    ).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-04-知识检定后选择第二板块.jpg`);

    await page.getByTestId("betrayal-room-hallway").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("在当前板块放置秘密通道标志物");
    await expect(discoveryDetail).toContainText("在门厅放置秘密通道标志物");
    await expect(discoveryDetail).toContainText("知识 +1");
    const resultContinue = discoveryPanel.getByTestId("betrayal-discovery-continue");
    await expect(resultContinue).toBeVisible();
    await expect(resultContinue).toContainText(/确认/);
    await expect(
      page.getByTestId("betrayal-room-marker-ground-north-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await expect(
      page.getByTestId("betrayal-room-marker-hallway-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await saveScreenshot(page, `${screenshotBase}-06-结算结果可读.jpg`);

    await page.getByTestId("betrayal-discovery-continue").click();
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-marker-ground-north-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await expect(
      page.getByTestId("betrayal-room-marker-hallway-secret-passage"),
    ).toHaveAttribute("data-three-marker-ready", "");
    await saveScreenshot(page, `${screenshotBase}-07-关闭后回牌桌.jpg`);

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-event-choice-mobile-secret-passage-full-chain",
        diagnostics,
      },
    ]);
  });

  test("移动端事件检定复核不能隐藏整套牌桌 UI", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-mobile-event-roll-review-keeps-table-chrome",
    );
    const screenshotBase = `${EVIDENCE_DIR}/移动端横屏-事件检定复核保留牌桌`;
    const sourceTitle = "地下回声";
    const core = createRuntimeCore();
    core.latestDiscovery = {
      kind: "event",
      title: sourceTitle,
      summary: "知识检定已结算",
      detail: "检定成功；知识 +1。",
      tone: "accent",
    };
    core.latestDiscoveryOwnerPlayerId = "0";
    core.recentRoll = {
      id: "mobile-event-trait-review",
      kind: "eventTraitCheck",
      playerId: "0",
      sourceTitle,
      trait: "knowledge",
      rollLabel: "知识检定",
      dice: [3],
      passiveBonus: 0,
      latestLabel: "检定成功",
      consumedRabbitFootCardIds: [],
    } satisfies BetrayalRecentRollState;
    core.pendingEventChoice = null;
    core.pendingEventRollStart = null;
    core.pendingEventRollResolution = null;
    core.pendingCardResolutionQueue = [];
    core.turnEndedByDiscovery = true;
    core.recommendedAction = "endTurn";
    core.activityLog = [
      { id: "mobile-event-review-log", text: sourceTitle, tone: "accent" },
    ];

    await page.setViewportSize(MOBILE_LANDSCAPE_REFERENCE_VIEWPORT);
    await startBetrayalScenarioFromRealEntry(
      page,
      "0",
      false,
      "bgForceCoarsePointer=1",
    );
    await injectCore(page, core);

    await expect(page.getByTestId("betrayal-desktop-layout")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "data-mobile-layout-preset",
      "board-shell",
    );
    await expect(page.getByTestId("betrayal-phase-chip")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-status-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toBeVisible();
    await waitForPhysicalDiceSettled(
      page.getByTestId("betrayal-recent-roll-panel"),
    );
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-continue")).toHaveText(
      /返回牌桌/,
    );
    await saveScreenshot(page, `${screenshotBase}-01-事件检定复核.jpg`);

    await page.setViewportSize(DESKTOP_REFERENCE_VIEWPORT);
    await expect(page.getByTestId("betrayal-phase-chip")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-status-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-02-PC对照.jpg`);

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-mobile-event-roll-review-keeps-table-chrome",
        diagnostics,
      },
    ]);
  });

  test("移动端横屏蜘蛛事件保持 PC 弹窗同构完整链路", async ({ page }) => {
    test.setTimeout(180000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-mobile-spider-pc-like-layout",
    );
    const screenshotBase = `${EVIDENCE_DIR}/_temporary/${Date.now()}-移动端横屏-蜘蛛-PC同构弹窗`;
    const spider = eventByName("蜘蛛！");
    await page.setViewportSize(MOBILE_LANDSCAPE_REFERENCE_VIEWPORT);
    await startBetrayalScenarioFromRealEntry(
      page,
      "0",
      false,
      "bgForceCoarsePointer=1",
    );
    const core = await assertReadyForStateInjection(
      page,
      "移动端真实剧本开局结算后准备蜘蛛事件态",
    );
    expect(core.currentExplorer.roomId).toBe("entrance-hall");
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-occupant-hallway-0"),
    ).toBeVisible();
    const movedCore = await assertReadyForStateInjection(
      page,
      "移动端玩家移动到门厅走廊并完成结算",
    );
    expect(movedCore.currentExplorer.roomId).toBe("hallway");
    const eventCore = { ...movedCore };
    eventCore.drawOrder = ["event"];
    eventCore.eventOrder = [spider];
    eventCore.deckCounts.event = eventCore.eventOrder.length;
    pinGroundNorthToEventRoom(eventCore);
    eventCore.currentExplorer = {
      ...eventCore.currentExplorer,
      traits: {
        ...eventCore.currentExplorer.traits,
        sanity: 4,
        speed: 4,
      },
      inventory: [],
    };
    eventCore.currentExplorerTraits = { ...eventCore.currentExplorer.traits };
    eventCore.currentExplorerInventory = [];

    await injectCore(page, eventCore, "移动端移动结算后准备探索事件房");
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator("html")).toHaveAttribute(
      "data-mobile-layout-preset",
      "board-shell",
    );
    await expect(
      page.getByTestId("betrayal-desktop-layout"),
    ).toBeVisible();
    await expectMobilePrimaryMapFocus(page, "移动端蜘蛛初始牌桌");

    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-选择未知房间.jpg`);

    await setHarnessRandomQueue(page, [0.6, 0.6, 0.6, 0.6]);
    await page.getByTestId("betrayal-room-ground-north").click();
    await expect(page.getByTestId("betrayal-room-placement-panel")).toBeVisible();
    await saveScreenshot(
      page,
      `${screenshotBase}-01a-确认房间朝向放置事件房.jpg`,
    );
    await page.getByTestId("betrayal-room-placement-confirm").click();
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    await setHarnessRandomQueue(page, [0.6, 0.6, 0.6, 0.6]);
    await eventRollStart.click();
    await expect(discoveryPanel).toBeVisible();
    await settleVisibleDiscoveryRollIfPresent(page);
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeVisible({
      timeout: 30000,
    });
    await finalizePendingEventRollForAllPlayers(
      page,
      "蜘蛛事件骰确认后必须进入4+效果选择",
    );
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "蜘蛛！");
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    const rollPanel = page.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await expect(rollPanel).toContainText("神志检定");
    await expect(rollPanel).toContainText("总点数 4");
    await expect(rollPanel).toContainText("获得 1 点神志或速度");
    await expect(
      page.getByTestId("betrayal-event-choice-trait-sanity"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-speed"),
    ).toBeVisible();
    await expectMobileEventChoiceLayout(page, "移动端蜘蛛翻牌选择态");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expectPhysicalDiceSeparated(rollPanel, {
      minDiceCount: 4,
      minCanvasClientWidth: 240,
      minCanvasClientHeight: 160,
      minDieVisualSize: 32,
    });
    await expectMobileDiceBoxStable(rollPanel, "移动端蜘蛛选择态");
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "移动端蜘蛛没有二选一语义，选择态不应露出额外确认按钮",
    ).toHaveCount(0);
    await saveScreenshot(
      page,
      `${screenshotBase}-02-事件牌骰盘和横排选项同屏.jpg`,
    );

    const mobileBeforeChoiceCore = await readCurrentCore(page);
    const mobileSpeedPositionBefore =
      mobileBeforeChoiceCore.currentExplorer.traitTracks.speed.position;
    await page.getByTestId("betrayal-event-choice-trait-speed").click();
    const mobileRoomTarget = page.getByTestId(
      "betrayal-room-event-choice-target-hallway",
    );
    await expect(mobileRoomTarget).toBeVisible();
    await expect(mobileRoomTarget).toHaveAttribute(
      "data-event-target-selected",
      "false",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-rooms"),
      "移动端不能在事件选择面板里新增“地图 / 门厅”代理目标块，目标必须由地图房间本体承接",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-room-hallway"),
      "移动端不能用“门厅”文字块替代真实地图房间点击",
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="betrayal-room-event-choice-target-label-"]'),
      "移动端不能给地图目标额外叠“点门厅/已选门厅”这类 PC 没有的标签",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-room-instruction"),
      "移动端不能新增 PC 没有的房间说明正文",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "移动端蜘蛛选择速度后还未点最终房间，也不应出现额外确认按钮",
    ).toHaveCount(0);
    await expectEventMapTargetSelectionForeground(
      page,
      "移动端蜘蛛4+效果处理中选择相邻房间",
      "betrayal-room-event-choice-target-hallway",
      "betrayal-room-hallway",
    );
    await saveScreenshot(
      page,
      `${screenshotBase}-03-4+效果处理中选择相邻房间.jpg`,
    );

    await page.getByTestId("betrayal-room-hallway").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const spiderResolutionPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(
      spiderResolutionPanel,
      "移动端蜘蛛放置后必须展示正式事件效果确认",
    ).toBeVisible();
    await expect(spiderResolutionPanel).toHaveAttribute(
      "aria-label",
      /事件牌 蜘蛛！/,
    );
    await expect(spiderResolutionPanel).toContainText("事件效果");
    await expect(spiderResolutionPanel).toContainText("速度 +1");
    const spiderResolutionConfirm = spiderResolutionPanel.getByTestId(
      "betrayal-discovery-continue",
    );
    await expect(spiderResolutionConfirm).toBeVisible();
    await expect(spiderResolutionConfirm).toHaveAttribute(
      "data-pending-card-resolution-step",
      "1/1",
    );
    await saveScreenshot(
      page,
      `${screenshotBase}-04-点击门厅后事件效果确认.jpg`,
    );
    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-room-hallway")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await saveScreenshot(
      page,
      `${screenshotBase}-05-点击确认后回牌桌.jpg`,
    );
    const mobileSettledCore = await readCurrentCore(page);
    expect(mobileSettledCore.pendingEventChoice).toBeNull();
    expect(
      mobileSettledCore.currentExplorer.traitTracks.speed.position,
      "移动端蜘蛛效果处理完成后必须真实让速度轨道前进 1 格，不得只显示结果文案",
    ).toBe(mobileSpeedPositionBefore + 1);
    expect(
      mobileSettledCore.currentExplorerTraits.speed,
      "移动端蜘蛛效果处理完成后 UI 属性快照必须同步真实速度数值",
    ).toBe(mobileSettledCore.currentExplorer.traits.speed);
    expect(
      mobileSettledCore.currentExplorer.roomId,
      "移动端蜘蛛效果处理完成后探索者必须真实放置到所选相邻板块",
    ).toBe("hallway");
    expect(mobileSettledCore.activeRoomId).toBe("hallway");
    expect(mobileSettledCore.recommendedAction).toBe("endTurn");
    expect(mobileSettledCore.turnEndedByDiscovery).toBe(true);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-hallway-0"),
      "移动端蜘蛛点选最终房间后，探索者 token 必须留在所选门厅房间",
    ).toBeVisible();

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-event-choice-mobile-spider-pc-like-layout",
        diagnostics,
      },
    ]);
  });

  test("脑状食品真实链路从探索翻牌到检定后选属性结算关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-脑状食品-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/_temporary/${Date.now()}-脑状食品-完整链路`;
    const brainFood = eventByName("脑状食品");
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(page.getByTestId("betrayal-room-occupant-hallway-0")).toBeVisible();
    const settledCore = await assertReadyForStateInjection(
      page,
      "脑状食品探索前的玩家移动",
    );
    const core = { ...settledCore };
    core.drawOrder = ["event"];
    core.eventOrder = [brainFood];
    core.deckCounts = { ...settledCore.deckCounts, event: core.eventOrder.length };
    pinGroundNorthToEventRoom(core);
    core.currentExplorer = {
      ...core.currentExplorer,
      traits: {
        ...core.currentExplorer.traits,
        might: 4,
        speed: 4,
        sanity: 4,
      },
      inventory: [],
    };
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorerInventory = [];

    await injectCore(page, core);
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-ground-north"),
    ).toHaveAccessibleName(/未探索.*一层.*可探索/);

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await confirmGroundNorthRoomPlacement(page);
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible();
    await expect(discoveryPanel).toHaveAttribute("aria-label", /事件牌 脑状食品/);
    await expect(
      page.getByTestId("betrayal-discovery-card-front-atlas"),
    ).toBeVisible();
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出等待投掷.jpg`,
    );

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    const rollPanel = discoveryPanel.getByTestId("betrayal-recent-roll-panel");
    let eventRollStarted = false;
    const rollingFramePromise = waitForVisibleRollingDiceFrame(
      page,
      rollPanel,
      "脑状食品-力量检定",
      `${screenshotBase}-04-力量检定骰子真实滚动中.jpg`,
      () => eventRollStarted,
    );
    await eventRollStart.click();
    eventRollStarted = true;
    await expect(rollPanel).toBeVisible();
    const { screenshot: rollingScreenshot, state: rollingState } =
      await rollingFramePromise;
    expect(rollingState.motion).toBe("rolling");
    expect(rollingState.resultStage).toBe(false);
    expect(rollingState.total).toBe(false);
    expect(rollingState.outcome).toBe(false);
    expect(rollingState.discoveryContinueVisible).toBe(false);
    expect(rollingState.rollContinueVisible).toBe(false);
    await expect(rollPanel).toContainText("力量检定");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-count", "4");
    await expect(
      rollPanel.getByTestId("betrayal-house-dice-3d-group"),
    ).toHaveAttribute("data-dice-rule-subtotal", "8");
    await expectVisiblePhysicalDiceBox(rollPanel);
    await waitForPhysicalDiceSettled(rollPanel);
    await expect(rollPanel).toContainText("总点数 8");
    await expect(rollPanel).toContainText("获得 1 点力量或速度");
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeEnabled();
    const settledScreenshot = await saveScreenshot(
      page,
      `${screenshotBase}-05-力量检定骰盘停稳等待确认.jpg`,
      { waitMs: 300 },
    );
    expect(Buffer.compare(rollingScreenshot, settledScreenshot)).not.toBe(0);

    await page.getByTestId("betrayal-discovery-continue").click();
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "脑状食品");
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-might"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-speed"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "脑状食品奖励没有二选一语义，最终提交应由奖励属性点击完成，不能先露出额外确认按钮",
    ).toHaveCount(0);
    await expectEventChoiceKeepsTurnBlocked(page, "脑状食品事件选择未处理前");
    await saveScreenshot(
      page,
      `${screenshotBase}-06-停稳后属性选择.jpg`,
    );

    await page.getByTestId("betrayal-event-choice-trait-speed").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    await expect(discoveryPanel).toBeVisible();
    const discoveryDetail = page.getByTestId("betrayal-discovery-detail");
    await expect(discoveryDetail).toContainText("速度 +1");
    await expectDiscoveryResultKeepsTurnBlocked(
      page,
      "脑状食品结算结果未关闭前",
      { effectOnly: true },
    );
    await saveScreenshot(page, `${screenshotBase}-07-结算结果可见.jpg`);

    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toHaveCount(0);
    const closedCore = await readCurrentCore(page);
    expect(closedCore.currentPlayer).toBe("0");
    expect(closedCore.currentExplorer.playerId).toBe("0");
    expect(closedCore.recommendedAction).toBe("endTurn");
    expect(closedCore.turnEndedByDiscovery).toBe(true);
    await expect(page.getByTestId("betrayal-action-rail")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-endTurn")).toBeVisible();
    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-08-关闭后.jpg`);

    await page.getByTestId("betrayal-action-endTurn").click();
    await expect
      .poll(
        async () => {
          const nextCore = await readCurrentCore(page);
          return {
            currentPlayer: nextCore.currentPlayer,
            currentExplorerPlayerId: nextCore.currentExplorer.playerId,
            recommendedAction: nextCore.recommendedAction,
            recentRollKind: nextCore.recentRoll?.kind ?? null,
            turnEndedByDiscovery: nextCore.turnEndedByDiscovery,
          };
        },
        {
          message: "事件、投骰和结算读完并结束回合后恢复可移动",
          timeout: 10000,
        },
      )
      .toMatchObject({
        currentPlayer: "0",
        currentExplorerPlayerId: "0",
        recommendedAction: "move",
        recentRollKind: null,
        turnEndedByDiscovery: false,
      });
    await expect(page.getByTestId("betrayal-action-move")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-09-下一回合可移动.jpg`);

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-脑状食品-完整链路", diagnostics },
    ]);
  });

  test("蜘蛛真实链路从探索翻牌到检定后处理4+效果再关闭", async ({ page }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-event-choice-蜘蛛-完整链路",
    );
    const screenshotBase = `${EVIDENCE_DIR}/_temporary/${Date.now()}-蜘蛛-完整链路`;
    const spider = eventByName("蜘蛛！");
    const core = await assertReadyForStateInjection(
      page,
      "PC 真实剧本开局结算后准备蜘蛛事件态",
    );
    expect(core.currentExplorer.roomId).toBe("entrance-hall");
    await expect(page.getByTestId("betrayal-room-hallway")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await page.getByTestId("betrayal-room-hallway").click();
    await expect(
      page.getByTestId("betrayal-room-occupant-hallway-0"),
    ).toBeVisible();
    const movedCore = await assertReadyForStateInjection(
      page,
      "PC 玩家移动到门厅走廊并完成结算",
    );
    expect(movedCore.currentExplorer.roomId).toBe("hallway");
    const eventCore = { ...movedCore };
    eventCore.drawOrder = ["event"];
    eventCore.eventOrder = [spider];
    eventCore.deckCounts.event = eventCore.eventOrder.length;
    pinGroundNorthToEventRoom(eventCore);
    eventCore.currentExplorer = {
      ...eventCore.currentExplorer,
      traits: {
        ...eventCore.currentExplorer.traits,
        sanity: 4,
        speed: 4,
      },
      inventory: [],
    };
    eventCore.currentExplorerTraits = { ...eventCore.currentExplorer.traits };
    eventCore.currentExplorerInventory = [];

    await injectCore(page, eventCore, "PC 移动结算后准备探索事件房");
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });

    await expect(page.getByTestId("betrayal-room-ground-north")).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await saveScreenshot(page, `${screenshotBase}-01-探索前.jpg`);

    await expect(page.getByTestId("betrayal-action-explore")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-north"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-room-explore-target-ground-south"),
    ).toBeVisible();

    await setHarnessRandomQueue(page, [0.6, 0.6, 0.6, 0.6]);
    await page.getByTestId("betrayal-room-ground-north").click();
    await expect(page.getByTestId("betrayal-room-placement-panel")).toBeVisible();
    await saveScreenshot(
      page,
      `${screenshotBase}-02a-确认房间朝向放置事件房.jpg`,
    );
    await page.getByTestId("betrayal-room-placement-confirm").click();
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    const discoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(discoveryPanel).toBeVisible({ timeout: 30000 });
    const eventRollStart = page.getByTestId("betrayal-event-roll-start");
    await expect(eventRollStart).toBeVisible();
    await expect(eventRollStart).toBeEnabled();
    await setHarnessRandomQueue(page, [0.6, 0.6, 0.6, 0.6]);
    await eventRollStart.click();
    await expect(discoveryPanel).toBeVisible();
    await waitForPhysicalDiceSettled(
      discoveryPanel.getByTestId("betrayal-recent-roll-panel"),
    );
    await expect(page.getByTestId("betrayal-discovery-continue")).toBeVisible();
    await finalizePendingEventRollForAllPlayers(
      page,
      "蜘蛛事件骰确认后必须进入4+效果选择",
    );
    const eventChoicePanel = page.getByTestId("betrayal-event-choice-panel");
    await expect(eventChoicePanel).toHaveAttribute("aria-label", "蜘蛛！");
    await expect(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
    ).toBeVisible();
    const rollPanel = page.getByTestId("betrayal-recent-roll-panel");
    await expect(rollPanel).toBeVisible();
    await expect(rollPanel).toContainText("神志检定");
    await expect(rollPanel).toContainText("总点数 4");
    await expect(rollPanel).toContainText("获得 1 点神志或速度");
    await expect(
      page.getByTestId("betrayal-event-choice-trait-sanity"),
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-event-choice-trait-speed"),
    ).toBeVisible();
    await expectAtlasFrameImageRendered(
      page.getByTestId("betrayal-event-choice-card-front-atlas"),
      "PC 蜘蛛选择态事件牌",
    );
    await expectDesktopEventChoiceLayout(page, "PC 蜘蛛选择态");
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "PC 蜘蛛没有二选一语义，选择态不应露出额外确认按钮",
    ).toHaveCount(0);
    await saveScreenshot(
      page,
      `${screenshotBase}-03-事件牌翻出已有神志检定.jpg`,
    );

    const pcBeforeChoiceCore = await readCurrentCore(page);
    const pcSpeedPositionBefore =
      pcBeforeChoiceCore.currentExplorer.traitTracks.speed.position;
    await page.getByTestId("betrayal-event-choice-trait-speed").click();
    const pcRoomTarget = page.getByTestId(
      "betrayal-room-event-choice-target-hallway",
    );
    await expect(pcRoomTarget).toBeVisible();
    await expect(pcRoomTarget).toHaveAttribute(
      "data-event-target-selected",
      "false",
    );
    await expect(
      page.getByTestId("betrayal-event-choice-rooms"),
      "PC 不能在事件选择面板里新增“地图 / 门厅”代理目标块，目标必须由地图房间本体承接",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-room-hallway"),
      "PC 不能用“门厅”文字块替代真实地图房间点击",
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="betrayal-room-event-choice-target-label-"]'),
      "PC 不能给地图目标额外叠“点门厅/已选门厅”这类代理标签",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-room-instruction"),
      "PC 不能新增房间说明正文替代真实地图目标点击",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-event-choice-confirm"),
      "PC 蜘蛛选择速度后还未点最终房间，也不应出现额外确认按钮",
    ).toHaveCount(0);
    await expectEventMapTargetSelectionForeground(
      page,
      "PC 蜘蛛4+效果处理中选择相邻房间",
      "betrayal-room-event-choice-target-hallway",
      "betrayal-room-hallway",
    );
    await saveScreenshot(
      page,
      `${screenshotBase}-04-4+效果处理中选择相邻房间.jpg`,
    );

    await page.getByTestId("betrayal-room-hallway").click();
    await expect(eventChoicePanel).toBeHidden({ timeout: 30000 });
    const spiderDiscoveryPanel = page.getByTestId("betrayal-discovery-panel");
    await expect(
      spiderDiscoveryPanel,
      "PC 蜘蛛点选最终房间后应进入事件效果确认队列，而不是直接丢失结算承接",
    ).toBeVisible();
    await expect(spiderDiscoveryPanel).toHaveAttribute(
      "aria-label",
      /事件牌 蜘蛛！/,
    );
    await expect(spiderDiscoveryPanel).toContainText("事件效果");
    await expect(spiderDiscoveryPanel).toContainText("确认");
    await expect(
      spiderDiscoveryPanel.getByTestId("betrayal-discovery-continue"),
    ).toHaveAttribute("data-pending-card-resolution-step", "1/1");
    await saveScreenshot(page, `${screenshotBase}-05-点击门厅后事件效果确认.jpg`);
    await dismissDiscoveryPanel(page);
    await expect(page.getByTestId("betrayal-board")).toBeVisible();
    await expect(page.getByTestId("betrayal-room-hallway")).toBeVisible();
    await expect(page.getByTestId("betrayal-discovery-panel")).toHaveCount(0);
    await saveScreenshot(page, `${screenshotBase}-06-关闭后回牌桌.jpg`);
    const pcSettledCore = await readCurrentCore(page);
    expect(pcSettledCore.pendingEventChoice).toBeNull();
    expect(
      pcSettledCore.currentExplorer.traitTracks.speed.position,
      "PC 蜘蛛效果处理完成后必须真实让速度轨道前进 1 格，不得只显示结果文案",
    ).toBe(pcSpeedPositionBefore + 1);
    expect(
      pcSettledCore.currentExplorerTraits.speed,
      "PC 蜘蛛效果处理完成后 UI 属性快照必须同步真实速度数值",
    ).toBe(pcSettledCore.currentExplorer.traits.speed);
    expect(
      pcSettledCore.currentExplorer.roomId,
      "PC 蜘蛛效果处理完成后探索者必须真实放置到所选相邻板块",
    ).toBe("hallway");
    expect(pcSettledCore.activeRoomId).toBe("hallway");
    expect(pcSettledCore.recommendedAction).toBe("endTurn");
    expect(pcSettledCore.turnEndedByDiscovery).toBe(true);
    await expect(page.getByTestId("betrayal-event-choice-panel")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-occupant-hallway-0"),
      "PC 蜘蛛点选最终房间后，探索者 token 必须留在所选门厅房间",
    ).toBeVisible();

    assertNoFatalFrontendErrors([
      { label: "betrayal-event-choice-蜘蛛-完整链路", diagnostics },
    ]);
  });
});
