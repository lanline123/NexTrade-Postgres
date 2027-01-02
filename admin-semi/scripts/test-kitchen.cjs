const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../src/pages/kitchenModel.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const model = {};
new Function('exports', 'require', outputText)(model, require);
const { demand, auto, allocations, defaults, weight } = model;
const lines = [3, 2, 4, 3, 3].map((quantity, i) => ({
  active: true,
  dish: 'rice',
  itemId: i + 1,
  orderId: i + 10,
  quantity,
  paid: [20, 40, 10, 30, 50][i],
  completed: 0,
  status: 0,
  urgent: i === 0,
}));
const data = {
  lines: [
    ...lines,
    { ...lines[2], itemId: 7, dish: 'tea' },
    { ...lines[0], itemId: 8, active: false },
    { ...lines[1], itemId: 9, status: 2 },
  ],
};
const rows = demand(data, 'rice', defaults);
assert.equal(rows.length, 5);
assert.equal(rows[0].orderId, 10);
assert.equal(rows.at(-1).orderId, 12);
assert.equal(demand(data, 'rice', { ...defaults, strategy: 1 })[0].orderId, 12);
assert.equal(demand(data, 'rice', { ...defaults, strategy: 4, priority: [2, 0, 1] })[0].orderId, 12);
for (const n of [0, 1, 10, 15, 18]) {
  const result = allocations(rows, auto(rows, n));
  assert.equal(
    result.reduce((sum, line) => sum + line.amount, 0),
    Math.min(n, 15),
  );
  assert.ok(result.every((l) => l.amount > 0 && l.amount <= lines[l.itemId - 1].quantity));
}
assert.equal(weight(350, 10), '3.5 kg');
assert.equal(weight(350, 2), '700 g');
// The same SKU may have different batch policies across order snapshots.
const single = { ...lines[0], batch: false, itemId: 99, orderId: 100 };
const mixed = { lines: [single, ...lines] };
assert.equal(model.dishes({ lines: [single] }).length, 0);
assert.equal(model.dishes(mixed).length, 1);
assert.deepEqual(demand(mixed, 'rice', defaults).map(r => r.key).sort(), [1, 2, 3, 4, 5]);
assert.deepEqual(demand(mixed, 'rice', defaults, 99).map(r => r.key), [99]);
console.log('Kitchen allocation tests passed');
