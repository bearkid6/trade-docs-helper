/**
 * 装箱单与商业发票的本地校验。纯函数，不读 DOM，也不联网。
 * 页面和 `node --test` 用的是同一份规则。
 */

import { parseCartonRange } from './cartons.js';
import {
  addCbm,
  addKg,
  addMoney,
  cleanText,
  describeWeightUnit,
  formatNumber,
  parseNumber,
  quantityToBase,
  roundMoney,
  sameCbm,
  sameKg,
  sameMoney,
  splitMeasured,
  weightToKg,
} from './units.js';

export const RULES = [
  { code: 'MISSING_FIELD', severity: 'error', title: '缺少必填项', detail: '装箱单和发票都要有品名（中文或英文填一个即可）、数量和单位。装箱单还要有件数。' },
  { code: 'BAD_NUMBER', severity: 'error', title: '数字没法读', detail: '数量、件数、重量、体积、单价和金额要写成数字，小数点用「.」，千分位逗号可以留着。' },
  { code: 'NON_POSITIVE', severity: 'error', title: '不是正数', detail: '已经填写的数量、件数、重量、体积、单价和金额必须大于 0。' },
  { code: 'PACKAGES_NOT_INTEGER', severity: 'error', title: '件数不是整数', detail: '件数按箱或件来计，要是整数。' },
  { code: 'UNKNOWN_UNIT', severity: 'warning', title: '单位不认识', detail: '数量单位认识个/只/件/pcs、套/set、打/dozen、双/pair，以及公斤、克、磅、公吨。重量单位认识公斤、克、磅、公吨。不认识的单位不会拿去换算。' },
  { code: 'ASSUMED_KG', severity: 'warning', title: '重量单位按公斤', detail: '重量填了数字但没写单位时，比较和合计按公斤。若实际是克或磅，结果会差千倍或大约两倍。' },
  { code: 'UNIT_TON_AMBIGUOUS', severity: 'warning', title: '吨的口径', detail: '单位写成 ton 或 tons 时按公吨（1000 公斤）计算。美制短吨请改成磅。' },
  { code: 'NET_EXCEEDS_GROSS', severity: 'error', title: '净重大于毛重', detail: '先把克、公斤、磅换算成公斤。净重不应大于毛重，允许 1 克以内的四舍五入差。' },
  { code: 'GROSS_EQUALS_NET', severity: 'warning', title: '毛重等于净重', detail: '毛重和净重几乎一样时提醒你看一下是否没算包装。散装、裸装时这可以是对的。' },
  { code: 'QTY_NET_MISMATCH', severity: 'error', title: '数量和净重不一致', detail: '数量本身用重量作单位时，换算后应与净重一致。' },
  { code: 'MISSING_WEIGHT', severity: 'warning', title: '重量没填全', detail: '装箱单这一行缺少毛重或净重，就做不了毛净比较。' },
  { code: 'HS_FORMAT', severity: 'warning', title: 'HS 编码格式', detail: 'HS 不是必填。若填写，去掉点和空格后应为 4、6、8 或 10 位数字，且不夹字母。本工具不判断归类对不对。' },
  { code: 'CARTON_PARSE', severity: 'error', title: '箱号无法识别', detail: '箱号可以写成 1-20、1-10,12 或 C/NO. 1-20。范围太大（超过 5000 个号）或起止颠倒会报错。' },
  { code: 'CARTON_DUPLICATE', severity: 'error', title: '同一行箱号重复', detail: '同一行里同一个箱号写了两次。' },
  { code: 'CARTON_COUNT_MISMATCH', severity: 'error', title: '箱号个数和件数不一致', detail: '1-20 表示 20 个箱号，应等于这一行的件数。' },
  { code: 'CARTON_OVERLAP', severity: 'error', title: '箱号重叠', detail: '不同行不能占用同一个箱号。' },
  { code: 'CARTON_GAP', severity: 'warning', title: '箱号有缺号', detail: '从最小箱号到最大箱号之间若有空号，会列出来。这些箱子若不在本票，可以忽略。跨度超过 5000 时不再逐个列举。' },
  { code: 'CARTON_INCOMPLETE', severity: 'warning', title: '箱号没填齐', detail: '有的行写了箱号、有的行没写时，只检查已写出的箱号是否重叠，不检查缺号。' },
  { code: 'MISSING_CARTONS', severity: 'warning', title: '没有箱号', detail: '整张装箱单都没有箱号时，不做箱号衔接检查。' },
  { code: 'TOTAL_MISMATCH', severity: 'error', title: '合计对不上明细', detail: '表里的「合计」行，以及抬头里另行填写的合计，应等于明细相加。留空的合计不检查。重量先换算成公斤。' },
  { code: 'TOTAL_SKIPPED', severity: 'warning', title: '合计这次没对', detail: '有的明细数字读不全时，对应的那一项合计不再拿来对总，避免把残缺的和当成正确。' },
  { code: 'AMOUNT_MISMATCH', severity: 'error', title: '金额不等于数量乘单价', detail: '单价和金额都填了时，金额应等于数量 × 单价，允许 1 分的舍入差。金额留空则用计算值，不报错。' },
  { code: 'MIXED_UNITS_IN_GROUP', severity: 'warning', title: '同一品名单位混用', detail: '同一货物下若同时出现套和个、或双和个，不会把它们加在一起。打和个会按 1 打 = 12 个相加。' },
  { code: 'QTY_MISMATCH', severity: 'error', title: '发票数量和装箱数量不一致', detail: '两份单据都有明细时，按品名对应（中英文都可以，可用斜杠写在一起），比较换算后的数量。' },
  { code: 'UNIT_FAMILY_MISMATCH', severity: 'warning', title: '单位不能直接换算', detail: '打与个、只、pcs 按 12 进制换算。套、双不自动换成个数，因为一套或一双未必等于一个固定件数。' },
  { code: 'MISSING_ON_PACKING', severity: 'error', title: '发票有而装箱单没有', detail: '发票上的货物在装箱单里对不上品名。' },
  { code: 'MISSING_ON_INVOICE', severity: 'error', title: '装箱单有而发票没有', detail: '装箱单上的货物在发票里对不上品名。' },
  { code: 'AMBIGUOUS_MATCH', severity: 'warning', title: '品名对应到多行', detail: '一个品名同时对上另一份单据里的多条不同货物时，不自动判数量，请把品名写成能唯一对上的样子。' },
  { code: 'HS_MISMATCH', severity: 'warning', title: 'HS 编码不一致', detail: '同一货物两边都写了 HS，去掉标点后对不上，而且也不是位数上的前后缀关系。' },
  { code: 'HS_LESS_SPECIFIC', severity: 'warning', title: 'HS 编码位数不同', detail: '一边是另一边的前缀（例如 4 位对 6 位）时只提醒，不当成完全不同的编码。' },
  { code: 'WEIGHT_EACH_SUSPICIOUS', severity: 'warning', title: '单件毛重异常', detail: '单件毛重低于 0.01 公斤或高于 3000 公斤时提醒，常见原因是把克写成了公斤，或把整票重量写进一行。这不是法定限值。' },
  { code: 'VOLUME_EACH_SUSPICIOUS', severity: 'warning', title: '单件体积异常', detail: '单件体积大于 8 立方米或小于 0.00005 立方米时提醒。普通纸箱很少这么极端。' },
  { code: 'DENSITY_SUSPICIOUS', severity: 'warning', title: '重量和体积不协调', detail: '毛重除以体积高于 8000 kg/m³（高于常见钢材）或低于 5 kg/m³ 时提醒。空箱、泡货可能偏低，请自行判断。' },
];

