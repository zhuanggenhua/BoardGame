import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startRetention, startTaskArtifacts, startExistingOutputs, sweepExistingOutputs } from './pw-retention.mjs';

test('保留HTML按自身目录解析相对路径和中文URL编码',()=>{
    const cwd=process.cwd(),clock=Date.now,base=clock();
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'html-reference-retention-'));
    try {
        process.chdir(fs.realpathSync.native(tmp));
        const root='artifacts/case';const run=startExistingOutputs({roots:[root]});
        fs.writeFileSync(path.join(root,'中文 图.png'),'image');
        fs.writeFileSync(path.join(root,'unused.png'),'temporary');
        fs.writeFileSync(path.join(root,'dependency.png'),'dependency');
        fs.writeFileSync(path.join(root,'result.json'),'{"image":"dependency.png"}');
        fs.mkdirSync(path.join(root,'nested'));
        fs.writeFileSync(path.join(root,'nested','index.html'),'<img src="../%E4%B8%AD%E6%96%87%20%E5%9B%BE.png"><a href="../result.json">采集</a>');
        run.finish(0);Date.now=()=>base+2*86400000;sweepExistingOutputs();
        assert.ok(fs.existsSync(path.join(root,'中文 图.png')));
        assert.ok(fs.existsSync(path.join(root,'dependency.png')));
        assert.ok(!fs.existsSync(path.join(root,'unused.png')));
        assert.ok(fs.existsSync(path.join(root,'nested','index.html')));
    } finally {Date.now=clock;process.chdir(cwd);fs.rmSync(tmp,{recursive:true});}
});

test('输出归属拒绝共享总目录，独占目录不认领并行产物', () => {
    const cwd = process.cwd(), clock = Date.now, base = clock();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'output-ownership-'));
    try {
        process.chdir(fs.realpathSync.native(tmp));
        for (const root of ['test-results', 'artifacts']) {
            assert.throws(() => startExistingOutputs({ roots: [root] }), /独占/);
        }
        const run = startExistingOutputs({ roots: ['artifacts/run-a'] });
        fs.mkdirSync('artifacts/run-a', { recursive: true });
        fs.writeFileSync('artifacts/run-a/frame.png', 'owned');
        fs.mkdirSync('artifacts/run-b', { recursive: true });
        fs.writeFileSync('artifacts/run-b/frame.png', 'parallel');
        assert.throws(() => startExistingOutputs({ roots: ['artifacts/run-a'] }), /独占/);
        assert.throws(() => startExistingOutputs({ roots: ['artifacts/run-a/nested'] }), /独占/);
        run.finish(0);
        Date.now = () => base + 2 * 86400000;
        sweepExistingOutputs();
        assert.ok(!fs.existsSync('artifacts/run-a/frame.png'));
        assert.ok(fs.existsSync('artifacts/run-b/frame.png'));
    } finally {
        Date.now = clock; process.chdir(cwd); fs.rmSync(tmp, { recursive: true });
    }
});

test('respect retention periods, ownership, pins and changes', () => {
    const cwd = process.cwd();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-ttl-'));
    const clock = Date.now;
    try {
        process.chdir(fs.realpathSync.native(tmp));
        const base = clock();
        let serial = 0;
        function start(overrides = {}, generated = true) {
            const id = 'e2e-' + base + '-' + String(++serial).padStart(6, '0');
            const dir = path.resolve('test-results/playwright-artifacts', id);
            const done = startRetention({ PW_E2E_SESSION_ID: id, PW_E2E_OUTPUT_DIR: dir, ...overrides }, generated);
            const file = path.join(dir, 'sample', 'trace.zip');
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, 'trace');
            return { done, file, dir };
        }
        const ok = start(), fail = start(), edited = start(), pin = start(), running = start();
        const video = start({ PW_RECORD_VIDEO: 'true' }), custom = start({}, false);
        const keep = start({ PW_KEEP_ARTIFACTS: 'true' }), linked = start();
        video.done(0);
        assert.equal(custom.done, undefined);
        assert.equal(keep.done, undefined);
        for (const item of [ok, edited, pin, linked]) item.done(0);
        fail.done(1);
        fs.writeFileSync(edited.file, 'other');
        fs.writeFileSync(path.join(pin.dir, '.keep'), '');
        fs.linkSync(linked.file, path.join(tmp, 'outside'));
        start();
        assert.ok(fs.existsSync(ok.file));
        Date.now = () => base + 2 * 86400000;
        start();
        assert.ok(!fs.existsSync(ok.dir));
        assert.ok(!fs.existsSync(video.dir));
        assert.ok(fs.existsSync(fail.file));
        Date.now = () => base + 8 * 86400000;
        start();
        assert.ok(!fs.existsSync(fail.dir));
        for (const row of [edited, pin, running, custom, linked, keep]) assert.ok(fs.existsSync(row.file));
    } finally {
        Date.now = clock;
        process.chdir(cwd);
        fs.rmSync(tmp, { recursive: true });
    }
});

