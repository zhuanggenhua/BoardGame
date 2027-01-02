import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { captureSourceIdentity, hashSourceIdentity, sourceIdentityMatches } from './e2e-source-identity.mjs';
import { sweepIdleSourceSlots, acquireRuntimeSourceSnapshot, findUnsealedRuntimeInputs, snapshotMatchesWorkspace } from './e2e-runtime-source-snapshot.mjs';
import { resolveFrozenAssetMetadata } from './e2e-runtime-asset-metadata.mjs';

async function createProject(t) {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'bg-runtime-source-'));
    t.after(() => fs.rm(cwd, { recursive: true, force: true }));
    await fs.mkdir(path.join(cwd, 'src'), { recursive: true });
    await fs.mkdir(path.join(cwd, 'public', 'locales'), { recursive: true });
    return cwd;
}

test('running runtimes retain source and locale bytes across in-place writes and atomic replacements', async t => {
    const cwd = await createProject(t);
    const source = 'src/lazy.ts';
    const locale = 'public/locales/demo.json';
    await fs.writeFile(path.join(cwd, source), 'export default "old";');
    await fs.writeFile(path.join(cwd, locale), '{"revision":"old"}');
    const first = await acquireRuntimeSourceSnapshot(cwd);
    const identity = captureSourceIdentity([source, locale], first.root);
    assert.equal(await snapshotMatchesWorkspace(first, cwd), true);

    const originSource = path.join(cwd, source);
    const stamp = await fs.stat(originSource);
    await fs.writeFile(originSource, 'export default "new";');
    await fs.utimes(originSource, stamp.atime, stamp.mtime);
    const replacement = path.join(cwd, 'public/locales/replacement.json');
    await fs.writeFile(replacement, '{"revision":"new"}');
    await fs.rename(replacement, path.join(cwd, locale));

    assert.equal(await snapshotMatchesWorkspace(first, cwd), false);
    assert.equal(await fs.readFile(path.join(first.root, source), 'utf8'), 'export default "old";');
    assert.equal(await fs.readFile(path.join(first.root, locale), 'utf8'), '{"revision":"old"}');
    assert.equal(sourceIdentityMatches(identity), true);
    assert.deepEqual(findUnsealedRuntimeInputs(identity, first), []);

    const concurrent = await acquireRuntimeSourceSnapshot(cwd);
    assert.notEqual(concurrent.root, first.root);
    assert.equal(await fs.readFile(path.join(concurrent.root, source), 'utf8'), 'export default "new";');
    assert.equal(await fs.readFile(path.join(concurrent.root, locale), 'utf8'), '{"revision":"new"}');

    first.release();
    await fs.unlink(path.join(cwd, locale));
    const restarted = await acquireRuntimeSourceSnapshot(cwd);
    assert.equal(restarted.root, first.root);
    assert.equal(await fs.readFile(path.join(restarted.root, source), 'utf8'), 'export default "new";');
    await assert.rejects(fs.readFile(path.join(restarted.root, locale)), { code: 'ENOENT' });
    assert.equal(
        hashSourceIdentity(captureSourceIdentity([source], restarted.root), restarted.root),
        hashSourceIdentity(captureSourceIdentity([source], concurrent.root), concurrent.root),
    );
});

test('corruption before the first read fails the seal check and is refreshed on restart', async t => {
    const cwd = await createProject(t);
    const source = 'src/entry.ts';
    await fs.writeFile(path.join(cwd, source), 'export default "expected";');
    const first = await acquireRuntimeSourceSnapshot(cwd);
    const frozen = path.join(first.root, source);
    await fs.writeFile(frozen, 'export default "modified";');
    const actual = captureSourceIdentity([source], first.root);
    assert.equal(sourceIdentityMatches(actual), true);
    assert.deepEqual(findUnsealedRuntimeInputs(actual, first), [frozen]);

    first.release();
    const restarted = await acquireRuntimeSourceSnapshot(cwd);
    assert.equal(restarted.root, first.root);
    assert.equal(await fs.readFile(frozen, 'utf8'), 'export default "expected";');
    assert.deepEqual(findUnsealedRuntimeInputs(captureSourceIdentity([source], restarted.root), restarted), []);

    await fs.appendFile(restarted.sealFile, '\n');
    assert.throws(() => findUnsealedRuntimeInputs(actual, restarted), /封存清单被修改/);
});

