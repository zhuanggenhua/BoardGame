import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..');
const sha256 = (filePath) => createHash('sha256').update(readFileSync(filePath)).digest('hex');

const resetDir = (dirPath) => {
  rmSync(dirPath, { recursive: true, force: true });
  mkdirSync(dirPath, { recursive: true });
};

// 1. 商业参考实证图库（独立目录）
const refsDir = path.join(PROJECT_ROOT, 'test-results', 'evidence-screenshots', 'fate-ui-references');
resetDir(refsDir);

const refItems = [
  {
    src: path.join(PROJECT_ROOT, 'temp', 'fate-ui-refs-20261201', 'dune-imperium-3.jpg'),
    destName: '01-商业参考-沙丘帝国-独立右下确认钮与顶栏状态.jpg',
    title: '沙丘帝国：独立右下确认钮与顶栏阶段状态',
    description: '桌面卡牌棋盘将确认按钮独立置底右侧，上方仅作状态显示且不遮挡棋盘轨迹',
    referenceUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1449850/ss_1f46ef63450ef2ee5d8c65cbeb017ddc7e0c4056.1920x1080.jpg',
  },
  {
    src: path.join(PROJECT_ROOT, 'temp', 'fate-ui-refs-20261201', 'gloomhaven-action-confirm.jpg'),
    destName: '02-商业参考-幽港迷城-回合推进钮不占提示文案.jpg',
    title: '幽港迷城：明确短标签动作按钮与轻量等高席位',
    description: '动作按钮只承接可点击短指令，场外引导另设轻量横幅并保持高对比席位高亮',
    referenceUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/780290/ss_2acbbddbdda962a3707ba0824167e2ccacd3592c.1920x1080.jpg',
  },
  {
    src: path.join(PROJECT_ROOT, 'temp', 'fate-ui-refs-20261201', 'slay-the-spire-card-play.jpg'),
    destName: '03-商业参考-杀戮尖塔-手牌底栏与右下结束回合.jpg',
    title: '杀戮尖塔：手牌最上层展开与右下角唯一回合钮',
    description: '底部核心手牌区全程最上层留白展开，右下仅保留唯一回合推进按钮',
    referenceUrl: 'https://store.steampowered.com/app/646570/Slay_the_Spire/',
  },
];

const buildManifestEntries = (targetDir, items) => items.map((item) => {
  const destPath = path.join(targetDir, item.destName);
  copyFileSync(item.src, destPath);
  const hash = sha256(item.src);
  return {
    file: item.destName,
    source: item.src,
    sha256: hash,
    title: item.title,
    description: item.description,
    ...(item.referenceUrl ? { referenceUrl: item.referenceUrl } : {}),
  };
});

writeFileSync(
  path.join(refsDir, 'source-review-manifest.json'),
  JSON.stringify({
    title: 'Fate/Domination UI 重构商业游戏参考实证',
    purpose: 'user-requested-source-review',
    userRequest: '呈现重构设计所对齐的商业卡牌与桌面棋盘游戏参考截图以核对约束',
    productAcceptance: 'not-claimed',
    media: buildManifestEntries(refsDir, refItems),
  }, null, 2),
  'utf8',
);

// 2. Stitch 全局重构方案图库（真实冬木市素材合成 + Stitch 概念原稿）
const candidatesDir = path.join(PROJECT_ROOT, 'test-results', 'evidence-screenshots', 'fate-ui-redesign-candidates');
resetDir(candidatesDir);

const stitchDir = import.meta.dirname;
const candidateItems = [
  {
    src: path.join(stitchDir, 'composite-scheme-a.png'),
    destName: '01-方案A-右下独立按钮.png',
    title: '方案 A：右下角独立主按钮（推荐基准）',
    description: '真实冬木市合成稿，主按钮独立右下角离开胜利轨，提示另行横幅分离显示',
  },
  {
    src: path.join(stitchDir, 'composite-scheme-b.png'),
    destName: '02-方案B-右侧指挥栏收口.png',
    title: '方案 B：右侧指挥栏收口按钮',
    description: '真实冬木市合成稿，主按钮嵌于右侧等高对手栏底部，释放底栏完整给手牌区',
  },
  {
    src: path.join(stitchDir, 'composite-scheme-c.png'),
    destName: '03-方案C-顶部一体指挥带.png',
    title: '方案 C：顶部一体指挥带',
    description: '真实冬木市合成稿，阶段指示、提示条与结束前哨阶段收口顶部单行零占右下角',
  },
  {
    src: path.join(stitchDir, 'composite-enemy-wait.png'),
    destName: '04-方案D-敌方回合等待态对照.png',
    title: '敌方回合态：等高卡片「行动中」高亮与零禁用按钮',
    description: '真实冬木市合成稿，对手卡片保持等高金边高亮行动中，敌方回合彻底移除灰按钮',
  },
  {
    src: path.join(stitchDir, 'variant-0-base.png'),
    destName: '05-Stitch概念-基准布局.png',
    title: 'Stitch 原始设计稿：基准桌面骨骼',
    description: 'Stitch 生成的黑曜石与金边桌面设计系统基准稿，用于对比整体 HUD 比例',
  },
  {
    src: path.join(stitchDir, 'variant-1-right-rail.png'),
    destName: '06-Stitch概念-右侧栏收口.png',
    title: 'Stitch 原始设计稿：右侧指挥栏收口变体',
    description: 'Stitch 生成的右侧指挥栏收口变体，主动作按钮固定停泊在参战席位下方',
  },
  {
    src: path.join(stitchDir, 'variant-2-top-command.png'),
    destName: '07-Stitch概念-顶部指挥带.png',
    title: 'Stitch 原始设计稿：顶部一体指挥带变体',
    description: 'Stitch 生成的顶部一体指挥带变体，顶部直接串联阶段提示与单行推进钮',
  },
  {
    src: path.join(stitchDir, 'variant-3-opponent-wait.png'),
    destName: '08-Stitch概念-敌方等待态.png',
    title: 'Stitch 原始设计稿：敌方回合等待态变体',
    description: 'Stitch 生成的敌方回合等待态变体，高亮行动席位并隐藏操作按钮避免灰钮遮挡',
  },
];

writeFileSync(
  path.join(candidatesDir, 'source-review-manifest.json'),
  JSON.stringify({
    title: 'Fate/Domination Stitch 全局 UI 重构候选方案（1920x1080）',
    purpose: 'user-requested-source-review',
    userRequest: '通过 Stitch 设计稿重构 Fate/Domination 全局桌面 UI 并呈交多方案比选',
    productAcceptance: 'not-claimed',
    media: buildManifestEntries(candidatesDir, candidateItems),
  }, null, 2),
  'utf8',
);

console.log('BUILT GALLERIES:', refsDir, candidatesDir);
