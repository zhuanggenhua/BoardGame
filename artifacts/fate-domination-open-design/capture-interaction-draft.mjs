import { chromium } from '@playwright/test';
import http from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync, rmSync, copyFileSync } from 'node:fs';
import path from 'node:path';

const artifactDir = path.resolve('artifacts/fate-domination-open-design');
const manifest = JSON.parse(readFileSync(path.join(artifactDir, 'open-design-artifact.manifest.json'), 'utf8'));
const title = String(manifest.title || '');
const currentArtifact = String(manifest.metadata?.currentArtifact || '');
const userVisibleIdentity = String(manifest.metadata?.userVisibleIdentity || '');

if (userVisibleIdentity !== 'current-working' || !currentArtifact || /第.+稿/.test(title)) {
  throw new Error(`Invalid current working draft manifest identity: title=${title}, identity=${userVisibleIdentity}`);
}

const outDir = path.resolve('test-results/evidence-screenshots/fate-domination/open-design-current');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? currentArtifact : urlPath.replace(/^\/+/, '');
  const full = path.resolve(artifactDir, rel);
  if (!full.startsWith(artifactDir) || !existsSync(full) || statSync(full).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(readFileSync(full));
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

const STATES = [
  ['riding-select', '01-骑乘触发后选牌与单按钮确认.png'],
  ['riding-after', '02-骑乘确认后回到行动继续用急行.png'],
  ['army-choice', '03-王之军势属性分配选择面板.png'],
  ['army-active', '04-王之军势激活五张临时基础攻击.png'],
  ['lancelot-copy-select', '05-无穷的武练直选战场复制源.png'],
  ['lancelot-copy-active', '06-无穷的武练复制己方威力加三代理态.png'],
  ['lancelot-glory-select', '07-不为一己之荣光令咒复制已展示牌.png'],
  ['waver-investigate', '08-韦伯调查手牌与言峰绮礼双形态核查.png'],
];

const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  const results = [];
  for (const [state, filename] of STATES) {
    pageErrors.length = 0;
    await page.goto(`http://127.0.0.1:${port}/${currentArtifact}?clean=1&state=${state}`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    if (pageErrors.length) throw new Error(`PageError in ${state}: ${pageErrors.join(' | ')}`);
    const check = await page.evaluate(() => ({
      title: document.title,
      w: document.documentElement.scrollWidth,
      h: document.documentElement.scrollHeight,
      broken: [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src),
      imgs: document.images.length,
    }));
    if (check.title !== title) throw new Error(`Title mismatch: ${check.title} !== ${title}`);
    if (check.broken.length) throw new Error(`Broken images in ${state}: ${check.broken.join(', ')}`);
    if (check.w !== 1600 || check.h !== 900) throw new Error(`Viewport overflow in ${state}: ${check.w}x${check.h}`);
    const outPath = path.join(outDir, filename);
    await page.screenshot({ path: outPath });
    results.push({ state, filename, imgs: check.imgs });
  }
  copyFileSync(path.join(outDir, STATES[0][1]), path.join(artifactDir, manifest.metadata.currentExport));
  console.log('EXPORTED_OK', JSON.stringify(results));
} finally {
  await browser.close();
  server.close();
}
