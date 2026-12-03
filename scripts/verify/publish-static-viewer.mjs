#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
const OPEN_VERIFIED_IMAGE_ENTRY = path.join(SCRIPT_DIR, 'open-verified-image.mjs');
const DEFAULT_SSH_TARGET = 'admin@8.148.71.102';
const DEFAULT_PUBLIC_ORIGIN = 'http://8.148.71.102';
const DEFAULT_REMOTE_ROOT = '/var/www/boardgame-static/viewer';
const MAX_SHA256_VERIFY_BYTES = 64 * 1024 * 1024;

const usage = () => `
导出静态图片查看器画布，并原子同步到静态托管服务器。

用法:
  node scripts/verify/publish-static-viewer.mjs --dir <截图目录> --slug <目录标识> [选项]

选项:
  --dir <目录>               本地证据或原图核查目录（必填）
  --slug <标识>              远端路径标识，例如 fate-domination-ui-draft（必填）
  --source-review            按 source-review-manifest.json 校验（不声明产品 PASS）
  --public-origin <网址>     公开访问来源，默认 ${DEFAULT_PUBLIC_ORIGIN}
  --public-base-url <网址>   完整公开目录网址（覆盖 --public-origin/--slug）
  --remote-root <路径>       远端静态根目录，默认 ${DEFAULT_REMOTE_ROOT}
  --host <user@host>         SSH 目标，默认 ${DEFAULT_SSH_TARGET}
  --ssh-key-path <路径>      SSH 私钥路径（可选）
  --known-hosts-path <路径>  known_hosts 路径（可选）
  --dry-run                  仅本地导出并校验，不上传服务器
  --help                     显示帮助
`.trim();

export const shellQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

export const sha256Buffer = (buffer) => createHash('sha256').update(buffer).digest('hex');

export const parsePublishArgs = (argv) => {
    const parsed = {
        dir: null,
        slug: null,
        sourceReview: false,
        publicOrigin: DEFAULT_PUBLIC_ORIGIN,
        publicBaseUrl: null,
        remoteRoot: DEFAULT_REMOTE_ROOT,
        host: process.env.BOARDGAME_DEPLOY_SSH_TARGET || DEFAULT_SSH_TARGET,
        sshKeyPath: process.env.BOARDGAME_DEPLOY_SSH_KEY_PATH || '',
        knownHostsPath: process.env.BOARDGAME_DEPLOY_SSH_KNOWN_HOSTS_PATH || '',
        dryRun: false,
        help: false,
    };

    for (let index = 0; index < argv.length; index += 1) {
        const current = argv[index];
        if (current === '--help' || current === '-h') {
            parsed.help = true;
            continue;
        }
        if (current === '--source-review') {
            parsed.sourceReview = true;
            continue;
        }
        if (current === '--dry-run') {
            parsed.dryRun = true;
            continue;
        }
        const value = argv[index + 1];
        if (!value) {
            throw new Error(`${current} 缺少参数值`);
        }
        if (current === '--dir') { parsed.dir = value; index += 1; continue; }
        if (current === '--slug') { parsed.slug = value; index += 1; continue; }
        if (current === '--public-origin') { parsed.publicOrigin = value; index += 1; continue; }
        if (current === '--public-base-url') { parsed.publicBaseUrl = value; index += 1; continue; }
        if (current === '--remote-root') { parsed.remoteRoot = value; index += 1; continue; }
        if (current === '--host') { parsed.host = value; index += 1; continue; }
        if (current === '--ssh-key-path') { parsed.sshKeyPath = value; index += 1; continue; }
        if (current === '--known-hosts-path') { parsed.knownHostsPath = value; index += 1; continue; }
        throw new Error(`未知参数: ${current}`);
    }

    return parsed;
};

export const buildPublicBaseUrl = ({ slug, publicOrigin, publicBaseUrl }) => {
    if (!slug || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) {
        throw new Error(`无效 --slug（仅允许小写字母、数字和连字符）: ${slug || '<empty>'}`);
    }
    const rawUrl = publicBaseUrl || `${String(publicOrigin).replace(/\/+$/, '')}/viewer/${slug}/`;
    const url = new URL(rawUrl);
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url.href;
};

