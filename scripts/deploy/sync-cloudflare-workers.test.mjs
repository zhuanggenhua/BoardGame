import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
    buildMergedUploadMetadata,
    checkConfigConsistency,
    deployWorkers,
    parseJsonc,
    resolveCloudflareSyncPlan,
    syncRepoConfigFiles,
} from './sync-cloudflare-workers.mjs';

const createTempWorkspace = ({
    publicOrigin = 'http://8.148.71.102',
    redirectCacheMaxAgeSeconds = 86400,
    redirectWranglerOrigin = 'http://8.148.71.102',
    redirectWranglerCache = '86400',
    assetWranglerOrigin = 'http://8.148.71.102',
} = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'bg-cf-sync-'));
    mkdirSync(join(dir, 'infra/cloudflare/direct-ip-redirect/src'), { recursive: true });
    mkdirSync(join(dir, 'infra/cloudflare/asset-router/src'), { recursive: true });

    writeFileSync(
        join(dir, 'infra/public-origin.json'),
        `${JSON.stringify({ publicOrigin, redirectCacheMaxAgeSeconds }, null, 2)}\n`,
        'utf8',
    );
    writeFileSync(
        join(dir, 'infra/cloudflare/direct-ip-redirect/src/index.mjs'),
        'export default { fetch() { return new Response(null, { status: 302 }); } };\n',
        'utf8',
    );
    writeFileSync(
        join(dir, 'infra/cloudflare/direct-ip-redirect/wrangler.jsonc'),
        `{
  "name": "boardgame-direct-ip-redirect",
  "main": "src/index.mjs",
  "compatibility_date": "2026-08-15",
  // 注释包含 url: http://example.com 不应被误破坏
  "vars": {
    "DIRECT_ORIGIN": "${redirectWranglerOrigin}",
    "REDIRECT_CACHE_MAX_AGE_SECONDS": "${redirectWranglerCache}"
  }
}
`,
        'utf8',
    );
    writeFileSync(
        join(dir, 'infra/cloudflare/asset-router/src/index.mjs'),
        'export default { fetch() { return new Response("ok"); } };\n',
        'utf8',
    );
    writeFileSync(
        join(dir, 'infra/cloudflare/asset-router/wrangler.jsonc'),
        `{
  "name": "boardgame-asset-router",
  "main": "src/index.mjs",
  "compatibility_date": "2026-07-10",
  "vars": {
    "ORIGIN_BASE_URL": "${assetWranglerOrigin}",
    "ORIGIN_ROUTE": "primary-cloud-server",
    "ORIGIN_TRANSPORT": "tcp",
    "ORIGIN_TIMEOUT_MS": "10000"
  }
}
`,
        'utf8',
    );
    return dir;
};

test('parseJsonc 去除注释但保留字符串内的双斜杠 URL', () => {
    const parsed = parseJsonc(`{
      // 单行注释
      "url": "http://8.148.71.102/path", /* 块注释 */
      "num": "86400",
    }`);
    assert.deepEqual(parsed, {
        url: 'http://8.148.71.102/path',
        num: '86400',
    });
});

test('当前仓库真相源与所有 Worker 配置一致', () => {
    const result = checkConfigConsistency();
    assert.equal(result.ok, true, `发现配置漂移: ${result.drifts.join('; ')}`);
    assert.equal(result.expectedCacheMaxAge, '86400');
});

