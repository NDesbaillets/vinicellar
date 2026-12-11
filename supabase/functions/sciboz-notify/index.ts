// TEAM SCIBOZ · envoi des notifications web push. Appelée par le trigger sciboz_notifications_push (pg_net) avec { ids: [uuid] } et l'en-tête x-sciboz-key
// (secret vault « sciboz_cron_key », comparé par sciboz_cron_cle_ok). Pas de JWT (verify_jwt = false).
// Secrets déjà utilisés par recipe-notify : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT. SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis.
// Un push par notification et par appareil abonné ; abonnements expirés (404, 410) supprimés. Texte : le message de la notification, nettoyé.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const plain = (status: number, body: string) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITRES: Record<string, string> = { result_found: "Résultat trouvé" };

Deno.serve(async (req) => {
  if (req.method !== "POST") return plain(405, "Method not allowed");
  const cle = req.headers.get("x-sciboz-key") ?? "";
  const { data: ok } = cle ? await admin.rpc("sciboz_cron_cle_ok", { p_key: cle }) : { data: false };
  if (ok !== true) return plain(404, "Not found");
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY"), subject = Deno.env.get("VAPID_SUBJECT");
  if (!pub || !priv || !subject) return plain(503, "VAPID non configuré");
  webpush.setVapidDetails(subject, pub, priv);

  let ids: string[] = [];
  try { const b = await req.json(); ids = (Array.isArray(b?.ids) ? b.ids : []).filter((x: unknown): x is string => typeof x === "string" && UUID.test(x)).slice(0, 200); } catch { /* corps illisible */ }
  if (!ids.length) return plain(400, "ids requis");
  const { data: notifs, error } = await admin.from("sciboz_notifications").select("id, user_id, type, message, event_id").in("id", ids);
  if (error) { console.error("sciboz-notify: notifications", error.message); return plain(500, "Error"); }
  const users = [...new Set((notifs ?? []).map((n) => n.user_id))];
  const { data: subs } = await admin.from("sciboz_push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", users);

  const stats = { notifications: notifs?.length ?? 0, envoyes: 0, expires: 0, echecs: 0 };
  await Promise.all((notifs ?? []).flatMap((n) => (subs ?? []).filter((s) => s.user_id === n.user_id).map(async (s) => {
    const corps = JSON.stringify({
      title: TITRES[n.type] ?? "Team Sciboz", body: clean(n.message, 160), tag: `sciboz-${n.id}`,
      url: n.type === "result_found" ? "/sciboz/studio/" : "/sciboz/planning/",
    });
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, corps, { TTL: 86400, urgency: "normal" }); stats.envoyes++; }
    catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await admin.from("sciboz_push_subscriptions").delete().eq("id", s.id); stats.expires++; }
      else { stats.echecs++; console.error("sciboz-notify: envoi", code ?? (e as Error).message); }
    }
  })));
  return new Response(JSON.stringify(stats), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
});