export const buildSshClientArgs = ({ sshKeyPath = '', knownHostsPath = '' } = {}) => {
    const args = [
        '-o', 'BatchMode=yes',
        '-o', 'ConnectTimeout=20',
        '-o', 'ServerAliveInterval=20',
        '-o', 'ServerAliveCountMax=3',
        '-o', knownHostsPath ? 'StrictHostKeyChecking=yes' : 'StrictHostKeyChecking=accept-new',
    ];
    if (sshKeyPath) args.push('-i', sshKeyPath);
    if (knownHostsPath) args.push('-o', `UserKnownHostsFile=${knownHostsPath}`);
    return args;
};

export const buildRemoteExtractCommand = ({ remoteArchivePath, remoteTargetDir }) => {
    const parentDir = path.posix.dirname(remoteTargetDir);
    return [
        'set -eu',
        `archive=${shellQuote(remoteArchivePath)}`,
        `target=${shellQuote(remoteTargetDir)}`,
        `parent=${shellQuote(parentDir)}`,
        'staged="${target}.new.$$"',
        'prev="${target}.prev.$$"',
        'cleanup() { rm -rf "$archive" "$staged"; }',
        'trap cleanup EXIT',
        'mkdir -p "$parent" "$staged"',
        'tar -xzf "$archive" -C "$staged"',
        'chmod -R a+rX "$staged"',
        'rm -rf "$prev"',
        'if [ -e "$target" ]; then mv "$target" "$prev"; fi',
        'mv "$staged" "$target"',
        'rm -rf "$prev"',
    ].join('; ');
};

const runChecked = (command, args, { cwd = PROJECT_ROOT, label } = {}) => {
    const result = spawnSync(command, args, {
        cwd,
        env: process.env,
        encoding: 'utf8',
        stdio: 'pipe',
        windowsHide: true,
    });
    if (result.status !== 0) {
        const stderr = result.stderr?.trim();
        const stdout = result.stdout?.trim();
        throw new Error(`${label || command} 失败 (exit=${result.status}): ${stderr || stdout || 'unknown error'}`);
    }
    return result.stdout ?? '';
};

const extractField = (stdout, key) => {
    const match = stdout.match(new RegExp(`^${key}=(.+)$`, 'm'));
    return match?.[1]?.trim() ?? '';
};

export const verifyPublishedViewer = async ({ publicBaseUrl, exportDir, fetchImpl = fetch }) => {
    const localViewerData = readFileSync(path.join(exportDir, 'viewer-data.json'));
    const listing = JSON.parse(localViewerData.toString('utf8'));
    const totalMediaBytes = (listing.items || []).reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    const checkMediaSha = totalMediaBytes <= MAX_SHA256_VERIFY_BYTES;

    const coreFiles = ['index.html', 'app.js', 'styles.css', 'viewer-data.json'];
    for (const fileName of coreFiles) {
        const localBytes = readFileSync(path.join(exportDir, fileName));
        const response = await fetchImpl(new URL(fileName, publicBaseUrl).href, {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
        });
        if (!response.ok) {
            throw new Error(`远端文件校验失败 ${fileName}: HTTP ${response.status}`);
        }
        const remoteBytes = Buffer.from(await response.arrayBuffer());
        if (sha256Buffer(remoteBytes) !== sha256Buffer(localBytes)) {
            throw new Error(`远端文件哈希不一致: ${fileName}`);
        }
    }

    for (const item of listing.items || []) {
        const mediaRel = `media/${encodeURIComponent(item.relativePath)}`;
        const localMediaPath = path.join(exportDir, 'media', item.relativePath);
        const localBytes = readFileSync(localMediaPath);
        const mediaUrl = new URL(mediaRel, publicBaseUrl).href;
        const response = await fetchImpl(mediaUrl, {
            method: checkMediaSha ? 'GET' : 'HEAD',
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
        });
        if (!response.ok) {
            throw new Error(`远端媒体不可访问 ${item.relativePath}: HTTP ${response.status}`);
        }
        if (checkMediaSha) {
            const remoteBytes = Buffer.from(await response.arrayBuffer());
            if (sha256Buffer(remoteBytes) !== sha256Buffer(localBytes)) {
                throw new Error(`远端媒体哈希不一致（可能还是旧缓存或未同步）: ${item.relativePath}`);
            }
        } else {
            const contentLength = Number(response.headers.get('content-length') || -1);
            if (contentLength !== localBytes.length) {
                throw new Error(`远端媒体字节数不一致 ${item.relativePath}: remote=${contentLength}, local=${localBytes.length}`);
            }
        }
    }

    return {
        verifiedCoreFiles: coreFiles.length,
        verifiedMediaCount: (listing.items || []).length,
        verifiedMediaSha256: checkMediaSha,
    };
};