const KNOWN = new Set(RULES.map((rule) => rule.code));

const TOTAL_WORDS = new Set(['合计', '总计', '小计', 'total', 'grandtotal', 'sum', '合计total', 'total合计']);

const DOC_LABEL = {
  packing: '装箱单',
  invoice: '商业发票',
  header: '抬头',
  cross: '对照',
};

function emit(issues, partial) {
  if (!KNOWN.has(partial.code)) {
    throw new Error(`未知规则编号 ${partial.code}`);
  }
  const issue = {
    packingRows: [],
    invoiceRows: [],
    fields: [],
    rowIndex: null,
    ...partial,
  };
  if (issue.doc === 'packing' && issue.rowIndex != null && !issue.packingRows.includes(issue.rowIndex)) {
    issue.packingRows = [issue.rowIndex];
  }
  if (issue.doc === 'invoice' && issue.rowIndex != null && !issue.invoiceRows.includes(issue.rowIndex)) {
    issue.invoiceRows = [issue.rowIndex];
  }
  issues.push(issue);
}

function where(doc, index) {
  if (index == null) return DOC_LABEL[doc] || '';
  return `${DOC_LABEL[doc]}第 ${index + 1} 行`;
}

function normalizeName(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，,。．.、:：;；'"“”‘’·]/g, '');
}

function isTotalBlob(value) {
  return TOTAL_WORDS.has(normalizeName(value));
}

export function isDisplayedTotal(row) {
  return isTotalBlob(`${cleanText(row?.description)}${cleanText(row?.descriptionEn)}`);
}

function lineNames(description, descriptionEn) {
  const found = [];
  for (const raw of [description, descriptionEn]) {
    if (!raw) continue;
    for (const part of String(raw).split(/[/／|｜]/)) {
      const name = normalizeName(part);
      if (name && !TOTAL_WORDS.has(name)) found.push(name);
    }
  }
  return [...new Set(found)];
}

function hsDigits(raw) {
  return cleanText(raw).replace(/\D/g, '');
}

function blankPacking(raw) {
  const keys = ['description', 'descriptionEn', 'hsCode', 'quantity', 'unit', 'packages', 'cartonNos', 'grossWeight', 'netWeight', 'measurement'];
  return keys.every((key) => !cleanText(raw?.[key]));
}

function blankInvoice(raw) {
  const keys = ['description', 'descriptionEn', 'hsCode', 'quantity', 'unit', 'unitPrice', 'amount'];
  return keys.every((key) => !cleanText(raw?.[key]));
}

function readPositive(raw, issues, doc, index, field, label) {
  const parsed = parseNumber(raw);
  if (parsed.empty) return { missing: true, value: null };
  if (parsed.invalid) {
    emit(issues, {
      code: 'BAD_NUMBER',
      severity: 'error',
      doc,
      rowIndex: index,
      fields: [field],
      message: `${where(doc, index)}：${label}「${cleanText(raw)}」不是可识别的数字。`,
    });
    return { missing: false, invalid: true, value: null };
  }
  if (parsed.value <= 0) {
    emit(issues, {
      code: 'NON_POSITIVE',
      severity: 'error',
      doc,
      rowIndex: index,
      fields: [field],
      message: `${where(doc, index)}：${label}必须大于 0。`,
    });
    return { missing: false, invalid: true, value: null };
  }
  return { missing: false, invalid: false, value: parsed.value };
}

function readWeight(raw, unitRaw, issues, doc, index, field, label) {
  const split = !cleanText(unitRaw) ? splitMeasured(raw) : null;
  const parsed = parseNumber(split ? split.value : raw);
  if (parsed.empty) return { missing: true, kg: null };
  if (parsed.invalid || parsed.value <= 0) {
    readPositive(split ? split.value : raw, issues, doc, index, field, label);
    return { missing: false, invalid: true, kg: null };
  }
  let unit = cleanText(unitRaw) || (split ? split.unit : '');
  if (!unit) {
    unit = 'kg';
    emit(issues, {
      code: 'ASSUMED_KG',
      severity: 'warning',
      doc,
      rowIndex: index,
      fields: [field === 'grossWeight' ? 'grossUnit' : 'netUnit', field],
      message: `${where(doc, index)}：${label}没有单位，已按公斤参与比较。如果其实是克或磅，请改单位。`,
    });
  }
  const described = describeWeightUnit(unit);
  if (!described.known) {
    emit(issues, {
      code: 'UNKNOWN_UNIT',
      severity: 'warning',
      doc,
      rowIndex: index,
      fields: [field === 'grossWeight' ? 'grossUnit' : 'netUnit'],
      message: `${where(doc, index)}：${label}单位「${unit}」不在常见清单里，这一格没有换算。`,
    });
    return { missing: false, invalid: true, kg: null };
  }
  if (described.ambiguousTon) {
    emit(issues, {
      code: 'UNIT_TON_AMBIGUOUS',
      severity: 'warning',
      doc,
      rowIndex: index,
      fields: [field],
      message: `${where(doc, index)}：${label}的 ton 已按公吨（1000 公斤）计算。若是美制短吨，请改成磅。`,
    });
  }
  return { missing: false, invalid: false, kg: weightToKg(parsed.value, unit), value: parsed.value, unit };
}

