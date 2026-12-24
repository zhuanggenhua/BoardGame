import { findPublicErrorSource, findPublicErrorSources, parsePublicErrorSource } from '../../../../../src/shared/publicErrorLocation';
import { projectStoredFeedbackErrorLocation } from '../../../../../src/lib/feedback/diagnosticPacketProjectionPolicy.mjs';

/** 仅保留公开构建资源的指纹与位置，不保留 URL、查询参数或原始堆栈。 */
export interface SafeErrorLocation {
    bundle: string;
    line: number;
    column: number;
}

export function projectSafeErrorLocation(source: unknown, stored: unknown): SafeErrorLocation | undefined {
    if (typeof source === 'string') {
        const location = parsePublicErrorSource(source);
        if (location) return location;
    }
    return projectStoredFeedbackErrorLocation(stored);
}

/** 从异常堆栈提取公开构建位置，原始堆栈不会持久化。 */
export function projectSafeStackLocation(stack: unknown): SafeErrorLocation | undefined {
    if (typeof stack !== 'string') return undefined;
    const source = findPublicErrorSource(stack);
    return source ? parsePublicErrorSource(source) : undefined;
}

/** 写入及历史记录回读均应用相同白名单，最多保留8个构建行列位置。 */
export function projectSafeStackFrames(value: { frames?: unknown; jsStack?: unknown; stack?: unknown }): SafeErrorLocation[] {
    const frames: SafeErrorLocation[] = [];
    const seen = new Set<string>();
    const add = (frame: SafeErrorLocation | undefined) => {
        if (!frame || frames.length >= 8) return;
        const key = `${frame.bundle}:${frame.line}:${frame.column}`;
        if (seen.has(key)) return;
        seen.add(key);
        frames.push(frame);
    };
    if (Array.isArray(value.frames)) value.frames.slice(0, 8).forEach(frame => add(projectStoredFeedbackErrorLocation(frame)));
    for (const stack of [value.jsStack, value.stack]) {
        if (typeof stack === 'string') findPublicErrorSources(stack).forEach(source => add(parsePublicErrorSource(source)));
    }
    return frames;
}
