import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync, rmSync, copyFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { validateRequestedSourceReview } from '../../scripts/verify/source-review-contract.mjs';
import { publishStaticViewer, parsePublishArgs } from '../../scripts/verify/publish-static-viewer.mjs';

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
  ['riding-select', '01-骑乘触发后选牌与单按钮确认.png', '手牌高亮可选与扣费，右下只留唯一确认与取消'],
  ['riding-after', '02-骑乘确认后回到行动继续用急行.png', '追加牌落位已打出区，急行亮起且恢复结束行动'],
  ['army-choice', '03-王之军势属性分配选择面板.png', '展示追击与翻弄卡面、数量步进器与激活确认'],
  ['army-active', '04-王之军势激活五张临时基础攻击.png', '已打出区展开五张临时基础攻击，合计威力加十'],
  ['lancelot-copy-select', '05-无穷的武练直选战场复制源.png', '同场亮起己方与公开对手合法攻击牌支持直选'],
  ['lancelot-copy-active', '06-无穷的武练复制己方威力加三代理态.png', '原卡位投影目标卡面并标复制加三，威力累加'],
  ['lancelot-glory-select', '07-不为一己之荣光令咒复制已展示牌.png', '亮起令咒减费与已展示候选牌并标减费后魔耗'],
  ['waver-investigate', '08-韦伯调查手牌与言峰绮礼双形态核查.png', '调查弹窗点选手牌放回牌库顶，右上看监督者'],
];

const argv = process.argv.slice(2);
const shouldPublish = argv.includes('--publish');
const publishOptions = parsePublishArgs([
  '--dir', outDir,
  '--slug', 'fate-domination-ui-draft',
  '--source-review',
  ...argv.filter((arg) => arg !== '--publish'),
]);

const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  const results = [];
  const manifestMedia = [];
  for (const [state, filename, description] of STATES) {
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
    const sha256 = createHash('sha256').update(readFileSync(outPath)).digest('hex');
    manifestMedia.push({ file: outPath, source: outPath, sha256, description });
    results.push({ state, filename, imgs: check.imgs });
  }
  const manifestPath = path.join(outDir, 'source-review-manifest.json');
  writeFileSync(manifestPath, JSON.stringify({
    purpose: 'user-requested-source-review',
    userRequest: 'Fate 支配开放设计当前工作稿交互状态查看',
    productAcceptance: 'not-claimed',
    media: manifestMedia,
  }, null, 2));
  validateRequestedSourceReview({ manifestPath, imagePaths: manifestMedia.map((item) => item.file) });
  copyFileSync(path.join(outDir, STATES[0][1]), path.join(artifactDir, manifest.metadata.currentExport));
  console.log('EXPORTED_OK', JSON.stringify(results));
} finally {
  await browser.close();
  server.close();
}

if (shouldPublish) {
  const published = await publishStaticViewer(publishOptions);
  console.log(`VIEWER_URL=${published.viewerUrl}`);
  if (!published.dryRun) {
    console.log(`VERIFIED_MEDIA=${published.verification.verifiedMediaCount}`);
    console.log(`VERIFIED_SHA256=${published.verification.verifiedMediaSha256}`);
  }
} else {
  const reg = spawnSync(
    process.execPath,
    ['scripts/verify/open-verified-image.mjs', '--dir', outDir, '--source-review', '--no-open'],
    { encoding: 'utf8', stdio: 'pipe', windowsHide: true },
  );
  if (reg.status !== 0) {
    throw new Error(reg.stderr?.trim() || reg.stdout?.trim() || 'open-verified-image 失败');
  }
  process.stdout.write(reg.stdout);
}