function checkHs(raw, issues, doc, index) {
  const text = cleanText(raw);
  if (!text) return '';
  const digits = hsDigits(text);
  const letters = /[A-Za-z\u4e00-\u9fff]/.test(text);
  if (letters || ![4, 6, 8, 10].includes(digits.length)) {
    emit(issues, {
      code: 'HS_FORMAT',
      severity: 'warning',
      doc,
      rowIndex: index,
      fields: ['hsCode'],
      message: `${where(doc, index)}：HS 编码「${text}」不像 4、6、8 或 10 位数字。这只检查写法，不判断归类。`,
    });
  }
  return digits;
}

function compareHsList(list) {
  const codes = [...new Set(list.filter(Boolean))];
  if (codes.length <= 1) return 'same';
  let prefix = false;
  for (let i = 0; i < codes.length; i += 1) {
    for (let j = i + 1; j < codes.length; j += 1) {
      const left = codes[i];
      const right = codes[j];
      if (left === right) continue;
      if (left.startsWith(right) || right.startsWith(left)) prefix = true;
      else return 'conflict';
    }
  }
  return prefix ? 'prefix' : 'same';
}

function preparePacking(raw, index, issues) {
  if (blankPacking(raw)) return null;
  const description = cleanText(raw.description);
  const descriptionEn = cleanText(raw.descriptionEn);
  const row = {
    index,
    description,
    descriptionEn,
    names: lineNames(description, descriptionEn),
    isTotal: isTotalBlob(`${description}${descriptionEn}`),
    unit: cleanText(raw.unit),
    cartonNos: cleanText(raw.cartonNos),
    hsDigits: '',
    qty: null,
    packages: null,
    grossKg: null,
    netKg: null,
    cbm: null,
    grossInvalid: false,
    netInvalid: false,
    packagesInvalid: false,
    cbmInvalid: false,
  };
  if (row.isTotal) {
    row.qty = readPositive(raw.quantity, issues, 'packing', index, 'quantity', '合计数量').value;
    row.packages = readPositive(raw.packages, issues, 'packing', index, 'packages', '合计件数').value;
    const gross = readWeight(raw.grossWeight, raw.grossUnit, issues, 'packing', index, 'grossWeight', '合计毛重');
    const net = readWeight(raw.netWeight, raw.netUnit, issues, 'packing', index, 'netWeight', '合计净重');
    row.grossKg = gross.kg;
    row.netKg = net.kg;
    row.cbm = readPositive(raw.measurement, issues, 'packing', index, 'measurement', '合计体积').value;
    const qtyParsed = parseNumber(raw.quantity);
    row.qtyMissing = qtyParsed.empty;
    row.packagesMissing = parseNumber(raw.packages).empty;
    row.grossMissing = gross.missing;
    row.netMissing = net.missing;
    row.cbmMissing = parseNumber(raw.measurement).empty;
    if (!qtyParsed.empty && row.unit) row.qtyConv = quantityToBase(row.qty, row.unit);
    return row;
  }

  if (!description && !descriptionEn) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'packing',
      rowIndex: index,
      fields: ['description', 'descriptionEn'],
      message: `${where('packing', index)}：缺少品名。中文或英文至少填一个。`,
    });
  }
  const qty = readPositive(raw.quantity, issues, 'packing', index, 'quantity', '数量');
  if (qty.missing) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'packing',
      rowIndex: index,
      fields: ['quantity'],
      message: `${where('packing', index)}：缺少数量。`,
    });
  }
  row.qty = qty.value;
  if (!row.unit) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'packing',
      rowIndex: index,
      fields: ['unit'],
      message: `${where('packing', index)}：缺少单位。`,
    });
  } else if (row.qty != null) {
    const conv = quantityToBase(row.qty, row.unit);
    if (!conv.ok) {
      emit(issues, {
        code: 'UNKNOWN_UNIT',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: ['unit'],
        message: `${where('packing', index)}：单位「${row.unit}」不在常见清单里，数量不会自动换算。件数栏的「件」不要和数量单位「件」搞混。`,
      });
    } else {
      row.qtyConv = conv;
      if (conv.ambiguousTon) {
        emit(issues, {
          code: 'UNIT_TON_AMBIGUOUS',
          severity: 'warning',
          doc: 'packing',
          rowIndex: index,
          fields: ['unit'],
          message: `${where('packing', index)}：数量单位 ton 已按公吨计算。若是美制短吨，请改成磅。`,
        });
      }
    }
  }

  const packages = readPositive(raw.packages, issues, 'packing', index, 'packages', '件数');
  if (packages.missing) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'packing',
      rowIndex: index,
      fields: ['packages'],
      message: `${where('packing', index)}：缺少件数。`,
    });
    row.packagesInvalid = true;
  } else if (packages.value != null && Math.abs(packages.value - Math.round(packages.value)) > 1e-6) {
    emit(issues, {
      code: 'PACKAGES_NOT_INTEGER',
      severity: 'error',
      doc: 'packing',
      rowIndex: index,
      fields: ['packages'],
      message: `${where('packing', index)}：件数 ${formatNumber(packages.value, 3)} 不是整数。`,
    });
    row.packagesInvalid = true;
  } else {
    row.packages = packages.value;
  }

  const gross = readWeight(raw.grossWeight, raw.grossUnit, issues, 'packing', index, 'grossWeight', '毛重');
  const net = readWeight(raw.netWeight, raw.netUnit, issues, 'packing', index, 'netWeight', '净重');
  row.grossKg = gross.kg;
  row.netKg = net.kg;
  row.grossInvalid = Boolean(gross.invalid);
  row.netInvalid = Boolean(net.invalid);
  if (!gross.invalid && !net.invalid) {
    if (gross.missing && net.missing) {
      emit(issues, {
        code: 'MISSING_WEIGHT',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: ['grossWeight', 'netWeight'],
        message: `${where('packing', index)}：没有填写毛重和净重。`,
      });
    } else if (gross.missing || net.missing) {
      emit(issues, {
        code: 'MISSING_WEIGHT',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: [gross.missing ? 'grossWeight' : 'netWeight'],
        message: `${where('packing', index)}：毛重和净重只填了一个，没法检查谁大谁小。`,
      });
    } else if (grams(net.kg) > grams(gross.kg) + 1) {
      emit(issues, {
        code: 'NET_EXCEEDS_GROSS',
        severity: 'error',
        doc: 'packing',
        rowIndex: index,
        fields: ['grossWeight', 'netWeight'],
        message: `${where('packing', index)}：净重约 ${formatNumber(net.kg, 3)} 公斤，大于毛重约 ${formatNumber(gross.kg, 3)} 公斤。`,
      });
    } else if (Math.abs(grams(net.kg) - grams(gross.kg)) <= 1 && grams(gross.kg) > 0) {
      emit(issues, {
        code: 'GROSS_EQUALS_NET',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: ['grossWeight', 'netWeight'],
        message: `${where('packing', index)}：毛重和净重几乎相同，请确认包装重量有没有算进去。`,
      });
    }
  }

  if (row.qtyConv?.family === 'mass' && row.netKg != null && !sameKg(row.qtyConv.base, row.netKg)) {
    emit(issues, {
      code: 'QTY_NET_MISMATCH',
      severity: 'error',
      doc: 'packing',
      rowIndex: index,
      fields: ['quantity', 'unit', 'netWeight'],
      message: `${where('packing', index)}：数量折合 ${formatNumber(row.qtyConv.base, 3)} 公斤，净重折合 ${formatNumber(row.netKg, 3)} 公斤，两者不一致。`,
    });
  }

  const cbm = readPositive(raw.measurement, issues, 'packing', index, 'measurement', '体积');
  row.cbm = cbm.value;
  row.cbmInvalid = Boolean(cbm.invalid);
  row.cbmMissing = cbm.missing;

  if (row.packages > 0 && row.grossKg != null) {
    const each = row.grossKg / row.packages;
    if (each < 0.01 || each > 3000) {
      emit(issues, {
        code: 'WEIGHT_EACH_SUSPICIOUS',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: ['grossWeight', 'packages'],
        message: `${where('packing', index)}：单件毛重大约 ${formatNumber(each, 3)} 公斤。低于 0.01 或高于 3000 时，常见情况是单位或件数写错。这不是法定限值。`,
      });
    }
  }
  if (row.packages > 0 && row.cbm != null) {
    const each = row.cbm / row.packages;
    if (each > 8 || each < 0.00005) {
      emit(issues, {
        code: 'VOLUME_EACH_SUSPICIOUS',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: ['measurement', 'packages'],
        message: `${where('packing', index)}：单件体积大约 ${formatNumber(each, 4)} 立方米，离普通纸箱很远，请确认小数点。`,
      });
    }
  }
  if (row.grossKg > 0 && row.cbm > 0) {
    const density = row.grossKg / row.cbm;
    if (density > 8000 || density < 5) {
      emit(issues, {
        code: 'DENSITY_SUSPICIOUS',
        severity: 'warning',
        doc: 'packing',
        rowIndex: index,
        fields: ['grossWeight', 'measurement'],
        message: `${where('packing', index)}：毛重 / 体积大约 ${formatNumber(density, 1)} kg/m³。高于 8000 或低于 5 时，请确认公斤和立方米有没有弄反。泡货可以偏低。`,
      });
    }
  }

  row.hsDigits = checkHs(raw.hsCode, issues, 'packing', index);
  return row;
}

