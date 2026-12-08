import { getOptimizedImageUrls } from '../../../core/AssetLoader';

// 旧版界面包含 HTML 字符串；统一在输出时交给项目图片解析器。
export function resolveUnmatchedImages(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/\/assets\/unmatched\/[^\s"'`<>\)]+?\.(?:png|jpe?g|webp)/gi, path =>
    getOptimizedImageUrls(path.slice('/assets/'.length)).webp);
}
