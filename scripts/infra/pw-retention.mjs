import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const DAY = 86400000;
const session = /^e2e-\d{13}-[a-z0-9]{6}$/;
const disposable = /^(?:trace\.zip|video\.webm|test-(?:failed|finished)-\d+\.(?:png|jpe?g)|error-context\.md|\.last-run\.json)$/;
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
function inventory(root) {
    const rows = [];
    function visit(dir) {
        if (!ordinary(dir)) throw new Error('Linked output');
        for (const name of fs.readdirSync(dir).sort()) {
            if (dir === root && name === stamp) continue;
            const file = path.join(dir, name);
            const s = fs.lstatSync(file);
            if (s.isDirectory() && !s.isSymbolicLink()) visit(file);
            else if (disposable.test(name)) rows.push([path.relative(root, file), ...fingerprint(file)]);
            else throw new Error('Pinned or custom output');
        }
    }
    visit(root);
    return rows;
}

function sweep(parent, now) {
    for (const name of fs.readdirSync(parent)) {
        if (!session.test(name)) continue;
        const dir = path.join(parent, name);
        const marker = path.join(dir, stamp);
        try {
            if (!ordinary(dir) || !fs.existsSync(marker)) continue;
            const st = fs.lstatSync(marker);
            if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 1048576) continue;
            const saved = JSON.parse(fs.readFileSync(marker, 'utf8'));
            if (saved.id !== name || !Number.isSafeInteger(saved.closed) ||
                saved.closed < Number(name.split('-')[1]) ||
                now - Math.max(st.mtimeMs, saved.closed) < (saved.success === true ? DAY : 7 * DAY)) continue;
            const rows = inventory(dir);
            if (JSON.stringify(rows) !== JSON.stringify(saved.rows)) continue;
            const dirs = new Set();
            for (const [rel] of rows) {
                const file = path.join(dir, rel);
                const sub = path.dirname(file);
                if (!ordinary(sub) || fs.existsSync(path.join(dir, '.keep'))) break;
                fs.unlinkSync(file);
                for (let d = sub; d !== dir; d = path.dirname(d)) dirs.add(d);
            }
            for (const d of [...dirs].sort((a,b) => b.length - a.length)) {
                if (ordinary(d) && !fs.readdirSync(d).length) fs.rmdirSync(d);
            }
            if (fs.readdirSync(dir).length === 1 && fs.existsSync(marker)) {
                fs.unlinkSync(marker);
                fs.rmdirSync(dir);
            }
        } catch (error) {
            console.warn('[retention] Kept remaining artifacts:', name, error.message);
        }
    }
}

// Only freshly allocated runner-owned directories are eligible. Legacy runs, explicit
// session IDs, custom attachments, user recordings and interrupted jobs stay untouched.
export function startRetention(env, generated) {
    const parent = path.resolve('test-results/playwright-artifacts');
    const id = env.PW_E2E_SESSION_ID;
    const dir = path.join(parent, id);
    try {
        if (!generated || !session.test(id) || env.PW_E2E_OUTPUT_DIR !== dir ||
            env.PW_RECORD_VIDEO === 'true' || env.PW_KEEP_ARTIFACTS === 'true' ||
            env.PW_E2E_LIST_ONLY === 'true' || fs.existsSync(dir)) return;
        if (fs.existsSync(parent)) {
            if (!ordinary(parent)) return;
            sweep(parent, Date.now());
        }
        return (exitCode) => {
            try {
                if (!ordinary(parent) || !ordinary(dir)) return;
                const rows = inventory(dir);
                const meta = { id, closed: Date.now(), success: exitCode === 0, rows };
                fs.writeFileSync(path.join(dir, stamp), JSON.stringify(meta), { flag: 'wx' });
            } catch (error) {
                if (error.code !== 'ENOENT') console.warn('[retention] Keeping run:', id, error.message);
            }
        };
    } catch (error) { console.warn('[retention] Skipped:', error.message); }
}