test('活动子目录保护重叠的已结束输出根', () => {
    const cwd = process.cwd(), clock = Date.now, base = clock();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'overlapping-output-'));
    try {
        process.chdir(fs.realpathSync.native(tmp));
        const prior = startExistingOutputs({ roots: ['artifacts/parent'] });
        fs.writeFileSync('artifacts/parent/frame.png', 'prior');
        prior.finish(0);
        const active = startExistingOutputs({ roots: ['artifacts/parent/next'] });
        fs.writeFileSync('artifacts/parent/next/frame.png', 'active');
        Date.now = () => base + 2 * 86400000;
        sweepExistingOutputs();
        assert.ok(fs.existsSync('artifacts/parent/frame.png'));
        assert.ok(fs.existsSync('artifacts/parent/next/frame.png'));
        active.finish(0);
        sweepExistingOutputs();
        assert.ok(!fs.existsSync('artifacts/parent/frame.png'));
        assert.ok(fs.existsSync('artifacts/parent/next/frame.png'));
    } finally {
        Date.now = clock; process.chdir(cwd); fs.rmSync(tmp, { recursive: true });
    }
});

test('custom output: sweep finished work, protect active, linked, changed, pinned and source files', () => {
    const cwd = process.cwd(), clock = Date.now, base = clock();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'custom-ttl-'));
    try {
        process.chdir(fs.realpathSync.native(tmp));
        function create(name = 'capture.jpg', options) {
            const run = startTaskArtifacts(options);
            fs.mkdirSync(run.dir, {recursive:true});
            const file = path.join(run.dir, name);
            fs.writeFileSync(file, 'scene');
            return { ...run, file };
        }
        const ok = create(), active = create(), edited = create(), pinned = create(), failed = create('part.mp4');
        const source = create('draft.ts'), linked = create(), keep = create('用户录制.mp4', {keep:true});
        keep.finish(0);
        assert.ok(!fs.existsSync(path.join(keep.dir, '.pw-retention-v1.json')));
        for (const run of [ok, edited, pinned, linked]) run.finish(0);
        failed.finish(1);
        source.finish(0);
        fs.writeFileSync(edited.file, 'other');
        fs.writeFileSync(path.join(pinned.dir, '.keep'), '');
        fs.linkSync(linked.file, path.join(tmp, 'outside'));
        Date.now = () => base + 2 * 86400000;
        startTaskArtifacts();
        assert.ok(!fs.existsSync(ok.dir));
        assert.ok(fs.existsSync(failed.file));
        Date.now = () => base + 8 * 86400000;
        startTaskArtifacts();
        assert.ok(!fs.existsSync(failed.dir));
        for (const run of [active, edited, pinned, source, linked, keep]) assert.ok(fs.existsSync(run.file));
    } finally {
        Date.now = clock;
        process.chdir(cwd);
        fs.rmSync(tmp, {recursive:true});
    }
});

