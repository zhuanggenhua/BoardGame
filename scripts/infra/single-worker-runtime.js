import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DEV_SERVER_PORTS, E2E_SINGLE_WORKER_PORTS } from './e2e-port-config.js';
import { createDevRuntimeEnv } from './dev-port-runtime.js';
import { assertSafeE2EServerMode, resolveUseDevServers } from './e2e-mode-config.js';
import { isPortInUse, waitForPortsFree } from './port-allocator.js';
import { assertChildProcessSupport } from './assert-child-process-support.mjs';
import {
  registerExitGuard,
  spawnBundleRunner,
  spawnNodeScript,
  spawnTsLoaderEntry,
  spawnTsxEntry,
} from './e2e-server-launcher.js';
import { startRuntimeHeartbeat } from './e2e-runtime-registry.js';

function resolvePort(value, fallback) {
  const port = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(port) && port > 0 ? port : fallback;
}

function normalizeScopeSegment(scope) {
  const normalized = String(scope ?? 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return normalized || 'default';
}

function getScopedBundleRoot(runtimeScope) {
  return path.join('temp', 'dev-bundles', 'e2e-single', normalizeScopeSegment(runtimeScope));
}

function terminateService(child, killTree) {
  if (process.platform === 'win32' && killTree && child.pid) {
    return new Promise(resolve => {
      execFile('taskkill.exe', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true }, () => resolve());
    });
  }
  child.kill();
}

export function createRuntimeLogWriter(logFile, logger) {
  if (!logFile) {
    return {
      writeLine(message = '') {
        logger.log(message);
      },
      pipeChildOutput() {},
      close() {},
    };
  }

  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const stream = fs.createWriteStream(logFile, { flags: 'a' });
  let closed = false;
  const write = (chunk) => {
    if (closed || stream.destroyed || stream.writableEnded) return;
    stream.write(chunk);
  };

  return {
    writeLine(message = '') {
      write(`${message}\n`);
    },
    pipeChildOutput(child) {
      child.stdout?.on('data', chunk => {
        write(chunk);
      });
      child.stderr?.on('data', chunk => {
        write(chunk);
      });
    },
    close() {
      if (closed) return;
      closed = true;
      stream.end();
    },
  };
}

export function resolveSingleWorkerRuntimeContext(env = process.env, overrides = {}) {
  assertSafeE2EServerMode(env);
  const useDevServers = overrides.useDevServers ?? resolveUseDevServers(env);
  const bundleWatchEnabled = overrides.bundleWatchEnabled ?? env.PW_SERVER_WATCH === 'true';
  const selectedRuntime = overrides.selectedRuntime ?? (env.PW_SERVER_RUNTIME?.trim() || 'bundle');
  const useTsxRuntime = selectedRuntime === 'tsx';
  const useTsLoaderRuntime = selectedRuntime === 'ts-loader';
  const usePrebuiltRuntime = selectedRuntime === 'prebuilt';
  const defaultPorts = useDevServers ? DEV_SERVER_PORTS : E2E_SINGLE_WORKER_PORTS;
  const prebuiltBundleRoot = env.PW_PREBUILT_BUNDLE_ROOT ?? path.join('temp', 'dev-bundles', 'e2e-single');
  const runtimeScope = overrides.runtimeScope ?? env.PW_RUNTIME_SCOPE ?? 'default';
  const target = overrides.target ?? env.PW_TEST_TARGET ?? '';
  const targetLabel = overrides.targetLabel ?? env.PW_E2E_TARGET?.trim() ?? target;
  const requestedRuntimeMode = overrides.runtimeMode ?? env.PW_E2E_DAEMON?.trim() ?? '';
  const runtimeMode = requestedRuntimeMode === 'shared-single' || requestedRuntimeMode === 'isolated-single'
    ? requestedRuntimeMode
    : (useDevServers ? 'shared-dev' : 'shared-single-run');
  const runtimeMetadata = {
    sessionId: overrides.sessionId ?? env.PW_E2E_SESSION_ID?.trim() ?? '',
    entrypoint: overrides.entrypoint ?? env.PW_E2E_ENTRYPOINT?.trim() ?? '',
    commandSource: overrides.commandSource ?? env.PW_E2E_COMMAND_SOURCE?.trim() ?? '',
    targetLabel,
  };

  return {
    useDevServers,
    bundleWatchEnabled,
    selectedRuntime,
    useTsxRuntime,
    useTsLoaderRuntime,
    usePrebuiltRuntime,
    prebuiltBundleRoot,
    runtimeScope,
    runtimeMode,
    target,
    runtimeMetadata,
    ports: {
      frontend: resolvePort(env.PW_PORT ?? env.VITE_DEV_PORT, defaultPorts.frontend),
      gameServer: resolvePort(env.PW_GAME_SERVER_PORT ?? env.GAME_SERVER_PORT, defaultPorts.gameServer),
      apiServer: resolvePort(env.PW_API_SERVER_PORT ?? env.API_SERVER_PORT, defaultPorts.apiServer),
    },
  };
}

