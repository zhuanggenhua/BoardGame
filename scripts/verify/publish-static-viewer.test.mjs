import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
    buildPublicBaseUrl,
    buildRemoteExtractCommand,
    buildSshClientArgs,
    parsePublishArgs,
    verifyPublishedViewer,
} from './publish-static-viewer.mjs';

test('parsePublishArgs 与 buildPublicBaseUrl 校验参数与网址规范', () => {
    const parsed = parsePublishArgs([
        '--dir', 'test-results/evidence-screenshots/fate-domination/open-design-current',
        '--slug', 'fate-domination-ui-draft',
        '--source-review',
        '--dry-run',
    ]);
    assert.equal(parsed.sourceReview, true);
    assert.equal(parsed.dryRun, true);
    assert.equal(buildPublicBaseUrl(parsed), 'http://8.148.71.102/viewer/fate-domination-ui-draft/');
    assert.throws(() => buildPublicBaseUrl({ slug: 'Bad_Slug!', publicOrigin: 'http://8.148.71.102' }), /无效 --slug/);
});

test('buildSshClientArgs 与 buildRemoteExtractCommand 生成原子切换脚本与非交互参数', () => {
    const sshArgs = buildSshClientArgs({ sshKeyPath: 'C:/keys/id_ed25519', knownHostsPath: 'C:/keys/known_hosts' });
    assert.ok(sshArgs.includes('BatchMode=yes'));
    assert.ok(sshArgs.includes('StrictHostKeyChecking=yes'));
    assert.ok(sshArgs.includes('UserKnownHostsFile=C:/keys/known_hosts'));

    const cmd = buildRemoteExtractCommand({
        remoteArchivePath: '/tmp/draft.tar.gz',
        remoteTargetDir: '/var/www/boardgame-static/viewer/fate-domination-ui-draft',
    });
    assert.match(cmd, /tar -xzf/);
    assert.match(cmd, /chmod -R a\+rX/);
    assert.match(cmd, /mv "\$staged" "\$target"/);
});

test('verifyPublishedViewer 校验静态资源与媒体哈希并在远端陈旧时报错', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'viewer-publish-test-'));
    try {
        mkdirSync(path.join(root, 'media'), { recursive: true });
        const files = {
            'index.html': Buffer.from('<html></html>'),
            'app.js': Buffer.from('console.log(1);'),
            'styles.css': Buffer.from('body{}'),
            'media/01-图.png': Buffer.from('png-bytes-v2'),
        };
        const listing = { items: [{ relativePath: '01-图.png', size: files['media/01-图.png'].length }] };
        files['viewer-data.json'] = Buffer.from(JSON.stringify(listing));
        for (const [rel, buf] of Object.entries(files)) {
            writeFileSync(path.join(root, rel), buf);
        }

        const okFetch = async (url) => {
            const rel = decodeURIComponent(new URL(url).pathname.replace(/^\/viewer\/draft\//, ''));
            return { ok: true, status: 200, arrayBuffer: async () => files[rel] };
        };
        const verified = await verifyPublishedViewer({
            publicBaseUrl: 'http://example.test/viewer/draft/',
            exportDir: root,
            fetchImpl: okFetch,
        });
        assert.deepEqual(verified, { verifiedCoreFiles: 4, verifiedMediaCount: 1, verifiedMediaSha256: true });

        const staleFetch = async (url) => {
            const rel = decodeURIComponent(new URL(url).pathname.replace(/^\/viewer\/draft\//, ''));
            const payload = rel === 'media/01-图.png' ? Buffer.from('png-bytes-v1') : files[rel];
            return { ok: true, status: 200, arrayBuffer: async () => payload };
        };
        await assert.rejects(
            () => verifyPublishedViewer({ publicBaseUrl: 'http://example.test/viewer/draft/', exportDir: root, fetchImpl: staleFetch }),
            /哈希不一致/,
        );
        assert.equal(createHash('sha256').update(files['viewer-data.json']).digest('hex').length, 64);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
