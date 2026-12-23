import { assertEquals } from "jsr:@std/assert@1";
import { lireConso } from "./conso.ts";

const d = new Date("2026-12-23T12:00:00Z");
const usd = (c: string, date = d) => Math.round(lireConso(c, date)!.usd * 1e6) / 1e6;

Deno.test("Claude : réponse JSON avec cache et recherche web", () => {
  assertEquals(usd(JSON.stringify({ model: "claude-sonnet-5-5", usage: { input_tokens: 1000, cache_read_input_tokens: 1000, output_tokens: 1000, server_tool_use: { web_search_requests: 2 } } })), 0.0321);
});
Deno.test("Claude : flux, les sorties cumulées remplacent le début", () => {
  const flux = `event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-5-5","usage":{"input_tokens":1000,"output_tokens":1}}}\n\nevent: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":500}}\n`;
  assertEquals(usd(flux), 0.007);
});
Deno.test("Gemini : réflexion facturée en sortie, tarif doublé au 01.01.2027", () => {
  const c = JSON.stringify({ modelVersion: "gemini-3.8-flash", usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 100 } });
  assertEquals(usd(c), 0.0015);
  assertEquals(usd(c, new Date("2027-01-02T00:00:00Z")), 0.003);
});
Deno.test("rien à compter", () => assertEquals(lireConso('{"error":{}}', d), null));
