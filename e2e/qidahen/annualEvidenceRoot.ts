import { dirname, relative, resolve } from 'node:path';

export function annualEvidenceRoot(fallback: string) {
    const target = process.env.QIDAHEN_ANNUAL_EVIDENCE_ROOT;
    const workspace = process.env.PW_TASK_ARTIFACT_DIR;
    if (!target) return workspace ? resolve(workspace, 'qidahen') : fallback;
    const destination = resolve(target);
    if (relative(process.cwd(), destination) === '' || relative(process.cwd(), dirname(destination)) === '') {
        throw new Error('年度教程产物不能写到仓库根目录，请取消 QIDAHEN_ANNUAL_EVIDENCE_ROOT 使用托管目录。');
    }
    return destination;
}
