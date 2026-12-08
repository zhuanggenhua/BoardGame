import type { CriticalImageResolver } from '../../core/types';
export const unmatchedCriticalImageResolver: CriticalImageResolver = () => ({ critical: [], warm: [], phaseKey: 'unmatched' });
export default unmatchedCriticalImageResolver;
