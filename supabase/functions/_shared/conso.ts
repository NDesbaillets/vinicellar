// Consommation Claude et Gemini : chaque appel réussi est converti en dollars et noté dans public.api_conso,
// pour estimer le solde restant (api-suivi). S'active par un simple import : aucun appel n'est à modifier.
// Un échec de notation n'affecte jamais l'appel.
type Usage = Record<string, number | { web_search_requests?: number }>;
export type Conso = { fournisseur: "claude" | "gemini"; modele: string; usd: number };

// Tarifs publics en $ par million de jetons, relevés le 23.12.2026.
// shortcut: un seul tarif Gemini (3.8 Flash, texte et vidéo) et un tarif prudent pour tout Claude inconnu ; à revoir quand un tarif change.
function cout(modele: string, u: Usage, date: Date): Conso {
  const n = (k: string) => Number(u[k]) || 0;
  if (modele.startsWith("gemini")) {
    const [e, s] = date < new Date("2027-01-01T00:00:00Z") ? [0.75, 3.75] : [1.5, 7.5];
    const usd = ((n("promptTokenCount") + n("toolUsePromptTokenCount")) * e + (n("candidatesTokenCount") + n("thoughtsTokenCount")) * s) / 1e6;
    return { fournisseur: "gemini", modele, usd };
  }
  const [e, s, lu] = modele.startsWith("claude-haiku-5-5") ? [0.1, 0.5, 0.005] : modele.startsWith("claude-sonnet-5-5") ? [2, 10, 0.1] : [3, 15, 0.3];
  const recherches = (u.server_tool_use as { web_search_requests?: number } | undefined)?.web_search_requests ?? 0;
  const usd = (n("input_tokens") * e + n("cache_creation_input_tokens") * e * 1.25 + n("cache_read_input_tokens") * lu + n("output_tokens") * s) / 1e6 + recherches * 0.01;
  return { fournisseur: "claude", modele, usd };
}

/** Réponse JSON (Claude ou Gemini) ou flux SSE Claude → consommation, ou null si rien à compter. */
export function lireConso(corps: string, date = new Date()): Conso | null {
  let modele = "", usage: Usage = {}, vu = false;
  const morceaux = corps.startsWith("{") ? [corps] : corps.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5));
  for (const m of morceaux) {
    let j;
    try { j = JSON.parse(m); } catch { continue; }
    const msg = j.message ?? j; // message_start enveloppe le message
    modele = msg.model ?? j.modelVersion ?? modele;
    const u = msg.usage ?? j.usageMetadata;
    if (u) { Object.assign(usage, u); vu = true; } // message_delta complète message_start (valeurs cumulées)
  }
  return modele && vu ? cout(modele, usage, date) : null;
}

const appel = globalThis.fetch;

async function noter(res: Response) {
  const conso = lireConso((await res.text()).trim());
  const url = Deno.env.get("SUPABASE_URL"), cle = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!conso || !url || !cle) return;
  const r = await appel(`${url}/rest/v1/api_conso`, {
    method: "POST", headers: { apikey: cle, Authorization: "Bearer " + cle, "Content-Type": "application/json" }, body: JSON.stringify(conso),
  });
  if (!r.ok) console.warn("conso", r.status);
}

globalThis.fetch = async (entree: RequestInfo | URL, init?: RequestInit) => {
  const res = await appel(entree, init);
  const cible = String(entree instanceof Request ? entree.url : entree);
  if (res.ok && /^https:\/\/(api\.anthropic\.com\/v1\/messages|generativelanguage\.googleapis\.com\/.*:(streamG|g)enerateContent)/.test(cible)) {
    const tache = noter(res.clone()).catch((e) => console.warn("conso", (e as Error).message));
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil(tache);
  }
  return res;
};
