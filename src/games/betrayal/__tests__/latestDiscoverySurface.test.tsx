import { describe, expect, it } from "vitest";

import { resolveDisplayedDiscoveryDetail } from "../latestDiscoverySurface";
import type {
  BetrayalDiscoveryResolutionStep,
  BetrayalDiscoverySummary,
} from "../game";

const discovery = (detail: string): BetrayalDiscoverySummary => ({
  kind: "omen",
  title: "书本",
  summary: "预兆牌",
  detail,
});

describe("latest discovery visible detail", () => {
  it("同一次增减只显示一次，其他属性保留", () => {
    expect(resolveDisplayedDiscoveryDetail(discovery("获得 1 点知识；知识 +1；失去 1 点速度；速度 -1"), [])).toBe("知识 +1；速度 -1");
    expect(resolveDisplayedDiscoveryDetail(discovery("获得 1 点知识；神志 +1"), [])).toBe("获得 1 点知识；神志 +1");
  });
  it("没有预兆骰时保留点数和结算效果", () => {
    const detail = resolveDisplayedDiscoveryDetail(discovery("选择进行作祟检定：总点数 0（0 颗骰子，获得 1 点神志）"), []);
    expect(detail).toContain("0 点");
    expect(detail).toContain("获得 1 点神志");
  });
  it("避免在已展示骰盘时重复渲染作祟检定和投骰数量", () => {
    const visibleDetail = resolveDisplayedDiscoveryDetail(
      discovery(
        "抽到预兆后进行作祟检定：总点数 4（3 颗骰子，未触发）；判定要求（总点数）：达到 5 点：作祟开始 · 达到 0 点：未触发作祟",
      ),
      [] as readonly BetrayalDiscoveryResolutionStep[],
    );

    expect(visibleDetail).toContain("判定要求");
    expect(visibleDetail).toContain("达到 5 点");
    expect(visibleDetail).not.toContain("作祟检定");
    expect(visibleDetail).not.toContain("投 3 颗骰子");
    expect(visibleDetail).not.toContain("总点数 4");
    expect(visibleDetail).not.toContain("未触发）");
  });

  it("保留投骰流程名称，不重复展示事件卡里的具体骰面结果", () => {
    const visibleDetail = resolveDisplayedDiscoveryDetail(
      discovery("知识检定；投 2 颗骰子 6：获得 1 点知识"),
      [] as readonly BetrayalDiscoveryResolutionStep[],
    );

    expect(visibleDetail).toContain("知识检定");
    expect(visibleDetail).toContain("投 2 颗骰子");
    expect(visibleDetail).toContain("获得 1 点知识");
    expect(visibleDetail).not.toContain("投 2 颗骰子 6");
  });
});
