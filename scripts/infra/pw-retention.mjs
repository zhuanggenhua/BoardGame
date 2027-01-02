import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createRequire } from 'node:module'
const capacityHost = 'D:/codex-home/tools/artifact_capacity.cjs'
const capacity = process.platform === 'win32' && fs.existsSync(capacityHost)
    ? createRequire(import.meta.url)(capacityHost) : null

const DAY = 86400000;
const session = /^e2e-\d{13}-[a-z0-9]{6}$/;
const disposable = /^(?:trace\.zip|(?:video|[a-f0-9]{32})\.webm|source-identity\.json|test-(?:failed|finished)-\d+\.(?:png|jpe?g)|error-context\.md|\.last-run\.json)$/;
const stamp = '.pw-retention-v1.json';

function ordinary(dir) {
    const stat = fs.lstatSync(dir);
    return stat.isDirectory() && !stat.isSymbolicLink() && fs.realpathSync.native(dir) === dir;
}

function fingerprint(file) {
    const s = fs.lstatSync(file);
    if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1) throw new Error('Not a private output');
    const fd = fs.openSync(file, 'r');
    try {
        const buf = Buffer.allocUnsafe(256 * 1024);
        const h = createHash('sha256');
        for (let n; (n = fs.readSync(fd, buf)) > 0;) h.update(buf.subarray(0, n));
        return [s.size, s.mtimeMs, h.digest('hex')];
    } finally { fs.closeSync(fd); }
}

// Enumerate the current tree again. Never accept a deletion path from a manifest.
const taskFile = /\.(?:png|webp|jpe?g|gif|mp4|webm|wav|json|jsonl|log|txt|csv|zip|html|md)$/i;

// Only the freshly allocated session owns automatic screenshots. Extra reports
// stay outside the receipt and must not strand the generated trace or recording.
function inventory(root, allowed = disposable, dirs) {
    const rows = [];
    function visit(dir) {
        if (!ordinary(dir)) throw new Error('Linked output');
        for (const name of fs.readdirSync(dir).sort()) {
            if (dir === root && name === stamp) continue;
            const file = path.join(dir, name);
            const s = fs.lstatSync(file);
            if (s.isDirectory() && !s.isSymbolicLink()) {
                dirs?.add(file);
                visit(file);
            }
            else if (s.isSymbolicLink() || !s.isFile() || s.nlink !== 1 ||
                /^(?:\.active|\.lock|\.git|\.keep)$|\.keep$/i.test(name)) throw new Error('Pinned or linked output');
            else if (/(?:^|[\\/_. -])(?:baseline|golden|reference|expected|fixture|input|current|基线|基准|对照|参考)(?:[\\/_. -]|$)/i.test(path.relative(root,file))) continue;
            else if (allowed.test(name) || (allowed === disposable && /\.(?:png|jpe?g|webp)$/i.test(name))) {
                rows.push([path.relative(root,file), ...fingerprint(file)]);
            }
            // Unowned names are never returned as deletion candidates.
        }
    }
    visit(root);
    return rows;
}

function canRelease(dir, rows, marker = path.join(dir, stamp)) {
    if (fs.existsSync('.git')) {
        const tracked = spawnSync('git', ['ls-files', '-z', '--', dir], { windowsHide: true });
        if (tracked.status !== 0 || tracked.stdout.length) return false;
    }
    const files = rows.map(([rel]) => path.join(dir, rel)).concat(marker);
    if (files.some(file => !ordinary(path.dirname(file)) || !(fs.lstatSync(file).mode & 0o200))) return false;
    if (process.platform !== 'win32') return true;
    // A normal Node read may succeed while the viewer still holds the video open.
    const check = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "$ErrorActionPreference='Stop'; [Console]::InputEncoding=[Text.Encoding]::UTF8; " +
        "foreach($f in ([Console]::In.ReadToEnd() | ConvertFrom-Json)) {" +
        "$handle=[IO.File]::Open($f,'Open','Read','None'); $handle.Dispose() }",
    ], {input: JSON.stringify(files), windowsHide: true, timeout: 30000});
    return check.status === 0;
}

