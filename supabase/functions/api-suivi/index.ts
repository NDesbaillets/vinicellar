// Suivi des services externes : interroge chaque fournisseur avec les secrets du projet, enregistre un relevé (api_releves)
// et envoie un push aux administrateurs quand un service passe en alerte ou en panne. Aucune clé ne sort de la fonction.
// Appelée chaque jour par pg_cron (en-tête x-suivi-key) ou par un administrateur connecté (verify_jwt = false, contrôle ici).
// Secrets facultatifs : ANTHROPIC_ADMIN_KEY (dépense Claude), FAL_ADMIN_KEY (solde fal.ai).
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import webpush from "npm:web-push@3.6.7";
import { apify, coutUsd, type Releve, refus, solde, tavily } from "./lib.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const env = (n: string) => Deno.env.get(n)?.trim() || "";
const ORIGINS = ["https://vinicellar.ch", "https://www.vinicellar.ch"];

const cors = (req: Request) => {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin",
  };
};
const reply = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

const call = (url: string, init: RequestInit = {}) => fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000), ...init });

/** Appel attendu en JSON ; tout refus est traduit par refus(). */
async function lire(url: string, init: RequestInit, ok: (body: unknown) => Releve): Promise<Releve> {
  const res = await call(url, init);
  return res.ok ? ok(await res.json()) : refus(res.status, await res.text());
}

const absent = (secret: string): Releve => ({ etat: "inconnu", detail: `Secret ${secret} absent.` });

async function claude(): Promise<Releve> {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) return absent("ANTHROPIC_API_KEY");
  // Un appel d'un jeton : seul moyen de voir un crédit épuisé avec une clé ordinaire.
  const ping = await lire("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
  }, () => ({ etat: "ok", detail: "Répond." }));
  const adminKey = env("ANTHROPIC_ADMIN_KEY");
  if (ping.etat !== "ok") return ping;
  const { data: r } = await admin.from("api_recharge").select("montant_usd, le").maybeSingle();
  if (!adminKey || !r) return { etat: "ok", detail: `Répond. Solde non lisible (${!adminKey ? "ANTHROPIC_ADMIN_KEY absent" : "saisir la dernière recharge"}).` };
  const pages: unknown[] = [];
  let page = "";
  // shortcut: 24 pages de 31 jours, soit deux ans après la recharge ; au-delà, saisir une nouvelle recharge.
  for (let i = 0; i < 24; i++) {
    const res = await call(`https://api.anthropic.com/v1/organizations/cost_report?starting_at=${r.le}T00:00:00Z&limit=31${page}`,
      { headers: { "x-api-key": adminKey, "anthropic-version": "2023-06-01" } });
    if (!res.ok) return { etat: "ok", detail: `Répond. Coûts illisibles (HTTP ${res.status}).` };
    const body = await res.json();
    pages.push(body);
    if (!body.has_more) break;
    page = "&page=" + encodeURIComponent(body.next_page);
  }
  const s = solde(Number(r.montant_usd) - coutUsd(pages), 5);
  return { etat: s.etat, detail: `${s.detail} (estimé depuis la recharge du ${r.le.split("-").reverse().join(".")})` };
}

async function gemini(): Promise<Releve> {
  const key = env("GEMINI_API_KEY");
  if (!key) return absent("GEMINI_API_KEY");
  const api = "https://generativelanguage.googleapis.com/v1beta/models/";
  const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
  const ping = await lire(api + (env("GEMINI_MODEL") || "gemini-flash-latest") + ":generateContent", {
    method: "POST", headers, body: JSON.stringify({ contents: [{ parts: [{ text: "ok" }] }], generationConfig: { maxOutputTokens: 1 } }),
  }, () => ({ etat: "ok", detail: "Répond. Solde non lisible par API." }));
  if (ping.etat !== "ok") return ping;
  const repli = env("GEMINI_FALLBACK_MODEL") || "gemini-2.5-flash";
  const res = await call(api + repli, { headers });
  await res.body?.cancel();
  return res.ok ? ping : { etat: "alerte", detail: `Répond, mais le modèle de secours ${repli} n'existe plus (HTTP ${res.status}).` };
}

