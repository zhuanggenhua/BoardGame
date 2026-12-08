import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home, Map } from 'lucide-react';
import { SEO } from '../components/common/SEO';
import { PlatformButton } from '../components/common/ui';
import './platform-status-page.css';

export const NotFound = () => {
    const navigate = useNavigate();
    const { t } = useTranslation('common');
    return <main className="platform-status-page" style={{ minHeight: 'var(--runtime-viewport-height, 100vh)' }}>
        <SEO title={t('notFound.seoTitle')} description={t('notFound.seoDescription')} noIndex />
        <section className="platform-status-card">
            <Map size={40} aria-hidden="true" />
            <p className="platform-status-code">404</p>
            <h1>{t('notFound.headline')}</h1>
            <p>{t('notFound.headlineSub')}</p>
            <p>{t('notFound.description')}<br />{t('notFound.descriptionSub')}</p>
            <PlatformButton variant="lime-3d" onClick={() => navigate('/')}><Home size={16} /> {t('notFound.backHome')}</PlatformButton>
            <small>{t('notFound.footer')}</small>
        </section>
    </main>;
};
export default NotFound;