// Consumer paths may be built from the session ID. Avoid a repository scan at
// startup when there are no expired receipts, and share it within one pass.
function liveSessions() {
    let ids;
    function scan(dir) {
        for (const item of fs.readdirSync(dir,{withFileTypes:true})) {
            if (item.isSymbolicLink()) continue;
            const file = path.join(dir,item.name);
            if (item.isDirectory()) {
                if (!['.git','node_modules','temp','.tmp','test-results','artifacts','dist','build','coverage',
                    'public','.next','.cache','vendor','android','ios'].includes(item.name)) scan(file);
            } else if (/\.(?:tsx?|jsx?|[mc]js|ps1|py|html|json|ya?ml)$/i.test(item.name)) {
                const contents = fs.readFileSync(file,'utf8');
                for (const match of contents.matchAll(/e2e-\d{13}-[a-z0-9]{6}/gi)) ids.add(match[0].toLowerCase());
            }
        }
    }
    return dir => {
        if (!ids) {
            ids = new Set();
            try { scan(process.cwd()); } catch (error) { ids = undefined; throw error; }
        }
        return ids.has(path.basename(dir).toLowerCase());
    };
}

function sweep(parent, now, allowed = disposable) {
    const hasLiveUse = liveSessions();
    let removed = 0, bytes = 0;
    for (const name of fs.readdirSync(parent)) {
        if (!session.test(name)) continue;
        const dir = path.join(parent, name);
        const marker = path.join(dir, stamp);
        try {
            // The producer may finish or discard an empty session during discovery.
            if (!fs.existsSync(marker) || !ordinary(dir)) continue;
            const st = fs.lstatSync(marker);
            if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 16 * 1024 * 1024) continue;
            const saved = JSON.parse(fs.readFileSync(marker, 'utf8'));
            if (saved.id !== name || !Number.isSafeInteger(saved.closed) ||
                saved.closed < Number(name.split('-')[1]) ||
                now - Math.max(st.mtimeMs, saved.closed) < (saved.success === true ? DAY : 7 * DAY)) continue;
            const rows = inventory(dir, allowed);
            // A previous sweep can be interrupted between two unlinks. Each surviving
            // artifact still needs its own original signature. Never accept additions.
            if (!Array.isArray(saved.rows)) continue;
            const expected = new Map(saved.rows.map(([rel,...sig]) => [rel,JSON.stringify(sig)]));
            if (expected.size !== saved.rows.length ||
                rows.some(([rel,...sig]) => expected.get(rel) !== JSON.stringify(sig))) continue;
            if (rows.length && hasLiveUse(dir)) continue;
            if (!canRelease(dir, rows)) continue;
            const dirs = new Set();
            if (JSON.stringify(inventory(dir, allowed, dirs)) !== JSON.stringify(rows)) continue;
            for (const [rel,...sig] of rows) {
                const file = path.join(dir, rel);
                const sub = path.dirname(file);
                if (!ordinary(sub) || fs.existsSync(path.join(dir, '.keep'))) break;
                if (JSON.stringify(fingerprint(file)) !== JSON.stringify(sig)) break;
                fs.unlinkSync(file);
                removed++;
                bytes += sig[0];
            }
            for (const d of [...dirs].sort((a,b) => b.length - a.length)) {
                if (ordinary(d) && !fs.readdirSync(d).length) fs.rmdirSync(d);
            }
            if (fs.existsSync(marker) && !fs.existsSync(path.join(dir,'.keep')) && !inventory(dir, allowed).length) {
                fs.unlinkSync(marker);
                if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
            }
        } catch (error) {
            if (error.code === 'ENOENT' && !fs.existsSync(dir)) continue;
            console.warn('[retention] Kept remaining artifacts:', name, error.message);
        }
    }
    return {removed, bytes};
}

function onClose(dir, allowed) {
    return (exitCode) => {
        try {
            if (!fs.existsSync(dir) || !ordinary(dir) || fs.existsSync(path.join(dir, '.keep'))) return;
            const rows = inventory(dir, allowed);
            if (!rows.length) return;
            const meta = { id: path.basename(dir), closed: Date.now(), success: exitCode === 0, rows };
            fs.writeFileSync(path.join(dir, stamp), JSON.stringify(meta), { flag: 'wx' });
        } catch (error) {
            console.warn('[retention] Keeping run:', dir, error.message);
        }
    };
}

