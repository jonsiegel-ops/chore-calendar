// Run with: node test.js
const assert = require('assert');
const C = require('./costs.js');

// quantity helpers
assert.strictEqual(C.quantityFromDims('area', { length: 12, width: 10 }), 120);
assert.strictEqual(C.quantityFromDims('walls', { length: 12, width: 10, height: 8 }), 352);
assert.strictEqual(C.quantityFromDims('area', { length: 12, width: '' }), null);
assert.strictEqual(C.quantityFromDims('area', { length: -1, width: 5 }), null);
assert.strictEqual(C.quantityFromDims('count', { length: 1, width: 1 }), null);

// hand-computed: LVP (standard) 100 sq ft, national average, 10% contingency
// materials 100*4.5*1.10 = 495, labor 100*2.5 = 250, contingency 74.5, total 819.5
let e = C.estimate({ projectId: 'floor-hard', tier: 'standard', quantity: 100, regionId: 'avg', contingency: 0.1 });
assert.deepStrictEqual([e.materials, e.labor, e.contingency, e.total], [495, 250, 74.5, 819.5]);
assert.strictEqual(e.low, 696.58);
assert.strictEqual(e.high, 1024.38);

// region: labor scales fully, materials at 40%
e = C.estimate({ projectId: 'doors', tier: 'budget', quantity: 2, regionId: 'high', contingency: 0 });
assert.strictEqual(e.materials, 2 * 80 * 1.1);   // 1 + 0.25*0.4
assert.strictEqual(e.labor, 2 * 100 * 1.25);
assert.strictEqual(e.contingency, 0);

// quality tiers are strictly increasing in cost for every project
for (const p of C.PROJECTS) {
  const t = C.TIERS.map((x) => C.estimate({ projectId: p.id, tier: x.id, quantity: 1 }).total);
  assert(t[0] < t[1] && t[1] < t[2], p.id + ' tiers not increasing');
}

// bad input
assert.strictEqual(C.estimate({ projectId: 'doors', tier: 'budget', quantity: 0 }), null);
assert.strictEqual(C.estimate({ projectId: 'doors', tier: 'budget', quantity: 'abc' }), null);
assert.throws(() => C.estimate({ projectId: 'nope', tier: 'budget', quantity: 1 }));
assert.throws(() => C.estimate({ projectId: 'doors', tier: 'gold', quantity: 1 }));
assert.throws(() => C.estimate({ projectId: 'doors', tier: 'budget', quantity: 1, regionId: 'mars' }));

// sum skips nulls
const a = C.estimate({ projectId: 'doors', tier: 'budget', quantity: 1 });
assert.strictEqual(C.sum([a, null, a]).total, Math.round(a.total * 2 * 100) / 100);

console.log('all tests passed');

// catalog.json (read by server.py for the AI prompt) must match the cost tables
const cat = require('./catalog.json');
assert.deepStrictEqual(cat.tiers, C.TIERS.map((t) => t.id));
assert.deepStrictEqual(cat.projects,
  C.PROJECTS.map((p) => ({ id: p.id, name: p.name, unit: p.unit, mode: p.mode, note: p.note })),
  'catalog.json is out of date; regenerate it from costs.js');
console.log('catalog in sync');
