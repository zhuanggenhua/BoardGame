/** 先排有游玩或点赞记录的游戏，再按总时长、点赞数降序；同分保留原有顺序。 */
export function sortDiscoveryGames<T extends { id: string }>(games: readonly T[], durations: Readonly<Record<string, number>>, likes: Readonly<Record<string, number>>): T[] {
    return [...games].sort((a, b) => {
        const durationA = durations[a.id.toLowerCase()] ?? 0;
        const durationB = durations[b.id.toLowerCase()] ?? 0;
        const likesA = likes[a.id] ?? 0;
        const likesB = likes[b.id] ?? 0;
        return Number(durationB > 0 || likesB > 0) - Number(durationA > 0 || likesA > 0)
            || durationB - durationA || likesB - likesA;
    });
}
