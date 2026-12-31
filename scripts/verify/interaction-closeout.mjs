import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// Drift check for audit-evidence-template §2.1. Include domain changes even without JSX.
export function discoverChanges(game, base) {
  if (!/^[a-z0-9_-]+$/i.test(game) || !/^[a-f0-9]{40}$/.test(base)) throw Error('需要游戏标识与完整基线提交号');
  const git = (...args) => execFileSync('git', args, {encoding:'utf8', maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
  const roots = ['src/games/'+game, 'src/engine', 'src/components/game', 'public/locales/*/game-'+game+'.json'];
  git('cat-file','-e',base+':src/games/'+game);
  const tracked = git('diff','--name-only','-z',base,'--',...roots);
  const added = git('ls-files','-oz','--exclude-standard','--',...roots);
  const changes = {};
  for (const f of new Set((tracked+added).split('\0').filter(Boolean))) {
    if (/(__tests__\/|\.(test|spec)\.)/.test(f)) continue;
    const data = statSync(f,{throwIfNoEntry:false}) ? readFileSync(f) : null;
    changes[f] = data ? createHash('sha256').update(data).digest('hex') : 'deleted';
  }
  return changes;
}

// Show the changed controls next to a stale fingerprint. Removed controls matter too.
export function changedControls(diff) {
  const controls = new Set();
  for (const line of diff.split('\n')) {
    if (!/^[+-](?![+-])/.test(line)) continue;
    for (const match of line.matchAll(/\b(?:data-testid|aria-label|on(?:Click|PointerUp|PointerDown|Change|KeyDown|Submit)|dispatch|case)\b(?:\s*[(=]?\s*[{]?\s*['"`]?)[\w.:-]+/g))
      controls.add(line[0] + match[0]);
  }
  return [...controls];
}

export function checkFinalInteractions(file, entries) {
  const scope = JSON.parse(readFileSync(file.replace(/\.md$/,'.interactions.json'),'utf8'));
  const changes = discoverChanges(scope.game, scope.base);
  const errors = compareEvidence(scope, entries, changes);
  for (const f of Object.keys(changes)) {
    if (changes[f] === scope.sources[f] || changes[f] === 'deleted') continue;
    const diff = execFileSync('git',['diff','--no-color','-U0',scope.base,'--',f],{encoding:'utf8',maxBuffer:32*1024*1024});
    const controls = changedControls(diff || readFileSync(f,'utf8').replace(/^/gm,'+'));
    if (controls.length) errors.push(f+' 请核对交互入口 '+controls.join('、'));
  }
  return errors;
}

export function compareEvidence(scope, entries, changes) {
  const errors = [];
  const used = new Map();
  for (const f of new Set([...Object.keys(changes), ...Object.keys(scope.sources)])) {
    if (changes[f] !== scope.sources[f]) errors.push('交互候选变更，复核并更新范围与证据 '+f);
  }
  const names = new Set();
  if (!Array.isArray(scope.required) || !scope.required.length || new Set(scope.required).size !== scope.required.length)
    throw Error('必须提供独立、无重复的交互清单');
  if (!Array.isArray(scope.views) || !scope.views.length || new Set(scope.views).size !== scope.views.length || scope.views.some(v => !v.trim())) throw Error('未指定验收端');
  for (const [name,,assertion,,viewer,status,rest] of entries) {
    if (names.has(name)) errors.push(name+' 重复记录');
    names.add(name);
    if (status === 'current-scope-gap') { errors.push(name+' 未验收 '+rest); continue; }
    if (status === 'not-applicable' && (!rest || /^无|^[-—]$/.test(rest) || scope.required.includes(name))) errors.push(name+' 不可豁免');
    const links = [...(viewer||'').matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)];
    if (!links.length || !assertion) errors.push(name+' 无直接证据');
    for (const label of scope.views ?? []) if (!links.some(m=>m[1]===label)) errors.push(name+' 缺少 '+label);
    for (const [,label,url] of links) {
      try {
        const f = realpathSync.native(url.startsWith('file:') ? fileURLToPath(url) : url);
        if (used.has(f) && /\.(png|webp|jpe?g)$/i.test(f)) errors.push(name+' 与 '+used.get(f)+' 重复引用同一附件，请指定独立截图或带时间点的录屏');
        used.set(f,name);
        if (!/\.(png|webp|jpe?g|webm|mp4|zip|json)$/i.test(f)) throw Error();
        const stat = statSync(f);
        if (!stat.isFile() || !stat.size) throw Error();
      } catch { errors.push(name+' '+label+' 证据不可读 '+url); }
    }
  }
  for (const name of scope.required) if (!names.has(name)) errors.push('缺少交互 '+name);
  return errors;
}
