import { filmAssetKey, filmCaptions, filmSeconds, scenarioFilm, type Film } from "../scenarioFilms";
import { scenarioArt } from "../scenarioArt";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { BetrayalCore } from "../game";
import { publicTraitorId, resolveActiveHauntDossier, resolveEndgameHauntDossier, resolveScenarioReaderOpenPlan } from "../scenarioReader";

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
  it("阵营只在公开作祟后随实际叛徒变化，旧席位不残留", () => {
    const core = createHauntCore();
    expect(publicTraitorId(core)).toBe("1");
    core.scenarioRuntime.traitorPlayerId = "0";
    expect(publicTraitorId(core)).toBe("0");
    expect(publicTraitorId({...core, phase:"preHaunt"})).toBeNull();
    for (const teamModel of ["hidden-traitor","no-traitor","free-for-all"] as const) {
      core.scenarioRuntime.hauntTraitorResolution!.teamModel = teamModel;
      expect(publicTraitorId(core)).toBeNull();
    }
  });
  it("三个剧本均不把作祟介绍分配给入宅阶段", () => {
    for (const id of ["mummyRampage","bloodFromStone","uponReflection"] as const) {
      expect(scenarioFilm(id,"opening")).toBeUndefined();
    }
    expect(scenarioFilm("bloodFromStone","prologue")).toBe("stone-awakens");
    expect(scenarioFilm("uponReflection","prologue")).toBe("mirror-awakens");
  });
  it("木乃伊揭示时双方分别进入自己的序章", () => {
    const core = createHauntCore();
    Object.assign(core.scenarioRuntime, { hauntCardNumber: 1, hauntScenarioCardId: "mummy-rampage" });
    const options = { mode: "hauntReveal" as const, hasOpeningSection: true, bookSpreadCount: 1 };
    expect(resolveScenarioReaderOpenPlan(core, "0", options).includeOpeningStage).toBe(true);
    expect(resolveScenarioReaderOpenPlan(core, "1", options).includeOpeningStage).toBe(true);
  });
  it("默认剧本揭晓后先播放英雄序章", () => {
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
  const narratedFilms = [
    "waking", "traitor", "common",
    "sand-lost", "sand-ring", "sand-fall", "sand-freed",
    "mirror-awakens", "mirror-freed", "mirror-lost",
    "stone-awakens", "stone-freed", "stone-lost",
  ] as const satisfies readonly Film[];
  it("按序章受众选择旁白，避免给叛徒播放英雄誓言", () => {
    expect(scenarioFilm("mummyRampage", "prologue")).toBe("common");
    expect(scenarioFilm("mummyRampage", "prologueTraitor")).toBe("traitor");
    expect(scenarioFilm("mummyRampage", "prologueHeroes")).toBe("waking");
    expect(filmCaptions("traitor", "中文").at(-1)?.line).toContain("主宰");
    expect(filmCaptions("waking", "中文").at(-1)?.line).toContain("魂飞魄散");
  });
  it("发布清单中的影片必须是已核对过英文旁白的版本", () => {
    // Recheck speech and timing before accepting a new cut. The old mix2
    // foley-only files pass both the duration and non-silent audio checks.
    const manifest = JSON.parse(readFileSync(resolve("public/assets/betrayal/assets-manifest.json"), "utf8"));
    const digest = createHash("sha256");
    for (const film of [...narratedFilms].sort()) {
      digest.update(manifest.files[filmAssetKey(film)].variants.mp4.sha256);
    }
    expect(digest.digest("hex")).toBe("4b6e3fd08a1979f7c2b893cf969dd681aec651e695454b0edf7229a04bb60b16");
  });
  it.each(narratedFilms)("%s 中英文字幕同镜起落，有时间读完最后一句", film => {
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