function prepareInvoice(raw, index, issues) {
  if (blankInvoice(raw)) return null;
  const description = cleanText(raw.description);
  const descriptionEn = cleanText(raw.descriptionEn);
  const row = {
    index,
    description,
    descriptionEn,
    names: lineNames(description, descriptionEn),
    isTotal: isTotalBlob(`${description}${descriptionEn}`),
    unit: cleanText(raw.unit),
    qty: null,
    amount: null,
    amountKnown: false,
  };
  if (row.isTotal) {
    const qty = readPositive(raw.quantity, issues, 'invoice', index, 'quantity', '合计数量');
    row.qty = qty.value;
    row.qtyMissing = qty.missing;
    const amount = readPositive(raw.amount, issues, 'invoice', index, 'amount', '合计金额');
    row.amount = amount.value;
    row.amountKnown = amount.value != null;
    if (!qty.missing && row.unit && row.qty != null) row.qtyConv = quantityToBase(row.qty, row.unit);
    return row;
  }

  if (!description && !descriptionEn) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'invoice',
      rowIndex: index,
      fields: ['description', 'descriptionEn'],
      message: `${where('invoice', index)}：缺少品名。中文或英文至少填一个。`,
    });
  }
  const qty = readPositive(raw.quantity, issues, 'invoice', index, 'quantity', '数量');
  if (qty.missing) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'invoice',
      rowIndex: index,
      fields: ['quantity'],
      message: `${where('invoice', index)}：缺少数量。`,
    });
  }
  row.qty = qty.value;
  if (!row.unit) {
    emit(issues, {
      code: 'MISSING_FIELD',
      severity: 'error',
      doc: 'invoice',
      rowIndex: index,
      fields: ['unit'],
      message: `${where('invoice', index)}：缺少单位。`,
    });
  } else if (row.qty != null) {
    const conv = quantityToBase(row.qty, row.unit);
    if (!conv.ok) {
      emit(issues, {
        code: 'UNKNOWN_UNIT',
        severity: 'warning',
        doc: 'invoice',
        rowIndex: index,
        fields: ['unit'],
        message: `${where('invoice', index)}：单位「${row.unit}」不在常见清单里，数量不会自动换算。`,
      });
    } else {
      row.qtyConv = conv;
      if (conv.ambiguousTon) {
        emit(issues, {
          code: 'UNIT_TON_AMBIGUOUS',
          severity: 'warning',
          doc: 'invoice',
          rowIndex: index,
          fields: ['unit'],
          message: `${where('invoice', index)}：数量单位 ton 已按公吨计算。若是美制短吨，请改成磅。`,
        });
      }
    }
  }

  const price = readPositive(raw.unitPrice, issues, 'invoice', index, 'unitPrice', '单价');
  const amount = readPositive(raw.amount, issues, 'invoice', index, 'amount', '金额');
  if (row.qty != null && price.value != null && amount.value != null) {
    const computed = roundMoney(row.qty * price.value);
    if (!sameMoney(computed, amount.value)) {
      emit(issues, {
        code: 'AMOUNT_MISMATCH',
        severity: 'error',
        doc: 'invoice',
        rowIndex: index,
        fields: ['quantity', 'unitPrice', 'amount'],
        message: `${where('invoice', index)}：数量 × 单价 = ${formatMoneyish(computed)}，填写的金额是 ${formatMoneyish(amount.value)}。`,
      });
    }
  }
  if (amount.value != null) {
    row.amount = amount.value;
    row.amountKnown = true;
  } else if (row.qty != null && price.value != null) {
    row.amount = roundMoney(row.qty * price.value);
    row.amountKnown = true;
    row.amountComputed = true;
  }
  row.hsDigits = checkHs(raw.hsCode, issues, 'invoice', index);
  return row;
}

