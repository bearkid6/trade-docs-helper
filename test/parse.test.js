import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCartonRange } from '../js/cartons.js';
import { parseTable, rowsFromMatrix } from '../js/parse.js';
import { weightToKg } from '../js/units.js';

test('箱号展开', () => {
  assert.deepEqual(parseCartonRange('1-3').numbers, [1, 2, 3]);
  assert.deepEqual(parseCartonRange('１-３').numbers, [1, 2, 3]);
  assert.deepEqual(parseCartonRange('1至2、4').numbers, [1, 2, 4]);
  assert.equal(parseCartonRange('').empty, true);
  assert.ok(parseCartonRange('箱号 A-B').error);
});

test('制表符粘贴和中文表头', () => {
  const parsed = parseTable('品名\t数量\t单位\t件数\t箱号\t毛重(kg)\t净重\n杯子\t12\tpcs\t1\t1\t2.5\t2 kg\n');
  assert.equal(parsed.error, null);
  assert.equal(parsed.docHint, 'packing');
  assert.equal(parsed.rows[0].description, '杯子');
  assert.equal(parsed.rows[0].quantity, '12');
  assert.equal(parsed.rows[0].grossUnit, 'kg');
  assert.equal(parsed.rows[0].grossWeight, '2.5');
  assert.equal(parsed.rows[0].netWeight, '2');
  assert.equal(parsed.rows[0].netUnit, 'kg');
});

test('CSV 引号和发票列', () => {
  const parsed = parseTable('品名,英文品名,数量,单位,单价,金额\n"杯, 大号",Tumbler,10,pcs,1.5,15\n');
  assert.equal(parsed.rows[0].description, '杯, 大号');
  assert.equal(parsed.docHint, 'invoice');
  assert.equal(parsed.rows[0].unitPrice, '1.5');
});

test('没有表头但列数与模板一致时按顺序读', () => {
  const row = ['杯', 'Cup', '9617.00', '10', 'pcs', '1', '1', '2', 'kg', '1.5', 'kg', '0.02'];
  const parsed = rowsFromMatrix([row]);
  assert.equal(parsed.rows[0].descriptionEn, 'Cup');
  assert.equal(parsed.rows[0].cartonNos, '1');
  assert.match(parsed.notes[0], /模板/);
});

test('没有表头且列数对不上时给出中文错误', () => {
  const parsed = parseTable('只是一列\n没有表头');
  assert.match(parsed.error, /表头/);
});

test('磅换算成公斤', () => {
  assert.ok(Math.abs(weightToKg(1, 'lb') - 0.45359237) < 1e-9);
  assert.equal(weightToKg(500, '克'), 0.5);
});
