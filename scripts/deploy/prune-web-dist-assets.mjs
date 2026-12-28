import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isExcludedAppMedia } from '../mobile/app-bundle-media.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..');
const distAssetsDir = path.join(repoRoot, 'dist', 'assets');
const distLocalesDir = path.join(repoRoot, 'dist', 'locales');
const distLogosDir = path.join(repoRoot, 'dist', 'logos');
const publicAssetsDir = path.join(repoRoot, 'public', 'assets');
const publicLogosDir = path.join(repoRoot, 'public', 'logos');
const distI18nDir = path.join(distAssetsDir, 'i18n');
const distCommonDir = path.join(distAssetsDir, 'common');
const publicI18nDir = path.join(publicAssetsDir, 'i18n');
const publicCommonDir = path.join(publicAssetsDir, 'common');
const COMMON_ASSET_DIR_NAMES_TO_REMOVE = ['images', 'logos', 'audio'];
export const WEB_LEGACY_GAME_ASSET_DIR_NAMES_TO_REMOVE = ['betrayal', 'rules', 'smashup', 'splendor', 'unmatched'];
export const CLOUDFLARE_PAGES_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const DIST_I18N_JSON_RETAIN_RELATIVE_PATHS = [
  'assets-manifest.json',
  'zh-CN/dicethrone/assets-manifest.json',
  'zh-CN/qidahen/assets-manifest.json',
  'zh-CN/smashup/assets-manifest.json',
  'zh-CN/splendor/assets-manifest.json',
  'zh-CN/tictactoe/assets-manifest.json',
];
export const DIST_COMMON_JSON_RETAIN_RELATIVE_PATHS = [
  'assets-manifest.json',
  // V2 书本首页首屏背景是 Android 壳根路由的关键图片；
  // 生产包必须保留本地副本，不能依赖 CDN 单点可用性。
  'images/home-v2/book-catalog-wide/compressed/1.webp',
];
export const DIST_LOGOS_RETAIN_RELATIVE_PATHS = [
  'logo_1_grid.png',
  'logo_1_grid.svg',
  'weixin.jpg',
  'zhifubao.jpg',
];
const DIST_I18N_JSON_RETAIN_RELATIVE_PATH_SET = new Set(DIST_I18N_JSON_RETAIN_RELATIVE_PATHS);
const DIST_COMMON_JSON_RETAIN_RELATIVE_PATH_SET = new Set(DIST_COMMON_JSON_RETAIN_RELATIVE_PATHS);
const DIST_LOGOS_RETAIN_RELATIVE_PATH_SET = new Set(DIST_LOGOS_RETAIN_RELATIVE_PATHS);
const DIST_PRUNE_PROFILES = {
  web: {
    allowedLocaleDirs: null,
    maxAssetFileBytes: CLOUDFLARE_PAGES_MAX_FILE_BYTES,
    assetDirNamesToRemove: WEB_LEGACY_GAME_ASSET_DIR_NAMES_TO_REMOVE,
  },
  'android-embedded': {
    allowedLocaleDirs: ['zh-CN'],
    maxAssetFileBytes: null,
    assetDirNamesToRemove: [],
    removePublicAssetMirrorDirs: true,
  },
  'ios-embedded': {
    allowedLocaleDirs: ['zh-CN'],
    maxAssetFileBytes: null,
    assetDirNamesToRemove: [],
    removePublicAssetMirrorDirs: true,
  },
};

const formatMb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

const sizeOf = (targetPath) => {
  if (!fs.existsSync(targetPath)) return 0;
  let total = 0;
  const stack = [targetPath];

  while (stack.length > 0) {
    const currentPath = stack.pop();
    let stat;
    try {
      stat = fs.statSync(currentPath);
    } catch (error) {
      if (error?.code === 'ENOENT') {
        continue;
      }
      throw error;
    }
    if (stat.isFile()) {
      total += stat.size;
      continue;
    }

    for (const entry of fs.readdirSync(currentPath, { withFileTypes: true })) {
      stack.push(path.join(currentPath, entry.name));
    }
  }

  return total;
};

const ensureParentDir = (targetPath) => {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
};

const toRepoRelativePath = (targetPath) => path.relative(repoRoot, targetPath).replace(/\\/g, '/');

const copyRetainedFile = (sourceRoot, targetRoot, relativePath) => {
  const sourcePath = path.join(sourceRoot, relativePath);
  if (!fs.existsSync(sourcePath)) {
    return;
  }

  const targetPath = path.join(targetRoot, relativePath);
  ensureParentDir(targetPath);
  fs.copyFileSync(sourcePath, targetPath);
};

