import { useEffect } from 'react';
import { UI_Z_INDEX } from '../../core';
import './home-boot-loading.css';

interface HomeBootLoadingScreenProps {
    title?: string;
    statusText?: string;
}

/**
 * 极简首页冷启动 React Suspense 过渡屏：
 * 与 index.html 的 #initial-loader 保持完全一致的极简版式，避免首屏切换闪跳。
 */
export const HomeBootLoadingScreen = ({
    title = '易桌游',
    statusText = '加载中…',
}: HomeBootLoadingScreenProps) => {
    useEffect(() => {
        const initialLoader = document.getElementById('initial-loader');
        if (initialLoader) {
            initialLoader.remove();
        }
    }, []);

    return (
        <div
            data-testid="loading-screen"
            data-loading-anchor="viewport"
            className="platform-home-loading h-[var(--runtime-viewport-height,100vh)] w-[var(--runtime-viewport-width,100vw)]"
            style={{ zIndex: UI_Z_INDEX.loading }}
        >
            <div className="platform-home-loading-inner" role="status">
                <svg className="platform-home-loading-logo" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 4h16v16H4V4zm2 2v4h4V6H6zm6 0v4h4V6h-4zm6 0v4h4V6h-4zM6 12v4h4v-4H6zm6 0v4h4v-4h-4zm6 0v4h4v-4h-4zM6 18v4h4v-4H6zm6 0v4h4v-4h-4zm6 0v4h4v-4h-4z" />
                </svg>
                <h2 className="platform-home-loading-title">{title}</h2>
                <div className="platform-home-loading-track" aria-hidden="true">
                    <div className="platform-home-loading-bar" />
                </div>
                <p className="platform-home-loading-status">{statusText}</p>
            </div>
        </div>
    );
};

export default HomeBootLoadingScreen;
