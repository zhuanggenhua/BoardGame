import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
    DEFAULT_PUBLIC_BACKEND_URL,
    resolvePublicBackendUrl,
} from '../mobile/public-backend-url.js';
import { DEFAULT_ANDROID_DOWNLOAD_ASSETS_BASE_URL } from '../mobile/android-assets-base-url.mjs';

const DEFAULT_ROOT_DIR = resolve(import.meta.dirname, '..', '..');
const PUBLIC_ORIGIN_RELATIVE_PATH = 'infra/public-origin.json';

export const MANAGED_WORKERS = {
    'direct-ip-redirect': {
        key: 'direct-ip-redirect',
        scriptName: 'boardgame-direct-ip-redirect',
        moduleName: 'worker.mjs',
        entryRelativePath: 'infra/cloudflare/direct-ip-redirect/src/index.mjs',
        wranglerRelativePath: 'infra/cloudflare/direct-ip-redirect/wrangler.jsonc',
        buildManagedVars: ({ publicOrigin, redirectCacheMaxAgeSeconds }) => ({
            DIRECT_ORIGIN: publicOrigin,
            REDIRECT_CACHE_MAX_AGE_SECONDS: String(redirectCacheMaxAgeSeconds),
        }),
    },
    'asset-router': {
        key: 'asset-router',
        scriptName: 'boardgame-asset-router',
        moduleName: 'index.mjs',
        entryRelativePath: 'infra/cloudflare/asset-router/src/index.mjs',
        wranglerRelativePath: 'infra/cloudflare/asset-router/wrangler.jsonc',
        buildManagedVars: ({ publicOrigin }) => ({
            ORIGIN_BASE_URL: publicOrigin,
        }),
    },
};

export const parseJsonc = (rawText) => {
    const withoutComments = String(rawText).replace(
        /"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//gu,
        (match) => (match.startsWith('"') ? match : ''),
    );
    const withoutTrailingCommas = withoutComments.replace(/,\s*([}\]])/gu, '$1');
    return JSON.parse(withoutTrailingCommas);
};

export const normalizeOriginUrl = (value, label = 'publicOrigin') => {
    const trimmed = String(value || '').trim().replace(/\/+$/u, '');
    if (!trimmed) {
        throw new Error(`${label} 不能为空`);
    }
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`${label} 必须是 HTTP 或 HTTPS URL: ${trimmed}`);
    }
    return parsed.origin;
};

export const parseNonNegativeInteger = (value, label) => {
    const raw = String(value ?? '').trim();
    if (!/^\d+$/u.test(raw)) {
        throw new Error(`${label} 必须是非负整数，当前值: ${value}`);
    }
    return Number.parseInt(raw, 10);
};

export const loadPublicOriginConfig = (rootDir = DEFAULT_ROOT_DIR) => {
    const configPath = resolve(rootDir, PUBLIC_ORIGIN_RELATIVE_PATH);
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    return {
        configPath,
        publicOrigin: normalizeOriginUrl(parsed.publicOrigin, 'infra/public-origin.json publicOrigin'),
        redirectCacheMaxAgeSeconds: parseNonNegativeInteger(
            parsed.redirectCacheMaxAgeSeconds,
            'infra/public-origin.json redirectCacheMaxAgeSeconds',
        ),
    };
};

export const parseWorkerSelection = (raw = 'all') => {
    const trimmed = String(raw || 'all').trim();
    if (!trimmed || trimmed === 'all') {
        return Object.keys(MANAGED_WORKERS);
    }
    const keys = [...new Set(trimmed.split(',').map((item) => item.trim()).filter(Boolean))];
    for (const key of keys) {
        if (!MANAGED_WORKERS[key]) {
            throw new Error(`未知 Worker: ${key}（可选: ${Object.keys(MANAGED_WORKERS).join(', ')}, all）`);
        }
    }
    return keys;
};

