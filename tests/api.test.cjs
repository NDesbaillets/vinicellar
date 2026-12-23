const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const window = { VC: { sb: {}, boot: () => new Promise(() => {}), $: () => null } };
vm.runInNewContext(fs.readFileSync(__dirname + "/../assets/js/api.js", "utf8"), { window });
const m = (d) => JSON.parse(JSON.stringify(window.VC.apiMesure(d)));

test("nombres relus dans les phrases du relevé", () => {
  assert.deepEqual(m("0.01 $ sur 5.00 $"), { valeur: 0.01, sur: 5, unite: " $" });
  assert.deepEqual(m("18 crédits sur 1500 crédits"), { valeur: 18, sur: 1500, unite: " crédits" });
  assert.deepEqual(m("Solde 8.63 $"), { valeur: 8.63 });
  assert.equal(m("Répond."), null);
});
