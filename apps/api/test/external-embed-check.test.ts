import { describe, expect, it } from 'vitest';
import { classifyFrameHeaders, publicV4 } from '../src/modules/ugc/external-embed-check';

describe('外站嵌入响应策略', () => {
    it('识别明确允许所有网站嵌入的 CSP', () => {
        expect(classifyFrameHeaders('', "default-src 'self'; frame-ancestors *").status).toBe('allowed');
    });
    it('阻止明确禁止的策略，遇到不能确定的来源时保持未知', () => {
        expect(classifyFrameHeaders('DENY', '').status).toBe('blocked');
        expect(classifyFrameHeaders('', "frame-ancestors 'none'").status).toBe('blocked');
        expect(classifyFrameHeaders('', "frame-ancestors 'self'").status).toBe('unknown');
        expect(classifyFrameHeaders('', "frame-ancestors *, frame-ancestors 'self'").status).toBe('unknown');
    });
    it('只允许安全探测公网地址，拒绝内网、回环和代理虚拟地址', () => {
        for (const address of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '169.254.169.254', '198.18.0.18', '::1']) {
            expect(publicV4(address)).toBe(false);
        }
        expect(publicV4('104.21.17.184')).toBe(true);
    });
});