export const resolveCloudflareSyncPlan = ({
    rootDir = DEFAULT_ROOT_DIR,
    env = process.env,
    cliOrigin = '',
    cliCacheMaxAgeSeconds = '',
    workers = 'all',
} = {}) => {
    const fileConfig = loadPublicOriginConfig(rootDir);
    const originCandidate = cliOrigin
        ? normalizeOriginUrl(cliOrigin, '--origin')
        : normalizeOriginUrl(
            resolvePublicBackendUrl(env, { fallbackUrl: fileConfig.publicOrigin }),
            'VITE_BACKEND_URL / public-origin.json',
        );
    const cacheMaxAgeCandidate = cliCacheMaxAgeSeconds !== ''
        ? parseNonNegativeInteger(cliCacheMaxAgeSeconds, '--cache-max-age')
        : (env.REDIRECT_CACHE_MAX_AGE_SECONDS !== undefined && String(env.REDIRECT_CACHE_MAX_AGE_SECONDS).trim() !== ''
            ? parseNonNegativeInteger(env.REDIRECT_CACHE_MAX_AGE_SECONDS, 'REDIRECT_CACHE_MAX_AGE_SECONDS')
            : fileConfig.redirectCacheMaxAgeSeconds);

    const selectedKeys = parseWorkerSelection(workers);
    const workerPlans = selectedKeys.map((key) => {
        const spec = MANAGED_WORKERS[key];
        const wranglerPath = resolve(rootDir, spec.wranglerRelativePath);
        const entryPath = resolve(rootDir, spec.entryRelativePath);
        const wranglerConfig = parseJsonc(readFileSync(wranglerPath, 'utf8'));
        const managedVars = spec.buildManagedVars({
            publicOrigin: originCandidate,
            redirectCacheMaxAgeSeconds: cacheMaxAgeCandidate,
        });
        const mergedVars = {
            ...(wranglerConfig.vars || {}),
            ...managedVars,
        };
        return {
            key,
            scriptName: wranglerConfig.name || spec.scriptName,
            moduleName: spec.moduleName,
            compatibilityDate: wranglerConfig.compatibility_date,
            wranglerPath,
            wranglerRelativePath: spec.wranglerRelativePath,
            entryPath,
            entryRelativePath: spec.entryRelativePath,
            wranglerVars: wranglerConfig.vars || {},
            managedVars,
            desiredVars: mergedVars,
            observability: wranglerConfig.observability,
        };
    });

    return {
        rootDir,
        publicOrigin: originCandidate,
        redirectCacheMaxAgeSeconds: cacheMaxAgeCandidate,
        fileConfig,
        workerPlans,
    };
};

export const checkConfigConsistency = ({ rootDir = DEFAULT_ROOT_DIR } = {}) => {
    const plan = resolveCloudflareSyncPlan({ rootDir, env: {}, workers: 'all' });
    const expectedOrigin = plan.fileConfig.publicOrigin;
    const expectedCacheMaxAge = String(plan.fileConfig.redirectCacheMaxAgeSeconds);
    const drifts = [];

    if (rootDir === DEFAULT_ROOT_DIR) {
        if (DEFAULT_PUBLIC_BACKEND_URL !== expectedOrigin) {
            drifts.push(
                `scripts/mobile/public-backend-url.js DEFAULT_PUBLIC_BACKEND_URL=${DEFAULT_PUBLIC_BACKEND_URL}，期望 ${expectedOrigin}`,
            );
        }
        const expectedAssetsUrl = `${expectedOrigin}/official`;
        if (DEFAULT_ANDROID_DOWNLOAD_ASSETS_BASE_URL !== expectedAssetsUrl) {
            drifts.push(
                `scripts/mobile/android-assets-base-url.mjs DEFAULT_ANDROID_DOWNLOAD_ASSETS_BASE_URL=${DEFAULT_ANDROID_DOWNLOAD_ASSETS_BASE_URL}，期望 ${expectedAssetsUrl}`,
            );
        }
    }

    for (const worker of plan.workerPlans) {
        for (const [varName, expectedValue] of Object.entries(worker.managedVars)) {
            const actualValue = worker.wranglerVars[varName];
            if (String(actualValue ?? '') !== String(expectedValue)) {
                drifts.push(
                    `${worker.wranglerRelativePath} vars.${varName}=${actualValue ?? '<missing>'}，期望 ${expectedValue}`,
                );
            }
        }
    }

    return {
        ok: drifts.length === 0,
        expectedOrigin,
        expectedCacheMaxAge,
        drifts,
    };
};

