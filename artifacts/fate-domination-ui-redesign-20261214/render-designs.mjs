import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const OUT_DIR = path.resolve(ROOT, 'artifacts/fate-domination-ui-redesign-20261214');
fs.mkdirSync(OUT_DIR, { recursive: true });

const toUrl = (relPath) => pathToFileURL(path.resolve(ROOT, relPath)).href;

const BG_DIR = 'test-results/evidence-screenshots/命运支配-PC端验收-20261214';
const ASSETS = {
    bgRin: toUrl(`${BG_DIR}/01-PC-凛-宝石展开与先手圣晶石.png`),
    bgTokiomi: toUrl(`${BG_DIR}/03-PC-时臣-四件共享道具与对手先手圣晶石.png`),
    bgGrimoire: toUrl(`${BG_DIR}/05-PC-时臣-魔导书牌库检索.png`),
    bgKiritsugu: toUrl(`${BG_DIR}/09-PC-切嗣-四倍速选牌.png`),
    bgZouken: toUrl(`${BG_DIR}/11-PC-脏砚-创造者投入.png`),
    bgSakuraMud: toUrl(`${BG_DIR}/13-PC-樱-黑泥准备选择.png`),
    bgSakuraGrail: toUrl(`${BG_DIR}/15-PC-樱-对手席位双状态.png`),
    gemsCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_rin/gems.png'),
    swordCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_tokiomi/mercury-sword.png'),
    grimoireCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_tokiomi/grimoire.png'),
    gemItemCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_tokiomi/gem.png'),
    meterCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_tokiomi/mana-meter.png'),
    creatorCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_zouken/creator.png'),
    blackMudCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_sakura/black-mud.png'),
    corruptedGrailCard: toUrl('public/assets/i18n/zh-CN/fate-domination/master-components/m_sakura/corrupted-grail.png'),
    tokiomiToken: toUrl('public/assets/i18n/zh-CN/fate-domination/tokens/m_tokiomi.png'),
    sakuraToken: toUrl('public/assets/i18n/zh-CN/fate-domination/tokens/m_sakura.png'),
    atk1: toUrl('public/assets/i18n/zh-CN/fate-domination/cards/berserker-strength-nine.png'),
    atk2: toUrl('public/assets/i18n/zh-CN/fate-domination/cards/berserker-strength-seven.png'),
    atk3: toUrl('public/assets/i18n/zh-CN/fate-domination/cards/berserker-swift-nine.png'),
    atk4: toUrl('public/assets/i18n/zh-CN/fate-domination/cards/berserker-swift-seven.png'),
    atk5: toUrl('public/assets/i18n/zh-CN/fate-domination/cards/avenger.png'),
};

const saintQuartzSvg = (size = 32) => `
<svg viewBox="0 0 40 40" width="${size}" height="${size}" style="display:block;">
  <defs>
    <radialGradient id="sqg-${size}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92"/>
      <stop offset="55%" stop-color="#7ef2ff" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#a87bff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sq1-${size}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff9db"/>
      <stop offset="50%" stop-color="#7cf5ff"/>
      <stop offset="100%" stop-color="#8b7dff"/>
    </linearGradient>
    <linearGradient id="sq2-${size}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ff9be4"/>
      <stop offset="100%" stop-color="#7b68ff"/>
    </linearGradient>
    <linearGradient id="sq3-${size}" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#85ffff"/>
      <stop offset="100%" stop-color="#ffe184"/>
    </linearGradient>
  </defs>
  <circle cx="20" cy="20" r="19" fill="url(#sqg-${size})"/>
  <polygon points="20,3.5 24.8,12.8 34.8,15.4 27.6,22.8 29.4,32.8 20,28.2 10.6,32.8 12.4,22.8 5.2,15.4 15.2,12.8"
    fill="url(#sq1-${size})" stroke="#fff9de" stroke-width="1.2" stroke-linejoin="round"/>
  <polygon points="20,3.5 20,20 12.4,22.8 5.2,15.4 15.2,12.8" fill="url(#sq2-${size})" opacity="0.82"/>
  <polygon points="20,3.5 24.8,12.8 34.8,15.4 27.6,22.8 20,20" fill="url(#sq3-${size})" opacity="0.82"/>
  <polygon points="20,20 27.6,22.8 29.4,32.8 20,28.2" fill="#c792ff" opacity="0.8"/>
  <polygon points="20,20 20,28.2 10.6,32.8 12.4,22.8" fill="#63d7ff" opacity="0.8"/>
  <polygon points="20,10 24.2,18 20,26 15.8,18" fill="#ffffff" opacity="0.92"/>
</svg>`;

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 1280px; height: 720px; overflow: hidden;
  font-family: 'Microsoft YaHei', 'Noto Sans SC', sans-serif;
  background: #0d1312; color: #f6ebd1;
}
.stage { position: relative; width: 1280px; height: 720px; overflow: hidden; }
.bg { position: absolute; inset: 0; width: 1280px; height: 720px; object-fit: cover; }

