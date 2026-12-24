const { test } = require('node:test');
const assert = require('node:assert/strict');
const { layout, addDays } = require('../eureka/assets/p-aujourdhui.js');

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