// Only fresh, private workspaces. Never adopt arbitrary user-supplied paths.
export function startTaskArtifacts({ keep = false, ownerPid = process.pid } = {}) {
    const parent = path.resolve('test-results/task-artifacts');
    fs.mkdirSync(parent, { recursive: true });
    if (!ordinary(parent)) throw new Error('Unsafe task output directory: ' + parent);
    sweep(parent, Date.now(), taskFile);
    const dir = path.join(parent, 'e2e-' + Date.now() + '-' + randomBytes(3).toString('hex'));
    capacity?.('start', dir, ownerPid);
    fs.mkdirSync(dir);
    return { dir, finish(code) {
        if (keep || !fs.existsSync(dir) || !ordinary(dir) || !fs.readdirSync(dir).length) capacity?.('finish', dir);
        if (!fs.existsSync(dir) || !ordinary(dir)) return;
        if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
        else if (!keep) finishTaskArtifacts(dir, code);
    }};
}

export function finishTaskArtifacts(directory,code) {
    const dir=path.resolve(directory),parent=path.resolve('test-results/task-artifacts');
    if(path.dirname(dir)!==parent||!session.test(path.basename(dir))||!ordinary(dir))throw new Error('不是本项目独占任务目录');
    capacity?.('finish', dir);
    onClose(dir,taskFile)(code);
}

export function startRetention(env, generated) {
    const parent = path.resolve('test-results/playwright-artifacts');
    const id = env.PW_E2E_SESSION_ID;
    const dir = path.join(parent, id);
    try {
        if (!generated || !session.test(id) || env.PW_E2E_OUTPUT_DIR !== dir ||
            env.PW_KEEP_ARTIFACTS === 'true' ||
            env.PW_E2E_LIST_ONLY === 'true' || fs.existsSync(dir)) return;
        if (fs.existsSync(parent)) {
            if (!ordinary(parent)) return;
            sweep(parent, Date.now());
        }
        return onClose(dir, disposable);
    } catch (error) { console.warn('[retention] Skipped:', error.message); }
}

// 生成器必须提供本轮新建的独占目录，禁止按共享总目录差分认领。
const externalName = /^external-\d{13}-[a-f0-9]{6}\.json$/;
const outputType = /\.(?:png|jpe?g|webp|gif|mp4|webm|log|json|jsonl|xml|txt|csv)$/i;
const allowedOutputRoot = root => ['test-results','artifacts'].some(name=>root.startsWith(path.resolve(name)+path.sep));
const overlappingRoots = (a,b) => a===b || a.startsWith(b+path.sep) || b.startsWith(a+path.sep);

function outputRows(root) {
    const rows = [];
    if (!fs.existsSync(root)) return rows;
    function visit(dir) {
        if (!ordinary(dir) || ['.keep','.active','.lock','.git'].some(flag=>fs.existsSync(path.join(dir,flag)))) return;
        for (const item of fs.readdirSync(dir, {withFileTypes:true})) {
            if (['output-retention','playwright-artifacts','task-artifacts'].includes(item.name)) continue;
            const file = path.join(dir,item.name);
            if (item.isSymbolicLink()) continue;
            if (item.isDirectory()) visit(file);
            else if (outputType.test(item.name)) {
                const s=fs.lstatSync(file);
                if (s.isFile() && s.nlink===1 && s.mode&0o200) rows.push([path.relative(root,file),s.size,s.mtimeMs]);
            }
        }
    }
    visit(root);return rows;
}

function outputSafe(root,file) {
    for(let dir=path.dirname(file);;dir=path.dirname(dir)) {
        if(!ordinary(dir)||['.keep','.active','.lock'].some(flag=>fs.existsSync(path.join(dir,flag))))return false;
        if(dir===root)return true;
        if(!dir.startsWith(root+path.sep))return false;
    }
}