const replaceJsonStringProperty = (content, key, nextValue) => {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const pattern = new RegExp(`("${escapedKey}"\\s*:\\s*)"(?:\\\\.|[^"\\\\])*"`, 'u');
    if (!pattern.test(content)) {
        throw new Error(`未找到配置字段 "${key}"，无法自动同步`);
    }
    return content.replace(pattern, `$1${JSON.stringify(String(nextValue))}`);
};

export const syncRepoConfigFiles = ({
    rootDir = DEFAULT_ROOT_DIR,
    publicOrigin,
    redirectCacheMaxAgeSeconds,
    updatePublicOriginFile = false,
} = {}) => {
    const plan = resolveCloudflareSyncPlan({
        rootDir,
        env: {},
        cliOrigin: publicOrigin || '',
        cliCacheMaxAgeSeconds: redirectCacheMaxAgeSeconds !== undefined && redirectCacheMaxAgeSeconds !== ''
            ? String(redirectCacheMaxAgeSeconds)
            : '',
        workers: 'all',
    });
    const updatedFiles = [];

    if (updatePublicOriginFile) {
        const nextJson = `${JSON.stringify({
            publicOrigin: plan.publicOrigin,
            redirectCacheMaxAgeSeconds: plan.redirectCacheMaxAgeSeconds,
        }, null, 2)}\n`;
        const currentJson = readFileSync(plan.fileConfig.configPath, 'utf8');
        if (currentJson !== nextJson) {
            writeFileSync(plan.fileConfig.configPath, nextJson, 'utf8');
            updatedFiles.push(PUBLIC_ORIGIN_RELATIVE_PATH);
        }
    }

    for (const worker of plan.workerPlans) {
        const original = readFileSync(worker.wranglerPath, 'utf8');
        let nextContent = original;
        for (const [varName, expectedValue] of Object.entries(worker.managedVars)) {
            nextContent = replaceJsonStringProperty(nextContent, varName, expectedValue);
        }
        if (nextContent !== original) {
            writeFileSync(worker.wranglerPath, nextContent, 'utf8');
            updatedFiles.push(worker.wranglerRelativePath);
        }
    }

    return {
        publicOrigin: plan.publicOrigin,
        redirectCacheMaxAgeSeconds: plan.redirectCacheMaxAgeSeconds,
        updatedFiles,
    };
};

export const buildMergedUploadMetadata = ({
    workerPlan,
    existingSettings = {},
} = {}) => {
    const existingBindings = Array.isArray(existingSettings.bindings) ? existingSettings.bindings : [];
    const preservedTypes = new Set(['secret_text']);
    const plainTextByName = new Map();

    for (const binding of existingBindings) {
        if (!binding || typeof binding !== 'object') continue;
        if (binding.type === 'plain_text' && binding.name) {
            plainTextByName.set(binding.name, String(binding.text ?? ''));
        } else if (binding.type) {
            preservedTypes.add(binding.type);
        }
    }

    for (const [name, value] of Object.entries(workerPlan.desiredVars)) {
        plainTextByName.set(name, String(value));
    }

    const bindings = [...plainTextByName.entries()].map(([name, text]) => ({
        type: 'plain_text',
        name,
        text,
    }));

    const metadata = {
        main_module: workerPlan.moduleName,
        compatibility_date: workerPlan.compatibilityDate || existingSettings.compatibility_date,
        keep_bindings: [...preservedTypes],
        bindings,
    };

    if (Array.isArray(existingSettings.compatibility_flags) && existingSettings.compatibility_flags.length > 0) {
        metadata.compatibility_flags = existingSettings.compatibility_flags;
    }
    if (workerPlan.observability) {
        metadata.observability = workerPlan.observability;
    } else if (existingSettings.observability) {
        metadata.observability = existingSettings.observability;
    }

    return metadata;
};

