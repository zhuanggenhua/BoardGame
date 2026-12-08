import { expect, test } from "@playwright/test";
import {
  assertNoFatalFrontendErrors,
  attachPageDiagnostics,
} from "../helpers/common";
import {
  clickBetrayalSceneFigure,
  getBetrayalSceneFigurePoint,
  createFirstScenarioReadyToLearnAboutJackRuntimeCore,
  createCrimsonJackReadyToExorciseRuntimeCore,
  createFirstScenarioReadyToStudyExorcismRuntimeCore,
  createHeroAttackTraitorReadyRuntimeCore,
  createTradeReadyRuntimeCore,
  initBetrayalContext,
  injectCore,
  saveScreenshot,
  setHarnessRandomQueue,
  waitForBetrayalPageReady,
  waitForPhysicalDiceSettled,
} from "./betrayalTestHelpers";

const EVIDENCE_DIR = "evidence/山屋惊魂-首剧本核心交互";
const TRADE_INITIAL_SCREENSHOT = `${EVIDENCE_DIR}/01-山屋惊魂-交易-初始待选择.jpg`;
const TRADE_ITEM_SELECTED_SCREENSHOT = `${EVIDENCE_DIR}/02-山屋惊魂-交易-已选物品.jpg`;
const TRADE_TARGET_SELECTED_SCREENSHOT = `${EVIDENCE_DIR}/03-山屋惊魂-交易-已选目标待确认.jpg`;
const TRADE_REQUEST_SENT_SCREENSHOT = `${EVIDENCE_DIR}/04-山屋惊魂-交易-发送请求等待同意.jpg`;
const TRADE_AGREEMENT_INCOMING_SCREENSHOT = `${EVIDENCE_DIR}/05-山屋惊魂-交易-接收方同意前.jpg`;
const TRADE_DONE_SCREENSHOT = `${EVIDENCE_DIR}/06-山屋惊魂-交易-同意后交出.jpg`;
const LEARN_READY_SCREENSHOT = `${EVIDENCE_DIR}/05-山屋惊魂-调查杰克-执行前.jpg`;
const LEARN_DONE_SCREENSHOT = `${EVIDENCE_DIR}/06-山屋惊魂-调查杰克-成功后.jpg`;
const STUDY_READY_SCREENSHOT = `${EVIDENCE_DIR}/07-山屋惊魂-研究法阵-执行前.jpg`;
const STUDY_DONE_SCREENSHOT = `${EVIDENCE_DIR}/08-山屋惊魂-研究法阵-成功后.jpg`;
const ATTACK_READY_SCREENSHOT = `${EVIDENCE_DIR}/09-山屋惊魂-英雄攻击叛徒-执行前.jpg`;
const ATTACK_DONE_SCREENSHOT = `${EVIDENCE_DIR}/10-山屋惊魂-英雄攻击叛徒-命中后.jpg`;
const LEARN_TEAMMATE_READY_SCREENSHOT = `${EVIDENCE_DIR}/11-山屋惊魂-调查杰克-帮队友前.jpg`;
const LEARN_TEAMMATE_DONE_SCREENSHOT = `${EVIDENCE_DIR}/12-山屋惊魂-调查杰克-帮队友后.jpg`;
const EXORCISE_NO_CIRCLE_READY_SCREENSHOT = `${EVIDENCE_DIR}/13-山屋惊魂-无 法阵驱魔-执行前.jpg`;
const EXORCISE_NO_CIRCLE_DONE_SCREENSHOT = `${EVIDENCE_DIR}/14-山屋惊魂-无 法阵驱魔-反扑后.jpg`;

async function assertTradeLayoutDoesNotCoverMap(
  page: import("@playwright/test").Page,
) {
  const metrics = await page.evaluate(() => {
    const rectOf = (testId: string) => {
      const element = document.querySelector(`[data-testid="${testId}"]`);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };
    const rope = document.querySelector(
      '[data-testid="betrayal-inventory-rope"]',
    );
    const ropeImage = rope?.querySelector<HTMLImageElement>(
      '[data-testid="betrayal-inventory-rope-front-atlas"]',
    );
    const omenBook = document.querySelector(
      '[data-testid="betrayal-inventory-omen-book"]',
    );
    const omenBookImage = omenBook?.querySelector<HTMLImageElement>(
      '[data-testid="betrayal-inventory-omen-book-front-atlas"]',
    );
    const ropeText = rope?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const allInventoryText =
      document
        .querySelector('[data-testid="betrayal-inventory-section"]')
        ?.textContent?.replace(/\s+/g, " ")
        .trim() ?? "";
    return {
      inventory: rectOf("betrayal-inventory-section"),
      itemRow: rectOf("betrayal-inventory-row-item"),
      omenRow: rectOf("betrayal-inventory-row-omen"),
      roomGrid: rectOf("betrayal-room-grid"),
      roomPanel: rectOf("betrayal-room-panel"),
      rope: rectOf("betrayal-inventory-rope"),
      omenBook: rectOf("betrayal-inventory-omen-book"),
      ropeImageAsset: ropeImage?.getAttribute("data-asset-src") ?? "",
      ropeImageLoaded: Boolean(
        ropeImage?.complete &&
        ropeImage.naturalWidth > 0 &&
        ropeImage.naturalHeight > 0,
      ),
      omenBookImageAsset: omenBookImage?.getAttribute("data-asset-src") ?? "",
      omenBookImageLoaded: Boolean(
        omenBookImage?.complete &&
        omenBookImage.naturalWidth > 0 &&
        omenBookImage.naturalHeight > 0,
      ),
      ropeText,
      allInventoryText,
    };
  });

  expect(metrics.inventory, "持有区必须存在").not.toBeNull();
  expect(metrics.itemRow, "物品行必须存在").not.toBeNull();
  expect(metrics.omenRow, "预兆行必须存在").not.toBeNull();
  expect(metrics.roomGrid, "地图区域必须存在").not.toBeNull();
  expect(metrics.roomPanel, "地图面板必须存在").not.toBeNull();
  expect(metrics.rope, "兔脚卡必须存在").not.toBeNull();
  expect(metrics.omenBook, "书本预兆卡必须存在").not.toBeNull();
  expect(
    metrics.ropeImageAsset,
    "兔脚应挂载正式物品牌面 atlas，不应退回纯文字牌",
  ).toContain("item-front-atlas");
  expect(metrics.ropeImageLoaded, "兔脚正式物品牌面必须真实加载完成").toBe(
    true,
  );
  expect(
    metrics.omenBookImageAsset,
    "书本应挂载正式预兆牌面 atlas，不应退回纯文字牌",
  ).toContain("omen-front-atlas");
  expect(metrics.omenBookImageLoaded, "书本正式预兆牌面必须真实加载完成").toBe(
    true,
  );
  expect(
    metrics.rope!.right - metrics.rope!.left,
    "兔脚交易牌面必须保持原持有区卡牌宽度，不能退成文字按钮",
  ).toBeGreaterThanOrEqual(58);
  expect(
    metrics.omenBook!.right - metrics.omenBook!.left,
    "预兆交易牌面必须保持原持有区卡牌宽度，不能退成文字按钮",
  ).toBeGreaterThanOrEqual(58);
  expect(metrics.ropeText, "兔脚不应显示“正面缺失”回退文案").not.toContain(
    "正面缺失",
  );
  expect(
    metrics.allInventoryText,
    "交易持有区不应出现“缺正面”回退文案",
  ).not.toContain("缺正面");
  const itemRow = metrics.itemRow!;
  const omenRow = metrics.omenRow!;
  expect(itemRow.height, "物品行不能撑成底部挡板").toBeLessThanOrEqual(130);
  expect(omenRow.height, "预兆行不能撑成底部挡板").toBeLessThanOrEqual(130);
}

