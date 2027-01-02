import { pipeline } from 'node:stream/promises';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { extract } from 'tar';

// 推送检查以实际提交为准，避免共享工作区中其他未提交的改动污染结果。
const root = process.cwd();
const tempRoot = path.join(root, 'temp');
mkdirSync(tempRoot, { recursive: true });
const commits = process.argv.slice(2);
if (!commits.length || commits.some((commit) => !/^[0-9a-f]{40}$/i.test(commit))) {
  throw new Error('必须提供完整提交 SHA');
}

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} 失败，退出码 ${result.status ?? 1}`);
}

for (const commit of commits) {
  const snapshot = mkdtempSync(path.join(tempRoot, 'i18n-commit-'));
  try {
    console.log(`[i18n] 检查提交 ${commit}`);
    const producer = spawn('git', ['archive', '--format=tar', commit,
      'src', 'apps', 'public/locales', 'scripts/verify/i18n-check.ts',
      'scripts/verify/i18n-warning-baseline.json', 'package.json', 'tsconfig.json'], { cwd: root, stdio: ['ignore','pipe','inherit'], windowsHide: true });
    const closed = new Promise((resolve, reject) => {
      producer.once('error', reject);
      producer.once('close', resolve);
    });
    // 归档直接流入本次提交的独占快照。解包失败时先等 Git 关闭输出再清理快照。
    const [unpacked, git] = await Promise.allSettled([
      pipeline(producer.stdout, extract({ cwd: snapshot })), closed,
    ]);
    if (git.status === 'rejected') throw git.reason;
    if (unpacked.status === 'rejected') throw unpacked.reason;
    if (git.value !== 0) throw new Error('git archive 失败，退出码 ' + git.value);
    symlinkSync(path.join(root, 'node_modules'), path.join(snapshot, 'node_modules'), 'junction');
    run(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
      path.join(snapshot, 'scripts', 'verify', 'i18n-check.ts')], snapshot);
  } finally {
    const resolved = realpathSync(snapshot);
    if (path.dirname(resolved) !== realpathSync(tempRoot) || !path.basename(resolved).startsWith('i18n-commit-')) {
      throw new Error('临时快照路径无效，拒绝清理');
    }
    rmSync(resolved, { recursive: true });
  }
}