export const buildWorkerUploadFormData = ({ workerPlan, scriptSource, metadata }) => {
    const formData = new FormData();
    formData.append(
        'metadata',
        new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
    );
    formData.append(
        workerPlan.moduleName,
        new Blob([scriptSource], { type: 'application/javascript+module' }),
        workerPlan.moduleName,
    );
    return formData;
};

export const resolveCloudflareAuthHeaders = (env = process.env) => {
    const token = String(env.CLOUDFLARE_API_TOKEN || '').trim();
    if (token) {
        return {
            mode: 'api-token',
            headers: { Authorization: `Bearer ${token}` },
        };
    }
    const email = String(env.CLOUDFLARE_AUTH_EMAIL || '').trim();
    const globalKey = String(env.CLOUDFLARE_GLOBAL_API_KEY || '').trim();
    if (email && globalKey) {
        return {
            mode: 'global-key',
            headers: {
                'X-Auth-Email': email,
                'X-Auth-Key': globalKey,
            },
        };
    }
    throw new Error(
        '缺少 Cloudflare 认证信息：请提供 CLOUDFLARE_API_TOKEN（推荐），或同时提供 CLOUDFLARE_AUTH_EMAIL + CLOUDFLARE_GLOBAL_API_KEY',
    );
};

export const parseDotEnvText = (text) => {
    const result = {};
    for (const rawLine of String(text).split(/\r?\n/u)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIndex = line.indexOf('=');
        if (eqIndex <= 0) continue;
        const key = line.slice(0, eqIndex).trim();
        let value = line.slice(eqIndex + 1).trim();
        if (
            (value.startsWith('"') && value.endsWith('"'))
            || (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }
        result[key] = value;
    }
    return result;
};

const fetchWithRetry = async (fetchImpl, url, options = {}, { retries = 3, delayMs = 2000 } = {}) => {
    let lastError;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
        try {
            return await fetchImpl(url, options);
        } catch (error) {
            lastError = error;
            if (attempt < retries) {
                await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
            }
        }
    }
    throw lastError;
};

const readCloudflareJson = async (response, label) => {
    const text = await response.text();
    let payload;
    try {
        payload = JSON.parse(text);
    } catch {
        throw new Error(`${label} 返回非 JSON（HTTP ${response.status}）: ${text.slice(0, 300)}`);
    }
    if (!response.ok || payload.success === false) {
        const errors = JSON.stringify(payload.errors || payload);
        throw new Error(`${label} 失败（HTTP ${response.status}）: ${errors}`);
    }
    return payload.result;
};

export const resolveCloudflareAccountId = async ({
    env = process.env,
    authHeaders,
    fetchImpl = fetch,
} = {}) => {
    const explicit = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    if (explicit) return explicit;

    const zoneId = String(env.CLOUDFLARE_ZONE_ID || '').trim();
    if (!zoneId) {
        throw new Error('缺少 CLOUDFLARE_ACCOUNT_ID 或 CLOUDFLARE_ZONE_ID');
    }

    const response = await fetchWithRetry(
        fetchImpl,
        `https://api.cloudflare.com/client/v4/zones/${zoneId}`,
        { method: 'GET', headers: authHeaders },
    );
    const zone = await readCloudflareJson(response, '查询 Cloudflare Zone');
    const accountId = String(zone?.account?.id || '').trim();
    if (!accountId) {
        throw new Error('无法从 Zone 响应解析 account.id');
    }
    return accountId;
};

