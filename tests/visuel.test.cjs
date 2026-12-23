const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const window = { VC: {} };
vm.runInNewContext(fs.readFileSync(__dirname + "/../assets/js/visuel.js", "utf8"), { window });
const { tilt } = window.VC.Visual;

// Silhouette rectangulaire inclinée de `deg` degrés (positif : le haut part vers la gauche).
function mask(deg, halfW, halfH) {
  const w = 400, h = 400, a = new Uint8Array(w * h * 4), t = deg * Math.PI / 180;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - 200, dy = y - 200;
    if (Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) <= halfW && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) <= halfH) a[(y * w + x) * 4 + 3] = 255;
  }
  return tilt(a, w, h) * 180 / Math.PI;
}

test("inclinaison mesurée dans les deux sens", () => {
  for (const d of [-12, -3, 0, 5, 20]) assert.ok(Math.abs(mask(d, 30, 160) - d) < 0.5, `${d}° → ${mask(d, 30, 160)}`);
});
test("forme trapue ou très penchée : pas de rotation", () => {
  assert.equal(mask(10, 100, 120), 0);
  assert.equal(mask(45, 30, 160), 0);
});
