import { resolveInventoryEffectId } from "./possessionEffects";
import { hasMummyReturnedWithOffering } from "./mummyHauntRules";
import type { BetrayalCore } from "./game";
import type { HauntDossierId } from "./scenarioReader";
import { wakingCaptions, type Caption } from "./manor/wakingCaptions";

const films = {
  mummyRampage: { opening: "waking", endingHeroes: "sand-freed", endingTraitor: "sand-lost", endingRing: "sand-ring", endingAlone: "sand-fall" },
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

export function filmSeconds(film: Film) {
  if (film === "sand-fall") return 12;
  return film.startsWith("sand-") || film === "waking" ? 30 : 15;
}

type Shot = readonly [number, string, string];
const coronation: Shot[] = [
  [8.5, "它一步步走近。", "It comes closer."],
  [11, "那双枯手轻轻托起了她。", "With withered hands it lifts her gently."],
  [14, "它俯下身，向她口中吹了一口气。", "It bends down and breathes into her mouth."],
  [17, "哭声断了。她眼里亮起一道黄光。", "The sobbing stops. Gold glimmers in her eyes."],
  [21, "“我的祭司，我的挚爱……”", "“My priest, my love…”"],
  [25, "“这一次，整个世界都要跪在我们脚下。”", "“This time the whole world will kneel before us.”"],
];
const shots: Record<Exclude<Film, "waking">, Shot[]> = {
  "sand-lost": [
    [0, "它带着女孩回到了石棺旁。", "It carries the girl back to the sarcophagus."],
    [3.5, "圣符嵌进了棺盖。", "The holy symbol settles into the lid."],
    [6, "女孩缩在墙角，望着你。", "She looks up at you from the corner."],
    ...coronation,
  ],
  "sand-ring": [
    [0, "石棺上，多了一枚金戒指。", "A gold ring lies on the sarcophagus."],
    [3.5, "女孩缩在墙角，含着泪望向你。", "The girl huddles in the corner, eyes pleading."],
    ...coronation,
  ],
  "sand-fall": [
    [0, "最后一名英雄倒下了。", "The last hero has fallen."],
    [4, "黑暗里，裹尸布还在沙沙作响。", "Linen rustles in the dark."],
    [8, "再也没有人能念完那道咒语。", "No one remains to finish the incantation."],
  ],
  "sand-freed": [
    [0, "你念出它的真名，合上了书。", "You speak its true name and close the book."],
    [5, "热风扑面。那双手还想抓住你。", "A gust of heat. Its hands reach for you."],
    [11, "它在你眼前散成了细沙。", "It crumbles into sand before your eyes."],
    [18, "风里还剩一句低语。", "One whisper lingers in the wind."],
    [21, "“我的新娘……我的挚爱……”", "“My bride… my love…”"],
    [25, "风停了。脚边只剩下一道沙痕。", "The wind dies. Only a trail of sand remains."],
  ],
  "stone-awakens": [
    [0, "刚才，走廊尽头还空着。", "A moment ago the hall was empty."],
    [3, "你记得它们背朝着你。", "You remember their backs were turned."],
    [6, "你回头看了一眼。", "You glance back."],
    [9, "那张石头脸，离你只有一步。", "A stone face is a step away."],
    [12, "它笑了。", "It smiles."],
  ],
  "stone-freed": [
    [0, "最后两尊小天使停下了。", "The last two cherubs stop."],
    [3, "它们的目光撞在了一起。", "Their eyes meet."],
    [6, "石翼连同笑脸，碎了一地。", "Wings and smiles shatter on the floor."],
    [9, "这一次，你放心地背过身去。", "At last you can turn your back."],
    [12, "门外，天亮了。", "Day breaks outside."],
  ],
  "stone-lost": [
    [0, "只剩他一个人还在逃。", "Only one runner remains."],
    [3, "灯掉在了地上。", "The lamp falls."],
    [6, "小天使们回到了原位。", "The cherubs return to their places."],
    [9, "一切都和进门时一样。", "Just as they were when you arrived."],
    [12, "除了那副活人的笑容。", "Except for that very human smile."],
  ],
  "mirror-awakens": [
    [0, "你凑近镜子。", "You lean closer."],
    [3, "里面的你，去哪儿了？", "Where is your reflection?"],
    [6, "一只手从里面拍打镜面。", "A hand beats against the glass."],
    [9, "被关在里面的，原来是你。", "You are the one trapped inside."],
    [12, "你的倒影追上了同伴。", "Your reflection catches up with your friends."],
  ],
  "mirror-freed": [
    [0, "你把手贴在玻璃上。", "You press your hand to the glass."],
    [3, "这一次，镜子没有回应。", "This time nothing answers."],
    [6, "镜面碎裂，诅咒解开了。", "The mirror breaks. So does the curse."],
    [9, "走廊尽头的门开着。", "The door at the end of the hall stands open."],
    [12, "你们逃出了宅邸。", "You escape the house."],
  ],
  "mirror-lost": [
    [0, "倒影追了上来。", "The reflection catches you."],
    [3, "你撞上了冰冷的玻璃。", "You hit cold glass."],
    [6, "灯落在了另一边。", "The lamp falls on the other side."],
    [9, "一面又一面，全是出口。", "A way out in every mirror."],
    [12, "你们却再也走不出去了。", "And you can never reach one."],
  ],
};

export function filmCaptions(film: Film, text: string): Caption[] {
  if (film === "waking") return wakingCaptions(text);
  const zh = /[一-鿿]/u.test(text);
  return shots[film].map(([at, cn, en]) => ({ at, line: zh ? cn : en, vow: false }));
}
