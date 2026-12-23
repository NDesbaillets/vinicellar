// Lecture des réponses des fournisseurs : fonctions pures, testées dans lib_test.ts.
export type Etat = "ok" | "alerte" | "panne" | "inconnu";
export type Releve = { etat: Etat; detail: string };

const usd = (n: number) => n.toFixed(2) + " $";
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Consommation d'un quota : alerte à 80 %, panne à 100 %. */
export function quota(used: unknown, limit: unknown, fmt: (n: number) => string): Releve {
  const u = num(used), l = num(limit);
  if (u === null) return { etat: "inconnu", detail: "Réponse du fournisseur non reconnue." };
  if (l === null || l <= 0) return { etat: "ok", detail: `${fmt(u)} consommés, sans plafond` };
  return { etat: u >= l ? "panne" : u >= 0.8 * l ? "alerte" : "ok", detail: `${fmt(u)} sur ${fmt(l)}` };
}

// deno-lint-ignore no-explicit-any
export const apify = (b: any) => quota(b?.data?.current?.monthlyUsageUsd, b?.data?.limits?.maxMonthlyUsageUsd, usd);

// deno-lint-ignore no-explicit-any
export function tavily(b: any) {
  const credits = (n: number) => `${n} crédits`;
  return b?.account?.plan_limit != null ? quota(b.account.plan_usage, b.account.plan_limit, credits) : quota(b?.key?.usage, b?.key?.limit, credits);
}

export function solde(reste: unknown, seuil: number): Releve {
  const r = num(reste);
  if (r === null) return { etat: "inconnu", detail: "Réponse du fournisseur non reconnue." };
  return { etat: r <= 0 ? "panne" : r < seuil ? "alerte" : "ok", detail: `Solde ${usd(r)}` };
}

/** Rapport de coûts Anthropic : « amount » est en cents, en chaîne décimale. */
// deno-lint-ignore no-explicit-any
export function coutUsd(pages: any[]): number {
  let cents = 0;
  for (const p of pages) for (const b of p?.data ?? []) for (const r of b?.results ?? []) cents += Number(r.amount) || 0;
  return cents / 100;
}

/** Refus d'un appel : crédit épuisé, quota ou clé. */
export function refus(status: number, corps: string): Releve {
  if (/credit balance|billing|exhausted balance/i.test(corps)) return { etat: "panne", detail: "Crédit épuisé ou facturation bloquée." };
  if (status === 401 || status === 403) return { etat: "panne", detail: `Clé refusée (HTTP ${status}).` };
  if (status === 429) return { etat: "alerte", detail: "Quota ou débit atteint (HTTP 429)." };
  return { etat: "alerte", detail: `Ne répond pas correctement (HTTP ${status}).` };
}