const SERVICES: { id: string; kinds: string[]; check: () => Promise<Releve> }[] = [
  { id: "claude", kinds: ["identify", "match", "sommelier", "recipe-search", "sorties-claude", "watch"], check: claude },
  { id: "gemini", kinds: ["sorties-gemini"], check: gemini },
  {
    id: "apify", kinds: ["sorties-apify"], check: async () => {
      const key = env("APIFY_TOKEN");
      return key ? await lire("https://api.apify.com/v2/users/me/limits", { headers: { Authorization: "Bearer " + key } }, apify) : absent("APIFY_TOKEN");
    },
  },
  {
    id: "fal", kinds: ["cutout", "recipe-studio"], check: async () => {
      const key = env("FAL_ADMIN_KEY");
      if (!key) return absent("FAL_ADMIN_KEY");
      return await lire("https://api.fal.ai/v1/account/billing?expand=credits", { headers: { Authorization: "Key " + key } },
        // deno-lint-ignore no-explicit-any
        (b: any) => solde(b?.credits?.current_balance, 3));
    },
  },
  {
    id: "tavily", kinds: ["sorties-tavily"], check: async () => {
      const key = env("TAVILY_API_KEY");
      return key ? await lire("https://api.tavily.com/usage", { headers: { Authorization: "Bearer " + key } }, tavily) : absent("TAVILY_API_KEY");
    },
  },
  {
    id: "maps", kinds: [], check: async () => {
      const key = env("GOOGLE_MAPS_ROUTES_API_KEY");
      if (!key) return absent("GOOGLE_MAPS_ROUTES_API_KEY");
      return await lire("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST", headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration", "Content-Type": "application/json" },
        body: JSON.stringify({ origin: { address: "Lausanne" }, destination: { address: "Nyon" }, travelMode: "DRIVE" }),
      }, () => ({ etat: "ok", detail: "Répond." }));
    },
  },
  {
    id: "resend", kinds: [], check: async () => {
      const key = env("RESEND_API_KEY");
      if (!key) return absent("RESEND_API_KEY");
      const res = await call("https://api.resend.com/domains", { headers: { Authorization: "Bearer " + key } });
      const corps = await res.text();
      // Une clé limitée à l'envoi est valide mais ne peut pas lister les domaines.
      return res.ok || corps.includes("restricted_api_key") ? { etat: "ok", detail: "Clé acceptée." } : refus(res.status, corps);
    },
  },
];

async function dernierSucces(id: string, kinds: string[]) {
  const dates: string[] = [];
  if (kinds.length) {
    const { data } = await admin.from("ai_calls").select("created_at").in("kind", kinds).eq("ok", true).order("created_at", { ascending: false }).limit(1);
    if (data?.[0]) dates.push(data[0].created_at);
  }
  if (id === "apify") {
    const { data } = await admin.from("recipe_imports").select("updated_at").eq("kind", "instagram").eq("status", "termine").order("updated_at", { ascending: false }).limit(1);
    if (data?.[0]) dates.push(data[0].updated_at);
  }
  return dates.sort().pop() ?? null;
}

/** Push aux administrateurs abonnés (mêmes abonnements et clés que les alertes de prix). */
async function alerter(lignes: string[]) {
  const { data: cfg } = await admin.rpc("watch_config");
  if (!cfg?.vapid_public || !cfg?.vapid_private) return;
  webpush.setVapidDetails("https://vinicellar.ch", cfg.vapid_public, cfg.vapid_private);
  const { data: admins } = await admin.from("profiles").select("id").eq("is_admin", true);
  const { data: subs } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").in("user_id", (admins ?? []).map((a) => a.id));
  const payload = JSON.stringify({ title: "Vinicellar · services", body: lignes.join("\n").slice(0, 300), url: "/app/api.html", tag: "vinicellar-api" });
  for (const s of subs ?? []) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 }); }
    catch (e) { console.warn("push", (e as { statusCode?: number }).statusCode); }
  }
}

async function relever() {
  const { data: avant } = await admin.from("api_releves").select("service, etat").order("created_at", { ascending: false }).limit(SERVICES.length);
  const releves = await Promise.all(SERVICES.map(async ({ id, kinds, check }) => {
    const r = await check().catch((e): Releve => {
      console.error("api-suivi", id, (e as Error).message);
      return { etat: "alerte", detail: "Injoignable (délai ou réseau)." };
    });
    return { service: id, ...r, dernier_succes: await dernierSucces(id, kinds) };
  }));
  const { error } = await admin.from("api_releves").insert(releves);
  if (error) throw error;
  await admin.from("api_releves").delete().lt("created_at", new Date(Date.now() - 90 * 86_400_000).toISOString());
  // Un push au changement d'état seulement, pas chaque jour.
  const nouveaux = releves.filter((r) => (r.etat === "alerte" || r.etat === "panne") && avant?.find((a) => a.service === r.service)?.etat !== r.etat);
  if (nouveaux.length) await alerter(nouveaux.map((r) => `${r.service} : ${r.detail}`));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return reply(req, { error: "method" }, 405);
  const key = req.headers.get("x-suivi-key");
  if (key) {
    const { data } = await admin.rpc("api_suivi_cle_ok", { p_key: key });
    if (data !== true) return reply(req, { error: "auth" }, 401);
  } else {
    const user = createClient(URL_, env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data } = await user.rpc("is_admin");
    if (data !== true) return reply(req, { error: "auth" }, 401);
    // Évite de payer deux relevés pour un double clic.
    const { data: recent } = await admin.from("api_releves").select("id").gt("created_at", new Date(Date.now() - 60_000).toISOString()).limit(1);
    if (recent?.length) return reply(req, { ok: true, deja: true });
  }
  try { await relever(); } catch (e) { console.error("api-suivi", (e as Error).message); return reply(req, { error: "releve" }, 500); }
  return reply(req, { ok: true });
});
