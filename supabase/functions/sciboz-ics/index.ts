// TEAM SCIBOZ · flux agenda iCalendar (abonnement depuis Apple Calendar, Google Agenda, Outlook). GET ?t=<jeton de 64 caractères hexadécimaux>[&vue=moi] (vue=moi : seulement les événements où le porteur du jeton est « présent ») ; sortie text/calendar.
// Mode public : GET ?public=1 sans jeton (compétitions seulement, via sciboz_public_events ; ni notes, ni présences, ni joueurs).
// Authentification : le jeton (sciboz_feed_tokens.token, un par membre, renouvelable depuis Mon compte) ; pas de JWT (verify_jwt = false).
// Le jeton doit appartenir à un compte encore présent dans sciboz_members. Lecture avec la clé service role (hors RLS), uniquement :
// sciboz_events, présences et prénoms des membres. Ne sort jamais d'e-mail, de téléphone ni d'identifiant utilisateur.
// Secrets : aucun à ajouter (SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase).
// Déploiement : supabase functions deploy sciboz-ics --no-verify-jwt (ou [functions.sciboz-ics] verify_jwt = false dans config.toml).
// Erreurs : 404 identique (« Not found », text/plain, no-store) pour jeton absent, mal formé ou inconnu ; 405 hors GET/HEAD ; 500 si la base échoue.
// Réponse : Cache-Control private, max-age=900 (le contenu est protégé par jeton). Générateur : ics.ts, modèle calendar-feed d'Onconic.
import { buildIcs, type Ev, type Pres } from "./ics.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });


const plain = (status: number, body: string, extra: HeadersInit = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });
const notFound = () => plain(404, "Not found");

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return plain(405, "Method not allowed", { Allow: "GET, HEAD" });
  const params = new URL(req.url).searchParams;
  if (params.get("public") === "1") {                                // flux général public : compétitions seules, sans notes, sans présences
    const { data, error } = await admin.rpc("sciboz_public_events");
    if (error) { console.error("sciboz-ics: public", error.message); return plain(500, "Error"); }
    const evts: Ev[] = (data ?? []).map((e: { titre: string; type: string; debut: string; fin: string; lieu: string | null; url_resultats: string | null }) => ({
      id: `${e.debut}-${e.titre}`.replace(/[^A-Za-z0-9-]/g, ""), titre: e.titre, type: e.type, debut: e.debut, fin: e.fin, lieu: e.lieu, notes: null, url: e.url_resultats, updated_at: new Date().toISOString(),
    }));
    return new Response(req.method === "HEAD" ? null : buildIcs(evts, [], "Team Sciboz · compétitions"), {
      headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "public, max-age=900", "Content-Disposition": 'inline; filename="team-sciboz-competitions.ics"' },
    });
  }
  const t = params.get("t") ?? "";
  if (!/^[0-9a-f]{64}$/.test(t)) return notFound();

  const { data: row, error: e1 } = await admin.from("sciboz_feed_tokens").select("user_id").eq("token", t).maybeSingle();
  if (e1) { console.error("sciboz-ics: jeton", e1.message); return plain(500, "Error"); }
  if (!row) return notFound();
  const { data: still, error: e2 } = await admin.from("sciboz_members").select("user_id").eq("user_id", row.user_id).maybeSingle();
  if (e2) { console.error("sciboz-ics: membre", e2.message); return plain(500, "Error"); }
  if (!still) return notFound();                                     // compte retiré de l'équipe : le jeton ne vaut plus rien

  const [ev, pr, mb] = await Promise.all([
    admin.from("sciboz_events").select("id, titre, type, debut, fin, lieu, notes, url, updated_at").order("debut"),
    admin.from("sciboz_presence").select("event_id, user_id, statut"),
    admin.from("sciboz_members").select("user_id, prenom"),          // seul le prénom est lu pour l'affichage
  ]);
  if (ev.error || pr.error || mb.error) {
    console.error("sciboz-ics: lecture", ev.error?.message ?? pr.error?.message ?? mb.error?.message);
    return plain(500, "Error");
  }
  const moi = new URL(req.url).searchParams.get("vue") === "moi";
  const prenoms = new Map((mb.data ?? []).map((m) => [m.user_id as string, ((m.prenom as string | null) ?? "").trim() || "Membre"]));
  const presences: Pres[] = (pr.data ?? []).filter((p) => prenoms.has(p.user_id)).map((p) => ({ event_id: p.event_id, statut: p.statut, prenom: prenoms.get(p.user_id)! }));

  const mes = new Set((pr.data ?? []).filter((p) => p.user_id === row.user_id && p.statut === "present").map((p) => p.event_id));
  const evts = ((ev.data ?? []) as Ev[]).filter((e) => !moi || mes.has(e.id));
  return new Response(req.method === "HEAD" ? null : buildIcs(evts, presences, moi ? "Team Sciboz · mes présences" : "Team Sciboz"), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900", "Content-Disposition": 'inline; filename="team-sciboz.ics"' },
  });
});
