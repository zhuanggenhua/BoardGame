import type { CSSProperties } from 'react';
import './browser-compatibility-fallback.css';
import { AlertTriangle, ArrowLeft, RefreshCcw, Smartphone } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SEO } from '../components/common/SEO';
import type { BrowserCompatibilityReason, BrowserCompatibilityReport } from '../lib/browserCompatibility';

interface BrowserCompatibilityPageProps {
    report: BrowserCompatibilityReport;
    onContinueAnyway: () => void;
    onRetry: () => void;
}

const PAGE_COLORS = {
    panel: 'var(--platform-ui-surface, #fff)',
    panelBorder: 'var(--platform-ui-control-border, #656c73)',
    text: 'var(--platform-ui-text, #0b0c0e)',
    muted: 'var(--platform-ui-muted, #515860)',
    accent: 'var(--platform-ui-text, #0b0c0e)',
    danger: 'var(--platform-ui-error, #a51b32)',
};

const pageStyle: CSSProperties = {
    minHeight: 'var(--runtime-viewport-height, 100vh)',
    padding: 'calc(env(safe-area-inset-top) + 24px) 20px calc(env(safe-area-inset-bottom) + 24px)',
    background:
        'var(--platform-ui-input, #f6f7f3)',
    color: PAGE_COLORS.text,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    boxSizing: 'border-box',
};

const panelStyle: CSSProperties = {
    width: '100%',
    maxWidth: '760px',
    maxHeight: 'calc(var(--runtime-viewport-height, 100vh) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 48px)',
    padding: 'clamp(18px, 4vw, 28px)',
    borderRadius: '0',
    border: `1px solid ${PAGE_COLORS.panelBorder}`,
    background: PAGE_COLORS.panel,
    boxShadow: 'none',
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
    position: 'relative',
    zIndex: 1,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
};

const contentAreaStyle: CSSProperties = {
    flex: '1 1 auto',
    minHeight: 0,
    overflowY: 'auto',
    paddingRight: '4px',
};

const actionsWrapperStyle: CSSProperties = {
    flexShrink: 0,
    marginTop: '16px',
    paddingTop: '16px',
    borderTop: '1px solid var(--platform-ui-control-border, #656c73)',
    background: PAGE_COLORS.panel,
};

const badgeStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    padding: '7px 12px',
    borderRadius: '2px',
    border: '1px solid var(--platform-ui-control-border, #656c73)',
    background: 'var(--platform-ui-input, #f6f7f3)',
    color: PAGE_COLORS.accent,
    fontSize: '13px',
    fontWeight: 700,
    letterSpacing: '0.02em',
};

const buttonBaseStyle: CSSProperties = {
    minHeight: '44px',
    borderRadius: '2px',
    border: '1px solid transparent',
    padding: '12px 16px',
    fontSize: '15px',
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
};

const primaryButtonStyle: CSSProperties = {
    ...buttonBaseStyle,
    background: '#d5ff00',
    color: '#0b0c0e',
    border: '1px solid #0b0c0e',
    borderColor: 'var(--platform-ui-control-border, #0b0c0e)',
};

const secondaryButtonStyle: CSSProperties = {
    ...buttonBaseStyle,
    background: PAGE_COLORS.panel,
    color: PAGE_COLORS.text,
    borderColor: PAGE_COLORS.panelBorder,
};

const ghostButtonStyle: CSSProperties = {
    ...buttonBaseStyle,
    background: 'transparent',
    color: PAGE_COLORS.muted,
    borderColor: PAGE_COLORS.panelBorder,
};

const reasonKeyMap: Record<BrowserCompatibilityReason, string> = {
    'runtime-core': 'compatibility.reasonRuntimeCore',
    'game-resize-observer': 'compatibility.reasonResizeObserver',
};

