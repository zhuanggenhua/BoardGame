import Markdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PlatformButton } from '../components/common/ui';
import './platform-sdk-guide.css';
import guide from '../../public/developers/external-room-sdk.md?raw';

export default function ExternalRoomSdkGuidePage() {
    const { t } = useTranslation('lobby');
    const navigate = useNavigate();

    return <main className="platform-sdk-guide min-h-dvh font-sans">
        <div className="mx-auto max-w-4xl px-5 pb-16 pt-6 sm:px-10">
            <PlatformButton onClick={() => navigate('/?section=upload')} className="mb-6 inline-flex min-h-11 items-center gap-2 px-4 font-semibold">
                <span aria-hidden="true">←</span>{t('platform.upload')}
            </PlatformButton>
            <article lang="zh-CN" className="min-w-0 break-words leading-relaxed
                [&_h1]:mb-5 [&_h1]:text-2xl [&_h1]:font-bold sm:[&_h1]:text-3xl
                [&_h2]:mb-3 [&_h2]:mt-9 [&_h2]:text-xl [&_h2]:font-bold
                [&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:text-lg [&_h3]:font-bold
                [&_h4]:mb-2 [&_h4]:font-bold
                [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mb-1
                [&_pre]:mb-4 [&_pre]:whitespace-pre-wrap [&_pre]:p-4
                [&_code]:text-sm
                [&_a]:underline [&_a]:underline-offset-4">
                <Markdown skipHtml>{guide}</Markdown>
            </article>
        </div>
    </main>;
}
