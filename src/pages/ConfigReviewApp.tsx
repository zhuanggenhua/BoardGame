import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../contexts/AuthContext';
import { ToastProvider } from '../contexts/ToastContext';
import { GlobalErrorBoundary } from '../components/system/GlobalErrorBoundary';
import { PlatformRouteTheme } from '../components/system/PlatformRouteTheme';
import { installGlobalErrorContextCapture } from '../lib/feedback/errorContext';
import { ConfigReviewRoutes } from './ConfigReviewRoutes';

function ConfigReviewContent() {
  useEffect(() => {
    installGlobalErrorContextCapture();
  }, []);

  return <ConfigReviewRoutes />;
}

export default function ConfigReviewApp() {
  return (
    <BrowserRouter>
      <PlatformRouteTheme />
      <GlobalErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <ConfigReviewContent />
          </AuthProvider>
        </ToastProvider>
      </GlobalErrorBoundary>
    </BrowserRouter>
  );
}