function grams(kg) {
  return Math.round(kg * 1000);
}

function formatMoneyish(value) {
  return formatNumber(roundMoney(value), 2);
}

function checkCartons(items, issues) {
  if (!items.length) return;
  const specs = items.map((row) => ({ row, parsed: parseCartonRange(row.cartonNos) }));
  const anyFilled = specs.some((spec) => !spec.parsed.empty);
  const anyError = specs.some((spec) => spec.parsed.error);
  if (!anyFilled && !anyError) {
    emit(issues, {
      code: 'MISSING_CARTONS',
      severity: 'warning',
      doc: 'packing',
      fields: ['cartonNos'],
      message: '装箱单没有填写箱号，未检查箱号是否衔接、重叠。',
    });
  } else if (anyFilled && specs.some((spec) => spec.parsed.empty)) {
    emit(issues, {
      code: 'CARTON_INCOMPLETE',
      severity: 'warning',
      doc: 'packing',
      fields: ['cartonNos'],
      message: '有的行没有箱号，这次只检查已填写的箱号是否重叠，不检查中间缺号。',
    });
  }

  const owners = new Map();
  for (const spec of specs) {
    if (spec.parsed.error) {
      emit(issues, {
        code: 'CARTON_PARSE',
        severity: 'error',
        doc: 'packing',
        rowIndex: spec.row.index,
        fields: ['cartonNos'],
        message: `${where('packing', spec.row.index)}：${spec.parsed.error}。`,
      });
      continue;
    }
    if (spec.parsed.empty) continue;
    const unique = [...new Set(spec.parsed.numbers)];
    if (unique.length !== spec.parsed.numbers.length) {
      emit(issues, {
        code: 'CARTON_DUPLICATE',
        severity: 'error',
        doc: 'packing',
        rowIndex: spec.row.index,
        fields: ['cartonNos'],
        message: `${where('packing', spec.row.index)}：同一个箱号在这一行里写了多次。`,
      });
    }
    if (spec.row.packages != null && unique.length !== spec.row.packages) {
      emit(issues, {
        code: 'CARTON_COUNT_MISMATCH',
        severity: 'error',
        doc: 'packing',
        rowIndex: spec.row.index,
        fields: ['cartonNos', 'packages'],
        message: `${where('packing', spec.row.index)}：箱号展开后有 ${unique.length} 个，件数是 ${formatNumber(spec.row.packages, 0)}。`,
      });
    }
    for (const number of unique) {
      if (!owners.has(number)) owners.set(number, []);
      owners.get(number).push(spec.row.index);
    }
  }

  const overlapped = [...owners.entries()].filter(([, idxs]) => new Set(idxs).size > 1);
  if (overlapped.length) {
    const nums = overlapped.map(([number]) => number).sort((a, b) => a - b);
    const preview = nums.slice(0, 8).join('、');
    const extra = nums.length > 8 ? `等 ${nums.length} 个` : '';
    const rowSet = [...new Set(overlapped.flatMap(([, idxs]) => idxs))].sort((a, b) => a - b);
    emit(issues, {
      code: 'CARTON_OVERLAP',
      severity: 'error',
      doc: 'packing',
      packingRows: rowSet,
      fields: ['cartonNos'],
      message: `箱号 ${preview}${extra} 出现在多行（${rowSet.map((index) => `第 ${index + 1} 行`).join('、')}）。`,
    });
  }

  const allFilledOk = specs.every((spec) => !spec.parsed.empty && !spec.parsed.error);
  if (allFilledOk && owners.size) {
    const nums = [...owners.keys()];
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    if (max - min > 5000) {
      emit(issues, {
        code: 'CARTON_GAP',
        severity: 'warning',
        doc: 'packing',
        fields: ['cartonNos'],
        message: `箱号从 ${min} 跨到 ${max}，跨度太大，没有逐个查缺号。`,
      });
    } else {
      const missing = [];
      for (let n = min; n <= max; n += 1) {
        if (!owners.has(n)) missing.push(n);
      }
      if (missing.length) {
        const preview = missing.slice(0, 12).join('、');
        const extra = missing.length > 12 ? `等 ${missing.length} 个` : '';
        emit(issues, {
          code: 'CARTON_GAP',
          severity: 'warning',
          doc: 'packing',
          fields: ['cartonNos'],
          message: `箱号从 ${min} 到 ${max} 之间缺少 ${preview}${extra}。若这些箱子不在本票，可以忽略这条提醒。`,
        });
      }
    }
  }
}

function sumPacking(items) {
  const totals = {
    lines: items.length,
    packages: 0,
    grossKg: 0,
    netKg: 0,
    cbm: 0,
    packagesComplete: true,
    grossComplete: true,
    netComplete: true,
    cbmComplete: true,
  };
  for (const row of items) {
    if (row.packages == null || row.packagesInvalid) totals.packagesComplete = false;
    else totals.packages += row.packages;
    if (row.grossKg == null || row.grossInvalid) totals.grossComplete = false;
    else totals.grossKg = addKg(totals.grossKg, row.grossKg);
    if (row.netKg == null || row.netInvalid) totals.netComplete = false;
    else totals.netKg = addKg(totals.netKg, row.netKg);
    if (row.cbm == null || row.cbmInvalid) {
      if (!row.cbmMissing) totals.cbmComplete = false;
      else totals.cbmComplete = false;
    } else totals.cbm = addCbm(totals.cbm, row.cbm);
  }
  if (!items.length) {
    totals.packagesComplete = false;
    totals.grossComplete = false;
    totals.netComplete = false;
    totals.cbmComplete = false;
  }
  return totals;
}

function sumInvoice(items) {
  const totals = { lines: items.length, amount: 0, amountComplete: items.length > 0 };
  for (const row of items) {
    if (!row.amountKnown || row.amount == null) totals.amountComplete = false;
    else totals.amount = addMoney(totals.amount, row.amount);
  }
  return totals;
}

