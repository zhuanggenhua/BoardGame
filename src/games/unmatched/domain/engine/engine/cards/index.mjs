import { registerConventions } from './conventions.mjs';
import { registerBatchSherlockBeowulfDracula } from './batch-sherlock-beowulf-dracula.mjs';
import { registerBatchInvisibleJekyllAliceLittleRedAli } from './batch-invisible-jekyll-alice-littlered-ali.mjs';

/**
 * 注册全部 142 个独特卡牌效果脚本。
 */
export function registerAllCardEffects(registry) {
  registerConventions(registry);
  registerBatchSherlockBeowulfDracula(registry);
  registerBatchInvisibleJekyllAliceLittleRedAli(registry);
}