.fate-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; padding: 8px 26px; border: 0; cursor: pointer;
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 10px 100%, 0 50%);
  font-size: 15px; font-weight: 700; letter-spacing: .08em;
}
.fate-btn.primary {
  background: linear-gradient(180deg, #ebd082 0%, #b88b37 100%);
  color: #16120a;
  box-shadow: 0 4px 18px rgba(235, 195, 95, .45);
}
.fate-btn.secondary {
  background: linear-gradient(180deg, #2b353c 0%, #171e23 100%);
  color: #e6dcc2;
  box-shadow: inset 0 0 0 1px rgba(214, 189, 121, .55), 0 4px 14px rgba(0,0,0,.65);
}
.sq-in-seat {
  position: absolute; z-index: 40; display: grid; place-items: center;
  filter: drop-shadow(0 0 7px rgba(130, 232, 255, .9)) drop-shadow(0 2px 5px rgba(0,0,0,.95));
}
.status-orb-row { display: inline-flex; align-items: center; gap: 6px; }
.status-orb {
  width: 24px; height: 24px; border-radius: 50%; overflow: hidden;
  box-shadow: 0 2px 8px rgba(0,0,0,.85);
}
.status-orb img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; display: block; }
.status-orb.mud { border: 2px solid #e06392; box-shadow: 0 0 8px rgba(224, 99, 146, .75); }
.status-orb.grail { border: 2px solid #f7d678; box-shadow: 0 0 10px rgba(247, 214, 120, .85); }
.status-tip {
  position: absolute; z-index: 50; padding: 6px 12px; border-radius: 6px;
  background: rgba(13, 17, 22, 0.94); border: 1px solid rgba(235, 200, 112, 0.55);
  box-shadow: 0 8px 24px rgba(0,0,0,.78); font-size: 12px; color: #f5e6c5; white-space: nowrap;
}
.status-tip b { color: #ff9ec2; margin-right: 6px; }
.focus-scrim {
  position: absolute; inset: 0;
  background: radial-gradient(ellipse at 50% 48%, rgba(8, 10, 14, 0.72) 0%, rgba(4, 6, 9, 0.88) 72%, rgba(3, 5, 8, 0.94) 100%);
  backdrop-filter: blur(4px);
}
`;

const wrap = (body, extraCss = '') => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>${BASE_CSS}${extraCss}</style></head>
<body><div class="stage">${body}</div></body></html>`;

const PAGES = [
    {
        file: '01-设计稿-先手圣晶石真实空位与樱双状态.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgSakuraGrail}" />
            <!-- Mask old tiny inline star next to opponent 1 name -->
            <div style="position:absolute; left:1048px; top:104px; width:20px; height:20px; background:#141a1e;"></div>
            <!-- Opponent seat (horizontal card): avatar on left, name/stats in middle -> REAL empty space is on the FAR RIGHT of the seat card (x=1198..1260)! Zero overlap with portrait, nickname, or power! -->
            <div class="sq-in-seat" style="left:1196px; top:112px;">${saintQuartzSvg(32)}</div>
            <!-- Replace old text status pill on opponent 1 with compact icon orbs -->
            <div style="position:absolute; left:1048px; top:142px; width:140px; height:26px; background:linear-gradient(90deg, rgba(16,20,24,0.96), rgba(16,20,24,0.88) 78%, transparent); display:flex; align-items:center;">
              <div class="status-orb-row">
                <span class="status-orb mud"><img src="${ASSETS.blackMudCard}"/></span>
                <span class="status-orb grail"><img src="${ASSETS.corruptedGrailCard}"/></span>
              </div>
            </div>
            <!-- Hover tooltip cleanly to the left of opponent 1 seat -->
            <div class="status-tip" style="left:656px; top:140px;"><b>黑泥 · 被污染的圣杯</b>魔力 ∞ · 准备阶段可转化战果</div>
            <!-- Self seat (vertical card): avatar top-left, text below -> REAL empty space is RIGHT of self avatar inside the card! -->
            <div class="sq-in-seat" style="left:122px; top:480px;">${saintQuartzSvg(32)}</div>
        `),
    },
    {
        file: '02-设计稿-凛宝石超大特写与极简触发.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgRin}" />
            <div class="focus-scrim"></div>
            <!-- LARGE 360px-wide gems.png (~504px tall, 70% viewport height) so every printed rule line is effortlessly readable! ZERO secondary description! -->
            <div style="position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); display:flex; align-items:center; gap:36px;">
              <img src="${ASSETS.gemsCard}" style="width:360px; border-radius:12px; display:block; box-shadow:0 0 42px rgba(232,64,96,0.48), 0 24px 60px #000;"/>
              <div style="display:flex; flex-direction:column; gap:18px; width:196px;">
                <button class="rin-act"><span>✦</span><b>+1 魔力</b></button>
                <button class="rin-act"><span>◈</span><b>阴炁弹</b></button>
                <button class="rin-act active"><span>↻</span><b>重抽</b></button>
                <button class="fate-btn secondary" style="margin-top:8px;">取消</button>
              </div>
            </div>
        `, `
            .rin-act {
              display:flex; align-items:center; gap:12px; width:100%; min-height:56px; padding:12px 22px; border:0;
              clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%);
              background: linear-gradient(90deg, rgba(58,24,36,0.96), rgba(28,36,40,0.94));
              color: #faeccd; font-size: 17px; text-align:left; cursor:pointer;
              box-shadow: inset 0 0 0 1.5px rgba(232,190,120,0.48), 0 8px 24px rgba(0,0,0,0.65);
            }
            .rin-act span { color: #ff8ea8; font-size: 18px; }
            .rin-act.active {
              background: linear-gradient(90deg, rgba(124,34,56,0.98), rgba(74,50,24,0.96));
              box-shadow: inset 0 0 0 2px #f7d682, 0 0 24px rgba(247,214,130,0.35);
            }
        `),
    },
    {
        file: '03-设计稿-时臣四件共享道具超大卡面陈列.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgTokiomi}" />
            <div class="focus-scrim"></div>
            <!-- Compact Top Artifact Bar (Direct physical slots) -->
            <div style="position:absolute; left:50%; top:26px; transform:translateX(-50%); display:flex; align-items:center; gap:10px; padding:6px 14px; border-radius:999px; background:linear-gradient(180deg, rgba(22,18,16,0.94), rgba(12,14,16,0.96)); border:1px solid rgba(224,188,112,0.58); box-shadow:0 6px 20px rgba(0,0,0,0.75);">
              <img src="${ASSETS.tokiomiToken}" style="width:26px; height:26px; border-radius:50%; border:1.5px solid #e7c470;"/>
              <div class="mini-slot ready"><img src="${ASSETS.swordCard}"/></div>
              <div class="mini-slot ready"><img src="${ASSETS.grimoireCard}"/></div>
              <div class="mini-slot used"><img src="${ASSETS.gemItemCard}"/><img class="used-who" src="${ASSETS.sakuraToken}"/></div>
              <div class="mini-slot ready"><img src="${ASSETS.meterCard}"/></div>
            </div>
            <!-- 4 LARGE 264px-wide artifact cards filling viewport cleanly -> printed text directly readable, ZERO card-outside text! -->
            <div style="position:absolute; left:50%; top:52%; transform:translate(-50%,-50%); display:flex; gap:24px;">
              <div class="big-item ready"><img src="${ASSETS.swordCard}"/></div>
              <div class="big-item ready is-hover"><img src="${ASSETS.grimoireCard}"/></div>
              <div class="big-item used">
                <img src="${ASSETS.gemItemCard}"/>
                <span class="used-stamp"><img src="${ASSETS.sakuraToken}"/>已用</span>
              </div>
              <div class="big-item ready"><img src="${ASSETS.meterCard}"/></div>
            </div>
            <div style="position:absolute; bottom:32px; left:0; right:0; display:flex; justify-content:center;">
              <button class="fate-btn secondary">关闭</button>
            </div>
        `, `
            .mini-slot { position:relative; width:30px; height:40px; }
            .mini-slot > img:first-child { width:100%; height:100%; object-fit:cover; border-radius:4px; border:1px solid rgba(240,206,126,0.75); }
            .mini-slot.used > img:first-child { filter:grayscale(0.9) brightness(0.45); border-color:rgba(150,140,120,0.4); }
            .used-who { position:absolute; right:-5px; bottom:-5px; width:18px; height:18px; border-radius:50%; border:1.5px solid #e7c470; background:#111; }
            .big-item { position:relative; width:264px; border-radius:10px; }
            .big-item > img { width:100%; display:block; border-radius:10px; box-shadow:0 16px 38px rgba(0,0,0,0.88); }
            .big-item.is-hover { transform:translateY(-10px); }
            .big-item.is-hover > img { box-shadow:0 0 32px rgba(246,208,112,0.8), 0 20px 40px #000; outline:2.5px solid #f7dc84; }
            .big-item.used > img { filter:grayscale(0.85) brightness(0.42); }
            .used-stamp {
              position:absolute; left:50%; top:46%; transform:translate(-50%,-50%);
              display:inline-flex; align-items:center; gap:8px; padding:6px 14px 6px 8px; border-radius:999px;
              background:rgba(12,14,18,0.94); border:1.5px solid rgba(235,200,112,0.75); color:#f2e2bc; font-size:14px; font-weight:700; white-space:nowrap;
            }
            .used-stamp img { width:24px; height:24px; border-radius:50%; border:1px solid #e7c470; }
        `),
    },
    {
        file: '04-设计稿-魔导书全屏暗幕大卡选牌.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgGrimoire}" />
            <div class="focus-scrim"></div>
            <div style="position:absolute; top:38px; left:0; right:0; text-align:center;">
              <div style="font-size:28px; font-weight:800; letter-spacing:.22em; color:#fae3a4; text-shadow:0 2px 18px rgba(245,200,90,0.45), 0 2px 8px #000;">魔导书</div>
              <div style="margin-top:6px; font-size:15px; color:#d8ccb0; letter-spacing:.08em;">选择 1 张加入手牌 · <b style="color:#ffd875;">1/1</b></div>
              <div style="width:280px; height:1px; margin:12px auto 0; background:linear-gradient(90deg, transparent, #e8c670, transparent);"></div>
            </div>
            <!-- 5 LARGE 214px-wide REAL attack cards -->
            <div style="position:absolute; top:146px; left:40px; right:40px; display:grid; grid-template-columns:repeat(5, 214px); justify-content:center; gap:22px;">
              ${[ASSETS.atk1, ASSETS.atk2, ASSETS.atk3, ASSETS.atk4, ASSETS.atk5].map((src, i) => `
                <div class="g-card ${i === 2 ? 'selected' : ''}">
                  <img src="${src}" />
                  ${i === 2 ? '<span class="g-check">✓</span>' : ''}
                </div>
              `).join('')}
            </div>
            <div style="position:absolute; bottom:44px; left:0; right:0; display:flex; justify-content:center;">
              <button class="fate-btn primary" style="min-width:184px; min-height:48px; font-size:16px;">确认</button>
            </div>
        `, `
            .g-card { position:relative; border-radius:10px; }
            .g-card img { width:100%; display:block; border-radius:10px; filter:brightness(0.88); box-shadow:0 14px 32px rgba(0,0,0,0.88); }
            .g-card.selected { transform:translateY(-14px) scale(1.04); z-index:2; }
            .g-card.selected img { filter:brightness(1.06); outline:2.5px solid #ffe08a; box-shadow:0 0 36px rgba(255,204,84,0.72), 0 20px 38px rgba(0,0,0,0.92); }
            .g-check {
              position:absolute; top:-10px; right:-10px; width:30px; height:30px; border-radius:50%;
              background:linear-gradient(135deg, #fff0b8, #d49c2f); color:#181207;
              font-weight:900; font-size:17px; display:grid; place-items:center;
              box-shadow:0 2px 10px rgba(0,0,0,0.85);
            }
        `),
    },
    {
        file: '05-设计稿-切嗣四倍速轻光带操作条.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgKiritsugu}" />
            <div style="position:absolute; left:49px; top:525px; width:19px; height:19px; background:#14191c;"></div>
            <div class="sq-in-seat" style="left:122px; top:462px;">${saintQuartzSvg(32)}</div>
            <div style="position:absolute; left:280px; top:210px; width:240px; height:72px; background:radial-gradient(ellipse, rgba(16,24,32,0.82), rgba(16,24,32,0.2) 85%, transparent); backdrop-filter:blur(2px);"></div>
            <div style="position:absolute; left:274px; top:222px; display:inline-flex; align-items:center; gap:14px; padding:6px 24px 6px 20px; background:linear-gradient(90deg, rgba(10,14,18,0.18), rgba(10,15,20,0.92) 14%, rgba(10,15,20,0.92) 86%, rgba(10,14,18,0.18)); border-top:1px solid rgba(242,208,118,0.58); border-bottom:1px solid rgba(242,208,118,0.58); box-shadow:0 8px 24px rgba(0,0,0,0.68);">
              <span style="width:7px; height:7px; transform:rotate(45deg); background:#f6d880; box-shadow:0 0 8px #f6d880;"></span>
              <span style="font-size:14px; font-weight:700; color:#fae8be; letter-spacing:.05em; text-shadow:0 1px 6px #000;">选择 1 张已打出牌关闭</span>
              <button class="fate-btn secondary" style="min-height:32px; padding:4px 16px; font-size:13px;">取消</button>
            </div>
        `),
    },
    {
        file: '06-设计稿-脏砚创造者超大特写与魔力刻度.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgZouken}" />
            <div class="focus-scrim"></div>
            <!-- LARGE 360px-wide creator.png (~504px tall, 70% viewport height) -> printed rule text effortlessly readable! ZERO secondary description! -->
            <div style="position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); display:flex; align-items:center; gap:36px;">
              <img src="${ASSETS.creatorCard}" style="width:360px; border-radius:12px; display:block; box-shadow:0 0 40px rgba(72,216,152,0.38), 0 24px 60px #000;"/>
              <div style="display:flex; flex-direction:column; gap:16px;">
                <div style="display:grid; grid-template-columns:repeat(2, 128px); gap:14px;">
                  ${[1, 2, 3, 4, 5].map((n) => `
                    <button class="mana-tier ${n === 2 ? 'is-hot' : ''}">
                      <span class="mt-cost">−${n * 2} 魔力</span>
                    </button>
                  `).join('')}
                  <button class="fate-btn secondary" style="min-height:56px; padding:8px 14px; font-size:15px;">取消</button>
                </div>
              </div>
            </div>
        `, `
            .mana-tier {
              display:flex; align-items:center; justify-content:center;
              height:56px; border-radius:8px; cursor:pointer;
              background:linear-gradient(180deg, rgba(26,38,34,0.95), rgba(16,24,22,0.98));
              border:1.5px solid rgba(152,170,152,0.45);
              box-shadow: 0 8px 20px rgba(0,0,0,0.6);
            }
            .mana-tier.is-hot {
              background:linear-gradient(180deg, rgba(34,68,54,0.98), rgba(18,40,32,0.98));
              border:2px solid #6bf0b4;
              box-shadow:0 0 22px rgba(107,240,180,0.42), 0 8px 22px rgba(0,0,0,0.7);
            }
            .mt-cost { font-size:17px; font-weight:800; color:#ff9e9e; }
            .mana-tier.is-hot .mt-cost { color:#9effd0; }
        `),
    },
    {
        file: '07-设计稿-樱黑泥超大特写与极简决策.png',
        html: wrap(`
            <img class="bg" src="${ASSETS.bgSakuraMud}" />
            <div class="focus-scrim"></div>
            <!-- LARGE 360px-wide black-mud.png (~504px tall, 70% viewport height) -> printed rule text effortlessly readable! ZERO secondary description! -->
            <div style="position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); display:flex; align-items:center; gap:36px;">
              <img src="${ASSETS.blackMudCard}" style="width:360px; border-radius:12px; display:block; box-shadow:0 0 44px rgba(212,56,112,0.52), 0 24px 60px #000;"/>
              <div style="display:flex; flex-direction:column; gap:18px; width:196px;">
                <button class="mud-choice primary">发动</button>
                <button class="mud-choice skip">跳过</button>
              </div>
            </div>
        `, `
            .mud-choice {
              width:100%; min-height:58px; padding:12px 22px; border:0; cursor:pointer;
              clip-path: polygon(12px 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0 50%);
              font-size:18px; font-weight:800; letter-spacing:.14em;
              display:flex; align-items:center; justify-content:center;
            }
            .mud-choice.primary {
              background: linear-gradient(90deg, rgba(118,28,60,0.98), rgba(82,46,24,0.98));
              color: #ffe4a0;
              box-shadow: inset 0 0 0 2px #f2c676, 0 8px 26px rgba(212,56,112,0.42);
            }
            .mud-choice.skip {
              background: linear-gradient(90deg, rgba(30,36,42,0.95), rgba(20,24,28,0.97));
              color: #c2cad0;
              box-shadow: inset 0 0 0 1.5px rgba(140,152,160,0.48), 0 6px 18px rgba(0,0,0,0.65);
            }
        `),
    },
];

for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.endsWith('.png') || f.endsWith('.html')) fs.unlinkSync(path.join(OUT_DIR, f));
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const item of PAGES) {
    const htmlPath = path.join(OUT_DIR, item.file.replace(/\.png$/, '.html'));
    const pngPath = path.join(OUT_DIR, item.file);
    fs.writeFileSync(htmlPath, item.html, 'utf8');
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' });
    await page.waitForTimeout(120);
    await page.screenshot({ path: pngPath });
    console.log('RENDERED:', item.file);
}
await browser.close();