function compareMeasure(issues, { label, declared, actual, complete, same, doc, rowIndex, fields }) {
  if (declared == null) return;
  if (!complete) {
    emit(issues, {
      code: 'TOTAL_SKIPPED',
      severity: 'warning',
      doc,
      rowIndex,
      fields,
      message: `${label}这次没有对总，因为有的明细没能读全。`,
    });
    return;
  }
  if (!same(declared, actual)) {
    emit(issues, {
      code: 'TOTAL_MISMATCH',
      severity: 'error',
      doc,
      rowIndex,
      fields,
      message: `${label}写的是 ${formatNumber(declared, 3)}，明细加总是 ${formatNumber(actual, 3)}。`,
    });
  }
}

function headerWeightKg(raw, unitRaw, issues, label, field) {
  const split = !cleanText(unitRaw) ? splitMeasured(raw) : null;
  const parsed = parseNumber(split ? split.value : raw);
  if (parsed.empty) return null;
  if (parsed.invalid || parsed.value <= 0) {
    readPositive(split ? split.value : raw, issues, 'header', null, field, label);
    return undefined;
  }
  let unit = cleanText(unitRaw) || (split ? split.unit : '');
  if (!unit) {
    unit = 'kg';
    emit(issues, {
      code: 'ASSUMED_KG',
      severity: 'warning',
      doc: 'header',
      fields: [field === 'totalGross' ? 'totalGrossUnit' : 'totalNetUnit', field],
      message: `抬头的${label}没有单位，已按公斤对总。`,
    });
  }
  const described = describeWeightUnit(unit);
  if (!described.known) {
    emit(issues, {
      code: 'UNKNOWN_UNIT',
      severity: 'warning',
      doc: 'header',
      fields: [field],
      message: `抬头的${label}单位「${unit}」不认识，这项合计没有对总。`,
    });
    return undefined;
  }
  if (described.ambiguousTon) {
    emit(issues, {
      code: 'UNIT_TON_AMBIGUOUS',
      severity: 'warning',
      doc: 'header',
      fields: [field],
      message: `抬头的${label}写成 ton，已按公吨对总。`,
    });
  }
  return weightToKg(parsed.value, unit);
}

function checkHeaderTotals(header, packingTotals, invoiceTotals, packingItems, issues) {
  const packages = readPositive(header.totalPackages, issues, 'header', null, 'totalPackages', '件数合计');
  compareMeasure(issues, {
    label: '抬头件数合计',
    declared: packages.missing ? null : packages.value,
    actual: packingTotals.packages,
    complete: packingTotals.packagesComplete && !packages.invalid,
    same: (a, b) => Math.abs(a - b) < 1e-6,
    doc: 'header',
    fields: ['totalPackages'],
  });

  const grossKg = headerWeightKg(header.totalGross, header.totalGrossUnit, issues, '毛重合计', 'totalGross');
  if (grossKg != null) {
    compareMeasure(issues, {
      label: '抬头毛重合计（公斤）',
      declared: grossKg,
      actual: packingTotals.grossKg,
      complete: packingTotals.grossComplete,
      same: sameKg,
      doc: 'header',
      fields: ['totalGross'],
    });
  }
  const netKg = headerWeightKg(header.totalNet, header.totalNetUnit, issues, '净重合计', 'totalNet');
  if (netKg != null) {
    compareMeasure(issues, {
      label: '抬头净重合计（公斤）',
      declared: netKg,
      actual: packingTotals.netKg,
      complete: packingTotals.netComplete,
      same: sameKg,
      doc: 'header',
      fields: ['totalNet'],
    });
  }
  const cbm = readPositive(header.totalCbm, issues, 'header', null, 'totalCbm', '体积合计');
  compareMeasure(issues, {
    label: '抬头体积合计',
    declared: cbm.missing ? null : cbm.value,
    actual: packingTotals.cbm,
    complete: packingTotals.cbmComplete && !cbm.invalid,
    same: sameCbm,
    doc: 'header',
    fields: ['totalCbm'],
  });
  const amount = readPositive(header.totalAmount, issues, 'header', null, 'totalAmount', '金额合计');
  compareMeasure(issues, {
    label: '抬头金额合计',
    declared: amount.missing ? null : amount.value,
    actual: invoiceTotals.amount,
    complete: invoiceTotals.amountComplete && !amount.invalid,
    same: sameMoney,
    doc: 'header',
    fields: ['totalAmount'],
  });

  void packingItems;
}

function checkTotalRows(totalRows, items, totals, kind, issues) {
  for (const row of totalRows) {
    if (kind === 'packing') {
      compareMeasure(issues, {
        label: `${where('packing', row.index)}的件数`,
        declared: row.packagesMissing ? null : row.packages,
        actual: totals.packages,
        complete: totals.packagesComplete && row.packages != null,
        same: (a, b) => Math.abs(a - b) < 1e-6,
        doc: 'packing',
        rowIndex: row.index,
        fields: ['packages'],
      });
      compareMeasure(issues, {
        label: `${where('packing', row.index)}的毛重（公斤）`,
        declared: row.grossMissing ? null : row.grossKg,
        actual: totals.grossKg,
        complete: totals.grossComplete && row.grossKg != null,
        same: sameKg,
        doc: 'packing',
        rowIndex: row.index,
        fields: ['grossWeight'],
      });
      compareMeasure(issues, {
        label: `${where('packing', row.index)}的净重（公斤）`,
        declared: row.netMissing ? null : row.netKg,
        actual: totals.netKg,
        complete: totals.netComplete && row.netKg != null,
        same: sameKg,
        doc: 'packing',
        rowIndex: row.index,
        fields: ['netWeight'],
      });
      compareMeasure(issues, {
        label: `${where('packing', row.index)}的体积`,
        declared: row.cbmMissing ? null : row.cbm,
        actual: totals.cbm,
        complete: totals.cbmComplete && row.cbm != null,
        same: sameCbm,
        doc: 'packing',
        rowIndex: row.index,
        fields: ['measurement'],
      });
      const itemQty = sumGroupQty(items);
      if (!row.qtyMissing && row.qty != null && row.qtyConv?.ok && !itemQty.mixed && !itemQty.unknown && itemQty.family) {
        if (row.qtyConv.family !== itemQty.family) {
          emit(issues, {
            code: 'UNIT_FAMILY_MISMATCH',
            severity: 'warning',
            doc: 'packing',
            rowIndex: row.index,
            fields: ['unit'],
            message: `${where('packing', row.index)}：合计数量的单位和明细不是同一类，没有对数量合计。`,
          });
        } else {
          compareMeasure(issues, {
            label: `${where('packing', row.index)}的数量（折合 ${itemQty.baseUnit}）`,
            declared: row.qtyConv.base,
            actual: itemQty.base,
            complete: true,
            same: (a, b) => (itemQty.family === 'mass' ? sameKg(a, b) : Math.abs(a - b) < 1e-6),
            doc: 'packing',
            rowIndex: row.index,
            fields: ['quantity'],
          });
        }
      }
    } else {
      compareMeasure(issues, {
        label: `${where('invoice', row.index)}的金额`,
        declared: row.amountKnown ? row.amount : null,
        actual: totals.amount,
        complete: totals.amountComplete && row.amountKnown,
        same: sameMoney,
        doc: 'invoice',
        rowIndex: row.index,
        fields: ['amount'],
      });
    }
  }
}

