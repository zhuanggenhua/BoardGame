import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { VERIFIED_DECK_ROSTER } from '../../src/games/unmatched/domain/engine/engine/game-data.mjs';

const root = path.resolve('public/assets/unmatched');
const { decks } = JSON.parse(await readFile('src/games/unmatched/data/decks.json', 'utf8'));
const sidekickFresnel = JSON.parse(await readFile('src/games/unmatched/data/sidekick-fresnel.json', 'utf8'));
const frontend = await readFile('src/games/unmatched/ui/frontend-screens.mjs', 'utf8');
const statList = frontend.match(/const STAT_IMAGE_HEROES = new Set\(\[([\s\S]*?)\]\)/);
if (!statList) throw new Error('STAT_IMAGE_HEROES not found');
const statHeroes = new Set([...statList[1].matchAll(/'([^']+)'/g)].map(match => match[1]));
const missing = [];
let checked = 0;
async function check(relative) {
  checked++;
  try { await access(path.join(root, relative)); }
  catch { missing.push(relative); }
}
function optimized(relative) {
  const parsed = path.parse(relative);
  return path.join(parsed.dir, 'compressed', `${parsed.name}.webp`);
}
async function checkImage(relative) {
  await check(relative);
  await check(optimized(relative));
}
const emitters = JSON.parse(await readFile('src/games/unmatched/data/combat-particles.json', 'utf8'));
for (const texture of new Set(Object.values(emitters).flat().map(source => source.texture))) {
  await checkImage(`combat-particles/${texture}.png`);
}
const ambient = JSON.parse(await readFile('src/games/unmatched/data/scene-ambient-particles.json', 'utf8'));
await checkImage(`scene-particles/${ambient.texture}`);
for (const deck of decks) {
  const key = deck.id.replace(/Deck$/, '');
  if (!VERIFIED_DECK_ROSTER[deck.id]) throw new Error(`Missing roster: ${deck.id}`);
  await checkImage(`extracted-ui/avatars/avatar_${key}.png`);
  await checkImage(`verified-hud/${key}/portrait.png`);
  await checkImage(statHeroes.has(key) ? `extracted-ui/stats/statImage_Hero_${key}.png` : `playmat/${key}/hero_splash.png`);
  await checkImage(`card-backs/${deck.id}.png`);
  for (const card of deck.cards) await checkImage(`cards/${card.id}.png`);
}
const fighters = new Set(Object.values(VERIFIED_DECK_ROSTER).flatMap(roster =>
  [...roster.heroes, ...roster.sidekicks, ...roster.alternateHeroes].map(id => id.split('.').pop())));
for (const fighter of fighters) {
  const names = fighter === 'Sister' ? ['Sister1', 'Sister2', 'Sister3']
    : [({ TheJackalope: 'TheJackolope', TheHuntsman: 'Huntsman', DrJekyll: 'JekyllAndHyde', MrHyde: 'JekyllAndHyde' })[fighter] ?? fighter];
  for (const name of names) await checkImage(`avatars/avatar_HUD_${name}.png`);
}
for (const [fighter, source] of Object.entries(sidekickFresnel)) {
  if (!source.mask.startsWith('unmatched/')) throw new Error(`Invalid Fresnel mask path: ${fighter}`);
  await check(`sidekick-models/${fighter}.glb`);
  await checkImage(source.mask.slice('unmatched/'.length));
}
for (const relative of ['extracted-ui/fx/vfx_GlowEmblem1.png', 'extracted-ui/fx/vfx_GlowEmblem3.png', 'extracted-ui/fx/vfx_Splatter.png', 'extracted-ui/fx/vfx_CircleLines2.png', 'extracted-ui/fx/vfx_GlowTimerOutline.png', 'extracted-ui/stinger/frm_Stinger_Stroke02.png', 'extracted-ui/hud/icon_DrawDeck_Glow.png']) await checkImage(relative);
console.log(JSON.stringify({ decks: decks.length, cardEntries: decks.reduce((n, d) => n + d.cards.length, 0), pathsChecked: checked, missing: missing.length }));
if (missing.length) { for (const file of missing) console.error(file); process.exitCode = 1; }
