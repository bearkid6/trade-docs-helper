import test from 'node:test';
import assert from 'node:assert/strict';
import { validateShipment, RULES } from '../js/validate.js';
import { sampleShipment, sampleWithErrors } from '../js/sample.js';
import { buildInspectionDraft, buildPackingDraft, buildReconciliation } from '../js/documents.js';
import { sameKg } from '../js/units.js';

function packing(partial) {
  return {
    description: '样品',
    descriptionEn: 'Sample',
    hsCode: '',
    quantity: '10',
    unit: 'pcs',
    packages: '1',
    cartonNos: '1',
    grossWeight: '2',
    grossUnit: 'kg',
    netWeight: '1.5',
    netUnit: 'kg',
    measurement: '0.02',
    ...partial,
  };
}

function invoice(partial) {
  return {
    description: '样品',
    descriptionEn: 'Sample',
    hsCode: '',
    quantity: '10',
    unit: 'pcs',
    unitPrice: '2',
    amount: '20',
    ...partial,
  };
}

function codes(result) {
  return result.issues.map((issue) => issue.code);
}

test('规则编号不重复，且每条问题都能对上规则', () => {
  const seen = new Set();
  for (const rule of RULES) {
    assert.equal(seen.has(rule.code), false, rule.code);
    seen.add(rule.code);
    assert.ok(rule.title && rule.detail);
  }
  const result = validateShipment(sampleWithErrors());
  for (const issue of result.issues) {
    assert.ok(seen.has(issue.code), issue.code);
    assert.ok(issue.message.length > 0);
  }
});

test('空单据不报错', () => {
  const result = validateShipment(null);
  assert.equal(result.ok, true);
  assert.equal(result.issues.length, 0);
  assert.equal(result.crossChecked, false);
});

test('虚构示例可以通过，并且合计与交叉核对一致', () => {
  const shipment = sampleShipment();
  const result = validateShipment(shipment);
  assert.deepEqual(codes(result), []);
  assert.equal(result.ok, true);
  assert.equal(result.crossChecked, true);
  assert.equal(result.matches.length, 3);
  assert.ok(result.matches.every((match) => match.status === 'match'));
  assert.equal(result.totals.packing.packages, 35);
  assert.ok(sameKg(result.totals.packing.grossKg, 69.1));
  assert.ok(sameKg(result.totals.packing.netKg, 60.2));
  assert.ok(Math.abs(result.totals.packing.cbm - 1.69) < 0.0001);
  assert.equal(result.totals.invoice.amount, 1110);
});

test('含错示例能点出箱号、毛净重、数量、金额和合计', () => {
  const result = validateShipment(sampleWithErrors());
  const found = new Set(codes(result));
  for (const code of [
    'CARTON_COUNT_MISMATCH',
    'NET_EXCEEDS_GROSS',
    'CARTON_OVERLAP',
    'MISSING_FIELD',
    'MISSING_WEIGHT',
    'QTY_MISMATCH',
    'AMOUNT_MISMATCH',
    'MISSING_ON_PACKING',
    'MISSING_ON_INVOICE',
    'TOTAL_MISMATCH',
  ]) {
    assert.ok(found.has(code), code);
  }
  assert.equal(result.ok, false);
});

test('毛重净重：公斤、磅、克', () => {
  assert.equal(validateShipment({ packing: [packing({ grossWeight: '5', netWeight: '12' })] }).issues.some((issue) => issue.code === 'NET_EXCEEDS_GROSS'), true);
  const poundsOk = validateShipment({
    packing: [packing({ netWeight: '10', netUnit: 'lb', grossWeight: '5', grossUnit: 'kg' })],
  });
  assert.equal(poundsOk.issues.some((issue) => issue.code === 'NET_EXCEEDS_GROSS'), false);
  const poundsBad = validateShipment({
    packing: [packing({ netWeight: '12', netUnit: 'lb', grossWeight: '5', grossUnit: 'kg' })],
  });
  assert.ok(poundsBad.issues.some((issue) => issue.code === 'NET_EXCEEDS_GROSS'));
  const gramsBad = validateShipment({
    packing: [packing({ netWeight: '500', netUnit: 'g', grossWeight: '0.4', grossUnit: 'kg' })],
  });
  assert.ok(gramsBad.issues.some((issue) => issue.code === 'NET_EXCEEDS_GROSS'));
  const gramsOk = validateShipment({
    packing: [packing({ netWeight: '500', netUnit: 'g', grossWeight: '0.6', grossUnit: 'kg' })],
  });
  assert.equal(gramsOk.issues.some((issue) => issue.code === 'NET_EXCEEDS_GROSS'), false);
});