function sumGroupQty(rows) {
  let family = null;
  let base = 0;
  let baseUnit = '';
  const texts = [];
  let mixed = false;
  let unknown = false;
  for (const row of rows) {
    if (row.qty == null || !row.unit) {
      unknown = true;
      continue;
    }
    const conv = row.qtyConv && row.qtyConv.ok ? row.qtyConv : quantityToBase(row.qty, row.unit);
    texts.push(`${formatNumber(row.qty, 3)} ${row.unit}`.trim());
    if (!conv.ok) {
      unknown = true;
      continue;
    }
    if (family && family !== conv.family) mixed = true;
    if (!family) {
      family = conv.family;
      baseUnit = conv.baseUnit;
    }
    if (!family || conv.family === family) base += conv.base;
  }
  return { family, base, baseUnit, texts, mixed, unknown };
}

function cluster(rows) {
  const parent = rows.map((_, index) => index);
  function find(index) {
    let cursor = index;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }
    return cursor;
  }
  function union(left, right) {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[a] = b;
  }
  const owner = new Map();
  rows.forEach((row, index) => {
    for (const name of row.names) {
      if (owner.has(name)) union(index, owner.get(name));
      else owner.set(name, index);
    }
  });
  const groups = new Map();
  rows.forEach((row, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(row);
  });
  return [...groups.values()].map((groupRows) => ({
    rows: groupRows,
    names: [...new Set(groupRows.flatMap((row) => row.names))],
    label: groupRows.map((row) => row.description || row.descriptionEn).find(Boolean) || '未命名',
    qty: sumGroupQty(groupRows),
    hs: [...new Set(groupRows.map((row) => row.hsDigits).filter(Boolean))],
  }));
}

function shares(left, right) {
  return left.names.some((name) => right.names.includes(name));
}

function qtyPhrase(qty) {
  const shown = qty.texts.join(' + ') || '未填数量';
  if (!qty.baseUnit || qty.mixed || qty.unknown) return shown;
  const alreadyBase = qty.texts.length === 1 && qty.texts[0].endsWith(` ${qty.baseUnit}`);
  if (alreadyBase) return shown;
  return `${shown}（折合 ${formatNumber(qty.base, 3)} ${qty.baseUnit}）`;
}

function checkGroups(groups, doc, issues) {
  for (const group of groups) {
    if (group.qty.mixed) {
      emit(issues, {
        code: 'MIXED_UNITS_IN_GROUP',
        severity: 'warning',
        doc,
        rowIndex: group.rows[0].index,
        packingRows: doc === 'packing' ? group.rows.map((row) => row.index) : [],
        invoiceRows: doc === 'invoice' ? group.rows.map((row) => row.index) : [],
        fields: ['unit'],
        message: `「${group.label}」在${DOC_LABEL[doc]}里用了不能直接相加的单位。套、双不会自动换成个。`,
      });
    }
    const relation = compareHsList(group.hs);
    if (relation === 'conflict' || relation === 'prefix') {
      emit(issues, {
        code: relation === 'conflict' ? 'HS_MISMATCH' : 'HS_LESS_SPECIFIC',
        severity: 'warning',
        doc,
        rowIndex: group.rows[0].index,
        fields: ['hsCode'],
        message: relation === 'conflict'
          ? `「${group.label}」在${DOC_LABEL[doc]}的几行里 HS 编码不一致。`
          : `「${group.label}」在${DOC_LABEL[doc]}里的 HS 编码位数不同，但前缀相同。`,
      });
    }
  }
}

