import { afterEach, describe, expect, it } from 'vitest';
import { createAssetImageElement, setAssetsBaseUrl, setGameAssetBaseOverride } from '../../../core/AssetLoader';
import { resolveUnmatchedImages } from '../ui/asset-urls.mjs';
import { FE_SPRITES } from '../ui/unity-stage.mjs';

afterEach(() => { setGameAssetBaseOverride('unmatched'); setAssetsBaseUrl(); });

describe('无双对决图片资源', () => {
  it('将界面 HTML 和样式中的图片交给统一解析器', () => {
    setAssetsBaseUrl('https://assets.example/official');
    expect(resolveUnmatchedImages('<img src="/assets/unmatched/cards/Alice.png">')).toBe('<img src="https://assets.example/official/unmatched/cards/compressed/Alice.webp">');
  });
  it('已安装素材包切换后，动态资源使用最新本地目录', () => {
    setGameAssetBaseOverride('unmatched', '/installed/assets');
    expect(FE_SPRITES.logo).toBe('/installed/assets/unmatched/extracted-ui/landing/compressed/logo_Unmatched.webp');
    expect(FE_SPRITES.statsSubheader).toBe('/installed/assets/unmatched/extracted-ui/stats/compressed/frm_SubHeader.webp');
  });
  it('图片在已安装包加载失败时尝试远程资源', () => {
    setAssetsBaseUrl('https://assets.example/official');
    setGameAssetBaseOverride('unmatched', '/installed/assets');
    const image = createAssetImageElement('unmatched/cards/Alice.png');
    expect(image.getAttribute('src')).toContain('/installed/assets/unmatched/cards/compressed/Alice.webp');
    image.dispatchEvent(new Event('error'));
    expect(image.getAttribute('src')).toBe('https://assets.example/official/unmatched/cards/compressed/Alice.webp');
  });
});