async function assertTradeActionBarKeepsButtons(
  page: import("@playwright/test").Page,
) {
  const metrics = await page.evaluate(() => {
    const hasVisibleShadow = (boxShadow: string) =>
      boxShadow !== "none" &&
      !boxShadow
        .split("),")
        .every((shadow) => /rgba\(0,\s*0,\s*0,\s*0\)/.test(shadow));
    const styleOf = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        boxShadow: style.boxShadow,
        hasVisibleShadow: hasVisibleShadow(style.boxShadow),
        borderWidth: style.borderTopWidth,
        progressVisible: element.getAttribute("data-trade-progress-visible") ?? "",
        text: element.textContent?.replace(/\s+/g, " ").trim() ?? "",
        rect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
      };
    };
    const actionButtons = Array.from(
      document.querySelectorAll('button[data-testid^="betrayal-action-"]'),
    );
    const skeletonActionBarExists = Boolean(
      document.querySelector('[data-component="action-bar"]'),
    );
    const legacyActionZoneExists = Boolean(
      document.querySelector('[data-tutorial-id="betrayal-actions-zone"]'),
    );
    const actionItemWrapperCount =
      document.querySelectorAll("[data-action-id]").length;
    const buttonsStayInRoomPanelLayer = actionButtons.every((button) =>
      Boolean(button.closest('[data-testid="betrayal-room-panel"]')),
    );
    const actionButtonStyles = actionButtons
      .filter((button) => !button.closest('[data-testid="betrayal-trade-flow-banner"]'))
      .filter((button) => !button.closest('[data-testid="betrayal-trade-action-panel"]'))
      .map((button) => {
      const style = window.getComputedStyle(button);
      return {
        id: button.getAttribute("data-testid") ?? "",
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        borderWidth: style.borderTopWidth,
        boxShadow: style.boxShadow,
        filter: style.filter,
        hasVisibleShadow: hasVisibleShadow(style.boxShadow),
      };
    });

    return {
      tradeButton: styleOf('[data-testid="betrayal-action-trade"]'),
      ordinaryTradeButton: styleOf(
        '[data-testid="betrayal-action-trade"]:not([data-trade-confirm-placement="bottom-action-panel"])',
      ),
      flowBanner: styleOf('[data-testid="betrayal-trade-flow-banner"]'),
      flowBannerExists: Boolean(
        document.querySelector('[data-testid="betrayal-trade-flow-banner"]'),
      ),
      bannerStatusText: document.querySelector('[data-testid="betrayal-trade-banner-status"]')?.textContent?.replace(/\s+/g, " ").trim() ?? "",
      itemStepInsideBanner: Boolean(
        document.querySelector('[data-testid="betrayal-trade-flow-banner"] [data-testid="betrayal-trade-flow-item-step"]'),
      ),
      targetStepInsideBanner: Boolean(
        document.querySelector(
          '[data-testid="betrayal-trade-flow-banner"] [data-testid="betrayal-trade-flow-target-step"]',
        ),
      ),
      actionCount: actionButtons.length,
      skeletonActionBarExists,
      legacyActionZoneExists,
      actionItemWrapperCount,
      buttonsStayInRoomPanelLayer,
      actionButtonStyles,
    };
  });

  expect(metrics.tradeButton, "交易或提交方案按钮必须保留在底部动作区").not.toBeNull();
  expect(
    metrics.skeletonActionBarExists,
    "底部按钮不能再用 ActionBarSkeleton 生成整排骨架容器",
  ).toBe(false);
  expect(
    metrics.legacyActionZoneExists,
    "底部按钮不应再保留 betrayal-actions-zone 这种整排动作区概念",
  ).toBe(false);
  expect(
    metrics.actionItemWrapperCount,
    "底部每个按钮不能再套 data-action-id 外包层",
  ).toBe(0);
  expect(
    metrics.buttonsStayInRoomPanelLayer,
    "动作按钮必须留在牌桌主面板内，不能退回页面外层动作区",
  ).toBe(true);
  expect(metrics.flowBannerExists, "交易态必须保留一行交易状态").toBe(
    true,
  );
  expect(
    metrics.flowBanner!.progressVisible,
    "交易横幅只能承载 status-only 状态，不能恢复方案详情面板",
  ).toBe("status-only");
  expect(
    metrics.bannerStatusText,
    "交易横幅只显示当前状态，不复写交易方案",
  ).toMatch(/选择交易方案|交易方案已选好|等.+同意|发来交易/);
  expect(
    metrics.flowBanner!.text,
    "交易横幅不能重复展示双方给出物",
  ).not.toMatch(/给出|兔脚|书本|急救包|地图/);
  expect(
    metrics.flowBanner!.backgroundColor,
    "交易横幅应是轻量压场，不能恢复厚重提示牌",
  ).toBe("rgba(18, 17, 13, 0.52)");
  expect(
    metrics.flowBanner!.backgroundImage,
    "交易流程提示不应额外叠复杂背景图",
  ).toBe("none");
  expect(
    metrics.flowBanner!.borderWidth,
    "交易横幅必须保留细边界以提示状态归属",
  ).toBe("1px");
  expect(
    metrics.flowBanner!.hasVisibleShadow,
    "交易流程提示必须有轻量阴影，避免继续不明显",
  ).toBe(true);
  expect(
    metrics.flowBanner!.rect.height,
    "交易横幅必须保持单行轻量高度，不能恢复大横幅",
  ).toBeLessThanOrEqual(48);
  expect(
    metrics.flowBanner!.rect.width,
    "交易横幅必须保持轻量摘要宽度，不能横向铺满主舞台",
  ).toBeLessThanOrEqual(680);
  expect(metrics.itemStepInsideBanner, "顶部横幅不能渲染对象选择步骤").toBe(false);
  expect(metrics.targetStepInsideBanner, "顶部横幅不能渲染目标/确认步骤").toBe(false);
  expect(
    metrics.actionCount,
    "交易态仍应保留一组原动作按钮",
  ).toBeGreaterThanOrEqual(5);
  for (const actionButton of metrics.actionButtonStyles) {
    if (actionButton.id === "betrayal-action-trade") {
      expect(
        actionButton.backgroundColor,
        "交易按钮处于当前动作时可以有金色选中底，但不能退回黑色按钮框",
      ).not.toMatch(/rgba?\(0,\s*0,\s*0,\s*(?:0\.[1-9]|1)?\)/);
    } else {
      expect(
        actionButton.backgroundColor,
        `${actionButton.id} 不能再有独立黑底按钮框`,
      ).toBe("rgba(0, 0, 0, 0)");
    }
    expect(
      actionButton.backgroundImage,
      `${actionButton.id} 不能再有独立背景层`,
    ).toBe("none");
    expect(
      actionButton.borderWidth,
      `${actionButton.id} 不能再有独立边框`,
    ).toBe("0px");
    expect(
      actionButton.hasVisibleShadow,
      `${actionButton.id} 不能再有可见独立框阴影`,
    ).toBe(false);
    expect(actionButton.filter, `${actionButton.id} 不能靠投影形成按钮框`).toBe(
      "none",
    );
  }
  if (metrics.ordinaryTradeButton) {
    expect(
      metrics.ordinaryTradeButton.text,
      "未形成方案时普通交易按钮必须保留原动作文案",
    ).toContain("交易");
    expect(
      metrics.ordinaryTradeButton.rect.width,
      "普通交易按钮必须保持可点击尺寸",
    ).toBeGreaterThanOrEqual(80);
  } else {
    expect(
      metrics.tradeButton!.text,
      "形成方案后底部主按钮应接管为提交方案",
    ).toContain("提交方案");
    expect(
      metrics.tradeButton!.rect.width,
      "提交方案按钮必须保持可点击尺寸",
    ).toBeGreaterThanOrEqual(80);
  }
}

