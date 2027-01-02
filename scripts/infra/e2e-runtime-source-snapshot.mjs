import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { waitForPortsFree } from './port-allocator.js';
import { FROZEN_ASSET_METADATA, isRuntimeAssetMetadata } from './e2e-runtime-asset-metadata.mjs';

const SNAPSHOT_TREES = ['src', 'server', 'apps/api', 'infra', 'scripts', 'plugins', 'vite-plugins', 'public'];
const SHARED_PATHS = [
    'node_modules', 'public/assets', 'public/avatars', 'public/betrayal-models',
    'public/fonts', 'public/images', 'public/logos', 'public/rulebooks',
];
const SHARED_SET = new Set(SHARED_PATHS);
const GENERATED_DIRS = new Set(['.git', '.tmp', '.venv', '__pycache__', 'node_modules', 'temp', 'test-results']);
const ROOT_INPUT = /^(?:\.env(?:\..*)?|\.browserslistrc|\.gitignore|(?:vite|postcss|tailwind|tsconfig|package)[-.\w]*\.(?:json|[cm]?[jt]s)|index\.html|server\.ts)$/;
const SNAPSHOT_RETRIES = 3;

function digest(content) {
    return createHash('sha256').update(content).digest('hex');
}

function fileStamp(stat) {
    // NTFS ChangeTime distinguishes an in-place save even if mtime is restored.
    return [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
}

function optionalStat(file) {
    return fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
}

function enumerateSourceFiles(root) {
    const files = [];
    const visit = (relative, entry) => {
        if (SHARED_SET.has(relative)) return;
        if (entry.isDirectory()) {
            for (const child of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
                if (!GENERATED_DIRS.has(child.name)) visit(path.posix.join(relative, child.name), child);
            }
        } else if (entry.isFile()) {
            files.push(relative);
        } else {
            throw new Error('E2E 快照源码必须是普通文件或目录：' + relative);
        }
    };
    for (const relative of SNAPSHOT_TREES) {
        const entry = optionalStat(path.join(root, relative));
        if (entry) visit(relative, entry);
    }
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (ROOT_INPUT.test(entry.name)) visit(entry.name, entry);
    }
    return files;
}

async function forEachInput(inputs, callback) {
    let cursor = 0;
    let failure;
    await Promise.all(Array.from({ length: Math.min(inputs.length, 16) }, async () => {
        while (!failure && cursor < inputs.length) {
            try {
                await callback(inputs[cursor++]);
            } catch (error) {
                failure ??= error;
            }
        }
    }));
    if (failure) throw failure;
}

function originInput(relative) {
    const prefix = FROZEN_ASSET_METADATA + '/';
    return relative.startsWith(prefix) ? 'public/assets/' + relative.slice(prefix.length) : relative;
}

async function inventory(root, origin = false) {
    const files = new Map();
    const inputs = enumerateSourceFiles(root);
    const assets = path.join(root, 'public', 'assets');
    if (origin && fs.existsSync(assets)) {
        const metadata = fs.globSync(['**/assets-manifest.json', 'atlas-configs/**/*.json'], { cwd: assets });
        for (const file of metadata) {
            const relative = file.split(path.sep).join('/');
            if (isRuntimeAssetMetadata(relative)) inputs.push(path.posix.join(FROZEN_ASSET_METADATA, relative));
        }
    }
    await forEachInput(inputs, async relative => {
        const stat = await fsp.lstat(path.join(root, origin ? originInput(relative) : relative), { bigint: true });
        if (!stat.isFile()) throw new Error('E2E 快照输入被替换：' + relative);
        files.set(relative, fileStamp(stat));
    });
    return files;
}

function inventoryMatches(first, second, getStamp = stamp => stamp) {
    return first.size === second.size
        && [...first].every(([relative, stamp]) => second.has(relative) && getStamp(second.get(relative)) === stamp);
}

function makeDirectory(directory) {
    const existing = optionalStat(directory);
    if (!existing) fs.mkdirSync(directory);
    else if (!existing.isDirectory()) throw new Error('E2E 快照目录被替换：' + directory);
}

function makeSourceParents(root, relativePaths) {
    const parents = new Set(['.']);
    for (const relative of relativePaths) {
        let parent = path.posix.dirname(relative);
        while (!parents.has(parent)) {
            parents.add(parent);
            parent = path.posix.dirname(parent);
        }
    }
    // Validate all parents from the root down before writing below them.
    for (const parent of [...parents].sort((a, b) => a.length - b.length)) {
        makeDirectory(path.join(root, parent));
    }
}

function mountSharedInputs(cwd, root) {
    for (const relative of SHARED_PATHS) {
        const original = path.join(cwd, relative);
        if (!fs.existsSync(original)) continue;
        makeSourceParents(root, [relative]);
        const mount = path.join(root, relative);
        const stat = optionalStat(mount);
        if (!stat) fs.symlinkSync(original, mount, process.platform === 'win32' ? 'junction' : 'dir');
        else if (!stat.isSymbolicLink() || fs.realpathSync(mount) !== fs.realpathSync(original)) {
            throw new Error('E2E 快照共享资源路径被替换：' + relative);
        }
    }
}

