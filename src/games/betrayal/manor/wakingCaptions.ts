export type Caption = { at: number; line: string; vow: boolean };
export type Shot = readonly [number, string, string, boolean?];

// Shared oath, with different entry times and last words for each audience.
const oath: Shot[] = [
  [15, "“与挚爱散失于久远洪荒。", "“My beloved was lost in the ancient flood.", true],
  [18.3, "纵泪已成灰，心中爱仍炽热如日。", "Though my tears have turned to ash, love still burns in my heart like the sun.", true],
  [23.7, "今我爱重临，", "Now my love has returned.", true],
  [25.8, "我俩必永不分离！", "We shall never be parted!", true],
];

export const wakingShots: Record<"waking" | "common" | "traitor", Shot[]> = {
  waking: [
    [0, "目睹房中忽然四处尘土飞扬，", "Dust suddenly swirls through the room,"],
    [3.2, "你心中闪过不祥的阴霾。", "and a shadow of dread crosses your mind."],
    [6.5, "不远处传来朋友的叫喊，", "Not far away, you hear a friend’s cry,"],
    [9, "其中混集着惊恐，还有一丝的兴奋。", "mixed with fear and a trace of excitement."],
    [11.7, "你脑中传来一把陌生而深沉的声音。", "A strange, deep voice echoes in your mind."],
    ...oath,
    [27.9, "敢阻我者必死，并魂飞魄散！”", "Anyone who stops me will die, body and soul!”", true],
  ],
  common: [
    [0, "石棺里传出干枯的摩擦声。", "Dry scraping comes from the sarcophagus."],
    [4, "木乃伊醒来，转头望向女孩。", "The mummy wakes, turns toward the girl,"],
    [7, "宅邸里的每一步，", "and every step through the house"],
    [10, "都像在靠近一场不该发生的婚礼。", "starts to feel like a march toward a wedding that should never happen."],
  ],
  traitor: [
    [0, "墙壁上有一道裂缝。", "There is a crack in the wall."],
    [3.2, "你伸手一摸，墙身随即滑动，", "When you touch it, the wall slides aside,"],
    [6.2, "露出一副尘封、画满奇异图案的石棺。", "revealing a dusty sarcophagus covered in strange designs."],
    [10.4, "石棺上的图案泛出微光。", "The markings on the sarcophagus glow faintly."],
    [13.6, "你忍不住细看这些古埃及的象形文字。", "You cannot help studying what must be ancient Egyptian hieroglyphs."],
    [18.6, "你脑中闪过一把陌生而深沉的声音。", "A strange deep voice flashes through your mind."],
    ...oath.map(([at, cn, en]): Shot => [at + 7.2, cn, en, true]),
    [35.3, "汝辈休想妨碍我俩结合！”", "You will not stop our union!”", true],
    [37.8, "你脑中一片空白。", "Your mind goes blank."],
    [39.9, "你只知道，为了让有情人终成眷属，", "You know only that to let true lovers be together,"],
    [43.5, "牺牲朋友也在所不惜。", "sacrificing your friends is worthwhile."],
    [46.7, "石棺缓缓打开，你虔诚地仰望你的主宰。", "The sarcophagus slowly opens, and you gaze devoutly upon your master."],
  ],
};
