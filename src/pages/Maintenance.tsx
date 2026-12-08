import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Hammer, ArrowLeft } from 'lucide-react';
import { SEO } from '../components/common/SEO';
import { PlatformButton } from '../components/common/ui';
import './platform-status-page.css';

export const MaintenancePage = () => {
    const navigate = useNavigate();
    const { t } = useTranslation('common');
    return <main className="platform-status-page" style={{ minHeight: 'var(--runtime-viewport-height, 100vh)' }}>
        <SEO title={t('maintenance.seoTitle')} description={t('maintenance.seoDescription')} noIndex />
        <section className="platform-status-card">
            <Hammer size={40} aria-hidden="true" />
            <h1>{t('maintenance.title')}</h1>
            <p>{t('maintenance.subtitle')}</p>
            <p>{t('maintenance.description')}<br />{t('maintenance.note')}</p>
            <PlatformButton variant="lime-3d" onClick={() => navigate('/')}><ArrowLeft size={16} /> {t('maintenance.backHome')}</PlatformButton>
            <small>{t('maintenance.status')}</small>
        </section>
    </main>;
};
export default MaintenancePage;
