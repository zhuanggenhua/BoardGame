#!/usr/bin/env node

import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const rawArgs = process.argv.slice(2);

const helpText = `
将生产镜像输送到服务器，并可选触发本地镜像部署

用法:
  node scripts/deploy/stream-images-to-server.mjs [选项]

选项:
  --tag <tag>                目标镜像 tag，默认 latest
  --host <user@host>         SSH 目标，默认 admin@8.148.71.102
  --remote-dir <path>        远端项目目录，默认 /home/admin/BoardGame
  --ssh-key-path <path>      SSH 私钥路径；默认读取 BOARDGAME_DEPLOY_SSH_KEY_PATH
  --known-hosts-path <path>  known_hosts 路径；默认读取 BOARDGAME_DEPLOY_SSH_KNOWN_HOSTS_PATH
  --deploy                   输送完成后，远端执行 update-local
  --deploy-command <command> 输送完成后执行指定远端部署命令
  --skip-watchdog-sync       不同步宿主 CPU watchdog 脚本
  --skip-local-pull          跳过本地 docker pull，要求本地已存在目标镜像
  --dry-run                  只打印命令，不真正执行
  --help                     显示帮助

说明:
  1. 本脚本在网络更好的机器或 CI 上执行。
  2. 它会在生产机按需启动仅监听 127.0.0.1:5000 的临时 registry:2（部署完即停，保留层缓存卷），
     通过 SSH 隧道原生 docker push 实现按层增量压缩传输（未变基础层与 node_modules 零传输），
     再由生产机从 127.0.0.1:5000 秒拉并打回目标镜像 tag。
  3. 若加 --deploy，会先同步并校验宿主机 CPU 采集脚本，再在远端执行:
     bash scripts/deploy/deploy-image.sh update-local <tag>
`.trim();

const readArgValue = (name, fallback = '') => {
  const prefix = `--${name}=`;
  const direct = rawArgs.find((arg) => arg.startsWith(prefix));
  if (direct) {
    return direct.slice(prefix.length);
  }
  const index = rawArgs.findIndex((arg) => arg === `--${name}`);
  if (index >= 0 && rawArgs[index + 1]) {
    return rawArgs[index + 1];
  }
  return fallback;
};

const hasFlag = (name) => rawArgs.includes(`--${name}`);

if (hasFlag('help') || rawArgs.includes('-h')) {
  console.log(helpText);
  process.exit(0);
}

const tag = readArgValue('tag', 'latest').trim();
const host = readArgValue('host', process.env.BOARDGAME_DEPLOY_SSH_TARGET || 'admin@8.148.71.102').trim();
const remoteDir = readArgValue('remote-dir', '/home/admin/BoardGame').trim();
const sshKeyPath = readArgValue('ssh-key-path', process.env.BOARDGAME_DEPLOY_SSH_KEY_PATH || '').trim();
const knownHostsPath = readArgValue('known-hosts-path', process.env.BOARDGAME_DEPLOY_SSH_KNOWN_HOSTS_PATH || '').trim();
const shouldDeploy = hasFlag('deploy');
const deployCommandOverride = readArgValue('deploy-command', '').trim();
const skipWatchdogSync = hasFlag('skip-watchdog-sync');
const skipLocalPull = hasFlag('skip-local-pull');
const dryRun = hasFlag('dry-run');

if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(tag)) {
  throw new Error(`无效 tag: ${tag || '<empty>'}`);
}

if (!host) {
  throw new Error('缺少 --host');
}

if (!remoteDir) {
  throw new Error('缺少 --remote-dir');
}