test('VITE_BACKEND_URL 覆盖仓库默认源站并同时应用到两个 Worker', () => {
    const dir = createTempWorkspace();
    try {
        const plan = resolveCloudflareSyncPlan({
            rootDir: dir,
            env: {
                VITE_BACKEND_URL: 'http://203.0.113.55/',
                REDIRECT_CACHE_MAX_AGE_SECONDS: '3600',
            },
            workers: 'all',
        });

        assert.equal(plan.publicOrigin, 'http://203.0.113.55');
        assert.equal(plan.redirectCacheMaxAgeSeconds, 3600);
        const redirectPlan = plan.workerPlans.find((item) => item.key === 'direct-ip-redirect');
        const assetPlan = plan.workerPlans.find((item) => item.key === 'asset-router');
        assert.deepEqual(redirectPlan.desiredVars, {
            DIRECT_ORIGIN: 'http://203.0.113.55',
            REDIRECT_CACHE_MAX_AGE_SECONDS: '3600',
        });
        assert.equal(assetPlan.desiredVars.ORIGIN_BASE_URL, 'http://203.0.113.55');
        assert.equal(assetPlan.desiredVars.ORIGIN_TRANSPORT, 'tcp');
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('checkConfigConsistency 捕获漂移，syncRepoConfigFiles 一键消除漂移并保留注释', () => {
    const dir = createTempWorkspace({
        publicOrigin: 'http://203.0.113.88',
        redirectCacheMaxAgeSeconds: 86400,
        redirectWranglerOrigin: 'http://8.148.71.102',
        redirectWranglerCache: '2592000',
        assetWranglerOrigin: 'http://8.148.71.102',
    });
    try {
        const before = checkConfigConsistency({ rootDir: dir });
        assert.equal(before.ok, false);
        assert.equal(before.drifts.length, 3);

        const synced = syncRepoConfigFiles({ rootDir: dir });
        assert.equal(synced.updatedFiles.length, 2);

        const after = checkConfigConsistency({ rootDir: dir });
        assert.equal(after.ok, true);

        const redirectJsonc = readFileSync(
            join(dir, 'infra/cloudflare/direct-ip-redirect/wrangler.jsonc'),
            'utf8',
        );
        assert.match(redirectJsonc, /\/\/ 注释包含 url/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('buildMergedUploadMetadata 保留既有 secret_text、非托管 plain_text 及 observability', () => {
    const metadata = buildMergedUploadMetadata({
        workerPlan: {
            moduleName: 'index.mjs',
            compatibilityDate: '2026-07-10',
            desiredVars: {
                ORIGIN_BASE_URL: 'http://203.0.113.99',
                ORIGIN_TRANSPORT: 'tcp',
            },
        },
        existingSettings: {
            observability: { enabled: true },
            bindings: [
                { name: 'ORIGIN_TOKEN', type: 'secret_text' },
                { name: 'ORIGIN_BASE_URL', type: 'plain_text', text: 'http://8.148.71.102' },
                { name: 'EXTRA_RUNTIME_FLAG', type: 'plain_text', text: 'keep-me' },
            ],
        },
    });

    assert.deepEqual(metadata.keep_bindings, ['secret_text']);
    assert.deepEqual(metadata.observability, { enabled: true });
    assert.deepEqual(metadata.bindings, [
        { type: 'plain_text', name: 'ORIGIN_BASE_URL', text: 'http://203.0.113.99' },
        { type: 'plain_text', name: 'EXTRA_RUNTIME_FLAG', text: 'keep-me' },
        { type: 'plain_text', name: 'ORIGIN_TRANSPORT', text: 'tcp' },
    ]);
});

test('deployWorkers 原子上传代码与 bindings，并在边缘传播延迟后轮询收敛到新跳转头', async () => {
    const dir = createTempWorkspace();
    const calls = [];
    let probeCount = 0;
    const mockFetch = async (url, options = {}) => {
        calls.push({ url: String(url), method: options.method || 'GET', body: options.body });
        if (String(url).endsWith('/settings')) {
            return new Response(JSON.stringify({
                success: true,
                result: {
                    compatibility_date: '2026-08-15',
                    bindings: [{ name: 'ORIGIN_TOKEN', type: 'secret_text' }],
                },
            }), { status: 200 });
        }
        if (options.method === 'PUT') {
            const metadataBlob = options.body.get('metadata');
            const parsedMeta = JSON.parse(await metadataBlob.text());
            assert.ok(parsedMeta.keep_bindings.includes('secret_text'));
            return new Response(JSON.stringify({
                success: true,
                result: { modified_on: '2026-11-29T01:00:00Z', etag: 'test-etag' },
            }), { status: 200 });
        }
        if (String(url) === 'https://easyboardgame.top/') {
            probeCount += 1;
            return new Response(null, {
                status: 302,
                headers: {
                    Location: 'http://203.0.113.77/',
                    'Cache-Control': probeCount === 1 ? 'no-store' : 'private, max-age=86400',
                    'X-BoardGame-Route': 'direct-ip-redirect',
                },
            });
        }
        throw new Error(`Unexpected fetch: ${url}`);
    };

    try {
        const plan = resolveCloudflareSyncPlan({
            rootDir: dir,
            env: { VITE_BACKEND_URL: 'http://203.0.113.77' },
            workers: 'direct-ip-redirect',
        });
        const report = await deployWorkers({
            plan,
            env: {
                CLOUDFLARE_API_TOKEN: 'cf-test-token',
                CLOUDFLARE_ACCOUNT_ID: 'acc-123',
            },
            fetchImpl: mockFetch,
            verifyAttempts: 3,
            verifyDelayMs: 0,
        });

        assert.equal(report.authMode, 'api-token');
        assert.equal(report.deployed.length, 1);
        assert.equal(report.deployed[0].scriptName, 'boardgame-direct-ip-redirect');
        assert.equal(report.verification.cacheControl, 'private, max-age=86400');
        assert.equal(report.verification.attempts, 2);
        assert.equal(calls.length, 4);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