function checkCross(packingItems, invoiceItems, issues) {
  const packingNamed = packingItems.filter((row) => row.names.length);
  const invoiceNamed = invoiceItems.filter((row) => row.names.length);
  if (!packingNamed.length || !invoiceNamed.length) {
    return { crossChecked: false, matches: [] };
  }
  const packingGroups = cluster(packingNamed);
  const invoiceGroups = cluster(invoiceNamed);
  checkGroups(packingGroups, 'packing', issues);
  checkGroups(invoiceGroups, 'invoice', issues);

  const packHits = invoiceGroups.map((group) => packingGroups.flatMap((other, index) => (shares(group, other) ? [index] : [])));
  const invHits = packingGroups.map((group) => invoiceGroups.flatMap((other, index) => (shares(group, other) ? [index] : [])));
  const usedInvoice = new Set();
  const usedPacking = new Set();
  const matches = [];

  function pushMatch(status, invoiceGroup, packingGroup, message) {
    matches.push({
      status,
      label: (invoiceGroup || packingGroup).label,
      invoiceText: invoiceGroup ? qtyPhrase(invoiceGroup.qty) : '—',
      packingText: packingGroup ? qtyPhrase(packingGroup.qty) : '—',
      message,
      invoiceRows: invoiceGroup ? invoiceGroup.rows.map((row) => row.index) : [],
      packingRows: packingGroup ? packingGroup.rows.map((row) => row.index) : [],
    });
  }

  for (let index = 0; index < invoiceGroups.length; index += 1) {
    const hits = packHits[index];
    if (hits.length === 1 && invHits[hits[0]].length === 1) {
      const packingIndex = hits[0];
      usedInvoice.add(index);
      usedPacking.add(packingIndex);
      const invoiceGroup = invoiceGroups[index];
      const packingGroup = packingGroups[packingIndex];
      const left = invoiceGroup.qty;
      const right = packingGroup.qty;
      let status = 'match';
      let message = '数量一致。';
      if (left.mixed || right.mixed || left.unknown || right.unknown) {
        status = 'unit';
        message = '有的单位没法换算，所以没有判定数量是否一致。';
      } else if (left.family !== right.family) {
        status = 'unit';
        message = `发票是${qtyPhrase(left)}，装箱单是${qtyPhrase(right)}。套、双和个数不会自动互换。`;
        emit(issues, {
          code: 'UNIT_FAMILY_MISMATCH',
          severity: 'warning',
          doc: 'cross',
          fields: ['quantity', 'unit'],
          invoiceRows: invoiceGroup.rows.map((row) => row.index),
          packingRows: packingGroup.rows.map((row) => row.index),
          message: `「${invoiceGroup.label}」：${message}`,
        });
      } else if (!(left.family === 'mass' ? sameKg(left.base, right.base) : Math.abs(left.base - right.base) < 1e-6)) {
        status = 'mismatch';
        message = `发票是 ${qtyPhrase(left)}，装箱单是 ${qtyPhrase(right)}。`;
        emit(issues, {
          code: 'QTY_MISMATCH',
          severity: 'error',
          doc: 'cross',
          fields: ['quantity', 'unit'],
          invoiceRows: invoiceGroup.rows.map((row) => row.index),
          packingRows: packingGroup.rows.map((row) => row.index),
          message: `「${invoiceGroup.label}」对不上：${message}`,
        });
      }
      const relation = compareHsList([...invoiceGroup.hs, ...packingGroup.hs]);
      if (invoiceGroup.hs.length && packingGroup.hs.length && (relation === 'conflict' || relation === 'prefix')) {
        const code = relation === 'conflict' ? 'HS_MISMATCH' : 'HS_LESS_SPECIFIC';
        const hsMessage = relation === 'conflict'
          ? `「${invoiceGroup.label}」在发票和装箱单上的 HS 编码不一致。`
          : `「${invoiceGroup.label}」的 HS 编码一边更短，但是另一边的前缀。请确认是不是同一编码。`;
        emit(issues, {
          code,
          severity: 'warning',
          doc: 'cross',
          fields: ['hsCode'],
          invoiceRows: invoiceGroup.rows.map((row) => row.index),
          packingRows: packingGroup.rows.map((row) => row.index),
          message: hsMessage,
        });
        if (status === 'match') message = hsMessage;
      }
      pushMatch(status, invoiceGroup, packingGroup, message);
    }
  }

  for (let index = 0; index < invoiceGroups.length; index += 1) {
    if (usedInvoice.has(index)) continue;
    const group = invoiceGroups[index];
    if (packHits[index].length === 0) {
      emit(issues, {
        code: 'MISSING_ON_PACKING',
        severity: 'error',
        doc: 'cross',
        fields: ['description'],
        invoiceRows: group.rows.map((row) => row.index),
        message: `发票上的「${group.label}」在装箱单里没有对上的品名。`,
      });
      pushMatch('invoice_only', group, null, '装箱单里没有这一品名。');
    } else {
      emit(issues, {
        code: 'AMBIGUOUS_MATCH',
        severity: 'warning',
        doc: 'cross',
        fields: ['description'],
        invoiceRows: group.rows.map((row) => row.index),
        packingRows: packHits[index].flatMap((hit) => packingGroups[hit].rows.map((row) => row.index)),
        message: `「${group.label}」对应到了装箱单里的多条货物，没有自动比数量。`,
      });
      pushMatch('ambiguous', group, null, '对应关系不唯一。');
    }
  }
  for (let index = 0; index < packingGroups.length; index += 1) {
    if (usedPacking.has(index)) continue;
    const group = packingGroups[index];
    if (invHits[index].length === 0) {
      emit(issues, {
        code: 'MISSING_ON_INVOICE',
        severity: 'error',
        doc: 'cross',
        fields: ['description'],
        packingRows: group.rows.map((row) => row.index),
        message: `装箱单上的「${group.label}」在发票里没有对上的品名。`,
      });
      pushMatch('packing_only', null, group, '发票里没有这一品名。');
    } else if (![...usedInvoice].some((invoiceIndex) => packHits[invoiceIndex]?.includes(index))) {
      emit(issues, {
        code: 'AMBIGUOUS_MATCH',
        severity: 'warning',
        doc: 'cross',
        fields: ['description'],
        packingRows: group.rows.map((row) => row.index),
        message: `装箱单上的「${group.label}」对应到了发票里的多条货物，没有自动比数量。`,
      });
      pushMatch('ambiguous', null, group, '对应关系不唯一。');
    }
  }

  return { crossChecked: true, matches };
}

export function validateShipment(input) {
  const header = input?.header || {};
  const issues = [];
  const packingPrepared = (Array.isArray(input?.packing) ? input.packing : [])
    .map((row, index) => preparePacking(row || {}, index, issues))
    .filter(Boolean);
  const invoicePrepared = (Array.isArray(input?.invoice) ? input.invoice : [])
    .map((row, index) => prepareInvoice(row || {}, index, issues))
    .filter(Boolean);

  const packingTotalsRows = packingPrepared.filter((row) => row.isTotal);
  const invoiceTotalsRows = invoicePrepared.filter((row) => row.isTotal);
  const packingItems = packingPrepared.filter((row) => !row.isTotal);
  const invoiceItems = invoicePrepared.filter((row) => !row.isTotal);

  checkCartons(packingItems, issues);
  const packingTotals = sumPacking(packingItems);
  const invoiceTotals = sumInvoice(invoiceItems);
  checkHeaderTotals(header, packingTotals, invoiceTotals, packingItems, issues);
  checkTotalRows(packingTotalsRows, packingItems, packingTotals, 'packing', issues);
  checkTotalRows(invoiceTotalsRows, invoiceItems, invoiceTotals, 'invoice', issues);
  const cross = checkCross(packingItems, invoiceItems, issues);

  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.filter((issue) => issue.severity === 'warning').length;
  return {
    ok: errorCount === 0,
    errorCount,
    warningCount,
    issues,
    totals: { packing: packingTotals, invoice: invoiceTotals },
    matches: cross.matches,
    crossChecked: cross.crossChecked,
  };
}
