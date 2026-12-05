export const FROZEN_ASSET_METADATA: string;
export function isRuntimeAssetMetadata(relative: string): boolean;
export function resolveFrozenAssetMetadata(root: string, pathname: string): string | null;