const removeDirectoryIfExists = (targetPath, stats) => {
  if (!fs.existsSync(targetPath)) {
    return;
  }

  stats.removedPaths.push(toRepoRelativePath(targetPath));
  fs.rmSync(targetPath, { recursive: true, force: true });
};

const removeOversizedFiles = (targetPath, maxFileBytes, stats) => {
  if (!Number.isFinite(maxFileBytes) || !fs.existsSync(targetPath)) {
    return;
  }

  const stack = [targetPath];
  while (stack.length > 0) {
    const currentPath = stack.pop();
    let stat;
    try {
      stat = fs.statSync(currentPath);
    } catch (error) {
      if (error?.code === 'ENOENT') {
        continue;
      }
      throw error;
    }

    if (stat.isFile()) {
      if (stat.size <= maxFileBytes) {
        continue;
      }

      const relativePath = toRepoRelativePath(currentPath);
      stats.removedPaths.push(relativePath);
      stats.removedOversizedFiles.push({
        path: relativePath,
        bytes: stat.size,
      });
      fs.rmSync(currentPath, { force: true });
      continue;
    }

    for (const entry of fs.readdirSync(currentPath, { withFileTypes: true })) {
      stack.push(path.join(currentPath, entry.name));
    }
  }
};

const removeExcludedAppMedia = (targetPath, stats) => {
  if (!fs.existsSync(targetPath)) return;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    const fullPath = path.join(targetPath, entry.name);
    if (entry.isDirectory()) removeExcludedAppMedia(fullPath, stats);
    else if (entry.isFile() && isExcludedAppMedia(path.relative(path.join(repoRoot, 'dist'), fullPath))) {
      stats.removedPaths.push(toRepoRelativePath(fullPath));
      fs.unlinkSync(fullPath);
    }
  }
};

const pruneLocales = (allowedLocaleDirs, stats) => {
  if (!Array.isArray(allowedLocaleDirs) || !fs.existsSync(distLocalesDir)) {
    return;
  }

  const allowed = new Set(allowedLocaleDirs);
  for (const entry of fs.readdirSync(distLocalesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || allowed.has(entry.name)) {
      continue;
    }
    removeDirectoryIfExists(path.join(distLocalesDir, entry.name), stats);
  }
};

export const getEmbeddedPublicAssetMirrorDirNamesToRemove = () => {
  if (!fs.existsSync(publicAssetsDir)) {
    return [];
  }

  return fs.readdirSync(publicAssetsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
};

export const isRetainedDistI18nFile = (relativePath) => DIST_I18N_JSON_RETAIN_RELATIVE_PATH_SET.has(relativePath);
export const isRetainedDistCommonFile = (relativePath) => DIST_COMMON_JSON_RETAIN_RELATIVE_PATH_SET.has(relativePath);
export const isRetainedDistLogoFile = (relativePath) => DIST_LOGOS_RETAIN_RELATIVE_PATH_SET.has(relativePath);
export const isCloudflarePagesFileSizeAllowed = (bytes) => bytes <= CLOUDFLARE_PAGES_MAX_FILE_BYTES;
export const isRemovedWebLegacyGameAssetDir = (dirName) => WEB_LEGACY_GAME_ASSET_DIR_NAMES_TO_REMOVE.includes(dirName);

// 在复制前使用同一份网页裁剪清单，避免把随后要删除的本地素材整包复制进 dist。
export function copyWebPublicFiles(publicDir, outDir) {
  const plan = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const source = path.join(directory, entry.name);
      if (entry.isDirectory()) { walk(source); continue; }
      if (!entry.isFile()) continue;
      const relative = path.relative(publicDir, source).replace(/\\/g, '/');
      const bytes = fs.statSync(source).size;
      if (relative.startsWith('logos/') && !isRetainedDistLogoFile(relative.slice(6))) continue;
      if (relative.startsWith('assets/')) {
        if (!isCloudflarePagesFileSizeAllowed(bytes)) continue;
        const asset = relative.slice(7);
        if (isRemovedWebLegacyGameAssetDir(asset.split('/')[0])) continue;
        if (asset.startsWith('i18n/') && !isRetainedDistI18nFile(asset.slice(5))) continue;
        if (COMMON_ASSET_DIR_NAMES_TO_REMOVE.some(name => asset.startsWith(`common/${name}/`))
          && !isRetainedDistCommonFile(asset.slice(7))) continue;
      }
      plan.push({ source, relative, bytes });
    }
  };
  walk(publicDir);
  fs.mkdirSync(outDir, { recursive: true });
  const bytes = plan.reduce((sum, file) => sum + file.bytes, 0);
  const free = fs.statfsSync(outDir);
  if (bytes > free.bavail * free.bsize) throw new Error(`网页公共文件需要 ${bytes} 字节，输出磁盘空间不足`);
  for (const file of plan) {
    const target = path.join(outDir, file.relative);
    ensureParentDir(target);
    fs.copyFileSync(file.source, target);
  }
  return { files: plan.length, bytes };
}
export const isRemovedAndroidEmbeddedPublicAssetDir = (dirName) => (
  getEmbeddedPublicAssetMirrorDirNamesToRemove().includes(dirName)
);