const gameRef = `ghcr.io/zhuanggenhua/boardgame-game:${tag}`;
const webRef = `ghcr.io/zhuanggenhua/boardgame-web:${tag}`;
const imageMappings = [
  { repoName: 'boardgame-game', targetRef: gameRef },
  { repoName: 'boardgame-web', targetRef: webRef },
];
const remoteRegistryContainer = 'boardgame-deploy-registry';
const remoteRegistryVolume = 'boardgame-deploy-registry-data';
const remoteRegistryPort = 5000;
const remoteDeployScriptTempPath = `/tmp/boardgame-deploy-image-${process.pid}.sh`;
const remoteDeployScriptStagedPath = path.posix.join(remoteDir, 'scripts', 'deploy', `.deploy-image-${process.pid}.sh`);
const remoteDeployCommand = deployCommandOverride
  || `cd ${shellQuote(remoteDir)} && BG_WEB_ASSETS_ALREADY_RETAINED=1 bash ${shellQuote(remoteDeployScriptStagedPath)} update-local ${shellQuote(tag)}`;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const localWatchdogScriptPath = path.join(scriptDir, 'watch-game-server-cpu.sh');
const localCpuProfileHelperPath = path.join(scriptDir, 'capture-node-cpu-profile.mjs');
const localWebAssetHelperPath = path.join(scriptDir, 'preserve-web-assets.mjs');
const localDeployScriptPath = path.join(scriptDir, 'deploy-image.sh');
const remoteWatchdogTempPath = `/tmp/boardgame-game-server-cpu-watch-${process.pid}.sh`;
const remoteCpuProfileHelperTempPath = `/tmp/boardgame-cpu-profile-${process.pid}.mjs`;
const remoteWebAssetHelperTempPath = `/tmp/boardgame-web-asset-retention-${process.pid}.mjs`;
const remoteWatchdogPath = path.posix.join(remoteDir, 'scripts', 'deploy', 'watch-game-server-cpu.sh');
const remoteCpuProfileHelperPath = path.posix.join(remoteDir, 'scripts', 'deploy', 'capture-node-cpu-profile.mjs');
const remoteWebAssetHelperPath = path.posix.join(remoteDir, 'scripts', 'deploy', 'preserve-web-assets.mjs');
const remoteWebAssetDestination = path.posix.join(remoteDir, 'runtime', 'retained-web-assets');
const remoteWatchdogInstallCommand = [
  'set -eu',
  `source=${shellQuote(remoteWatchdogTempPath)}`,
  `target=${shellQuote(remoteWatchdogPath)}`,
  'staged="${target}.new.$$"',
  'cleanup() { rm -f "$source" "$staged"; }',
  'trap cleanup EXIT',
  'bash -n "$source"',
  'install -m 755 "$source" "$staged"',
  'mv -f "$staged" "$target"',
].join('; ');
const remoteCpuProfileHelperInstallCommand = [
  'set -eu',
  `source=${shellQuote(remoteCpuProfileHelperTempPath)}`,
  `target=${shellQuote(remoteCpuProfileHelperPath)}`,
  'staged="${target}.new.$$"',
  'cleanup() { rm -f "$source" "$staged"; }',
  'trap cleanup EXIT',
  'node --check "$source"',
  'install -m 755 "$source" "$staged"',
  'mv -f "$staged" "$target"',
].join('; ');
const remoteWebAssetHelperInstallCommand = [
  'set -eu',
  `source=${shellQuote(remoteWebAssetHelperTempPath)}`,
  `target=${shellQuote(remoteWebAssetHelperPath)}`,
  'staged="${target}.new.$$"',
  'cleanup() { rm -f "$source" "$staged"; }',
  'trap cleanup EXIT',
  'node --check "$source"',
  'install -m 755 "$source" "$staged"',
  'mv -f "$staged" "$target"',
].join('; ');
const remotePreserveWebAssetsCommand = `node ${shellQuote(remoteWebAssetHelperPath)} --container boardgame-web --destination ${shellQuote(remoteWebAssetDestination)}`;
const remoteDeployScriptInstallCommand = [
  'set -eu',
  `source=${shellQuote(remoteDeployScriptTempPath)}`,
  `target=${shellQuote(remoteDeployScriptStagedPath)}`,
  'bash -n "$source"',
  'install -m 755 "$source" "$target"',
  'rm -f "$source"',
].join('; ');

