import './platform-guide.css';
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import type { TFunction } from 'i18next';
import { HelpCircle, Maximize2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useModalStack } from '../../contexts/ModalStackContext';
import { PlatformButton, PlatformDialogShell, PlatformIconButton } from '../common/ui';

export type OperationGuideSurface = 'web' | 'app';

type OperationGuideButtonVariant = 'classic' | 'book';

const operationGuideScreenshots = {
    web: { src: '/images/operation-guide/home-web-fab-annotated.png', width: 2160, height: 1080 },
    app: { src: '/images/operation-guide/home-app-fab-annotated.png', width: 540, height: 844 },
    game: { src: '/images/operation-guide/game-fab-annotated.png', width: 1920, height: 1080 },
    opponentPublicInfo: { src: '/images/operation-guide/opponent-public-info-annotated.png', width: 1920, height: 1080 },
    longPress: { src: '/images/operation-guide/mobile-long-press-annotated.png', width: 812, height: 375 },
} as const;

const operationGuideScreenshotAltKeys: Record<OperationGuideSurface, string> = {
    web: 'hud.operationGuide.visual.webFabImageAlt',
    app: 'hud.operationGuide.visual.appFabImageAlt',
};

interface OperationGuideScreenshotFigureProps {
    isPlatform: boolean;
    t: TFunction;
    surface: OperationGuideSurface;
    onZoom: (screenshot: OperationGuideZoomScreenshot, trigger: HTMLButtonElement) => void;
}

interface OperationGuideZoomScreenshot {
    src: string;
    alt: string;
}

interface OperationGuideZoomableImageProps {
    image: { src: string; width: number; height: number };
    alt: string;
    testId: string;
    onZoom: OperationGuideScreenshotFigureProps['onZoom'];
    isPlatform: boolean;
}

const OperationGuideZoomableImage = ({
    image,
    alt,
    testId,
    onZoom,
    isPlatform,
}: OperationGuideZoomableImageProps) => {
    const { t } = useTranslation('game');
    const [failed, setFailed] = useState(false);
    return (
    <button
        type="button"
        className={`relative block w-full cursor-zoom-in overflow-hidden bg-transparent text-left ${isPlatform ? 'platform-guide-zoom-trigger' : 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4dfb8]'}`}
        aria-label={failed ? String(t('hud.operationGuide.visual.retryImage')) : alt}
        data-testid={`${testId}-zoom-trigger`}
        onClick={event => failed ? setFailed(false) : onZoom({ src: image.src, alt }, event.currentTarget)}
    >
        {failed ? <span role="alert" className="block p-6 text-center text-sm">{t('hud.operationGuide.visual.loadFailed')} <span className="underline">{t('hud.operationGuide.visual.retryImage')}</span></span> : <img
            className="block w-full object-contain"
            src={image.src}
            width={image.width}
            height={image.height}
            alt={alt}
            loading="eager"
            draggable={false}
            onError={() => setFailed(true)}
            data-testid={testId}
        />}
        {!failed && <span aria-hidden="true" className={`pointer-events-none absolute right-2 top-2 grid h-8 w-8 place-items-center ${isPlatform ? 'platform-guide-zoom-badge' : 'border-2 border-black bg-white text-black shadow-sm'}`}><Maximize2 size={16}/></span>}
    </button>
    );
};

