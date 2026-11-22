/** 规则源直接来自各游戏目录，不复制规则正文。 */
export const nativeGameRules: Record<string, () => Promise<{ default: string }>> = {
    dicethrone: () => import('../../games/dicethrone/rule/王权骰铸规则.md?raw'),
    smashup: () => import('../../games/smashup/rule/大杀四方规则.md?raw'),
    summonerwars: () => import('../../games/summonerwars/rule/召唤师战争规则.md?raw'),
    splendor: () => import('../../games/splendor/rule/璀璨宝石规则.md?raw'),
    fantasyrealms: () => import('../../games/fantasyrealms/rule/幻想国度规则.md?raw'),
    qidahen: () => import('../../games/qidahen/rule/七大恨规则.md?raw'),
    cardia: () => import('../../games/cardia/rule/卡迪亚规则.md?raw'),
    betrayal: () => import('../../games/betrayal/rule/山屋惊魂小黑屋第三版规则汉化整理.md?raw'),
    'fate-domination': () => import('../../games/fate-domination/intake/rules/chm-进行一场圣杯战争.md?raw').then(module => ({ default: module.default.split('---').slice(1).join('---').trim() })),
};
