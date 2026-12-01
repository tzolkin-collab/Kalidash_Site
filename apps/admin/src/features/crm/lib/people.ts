import type { Lifecycle } from '../../../shared/domain';

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = { LEAD: 'Lead', PROSPECT: 'Em negociação', CLIENT: 'Cliente', INACTIVE: 'Inativo' };
export const LIFECYCLE_TONE: Record<Lifecycle, 'neutral' | 'info' | 'warning' | 'success'> = { LEAD: 'info', PROSPECT: 'warning', CLIENT: 'success', INACTIVE: 'neutral' };

/** Iniciais para o avatar (até duas letras). */
