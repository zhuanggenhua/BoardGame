export function createMatch(options: Record<string, unknown>): any;
export function advanceMatch(match: any): unknown;
export function submitChoice(match: any, choice: Record<string, unknown>): unknown;
export function resignMatch(match: any, playerId: string): void;
export function getMatchSnapshot(match: any, viewerPlayerId?: string | null): any;
export function applyDamageToFighter(match: any, options: { target: any; amount: number; source?: any; isCombatDamage?: boolean }): number;
