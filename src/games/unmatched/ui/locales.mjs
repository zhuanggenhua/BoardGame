import { localeEntries } from './locale-entries.mjs';

export const defaultLocale = 'zh-CN';
export const supportedLocales = Object.freeze([defaultLocale, 'en-US']);

function buildLocale(index) {
  return Object.freeze(Object.fromEntries(Object.entries(localeEntries).map(([group, entries]) => [
    group,
    Object.freeze(Object.assign(Object.create(null), Object.fromEntries(
      Object.entries(entries).map(([key, values]) => [key, values[index]]),
    ))),
  ])));
}

export const zhCN = buildLocale(0);
export const enUS = buildLocale(1);

export function getLocaleStrings(locale = defaultLocale) {
  return locale === 'en-US' ? enUS : zhCN;
}

function format(text, params) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (placeholder, key) =>
    Object.hasOwn(params, key) ? String(params[key] ?? '') : placeholder);
}

export function promptTitle(key, locale = defaultLocale, params) {
  return format(getLocaleStrings(locale).prompts[key] ?? '', params);
}

export function uiText(key, locale = defaultLocale, params) {
  return format(getLocaleStrings(locale).ui[key] ?? '', params);
}

export function pendingPromptTitle(pending, locale = defaultLocale) {
  if (pending.promptKey === 'PromptBuilders.PlaceFogToken' && pending.targetKind === 'token') {
    return uiText('ui.chooseFogToken', locale);
  }
  const title = promptTitle(pending.promptKey, locale);
  if (title && (pending.type !== 'FreeMoveStep' || pending.promptKey !== 'move')) return title;
  if (pending.type === 'FreeMoveStep') {
    return uiText(pending.range == null ? 'ui.effectMove' : 'ui.effectMoveRange', locale, { range: pending.range });
  }
  if (pending.type === 'ReorderCards') return promptTitle('reorder', locale);
  return promptTitle(pending.type === 'ChoicePrompt' || pending.targetKind === 'option' ? 'choice' : 'select', locale);
}

export function fighterName(value, locale = defaultLocale) {
  const key = String(value ?? '').split('.').pop().replace(/Deck$/, '');
  return getLocaleStrings(locale).fighters[key] ?? value ?? '';
}

export function boardName(value, locale = defaultLocale) {
  return getLocaleStrings(locale).boards[value] ?? value ?? '';
}

export function cardTypeName(value, locale = defaultLocale) {
  return getLocaleStrings(locale).cardTypes[value] ?? value ?? '';
}

// 现有引擎传入显示文本。前端可直接传入它，也可用 {labelKey, params} 调用。
const labelAliases = {
  '迷雾标记 @ 格 #{index}': 'fogAtSpace',
  '毛皮 (Pelt)：任意传送 +1 行动': 'pelt',
  '猎刃 (Blade)：同区敌方造 2 伤': 'blade',
  '乌头 (Wolfsbane)：抽 3 张牌': 'wolfsbane',
  '改为 Boost 值 ({value})': 'useBoostValue',
  '保留 Rage': 'keepRage',
  '不消耗 Rage': 'noRageSpent',
  '消耗 {amount} Rage (+{boost} 战力)': 'rageCombatBoost',
};

function labelPattern(template) {
  const literal = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + literal.replace(/\\\{(\w+)\\\}/g, '(?<$1>.+?)') + '$', 'u');
}

const labelPatterns = Object.entries({
  ...Object.fromEntries(Object.entries(zhCN.choices).map(([key, value]) => [value, key])),
  ...Object.fromEntries(Object.entries(enUS.choices).map(([key, value]) => [value, key])),
  ...labelAliases,
}).map(([template, key]) => [labelPattern(template), key]);

const fighterTokens = new Map();
for (const [id, zh] of Object.entries(zhCN.fighters)) {
  for (const token of [id, zh, enUS.fighters[id]]) fighterTokens.set(token, id);
}

