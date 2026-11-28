import { describe, expect, it } from 'vitest';
import { resolveUgcAssetUrl } from '../ugcAssetUrl';
describe('投稿封面地址', () => {
    it('分离部署指向后端，保留参数；同源和外部地址不变', () => {
        expect(resolveUgcAssetUrl('/assets/ugc/a/cover.webp?v=1', 'http://example.test/ugc')).toBe('http://example.test/assets/ugc/a/cover.webp?v=1');
        expect(resolveUgcAssetUrl('/assets/ugc/a/cover.webp', '/ugc')).toBe('/assets/ugc/a/cover.webp');
        expect(resolveUgcAssetUrl('https://example.test/x.webp', 'http://example.test/ugc')).toBe('https://example.test/x.webp');
    });
});