export const deployWorkers = async ({
    plan,
    env = process.env,
    fetchImpl = fetch,
    verifyLive = true,
    verifyUrl = 'https://easyboardgame.top/',
    verifyAttempts = 6,
    verifyDelayMs = 3000,
} = {}) => {
    const { mode, headers: authHeaders } = resolveCloudflareAuthHeaders(env);
    const accountId = await resolveCloudflareAccountId({ env, authHeaders, fetchImpl });
    const deployed = [];

    for (const workerPlan of plan.workerPlans) {
        const settingsUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerPlan.scriptName}/settings`;
        const settingsResp = await fetchWithRetry(fetchImpl, settingsUrl, {
            method: 'GET',
            headers: authHeaders,
        });
        const existingSettings = await readCloudflareJson(
            settingsResp,
            `读取 ${workerPlan.scriptName} 现有设置`,
        );

        const metadata = buildMergedUploadMetadata({ workerPlan, existingSettings });
        const scriptSource = readFileSync(workerPlan.entryPath, 'utf8');
        const formData = buildWorkerUploadFormData({ workerPlan, scriptSource, metadata });

        const uploadUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerPlan.scriptName}`;
        const uploadResp = await fetchWithRetry(fetchImpl, uploadUrl, {
            method: 'PUT',
            headers: authHeaders,
            body: formData,
        });
        const result = await readCloudflareJson(uploadResp, `部署 ${workerPlan.scriptName}`);
        deployed.push({
            scriptName: workerPlan.scriptName,
            modifiedOn: result?.modified_on || '',
            etag: result?.etag || '',
            vars: workerPlan.desiredVars,
            keepBindings: metadata.keep_bindings,
        });
    }

    let verification = null;
    if (verifyLive && plan.workerPlans.some((item) => item.key === 'direct-ip-redirect')) {
        const expectedCacheControl = plan.redirectCacheMaxAgeSeconds === 0
            ? 'no-store'
            : `private, max-age=${plan.redirectCacheMaxAgeSeconds}`;
        const expectedLocation = `${plan.publicOrigin}/`;
        let lastMismatch = '';

        for (let attempt = 1; attempt <= verifyAttempts; attempt += 1) {
            const probeResp = await fetchWithRetry(fetchImpl, verifyUrl, {
                method: 'GET',
                redirect: 'manual',
            });
            const actualLocation = probeResp.headers.get('location') || '';
            const actualCacheControl = probeResp.headers.get('cache-control') || '';
            const actualRoute = probeResp.headers.get('x-boardgame-route') || '';

            if (
                probeResp.status === 302
                && actualLocation === expectedLocation
                && actualCacheControl === expectedCacheControl
                && actualRoute === 'direct-ip-redirect'
            ) {
                verification = {
                    url: verifyUrl,
                    status: probeResp.status,
                    location: actualLocation,
                    cacheControl: actualCacheControl,
                    route: actualRoute,
                    attempts: attempt,
                };
                break;
            }

            lastMismatch = `status=${probeResp.status} location=${actualLocation} (期望 ${expectedLocation}) `
                + `cache-control=${actualCacheControl} (期望 ${expectedCacheControl}) route=${actualRoute}`;
            if (attempt < verifyAttempts && verifyDelayMs > 0) {
                await new Promise((resolveDelay) => setTimeout(resolveDelay, verifyDelayMs));
            }
        }

        if (!verification) {
            throw new Error(`线上跳转验证在 ${verifyAttempts} 次重试后仍不匹配: ${lastMismatch}`);
        }
    }

    return {
        authMode: mode,
        accountId,
        deployed,
        verification,
    };
};

const readArgValue = (args, name, fallback = '') => {
    const prefix = `--${name}=`;
    const direct = args.find((arg) => arg.startsWith(prefix));
    if (direct) return direct.slice(prefix.length);
    const idx = args.indexOf(`--${name}`);
    if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
        return args[idx + 1];
    }
    return fallback;
};

