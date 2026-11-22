/** 投稿与发现页共用的桌游大类。 */
export const GAME_CATEGORIES = [
    ['american', '美式'], ['euro', '德式'], ['wargame', '战棋'], ['card', '卡牌'],
    ['abstract', '抽象'], ['party', '聚会'], ['puzzle', '解谜'],
] as const;

export const GAME_MODES = [['competitive', '竞争'], ['cooperative', '合作'], ['mixed', '混合']] as const;
export type GameMode = (typeof GAME_MODES)[number][0];

export const GAME_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(GAME_CATEGORIES);