async function assertSelectedInventoryCardHasVisibleOutline(
  page: import("@playwright/test").Page,
) {
  const metrics = await page.evaluate(() => {
    const rope = document.querySelector(
      '[data-testid="betrayal-inventory-rope"]',
    );
    const selectedShell = document.querySelector(
      '[data-testid="betrayal-inventory-rope-shell"]',
    );
    const selectedRing = document.querySelector(
      '[data-testid="betrayal-inventory-rope-selected-ring"]',
    );
    const selectedLabel = document.querySelector(
      '[data-testid="betrayal-inventory-rope-selected-label"]',
    );
    const selectedHalo = document.querySelector(
      '[data-testid="betrayal-inventory-rope-selected-halo"]',
    );
    if (!rope || !selectedShell) return null;
    const shellStyle = window.getComputedStyle(selectedShell);
    const ropeStyle = window.getComputedStyle(rope);
    const ropeRect = rope.getBoundingClientRect();
    return {
      buttonBoxShadow: ropeStyle.boxShadow,
      shellBoxShadow: shellStyle.boxShadow,
      shellBorderColor: shellStyle.borderTopColor,
      shellBorderWidth: shellStyle.borderTopWidth,
      hasSelectedRing: Boolean(selectedRing),
      hasSelectedLabelNode: Boolean(selectedLabel),
      hasSelectedHalo: Boolean(selectedHalo),
      hasSelectedLabel: rope.textContent?.includes("已选") ?? false,
      ropeTop: ropeRect.top,
    };
  });

  expect(metrics, "必须能读取兔脚选中态").not.toBeNull();
  expect(
    metrics!.buttonBoxShadow,
    "选中物品必须有一眼可见的外层描边/发光",
  ).toContain("238, 204, 126");
  expect(metrics!.shellBorderWidth, "选中物品牌面本体必须有明确描边").toBe(
    "1px",
  );
  expect(
    metrics!.shellBorderColor,
    "选中物品牌面本体描边必须明显区别于未选中卡",
  ).toBe("rgb(238, 204, 126)");
  expect(metrics!.shellBoxShadow, "选中物品牌面壳层不应额外叠内部阴影").toBe(
    "none",
  );
  expect(metrics!.hasSelectedRing, "选中物品不能再叠内部 selected-ring").toBe(
    false,
  );
  expect(metrics!.hasSelectedHalo, "选中物品不能再叠外扩 halo").toBe(false);
  expect(metrics!.hasSelectedLabelNode, "选中物品不能再叠“已选”角标节点").toBe(
    false,
  );
  expect(metrics!.hasSelectedLabel, "选中物品不能显示“已选”角标文案").toBe(
    false,
  );
  expect(metrics!.ropeTop, "选中物品上移后仍应完整露出").toBeGreaterThanOrEqual(
    0,
  );
}

async function openBetrayalBoard(
  page: import("@playwright/test").Page,
  context: import("@playwright/test").BrowserContext,
  path = "/play/betrayal",
) {
  await initBetrayalContext(context);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(path, { waitUntil: "commit", timeout: 30000 });
  await page
    .waitForLoadState("domcontentloaded", { timeout: 5000 })
    .catch(() => undefined);
  await waitForBetrayalPageReady(page);
}

function clearBlockingResultLayer<
  T extends {
    pendingEventChoice?: unknown;
    recentRoll?: unknown;
    latestDiscovery?: unknown;
    latestDiscoveryOwnerPlayerId?: unknown;
  },
>(core: T): T {
  core.pendingEventChoice = null;
  core.recentRoll = null;
  core.latestDiscovery = null;
  core.latestDiscoveryOwnerPlayerId = null;
  return core;
}