function localizedChoice(template, params, locale) {
  if (!params) return template;
  const values = { ...params };
  for (const key of ['fighter', 'first', 'second']) {
    if (values[key]) values[key] = fighterName(fighterTokens.get(values[key]) ?? values[key], locale);
  }
  return format(template, values);
}

export function choiceLabel(choice, locale = defaultLocale) {
  const { choices } = getLocaleStrings(locale);
  const labelKey = choice?.labelKey;
  if (labelKey && choices[labelKey]) return localizedChoice(choices[labelKey], choice.params, locale);

  const label = typeof choice === 'object' && choice !== null
    ? String(choice.label ?? choice.name ?? choice.id ?? '')
    : String(choice ?? '');
  if (fighterTokens.has(label)) return fighterName(fighterTokens.get(label), locale);
  for (const [pattern, key] of labelPatterns) {
    const match = pattern.exec(label);
    if (match) return localizedChoice(choices[key], match.groups, locale);
  }
  return label;
}

const cardFields = Object.freeze({
  title: 'title',
  name: 'title',
  scheme: 'scheme',
  immediate: 'combatimmediate',
  duringCombat: 'combatduring',
  afterCombat: 'combatafter',
});

export function localizedCardValue(card, field, locale = defaultLocale) {
  const localized = card?.localization;
  if (!localized || typeof field !== 'string') return '';
  const suffix = Object.hasOwn(cardFields, field) ? cardFields[field] : field;
  const key = Object.hasOwn(localized, field) ? field :
    Object.keys(localized).find(candidate => candidate.endsWith('.' + suffix));
  if (!key) return '';
  const { en_US, zh_CN } = localized[key] ?? {};
  if (getLocaleStrings(locale) === enUS) return en_US || enUS.ui[key] || '';
  return zh_CN || zhCardAdditions[key] || zhCN.ui[key] || en_US || '';
}

// 发行包缺少的简体中文卡名和规则正文。
const zhCardAdditions = {
  'action.largerthanlife.title': '超乎想象',
  'action.savagery.title': '野蛮之力',
  'action.savagery.combatafter': '如果你赢得本次战斗，对每名与大脚怪相邻的战士造成1点伤害。',
  'action.hoax.title': '骗局',
  'action.hoax.combatafter': '将你的战士移动最多5格。该战士可以穿过有对手战士的格子。',
  'action.jackalopehorns.title': '鹿角兔之角',
  'action.jackalopehorns.scheme': '将鹿角兔移动最多5格。鹿角兔可以穿过有对手战士的格子。\n然后对与鹿角兔相邻的一名战士造成2点伤害。',
  'action.crashthroughthetrees.title': '冲破树林',
  'action.crashthroughthetrees.scheme': '将大脚怪移动最多5格。大脚怪可以穿过有对手战士的格子。',
  'action.disengage.title': '脱身',
  'action.disengage.combatafter': '将你的战士放到其所在区域内的任意其他格子。',
  'action.itsjustyourimagination.title': '只是你的想象',
  'action.highwayrobbery.title': '拦路抢劫',
  'action.highwayrobbery.combatimmediate': '取消对手卡牌的所有效果，并忽略其防御值。',
  'action.snark.title': '毒舌',
  'action.snark.combatafter': '如果你的战士与对方战士相邻，摸取1张卡。',
  'action.wilyfighting.title': '巧妙战术',
  'action.wilyfighting.combatafter': '对每名与你的战士相邻的对手战士造成1点伤害。',
  'action.ahunterseye.title': '猎人之眼',
  'action.stealfromtherich.title': '劫富',
  'action.stealfromtherich.scheme': '摸取1张卡，然后选择一名对手。该对手可以选择弃置1张卡；若不弃置，你再摸取1张卡。',
  'action.defendersofsherwood.title': '舍伍德的守护者',
  'action.defendersofsherwood.combatafter': '摸取1张卡。将一名已被击败的亡命之徒（如有）放回罗宾汉所在区域的任意格子。',
  'action.disarmingshot.title': '缴械射击',
  'action.disarmingshot.combatafter': '摸取等同于对方战士所受伤害数量的卡。',
  'action.piercingshot.title': '穿刺射击',
};