test('未写重量单位时按公斤，并提醒', () => {
  const result = validateShipment({
    packing: [packing({ grossUnit: '', netUnit: '', grossWeight: '2', netWeight: '1' })],
  });
  assert.ok(result.issues.some((issue) => issue.code === 'ASSUMED_KG'));
  assert.equal(result.issues.some((issue) => issue.code === 'NET_EXCEEDS_GROSS'), false);
});

test('打和个可以换算，套和个不自动换', () => {
  const matched = validateShipment({
    packing: [packing({ quantity: '120', unit: 'pcs', description: '杯子', descriptionEn: '' })],
    invoice: [invoice({ quantity: '10', unit: 'dozen', amount: '120', unitPrice: '12', description: '杯子', descriptionEn: '' })],
  });
  assert.equal(matched.matches[0].status, 'match');
  assert.equal(matched.issues.some((issue) => issue.code === 'QTY_MISMATCH'), false);

  const mismatched = validateShipment({
    packing: [packing({ quantity: '100', unit: 'pcs', description: '杯子', descriptionEn: '' })],
    invoice: [invoice({ quantity: '10', unit: '打', amount: '100', unitPrice: '10', description: '杯子', descriptionEn: '' })],
  });
  assert.ok(mismatched.issues.some((issue) => issue.code === 'QTY_MISMATCH'));

  const sets = validateShipment({
    packing: [packing({ quantity: '10', unit: '套' })],
    invoice: [invoice({ quantity: '10', unit: 'pcs', amount: '20' })],
  });
  assert.ok(sets.issues.some((issue) => issue.code === 'UNIT_FAMILY_MISMATCH'));
  assert.equal(sets.issues.some((issue) => issue.code === 'QTY_MISMATCH'), false);
});

test('同一品名的多行会加总后再和发票比', () => {
  const result = validateShipment({
    packing: [
      packing({ quantity: '100', packages: '1', cartonNos: '1' }),
      packing({ quantity: '20', packages: '1', cartonNos: '2', grossWeight: '1', netWeight: '0.8' }),
    ],
    invoice: [invoice({ quantity: '10', unit: 'dozen', unitPrice: '1', amount: '10' })],
  });
  assert.equal(result.matches[0].status, 'match');
});

test('箱号：件数、重叠、缺号、重复和无法识别', () => {
  const count = validateShipment({ packing: [packing({ packages: '19', cartonNos: '1-20' })] });
  assert.ok(count.issues.some((issue) => issue.code === 'CARTON_COUNT_MISMATCH'));

  const overlap = validateShipment({
    packing: [
      packing({ packages: '10', cartonNos: '1-10' }),
      packing({ description: '另一件', descriptionEn: 'Other', packages: '5', cartonNos: '8-12', grossWeight: '1', netWeight: '0.8' }),
    ],
  });
  assert.ok(overlap.issues.some((issue) => issue.code === 'CARTON_OVERLAP'));

  const gap = validateShipment({
    packing: [
      packing({ packages: '10', cartonNos: '1-10' }),
      packing({ description: '另一件', descriptionEn: 'Other', packages: '4', cartonNos: '12-15', grossWeight: '1', netWeight: '0.8' }),
    ],
  });
  assert.ok(gap.issues.some((issue) => issue.code === 'CARTON_GAP' && issue.message.includes('11')));

  const duplicate = validateShipment({ packing: [packing({ packages: '5', cartonNos: '1-5,3' })] });
  assert.ok(duplicate.issues.some((issue) => issue.code === 'CARTON_DUPLICATE'));

  const reversed = validateShipment({ packing: [packing({ cartonNos: '20-1', packages: '1' })] });
  assert.ok(reversed.issues.some((issue) => issue.code === 'CARTON_PARSE'));

  const prefix = validateShipment({ packing: [packing({ cartonNos: 'C/NO. 1-20', packages: '20' })] });
  assert.equal(prefix.issues.some((issue) => issue.code.startsWith('CARTON_')), false);
});

test('没有箱号只提醒，不当成错误', () => {
  const result = validateShipment({ packing: [packing({ cartonNos: '' })] });
  assert.ok(result.issues.some((issue) => issue.code === 'MISSING_CARTONS'));
  assert.equal(result.ok, true);
});