function documentedOutputs(root, names) {
    const tracked=spawnSync('git',['ls-files','-z','--','*.md','*.html'],{windowsHide:true});
    if (fs.existsSync('.git') && tracked.status!==0) throw new Error('无法检查正式文档引用');
    const sources=new Set(String(tracked.stdout||'').split('\0').filter(Boolean));
    for(const item of fs.readdirSync('.',{withFileTypes:true})) {
        if(item.isFile()&&/\.(md|html)$/i.test(item.name))sources.add(item.name);
    }
    function documents(dir) {
        if(!fs.existsSync(dir)||!ordinary(path.resolve(dir)))return;
        for(const item of fs.readdirSync(dir,{withFileTypes:true})) {
            if(item.isSymbolicLink())continue;
            const file=path.join(dir,item.name);
            if(item.isDirectory())documents(file);
            else if(/\.(md|html)$/i.test(item.name))sources.add(file);
        }
    }
    for(const dir of ['docs','evidence','.spec','test-results','artifacts'])documents(dir);
    const pinned=new Set();
    for (const file of sources) {
        if (!fs.existsSync(file) || fs.statSync(file).size>2*1024*1024) continue;
        const text=fs.readFileSync(file,'utf8').replaceAll('\\','/');
        const links=[...text.matchAll(/(?:src|href|poster)\s*=\s*["']([^"']+)["']|\]\(<?([^)>]+)>?\)/gi)]
            .map(match=>(match[1]||match[2]).split(' "',1)[0]);
        const resolved=new Set();
        for(const link of links) {
            try {
                const value=decodeURIComponent(link).split('#')[0].split('?')[0];
                if(/^(?:https?|data|blob):/.test(value))continue;
                resolved.add(path.resolve(path.dirname(file),value));resolved.add(path.resolve(value));
            }catch{ /* 无法解码的链接继续按原文路径核对。 */ }
        }
        for (const name of names) {
            const rel=path.relative(process.cwd(),path.join(root,name)).replaceAll('\\','/');
            if(resolved.has(path.join(root,name))||text.includes(rel)||text.includes(encodeURI(rel)))pinned.add(name);
        }
    }
    const byPath=new Map(names.map(name=>[path.join(root,name),name]));
    const pending=[...pinned],seen=new Set();
    const strings=function*(value) {
        if(typeof value==='string')yield value;
        else if(Array.isArray(value))for(const item of value)yield* strings(item);
        else if(value&&typeof value==='object')for(const item of Object.values(value))yield* strings(item);
    };
    while(pending.length) {
        const name=pending.pop();if(seen.has(name)||!name.toLowerCase().endsWith('.json'))continue;seen.add(name);
        try {
            const document=path.join(root,name);
            for(const value of strings(JSON.parse(fs.readFileSync(document,'utf8')))) {
                const decoded=decodeURIComponent(value);
                for(const candidate of [path.resolve(path.dirname(document),decoded),path.resolve(decoded)]) {
                    const target=byPath.get(candidate);
                    if(target&&!pinned.has(target)){pinned.add(target);pending.push(target);}
                }
            }
        }catch{ for(const value of names)pinned.add(value); }
    }
    return pinned;
}

export function sweepExistingOutputs() {
    const registry=path.resolve('test-results/output-retention');
    if(!fs.existsSync(registry))return;
    if(!ordinary(registry))throw new Error('链接形式的产物登记目录');
    const markers=fs.readdirSync(registry).filter(name=>externalName.test(name));
    const active=new Set();
    for(const name of markers){
        try {
            const rec=JSON.parse(fs.readFileSync(path.join(registry,name),'utf8'));
            if(rec.ownership==='exclusive-directory-v1' && rec.status==='active')active.add(path.resolve(rec.root));
        }catch(error){console.warn('[retention] 保留异常收据:',name,error.message);}
    }
    for(const name of markers){
        const marker=path.join(registry,name);
        try {
            const originalTime = fs.statSync(marker).mtime;
            const original = fs.readFileSync(marker,'utf8');
            const rec = JSON.parse(original);
            const originalCount = rec.rows?.length;
            if(rec.ownership!=='exclusive-directory-v1'||rec.status!=='closed'||typeof rec.success!=='boolean')continue;
            if([...active].some(root=>overlappingRoots(root,path.resolve(rec.root))))continue;
            if(Date.now()-Math.max(rec.closed,fs.statSync(marker).mtimeMs)<(rec.success?DAY:7*DAY))continue;
            const root=path.resolve(rec.root);
            if(!allowedOutputRoot(root)||!ordinary(root))continue;
            const available=new Map(outputRows(root).map(row=>[row[0],row]));
            const pinned=documentedOutputs(root,rec.rows.map(row=>row[0]));
            const eligible=rec.rows.filter(([rel,...signature])=>{
                if(!available.has(rel)||pinned.has(rel)||path.isAbsolute(rel)||rel.split(/[\\/]/).includes('..'))return false;
                return JSON.stringify(fingerprint(path.join(root,rel)))===JSON.stringify(signature);
            });
            if(eligible.length && canRelease(root,eligible,marker)) {
                for(const row of eligible){
                    const file=path.join(root,row[0]);
                    if(!outputSafe(root,file))break;
                    if(JSON.stringify(fingerprint(file))!==JSON.stringify(row.slice(1)))continue;
                    fs.unlinkSync(file);
                }
            }
            rec.rows=rec.rows.filter(([rel])=>fs.existsSync(path.join(root,rel)));
            if (!rec.rows.length) fs.unlinkSync(marker);
            else if (rec.rows.length !== originalCount) {
                const temporary = marker + '.' + randomBytes(6).toString('hex') + '.tmp';
                const updated = JSON.stringify(rec);
                fs.writeFileSync(temporary, updated, {flag:'wx'});
                fs.utimesSync(temporary, new Date(), originalTime);
                if (fs.readFileSync(marker,'utf8') === original) fs.renameSync(temporary, marker);
                else fs.unlinkSync(temporary);
            }
        } catch(error){console.warn('[retention] 保留既有输出:',name,error.message);}
    }
}