function readSeal(snapshot) {
    const content = fs.readFileSync(snapshot.sealFile);
    if (digest(content) !== snapshot.sealHash) throw new Error('E2E 快照封存清单被修改。');
    return JSON.parse(content);
}

function pidAlive(pid) {
    if (!Number.isInteger(pid) || pid <= 0) return true;
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error.code !== 'ESRCH';
    }
}

function dropLease(directory, marker) {
    try {
        fs.unlinkSync(path.join(directory, marker));
    } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
    }
    fs.rmdirSync(directory);
}

async function claimSlot(slot) {
    const directory = path.join(slot, 'lease');
    try {
        fs.mkdirSync(directory);
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (!optionalStat(directory)?.isDirectory()) return null;
        let markers;
        try { markers = fs.readdirSync(directory); } catch (readError) {
            if (readError.code === 'ENOENT') return null;
            throw readError;
        }
        if (markers.length !== 1 || !/^\d+-[a-f\d-]+$/.test(markers[0])) return null;
        const marker = markers[0];
        if (pidAlive(Number(marker.split('-')[0]))) return null;
        let state;
        try { state = JSON.parse(fs.readFileSync(path.join(directory, marker), 'utf8')); } catch { return null; }
        // An owner killed between spawn and PID publication never yields its slot.
        if (state.phase !== 'preparing' && (state.phase !== 'started'
            || !Array.isArray(state.pids) || !Array.isArray(state.ports)
            || state.pids.some(pidAlive) || !await waitForPortsFree(state.ports, 250))) return null;
        dropLease(directory, marker);
        try {
            fs.mkdirSync(directory);
        } catch (claimError) {
            if (claimError.code === 'EEXIST') return null;
            throw claimError;
        }
    }
    const marker = process.pid + '-' + randomUUID();
    const file = path.join(directory, marker);
    fs.writeFileSync(file, '{"phase":"preparing"}', { flag: 'wx' });
    let armed = false;
    return {
        marker,
        arm() {
            fs.writeFileSync(file, '{"phase":"spawning"}');
            armed = true;
        },
        recordPids: (pids, ports) => fs.writeFileSync(file, JSON.stringify({ phase: 'started', pids, ports })),
        release: () => dropLease(directory, marker),
        releaseBeforeSpawn: () => { if (!armed) dropLease(directory, marker); },
    };
}

// Reuse the launcher's atomic claim, including its PID and port checks. The adapter
// cannot race an incremental rebuild or inspect a half-published service tree.
export async function sweepIdleSourceSlots(cwd = process.cwd(), { includeRecent = false } = {}) {
    const parent = path.join(cwd, '.tmp', 'e2e-source-slots');
    const results = [];
    // Leave the rest of the shared adapter deadline to Playwright and other owners.
    const deadline = includeRecent ? 0 : Date.now() + 45000;
    if (process.platform !== 'win32' || !optionalStat(parent)) return results;
    if (!optionalStat(parent).isDirectory() || fs.realpathSync.native(parent) !== parent) {
        throw new Error('E2E 镜像根目录发生重定向');
    }
    for (const name of fs.readdirSync(parent)) {
        if (deadline && Date.now() >= deadline) break;
        if (!/^\d+$/.test(name)) continue;
        const slot = path.join(parent, name);
        if (!optionalStat(slot)?.isDirectory() || optionalStat(path.join(slot, '.keep'))
            || !optionalStat(path.join(slot, 'root'))?.isDirectory()) continue;
        const lease = await claimSlot(slot);
        if (!lease) continue;
        try {
            const result = spawnSync('python', ['-I', '-B', '-X', 'utf8',
                fileURLToPath(new URL('./e2e-slot-retention.py', import.meta.url)), name, lease.marker, String(deadline)],
                { cwd, encoding: 'utf8', windowsHide: true });
            if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr);
            if (result.stdout.trim()) results.push(JSON.parse(result.stdout));
        } finally {
            lease.release();
        }
    }
    return results;
}

