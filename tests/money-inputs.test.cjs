'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('./helpers/browser-core.cjs');

for (const page of ['desktop.html', 'mobile.html']) {
  test(page + ': escribir pesos agrupa miles sin desplazar cifras hacia los centavos', () => {
    const money = app(page).context.FinanzasMoneyInputs;
    let result = { value: '', caret: 0 };
    for (const [digit, expected] of [
      ['5', '5'],
      ['0', '50'],
      ['0', '500'],
      ['0', '5.000'],
    ]) {
      result = money.edit(result.value, result.caret, result.caret, 'insertText', digit);
      assert.equal(result.value, expected);
      assert.equal(result.caret, expected.length);
    }
    result = money.edit(result.value, result.caret, result.caret, 'insertText', ',');
    for (const digit of '25') {
      result = money.edit(result.value, result.caret, result.caret, 'insertText', digit);
    }
    assert.equal(result.value, '5.000,25');
    assert.equal(money.number(result.value), 5000.25);
    result = money.edit(result.value, 2, 2, 'insertText', '9');
    assert.equal(result.value, '59.000,25');
    result = money.edit(result.value, result.caret, result.caret, 'deleteContentBackward', '');
    assert.equal(result.value, '5.000,25');
    assert.equal(
      money.edit(result.value, 0, result.value.length, 'deleteContentBackward', '').value,
      '',
    );
  });
  test(page + ': pegado, sustitución y cuatro decimales conservan el importe', () => {
    const money = app(page).context.FinanzasMoneyInputs;
    for (const pasted of ['5000', '5.000,00', '5000.00', '5.000.00']) {
      const result = money.edit('1,00', 0, 4, 'insertFromPaste', pasted);
      assert.equal(result.value, '5.000');
      assert.equal(money.number(result.value), 5000);
    }
    assert.equal(money.format('4416.6667', 4), '4.416,6667');
    assert.equal(money.canonical('4.416,6667', 4), '4416.6667');
    assert.throws(() => money.canonical('4.416,6667', 2));
    assert.throws(() => money.edit('1,00', 0, 4, 'insertFromPaste', '1,234', 2));
    assert.ok(Number.isNaN(money.number('texto')));
    assert.ok(Number.isNaN(money.number('1,234')));
    assert.equal(money.number(''), 0);
    assert.equal(money.number('-5.000,25'), -5000.25);
    assert.equal(money.format(5000), '5.000');
    assert.equal(money.formatQuantity('1234.5678'), '1.234,5678');
    assert.equal(money.parseNumber('1.234'), '1234');
    assert.equal(money.parseNumber('1,234'), '1.234');
    assert.equal(money.parseNumber('1.234,5678'), '1234.5678');
    assert.throws(() => money.parseNumber('1,234', { scale: 2 }));
    assert.throws(() => money.parseNumber('1,2,'));
    assert.equal(money.canonical('5.000,'), '5000');
  });
}