test('既有截图目录只回收本轮增量，并保护正式引用、修改、活动与保留标记', () => {
    const cwd=process.cwd(),clock=Date.now,base=clock();
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'existing-output-'));
    try {
        process.chdir(fs.realpathSync.native(tmp));
        const parent='test-results/evidence-screenshots';
        const root=path.join(parent,'case');
        fs.mkdirSync(parent,{recursive:true});
        fs.writeFileSync(path.join(parent,'input.png'),'input');
        const run=startExistingOutputs({roots:[root]});
        fs.writeFileSync(path.join(root,'source.ts'),'source');
        for(const name of ['expired','changed','pinned','documented'])fs.writeFileSync(path.join(root,name+'.png'),'frame');
        run.finish(0);
        fs.writeFileSync(path.join(root,'changed.png'),'changed');
        fs.writeFileSync('delivery.md',`![交付图](${root.replaceAll('\\','/')}/documented.png)`);
        fs.mkdirSync(path.join(root,'hold'));fs.writeFileSync(path.join(root,'hold/.keep'),'');
        const failure=startExistingOutputs({roots:['artifacts/failure']});
        fs.writeFileSync('artifacts/failure/failed.png','failure');failure.finish(1);
        const active=startExistingOutputs({roots:['test-results/active']});
        fs.mkdirSync('test-results/active',{recursive:true});fs.writeFileSync('test-results/active/frame.png','active');
        Date.now=()=>base+2*86400000;
        sweepExistingOutputs();
        assert.ok(!fs.existsSync(path.join(root,'expired.png')));
        assert.ok(fs.existsSync(path.join(parent,'input.png')));
        for(const name of ['source.ts','changed.png','documented.png'])assert.ok(fs.existsSync(path.join(root,name)));
        assert.ok(fs.existsSync('artifacts/failure/failed.png'));
        assert.ok(fs.existsSync('test-results/active/frame.png'));
        Date.now=()=>base+8*86400000;sweepExistingOutputs();
        assert.ok(!fs.existsSync('artifacts/failure/failed.png'));
        active.finish(1);
    } finally {
        Date.now=clock;process.chdir(cwd);fs.rmSync(tmp,{recursive:true});
    }
});

test('回收混合测试中登记的视频与截图，保留自定义文件、基线及未登记目录', () => {
    const cwd = process.cwd(), clock = Date.now, base = clock();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mixed-session-'));
    try {
        process.chdir(fs.realpathSync.native(tmp));
        const parent = path.resolve('test-results/playwright-artifacts');
        function run(id) {
            const dir = path.join(parent, id);
            const close = startRetention({PW_E2E_SESSION_ID:id, PW_E2E_OUTPUT_DIR:dir}, true);
            fs.mkdirSync(dir, {recursive:true});
            for (const name of ['source-identity.json', '自定义.png', 'baseline.png', 'work.ts', 'video.webm']) {
                fs.writeFileSync(path.join(dir,name), 'generated');
            }
            return {dir,close};
        }
        const closed = run('e2e-'+base+'-abcdef');
        const pending = run('e2e-'+base+'-abcd11');
        const partial = run('e2e-'+base+'-aaaa22');
        const edited = run('e2e-'+base+'-aaaa33');
        closed.close(0);
        partial.close(0);
        edited.close(0);
        fs.unlinkSync(path.join(partial.dir,'video.webm'));
        fs.unlinkSync(path.join(edited.dir,'video.webm'));
        fs.writeFileSync(path.join(edited.dir,'自定义.png'),'new user data');
        Date.now = () => base + 86410000;
        run('e2e-'+base+'-aaaa11');
        for (const name of ['source-identity.json', '自定义.png', 'video.webm']) {
            assert.ok(!fs.existsSync(path.join(closed.dir,name)));
            assert.ok(fs.existsSync(path.join(pending.dir,name)));
        }
        for (const name of ['work.ts','baseline.png']) assert.ok(fs.existsSync(path.join(closed.dir,name)));
        assert.ok(!fs.existsSync(path.join(partial.dir,'自定义.png')));
        assert.ok(fs.existsSync(path.join(partial.dir,'baseline.png')));
        assert.ok(fs.existsSync(path.join(edited.dir,'自定义.png')));
    } finally {
        Date.now = clock;
        process.chdir(cwd);
        fs.rmSync(tmp,{recursive:true});
    }
});
