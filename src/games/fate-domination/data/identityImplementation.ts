export const IMPLEMENTED_MASTER_IDS = new Set(['m_waver', 'm_kirei']);
export const IMPLEMENTED_SERVANT_IDS = new Set([
    'servant-saber',
    'servant-cu-chulainn',
    'servant-medusa',
    'servant-rider',
    'servant-berserker',
]);

export const FATE_MAX_AI_SEATS = Math.min(IMPLEMENTED_MASTER_IDS.size, IMPLEMENTED_SERVANT_IDS.size);
