// Mode hors ligne : stock en attente appliqué à la copie locale, ouverture de l'app sans réseau avec jeton expiré.
// node --test tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const core = fs.readFileSync('assets/js/core.js', 'utf8');
const outbox = fs.readFileSync('assets/js/outbox.js', 'utf8');

function load({ session = null, stored = {}, profileError = null, onLine = false } = {}) {
  const sb = {
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) },
    auth: { getSession: async () => ({ data: { session } }) },
    from: () => ({ select() { return this; }, eq() { return this; },
      single: async () => profileError ? { data: null, error: profileError } : { data: { onboarded_at: '2026-01-01' } },
      then(resolve) { return Promise.resolve({ data: [], count: 0 }).then(resolve); } })
  };
  const document = { documentElement: { dataset: {}, classList: { add() {} } }, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const replaced = [];
  const window = { VC_CONFIG: { supabaseUrl: 'https://example.test' }, supabase: { createClient: () => sb }, addEventListener() {}, matchMedia: () => ({ matches: false }) };
  const localStorage = { ...stored, getItem: (k) => (k in stored ? stored[k] : null), setItem() {}, removeItem() {} };
  const context = { window, document, navigator: { userAgent: '', onLine }, location: { hash: '', pathname: '/app/', search: '', protocol: 'https:', hostname: 'example.test', replace: (u) => replaced.push(u) },
    localStorage, matchMedia: window.matchMedia, URL, setTimeout, clearTimeout, crypto: require('node:crypto').webcrypto, indexedDB: { open: () => ({}) } };
  vm.runInNewContext(core, context);
  vm.runInNewContext(outbox, context);   // IndexedDB inerte : seules les fonctions pures sont testées ici
  return { VC: window.VC, replaced };
}

test('stock en attente : ajouts, corrections et sorties appliqués à la copie locale', () => {
  const { VC } = load();
  const rows = [{ item_id: 'a', location_id: 'l1', quantity: 3 }, { item_id: 'a', location_id: 'l2', quantity: 1 }];
  const out = VC.ob.apply(rows, [
    { type: 'adjust', item_id: 'a', location_id: 'l1', delta: 2 },
    { type: 'take', item_id: 'a', location_id: 'l2' },
    { type: 'take', item_id: 'a', location_id: 'l2' },          // jamais sous zéro
    { type: 'adjust', item_id: 'b', location_id: 'l1', delta: 6, bin: 'B3' },   // fiche sans ligne de stock
    { type: 'photo', item_id: 'a' }
  ]);
  assert.deepEqual(out.map((r) => [r.item_id, r.location_id, r.quantity]), [['a', 'l1', 5], ['a', 'l2', 0], ['b', 'l1', 6]]);
  assert.equal(rows[0].quantity, 3, 'la copie d\'origine reste intacte');
});

test('isNet : réseau coupé ou requête qui échoue ; une erreur de droits n\'en est pas une', () => {
  const on = load({ onLine: true }).VC.isNet, off = load({ onLine: false }).VC.isNet;
  assert.equal(on({ message: 'TypeError: Failed to fetch' }), true);
  assert.equal(on({ message: 'Load failed' }), true);                                   // Safari
  assert.equal(on({ message: 'Failed to send a request to the Edge Function' }), true);
  assert.equal(on({ message: 'aucune bouteille dans ce lieu' }), false);
  assert.equal(off({ message: 'n\'importe quoi' }), true);
});

test('ouverture sans réseau avec jeton expiré : session et droits gardés, pas de renvoi vers la connexion', async () => {
  const stored = {
    'sb-abc-auth-token': JSON.stringify({ user: { id: 'u' } }),
    'vc.boot': JSON.stringify({ uid: 'u', profile: { onboarded_at: '2026-01-01' }, roles: [['c', 'owner']] })
  };
  const { VC, replaced } = load({ session: null, stored, profileError: { message: 'TypeError: Failed to fetch' } });
  const ctx = await VC.boot('cellar');
  assert.equal(ctx.offline, true);
  assert.equal(ctx.user.id, 'u');
  assert.equal(VC.canEdit('c'), true);
  assert.deepEqual(replaced, []);
});

test('sans session ni copie : renvoi vers la connexion', async () => {
  const { VC, replaced } = load();
  VC.boot('cellar');
  await new Promise((r) => setTimeout(r, 10));
  assert.match(replaced[0], /^\/\?next=/);
});