const printHelp = () => {
    console.log(`
Cloudflare Workers 统一真相源校验、同步与部署脚本

用法:
  node scripts/deploy/sync-cloudflare-workers.mjs [模式] [选项]

模式（默认 --check）:
  --check                   校验 infra/public-origin.json、构建默认值与所有 wrangler.jsonc 一致
  --sync-files              把真相源同步写入各 wrangler.jsonc（传 --origin / --cache-max-age 时同时更新 infra/public-origin.json）
  --dry-run                 打印最终解析的部署计划，不发起网络请求
  --deploy                  发布到 Cloudflare Workers（保留既有 secret_text 等 bindings，不改路由）并回查线上响应

选项:
  --workers <list>          指定 Worker：direct-ip-redirect | asset-router | all（默认 all）
  --origin <url>            覆盖目标公开源站（默认读 VITE_BACKEND_URL，其次 infra/public-origin.json）
  --cache-max-age <sec>     覆盖跳转缓存秒数（默认读 REDIRECT_CACHE_MAX_AGE_SECONDS，其次 infra/public-origin.json；0 表示 no-store）
  --env-file <path>         可选：从指定 .env 文件补充未设置的环境变量
  --skip-verify             --deploy 后跳过线上 HTTP 探活验证
`.trim());
};

const main = async () => {
    const args = process.argv.slice(2);
    if (args.includes('--help') || args.includes('-h')) {
        printHelp();
        return;
    }

    const envFilePath = readArgValue(args, 'env-file', '');
    const mergedEnv = { ...process.env };
    if (envFilePath) {
        const parsedDotEnv = parseDotEnvText(readFileSync(resolve(DEFAULT_ROOT_DIR, envFilePath), 'utf8'));
        for (const [key, value] of Object.entries(parsedDotEnv)) {
            if (!mergedEnv[key]) mergedEnv[key] = value;
        }
    }

    const workers = readArgValue(args, 'workers', 'all');
    const cliOrigin = readArgValue(args, 'origin', '');
    const cliCacheMaxAgeSeconds = readArgValue(args, 'cache-max-age', '');

    if (args.includes('--sync-files')) {
        const result = syncRepoConfigFiles({
            rootDir: DEFAULT_ROOT_DIR,
            publicOrigin: cliOrigin,
            redirectCacheMaxAgeSeconds: cliCacheMaxAgeSeconds,
            updatePublicOriginFile: Boolean(cliOrigin || cliCacheMaxAgeSeconds !== ''),
        });
        console.log(
            `[cf-workers] 已同步配置: publicOrigin=${result.publicOrigin}, `
            + `redirectCacheMaxAgeSeconds=${result.redirectCacheMaxAgeSeconds}, `
            + `updated=${result.updatedFiles.length ? result.updatedFiles.join(', ') : '(无变更)'}`,
        );
        return;
    }

    if (args.includes('--dry-run')) {
        const plan = resolveCloudflareSyncPlan({
            rootDir: DEFAULT_ROOT_DIR,
            env: mergedEnv,
            cliOrigin,
            cliCacheMaxAgeSeconds,
            workers,
        });
        console.log(JSON.stringify({
            publicOrigin: plan.publicOrigin,
            redirectCacheMaxAgeSeconds: plan.redirectCacheMaxAgeSeconds,
            workers: plan.workerPlans.map((item) => ({
                key: item.key,
                scriptName: item.scriptName,
                entry: item.entryRelativePath,
                desiredVars: item.desiredVars,
            })),
        }, null, 2));
        return;
    }

    if (args.includes('--deploy')) {
        const plan = resolveCloudflareSyncPlan({
            rootDir: DEFAULT_ROOT_DIR,
            env: mergedEnv,
            cliOrigin,
            cliCacheMaxAgeSeconds,
            workers,
        });
        const report = await deployWorkers({
            plan,
            env: mergedEnv,
            verifyLive: !args.includes('--skip-verify'),
        });
        console.log(JSON.stringify(report, null, 2));
        return;
    }

    const checkResult = checkConfigConsistency({ rootDir: DEFAULT_ROOT_DIR });
    if (!checkResult.ok) {
        console.error('[cf-workers] 检测到公开源站配置漂移：');
        for (const drift of checkResult.drifts) {
            console.error(`  - ${drift}`);
        }
        process.exit(1);
    }
    console.log(
        `[cf-workers] 校验通过: publicOrigin=${checkResult.expectedOrigin}, `
        + `redirectCacheMaxAgeSeconds=${checkResult.expectedCacheMaxAge}`,
    );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error) => {
        console.error(`[cf-workers] ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    });
}
