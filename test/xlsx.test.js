import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rowsFromMatrix } from '../js/parse.js';

const require = createRequire(import.meta.url);
const XLSX = require('../vendor/xlsx/xlsx.full.min.js');

test('本地 SheetJS 能读出表头和中文品名', () => {
  assert.equal(XLSX.version, '0.18.5');
  const sheet = XLSX.utils.aoa_to_sheet([
    ['品名', '数量', '单位', '单价', '金额'],
    ['杯子', 10, 'pcs', 1.5, 15],
  ]);
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
  const parsed = rowsFromMatrix(matrix);
  assert.equal(parsed.error, null);
  assert.equal(parsed.rows[0].description, '杯子');
  assert.equal(parsed.rows[0].quantity, '10');
  assert.equal(parsed.docHint, 'invoice');
});
