// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFeedbackClientContext, installClientDiagnosticCapture } from '../feedback/clientFeedbackContext';
import { projectFailedFeedbackAsset } from '../feedback/diagnosticPacketProjectionPolicy.mjs';
import { recordFeedbackResourceFailure } from '../feedback/resourceFailureDiagnostics';

afterEach(() => {
    vi.restoreAllMocks();
    delete (window as Window & { __BG_LAST_FAILED_RESOURCE__?: unknown }).__BG_LAST_FAILED_RESOURCE__;
});

describe('资源失败的反馈采集合同', () => {
    it('捕获官方卡图加载失败，移除查询参数并供手动反馈携带', () => {
        installClientDiagnosticCapture();
        const image = document.createElement('img');
        image.src = 'https://assets.easyboardgame.top/official/i18n/zh-CN/summonerwars/hero/frost/compressed/cards.webp?token=private-canary';
        document.body.appendChild(image);
        image.dispatchEvent(new Event('error'));
        const failedAsset = buildFeedbackClientContext().failedAsset;
        expect(failedAsset).toMatchObject({ path: '/assets/i18n/zh-CN/summonerwars/hero/frost/compressed/cards.webp' });
        expect(JSON.stringify(failedAsset)).not.toMatch(/token|private-canary|https:/);
        expect(projectFailedFeedbackAsset(failedAsset)).toEqual(failedAsset);
        image.remove();
    });

    it('外站和玩家私有地址不进入公共资源诊断', () => {
        installClientDiagnosticCapture();
        for (const source of ['https://other.example/private-player.png', '/play/private-player/avatar.png', '/assets/i18n/../private.png']) {
            const image = document.createElement('img');
            image.src = source;
            document.body.appendChild(image);
            image.dispatchEvent(new Event('error'));
            image.remove();
        }
        expect(buildFeedbackClientContext().failedAsset).toBeUndefined();
    });

    it('离屏预加载器也可记录失败，性能条目不可读时仍保留基础线索', () => {
        vi.spyOn(performance, 'getEntriesByName').mockImplementation(() => { throw new Error('timing unavailable'); });
        recordFeedbackResourceFailure('/assets/i18n/zh-CN/summonerwars/hero/frost/compressed/cards.webp');
        expect(buildFeedbackClientContext().failedAsset).toMatchObject({ path: '/assets/i18n/zh-CN/summonerwars/hero/frost/compressed/cards.webp' });
    });
});
