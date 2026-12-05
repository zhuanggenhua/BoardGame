import path from 'node:path';

export const FROZEN_ASSET_METADATA = 'public/.e2e-asset-metadata';

export function isRuntimeAssetMetadata(relative) {
    return path.posix.basename(relative) === 'assets-manifest.json'
        || (relative.startsWith('atlas-configs/') && relative.endsWith('.json'));
}

export function resolveFrozenAssetMetadata(root, pathname) {
    if (!pathname.startsWith('/assets/')) return null;
    const relative = path.posix.normalize(decodeURIComponent(pathname.slice('/assets/'.length)));
    if (relative.startsWith('../') || relative.includes('\\') || relative.includes(':') || path.isAbsolute(relative)
        || !isRuntimeAssetMetadata(relative)) return null;
    return path.join(root, FROZEN_ASSET_METADATA, relative);
}
