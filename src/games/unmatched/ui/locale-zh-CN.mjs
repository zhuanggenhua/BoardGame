import { localizedCardValue as cardValue, zhCN } from './locales.mjs';

export {
  boardName, cardTypeName, defaultLocale, fighterName, promptTitle,
  zhCN, zhCN as default,
} from './locales.mjs';

// 旧页面入口保留原先的选项文案格式。
export function choiceLabel(value) {
  const direct = {
    Big: zhCN.choices.big, Small: zhCN.choices.small,
    'Dr. Jekyll': zhCN.choices.jekyll, 'Mr. Hyde': zhCN.choices.hyde,
    'Draw 1 card': zhCN.choices.drawOne, Skip: zhCN.choices.skip,
  };
  let label = String(value ?? '');
  if (Object.hasOwn(direct, label)) return direct[label];
  label = label.replace(/^迷雾标记 @ 格 #(\d+)$/, '迷雾标记（格 #$1）');
  for (const [key, name] of Object.entries(zhCN.fighters)) {
    label = label.replace(new RegExp(`\\b${key}\\b`, 'g'), name);
  }
  return label.replace(/\bBoost\b/gi, '增益').replace(/\bRage\b/gi, '怒气')
    .replace(/\s*\((Pelt|Blade|Wolfsbane)\)/g, '');
}

// app.mjs 的旧入口接收单个本地化键及双语值。
export function localizedCardValue(key, value) {
  return cardValue({ localization: { [key]: value } }, key);
}
