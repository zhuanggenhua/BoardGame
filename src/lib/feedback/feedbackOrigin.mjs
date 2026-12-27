export const PUBLIC_AUTO_FEEDBACK_SOURCES = new Set([
    'client-auto-report',
    'client-runtime-guard',
    'client-window-error',
    'client-unhandled-rejection',
    'react-error-boundary',
    'board-render-error',
    'home-modal-error-boundary',
]);

// 旧版会把游戏名直接填入任一 ID。只有独立的游戏 ID 才能消除同名歧义。
// 同一查询也由反馈工具发往生产 Mongo，函数保持自包含。
export function buildExternalFeedbackScope(names) {
    const nameOrMissing = field => ({
        $in: [{ $toLower: { $trim: { input: { $ifNull: [field, ''] } } } }, ['', { $toLower: '$gameName' }]],
    });
    return [
        { externalPublic: true },
        { gameId: /^external-/i },
        { 'clientContext.gameId': /^external-/i },
        { gameName: /^external-/i },
        {
            gameName: { $in: names },
            $expr: { $and: [nameOrMissing('$gameId'), nameOrMissing('$clientContext.gameId')] },
        },
    ];
}

// 旧记录在持久化时可能被标记为玩家，但来源仍能确定是自动上报。
export function normalizeFeedbackOrigin(raw) {
    if (PUBLIC_AUTO_FEEDBACK_SOURCES.has(raw.source) && raw.reporterType !== 'system') {
        return { ...raw, reporterType: 'system' };
    }
    const watchdog = raw.source === 'online-ai-watchdog'
        || raw.contactInfo === 'system:online-ai-watchdog'
        || raw.errorContext?.source === 'online-ai-watchdog'
        || /^\[system\]\[online-ai-watchdog\]\s+/.test(raw.content);
    if (!watchdog) {
        if (raw.reporterType == null && (raw.source == null || raw.source === 'feedback-modal')) {
            return { ...raw, reporterType: 'user', source: 'feedback-modal' };
        }
        return raw;
    }
    return {
        ...raw,
        reporterType: 'system',
        source: 'online-ai-watchdog',
        autoReportKind: raw.errorContext?.name || raw.autoReportKind,
    };
}
