import { execFileSync } from 'node:child_process';
import { isPublishableActiveObjectKey } from './active-server-assets.mjs';

export function collectReleaseAssets(manifest) {
    const result = new Map();
    if (manifest.scope !== 'official' || manifest.manifestVersion !== 1 || !manifest.basePrefix?.startsWith('official/'))
        throw new Error('Unsupported release asset manifest');
    for (const [name, entry] of Object.entries(manifest.files)) {
        for (const [ext, meta] of Object.entries(entry.variants)) {
            const key = manifest.basePrefix + name + '.' + ext;
            if (/[\\?#:]/.test(key) || key.split('/').some(s => !s || s === '.' || s === '..'))
                throw new Error('Invalid asset key ' + key);
            if (!isPublishableActiveObjectKey(key)) continue;
            if (!Number.isSafeInteger(meta.bytes) || meta.bytes <= 0 || !/^[a-f0-9]{64}$/.test(meta.sha256))
                throw new Error('Invalid release metadata ' + key);
            result.set(key, meta);
        }
    }
    return result;
}

export function missingObjects(expected, inventory) {
    return [...expected.keys()].filter(key => {
        const source = expected.get(key), remote = inventory.get(key);
        return remote?.sha256 !== source.sha256 || remote?.size !== source.bytes;
    });
}

const git = (...args) => execFileSync('git', args, { encoding:'utf8', maxBuffer:64*1024*1024 });
const read = (sha, path) => JSON.parse(git('show', sha + ':' + path));

// Select from the actual target tree. A concurrent edit to a local manifest must never publish that edit.
export function releaseAssets(base, target) {
    if (![base,target].every(id => /^[a-f0-9]{40}$/.test(id))) throw new Error('Expected two deployment commit IDs');
    const changes = git('diff','--name-only','-z',base,target,'--','src/games','public/assets','public/locales').split('\0');
    const games = new Set(changes.map(file => file.match(/^(?:src\/games\/|public\/locales\/[^/]+\/game-)([\w-]+)(?:\/|\.json$)/)?.[1]).filter(Boolean));
    const list = sha => git('ls-tree','-r','--name-only','-z',sha,'public/assets').split('\0').filter(p => p.endsWith('/assets-manifest.json'));
    const previous = new Set(list(base));
    const expected = new Map();
    for (const path of list(target)) {
        const scope = path.slice('public/assets/'.length, -'/assets-manifest.json'.length);
        const full = games.has(scope) || /^i18n\/[^/]+\/[^/]+$/.test(scope) && games.has(scope.split('/')[2]);
        if (!full && !changes.includes(path)) continue;
        // Parent locale catalogs duplicate game catalogs and may contain unrelated legacy variants.
        if (scope === 'i18n' || scope === 'common') continue;
        const manifest = read(target,path);
        if (manifest.basePrefix !== 'official/' + scope + '/') throw new Error('Unexpected asset prefix ' + path);
        const prior = !full && previous.has(path) ? collectReleaseAssets(read(base,path)) : new Map();
        for (const [key, meta] of collectReleaseAssets(manifest)) {
            if (prior.get(key)?.sha256 !== meta.sha256) expected.set(key,meta);
        }
    }
    return expected;
}

export async function verifyPublicMedia(keys, expected) {
    const pending = keys.values();
    const worker = async () => {
      for (const key of pending) {
        const url = 'https://assets.easyboardgame.top/' + key.split('/').map(encodeURIComponent).join('/');
        const response = await fetch(url, { headers:{ Range:'bytes=0-15' }, signal: AbortSignal.timeout(25000) });
        const size = expected.get(key).bytes;
        const movie = key.endsWith('.mp4');
        const valid = response.status === 206
            ? response.headers.get('content-range') === 'bytes 0-' + Math.min(15,size-1) + '/' + size
            : !movie && response.status === 200 && Number(response.headers.get('content-length')) === size;
        if (!valid || movie && !response.headers.get('content-type')?.startsWith('video/mp4')) {
            await response.body?.cancel();
            throw new Error('公开素材不可用 ' + url + ' HTTP ' + response.status);
        }
        const data = Buffer.from(await response.arrayBuffer());
        if (movie && data.toString('ascii',4,8) !== 'ftyp') throw new Error('Invalid MP4 header ' + url);
      }
    };
    await Promise.all(Array.from({length: 4}, worker));
}

export async function verifyAndroidMedia(keys, expected, inventory) {
    const byGame = new Map();
    for (const key of keys) {
        const [, root, locale, game] = key.split('/');
        const id = root === 'i18n' ? game : root === 'atlas-configs' ? locale : root;
        if (!byGame.has(id)) byGame.set(id, []);
        byGame.get(id).push(key);
    }
    const origin = 'https://assets.easyboardgame.top/';
    async function readJson(key) {
        const response = await fetch(origin + key, {signal:AbortSignal.timeout(25000)});
        if (!response.ok) throw new Error('Android asset index unavailable: ' + key);
        return response.json();
    }
    for (const path of inventory.keys()) {
        const match = /^official\/mobile-packages\/android\/([\w-]+)\/games\/([\w-]+)\.json$/.exec(path);
        if (!match || !byGame.has(match[2])) continue;
        const {assetPack} = await readJson(path);
        const indexPath = new URL(assetPack.fileIndexUrl).pathname.slice(1);
        if (!indexPath.startsWith('official/mobile-packages/android/' + match[1] + '/file-index/' + match[2] + '/'))
            throw new Error('Unexpected Android file index ' + indexPath);
        const index = await readJson(indexPath);
        const hashes = new Map(index.files.map(item => ['official/' + item.path, item.hash]));
        for (const key of byGame.get(match[2])) {
            if (hashes.get(key) !== expected.get(key).sha256)
                throw new Error('Android 资源索引未更新: ' + path + ' ' + key);
        }
    }
}