test('asset metadata is frozen while published media use the existing asset directory', async t => {
    const cwd = await createProject(t);
    const source = 'public/assets/atlas-configs/fate/atlas.json';
    const media = 'public/assets/mock.png';
    await fs.mkdir(path.dirname(path.join(cwd, source)), { recursive: true });
    await fs.writeFile(path.join(cwd, source), '{"version":"old"}');
    await fs.writeFile(path.join(cwd, media), 'media');
    const snapshot = await acquireRuntimeSourceSnapshot(cwd);
    const frozen = resolveFrozenAssetMetadata(snapshot.root, '/assets/atlas-configs/fate/atlas.json');
    assert.ok(frozen);
    await fs.writeFile(path.join(cwd, source), '{"version":"new"}');
    assert.equal(await fs.readFile(frozen, 'utf8'), '{"version":"old"}');
    assert.equal(await snapshotMatchesWorkspace(snapshot, cwd), false);
    assert.equal(await fs.realpath(path.join(snapshot.root, media)), await fs.realpath(path.join(cwd, media)));
    assert.equal(resolveFrozenAssetMetadata(snapshot.root, '/assets/%2e%2e/atlas-configs/atlas.json'), null);
    assert.deepEqual(findUnsealedRuntimeInputs(captureSourceIdentity([frozen], snapshot.root), snapshot), []);

    const realSource = await fs.realpath(path.join(snapshot.root, source));
    assert.deepEqual(findUnsealedRuntimeInputs(captureSourceIdentity([realSource], cwd), snapshot), [realSource]);

    snapshot.release();
    const restarted = await acquireRuntimeSourceSnapshot(cwd);
    assert.equal(await fs.readFile(frozen, 'utf8'), '{"version":"new"}');
    assert.deepEqual(
        findUnsealedRuntimeInputs(captureSourceIdentity([path.join(cwd, source)], cwd), restarted),
        [],
    );
    assert.equal(restarted.root, snapshot.root);
});

test('an idle mirror refreshes case-only renames and file-to-directory changes', async t => {
    const cwd = await createProject(t);
    const original = path.join(cwd, 'src', 'probe');
    await fs.writeFile(original, 'file');
    const first = await acquireRuntimeSourceSnapshot(cwd);
    first.release();

    await fs.rename(original, original + '.old');
    await fs.mkdir(path.join(cwd, 'src', 'Probe'));
    await fs.writeFile(path.join(cwd, 'src', 'Probe', 'index.ts'), 'export {};');
    await fs.unlink(original + '.old');
    const restarted = await acquireRuntimeSourceSnapshot(cwd);
    assert.equal(restarted.root, first.root);
    assert.deepEqual(await fs.readdir(path.join(restarted.root, 'src')), ['Probe']);
    assert.equal(await fs.readFile(path.join(restarted.root, 'src', 'Probe', 'index.ts'), 'utf8'), 'export {};');
});

test('slot sweep shares the runtime lease, verifies regenerability and refreshes evicted inputs',
    { skip: process.platform !== 'win32' }, async t => {
        const cwd = await fs.realpath(await createProject(t));
        const source = path.join(cwd, 'src', 'repeat.ts');
        await fs.writeFile(source, 'export const answer = 42;');
        const first = await acquireRuntimeSourceSnapshot(cwd);
        const slot = path.dirname(first.root);
        const copy = path.join(first.root, 'src', 'repeat.ts');
        const changed = path.join(first.root, 'src', 'entry.ts');
        const parent = path.join(first.root, 'temp/dev-bundles/e2e-single/isolated-single-example-Abc123/game');
        await fs.mkdir(parent, { recursive: true });
        const bundle = path.join(parent, 'server.mjs');
        await fs.writeFile(bundle, 'export {};');
        await fs.writeFile(bundle + '.sources.json', JSON.stringify({ files:[{ path:source, hash:'a'.repeat(64) }] }));
        const sweep = () => sweepIdleSourceSlots(cwd, { includeRecent: true });
        assert.deepEqual(await sweep(), []);
        first.release();
        await fs.writeFile(changed, 'unique unsealed work');
        await fs.writeFile(path.join(slot,'.keep'), 'manual hold');
        assert.deepEqual(await sweep(), []);
        await fs.unlink(path.join(slot,'.keep'));
        await sweepIdleSourceSlots(cwd);
        await fs.access(bundle);
        await fs.access(copy);
        await sweep();
        await assert.rejects(fs.access(copy), {code:'ENOENT'});
        await assert.rejects(fs.access(bundle), {code:'ENOENT'});
        assert.equal(await fs.readFile(changed,'utf8'), 'unique unsealed work');
        assert.equal(await fs.readFile(source,'utf8'), 'export const answer = 42;');
        const next = await acquireRuntimeSourceSnapshot(cwd);
        try {
            assert.equal(next.root, first.root);
            assert.equal(await fs.readFile(copy,'utf8'), 'export const answer = 42;');
        } finally {
            next.release();
        }
    });
