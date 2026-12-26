import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startRetention } from './pw-retention.mjs';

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
        assert.equal(video.done, undefined);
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
        assert.ok(fs.existsSync(fail.file));
        Date.now = () => base + 8 * 86400000;
        start();
        assert.ok(!fs.existsSync(fail.dir));
        for (const row of [edited, pin, running, video, custom, linked, keep]) assert.ok(fs.existsSync(row.file));
    } finally {
        Date.now = clock;
        process.chdir(cwd);
        fs.rmSync(tmp, { recursive: true });
    }
});