export async function startSingleWorkerRuntime(options = {}) {
  const env = options.env ?? process.env;
  const logger = options.logger ?? console;
  const logFile = options.logFile?.trim() || '';
  const childStdio = options.childStdio ?? (logFile ? ['ignore', 'pipe', 'pipe'] : 'inherit');
  const sourceRoot = options.sourceRoot ?? process.cwd();
  const sourceSnapshotLease = options.sourceSnapshotLease;
  const spawnOptions = { stdio: childStdio, cwd: sourceRoot };
  const context = resolveSingleWorkerRuntimeContext(env, {
    runtimeMode: options.runtimeMode,
    runtimeScope: options.runtimeScope,
    target: options.target,
    targetLabel: options.targetLabel,
    sessionId: options.sessionId,
    entrypoint: options.entrypoint,
    commandSource: options.commandSource,
  });
  const runtimeLog = createRuntimeLogWriter(logFile, logger);
  const {
    bundleWatchEnabled,
    ports,
    prebuiltBundleRoot,
    runtimeMetadata,
    runtimeMode,
    runtimeScope,
    selectedRuntime,
    target,
    usePrebuiltRuntime,
    useTsLoaderRuntime,
    useTsxRuntime,
  } = context;
  await assertChildProcessSupport('single worker E2E 启动', {
    probeEsbuild: !(usePrebuiltRuntime || useTsLoaderRuntime),
  });

  runtimeLog.writeLine('');
  runtimeLog.writeLine('🚀 启动单 worker E2E 服务...');
  runtimeLog.writeLine(`  前端: http://localhost:${ports.frontend}`);
  runtimeLog.writeLine(`  游戏服务: http://localhost:${ports.gameServer}`);
  runtimeLog.writeLine(`  API 服务: http://localhost:${ports.apiServer}`);
  runtimeLog.writeLine(`  服务运行时: ${selectedRuntime}`);
  if (logFile) {
    runtimeLog.writeLine(`  启动日志: ${logFile}`);
  }
  runtimeLog.writeLine('');

  const busyPorts = Object.entries(ports)
    .filter(([, port]) => isPortInUse(port))
    .map(([name, port]) => `${name}(${port})`);

  if (busyPorts.length > 0) {
    throw new Error(
      [
        `以下端口已被占用: ${busyPorts.join(', ')}`,
        'single-worker E2E 使用共享固定端口；在多 AI / 多 worktree 并行时，这通常意味着另一条测试正在运行。',
        '请优先改用隔离 worker / 分配端口，或在确认独占后再显式执行共享端口清理。',
      ].join('\n'),
    );
  }

  const prebuiltGameEntry = path.join(prebuiltBundleRoot, 'game', 'server.mjs');
  const prebuiltApiEntry = path.join(prebuiltBundleRoot, 'api', 'main.mjs');
  if (usePrebuiltRuntime && (!fs.existsSync(prebuiltGameEntry) || !fs.existsSync(prebuiltApiEntry))) {
    throw new Error(
      [
        'PW_SERVER_RUNTIME=prebuilt 需要预构建产物，但未找到以下文件：',
        `- ${prebuiltGameEntry}`,
        `- ${prebuiltApiEntry}`,
        '请先通过 dev-bundle-runner 生成，或切回 PW_SERVER_RUNTIME=tsx/ts-loader/bundle。',
      ].join('\n'),
    );
  }

  let scopedBundleRoot = path.resolve(sourceRoot, getScopedBundleRoot(runtimeScope));
  // 只有本次隔离运行自己生成的目录才随服务一起回收。共享和预构建产物有独立生命周期。
  let ownedBundleRoot;
  if (runtimeMode === 'isolated-single' && !(usePrebuiltRuntime || useTsxRuntime || useTsLoaderRuntime)) {
    const parent = path.dirname(path.resolve(scopedBundleRoot));
    fs.mkdirSync(parent, { recursive: true });
    const expected = path.join(fs.realpathSync.native(sourceRoot), 'temp', 'dev-bundles', 'e2e-single');
    if (fs.realpathSync.native(parent) !== expected) throw new Error('隔离 E2E 输出目录不能是链接。');
    ownedBundleRoot = fs.mkdtempSync(path.join(expected, path.basename(scopedBundleRoot) + '-'));
    scopedBundleRoot = ownedBundleRoot;
  }

  const runtimeEnv = createDevRuntimeEnv(ports, {
    ...env,
    E2E_PROXY_QUIET: 'true',
  });

  const managedServices = [];
  const killTree = Boolean(ownedBundleRoot || sourceSnapshotLease);
  const addService = (label, child) => {
    const closed = new Promise(resolve => child.once('close', resolve));
    managedServices.push({ label, child, closed });
    runtimeLog.pipeChildOutput(child);
  };
  const launchBackend = ({ label, entry, tsconfig, outfile, prebuilt, env: backendEnv }) => {
    if (useTsxRuntime) return spawnTsxEntry({ entry, tsconfig, env: backendEnv, spawnOptions });
    if (useTsLoaderRuntime) return spawnTsLoaderEntry({ entry, tsconfig, env: backendEnv, spawnOptions });
    if (usePrebuiltRuntime) return spawnNodeScript(prebuilt, backendEnv, [], spawnOptions);
    return spawnBundleRunner({
      label, entry, tsconfig, outfile: path.join(scopedBundleRoot, outfile),
      watch: bundleWatchEnabled, env: backendEnv, spawnOptions,
    });
  };

  try {
    sourceSnapshotLease?.arm();
    addService('前端服务', spawnNodeScript('scripts/infra/vite-with-logging.js', runtimeEnv, [
      '--host', '127.0.0.1',
      '--port', String(ports.frontend),
      '--configLoader', env.VITE_CONFIG_LOADER || 'native',
    ], spawnOptions));
    addService('游戏服务', launchBackend({
      label: 'e2e-game-single',
      entry: 'server.ts',
      tsconfig: 'tsconfig.server.json',
      outfile: 'game/server.mjs',
      prebuilt: prebuiltGameEntry,
      env: {
        ...runtimeEnv,
        NODE_ENV: 'test',
        USE_PERSISTENT_STORAGE: env.USE_PERSISTENT_STORAGE === 'true' ? 'true' : 'false',
      },
    }));
    addService('API 服务', launchBackend({
      label: 'e2e-api-single',
      entry: 'apps/api/src/main.ts',
      tsconfig: 'apps/api/tsconfig.json',
      outfile: 'api/main.mjs',
      prebuilt: prebuiltApiEntry,
      env: { ...runtimeEnv, NODE_ENV: 'test' },
    }));
    sourceSnapshotLease?.recordPids(
      managedServices.map(service => service.child.pid).filter(Number.isInteger), Object.values(ports),
    );
  } catch (error) {
    const stoppedServices = await Promise.allSettled(managedServices.map(async service => {
      service.child.on('error', () => {});
      await terminateService(service.child, killTree);
      await service.closed;
    }));
    if (sourceSnapshotLease && stoppedServices.every(result => result.status === 'fulfilled')
      && await waitForPortsFree(Object.values(ports), 2500)) sourceSnapshotLease.release();
    runtimeLog.close();
    throw error;
  }

  let stopped = false;
  let stopPromise;
  const servicesClosed = Promise.all(managedServices.map(service => service.closed));
  let rejectFailure;
  const failurePromise = new Promise((_, reject) => {
    rejectFailure = reject;
  });

  const stopHeartbeat = startRuntimeHeartbeat(runtimeScope, () => ({
    active: true,
    mode: runtimeMode,
    workers: 1,
    ports,
    target,
    targetLabel: runtimeMetadata.targetLabel,
    ownerPids: [process.pid],
    servicePids: managedServices.map(service => service.child.pid).filter(pid => Number.isInteger(pid) && pid > 0),
    serviceDetails: managedServices.map(service => ({
      label: service.label,
      pid: Number.isInteger(service.child.pid) && service.child.pid > 0 ? service.child.pid : null,
    })),
    bootstrapLogFiles: logFile ? [logFile] : [],
    sessionId: runtimeMetadata.sessionId,
    entrypoint: runtimeMetadata.entrypoint,
    commandSource: runtimeMetadata.commandSource,
  }));

  const stop = (reason = '') => {
    if (stopped) {
      return stopPromise;
    }
    stopped = true;
    stopHeartbeat();
    runtimeLog.writeLine('');
    runtimeLog.writeLine('🛑 停止单 worker E2E 服务...');
    if (reason) {
      runtimeLog.writeLine(`  原因: ${reason}`);
    }
    const terminating = managedServices.map(service => {
      runtimeLog.writeLine(`  - ${service.label} pid=${service.child.pid ?? 'unknown'}`);
      try {
        return terminateService(service.child, killTree);
      } catch {
        // ignore
      }
    });
    runtimeLog.close();
    stopPromise = Promise.all([servicesClosed, ...terminating]).then(async () => {
      if (!ownedBundleRoot && !sourceSnapshotLease) return;
      try {
        if (!await waitForPortsFree(Object.values(ports), 2500)) return;
        // Keep ownership until the private bundle has been removed. A concurrent
        // launch must never observe the previous owner's teardown.
        try {
          if (ownedBundleRoot && fs.existsSync(ownedBundleRoot) && fs.realpathSync.native(ownedBundleRoot) === ownedBundleRoot
              && !fs.existsSync(path.join(ownedBundleRoot, '.keep'))) {
            await fs.promises.rm(ownedBundleRoot, { recursive: true, maxRetries: 3 });
          }
        } finally {
          sourceSnapshotLease?.release();
        }
      } catch (error) {
        logger.warn('未能回收 E2E 运行目录 %s：%s', ownedBundleRoot ?? sourceRoot, error.message);
      }
    });
    return stopPromise;
  };

  for (const service of managedServices) {
    registerExitGuard(
      service.child,
      service.label,
      (detail) => {
        stop(detail);
        rejectFailure(new Error(detail));
      },
      { bootstrapLogFile: logFile },
    );
  }

  runtimeLog.writeLine('✅ 单 worker E2E 服务已启动');
  runtimeLog.writeLine('   按 Ctrl+C 停止所有服务');
  runtimeLog.writeLine('');

  return {
    context,
    ports,
    runtimeMode,
    runtimeScope,
    logFile,
    bundleRoot: scopedBundleRoot,
    managedServices,
    failurePromise,
    getServicePids() {
      return managedServices.map(service => service.child.pid).filter(pid => Number.isInteger(pid) && pid > 0);
    },
    stop,
  };
}