const OperationGuideScreenshotFigure = ({ t, surface, onZoom, isPlatform }: OperationGuideScreenshotFigureProps) => {
    const homeScreenshotAlt = String(t(operationGuideScreenshotAltKeys[surface]));
    const gameScreenshotAlt = String(t('hud.operationGuide.visual.gameFabImageAlt'));
    const opponentPublicInfoAlt = String(t('hud.operationGuide.visual.opponentPublicInfoImageAlt'));
    const longPressScreenshotAlt = String(t('hud.operationGuide.visual.longPressImageAlt'));

    return (
        <div
            className="grid gap-3"
            data-testid="operation-guide-annotated-screenshot"
        >
            <figure
                className="overflow-hidden rounded-lg bg-black/10"
                data-testid="operation-guide-long-press-figure"
            >
                <OperationGuideZoomableImage
                    image={operationGuideScreenshots.longPress}
                    alt={longPressScreenshotAlt}
                    testId="operation-guide-real-screenshot-long-press"
                    onZoom={onZoom}
                    isPlatform={isPlatform}
                />
            </figure>

            <figure
                className="overflow-hidden rounded-lg bg-black/10"
                data-testid="operation-guide-opponent-public-info-screenshot"
            >
                <OperationGuideZoomableImage
                    image={operationGuideScreenshots.opponentPublicInfo}
                    alt={opponentPublicInfoAlt}
                    testId="operation-guide-real-screenshot-opponent-public-info"
                    onZoom={onZoom}
                    isPlatform={isPlatform}
                />
            </figure>

            {!isPlatform && <figure
                className="overflow-hidden rounded-lg bg-black/10"
                data-testid="operation-guide-home-fab-screenshot"
            >
                <OperationGuideZoomableImage
                    image={operationGuideScreenshots[surface]}
                    alt={homeScreenshotAlt}
                    testId="operation-guide-real-screenshot-home-fab"
                    onZoom={onZoom}
                    isPlatform={isPlatform}
                />
            </figure>}

            <figure
                className="overflow-hidden rounded-lg bg-black/10"
                data-testid="operation-guide-game-fab-screenshot"
            >
                <OperationGuideZoomableImage
                    image={operationGuideScreenshots.game}
                    alt={gameScreenshotAlt}
                    testId="operation-guide-real-screenshot-game-fab"
                    onZoom={onZoom}
                    isPlatform={isPlatform}
                />
            </figure>
        </div>
    );
};

interface OperationGuideModalProps {
    visualStyle?: 'classic' | 'platform';
    t: TFunction;
    close: () => void;
    closeOnBackdrop: boolean;
    surface: OperationGuideSurface;
}

