import { findPublicErrorSource, parsePublicErrorSource } from '../../../../../src/shared/publicErrorLocation';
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
