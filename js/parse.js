/**
 * 把粘贴的表格或 CSV 读成明细行。不访问网络。
 */

import { cleanText, splitMeasured } from './units.js';

export const PACKING_FIELDS = [
  'description',
  'descriptionEn',
  'hsCode',
  'quantity',
  'unit',
  'packages',
  'cartonNos',
  'grossWeight',
  'grossUnit',
  'netWeight',
  'netUnit',
  'measurement',
];

export const INVOICE_FIELDS = [
  'description',
  'descriptionEn',
  'hsCode',
  'quantity',
  'unit',
  'unitPrice',
  'amount',
];

const ALIASES = [
  ['descriptionEn', ['英文品名', '英文名称', 'englishname', 'descriptionen', 'descen', 'goodsnameen']],
  ['description', ['品名', '货物名称', '商品名称', 'description', 'goodsdescription', 'commodity', 'goods']],
  ['hsCode', ['hs编码', 'hscode', '海关编码', '商品编码', '税号', 'hs']],
  ['quantity', ['数量', 'quantity', 'qty']],
  ['grossUnit', ['毛重单位', 'gwunit', 'grossunit']],
  ['netUnit', ['净重单位', 'nwunit', 'netunit']],
  ['grossWeight', ['毛重', 'grossweight', 'gross', 'gw']],
  ['netWeight', ['净重', 'netweight', 'net', 'nw']],
  ['packages', ['包装件数', '件数', '箱数', 'packages', 'pkgs', 'ctns', 'cartons', 'noofpkgs', 'pkg']],
  ['cartonNos', ['箱号', 'cartonno', 'cartonnos', 'caseno', 'casenos', 'ctnno', 'carton']],
  ['measurement', ['体积', 'measurement', 'meas', '尺码']],
  ['unitPrice', ['单价', 'unitprice', 'price']],
  ['amount', ['金额', '总价', 'amount', 'amt', 'lineamount']],
  ['unit', ['单位', 'unit', 'uom']],
];

function normHeader(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[（）()[\]【】._:：/／\\-]/g, '')
    .replace(/usd|cny|rmb|eur|美元|人民币/g, '')
    .replace(/kgs|kg|公斤|千克/g, '')
    .replace(/cbm|m³|m3|立方米/g, '');
}

function unitHint(value) {
  const text = cleanText(value).toLowerCase();
  if (/kg|kgs|公斤|千克/.test(text)) return 'kg';
  if (/磅|\blbs?\b/.test(text)) return 'lb';
  if (/(^|[^a-z])g([^a-z]|$)|克/.test(text)) return 'g';
  return '';
}

export function headerField(value) {
  const key = normHeader(value);
  if (!key) return null;
  for (const [field, aliases] of ALIASES) {
    if (aliases.includes(key)) return field;
  }
  return null;
}

function emptyRow() {
  return {
    description: '',
    descriptionEn: '',
    hsCode: '',
    quantity: '',
    unit: '',
    packages: '',
    cartonNos: '',
    grossWeight: '',
    grossUnit: '',
    netWeight: '',
    netUnit: '',
    measurement: '',
    unitPrice: '',
    amount: '',
  };
}

function applyEmbedded(row, valueField, unitField) {
  if (cleanText(row[unitField])) return;
  const split = splitMeasured(row[valueField]);
  if (!split) return;
  row[valueField] = split.value;
  row[unitField] = split.unit;
}

export function parseDelimited(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!cleanText(source)) return [];
  const firstLine = source.split('\n')[0];
  let delimiter = ',';
  if (firstLine.includes('\t')) delimiter = '\t';
  else if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) delimiter = ';';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((line) => line.some((item) => cleanText(item)));
}

export function rowsFromMatrix(matrix) {
  const grid = (matrix || []).map((line) => (line || []).map((cell) => cleanText(cell)));
  const nonempty = grid.filter((line) => line.some(Boolean));
  if (!nonempty.length) {
    return { rows: [], mapped: [], notes: [], error: '没有读到任何内容。' };
  }

  const headerCells = nonempty[0].map(headerField);
  const recognized = headerCells.filter(Boolean);
  let dataLines = nonempty;
  let fields = [];
  const notes = [];
  let columnHints = {};

  if (recognized.length >= 2) {
    fields = headerCells;
    dataLines = nonempty.slice(1);
    const seen = new Map();
    nonempty[0].forEach((label, index) => {
      const field = fields[index];
      if (!field) return;
      if (seen.has(field)) {
        notes.push(`列「${label}」和「${seen.get(field)}」都像是同一项，已采用靠前的一列。`);
      } else {
        seen.set(field, label);
      }
    });
    columnHints = {};
    nonempty[0].forEach((label, index) => {
      const field = fields[index];
      const hint = unitHint(label);
      if (field === 'grossWeight' && hint) columnHints.grossUnit = hint;
      if (field === 'netWeight' && hint) columnHints.netUnit = hint;
    });
    if (columnHints.grossUnit) notes.push(`毛重列表头带有单位，空着的毛重单位按 ${columnHints.grossUnit} 填写。`);
    if (columnHints.netUnit) notes.push(`净重列表头带有单位，空着的净重单位按 ${columnHints.netUnit} 填写。`);
  } else if (nonempty[0].length === PACKING_FIELDS.length) {
    fields = PACKING_FIELDS;
    notes.push('没有识别到表头，已按装箱单模板的列顺序读入。');
  } else if (nonempty[0].length === INVOICE_FIELDS.length) {
    fields = INVOICE_FIELDS;
    notes.push('没有识别到表头，已按商业发票模板的列顺序读入。');
  } else {
    return {
      rows: [],
      mapped: [],
      notes: [],
      error: '没有识别到表头。请带上「品名、数量、单位」等列名，或先下载模板。',
    };
  }

  const rows = dataLines.map((line) => {
    const row = emptyRow();
    fields.forEach((field, index) => {
      if (!field || row[field]) return;
      row[field] = line[index] || '';
    });
    if (!row.grossUnit && columnHints.grossUnit && row.grossWeight) row.grossUnit = columnHints.grossUnit;
    if (!row.netUnit && columnHints.netUnit && row.netWeight) row.netUnit = columnHints.netUnit;
    applyEmbedded(row, 'grossWeight', 'grossUnit');
    applyEmbedded(row, 'netWeight', 'netUnit');
    applyEmbedded(row, 'quantity', 'unit');
    return row;
  }).filter((row) => Object.values(row).some((value) => cleanText(value)));

  const mapped = fields.filter(Boolean);
  let docHint = null;
  const hasPacking = mapped.some((field) => ['packages', 'cartonNos', 'grossWeight', 'netWeight', 'measurement'].includes(field));
  const hasInvoice = mapped.some((field) => ['unitPrice', 'amount'].includes(field));
  if (hasInvoice && !hasPacking) docHint = 'invoice';
  else if (hasPacking && !hasInvoice) docHint = 'packing';

  if (!rows.length) {
    return { rows, mapped, notes, docHint, error: '表头之下没有明细。' };
  }
  return { rows, mapped, notes, docHint, error: null };
}

export function parseTable(text) {
  return rowsFromMatrix(parseDelimited(text));
}