const OperationGuideModal = ({
    t,
    close,
    closeOnBackdrop,
    surface,
    visualStyle = 'classic',
}: OperationGuideModalProps) => {
    const isPlatform = visualStyle === 'platform';
    const GuideShell = isPlatform ? PlatformDialogShell : 'section';
    const CloseButton = isPlatform ? PlatformIconButton : 'button';
    const SizeButton = isPlatform ? PlatformButton : 'button';
    const [zoomScreenshot, setZoomScreenshot] = useState<OperationGuideZoomScreenshot | null>(null);
    const [originalSize, setOriginalSize] = useState(false);
    const sizeVariant = originalSize ? 'lime-bevel' : 'surface';
    const zoomReturnFocus = useRef<HTMLElement | null>(null);
    const restoreZoomFocus = useRef(false);
    useLayoutEffect(() => {
        if (!zoomScreenshot && restoreZoomFocus.current) {
            restoreZoomFocus.current = false;
            zoomReturnFocus.current?.focus({ preventScroll: true });
        }
    }, [zoomScreenshot]);
    const openZoomScreenshot: OperationGuideScreenshotFigureProps['onZoom'] = (screenshot, trigger) => {
        zoomReturnFocus.current = trigger;
        setOriginalSize(false);
        setZoomScreenshot(screenshot);
    };
    const closeZoomScreenshot = () => {
        restoreZoomFocus.current = true;
        setZoomScreenshot(null);
    };

    return (
        <>
            <div
                className={`fixed inset-0 ${isPlatform ? 'platform-modal-scrim' : 'bg-black/55 backdrop-blur-sm'}`}
                data-testid="operation-guide-backdrop"
                onClick={closeOnBackdrop ? close : undefined}
            />
            <div className="pointer-events-none fixed inset-0 flex items-center justify-center px-3 py-[max(1rem,env(safe-area-inset-top))]" aria-hidden={Boolean(zoomScreenshot)} style={{ visibility: zoomScreenshot ? 'hidden' : undefined }}>
                <GuideShell
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="operation-guide-title"
                    className={`pointer-events-auto flex w-[min(66rem,calc(100vw-1.5rem))] flex-col overflow-hidden ${isPlatform ? 'platform-guide-dialog' : 'max-h-[min(88vh,46rem)] rounded-2xl border border-[#d4b36f]/70 bg-[#f8efdb] text-[#3f2c1c] shadow-[0_24px_70px_rgba(0,0,0,0.42)]'}`}
                    data-testid="operation-guide-modal"
                    data-visual-style={visualStyle}
                >
                    <header className={`flex justify-between gap-4 px-4 py-4 sm:px-5 ${isPlatform ? 'platform-guide-header' : 'items-start border-b border-[#c7aa76]/45 bg-[#4b311f] text-[#fff4dc]'}`}>
                        <div className="min-w-0">
                            <h2 id="operation-guide-title" className="text-xl font-black tracking-wide sm:text-2xl">
                                {t('hud.operationGuide.title')}
                            </h2>
                        </div>
                        <CloseButton
                            type="button"
                            className={isPlatform ? 'platform-guide-close' : 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#f4dfb8]/30 bg-white/8 text-[#fff4dc] transition hover:bg-white/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4dfb8]'}
                            aria-label={String(t('hud.actions.close'))}
                            data-testid="operation-guide-close"
                            onClick={close}
                        >
                            <X size={20} />
                        </CloseButton>
                    </header>

                    <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" data-testid="operation-guide-scroll-body">
                        {isPlatform && <section className="platform-guide-intro" aria-label={String(t('hud.operationGuide.platform.title'))}>
                            <div>
                                <h3>{t('hud.operationGuide.platform.settingsTitle')}</h3>
                                <p>{t('hud.operationGuide.platform.settingsBody')}</p>
                            </div>
                            <h3>{t('hud.operationGuide.platform.gameImages')}</h3>
                            <p>{t('hud.operationGuide.platform.zoomHint')}</p>
                        </section>}
                        <OperationGuideScreenshotFigure t={t} surface={surface} onZoom={openZoomScreenshot} isPlatform={isPlatform} />
                    </div>
                </GuideShell>
            </div>
            {zoomScreenshot ? (
                <div
                    className={`fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 ${isPlatform ? 'platform-guide-viewer' : 'bg-[#0b0c0e]'}`}
                    data-visual-style={visualStyle}
                    data-testid="operation-guide-image-viewer"
                    onKeyDown={event => {
                        if (event.key === 'Tab') {
                            const targets=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]'));
                            const first=targets[0], last=targets[targets.length-1];
                            if (event.shiftKey && document.activeElement===first) {event.preventDefault();last?.focus();}
                            else if (!event.shiftKey && document.activeElement===last) {event.preventDefault();first?.focus();}
                        }
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            closeZoomScreenshot();
                        }
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-label={String(t('hud.operationGuide.visual.zoomDialogLabel'))}
                    onClick={closeZoomScreenshot}
                >
                    <GuideShell
                        className={`relative flex w-full max-w-6xl flex-col ${isPlatform ? 'platform-guide-viewer-shell' : 'max-h-[calc(100vh-1.5rem)] gap-3'}`}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className={`flex items-center justify-between ${isPlatform ? 'platform-guide-viewer-toolbar' : 'text-white'}`}>
                            <SizeButton type="button" data-testid="operation-guide-image-viewer-size" aria-pressed={originalSize}
                                {...(isPlatform ? { variant: sizeVariant } : {})}
                                className={isPlatform ? 'platform-guide-size' : 'min-h-11 border border-white/40 px-4 text-sm text-white'}
                                onClick={() => setOriginalSize(value => !value)}>
                                {t(originalSize ? 'hud.operationGuide.visual.fitScreen' : 'hud.operationGuide.visual.originalSize')}
                            </SizeButton>
                            <CloseButton
                                type="button"
                                className={isPlatform ? 'platform-guide-close' : 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/12 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'}
                                aria-label={String(t('hud.actions.close'))}
                                data-testid="operation-guide-image-viewer-close"
                                autoFocus
                                onClick={closeZoomScreenshot}
                            >
                                <X size={20} />
                            </CloseButton>
                        </div>
                        {originalSize && <p className={isPlatform ? 'platform-guide-viewer-hint' : 'text-sm text-white/80'}>{t('hud.operationGuide.visual.scrollOriginal')}</p>}
                        <div className={`w-full overflow-auto ${isPlatform ? 'platform-guide-viewer-image-frame' : 'max-h-[calc(100dvh-6.5rem)] bg-black'}`} tabIndex={0}>
                        <img
                            className={isPlatform ? 'platform-guide-viewer-image' : 'block max-h-[calc(100dvh-6.5rem)] w-full border border-white/20 object-contain'}
                            style={originalSize ? {width:'auto',maxWidth:'none',maxHeight:'none'} : undefined}
                            src={zoomScreenshot.src}
                            draggable={false}
                            alt={zoomScreenshot.alt}
                            data-testid="operation-guide-image-viewer-image"
                        />
                        </div>
                    </GuideShell>
                </div>
            ) : null}
        </>
    );
};

interface OperationGuideButtonProps {
    visualStyle?: 'classic' | 'platform';
    onOpen?: () => void;
    surface: OperationGuideSurface;
    variant?: OperationGuideButtonVariant;
    className?: string;
    style?: CSSProperties;
    iconSize?: number | string;
    dataTestId?: string;
}

export const OperationGuideButton = ({
    onOpen,
    surface,
    variant = 'classic',
    visualStyle = 'classic',
    className = '',
    style,
    iconSize,
    dataTestId = 'operation-guide-entry',
}: OperationGuideButtonProps) => {
    const { t } = useTranslation('game');
    const { openModal, closeModal } = useModalStack();
    const modalIdRef = useRef<string | null>(null);
    const label = visualStyle === 'platform'
        ? String(t('hud.actions.guideShort', { defaultValue: '指南' }))
        : String(t('hud.actions.operationGuide'));
    const resolvedIconSize = iconSize ?? (variant === 'book' ? 18 : 16);
    const variantClassName = variant === 'book'
        ? 'group flex h-full w-full items-center justify-end border-0 bg-transparent p-0 font-serif font-bold text-[#2f2116] transition-colors hover:text-[#6d3d20] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e1c36c]/70'
        : 'group relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap text-parchment-base-text hover:text-[#2c2216] cursor-pointer font-bold text-sm tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-parchment-brown/50';

    const handleOpen = (event: MouseEvent<HTMLButtonElement>) => {
        const trigger = event.currentTarget;
        onOpen?.();
        if (modalIdRef.current) {
            closeModal(modalIdRef.current);
            modalIdRef.current = null;
        }

        modalIdRef.current = openModal({
            id: 'operation-guide-modal',
            closeOnBackdrop: true,
            closeOnEsc: true,
            lockScroll: true,
            onClose: () => {
                modalIdRef.current = null;
                if (visualStyle === 'platform' && trigger.isConnected) trigger.focus({ preventScroll: true });
            },
            render: ({ close, closeOnBackdrop }) => (
                <OperationGuideModal
                    t={t}
                    close={close}
                    closeOnBackdrop={closeOnBackdrop}
                    surface={surface}
                    visualStyle={visualStyle}
                />
            ),
        });
    };

    return (
        <button
            type="button"
            className={`${variantClassName} ${className}`.trim()}
            style={style}
            data-testid={dataTestId}
            aria-label={label}
            title={label}
            onClick={handleOpen}
        >
            {variant === 'classic'
                ? <Maximize2 size={resolvedIconSize} aria-hidden="true" />
                : <HelpCircle size={resolvedIconSize} aria-hidden="true" />}
            <span className="relative z-10">{label}</span>
            {variant === 'classic' ? <span className="underline-center" /> : null}
        </button>
    );
};
