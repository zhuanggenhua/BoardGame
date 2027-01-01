import { resolveInventoryEffectId } from "./possessionEffects";
import { hasMummyReturnedWithOffering } from "./mummyHauntRules";
import type { BetrayalCore } from "./game";
import type { HauntDossierId } from "./scenarioReader";
import { wakingShots, type Caption, type Shot } from "./manor/wakingCaptions";

const films = {
  mummyRampage: { opening: "waking", prologueHeroes: "waking", prologueTraitor: "traitor", prologue: "common", endingHeroes: "sand-freed", endingTraitor: "sand-lost", endingRing: "sand-ring", endingAlone: "sand-fall" },
  bloodFromStone: { opening: "stone-awakens", endingSurvivors: "stone-freed", endingHaunt: "stone-lost" },
  uponReflection: { opening: "mirror-awakens", endingSurvivors: "mirror-freed", endingHaunt: "mirror-lost" },
} as const satisfies Partial<Record<HauntDossierId, Record<string, string>>>;

type Values<T> = T extends unknown ? T[keyof T] : never;
export type Film = Values<Values<typeof films>>;

export function scenarioFilm(id: HauntDossierId, section: string, core?: BetrayalCore): Film | undefined {
  const cuts: Partial<Record<HauntDossierId, Partial<Record<string, Film>>>> = films;
  if (id === "mummyRampage" && section === "endingTraitor" && core) {
    if (!hasMummyReturnedWithOffering(core)) return "sand-fall";
    const offerings = core.scenarioRuntime.mummy!.mummyCarriedOmenIds.map(id => resolveInventoryEffectId(id));
    if (!offerings.includes("holy-symbol")) return "sand-ring";
  }
  return cuts[id]?.[section];
}

const durations = {
  waking: 32, common: 16, traitor: 53,
  "sand-freed": 29, "sand-lost": 48, "sand-ring": 52, "sand-fall": 12,
  "stone-awakens": 13, "stone-freed": 14, "stone-lost": 12,
  "mirror-awakens": 13, "mirror-freed": 9, "mirror-lost": 10,
} satisfies Record<Film, number>;

export function filmAssetKey(film: Film) {
  return `films/narrated/${film}`;
}

export function filmSeconds(film: Film) {
  return durations[film];
}

const coronation: Shot[] = [
  [6, "木乃伊慢慢走向女孩。", "The mummy slowly walks to the girl."],
  [10, "它用枯瘦的双手轻轻抱起她，", "With withered hands it gently lifts her,"],
  [14, "不顾她的哭喊，向她口中吹了一口气。", "ignores her cries and blows into her mouth."],
  [19, "抽泣声渐渐消失。", "Her sobbing fades."],
  [21.5, "她双眼上翻，泛着微弱的黄光。", "Her eyes roll back, faintly glowing yellow."],
  [26, "“我的祭司，我的挚爱……”", "“My priest, my beloved…”"],
  [29.6, "女孩在木乃伊怀中唱道。", "The girl sings in the mummy’s arms."],
  [33.6, "“很快，全世界都将臣服于我们。", "“Soon the whole world will bow beneath us."],
  [38.6, "他们的肉身将为我们燃烧。", "Their flesh will burn for us."],
  [42.3, "他们的灵魂将成为我们的盛宴。”", "Their souls will feast us.”"],
];
const shots: Record<Film, Shot[]> = {
  ...wakingShots,
  "sand-lost": [
    [0, "圣符旁，女孩蜷缩在墙角，", "Beside the holy symbol, the little girl cowers in the corner,"],
    [3, "含泪的双眼乞求着怜悯。", "her tearful eyes begging for mercy."],
    ...coronation,
  ],
  "sand-ring": [
    [0, "石棺上放着一枚金戒指。", "A gold ring lies on the sarcophagus."],
    [5, "女孩蜷缩在墙角，含泪的双眼乞求着怜悯。", "The little girl cowers in the corner, her tearful eyes begging for mercy."],
    ...coronation.map(([at, cn, en]): Shot => [at + 4, cn, en]),
  ],
  "sand-fall": [
    [0, "最后一名英雄倒下了。", "The last hero has fallen."],
    [4, "黑暗里，裹尸布还在沙沙作响。", "Linen rustles in the dark."],
    [7, "再也没有人能念完那道咒语。", "No one remains to finish the incantation."],
  ],
  "sand-freed": [
    [0, "你合上书本，身旁掀起阵阵热风。", "As you close the book, hot winds swirl around you."],
    [5, "木乃伊踉跄着走来，双手无力地握住你的脖子。", "The mummy staggers toward you, weak hands closing around your neck."],
    [9.4, "你凝视着它绝望的双眼。", "You stare into its desperate eyes."],
    [12, "刹那间，木乃伊化作细砂，随风飞散。", "In an instant the mummy scatters like fine sand in the wind."],
    [16, "你耳边回荡着一个声音。", "In your ears you hear…"],
    [18.8, "“娘子、挚爱，皆烟消云散……”", "“Wife, beloved, all gone like smoke…”"],
    [23.3, "热风止息，你环顾四周，只剩自己一人。", "When the hot wind stops you look around and find yourself alone."],
  ],
  "stone-awakens": [
    [0, "屋里的雕像不再只是摆设。", "The statues are no longer decorations."],
    [4, "你每次转身，它们似乎都离你更近一点。", "Each time you turn away, they seem a little closer."],
    [8, "你一眨眼，石像的笑意就变得更深。", "Each blink makes their stone smiles sharper."],
  ],
  "stone-freed": [
    [0, "最后两尊石像小天使彼此凝视。", "The final two stone cherubs stare at each other."],
    [4, "裂纹爬上了它们的翅膀和笑脸。", "Cracks split their wings and smiles."],
    [8.7, "碎石落定，山屋终于安静下来。", "When the rubble settles, the house is finally quiet."],
  ],
  "stone-lost": [
    [0, "最后一名英雄倒下时，石像小天使回到了原位。", "When the last hero falls, the stone cherubs return to their places."],
    [6, "它们的笑容比你进门时更像活人了。", "Their smiles look more human than when you entered."],
  ],
  "mirror-awakens": [
    [0, "怪异的镜子让宅邸变得不再可信。", "The eerie mirror makes the house unreliable."],
    [5, "作祟揭秘者的灵魂被困在镜中。", "The haunted soul is trapped in the mirror."],
    [8, "镜像怪物开始追踪探索者。", "Mirror beings begin pursuing the explorers."],
  ],
  "mirror-freed": [
    [0, "镜中诅咒已被破解。", "The mirror curse is broken."],
    [4.6, "幸存的探索者逃离了宅邸。", "The surviving explorers escape the house."],
  ],
  "mirror-lost": [
    [0, "最后一次袭击将你和同伴拖入镜中世界。", "The final assault draws you and your friends into the mirror realm."],
    [6.5, "你们永远被困在里面。", "Trapped forever."],
  ],
};

export function filmCaptions(film: Film, text: string): Caption[] {
  const zh = /[一-鿿]/u.test(text);
  return shots[film].map(([at, cn, en, vow = false]) => ({ at, line: zh ? cn : en, vow }));
}
