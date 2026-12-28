const DECK_REORDER_SOURCE_IDS = new Set([
    'super_spies_spy_reorder',
    'super_spies_for_my_eyes_only_reorder',
    'base_isis_swingin_pad_reorder',
]);

/** 特殊面板的分流规则也供交互审计使用。 */
export function getPromptVariant(sourceId: unknown) {
    if (sourceId === 'smashup_reaction_choose') return 'reaction';
    if (typeof sourceId === 'string' && DECK_REORDER_SOURCE_IDS.has(sourceId)) return 'reorder';
    return 'default';
}