export function startExistingOutputs({roots=[],keep=false}={}) {
    if(!roots.length || roots.some((value,index)=>!allowedOutputRoot(path.resolve(value))||fs.existsSync(path.resolve(value))
        ||roots.slice(0,index).some(prior=>overlappingRoots(path.resolve(prior),path.resolve(value))))) {
        throw new Error('必须指定本轮尚未创建的独占输出目录');
    }
    if(keep){
        capacity?.('start',roots[0]);
        return {finish(){capacity?.('finish',roots[0]);}};
    }
    sweepExistingOutputs();
    const registry=path.resolve('test-results/output-retention');
    fs.mkdirSync(registry,{recursive:true});
    if(!ordinary(registry))throw new Error('链接形式的产物登记目录');
    for(const name of fs.readdirSync(registry).filter(name=>externalName.test(name))) {
        const rec=JSON.parse(fs.readFileSync(path.join(registry,name),'utf8'));
        if(rec.ownership==='exclusive-directory-v1'&&rec.status==='active'
            &&roots.some(root=>overlappingRoots(path.resolve(root),path.resolve(rec.root)))) {
            throw new Error('输出目录与活动任务重叠，必须使用独占目录');
        }
    }
    capacity?.('start',roots[0]);
    const records=roots.map(value=>{
        const root=path.resolve(value);
        const marker=path.join(registry,'external-'+Date.now()+'-'+randomBytes(3).toString('hex')+'.json');
        let ancestor=path.dirname(root);
        while(!fs.existsSync(ancestor))ancestor=path.dirname(ancestor);
        if(!ordinary(ancestor))throw new Error('链接形式的输出父目录');
        fs.mkdirSync(path.dirname(root),{recursive:true});
        fs.mkdirSync(root);
        fs.writeFileSync(marker,JSON.stringify({root,ownership:'exclusive-directory-v1',status:'active',pid:process.pid}),{flag:'wx'});
        return {root,marker};
    });
    return {finish(code){
        capacity?.('finish',roots[0]);
        for(const {root,marker} of records){
            const rows=outputRows(root).map(([rel])=>[rel,...fingerprint(path.join(root,rel))]);
            fs.writeFileSync(marker,JSON.stringify({root,ownership:'exclusive-directory-v1',status:'closed',closed:Date.now(),success:code===0,rows}));
        }
    }};
}

export function registerProcessOutputs(moduleUrl, options) {
    if(!process.argv[1]||path.resolve(process.argv[1])!==fileURLToPath(moduleUrl))return;
    const keep=process.env.PW_KEEP_ARTIFACTS==='true';
    const session=options?.roots ? startExistingOutputs({...options,keep}) : startTaskArtifacts({keep});
    process.once('exit',code=>session.finish(code));
    return session;
}

export function sweepRegisteredArtifacts() {
    const sessions = {};
    for(const [directory,allowed] of [['test-results/playwright-artifacts',disposable],['test-results/task-artifacts',taskFile]]) {
        const parent=path.resolve(directory);
        if(fs.existsSync(parent)&&ordinary(parent))sessions[directory] = sweep(parent,Date.now(),allowed);
    }
    sweepExistingOutputs();
    return sessions;
}