export const publishStaticViewer = async (options) => {
    if (!options.dir) throw new Error('缺少 --dir <目录>');
    const sourceDir = path.resolve(options.dir);
    if (!existsSync(sourceDir)) throw new Error(`目录不存在: ${sourceDir}`);

    const publicBaseUrl = buildPublicBaseUrl(options);
    const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'boardgame-static-viewer-'));
    const exportDir = path.join(tempRoot, 'site');
    const archiveName = `${options.slug}.tar.gz`;
    const localArchivePath = path.join(tempRoot, archiveName);

    try {
        const exportArgs = [
            OPEN_VERIFIED_IMAGE_ENTRY,
            '--dir', sourceDir,
            ...(options.sourceReview ? ['--source-review'] : []),
            '--no-open',
            '--export-static', exportDir,
            '--public-base-url', publicBaseUrl,
        ];
        const exportStdout = runChecked(process.execPath, exportArgs, { label: '导出原版查看器' });
        const viewerUrl = extractField(exportStdout, 'VIEWER_URL');
        const mediaCount = extractField(exportStdout, 'MEDIA_COUNT');
        if (!viewerUrl) {
            throw new Error(`导出未返回 VIEWER_URL:\n${exportStdout}`);
        }

        if (options.dryRun) {
            return { dryRun: true, viewerUrl, mediaCount, publicBaseUrl };
        }

        runChecked('tar', ['-czf', localArchivePath, '-C', exportDir, '.'], { label: '打包静态查看器压缩包' });

        const sshArgs = buildSshClientArgs({
            sshKeyPath: options.sshKeyPath,
            knownHostsPath: options.knownHostsPath,
        });
        const remoteArchivePath = `/tmp/boardgame-viewer-${options.slug}-${process.pid}.tar.gz`;
        const remoteTargetDir = path.posix.join(options.remoteRoot.replace(/\/+$/, ''), options.slug);

        runChecked('scp', [...sshArgs, `./${archiveName}`, `${options.host}:${remoteArchivePath}`], {
            cwd: tempRoot,
            label: '上传静态查看器压缩包',
        });

        runChecked(
            'ssh',
            [...sshArgs, options.host, buildRemoteExtractCommand({ remoteArchivePath, remoteTargetDir })],
            { label: '远端原子切换查看器目录' },
        );

        const verification = await verifyPublishedViewer({ publicBaseUrl, exportDir });
        return { dryRun: false, viewerUrl, mediaCount, publicBaseUrl, verification };
    } finally {
        rmSync(tempRoot, { recursive: true, force: true });
    }
};

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
    try {
        const options = parsePublishArgs(process.argv.slice(2));
        if (options.help) {
            console.log(usage());
            process.exit(0);
        }
        const result = await publishStaticViewer(options);
        console.log(`VIEWER_URL=${result.viewerUrl}`);
        if (result.mediaCount) console.log(`MEDIA_COUNT=${result.mediaCount}`);
        if (result.dryRun) {
            console.log('DRY_RUN=true');
        } else {
            console.log(`VERIFIED_MEDIA=${result.verification.verifiedMediaCount}`);
            console.log(`VERIFIED_SHA256=${result.verification.verifiedMediaSha256}`);
        }
    } catch (error) {
        console.error(`publish-static-viewer 失败: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    }
}