const runCommand = (command, args, label) => new Promise((resolve, reject) => {
  console.log(`[stream-images] 执行 ${label}: ${command} ${args.join(' ')}`);
  const child = spawn(command, args, {
    stdio: 'inherit',
    env: process.env,
    windowsHide: true,
    shell: false,
  });
  child.on('error', reject);
  child.on('exit', (code) => {
    if (code === 0) {
      resolve();
      return;
    }
    reject(new Error(`${label} 失败，退出码: ${code ?? 'unknown'}`));
  });
});

const findFreeLocalPort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.unref();
  server.on('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    server.close((err) => {
      if (err) reject(err);
      else resolve(port);
    });
  });
});

const waitForLocalPortReady = async (port, tunnelProc, timeoutMs = 15_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (tunnelProc.exitCode !== null) {
      throw new Error(`SSH 增量传输隧道提前退出，退出码: ${tunnelProc.exitCode}`);
    }
    const connected = await new Promise((resolve) => {
      const socket = net.connect({ host: '127.0.0.1', port });
      socket.once('connect', () => {
        socket.end();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (connected) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`等待 SSH 增量传输隧道 127.0.0.1:${port} 就绪超时`);
};

const remoteStartRegistryCommand = [
  'set -eu',
  `name=${shellQuote(remoteRegistryContainer)}`,
  `vol=${shellQuote(remoteRegistryVolume)}`,
  `port=${remoteRegistryPort}`,
  'if docker container inspect "$name" >/dev/null 2>&1; then',
  '  docker start "$name" >/dev/null',
  'else',
  '  docker run -d --name "$name" -p "127.0.0.1:${port}:5000" -e REGISTRY_STORAGE_DELETE_ENABLED=true -v "${vol}:/var/lib/registry" registry:2 >/dev/null',
  'fi',
  'for i in $(seq 1 40); do',
  '  if curl -fsS "http://127.0.0.1:${port}/v2/" >/dev/null 2>&1; then exit 0; fi',
  '  sleep 0.25',
  'done',
  'echo "本地增量 registry 启动超时" >&2',
  'exit 1',
].join('\n');

const remoteStopRegistryCommand = [
  `name=${shellQuote(remoteRegistryContainer)}`,
  'docker exec "$name" bin/registry garbage-collect --delete-untagged /etc/docker/registry/config.yml >/dev/null 2>&1 || true',
  'docker stop "$name" >/dev/null 2>&1 || true',
].join('\n');

const pushIncrementalImagesViaRegistryTunnel = async () => {
  await runCommand('ssh', [...sshClientArgs, host, remoteStartRegistryCommand], '按需启动生产机本地增量 registry (127.0.0.1:5000)');

  let tunnelProc = null;
  const localTagsToCleanup = [];
  try {
    const localPort = await findFreeLocalPort();
    const tunnelArgs = [
      '-N',
      '-o', 'ExitOnForwardFailure=yes',
      ...sshClientArgs,
      '-L', `127.0.0.1:${localPort}:127.0.0.1:${remoteRegistryPort}`,
      host,
    ];
    console.log(`[stream-images] 建立 SSH 增量传输隧道: 127.0.0.1:${localPort} -> ${host} 127.0.0.1:${remoteRegistryPort}`);
    tunnelProc = spawn('ssh', tunnelArgs, {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: process.env,
      windowsHide: true,
      shell: false,
    });
    await waitForLocalPortReady(localPort, tunnelProc);

    for (const { repoName, targetRef } of imageMappings) {
      const localTunnelRef = `127.0.0.1:${localPort}/${repoName}:${tag}`;
      localTagsToCleanup.push(localTunnelRef);
      await runCommand('docker', ['tag', targetRef, localTunnelRef], `标记增量推送镜像 ${repoName}`);
      await runCommand('docker', ['push', localTunnelRef], `按层增量推送 ${repoName} 到生产机`);
    }

    const remotePullCommands = imageMappings.flatMap(({ repoName, targetRef }) => {
      const remoteLoopbackRef = `127.0.0.1:${remoteRegistryPort}/${repoName}:${tag}`;
      return [
        `docker pull ${shellQuote(remoteLoopbackRef)}`,
        `docker tag ${shellQuote(remoteLoopbackRef)} ${shellQuote(targetRef)}`,
        `docker rmi ${shellQuote(remoteLoopbackRef)} >/dev/null 2>&1 || true`,
      ];
    });
    await runCommand(
      'ssh',
      [...sshClientArgs, host, ['set -eu', ...remotePullCommands].join('\n')],
      '生产机从本地增量 registry 秒拉并标记目标镜像',
    );
  } finally {
    for (const localTunnelRef of localTagsToCleanup) {
      try {
        await runCommand('docker', ['rmi', localTunnelRef], `清理本地临时推送标签 ${localTunnelRef}`);
      } catch {
        // 忽略临时 tag 清理失败
      }
    }
    if (tunnelProc && tunnelProc.exitCode === null) {
      tunnelProc.kill();
    }
    try {
      await runCommand('ssh', [...sshClientArgs, host, remoteStopRegistryCommand], '回收旧层并停止生产机本地增量 registry');
    } catch (error) {
      console.warn(`[stream-images] 停止生产机本地增量 registry 失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
};

const uploadWatchdogToRemote = async () => {
  await runCommand(
    'scp',
    [...sshClientArgs, localWatchdogScriptPath, `${host}:${remoteWatchdogTempPath}`],
    '上传宿主 CPU 采集脚本',
  );
};

const uploadCpuProfileHelperToRemote = async () => {
  await runCommand(
    'scp',
    [...sshClientArgs, localCpuProfileHelperPath, `${host}:${remoteCpuProfileHelperTempPath}`],
    '上传容器内 Node CPU 采样工具',
  );
};

const installWatchdogOnRemote = async () => {
  await runCommand(
    'ssh',
    [...sshClientArgs, host, remoteWatchdogInstallCommand],
    '校验并原子安装宿主 CPU 采集脚本',
  );
};

const installCpuProfileHelperOnRemote = async () => {
  await runCommand(
    'ssh',
    [...sshClientArgs, host, remoteCpuProfileHelperInstallCommand],
    '校验并原子安装 Node CPU 采样工具',
  );
};

const cleanupRemoteWatchdog = async () => {
  try {
    await runCommand('ssh', [...sshClientArgs, host, `rm -f ${shellQuote(remoteWatchdogTempPath)}`], '清理服务器临时 CPU 采集脚本');
  } catch (error) {
    console.warn(`[stream-images] 清理服务器临时 CPU 采集脚本失败: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const cleanupRemoteCpuProfileHelper = async () => {
  try {
    await runCommand('ssh', [...sshClientArgs, host, `rm -f ${shellQuote(remoteCpuProfileHelperTempPath)}`], '清理服务器临时 CPU 采样工具');
  } catch (error) {
    console.warn(`[stream-images] 清理服务器临时 CPU 采样工具失败: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const ensureLocalImagesReady = async () => {
  if (!skipLocalPull) {
    await runCommand('docker', ['pull', gameRef], '本地拉取 game 镜像');
    await runCommand('docker', ['pull', webRef], '本地拉取 web 镜像');
  }

  await runCommand('docker', ['image', 'inspect', gameRef], '检查本地 game 镜像');
  await runCommand('docker', ['image', 'inspect', webRef], '检查本地 web 镜像');
};

function shellQuote(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

const sshClientArgs = [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=20',
  '-o', 'ServerAliveInterval=20',
  '-o', 'ServerAliveCountMax=3',
  '-o', 'StrictHostKeyChecking=yes',
];

if (sshKeyPath) {
  sshClientArgs.push('-o', 'IdentitiesOnly=yes', '-i', sshKeyPath);
}

if (knownHostsPath) {
  sshClientArgs.push('-o', `UserKnownHostsFile=${knownHostsPath}`);
}

const main = async () => {
  console.log('[stream-images] 目标镜像:');
  console.log(`  - game-server: ${gameRef}`);
  console.log(`  - web: ${webRef}`);
  console.log(`[stream-images] 目标服务器: ${host}`);
  console.log(`[stream-images] 远端目录: ${remoteDir}`);
  console.log(`[stream-images] 传输方式: SSH 隧道按层增量推送 (127.0.0.1 -> ${host} 127.0.0.1:${remoteRegistryPort} ${remoteRegistryContainer})`);
  if (shouldDeploy) {
    if (!deployCommandOverride) console.log(`[stream-images] 发布前准备当前版本部署脚本: ssh ${host} "${remoteDeployScriptInstallCommand}"`);
    console.log(`[stream-images] 发布前上传静态资源保留工具: scp ${localWebAssetHelperPath} ${host}:${remoteWebAssetHelperTempPath}`);
    console.log(`[stream-images] 发布前安装并保留旧版静态资源: ssh ${host} "${remoteWebAssetHelperInstallCommand}; ${remotePreserveWebAssetsCommand}"`);
    console.log(`[stream-images] 发布前上传宿主 CPU 采集脚本: scp ${localWatchdogScriptPath} ${host}:${remoteWatchdogTempPath}`);
    console.log(`[stream-images] 发布前校验并原子安装宿主 CPU 采集脚本: ssh ${host} "${remoteWatchdogInstallCommand}"`);
    console.log(`[stream-images] 发布前上传容器内 Node CPU 采样工具: scp ${localCpuProfileHelperPath} ${host}:${remoteCpuProfileHelperTempPath}`);
    console.log(`[stream-images] 发布前校验并原子安装 Node CPU 采样工具: ssh ${host} "${remoteCpuProfileHelperInstallCommand}"`);
    console.log(`[stream-images] 输送完成后远端 update-local 部署: ssh ${host} "${remoteDeployCommand}"`);
  }

  if (dryRun) {
    console.log('[stream-images] dry-run 模式，不实际执行');
    return;
  }

  await ensureLocalImagesReady();
  try {
    await pushIncrementalImagesViaRegistryTunnel();

    if (shouldDeploy) {
      if (!deployCommandOverride) {
        await runCommand('scp', [...sshClientArgs, localDeployScriptPath, `${host}:${remoteDeployScriptTempPath}`], '上传当前版本部署脚本');
        await runCommand('ssh', [...sshClientArgs, host, remoteDeployScriptInstallCommand], '校验并准备当前版本部署脚本');
      }
      await runCommand('scp', [...sshClientArgs, localWebAssetHelperPath, `${host}:${remoteWebAssetHelperTempPath}`], '上传静态资源保留工具');
      await runCommand('ssh', [...sshClientArgs, host, remoteWebAssetHelperInstallCommand], '校验并安装静态资源保留工具');
      await runCommand('ssh', [...sshClientArgs, host, remotePreserveWebAssetsCommand], '保留旧版静态资源');
      if (!skipWatchdogSync) {
        await uploadWatchdogToRemote();
        await installWatchdogOnRemote();
        await uploadCpuProfileHelperToRemote();
        await installCpuProfileHelperOnRemote();
      }
      await runCommand('ssh', [...sshClientArgs, host, remoteDeployCommand], '远端 update-local 部署');
    }
  } finally {
    if (shouldDeploy) {
      try { await runCommand('ssh', [...sshClientArgs, host, `rm -f ${shellQuote(remoteWebAssetHelperTempPath)}`], '清理临时静态资源保留工具'); }
      catch (error) { console.warn(`[stream-images] 清理临时静态资源保留工具失败: ${error instanceof Error ? error.message : String(error)}`); }
      if (!deployCommandOverride) {
        try { await runCommand('ssh', [...sshClientArgs, host, `rm -f ${shellQuote(remoteDeployScriptTempPath)} ${shellQuote(remoteDeployScriptStagedPath)}`], '清理临时部署脚本'); }
        catch (error) { console.warn(`[stream-images] 清理临时部署脚本失败: ${error instanceof Error ? error.message : String(error)}`); }
      }
    }
    if (shouldDeploy && !skipWatchdogSync) {
      await cleanupRemoteWatchdog();
      await cleanupRemoteCpuProfileHelper();
    }
  }
};

main().catch((error) => {
  console.error(`[stream-images] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
