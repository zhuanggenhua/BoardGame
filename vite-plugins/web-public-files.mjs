import path from 'node:path';
import { copyWebPublicFiles } from '../scripts/deploy/prune-web-dist-assets.mjs';

/** 标准网页产物先筛选公共文件，临时全素材预览和原生包维持各自的入口。 */
export function webPublicFilesPlugin(repoRoot) {
    let output;
    let publicDir;
    return {
        name: 'boardgame-web-public-files',
        apply: 'build',
        config(config, { mode }) {
            if (mode === 'android' || mode === 'ios' || config.build?.ssr
                || config.build?.copyPublicDir === false) return;
            const target = path.resolve(repoRoot, config.build?.outDir ?? 'dist');
            if (target !== path.resolve(repoRoot, 'dist')) return;
            output = target;
            return { build: { copyPublicDir: false } };
        },
        configResolved(config) { publicDir = config.publicDir; },
        writeBundle: {
            order: 'post',
            handler() {
                if (!output || !publicDir) return;
                const result = copyWebPublicFiles(publicDir, output);
                this.info(`网页公共文件 ${result.files} 个，${result.bytes} 字节，已在复制前应用发布裁剪清单。`);
            },
        },
    };
}
