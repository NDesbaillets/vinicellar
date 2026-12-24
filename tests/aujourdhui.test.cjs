const { test } = require('node:test');
const assert = require('node:assert/strict');
const { layout, addDays, monthGrid } = require('../eureka/assets/p-aujourdhui.js');

test('chevauchements, journée entière et heure suisse', () => {
  const e = (debut, fin) => ({ debut, fin });
  const { allDay, timed } = layout([
    e('2026-12-24T08:00:00Z', '2026-12-24T10:00:00Z'),
    e('2026-12-24T09:00:00Z', '2026-12-24T09:30:00Z'),
    e('2026-12-23T23:00:00Z', '2026-12-24T23:00:00Z'),
    e('2026-12-25T08:00:00Z', '2026-12-25T09:00:00Z'),
  ], '2026-12-24');
  assert.equal(allDay.length, 1);
  assert.deepEqual(timed.map((t) => [t.start, t.lane, t.lanes]), [[540, 0, 2], [600, 1, 2]]);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('grille du mois en semaines complètes', () => {
  const days = monthGrid('2026-12-24');
  assert.deepEqual([days[0], days.at(-1), days.length], ['2026-11-30', '2027-01-03', 35]);
  assert.equal(monthGrid('2027-02-10').length, 28);
});