async function prepareSlot(cwd, root, sealFile) {
    let previous = {};
    if (fs.existsSync(sealFile)) previous = JSON.parse(fs.readFileSync(sealFile, 'utf8'));
    for (let attempt = 1; attempt <= SNAPSHOT_RETRIES; attempt++) {
        try {
            const before = await inventory(cwd, true);
            const local = await inventory(root);
            const stale = [...local.keys()].filter(relative => !before.has(relative));
            await forEachInput(stale, relative => fsp.unlink(path.join(root, relative)));
            for (const relative of stale) {
                let parent = path.posix.dirname(relative);
                while (parent !== '.') {
                    try {
                        fs.rmdirSync(path.join(root, parent));
                    } catch (error) {
                        if (error.code === 'ENOTEMPTY' || error.code === 'EEXIST') break;
                        if (error.code !== 'ENOENT') throw error;
                    }
                    parent = path.posix.dirname(parent);
                }
            }
            makeSourceParents(root, [...before.keys(), FROZEN_ASSET_METADATA + '/.keep']);

            const sealed = Object.create(null);
            await forEachInput([...before], async ([relative, sourceStamp]) => {
                const destination = path.join(root, relative);
                const saved = previous[relative];
                if (saved?.sourceStamp === sourceStamp && saved.snapshotStamp === local.get(relative)) {
                    sealed[relative] = saved;
                    return;
                }
                const content = await fsp.readFile(path.join(cwd, originInput(relative)));
                // Recreate the destination inode. Never truncate a file supplied by a link.
                if (local.has(relative)) await fsp.unlink(destination);
                await fsp.writeFile(destination, content, { flag: 'wx' });
                const snapshotStamp = fileStamp(await fsp.lstat(destination, { bigint: true }));
                sealed[relative] = { sourceStamp, snapshotStamp, hash: digest(content) };
            });
            // Every copy is between the two inventories. Matching file IDs and change stamps
            // seal a common version at that boundary, including adds, deletes and renames.
            if (!inventoryMatches(before, await inventory(cwd, true))) continue;

            const content = JSON.stringify(sealed);
            const nextSeal = sealFile + '.next';
            await fsp.writeFile(nextSeal, content);
            await fsp.rename(nextSeal, sealFile);
            return { root, sealFile, sealHash: digest(content) };
        } catch (error) {
            if (error.code !== 'ENOENT' || attempt === SNAPSHOT_RETRIES) throw error;
        }
    }
    throw new Error('E2E 启动取样期间源码连续变化，无法封存同一版本。');
}

/** Own an idle mirror until the service tree has closed. Existing mirrors are refreshed incrementally. */
export async function acquireRuntimeSourceSnapshot(cwd = process.cwd(), slotBase = path.join(cwd, '.tmp', 'e2e-source-slots')) {
    fs.mkdirSync(slotBase, { recursive: true });
    if (fs.realpathSync(slotBase) !== path.resolve(slotBase)) throw new Error('E2E 快照缓存不能指向链接。');
    for (let index = 0; ; index++) {
        const slot = path.join(slotBase, String(index));
        try {
            makeDirectory(slot);
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
            makeDirectory(slot);
        }
        if (optionalStat(path.join(slot, '.keep'))) continue;
        const lease = await claimSlot(slot);
        if (!lease) continue;
        try {
            if (optionalStat(path.join(slot, '.keep'))) {
                lease.release();
                continue;
            }
            const root = path.join(slot, 'root');
            makeDirectory(root);
            mountSharedInputs(cwd, root);
            return { ...await prepareSlot(cwd, root, path.join(slot, 'seal.json')), lease, release: lease.release };
        } catch (error) {
            lease.release();
            throw error;
        }
    }
}

export async function snapshotMatchesWorkspace(snapshot, cwd = process.cwd()) {
    if (!snapshot) return false;
    const sealed = readSeal(snapshot);
    return inventoryMatches(await inventory(cwd, true), new Map(Object.entries(sealed)), file => file.sourceStamp);
}

function findMountedSharedInput(filePath, sharedMounts) {
    const resolved = optionalStat(filePath) ? fs.realpathSync(filePath) : filePath;
    for (const [mount, realMount] of sharedMounts) {
        const sub = path.relative(realMount, resolved).split(path.sep).join('/');
        if (!sub.startsWith('../') && sub !== '..' && !path.isAbsolute(sub)) {
            return { mount, sub };
        }
    }
    return null;
}

/** The actual dependency graph selects candidates. The seal pins them even before their first read. */
export function findUnsealedRuntimeInputs(identity, snapshot) {
    const sealed = readSeal(snapshot);
    const sharedMounts = [];
    for (const mount of SHARED_PATHS) {
        const mountPath = path.join(snapshot.root, mount);
        if (optionalStat(mountPath)) sharedMounts.push([mount, fs.realpathSync(mountPath)]);
    }
    return identity.files.filter(file => {
        const relative = path.relative(snapshot.root, file.path).split(path.sep).join('/');
        if (!relative.startsWith('../') && relative !== '..' && !path.isAbsolute(relative)) {
            if (Object.hasOwn(sealed, relative)) return sealed[relative].hash !== file.hash;
            if (relative.startsWith('public/assets/')) {
                const sub = relative.slice('public/assets/'.length);
                if (isRuntimeAssetMetadata(sub)) {
                    const metaKey = path.posix.join(FROZEN_ASSET_METADATA, sub);
                    return !Object.hasOwn(sealed, metaKey) || sealed[metaKey].hash !== file.hash;
                }
            }
            return !SHARED_PATHS.some(mount => relative.startsWith(mount + '/'));
        }
        // Bundlers like esbuild resolve directory junctions to their target outside snapshot.root.
        const shared = findMountedSharedInput(file.path, sharedMounts);
        if (!shared) return true;
        if (shared.mount === 'public/assets' && isRuntimeAssetMetadata(shared.sub)) {
            const metaKey = path.posix.join(FROZEN_ASSET_METADATA, shared.sub);
            return !Object.hasOwn(sealed, metaKey) || sealed[metaKey].hash !== file.hash;
        }
        return false;
    }).map(file => file.path);
}
