// 同时兼容本地化文本的命名参数与原版位置参数。
export function formatWinnerBanner(template, winnerName) {
  return String(template).replace(/\{(?:player|0)\}/g, () => String(winnerName));
}
