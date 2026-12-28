import { getAssetCandidateUrls, getRuntimeImageCandidateUrls } from "../../../core/AssetLoader";
import { manorModelPath } from "./loadModel";

// Warm the same browser cache entries Three will request without decoding geometry.
export function prepareTable(
  explorers: readonly { explorerId: string; tokenAsset?: string }[], locale: string,
) {
  if (typeof WebGL2RenderingContext === "undefined") return;
  const links: HTMLLinkElement[] = [];
  const warm = (as: "image" | "fetch", href?: string) => {
    if (!href) return;
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = as;
    link.crossOrigin = "anonymous";
    link.setAttribute("fetchpriority", "low");
    link.href = href;
    document.head.appendChild(link);
    links.push(link);
  };
  for (const explorer of explorers) {
    if (explorer.tokenAsset) warm("image", getRuntimeImageCandidateUrls(explorer.tokenAsset, locale)[0]);
    warm("fetch", getAssetCandidateUrls(manorModelPath(explorer.explorerId))[0]);
  }
  warm("fetch", getAssetCandidateUrls(manorModelPath("manor-lamp"))[0]);
  return () => links.forEach(link => link.remove());
}