test('合计行和抬头合计', () => {
  const ok = validateShipment({
    header: { totalPackages: '15', totalGross: '10', totalGrossUnit: 'kg' },
    packing: [
      packing({ packages: '10', cartonNos: '1-10', grossWeight: '6', netWeight: '5' }),
      packing({ description: '另一件', descriptionEn: 'Other', packages: '5', cartonNos: '11-15', grossWeight: '4', netWeight: '3' }),
      packing({
        description: '合计',
        descriptionEn: '',
        quantity: '',
        unit: '',
        packages: '15',
        cartonNos: '',
        grossWeight: '10',
        netWeight: '',
        measurement: '',
      }),
    ],
  });
  assert.equal(ok.issues.some((issue) => issue.code === 'TOTAL_MISMATCH'), false);

  const bad = validateShipment({
    header: { totalPackages: '100' },
    packing: [packing({ packages: '1', cartonNos: '1' })],
  });
  assert.ok(bad.issues.some((issue) => issue.code === 'TOTAL_MISMATCH' && issue.message.includes('100')));
});

test('发票金额：留空用计算值，填错则报错', () => {
  const blank = validateShipment({
    invoice: [invoice({ amount: '', unitPrice: '2.5', quantity: '4' })],
  });
  assert.equal(blank.issues.some((issue) => issue.code === 'AMOUNT_MISMATCH'), false);
  assert.equal(blank.totals.invoice.amount, 10);

  const wrong = validateShipment({
    invoice: [invoice({ amount: '24', unitPrice: '2.5', quantity: '10' })],
  });
  assert.ok(wrong.issues.some((issue) => issue.code === 'AMOUNT_MISMATCH'));
});

test('只填一份单据时不做交叉核对', () => {
  const result = validateShipment({ packing: [packing()] });
  assert.equal(result.crossChecked, false);
  assert.equal(result.issues.some((issue) => issue.code === 'MISSING_ON_INVOICE'), false);
});

test('HS 编码：格式、前缀和冲突', () => {
  const format = validateShipment({ packing: [packing({ hsCode: 'ABC' })] });
  assert.ok(format.issues.some((issue) => issue.code === 'HS_FORMAT'));

  const prefix = validateShipment({
    packing: [packing({ hsCode: '9617.00', description: '杯子', descriptionEn: '' })],
    invoice: [invoice({ hsCode: '9617', description: '杯子', descriptionEn: '' })],
  });
  assert.ok(prefix.issues.some((issue) => issue.code === 'HS_LESS_SPECIFIC'));
  assert.equal(prefix.matches[0].status, 'match');

  const conflict = validateShipment({
    packing: [packing({ hsCode: '9617.00', description: '杯子', descriptionEn: '' })],
    invoice: [invoice({ hsCode: '7323.93', description: '杯子', descriptionEn: '' })],
  });
  assert.ok(conflict.issues.some((issue) => issue.code === 'HS_MISMATCH'));
});

test('缺少品名会标到对应行', () => {
  const result = validateShipment({
    packing: [packing(), packing({ description: '', descriptionEn: '', cartonNos: '2', packages: '1' })],
  });
  const issue = result.issues.find((item) => item.code === 'MISSING_FIELD');
  assert.equal(issue.rowIndex, 1);
  assert.ok(issue.fields.includes('description'));
});

test('数量若以重量计，要和净重一致', () => {
  const result = validateShipment({
    packing: [packing({ quantity: '10', unit: 'kg', netWeight: '8', grossWeight: '11', packages: '1', cartonNos: '1' })],
  });
  assert.ok(result.issues.some((issue) => issue.code === 'QTY_NET_MISMATCH'));
});

test('单件毛重小得不正常时提醒', () => {
  const result = validateShipment({
    packing: [packing({ grossWeight: '0.001', netWeight: '0.0005', packages: '1', measurement: '' })],
  });
  assert.ok(result.issues.some((issue) => issue.code === 'WEIGHT_EACH_SUSPICIOUS'));
});

test('草稿保留待填写的结论，并写明不是证书', () => {
  const good = validateShipment(sampleShipment());
  const inspection = buildInspectionDraft(sampleShipment(), good);
  const text = JSON.stringify(inspection);
  assert.match(text, /待填写/);
  assert.match(text, /不是检验证书/);
  assert.equal(text.includes('第18条'), false);
  assert.equal(inspection.sections.some((section) => section.zh === '抽样'), true);
  const packing = buildPackingDraft(sampleShipment(), good);
  assert.equal(packing.rows.length, 3);
  assert.equal(packing.totals.packages, '35');
  const recon = buildReconciliation(sampleShipment(), good);
  assert.equal(recon.rows.length, 3);
  assert.match(recon.note, /不是银行审单/);
});