export const BrowserCompatibilityPage = ({
    report,
    onContinueAnyway,
    onRetry,
}: BrowserCompatibilityPageProps) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useTranslation('common');

    const contextLabel = report.isAndroidWebView
        ? t('compatibility.contextWebView')
        : t('compatibility.contextBrowser');
    const currentBrowserLabel = report.browserVersion
        ? `${report.browserName} ${report.browserVersion}`
        : report.browserName;

    return (
        <div className="browser-compatibility-fallback" data-bg-friendly-screen="true" data-platform-prematch-surface="true" style={pageStyle}>
            <SEO
                title={t('compatibility.seoTitle')}
                description={t('compatibility.seoDescription')}
                noIndex
            />

            <section style={panelStyle}>
                <div style={contentAreaStyle}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
                        <span style={badgeStyle}>
                            <Smartphone size={14} />
                            {contextLabel}
                        </span>
                        <span style={{ ...badgeStyle, color: PAGE_COLORS.danger, background: 'var(--platform-ui-input, #f6f7f3)' }}>
                            <AlertTriangle size={14} />
                            {t('compatibility.badge')}
                        </span>
                    </div>

                    <div
                        style={{
                            marginBottom: '18px',
                            padding: '12px 14px',
                            borderRadius: '2px',
                            background: 'var(--platform-ui-input, #f6f7f3)',
                            border: '1px solid var(--platform-ui-control-border, #656c73)',
                            display: 'grid',
                            gap: '6px',
                        }}
                    >
                        <div style={{ fontSize: '13px', color: PAGE_COLORS.muted }}>
                            {t('compatibility.currentBrowser', { browser: currentBrowserLabel })}
                        </div>
                        <div style={{ fontSize: '13px', color: PAGE_COLORS.muted }}>
                            {t('compatibility.requiredVersions')}
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', marginBottom: '18px' }}>
                        <div
                            style={{
                                width: 'clamp(48px, 14vw, 56px)',
                                height: 'clamp(48px, 14vw, 56px)',
                                borderRadius: '2px',
                                background: 'var(--platform-ui-input, #f6f7f3)',
                                color: PAGE_COLORS.accent,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                            }}
                        >
                            <AlertTriangle size={28} />
                        </div>
                        <div>
                            <h1 style={{ margin: 0, fontSize: 'clamp(22px, 8vw, 42px)', lineHeight: 1.1, color: PAGE_COLORS.accent }}>
                                {t('compatibility.title')}
                            </h1>
                            <p style={{ margin: '10px 0 0', fontSize: '15px', lineHeight: 1.65, color: PAGE_COLORS.muted }}>
                                {t('compatibility.description')}
                            </p>
                        </div>
                    </div>

                    <div
                        style={{
                            marginBottom: '18px',
                            padding: '16px 18px',
                            borderRadius: '2px',
                            background: 'var(--platform-ui-input, #f6f7f3)',
                            border: '1px solid var(--platform-ui-control-border, #656c73)',
                        }}
                    >
                        <div style={{ fontSize: '14px', fontWeight: 700, color: PAGE_COLORS.accent, marginBottom: '8px' }}>
                            {t('compatibility.reasonTitle')}
                        </div>
                        <ul style={{ margin: 0, paddingLeft: '20px', color: PAGE_COLORS.text, lineHeight: 1.7 }}>
                            {report.reasons.map((reason) => (
                                <li key={reason}>{t(reasonKeyMap[reason])}</li>
                            ))}
                        </ul>
                    </div>

                    <div
                        style={{
                            marginBottom: '8px',
                            padding: '16px 18px',
                            borderRadius: '2px',
                            background: 'var(--platform-ui-input, #f6f7f3)',
                            border: '1px solid var(--platform-ui-control-border, #656c73)',
                        }}
                    >
                        <div style={{ fontSize: '14px', fontWeight: 700, color: PAGE_COLORS.accent, marginBottom: '8px' }}>
                            {t('compatibility.recommendationTitle')}
                        </div>
                        <div style={{ display: 'grid', gap: '8px', color: PAGE_COLORS.text, lineHeight: 1.7 }}>
                            <div>{t('compatibility.recommendationChrome')}</div>
                            <div>{t('compatibility.recommendationWebView')}</div>
                            <div>{t('compatibility.recommendationRetry')}</div>
                        </div>
                    </div>

                    <p style={{ margin: '18px 0 0', fontSize: '13px', lineHeight: 1.6, color: PAGE_COLORS.muted }}>
                        {t('compatibility.note')}
                    </p>
                </div>

                <div style={actionsWrapperStyle}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                        {location.pathname !== '/' ? (
                            <button type="button" style={secondaryButtonStyle} onClick={() => navigate('/')}>
                                <ArrowLeft size={16} />
                                {t('compatibility.backHome')}
                            </button>
                        ) : null}

                        <button type="button" style={primaryButtonStyle} onClick={onContinueAnyway}>
                            {t('compatibility.continueAnyway')}
                        </button>

                        <button type="button" style={ghostButtonStyle} onClick={onRetry}>
                            <RefreshCcw size={16} />
                            {t('compatibility.retry')}
                        </button>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default BrowserCompatibilityPage;
