'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const sheet = require('../sheet.js');

function closeTo(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.000001, actual + ' != ' + expected);
}

test('the last slot on each stock follows the manufacturer grid', () => {
  assert.equal(sheet.stock.model, '3105');
  const examples = [
    { model: '3105', count: 21, x: 140, y: 244.4 },
    { model: '3106', count: 24, x: 139.5, y: 250.5 },
  ];
  for (const { model, count, x, y } of examples) {
    const stock = sheet.stocks[model];
    assert.equal(stock.columns * stock.rows, count);
    const last = sheet.position(stock.rows - 1, stock.columns - 1, {}, model);
    closeTo(last.x, x);
    closeTo(last.y, y);
    assert.equal(sheet.fitsPage({}, model), true);
  }
});

test('a global offset applies once, while pitch correction accumulates by interval', () => {
  const cal = { x: 0.7, y: -1.4, dx: -0.15, dy: 0.3 };
  const first = sheet.position(0, 0, cal, '3106');
  const last = sheet.position(7, 2, cal, '3106');
  closeTo(first.x, 7.2);
  closeTo(first.y, 11.1);
  closeTo(last.x, 139.9);
  closeTo(last.y, 251.2);
});

test('detect when the full die-cut area overflows the A4 page', () => {
  assert.equal(sheet.fitsPage({ x: -9 }), false);
  assert.equal(sheet.fitsPage({ y: 1, dy: 2.1 }, '3106'), false);
  assert.equal(sheet.fitsPage({ x: 6.5 }, '3105'), true);
  assert.equal(sheet.fitsPage({ x: 6.6 }, '3105'), false);
});

test('only full sheets are printable, and the remaining contacts stay queued', () => {
  for (const [model, capacity] of [['3105', 21], ['3106', 24]]) {
    for (const count of [0, 1, capacity - 1, capacity, capacity + 1, capacity * 2, capacity * 2 + 1]) {
      const plan = sheet.batchPlan(model, count);
      assert.equal(plan.capacity, capacity);
      assert.equal(plan.remainder, count % capacity);
      assert.equal(plan.printable, count - plan.remainder);
      assert.equal(plan.sheets, plan.printable / capacity);
    }
  }
});

test('trims redundant trailing zeros from high-precision frequencies', () => {
  assert.equal(sheet.formatFreq('14.074000'), '14.074');
  assert.equal(sheet.formatFreq('14.074500'), '14.0745');
  assert.equal(sheet.formatFreq('7.000000'), '7.000');
  assert.equal(sheet.formatFreq('432.100000'), '432.100');
  assert.equal(sheet.formatFreq('14.074123'), '14.074123');
  assert.equal(sheet.formatFreq('14.2'), '14.2');
  assert.equal(sheet.formatFreq('144'), '144');
  assert.equal(sheet.formatFreq(''), '');
});
