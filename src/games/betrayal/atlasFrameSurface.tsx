import { getRuntimeImageCandidateUrls } from "../../core/AssetLoader";
import React from "react";

import { OptimizedImage } from "../../components/common/media/OptimizedImage";
import {
  buildDiscoveryAtlasImageStyle,
  type BetrayalDiscoveryAtlasVisual,
} from "./discoveryAtlas";
import {
  buildPossessionAtlasImageStyle,
  type BetrayalPossessionAtlasVisual,
} from "./possessionAtlas";

type PossessionAtlasFrameProps = {
  visual: BetrayalPossessionAtlasVisual;
  locale: string;
  alt: string;
  testId?: string;
};

export function PossessionAtlasFrame({
  visual,
  locale,
  alt,
  testId,
}: PossessionAtlasFrameProps) {
  const imgStyle = React.useMemo(
    () => buildPossessionAtlasImageStyle(visual),
    [visual],
  );

  return (
    <RevealImage key={locale + visual.image} asset={visual.image} locale={locale}
      style={imgStyle} alt={alt} testId={testId} />
  );
}

type DiscoveryAtlasFrameProps = {
  rapidReveal?: boolean;
  onRevealFallback?: () => void;
  showTitleWhileLoading?: boolean;
  visual: BetrayalDiscoveryAtlasVisual | BetrayalPossessionAtlasVisual;
  locale: string;
  alt: string;
  testId?: string;
  className?: string;
};

export function DiscoveryAtlasFrame({
  rapidReveal = false,
  onRevealFallback,
  showTitleWhileLoading = false,
  visual,
  locale,
  alt,
  testId,
  className = "",
}: DiscoveryAtlasFrameProps) {
  const imgStyle = React.useMemo(
    () => buildDiscoveryAtlasImageStyle(visual),
    [visual],
  );

  return (
    <div
      role="img"
      aria-label={alt}
      data-testid={testId}
      data-asset-src={visual.image}
      data-atlas-frame-index={visual.frameIndex}
      className={`relative overflow-hidden rounded-[10px] bg-[rgba(8,7,5,0.96)] shadow-[0_10px_24px_rgba(0,0,0,0.36)] ${className}`}
      style={{ aspectRatio: imgStyle.aspectRatio }}
    >
      {showTitleWhileLoading && (
        <span
          aria-hidden="true"
          className="absolute inset-3 flex items-center justify-center rounded-md border border-[#927349] bg-[#211c16] px-3 text-center font-serif text-2xl tracking-widest text-[#eadbb0]"
        >
          {alt}
        </span>
      )}
      {rapidReveal ? (
        <RevealImage key={locale + visual.image} asset={visual.image} locale={locale} style={imgStyle} alt={alt} onFallback={onRevealFallback} />
      ) : <OptimizedImage
        src={visual.image}
        loading="eager"
        fetchPriority="high"
        placeholder={!showTitleWhileLoading}
        locale={locale}
        alt={alt}
        data-asset-src={visual.image}
        data-atlas-frame-index={visual.frameIndex}
        draggable={false}
        className="absolute left-0 top-0 max-w-none select-none"
        style={imgStyle}
      />}
      <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-[rgba(227,206,170,0.16)]" />
    </div>
  );
}

// 快速翻牌共享同一张图集的浏览器解码缓存，避免每次换牌都重新创建 blob。
export function ManorImage({ src, locale, className, alt }: {
  src: string; locale: string; className?: string; alt: string;
}) {
  return <RevealImage key={locale + "/" + src} asset={src} locale={locale} alt={alt} className={className ?? ""} />;
}

function RevealImage({asset, locale, style, alt, onFallback, testId, className}: {
  asset: string; locale: string; className?: string; style?: React.CSSProperties; alt: string; onFallback?: () => void; testId?: string;
}) {
  const [urls] = React.useState(() => getRuntimeImageCandidateUrls(asset, locale));
  const [index, next] = React.useState(0);
  React.useEffect(() => {
    if (!urls[index]) onFallback?.();
  }, [index, urls, onFallback]);
  // 快速翻牌不阻塞结算。候选图全部失败时仍保留卡名，并交由共享组件在网络恢复后重试。
  if (!urls[index]) return <OptimizedImage src={asset} locale={locale} alt={alt}
    data-testid={testId} data-asset-src={asset} style={style}
    className={className ?? "absolute left-0 top-0 max-w-none select-none"}
    loading="eager" placeholder={false} draggable={false} />;
  return <img src={urls[index]} alt={alt} draggable={false}
    data-testid={testId} data-asset-src={asset}
    className={className ?? "absolute left-0 top-0 max-w-none select-none"}
    style={style} onError={() => next(i => i + 1)} />;
}