test.describe("山屋惊魂首剧本核心交互补充", () => {
  test("真实页面可完成活玩家交易", async ({ page, context }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-first-scenario-trade-interaction",
    );

    await openBetrayalBoard(
      page,
      context,
      "/play/betrayal?players=3&seat0=human&seat1=human&seat2=human",
    );
    await injectCore(page, createTradeReadyRuntimeCore());
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(page.getByTestId("betrayal-action-trade")).toContainText(
      "交易",
    );
    await expect(page.getByTestId("betrayal-trade-status")).toContainText(
      "同房间可交易对象：1人",
    );
    await expect(page.getByText("请选择交易目标")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-trade-flow-banner")).toHaveAttribute(
      "data-trade-progress-visible",
      "status-only",
    );
    await expect(
      page.getByTestId("betrayal-trade-banner-status"),
    ).toContainText("选择交易方案");
    await expect(
      page.locator('[data-testid="betrayal-trade-flow-banner"] [data-testid="betrayal-trade-flow-item-step"]'),
      "顶部交易横幅不能复写选择步骤",
    ).toHaveCount(0);
    await expect(page.getByText("首剧本开始：恶兆前探索")).toBeHidden();
    await expect(page.getByTestId("betrayal-room-focus-target")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-room-trade-shortcut")).toHaveCount(
      0,
    );
    await expect(
      page.getByTestId("betrayal-room-trade-status-cue"),
    ).toHaveCount(0);
    await assertTradeLayoutDoesNotCoverMap(page);
    await assertTradeActionBarKeepsButtons(page);
    await saveScreenshot(page, TRADE_INITIAL_SCREENSHOT);

    await page.getByTestId("betrayal-inventory-rope").click();
    await expect(
      page.getByTestId("betrayal-selected-inventory-card-name"),
    ).toContainText("兔脚");
    await assertTradeLayoutDoesNotCoverMap(page);
    await assertTradeActionBarKeepsButtons(page);
    await assertSelectedInventoryCardHasVisibleOutline(page);
    await saveScreenshot(page, TRADE_ITEM_SELECTED_SCREENSHOT);

    const mapTeammateTarget = page.getByTestId(
      "betrayal-room-occupant-hallway-1",
    );
    await expect(
      mapTeammateTarget,
      "交易目标主路径必须点击地图上的队友 token 本体",
    ).toBeVisible();
    await expect(
      mapTeammateTarget,
      "地图队友 token 必须标记为直选目标",
    ).toHaveAttribute("data-direct-target", "true");
    await expect(
      page.getByTestId("betrayal-room-occupant-target-outline-hallway-1"),
      "地图队友 token 必须有贴合本体的五边形高亮",
    ).toHaveAttribute("data-highlight-shape", "pentagon");
    await clickBetrayalSceneFigure(mapTeammateTarget);
    await expect(
      page.getByTestId("betrayal-selected-inventory-card-name"),
    ).toContainText("兔脚");
    await expect(page.getByTestId("betrayal-trade-target-1")).toHaveCount(0);
    await expect(page.getByTestId("betrayal-trade-status")).toContainText(
      "可交易给",
    );
    await expect(page.getByTestId("betrayal-trade-status")).toContainText(
      /安妮塔·赫南德兹|丽贝卡·艾伦博士|AI 2 号位|玩家 2|2 号位/,
    );
    await expect(
      page.locator(
        '[data-testid="betrayal-trade-action-panel"] [data-testid="betrayal-trade-flow-target-step"]',
      ),
      "确认前必须明确进入确认交易方案阶段",
    ).toContainText("提交方案");
    await assertTradeLayoutDoesNotCoverMap(page);
    await assertTradeActionBarKeepsButtons(page);
    await assertSelectedInventoryCardHasVisibleOutline(page);
    await saveScreenshot(page, TRADE_TARGET_SELECTED_SCREENSHOT);

    await page.getByTestId("betrayal-action-trade").click();
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const holder = window as unknown as {
              __BG_TEST_HARNESS__?: {
                state?: {
                  get?: () => {
                    core?: {
                      activePlayerId?: string | null;
                      pendingTradeAgreement?: {
                        targetPlayerId?: string;
                        cardIds?: string[];
                      } | null;
                      currentExplorer?: {
                        inventory?: Array<{ id: string; name: string }>;
                      };
                      otherExplorers?: Array<{
                        playerId: string;
                        inventory?: Array<{ id: string; name: string }>;
                      }>;
                      activityLog?: Array<{ text: string }>;
                    };
                  };
                };
              };
              __BG_LAST_COMMAND_REJECTED__?: {
                error: string;
                commandType: string;
              };
            };
            const state = holder.__BG_TEST_HARNESS__?.state?.get?.();
            return {
              currentInventory:
                state?.core?.currentExplorer?.inventory?.map(
                  (item) => item.name,
                ) ?? [],
              teammateInventory:
                state?.core?.otherExplorers
                  ?.find((explorer) => explorer.playerId === "1")
                  ?.inventory?.map((item) => item.name) ?? [],
              activePlayerId: state?.core?.activePlayerId ?? null,
              pendingTarget:
                state?.core?.pendingTradeAgreement?.targetPlayerId ?? null,
              pendingCards: state?.core?.pendingTradeAgreement?.cardIds ?? [],
              latestLog: state?.core?.activityLog?.[0]?.text ?? null,
              rejected: holder.__BG_LAST_COMMAND_REJECTED__ ?? null,
            };
          }),
        {
          message: "交易点击后应先生成等待接收方同意的请求，不能立刻转移",
          timeout: 10000,
        },
      )
      .toMatchObject({
        currentInventory: expect.arrayContaining(["兔脚"]),
        teammateInventory: expect.arrayContaining(["地图", "头骨"]),
        activePlayerId: "1",
        pendingTarget: "1",
        pendingCards: ["rope"],
        latestLog: expect.stringMatching(/同意|交易请求|兔脚/),
        rejected: null,
      });
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText(/同意|交易请求|兔脚/);
    await expect(
      page.getByTestId("betrayal-trade-agreement-panel"),
      "接收方视角必须显示交易同意面板",
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-trade-agreement-accept"),
      "接收方必须能点击同意交易",
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-trade-agreement-decline"),
      "接收方必须能点击拒绝交易",
    ).toBeVisible();
    await saveScreenshot(page, TRADE_REQUEST_SENT_SCREENSHOT);
    await saveScreenshot(page, TRADE_AGREEMENT_INCOMING_SCREENSHOT);

    await page.getByTestId("betrayal-trade-agreement-accept").click();
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const holder = window as unknown as {
              __BG_TEST_HARNESS__?: {
                state?: {
                  get?: () => {
                    core?: {
                      activePlayerId?: string | null;
                      pendingTradeAgreement?: unknown | null;
                      currentExplorer?: {
                        inventory?: Array<{ id: string; name: string }>;
                      };
                      otherExplorers?: Array<{
                        playerId: string;
                        inventory?: Array<{ id: string; name: string }>;
                      }>;
                      activityLog?: Array<{ text: string }>;
                    };
                  };
                };
              };
              __BG_LAST_COMMAND_REJECTED__?: {
                error: string;
                commandType: string;
              };
            };
            const state = holder.__BG_TEST_HARNESS__?.state?.get?.();
            return {
              currentInventory:
                state?.core?.currentExplorer?.inventory?.map(
                  (item) => item.name,
                ) ?? [],
              teammateInventory:
                state?.core?.otherExplorers
                  ?.find((explorer) => explorer.playerId === "1")
                  ?.inventory?.map((item) => item.name) ?? [],
              activePlayerId: state?.core?.activePlayerId ?? null,
              pendingTradeAgreement: state?.core?.pendingTradeAgreement ?? null,
              latestLog: state?.core?.activityLog?.[0]?.text ?? null,
              rejected: holder.__BG_LAST_COMMAND_REJECTED__ ?? null,
            };
          }),
        {
          message: "接收方同意后才应把物品移到目标玩家，并写入活动日志",
          timeout: 10000,
        },
      )
      .toMatchObject({
        currentInventory: expect.not.arrayContaining(["兔脚"]),
        teammateInventory: expect.arrayContaining(["兔脚"]),
        activePlayerId: null,
        pendingTradeAgreement: null,
        latestLog: expect.stringMatching(/同意交易|交给|兔脚/),
        rejected: null,
      });
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText(/同意交易|交给|兔脚/);
    await saveScreenshot(page, TRADE_DONE_SCREENSHOT);

    await assertNoFatalFrontendErrors([
      { label: "betrayal-first-scenario-trade-interaction", diagnostics },
    ]);
  });

  test("调查杰克失败后可用兔脚重投并获得线索", async ({ page, context }) => {
    test.setTimeout(120000);
    await openBetrayalBoard(page, context);
    const core = clearBlockingResultLayer(createFirstScenarioReadyToLearnAboutJackRuntimeCore());
    const rabbit = { id: "rope", name: "兔脚", kind: "item" as const };
    core.currentExplorer.inventory.push(rabbit);
    core.currentExplorerInventory.push({ ...rabbit });
    core.turnStartInventoryCardIds.push(rabbit.id);
    await injectCore(page, core);
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) {
      await page.getByTestId("betrayal-turn-intro-skip").click();
    }
    await setHarnessRandomQueue(page, [0.99, 0, 0, 0, 0, 0]);
    await page.getByTestId("betrayal-action-use").click();
    const roll = page.getByTestId("betrayal-recent-roll-panel");
    await expect(roll).toContainText("未取得杰克知识");
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId("betrayal-inventory-rope").click();
    await page.getByTestId("betrayal-house-dice-reroll-target-2").click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId("betrayal-roll-modifier-confirm").click();
    await expect(roll).toContainText("获得杰克知识");
    await expect.poll(() => page.evaluate(() => {
      const holder = window as typeof window & { __BG_TEST_HARNESS__?: { state?: { get?: () => {
        core?: { scenarioRuntime?: { knowledgeOfJackPlayerIds?: string[] } }
      } } } };
      return holder.__BG_TEST_HARNESS__?.state?.get?.()?.core?.scenarioRuntime?.knowledgeOfJackPlayerIds ?? [];
    })).toContain("0");
    await saveScreenshot(page, "temp/betrayal-p3-jack-learn-rabbit.jpg");
  });

  test("调查杰克前可选择由哪名存活英雄获得线索", async ({ page, context }) => {
    test.setTimeout(120000);
    await openBetrayalBoard(page, context);
    await injectCore(page, clearBlockingResultLayer(createFirstScenarioReadyToLearnAboutJackRuntimeCore()));
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) await page.getByTestId("betrayal-turn-intro-skip").click();
    const target = page.getByTestId("betrayal-jack-knowledge-target");
    await expect(target.locator("option")).toHaveCount(2);
    await target.selectOption("1");
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-action-use").click();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toContainText("获得杰克知识");
    await expect.poll(() => page.evaluate(() => {
      const holder = window as typeof window & { __BG_TEST_HARNESS__?: { state?: { get?: () => {
        core?: { scenarioRuntime?: { knowledgeOfJackPlayerIds?: string[] } }
      } } } };
      return holder.__BG_TEST_HARNESS__?.state?.get?.()?.core?.scenarioRuntime?.knowledgeOfJackPlayerIds ?? [];
    })).toEqual(["1"]);
    await saveScreenshot(page, "temp/betrayal-p3-jack-target-teammate.jpg");
  });

  test("真实页面可调查杰克并获得线索", async ({ page, context }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-first-scenario-learn-jack-interaction",
    );

    await openBetrayalBoard(page, context);
    await injectCore(
      page,
      clearBlockingResultLayer(
        createFirstScenarioReadyToLearnAboutJackRuntimeCore(),
      ),
    );
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) {
      await page.getByTestId("betrayal-turn-intro-skip").click();
    }
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(
      page.getByTestId("betrayal-action-use"),
    ).toContainText("调查杰克");
    await expect(page.getByTestId("betrayal-room-focus-target")).toContainText(
      "调查杰克",
    );
    await expect(
      page.getByTestId("betrayal-room-focus-target"),
    ).toHaveAttribute("data-role", "status");
    await expect(page.getByTestId("betrayal-room-upper-west")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await expect(page.getByTestId("betrayal-room-upper-west")).toHaveAttribute("data-direct-action", "room-focus");
    await expect(page.getByTestId("betrayal-room-upper-west")).not.toHaveAttribute("data-scene-action-blocked");
    await expect(
      page.getByTestId("betrayal-room-focus-card-highlight-upper-west"),
    ).toHaveAttribute("data-highlight-shape", "room");
    await saveScreenshot(page, LEARN_READY_SCREENSHOT);
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await expect(page.getByTestId("betrayal-board")).toHaveAttribute("data-betrayal-visual-busy", "false");
    await clickBetrayalSceneFigure(page.getByTestId("betrayal-room-upper-west"));
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText(/Crimson Jack|线索|查到/);
    await saveScreenshot(page, LEARN_DONE_SCREENSHOT);

    assertNoFatalFrontendErrors([
      { label: "betrayal-first-scenario-learn-jack-interaction", diagnostics },
    ]);
  });

  test("真实页面允许已掌握线索的英雄继续调查并把线索交给队友", async ({
    page,
    context,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-first-scenario-learn-jack-for-teammate-interaction",
    );

    await openBetrayalBoard(page, context);
    const core = clearBlockingResultLayer(
      createFirstScenarioReadyToLearnAboutJackRuntimeCore(),
    );
    core.scenarioRuntime.knowledgeOfJackPlayerIds = ["0"];
    core.usedCardIdsThisTurn = [];
    await injectCore(page, core);
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) {
      await page.getByTestId("betrayal-turn-intro-skip").click();
    }
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(
      page.getByTestId("betrayal-action-use"),
    ).toContainText("调查杰克");
    await expect(page.getByTestId("betrayal-room-focus-target")).toContainText(
      "调查杰克",
    );
    await expect(
      page.getByTestId("betrayal-room-focus-target"),
    ).toHaveAttribute("data-role", "status");
    await expect(page.getByTestId("betrayal-room-upper-west")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await expect(
      page.getByTestId("betrayal-room-focus-card-highlight-upper-west"),
    ).toHaveAttribute("data-highlight-shape", "room");
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const state = (
            window as typeof window & {
              __BG_TEST_HARNESS__?: {
                state?: {
                  get?: () => {
                    core?: {
                      scenarioRuntime?: { knowledgeOfJackPlayerIds?: string[] };
                    };
                  };
                };
              };
            }
          ).__BG_TEST_HARNESS__?.state?.get?.();
          return state?.core?.scenarioRuntime?.knowledgeOfJackPlayerIds ?? [];
        }),
      )
      .toEqual(["0"]);
    await saveScreenshot(page, LEARN_TEAMMATE_READY_SCREENSHOT);

    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await clickBetrayalSceneFigure(page.getByTestId("betrayal-room-upper-west"));
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText(/Crimson Jack|线索|交给|丽贝卡/);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const state = (
            window as typeof window & {
              __BG_TEST_HARNESS__?: {
                state?: {
                  get?: () => {
                    core?: {
                      scenarioRuntime?: { knowledgeOfJackPlayerIds?: string[] };
                    };
                  };
                };
              };
            }
          ).__BG_TEST_HARNESS__?.state?.get?.();
          return state?.core?.scenarioRuntime?.knowledgeOfJackPlayerIds ?? [];
        }),
      )
      .toEqual(["0", "1"]);
    await expect(
      page.getByTestId("betrayal-bottom-teammate-knowledge-1"),
    ).toContainText("掌握杰克线索");
    await saveScreenshot(page, LEARN_TEAMMATE_DONE_SCREENSHOT);

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-first-scenario-learn-jack-for-teammate-interaction",
        diagnostics,
      },
    ]);
  });

  test("研究驱魔时可选择移动指定的已有法阵", async ({ page, context }) => {
    test.setTimeout(120000);
    await openBetrayalBoard(page, context);
    const core = clearBlockingResultLayer(createFirstScenarioReadyToStudyExorcismRuntimeCore());
    core.scenarioRuntime.exorcismCircleRoomIds = ["entrance-hall", "hallway"];
    await injectCore(page, core);
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) await page.getByTestId("betrayal-turn-intro-skip").click();
    const source = page.getByTestId("betrayal-jack-circle-source");
    await expect(source.locator("option")).toHaveCount(2);
    await source.selectOption("1");
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99, 0.99, 0.99]);
    await page.getByTestId("betrayal-action-use").click();
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toContainText("放置驱魔法阵");
    await expect.poll(() => page.evaluate(() => {
      const holder = window as typeof window & { __BG_TEST_HARNESS__?: { state?: { get?: () => {
        core?: { scenarioRuntime?: { exorcismCircleRoomIds?: string[] } }
      } } } };
      return holder.__BG_TEST_HARNESS__?.state?.get?.()?.core?.scenarioRuntime?.exorcismCircleRoomIds ?? [];
    })).toEqual(["entrance-hall", "ground-north"]);
    await saveScreenshot(page, "temp/betrayal-p3-jack-circle-move.jpg");
  });

  test("研究驱魔失败时耳机减伤，兔脚重投成功后取消伤害", async ({ page, context }) => {
    test.setTimeout(120000);
    await openBetrayalBoard(page, context);
    const core = clearBlockingResultLayer(createFirstScenarioReadyToStudyExorcismRuntimeCore());
    core.currentExplorer.traitTracks.knowledge = {
      trackId: "jack-study-e2e", values: [3], position: 0, startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0,
    };
    core.currentExplorer.traits.knowledge = 3;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorer.inventory = [
      { id: "radio", name: "头戴耳机", kind: "item" },
      { id: "rope", name: "兔脚", kind: "item" },
    ];
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = ["radio", "rope"];
    await injectCore(page, core);
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) await page.getByTestId("betrayal-turn-intro-skip").click();
    await setHarnessRandomQueue(page, [0, 0.99, 0.99]);
    await page.getByTestId("betrayal-action-use").click();
    const roll = page.getByTestId("betrayal-recent-roll-panel");
    await expect(roll).toContainText("研究失败");
    const damage = page.getByTestId("betrayal-damage-allocation-panel");
    await expect(damage).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const holder = window as typeof window & { __BG_TEST_HARNESS__?: { state?: { get?: () => {
        core?: { pendingDamageAllocation?: { sourceTitle?: string; originalAmount?: number; amount?: number } }
      } } } };
      return holder.__BG_TEST_HARNESS__?.state?.get?.()?.core?.pendingDamageAllocation;
    })).toMatchObject({ sourceTitle: "研究驱魔", originalAmount: 2, amount: 1 });
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId("betrayal-inventory-rope").click();
    await page.getByTestId("betrayal-house-dice-reroll-target-0").click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId("betrayal-roll-modifier-confirm").click();
    await expect(roll).toContainText("放置驱魔法阵");
    await expect(damage).toHaveCount(0);
    await saveScreenshot(page, "temp/betrayal-p3-jack-study-rabbit.jpg");
  });

  test("真实页面可研究驱魔法阵", async ({ page, context }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-first-scenario-study-exorcism-interaction",
    );

    await openBetrayalBoard(page, context);
    await injectCore(
      page,
      clearBlockingResultLayer(
        createFirstScenarioReadyToStudyExorcismRuntimeCore(),
      ),
    );
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) await page.getByTestId("betrayal-turn-intro-skip").click();
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(
      page.getByTestId("betrayal-action-use"),
    ).toContainText("研究法阵");
    await expect(page.getByTestId("betrayal-room-focus-target")).toContainText(
      "研究法阵",
    );
    await expect(
      page.getByTestId("betrayal-room-focus-target"),
    ).toHaveAttribute("data-role", "status");
    await expect(page.getByTestId("betrayal-room-ground-north")).toHaveAttribute(
      "data-direct-target",
      "true",
    );
    await expect(
      page.getByTestId("betrayal-room-focus-card-highlight-ground-north"),
    ).toHaveAttribute("data-highlight-shape", "room");
    await saveScreenshot(page, STUDY_READY_SCREENSHOT);
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0.99]);
    await clickBetrayalSceneFigure(page.getByTestId("betrayal-room-ground-north"));
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText(/法阵|驱魔|研究/);
    await expect.poll(() => page.evaluate(() => {
      const holder = window as typeof window & { __BG_TEST_HARNESS__?: { state?: { get?: () => {
        core?: { scenarioRuntime?: { exorcismCircleRoomIds?: string[] } }
      } } } };
      return holder.__BG_TEST_HARNESS__?.state?.get?.()?.core?.scenarioRuntime?.exorcismCircleRoomIds ?? [];
    })).toContain("ground-north");
    await saveScreenshot(page, STUDY_DONE_SCREENSHOT);

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-first-scenario-study-exorcism-interaction",
        diagnostics,
      },
    ]);
  });

  test("驱魔失败后兔脚重投成功，确认骰盘进入英雄终局", async ({ page, context }) => {
    test.setTimeout(120000);
    await openBetrayalBoard(page, context);
    const core = createCrimsonJackReadyToExorciseRuntimeCore();
    core.scenarioRuntime.exorcismCircleRoomIds = [];
    core.currentExplorer.traitTracks.sanity = {
      trackId: "jack-exorcise-e2e", values: [4], position: 0, startPosition: 0, criticalPosition: 0, skullPosition: -1, maxPosition: 0,
    };
    core.currentExplorer.traits.sanity = 4;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    core.currentExplorer.inventory = [{ id: "rope", name: "兔脚", kind: "item" }];
    core.currentExplorerInventory = [...core.currentExplorer.inventory];
    core.turnStartInventoryCardIds = ["rope"];
    await injectCore(page, core);
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) await page.getByTestId("betrayal-turn-intro-skip").click();
    await setHarnessRandomQueue(page, [0.99, 0.99, 0.99, 0]);
    await page.getByTestId("betrayal-action-use").click();
    const roll = page.getByTestId("betrayal-recent-roll-panel");
    await expect(roll).toContainText("驱魔失败");
    await expect(page.getByTestId("betrayal-room-latest-feedback")).toContainText(/驱魔失败|反扑/);
    await expect(page.getByTestId("betrayal-damage-allocation-panel")).toHaveCount(0);
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId("betrayal-inventory-rope").click();
    await page.getByTestId("betrayal-house-dice-reroll-target-3").click();
    await setHarnessRandomQueue(page, [0.99]);
    await page.getByTestId("betrayal-roll-modifier-confirm").click();
    await expect(roll).toContainText("驱魔成功");
    await saveScreenshot(page, "temp/betrayal-p3-jack-exorcise-rabbit.jpg");
    await page.getByTestId("betrayal-roll-continue").click();
    await expect(page.getByTestId("betrayal-endgame-screen")).toBeVisible();
    await page.getByTestId("betrayal-endgame-ending-continue").click();
    await expect(page.getByTestId("betrayal-endgame-result-report")).toContainText("幸存者逃脱");
    await saveScreenshot(page, "temp/betrayal-p3-jack-exorcise-win.jpg");
  });

  test("真实页面允许没有法阵时尝试驱魔并结算失败反扑", async ({
    page,
    context,
  }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-first-scenario-exorcise-without-circle-interaction",
    );

    await openBetrayalBoard(page, context);
    const core = createCrimsonJackReadyToExorciseRuntimeCore();
    core.scenarioRuntime.exorcismCircleRoomIds = [];
    core.currentExplorer.traits.sanity = 1;
    core.currentExplorerTraits = { ...core.currentExplorer.traits };
    await injectCore(page, core);
    if (await page.getByTestId("betrayal-turn-intro-skip").isVisible()) await page.getByTestId("betrayal-turn-intro-skip").click();
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(
      page.getByTestId("betrayal-action-use"),
    ).toContainText(/驱魔|驱散杰克之灵/);
    await expect(page.getByTestId("betrayal-room-focus-target")).toContainText(
      /驱魔|驱散杰克之灵/,
    );
    await expect(
      page.getByTestId("betrayal-room-focus-target"),
    ).toHaveAttribute("data-role", "status");
    await expect(
      page.getByTestId("betrayal-room-basement-landing"),
    ).toHaveAttribute("data-direct-target", "true");
    await expect(
      page.getByTestId("betrayal-room-focus-card-highlight-basement-landing"),
    ).toHaveAttribute("data-highlight-shape", "room");
    await saveScreenshot(page, EXORCISE_NO_CIRCLE_READY_SCREENSHOT);

    await setHarnessRandomQueue(page, [0.01]);
    await clickBetrayalSceneFigure(page.getByTestId("betrayal-room-basement-landing"));
    const roll = page.getByTestId("betrayal-recent-roll-panel");
    await expect(roll).toContainText("驱魔失败");
    await expect(page.getByTestId("betrayal-room-latest-feedback")).toContainText(/驱魔失败|反扑/);
    await waitForPhysicalDiceSettled(roll);
    await page.getByTestId("betrayal-roll-continue").click();
    await expect(page.getByTestId("betrayal-damage-allocation-panel")).toBeVisible();
    await page.getByTestId("betrayal-damage-allocation-trait-might-increase").click();
    await page.getByTestId("betrayal-damage-allocation-confirm").click();
    await saveScreenshot(page, EXORCISE_NO_CIRCLE_DONE_SCREENSHOT);

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-first-scenario-exorcise-without-circle-interaction",
        diagnostics,
      },
    ]);
  });

  test("真实页面可由英雄攻击叛徒", async ({ page, context }) => {
    test.setTimeout(120000);
    const diagnostics = attachPageDiagnostics(
      page,
      "betrayal-first-scenario-hero-attack-traitor-interaction",
    );

    await openBetrayalBoard(page, context);
    await injectCore(page, createHeroAttackTraitorReadyRuntimeCore());
    await expect(page.getByTestId("betrayal-board")).toBeVisible({
      timeout: 30000,
    });
    await expect(
      page.getByTestId("betrayal-roll-result-backdrop"),
      "攻击准备态不得残留上一次投骰结果层",
    ).toHaveCount(0);
    await expect(page.getByTestId("betrayal-room-focus-target")).toContainText("研究法阵");
    const traitorMapTarget = page.getByTestId(
      "betrayal-room-occupant-basement-east-2",
    );
    await expect(
      traitorMapTarget,
      "进入目标模式前，叛徒 token 不能提前带上作祟攻击热区",
    ).not.toHaveAttribute("data-haunt-target-hitbox", "true");
    await expect(page.getByTestId("betrayal-action-use")).toContainText("研究法阵");
    await expect(page.getByTestId("betrayal-action-attackTraitor")).toContainText("攻击叛徒");
    await page.getByTestId("betrayal-action-attackTraitor").click();
    const desktopActionRail = page.getByTestId("betrayal-action-rail");
    const desktopCancelTargetAction = desktopActionRail.getByTestId(
      "betrayal-haunt-target-cancel",
    );
    await expect(
      desktopCancelTargetAction,
    ).toBeVisible();
    await expect(
      page.getByTestId("betrayal-action-use"),
    ).toHaveAttribute("data-haunt-targeting-status", "true");
    await expect(
      page.getByTestId("betrayal-haunt-goal-card"),
      "首剧本目标态不得在左侧重复显示作祟目标卡",
    ).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-trade-flow-banner"),
      "作祟目标选择态不得残留交易流程条",
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="betrayal-room-occupant-target-cue-"]'),
      "对象旁文字板不得遮住人物 token",
    ).toHaveCount(0);
    await expect(
      traitorMapTarget,
      "英雄攻击叛徒主路径必须点击地图上的叛徒 token 本体",
    ).toBeVisible();
    await expect(
      traitorMapTarget,
      "叛徒 token 必须标记为直选目标",
    ).toHaveAttribute("data-direct-target", "true");
    await expect(
      traitorMapTarget,
      "进入目标模式后，叛徒 token 才能成为作祟攻击热区",
    ).toHaveAttribute("data-haunt-target-hitbox", "true");
    await expect(
      page.getByTestId("betrayal-room-occupant-target-outline-basement-east-2"),
      "叛徒 token 必须有贴合本体的五边形高亮",
    ).toHaveAttribute("data-highlight-shape", "pentagon");
    const targetingAxis = await page.evaluate(() => {
      const primaryAction = document.querySelector<HTMLElement>(
        '[data-testid="betrayal-action-use"]',
      )!;
      const cancelAction = document.querySelector<HTMLElement>(
        '[data-testid="betrayal-action-rail"] [data-testid="betrayal-haunt-target-cancel"]',
      )!;
      const room = document.querySelector<HTMLElement>(
        '[data-testid="betrayal-room-basement-east"]',
      )!;
      const primaryActionRect = primaryAction.getBoundingClientRect();
      const cancelActionRect = cancelAction.getBoundingClientRect();
      const roomRect = room.getBoundingClientRect();
      return {
        viewportCenterX: window.innerWidth / 2,
        primaryActionCenterX:
          primaryActionRect.left + primaryActionRect.width / 2,
        primaryActionRight: primaryActionRect.right,
        cancelActionLeft: cancelActionRect.left,
        roomCenterX: roomRect.left + roomRect.width / 2,
      };
    });
    expect(
      Math.abs(
        targetingAxis.primaryActionCenterX - targetingAxis.viewportCenterX,
      ),
      "首剧本底部作祟状态按钮必须按真实视口居中",
    ).toBeLessThanOrEqual(8);
    expect(
      targetingAxis.cancelActionLeft - targetingAxis.primaryActionRight,
      "取消选择必须作为右侧退路，不能挤压或重叠主状态按钮",
    ).toBeGreaterThanOrEqual(16);
    expect(
      Math.abs(targetingAxis.roomCenterX - targetingAxis.viewportCenterX - (302 - 232) / 2),
      "目标房间必须居中于左右界面留白后的棋桌区域",
    ).toBeLessThanOrEqual(8);
    await saveScreenshot(page, ATTACK_READY_SCREENSHOT);
    await setHarnessRandomQueue(
      page,
      [0.99, 0.99, 0.99, 0.99, 0.01, 0.01, 0.01, 0.01],
    );
    const actor = page.getByTestId("betrayal-room-occupant-basement-east-0");
    await expect(traitorMapTarget).toHaveAttribute("data-tutorial-screen-bounds", /\S/);
    const readWidth = async () => {
      const bounds = (await traitorMapTarget.getAttribute("data-tutorial-screen-bounds"))?.split(",").map(Number);
      return bounds ? bounds[2] - bounds[0] : 0;
    };
    const beforeZoom = await readWidth();
    expect(beforeZoom).toBeGreaterThan(0);
    const targetPoint = await getBetrayalSceneFigurePoint(traitorMapTarget);
    await page.mouse.move(targetPoint.x, targetPoint.y);
    await page.mouse.wheel(0, -1200);
    await expect.poll(readWidth).toBeGreaterThan(beforeZoom * 1.4);
    await expect(actor).toHaveAttribute("data-tutorial-screen-bounds", /\S/);
    const actualBounds = await Promise.all([actor, traitorMapTarget].map(async figure =>
      (await figure.getAttribute("data-tutorial-screen-bounds"))!.split(",").map(Number)));
    for (const [left, top, right, bottom] of actualBounds) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(1600);
      expect(bottom).toBeLessThanOrEqual(900);
    }
    await page.screenshot({ path: "test-results/betrayal-melee-player-zoom.png" });
    await clickBetrayalSceneFigure(traitorMapTarget);
    await expect(page.getByTestId("betrayal-room-grid")).not.toHaveAttribute("data-combat-motion", "attack");
    await expect(
      page.getByTestId("betrayal-room-latest-feedback"),
    ).toContainText(/攻击|造成|physical damage|击倒/);
    await expect(page.getByTestId("betrayal-recent-roll-panel")).toBeVisible();
    await Promise.all([
      waitForPhysicalDiceSettled(page.getByTestId("betrayal-recent-roll-panel")),
      expect(page.getByTestId("betrayal-room-grid")).toHaveAttribute("data-combat-motion", "attack", { timeout: 15000 }),
      expect(page.getByTestId("betrayal-attack-impact-map-2")).toHaveAttribute("data-attack-impact-role", "defender", { timeout: 15000 }),
    ]);
    await expect(page.getByTestId("betrayal-attack-impact-map-0")).toHaveCount(0);
    await expect(
      page.getByTestId("betrayal-room-focus-target"),
      "攻击或怪物移动投骰未确认前，不得提前显示驱散杰克之灵等下一动作提示",
    ).toHaveCount(0);
    await saveScreenshot(page, ATTACK_DONE_SCREENSHOT);
    // 保留攻击命中后的完整动作和稳定收口，供录屏独立审查。
    await page.waitForTimeout(1600);
    await expect(page.getByTestId("betrayal-room-grid")).not.toHaveAttribute("data-combat-motion", "attack");

    assertNoFatalFrontendErrors([
      {
        label: "betrayal-first-scenario-hero-attack-traitor-interaction",
        diagnostics,
      },
    ]);
  });

  for (const [label, randomQueue, damagedPlayer, role] of [
    ["反伤", [0.01, 0.01, 0.01, 0.01, 0.5, 0.01, 0.01, 0.01], "0", "attacker"],
    ["平手", [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01], null, null],
  ] as const) {
    test(`segment：英雄近战${label}结果按实际受伤方反馈`, async ({ page, context }) => {
      test.setTimeout(120000);
      await openBetrayalBoard(page, context);
      await injectCore(page, createHeroAttackTraitorReadyRuntimeCore());
      await expect(page.getByTestId("betrayal-action-attackTraitor")).toBeVisible();
      await page.getByTestId("betrayal-action-attackTraitor").click();
      const target = page.getByTestId("betrayal-room-occupant-basement-east-2");
      await expect(target).toHaveAttribute("data-direct-target", "true");
      const point = await getBetrayalSceneFigurePoint(target);
      await page.mouse.move(point.x, point.y);
      await page.mouse.wheel(0, -1200);
      await setHarnessRandomQueue(page, [...randomQueue]);
      await clickBetrayalSceneFigure(target);
      const panel = page.getByTestId("betrayal-recent-roll-panel");
      await expect(panel).toBeVisible();
      await waitForPhysicalDiceSettled(panel);
      if (damagedPlayer) {
        await expect(page.getByTestId(`betrayal-attack-impact-map-${damagedPlayer}`)).toHaveAttribute("data-attack-impact-role", role!);
        await expect(page.getByTestId("betrayal-attack-impact-map-2")).toHaveCount(0);
      } else {
        await expect(page.locator('[data-testid^="betrayal-attack-impact-map-"]')).toHaveCount(0);
      }
      await page.waitForTimeout(1600);
    });
  }
});
