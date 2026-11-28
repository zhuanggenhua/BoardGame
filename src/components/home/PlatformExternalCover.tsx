import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff } from 'lucide-react';
import { resolveUgcAssetUrl } from '../../lib/ugcAssetUrl';

/** 目录与详情共用缺失或加载失败的封面状态。 */
export function PlatformExternalCover({ coverUrl }: { name: string; coverUrl?: string }) {
    const { t } = useTranslation('lobby');
    const [failedUrl, setFailedUrl] = useState<string>();
    return coverUrl && failedUrl !== coverUrl ? <img src={resolveUgcAssetUrl(coverUrl)} alt="" onError={() => setFailedUrl(coverUrl)} /> : <span className="platform-external-art">
        <ImageOff size={30} strokeWidth={1.5} aria-hidden="true" />
        <span>{t('platform.externalGamePage.coverUnavailable')}</span>
    </span>;
}
