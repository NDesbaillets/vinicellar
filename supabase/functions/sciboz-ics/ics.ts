// Génération du flux iCal Team Sciboz. Fonctions pures (testables hors Supabase), même générateur que calendar-feed d'Onconic.
export type Ev = { id: string; titre: string; type: string; debut: string; fin: string; lieu: string | null; notes: string | null; url: string | null; updated_at: string };
export type Pres = { event_id: string; statut: string; prenom: string };

const PREFIXES: Record<string, string> = { competition: "Compétition", entrainement: "Entraînement" };
const enc = new TextEncoder();

/** Échappe un texte iCalendar (RFC 5545 §3.3.11) : \ ; , et sauts de ligne. */
export function esc(s: string): string {
  return s.replace(/\r\n?/g, "\n").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** Plie une ligne à 75 octets maximum (continuation = CRLF + espace, l'espace compte), sans couper un caractère UTF-8. */
export function fold(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const ymd = (d: string) => d.replace(/-/g, "");                       // AAAA-MM-JJ -> AAAAMMJJ
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");  // UTC AAAAMMJJTHHMMSSZ
function nextDay(d: string): string {                                 // DTEND est exclusif : fin + 1 jour
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export function buildIcs(events: Ev[], presences: Pres[], nom = "Team Sciboz"): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Team Sciboz//Planning//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${nom}`, "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"];
  for (const e of events) {
    const noms = (statut: string) => presences.filter((p) => p.event_id === e.id && p.statut === statut).map((p) => p.prenom).join(", ");
    const desc: string[] = [];
    if (e.notes?.trim()) desc.push(e.notes.trim());
    if (e.url?.trim()) desc.push(`Lien : ${e.url.trim()}`);
    const roll = [["Présents", "present"], ["Absents", "absent"], ["À confirmer", "peut_etre"]]
      .map(([label, s]) => [label, noms(s)]).filter(([, n]) => n).map(([label, n]) => `${label} : ${n}`);
    if (roll.length) desc.push(roll.join(" / "));
    const prefix = PREFIXES[e.type];
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.id}@sciboz.vinicellar.ch`,
      `DTSTAMP:${stamp(e.updated_at)}`,
      `LAST-MODIFIED:${stamp(e.updated_at)}`,
      `DTSTART;VALUE=DATE:${ymd(e.debut)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(e.fin))}`,
      `SUMMARY:${esc(prefix ? `${prefix} : ${e.titre}` : e.titre)}`,
    );
    if (e.lieu?.trim()) lines.push(`LOCATION:${esc(e.lieu.trim())}`);
    if (desc.length) lines.push(`DESCRIPTION:${esc(desc.join("\n"))}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
