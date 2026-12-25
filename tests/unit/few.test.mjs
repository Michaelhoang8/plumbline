import assert from 'node:assert/strict';
import test from 'node:test';
import { best, bugs, causeOf, causes, fair, hat, seen } from '../../site/few.js';

const ok = { status: 'pass', messages: [], ms: 5 }, bad = (m, ms = 5, exchanges = []) => ({ status: 'fail', messages: [m], ms, exchanges });
const report = {
  requirements: ['A-1', 'A-2', 'A-3', 'A-4', 'A-5'].map((id) => ({ id })),
  matrix: {
    one: { 'A-1': bad('GET /user should return 401, got 500'), 'A-2': bad('GET /user should return 401, got 500'), 'A-3': bad('the list is newest first'), 'A-4': ok, 'A-5': ok },
    two: { 'A-1': ok, 'A-2': bad('error body should look like {"errors": …}', 9), 'A-3': ok, 'A-4': bad('boom', 9, [{ request: 'POST /articles', status: 500 }]), 'A-5': ok },
  },
};

test('one mistake is counted once, however many checks trip over it', () => {
  assert.deepEqual(causes(report, 'one'), [['GET /user answers 500 where the rules say 401', ['A-1', 'A-2']], ['the list is newest first', ['A-3']]]);
  assert.equal(causeOf(report.matrix.two['A-4']), 'POST /articles crashes with a 500');
  assert.equal(bugs(report, ['one', 'two']).length, 4);
});

test('the next check is always the one that shows the most new mistakes', () => {
  const found = bugs(report, ['one', 'two']), order = best(report, found);
  assert.equal(order[0], 'A-2', 'it shows two');
  assert.equal(order.length, 5);
  assert.equal(seen(found, order.slice(0, 3)), 4);
  assert.ok(!order.slice(0, 3).includes('A-5'), 'that one never finds anything');
});

test('the hat’s average matches trying every handful there is', () => {
  const found = bugs(report, ['one', 'two']), ids = report.requirements.map((r) => r.id);
  for (let n = 0; n <= 5; n++) {
    let sum = 0, many = 0;
    for (let bits = 0; bits < 32; bits++) { const hand = ids.filter((_, i) => bits >> i & 1); if (hand.length === n) { sum += seen(found, hand); many++; } }
    assert.ok(Math.abs(hat(found, 5, n) - sum / many) < 1e-9);
  }
});

test('the fair try never uses the app it’s tried on', () => {
  const f = fair(report, ['one', 'two'], 1);
  assert.equal(f.all, 4);
  assert.equal(f.got, 1, 'learned from two: A-2 or A-4 first. Learned from one: A-1 or A-3 first, and two passes those');
});
