import { filmCaptions, filmSeconds, type Film } from "../scenarioFilms";
import { scenarioArt } from "../scenarioArt";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { BetrayalCore } from "../game";
import { resolveActiveHauntDossier, resolveEndgameHauntDossier, resolveScenarioReaderOpenPlan } from "../scenarioReader";

const createHauntCore = (
  overrides: Partial<BetrayalCore> = {},
): BetrayalCore =>
  ({
    phase: "haunt",
    latestDiscovery: {
      kind: "omen",
      title: "剧本",
      summary: "作祟开始",
      detail: "最后一张预兆触发作祟，进入英雄阅读流程。",
      tone: "warning",
    },
    scenarioRuntime: {
      hauntTriggered: true,
      traitorPlayerId: "1",
      hauntTraitorResolution: {
        teamModel: "one-traitor",
      },
    },
    ...overrides,
  }) as BetrayalCore;

describe("Betrayal scenario reader open plan", () => {
  it("作祟首次打开私密英雄阅读流程时先停在开场过场", () => {
    const plan = resolveScenarioReaderOpenPlan(createHauntCore(), "0", {
      mode: "hauntReveal",
      hasOpeningSection: true,
      bookSpreadCount: 1,
    });

    expect(plan).toMatchObject({
      scope: "heroes",
      includeOpeningStage: true,
      initialBookSpreadIndex: 0,
      bookSpreadCount: 1,
    });
  });

  it("作祟后从剧本入口回看时只打开目标页，不重新插入开场", () => {
    const plan = resolveScenarioReaderOpenPlan(createHauntCore(), "0", {
      mode: "manualReview",
      hasOpeningSection: true,
      bookSpreadCount: 1,
    });

    expect(plan).toMatchObject({
      scope: "heroes",
      includeOpeningStage: false,
      initialBookSpreadIndex: 0,
      bookSpreadCount: 1,
    });
  });

  it("非作祟读本不强行插入开场页", () => {
    const plan = resolveScenarioReaderOpenPlan(
      createHauntCore({
        phase: "preHaunt",
        scenarioRuntime: {
          hauntTriggered: false,
          traitorPlayerId: null,
        },
      } as Partial<BetrayalCore>),
      "0",
      {
        mode: "manualReview",
        hasOpeningSection: true,
        bookSpreadCount: 1,
      },
    );

    expect(plan).toMatchObject({
      scope: "all",
      includeOpeningStage: false,
      initialBookSpreadIndex: 0,
      bookSpreadCount: 1,
    });
  });
});

describe("剧本画面隔离", () => {
  it.each([
    ["mummy-rampage", "mummyRampage", "crypt"],
    ["blood-from-a-stone", "bloodFromStone", "cherubs"],
    ["upon-reflection", "uponReflection", "mirror"],
  ] as const)("开场和终局分别读取提议和实际结果 %s", (proposedScenarioCardId, id, plate) => {
    const core = createHauntCore({ phase: "preHaunt", proposedScenarioCardId });
    expect(resolveActiveHauntDossier(core).id).toBe(id);
    expect(scenarioArt(id)).toContain("/" + plate + ".webp");
    const result = { hauntId: proposedScenarioCardId } as BetrayalCore["endgameResult"];
    expect(resolveEndgameHauntDossier({ ...core, proposedScenarioCardId: "mummy-rampage", endgameResult: result }).id).toBe(id);
  });
  it("未揭晓或缺少专属图时用庄园，公共界面不得引用影片文件", () => {
    expect(scenarioArt()).toContain("/hall.webp");
    expect(scenarioArt("dust")).toBe(scenarioArt());
    for (const name of ["characterSelectSurface", "entityDetailsSurface", "threeRoomViewportSurface", "endgameScreen", "referenceOverlaySurface", "scenarioStartOpeningStageSurface"]) {
      expect(readFileSync(resolve("src/games/betrayal", name + ".tsx"), "utf8"), name).not.toContain("betrayal/films/");
    }
  });
});

describe("影片分镜", () => {
  const endings = [
    "sand-lost", "sand-ring", "sand-fall", "sand-freed",
    "mirror-awakens", "mirror-freed", "mirror-lost",
    "stone-awakens", "stone-freed", "stone-lost",
  ] as const satisfies readonly Film[];
  it.each(endings)("%s 中英文字幕同镜起落，有时间读完最后一句", film => {
    const cn = filmCaptions(film, "中文");
    const en = filmCaptions(film, "English");
    expect(cn[0].at).toBe(0);
    expect(cn.map(c => c.at)).toEqual(en.map(c => c.at));
    cn.forEach((cue, i) => {
      expect((cn[i + 1]?.at ?? filmSeconds(film)) - cue.at).toBeGreaterThanOrEqual(2);
      expect(cue.line).not.toEqual(en[i].line);
    });
  });
  it("指环、圣符和全灭结局不会串词", () => {
    const story = (film: Film) => filmCaptions(film, "中文").map(c => c.line).join("");
    expect(story("sand-lost")).toContain("圣符");
    expect(story("sand-ring")).toContain("戒指");
    expect(story("sand-ring")).not.toContain("圣符");
    expect(story("sand-fall")).not.toMatch(/女孩|戒指|圣符/);
  });
});
