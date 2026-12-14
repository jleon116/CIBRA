// Los precios y beneficios viven en la tabla public.plans; aquí solo los tipos.
export type PlanCode = 'free' | 'plus' | 'total';

/** Respuesta del RPC get_my_entitlements(). */
export interface Entitlements {
  plan: PlanCode;
  shows_ads: boolean;
  priority_checks: boolean;
  extended_alerts: boolean;
  shared_protection: boolean;
  /** true si el plan viene de pertenecer al grupo de otra persona. */
  via_group: boolean;
  plan_expires_at: string | null;
  ad_free_until: string | null;
  rewards: string[];
}

export function formatCOP(value: number): string {
  return `$ ${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(value)} COP`;
}