export function pruneDistAssets(target = 'web') {
  const profile = DIST_PRUNE_PROFILES[target];
  if (!profile) {
    throw new Error(`未知裁剪目标: ${target}`);
  }

  if (!fs.existsSync(distAssetsDir)) {
    return {
      skipped: true,
      target,
      beforeBytes: 0,
      afterBytes: 0,
      removedPaths: [],
    };
  }

  const beforeBytes = sizeOf(distAssetsDir);
  const stats = {
    skipped: false,
    target,
    beforeBytes,
    afterBytes: beforeBytes,
    removedPaths: [],
    removedOversizedFiles: [],
  };

  pruneLocales(profile.allowedLocaleDirs, stats);
  removeDirectoryIfExists(distI18nDir, stats);
  removeDirectoryIfExists(distLogosDir, stats);

  for (const dirName of COMMON_ASSET_DIR_NAMES_TO_REMOVE) {
    removeDirectoryIfExists(path.join(distCommonDir, dirName), stats);
  }

  for (const dirName of profile.assetDirNamesToRemove) {
    removeDirectoryIfExists(path.join(distAssetsDir, dirName), stats);
  }

  if (profile.removePublicAssetMirrorDirs) {
    for (const dirName of getEmbeddedPublicAssetMirrorDirNamesToRemove()) {
      removeDirectoryIfExists(path.join(distAssetsDir, dirName), stats);
    }
  }

  for (const relativePath of DIST_I18N_JSON_RETAIN_RELATIVE_PATHS) {
    copyRetainedFile(publicI18nDir, distI18nDir, relativePath);
  }

  for (const relativePath of DIST_COMMON_JSON_RETAIN_RELATIVE_PATHS) {
    copyRetainedFile(publicCommonDir, distCommonDir, relativePath);
  }

  for (const relativePath of DIST_LOGOS_RETAIN_RELATIVE_PATHS) {
    copyRetainedFile(publicLogosDir, distLogosDir, relativePath);
  }

  if (profile.removePublicAssetMirrorDirs) removeExcludedAppMedia(path.join(repoRoot, 'dist'), stats);

  removeOversizedFiles(distAssetsDir, profile.maxAssetFileBytes, stats);

  stats.afterBytes = sizeOf(distAssetsDir);
  return stats;
}

const readCliTarget = () => {
  const directArg = process.argv.find((arg) => arg.startsWith('--target='));
  if (directArg) {
    return directArg.slice('--target='.length).trim() || 'web';
  }

  const targetIndex = process.argv.findIndex((arg) => arg === '--target');
  if (targetIndex >= 0) {
    return process.argv[targetIndex + 1]?.trim() || 'web';
  }

  return 'web';
};

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const target = readCliTarget();
  const stats = pruneDistAssets(target);
  if (stats.skipped) {
    console.warn(`[web-dist-prune] 未找到 dist/assets，跳过（target=${target}）`);
    process.exit(0);
  }

  console.log(`[web-dist-prune] target=${target}`);
  console.log(`[web-dist-prune] 已清理目录 ${stats.removedPaths.length} 处`);
  if (stats.removedPaths.length > 0) {
    console.log(`[web-dist-prune] 清理目标: ${stats.removedPaths.join(', ')}`);
  }
  if (stats.removedOversizedFiles.length > 0) {
    const removedOversizedFiles = stats.removedOversizedFiles
      .map((file) => `${file.path}(${formatMb(file.bytes)})`)
      .join(', ');
    console.log(`[web-dist-prune] 超限文件: ${removedOversizedFiles}`);
  }
  console.log(`[web-dist-prune] dist/assets: ${formatMb(stats.beforeBytes)} -> ${formatMb(stats.afterBytes)}`);
}
