import React from "react";
import { DiscoveryAtlasFrame } from "./atlasFrameSurface";
import "./discoveryCard.css";

type DiscoveryCardProps = Pick<React.ComponentProps<typeof DiscoveryAtlasFrame>,
  "visual" | "locale" | "alt" | "testId" | "className"> & {
    presentationId?: string | null;
    step?: number;
    onBuried?: () => void;
  };

// 同一图集只解码一次。步号改变只重播翻牌，不重建图片或提交规则命令。
export function DiscoveryCard({ presentationId, step, onBuried, ...face }: DiscoveryCardProps) {
  const imageKey = face.locale + "/" + face.visual.image;
  const [loaded, setLoaded] = React.useState<string>();
  const frame = React.useRef<HTMLDivElement>(null);
  const ready = imageKey === loaded;
  const reveal = React.useCallback(() => setLoaded(imageKey), [imageKey]);
  React.useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const image = element.querySelector("img");
    if (image?.complete && image.naturalWidth) setLoaded(imageKey);
    for (const animation of element.getAnimations?.() ?? []) {
      animation.cancel();
      animation.play();
    }
  }, [presentationId, step, imageKey, face.visual.frameIndex]);

  React.useEffect(() => {
    const element = frame.current;
    if (!element || !ready || !onBuried) return;
    const finish = (event: AnimationEvent) => {
      if (event.target === element && event.animationName === "discovery-bury") onBuried();
    };
    element.addEventListener("animationend", finish);
    return () => element.removeEventListener("animationend", finish);
  }, [ready, onBuried]);

  return (
    <div
      className="discovery-paper"
      ref={frame}
      data-loaded={ready}
      data-bury={!!onBuried}
      onLoadCapture={reveal}
    >
      <DiscoveryAtlasFrame {...face} rapidReveal showTitleWhileLoading onRevealFallback={reveal} />
    </div>
  );
}
