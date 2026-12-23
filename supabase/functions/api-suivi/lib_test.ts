import assert from "node:assert/strict";
import { apify, coutUsd, refus, solde, tavily } from "./lib.ts";

Deno.test("quotas : seuils et réponse inconnue", () => {
  const a = (u: number) => apify({ data: { current: { monthlyUsageUsd: u }, limits: { maxMonthlyUsageUsd: 5 } } }).etat;
  assert.deepEqual([a(1), a(4), a(5)], ["ok", "alerte", "panne"]);
  assert.equal(apify({}).etat, "inconnu");
  assert.equal(tavily({ key: { usage: 10, limit: null }, account: { plan_usage: 900, plan_limit: 1000 } }).etat, "alerte");
});

Deno.test("soldes, coût en cents, refus", () => {
  assert.deepEqual([solde(10, 3).etat, solde(1, 3).etat, solde(-1, 3).etat], ["ok", "alerte", "panne"]);
  assert.equal(coutUsd([{ data: [{ results: [{ amount: "123.45" }, { amount: "76.55" }] }, { results: [] }] }]), 2);
  assert.equal(refus(400, "Your credit balance is too low").etat, "panne");
  assert.equal(refus(429, "").etat, "alerte");
});
