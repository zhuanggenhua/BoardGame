import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const REPO = resolve('.');
const ASSET_ROOT = join(REPO, 'public', 'assets', 'i18n', 'zh-CN', 'fate-domination');
const OUT_DIR = join(REPO, 'artifacts', 'fate-domination-stitch-redesign');
mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.html': 'text/html; charset=utf-8',
};

function startAssetServer() {
    const server = createServer((req, res) => {
        const clean = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '');
        const full = join(ASSET_ROOT, clean);
        if (!full.startsWith(ASSET_ROOT)) {
            res.writeHead(403).end();
            return;
        }
        try {
            if (!statSync(full).isFile()) {
                res.writeHead(404).end();
                return;
            }
            const ext = extname(full).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
            res.end(readFileSync(full));
        } catch {
            res.writeHead(404).end();
        }
    });
    return new Promise((resolveServer) => {
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolveServer({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
        });
    });
}

function buildHtml(baseUrl, variant) {
    const isEnemyTurn = variant === 'enemy-wait';
    const buttonInTop = variant === 'scheme-c';
    const buttonInRail = variant === 'scheme-b';
    const buttonBottomRight = variant === 'scheme-a';

    const promptText = isEnemyTurn
        ? '等待 对手 1 部署到冬木市地点'
        : '已在深山町部署 · 可发动前哨能力或结束前哨阶段';

    const schemeBadge = {
        'scheme-a': '方案 A · 右下角独立主按钮（提示与按钮分离，彻底移出胜利轨）',
        'scheme-b': '方案 B · 右侧指挥栏收口主按钮（解放底栏完整宽度给手牌区）',
        'scheme-c': '方案 C · 顶部一体指挥带（阶段 + 指引 + 主动作一行收口，极简无底角占用）',
        'enemy-wait': '方案 D · 敌方回合等待态对照（等高「行动中」高亮 + 零禁用灰色按钮）',
    }[variant];

    const seats = [
        {
            id: '对手 1',
            acting: isEnemyTurn,
            master: 'm_kirei.png',
            servant: '../backs/compressed/servant.webp',
            power: '威力 1',
            stats: '战果 0 · 魔力 6 · 手牌 3',
        },
        {
            id: '对手 2',
            acting: false,
            master: 'm_shinji.png',
            servant: 'servant-cu-chulainn.png',
            power: '威力 5',
            stats: '战果 6 · 魔力 4 · 手牌 2',
        },
        {
            id: '对手 3',
            acting: false,
            master: 'm_iliya.png',
            servant: '../backs/compressed/servant.webp',
            power: '威力 1',
            stats: '战果 0 · 魔力 8 · 手牌 3',
        },
    ];

    const seatCardsHtml = seats.map((s) => `
      <article class="seat-card ${s.acting ? 'is-acting' : ''}">
        <div class="seat-avatars">
          <img class="master-ring" src="${baseUrl}/masters/compressed/${s.master.replace('.png', '.webp')}" alt="" />
          <img class="servant-ring" src="${baseUrl}/${s.servant.startsWith('..') ? s.servant.slice(3) : 'servants/' + s.servant}" alt="" />
        </div>
        <div class="seat-body">
          <div class="seat-row-top">
            <span class="seat-name">${s.id}</span>
            <span class="seat-power">${s.power}</span>
            ${s.acting ? '<span class="acting-pill">行动中</span>' : '<span class="acting-spacer"></span>'}
          </div>
          <div class="seat-stats">${s.stats}</div>
        </div>
      </article>
    `).join('');

    const primaryBtnHtml = !isEnemyTurn
        ? `<button type="button" class="primary-btn">结束前哨阶段 →</button>`
        : '';

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    background: radial-gradient(circle at 44% 46%, #17201e 0%, #0f1415 68%, #0a0f10 100%);
    color: #dfe3e4;
    font-family: "Noto Sans SC", "Microsoft YaHei", sans-serif;
    user-select: none;
  }

  /* 顶部指挥栏：纯文字提示与按钮职责分离 */
  .top-bar {
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 68px;
    padding: 0 28px;
    display: grid;
    grid-template-columns: 320px 1fr 320px;
    align-items: center;
    background: linear-gradient(180deg, rgba(10, 15, 16, 0.94) 0%, rgba(15, 20, 21, 0.72) 72%, transparent 100%);
    z-index: 30;
  }
  .brand-title {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .brand-title small {
    font-size: 11px;
    letter-spacing: 0.14em;
    color: #c5aa68;
  }
  .brand-title h1 {
    font-family: "Noto Serif SC", serif;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: #eed38a;
  }

  .command-center {
    justify-self: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  .command-pill {
    display: inline-flex;
    align-items: center;
    gap: 14px;
    padding: 7px 18px;
    background: rgba(17, 26, 23, 0.90);
    backdrop-filter: blur(12px);
    border: 1px solid rgba(197, 170, 104, 0.35);
    border-radius: 6px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.45);
  }
  .round-chip {
    font-size: 14px;
    font-weight: 700;
    color: #f2efe9;
    padding-right: 12px;
    border-right: 1px solid rgba(197, 170, 104, 0.3);
  }
  .phase-track {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    color: #9ca39f;
  }
  .phase-track .is-active {
    color: #eed38a;
    font-weight: 700;
    padding: 2px 10px;
    background: rgba(238, 211, 138, 0.14);
    border: 1px solid rgba(238, 211, 138, 0.55);
    border-radius: 4px;
  }
  .prompt-strip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 14px;
    background: rgba(17, 26, 23, 0.88);
    border: 1px solid ${isEnemyTurn ? 'rgba(238, 211, 138, 0.55)' : 'rgba(197, 170, 104, 0.28)'};
    border-radius: 999px;
    font-size: 13px;
    color: ${isEnemyTurn ? '#fce096' : '#dfe3e4'};
    white-space: nowrap;
  }
  .prompt-dot {
    width: 7px; height: 7px; border-radius: 50%;
    background: ${isEnemyTurn ? '#ffb4ab' : '#eed38a'};
    box-shadow: 0 0 8px ${isEnemyTurn ? '#a34e46' : '#eed38a'};
  }

  .top-right-tag {
    justify-self: end;
    font-size: 12px;
    color: #dec47d;
    padding: 5px 12px;
    background: rgba(17, 26, 23, 0.85);
    border: 1px solid rgba(197, 170, 104, 0.35);
    border-radius: 4px;
    white-space: nowrap;
  }

  /* 中央真实冬木棋盘：居中偏左，右侧完整留空给对手轨与胜利轨安全间隙 */
  .board-stage {
    position: absolute;
    left: 56px;
    top: 84px;
    width: 1272px;
    height: 778px;
    border-radius: 6px;
    overflow: hidden;
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(197, 170, 104, 0.28);
  }
  .board-stage img.fuyuki {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .board-card {
    position: absolute;
    border-radius: 3px;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.65);
    object-fit: cover;
  }
  .board-deck-badge {
    position: absolute;
    min-width: 28px;
    height: 28px;
    padding: 0 7px;
    border-radius: 999px;
    background: rgba(10, 15, 16, 0.92);
    border: 1px solid rgba(238, 211, 138, 0.5);
    color: #eed38a;
    font-size: 14px;
    font-weight: 700;
    display: grid;
    place-items: center;
  }
  .board-pawn {
    position: absolute;
    width: 54px;
    height: 54px;
    transform: translate(-50%, -50%);
    filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.85));
  }
  .board-pawn.is-portrait {
    width: 50px;
    height: 50px;
    border-radius: 50%;
    border: 2px solid #eed38a;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.85);
    object-fit: cover;
  }
  .vp-marker {
    position: absolute;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 2px solid #eed38a;
    transform: translate(-50%, -50%);
    box-shadow: 0 3px 10px rgba(0, 0, 0, 0.8);
    object-fit: cover;
  }

  /* 右侧独立对手栏：彻底在棋盘与胜利轨之外，3张卡片严格等高 68px */
  .right-rail {
    position: absolute;
    right: 28px;
    top: 84px;
    width: 332px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    z-index: 25;
  }
  .rail-caption {
    font-size: 11px;
    letter-spacing: 0.1em;
    color: #c5aa68;
    padding-left: 2px;
  }
  .seat-card {
    position: relative;
    height: 68px;
    min-height: 68px;
    max-height: 68px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    gap: 12px;
    background: rgba(17, 26, 23, 0.88);
    backdrop-filter: blur(12px);
    border: 1px solid rgba(197, 170, 104, 0.25);
    border-radius: 6px;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .seat-card.is-acting {
    background: linear-gradient(90deg, rgba(163, 78, 70, 0.24) 0%, rgba(23, 34, 30, 0.96) 36%, rgba(17, 26, 23, 0.92) 100%);
    border: 1px solid rgba(238, 211, 138, 0.85);
    box-shadow: 0 0 22px rgba(238, 211, 138, 0.22), 0 8px 20px rgba(0, 0, 0, 0.6);
  }
  .seat-card.is-acting::before {
    content: "";
    position: absolute;
    left: 0; top: 0; bottom: 0;
    width: 4px;
    background: linear-gradient(180deg, #eed38a 0%, #a34e46 100%);
  }
  .seat-avatars {
    position: relative;
    width: 52px;
    height: 46px;
    flex-shrink: 0;
  }
  .seat-avatars .master-ring {
    position: absolute;
    left: 0; top: 0;
    width: 42px; height: 42px;
    border-radius: 50%;
    object-fit: cover;
    border: 2px solid #c5aa68;
  }
  .seat-card.is-acting .master-ring {
    border-color: #eed38a;
    box-shadow: 0 0 12px rgba(238, 211, 138, 0.65);
  }
  .seat-avatars .servant-ring {
    position: absolute;
    right: 0; bottom: 0;
    width: 24px; height: 24px;
    border-radius: 50%;
    object-fit: cover;
    border: 1.5px solid #7cb4bb;
    background: #0f1415;
  }
  .seat-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
  }
  .seat-row-top {
    display: grid;
    grid-template-columns: auto auto 1fr;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    height: 22px;
  }
  .seat-name {
    font-size: 14px;
    font-weight: 700;
    color: #f2efe9;
  }
  .seat-power {
    font-size: 13px;
    font-weight: 700;
    color: #eed38a;
    font-variant-numeric: tabular-nums;
  }
  .acting-pill {
    justify-self: end;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 9px;
    border-radius: 4px;
    background: #a34e46;
    border: 1px solid #eed38a;
    color: #ffe0dd;
    font-size: 11px;
    font-weight: 700;
    line-height: 16px;
    white-space: nowrap;
  }
  .acting-pill::before {
    content: "";
    width: 6px; height: 6px; border-radius: 50%;
    background: #eed38a;
  }
  .acting-spacer { justify-self: end; }
  .seat-stats {
    font-size: 12px;
    color: #b7c0bc;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .rail-action-wrap {
    margin-top: 8px;
    padding-top: 12px;
    border-top: 1px solid rgba(197, 170, 104, 0.22);
    display: flex;
    justify-content: stretch;
  }
  .rail-action-wrap .primary-btn {
    width: 100%;
    height: 46px;
  }

  /* 左下本人席位停靠区（保持完整功能、紧凑单层边界） */
  .self-dock {
    position: absolute;
    left: 28px;
    bottom: 18px;
    display: flex;
    align-items: flex-end;
    gap: 12px;
    z-index: 40;
  }
  .self-card {
    width: 204px;
    padding: 10px 12px;
    background: rgba(17, 26, 23, 0.92);
    backdrop-filter: blur(12px);
    border: 1px solid rgba(197, 170, 104, 0.38);
    border-radius: 6px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
  }
  .self-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: #c5aa68;
  }
  .self-id {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .self-id .avatars {
    position: relative;
    width: 58px; height: 50px; flex-shrink: 0;
  }
  .self-id .avatars img.m {
    position: absolute; left: 0; top: 0;
    width: 46px; height: 46px; border-radius: 50%;
    border: 2px solid #eed38a; object-fit: cover;
  }
  .self-id .avatars img.s {
    position: absolute; right: 0; bottom: 0;
    width: 26px; height: 26px; border-radius: 50%;
    border: 1.5px solid #7cb4bb; object-fit: cover;
  }
  .self-name {
    font-size: 15px;
    font-weight: 700;
    color: #eed38a;
  }
  .self-sub {
    font-size: 11px;
    color: #9ca39f;
  }
  .self-badges {
    display: flex;
    gap: 8px;
  }
  .stat-pill {
    flex: 1;
    padding: 4px 8px;
    border-radius: 4px;
    background: rgba(10, 15, 16, 0.85);
    border: 1px solid rgba(197, 170, 104, 0.25);
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
  }
  .stat-pill b { color: #eed38a; font-variant-numeric: tabular-nums; }
  .seals-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    color: #dec47d;
  }
  .seal-dots { display: flex; gap: 6px; }
  .seal-dot {
    width: 18px; height: 18px; border-radius: 50%;
    border: 1px solid #eed38a;
    background: radial-gradient(circle, #a34e46 35%, #3f0304 100%);
  }

  .master-skills {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .skill-btn {
    width: 108px;
    height: 40px;
    padding: 0 10px;
    border-radius: 4px;
    background: rgba(17, 26, 23, 0.92);
    border: 1px solid rgba(197, 170, 104, 0.45);
    color: #eed38a;
    font-size: 13px;
    font-weight: 600;
    text-align: left;
  }
  .skill-btn.is-ready {
    border-color: #eed38a;
    background: rgba(67, 80, 55, 0.92);
    color: #fff5d4;
    box-shadow: 0 0 10px rgba(238, 211, 138, 0.25);
  }

  /* 底部手牌带：始终置顶可读，无双层边框 */
  .hand-dock {
    position: absolute;
    left: ${buttonBottomRight ? '410px' : '430px'};
    right: ${buttonBottomRight ? '280px' : '380px'};
    bottom: 0;
    height: 204px;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 28px;
    z-index: 45;
  }
  .hand-group {
    display: flex;
    align-items: flex-end;
    gap: 10px;
  }
  .real-card {
    width: 134px;
    height: 194px;
    border-radius: 4px;
    overflow: hidden;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.85);
    transform: translateY(18px);
  }
  .real-card img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* 主动作按钮统一样式：只有可执行动作才出现 */
  .primary-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 44px;
    padding: 0 22px;
    border-radius: 4px;
    background: #a34e46;
    border: 1px solid #eed38a;
    color: #f2efe9;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.65);
  }
  .bottom-right-action {
    position: absolute;
    right: 28px;
    bottom: 24px;
    z-index: 50;
  }
  .top-action-wrap {
    display: inline-flex;
    align-items: center;
    gap: 12px;
  }
  .top-action-wrap .primary-btn {
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
  }
</style>
</head>
<body>
  <header class="top-bar">
    <div class="brand-title">
      <small>FATE / DOMINATION</small>
      <h1>命运支配 · 冬木市</h1>
    </div>

    <div class="command-center">
      ${buttonInTop ? `
        <div class="top-action-wrap">
          <div class="command-pill">
            <span class="round-chip">第 2 回合</span>
            <div class="phase-track">
              <span>准备</span><span>·</span>
              <span class="is-active">前哨</span><span>·</span>
              <span>行动</span><span>·</span>
              <span>战斗</span>
            </div>
          </div>
          <div class="prompt-strip"><i class="prompt-dot"></i><span>${promptText}</span></div>
          ${primaryBtnHtml}
        </div>
      ` : `
        <div class="command-pill">
          <span class="round-chip">第 2 回合</span>
          <div class="phase-track">
            <span>准备</span><span>·</span>
            <span class="is-active">前哨</span><span>·</span>
            <span>行动</span><span>·</span>
            <span>战斗</span>
          </div>
        </div>
        <div class="prompt-strip"><i class="prompt-dot"></i><span>${promptText}</span></div>
      `}
    </div>

    <div class="top-right-tag">${schemeBadge}</div>
  </header>

  <main class="board-stage">
    <img class="fuyuki" src="${baseUrl}/board/compressed/fuyuki-city.webp" alt="冬木市棋盘" />
    <!-- 牌堆计数 -->
    <span class="board-deck-badge" style="left:192px;top:216px;">6</span>
    <span class="board-deck-badge" style="left:192px;top:468px;">15</span>
    <!-- 真实局势卡 A2 与深山/新都事件卡 B2/B3 -->
    <img class="board-card" src="${baseUrl}/situations/compressed/calm-before-storm.webp" style="left:276px;top:33px;width:149px;height:208px;" />
    <img class="board-card" src="${baseUrl}/events/compressed/high-ground.webp" style="left:275px;top:284px;width:149px;height:208px;" />
    <img class="board-card" src="${baseUrl}/events/compressed/fire-suppression.webp" style="left:275px;top:532px;width:149px;height:208px;" />
    <!-- 真实棋子占位 -->
    <img class="board-pawn is-portrait" src="${baseUrl}/masters/compressed/m_waver.webp" style="left:902px;top:361px;" />
    <img class="board-pawn" src="${baseUrl}/tokens/token-kotomine-kirei.png" style="left:902px;top:424px;" />
    <img class="board-pawn" src="${baseUrl}/tokens/token-matou-shinji.png" style="left:902px;top:611px;" />
    <!-- 胜利轨积分标 -->
    <img class="vp-marker" src="${baseUrl}/masters/compressed/m_waver.webp" style="left:998px;top:372px;" />
    <img class="vp-marker" src="${baseUrl}/masters/compressed/m_shinji.webp" style="left:998px;top:298px;" />
    <img class="vp-marker" src="${baseUrl}/masters/compressed/m_kirei.webp" style="left:998px;top:720px;" />
    <img class="vp-marker" src="${baseUrl}/masters/compressed/m_iliya.webp" style="left:1012px;top:720px;" />
  </main>

  <aside class="right-rail">
    <div class="rail-caption">参战席位 · 固定等高卡片</div>
    ${seatCardsHtml}
    ${buttonInRail ? `<div class="rail-action-wrap">${primaryBtnHtml}</div>` : ''}
  </aside>

  <section class="self-dock">
    <div class="self-card">
      <div class="self-top"><span>牌库 8</span><span>弃牌 1</span></div>
      <div class="self-id">
        <div class="avatars">
          <img class="m" src="${baseUrl}/masters/compressed/m_waver.webp" alt="" />
          <img class="s" src="${baseUrl}/servants/servant-saber.png" alt="" />
        </div>
        <div>
          <div class="self-name">测试员</div>
          <div class="self-sub">韦伯 · Saber</div>
        </div>
      </div>
      <div class="self-badges">
        <div class="stat-pill"><span>魔力</span><b>6</b></div>
        <div class="stat-pill"><span>战果</span><b>5</b></div>
      </div>
      <div class="seals-row">
        <span>令咒</span>
        <div class="seal-dots"><i class="seal-dot"></i><i class="seal-dot"></i><i class="seal-dot"></i></div>
      </div>
    </div>
    <div class="master-skills">
      <button type="button" class="skill-btn is-ready">鉴识眼</button>
      <button type="button" class="skill-btn is-ready">战略部署</button>
      <button type="button" class="skill-btn is-ready">调查</button>
    </div>
  </section>

  <section class="hand-dock">
    <div class="hand-group">
      <div class="real-card"><img src="${baseUrl}/cards/compressed/attack-strength-low.webp" alt="" /></div>
      <div class="real-card"><img src="${baseUrl}/cards/compressed/attack-strength-mid.webp" alt="" /></div>
      <div class="real-card"><img src="${baseUrl}/cards/compressed/attack-strength-high.webp" alt="" /></div>
    </div>
    <div class="hand-group">
      <div class="real-card"><img src="${baseUrl}/skills/sc_saber_1.png" alt="" /></div>
      <div class="real-card"><img src="${baseUrl}/skills/sc_saber_2.png" alt="" /></div>
      <div class="real-card"><img src="${baseUrl}/skills/sc_saber_np.png" alt="" /></div>
    </div>
  </section>

  ${buttonBottomRight ? `<div class="bottom-right-action">${primaryBtnHtml}</div>` : ''}
</body>
</html>`;
}

const { server, baseUrl } = await startAssetServer();
const browser = await chromium.launch();
try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    for (const variant of ['scheme-a', 'scheme-b', 'scheme-c', 'enemy-wait']) {
        const html = buildHtml(baseUrl, variant);
        const htmlPath = join(OUT_DIR, `composite-${variant}.html`);
        const pngPath = join(OUT_DIR, `composite-${variant}.png`);
        writeFileSync(htmlPath, html, 'utf8');
        await page.setContent(html, { waitUntil: 'networkidle' });
        await page.evaluate(() => Promise.all(Array.from(document.images).map((img) => img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
        await page.screenshot({ path: pngPath });
        console.log('RENDERED', pngPath);
    }
} finally {
    await browser.close();
    server.close();
}
