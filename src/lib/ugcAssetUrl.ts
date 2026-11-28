import { UGC_API_URL } from '../config/server';

/** 投稿资源的相对路径以 UGC 后端为基准；同源网页保留相对路径。 */
export function resolveUgcAssetUrl(url: string, apiUrl = UGC_API_URL): string {
    if (!url.startsWith('/assets/ugc/') || !/^https?:\/\//i.test(apiUrl)) return url;
    return new URL(url, apiUrl).href;
}
