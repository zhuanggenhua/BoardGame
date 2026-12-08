
import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";
import i18n from "../../lib/i18n";
import { applySystemDisplayThemeToDocument, readSystemDisplayThemePreference } from "./systemDisplayTheme";
import { PlatformButton } from "../common/ui";
import "../../pages/platform-status-page.css";
import { reportClientAutoFeedbackOnce } from "../../lib/feedback/clientAutoReport";
import { setLastErrorContext } from "../../lib/feedback/errorContext";
import { isStaleChunkError, reloadForStaleChunkOnce } from "../../lib/staleChunkReloadGuard";

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
    errorInfo: ErrorInfo | null;
}

export class GlobalErrorBoundary extends Component<Props, State> {
    public state: State = {
        hasError: false,
        error: null,
        errorInfo: null,
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error, errorInfo: null };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        applySystemDisplayThemeToDocument(readSystemDisplayThemePreference());
        const jsStack = error.stack;
        const componentStack = errorInfo.componentStack ?? undefined;
        const stack = [jsStack ?? '', componentStack ?? ''].filter(Boolean).join('\n');
        setLastErrorContext({
            message: error.message || 'React render error',
            name: error.name,
            stack,
            source: 'react.error_boundary',
            jsStack,
            componentStack,
        });
        if (isStaleChunkError(error)) {
            const reloaded = reloadForStaleChunkOnce('react-error-boundary', window, { failure: error });
            if (reloaded) {
                return;
            }
        }
        const signature = `react-error-boundary:${error.name}:${error.message}`;
        void reportClientAutoFeedbackOnce(signature, {
            content: `[auto][react.error_boundary] ${error.message || 'React render error'}`,
            autoReportKind: 'react-render-error',
            source: 'react-error-boundary',
            gameId: 'unknown',
            gameName: 'client',
            errorName: error.name || 'Error',
            errorMessage: error.message || 'React render error',
            errorSource: 'react.error_boundary',
            stack,
            jsStack,
            componentStack,
        });
        console.error("Uncaught error:", error, errorInfo);
        // Here you would log to Sentry
        // Sentry.captureException(error);
    }

    private handleReload = () => {
        window.location.reload();
    };

    private handleGoHome = () => {
        window.location.href = "/";
    };

    public render() {
        if (this.state.hasError) {
            const t = i18n.getFixedT(i18n.language || 'zh-CN', 'common');
            return (
                <main data-bg-friendly-screen="true" data-platform-prematch-surface="true" className="platform-status-page"
                    style={{ minHeight: 'var(--runtime-viewport-height, 100vh)' }}>
                    <section className="platform-status-card" role="alert">
                        <AlertTriangle size={40} aria-hidden="true" />
                        <h1>{t('errorBoundary.title')}</h1>
                        <p>{t('errorBoundary.description')}</p>
                        {import.meta.env.DEV && this.state.error && <pre className="platform-status-error">{this.state.error.toString()}</pre>}
                        <div className="platform-status-actions">
                            <PlatformButton variant="lime-3d" onClick={this.handleReload}><RefreshCw size={18} />{t('errorBoundary.reload')}</PlatformButton>
                            <PlatformButton onClick={this.handleGoHome}><Home size={18} />{t('errorBoundary.backHome')}</PlatformButton>
                        </div>
                    </section>
                </main>
            );
        }

        return this.props.children;
    }
}
