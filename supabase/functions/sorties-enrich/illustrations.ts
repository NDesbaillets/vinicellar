import { request } from "node:https";
import { load } from "npm:cheerio@1.1.2";
import { https, text } from "./extraction.ts";

type Candidate = { url: string; source: string; label: string | null };
type Menu = { url: string; label: string | null };
type Media = { covers: Candidate[]; dishes: Candidate[]; menu: Menu | null };

function publicIPv4(ip: string) {
  const octets = ip.split(".").map(Number);
  const [a, b, c] = octets;
  return octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
    && a >= 1 && a < 224 && ![10, 127].includes(a)
    && !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254)
    && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99)))
    && !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    && !(a === 203 && b === 0 && c === 113);
}

function absolute(value: string | undefined, base?: string) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    if (!https(url.href) || url.username || url.password || url.port || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

// Connexion à l’adresse contrôlée, avec certificat TLS et en-tête Host du site d’origine.
async function download(target: string, accept: string, maxBytes: number, signal: AbortSignal, hops = 0): Promise<{
  data: Uint8Array; type: string; url: string;
}> {
  const safe = absolute(target);
  if (!safe || hops > 3 || signal.aborted) throw new Error("Adresse indisponible.");
  const url = new URL(safe);
  const addresses = await Deno.resolveDns(url.hostname, "A");
  if (!addresses.length || addresses.some((ip) => !publicIPv4(ip))) throw new Error("Adresse non publique.");
  const result = await new Promise<{ data: Uint8Array; type: string; redirect?: string }>((resolve, reject) => {
    const req = request({ hostname: addresses[0], servername: url.hostname, path: url.pathname + url.search,
      headers: { host: url.hostname, accept, "accept-encoding": "identity" }, signal, agent: false }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        resolve({ data: new Uint8Array(), type: "", redirect: res.headers.location });
        return;
      }
      const type = (res.headers["content-type"] || "").split(";")[0].toLowerCase();
      if ((res.statusCode || 0) !== 200 || !accept.split(",").includes(type)
          || Number(res.headers["content-length"]) > maxBytes) {
        res.destroy();
        reject(new Error("Type ou taille du contenu invalide."));
        return;
      }
      const chunks: Uint8Array[] = [];
      let size = 0;
      res.on("data", (chunk: Uint8Array) => {
        size += chunk.length;
        if (size > maxBytes) {
          res.destroy(new Error("Contenu trop volumineux."));
          return;
        }
        chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => {
        const data = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
        resolve({ data, type });
      });
    });
    req.on("error", reject);
    req.end();
  });
  if (result.redirect) return download(new URL(result.redirect, url).href, accept, maxBytes, signal, hops + 1);
  return { ...result, url: safe };
}

export function pageMedia(html: string, source: string, restaurant: boolean): Media {
  const $ = load(html);
  const covers: Candidate[] = [], dishes: Candidate[] = [];
  let menu = null;
  const seen = new Set<string>();
  const add = (value: string | undefined, label: string | null, list: Candidate[]) => {
    const url = absolute(value, source);
    if (!url || seen.has(url) || /logo|sprite|favicon|avatar|placeholder/i.test(new URL(url).pathname)) return;
    seen.add(url);
    list.push({ url, source, label });
  };
  for (const element of $('meta[property="og:image"],meta[name="twitter:image"]').toArray().slice(0, 3)) {
    add($(element).attr("content"), null, covers);
  }
  for (const element of $("main img, article img, img").toArray().slice(0, 90)) {
    const image = $(element);
    const label = text(image.attr("alt"), 120);
    const src = image.attr("data-src") || image.attr("data-lazy-src") || image.attr("src");
    if (restaurant && label && /\b(plat|assiette|dessert|entrée|risotto|tartare|menu dégustation|pizza|burger|sushi|pasta|steak|pâtisserie)s?\b/i.test(label)) {
      add(src, label, dishes);
    } else if (!image.closest("header,nav,footer").length) add(src, label, covers);
  }
  if (restaurant) {
    for (const element of $("a[href]").toArray()) {
      const link = $(element);
      const label = text(link.text(), 100);
      const href = link.attr("href");
      if (!href || href.startsWith("#")) continue;
      const url = absolute(href, source);
      const sameSite = url && new URL(url).hostname.replace(/^www\./, "") === new URL(source).hostname.replace(/^www\./, "");
      if (sameSite && url !== source && label && /\b(menu|la carte|nos cartes|food menu)\b/i.test(label) && !/ouvrir le menu|navigation|google|accès/i.test(label)) {
        menu = { url, label };
        break;
      }
    }
  }
  return { covers, dishes, menu };
}

function imageBytes(data: Uint8Array, type: string) {
  if (type === "image/jpeg") return data[0] === 255 && data[1] === 216 && data[2] === 255;
  if (type === "image/png") return data[0] === 137 && String.fromCharCode(...data.slice(1, 4)) === "PNG";
  return String.fromCharCode(...data.slice(0, 4)) === "RIFF" && String.fromCharCode(...data.slice(8, 12)) === "WEBP";
}

export async function findIllustrations(sources: (string | null)[], fallback: (string | null)[], restaurant: boolean, timeout = 10_000): Promise<Media> {
  const signal = AbortSignal.timeout(timeout);
  const unique = [...new Set(sources.flatMap((url) => url ? [absolute(url)] : []).filter((url): url is string => !!url))]
    .filter((url) => !/(^|\.)(instagram\.com|booking\.com|zenchef\.com|aleno\.me)$/.test(new URL(url).hostname)).slice(0, 2);
  const pages = await Promise.all(unique.map(async (url) => {
    try {
      const page = await download(url, "text/html,application/xhtml+xml", 1_000_000, signal);
      return pageMedia(new TextDecoder().decode(page.data), page.url, restaurant);
    } catch { return null; }
  }));
  const media = pages.filter((page): page is Media => page != null);
  const validate = async (items: Candidate[], limit: number) => {
    const seen = new Set<string>();
    const checked = await Promise.all(items.filter(({ url }) => !seen.has(url) && seen.add(url)).slice(0, limit + 2).map(async (item) => {
      try {
        const res = await download(item.url, "image/jpeg,image/png,image/webp", 5_000_000, signal);
        return imageBytes(res.data, res.type) ? item : null;
      } catch { return null; }
    }));
    return checked.filter((item): item is Candidate => item != null).slice(0, limit);
  };
  const backups = fallback.flatMap((value) => {
    const url = absolute(value || undefined);
    return url ? [{ url, source: url, label: null }] : [];
  });
  const [covers, dishes] = await Promise.all([
    validate([...media.flatMap((page) => page.covers.slice(0, 3)), ...backups], 5),
    validate(media.flatMap((page) => page.dishes.slice(0, 3)), 3)
  ]);
  return { covers, dishes, menu: media.find((page) => page.menu)?.menu || null };
}
