/** 只识别正式域名、直连地址及原生应用本地桥接的构建脚本位置。 */
const PUBLIC_SOURCE = String.raw`(?:https:\/\/easyboardgame\.top|http:\/\/8\.148\.71\.102|https?:\/\/localhost|capacitor:\/\/localhost)\/assets\/[a-zA-Z0-9_.-]{1,180}-([a-zA-Z0-9_-]{8,16})\.js:(\d{1,7}):(\d{1,7})`;
const EXACT_SOURCE = new RegExp(`^${PUBLIC_SOURCE}$`);
const STACK_SOURCE = new RegExp(`(?:^|[\\s(@])(${PUBLIC_SOURCE})(?=$|[\\s)])`, 'm');

export function findPublicErrorSource(stack: string | undefined): string | undefined {
    return stack?.match(STACK_SOURCE)?.[1];
}

/** 有限公开调用链；不返回函数名、原始消息或URL查询参数。 */
export function findPublicErrorSources(stack: string): string[] {
    const sources = [...stack.slice(0, 16_000).matchAll(new RegExp(STACK_SOURCE.source, 'gm'))];
    return [...new Set(sources.map(match => match[1]))].slice(0, 8);
}

export function parsePublicErrorSource(source: string): { bundle: string; line: number; column: number } | undefined {
    const match = EXACT_SOURCE.exec(source);
    return match ? { bundle: match[1], line: Number(match[2]), column: Number(match[3]) } : undefined;
}
