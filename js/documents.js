/**
 * 三种草稿的数据结构。文案是本工具自己写的，不是任何机构的表格。
 */

import { isDisplayedTotal } from './validate.js';
import { cleanText, formatMoney, formatNumber } from './units.js';

export const DRAFT_NOTE =
  '本草稿由 trade-docs-helper 在浏览器本地生成，只供学习和起草。出运、报关、收汇或提交检验前，必须按合同、信用证和实际要求人工复核。本页不是任何机关、银行或教材的空白表格，也不提供归类、报关或检验结论。';

function filled(row, keys) {
  return keys.some((key) => cleanText(row?.[key]));
}

function packingLines(shipment) {
  return (shipment?.packing || []).filter((row) => filled(row, [
    'description', 'descriptionEn', 'hsCode', 'quantity', 'unit', 'packages', 'cartonNos', 'grossWeight', 'netWeight', 'measurement',
  ]) && !isDisplayedTotal(row));
}

function invoiceLines(shipment) {
  return (shipment?.invoice || []).filter((row) => filled(row, [
    'description', 'descriptionEn', 'hsCode', 'quantity', 'unit', 'unitPrice', 'amount',
  ]) && !isDisplayedTotal(row));
}

function meta(header) {
  return [
    { zh: '卖方', en: 'Seller', value: [header.seller, header.sellerEn].filter(Boolean).join('\n') },
    { zh: '买方', en: 'Buyer', value: [header.buyer, header.buyerEn].filter(Boolean).join('\n') },
    { zh: '发票号', en: 'Invoice No.', value: header.invoiceNo || '' },
    { zh: '合同号', en: 'Contract No.', value: header.contractNo || '' },
    { zh: '日期', en: 'Date', value: header.date || '' },
    { zh: '装运港', en: 'Port of loading', value: header.portOfLoading || '' },
    { zh: '目的港', en: 'Port of discharge', value: header.portOfDischarge || '' },
    { zh: '贸易术语', en: 'Trade term', value: header.incoterm || '' },
    { zh: '币种', en: 'Currency', value: header.currency || '' },
  ].filter((item) => cleanText(item.value));
}

export function buildPackingDraft(shipment, validation) {
  const header = shipment?.header || {};
  const totals = validation?.totals?.packing;
  const rows = packingLines(shipment).map((row, index) => ({
    no: String(index + 1),
    description: row.description || '',
    descriptionEn: row.descriptionEn || '',
    hsCode: row.hsCode || '',
    quantity: row.quantity || '',
    unit: row.unit || '',
    packages: row.packages || '',
    cartonNos: row.cartonNos || '',
    gross: [row.grossWeight, row.grossUnit || (row.grossWeight ? 'kg' : '')].filter(Boolean).join(' '),
    net: [row.netWeight, row.netUnit || (row.netWeight ? 'kg' : '')].filter(Boolean).join(' '),
    measurement: row.measurement || '',
  }));
  return {
    titleZh: '装箱单',
    titleEn: 'PACKING LIST',
    draftMark: '草稿 DRAFT',
    meta: meta(header),
    marks: header.marks || '',
    rows,
    totals: totals ? {
      packages: totals.packagesComplete ? formatNumber(totals.packages, 0) : '',
      grossKg: totals.grossComplete ? formatNumber(totals.grossKg, 3) : '',
      netKg: totals.netComplete ? formatNumber(totals.netKg, 3) : '',
      cbm: totals.cbmComplete ? formatNumber(totals.cbm, 4) : '',
      incomplete: !totals.packagesComplete || !totals.grossComplete || !totals.netComplete || !totals.cbmComplete,
    } : null,
    note: DRAFT_NOTE,
  };
}

export function buildReconciliation(shipment, validation) {
  const header = shipment?.header || {};
  const totals = validation?.totals || {};
  const statusText = {
    match: '数量一致',
    mismatch: '数量不一致',
    unit: '单位没法直接比',
    invoice_only: '只在发票',
    packing_only: '只在装箱单',
    ambiguous: '对应不唯一',
  };
  return {
    titleZh: '发票与装箱单对照',
    titleEn: 'INVOICE / PACKING RECONCILIATION',
    draftMark: '核对摘要 SUMMARY',
    meta: meta(header).slice(0, 5),
    crossChecked: Boolean(validation?.crossChecked),
    rows: (validation?.matches || []).map((match) => ({
      label: match.label,
      invoiceText: match.invoiceText,
      packingText: match.packingText,
      status: statusText[match.status] || match.status,
      message: match.message || '',
    })),
    totals: [
      ['装箱单件数', totals.packing ? formatNumber(totals.packing.packages, 0) : ''],
      ['毛重合计 kg', totals.packing?.grossComplete ? formatNumber(totals.packing.grossKg, 3) : '未齐'],
      ['净重合计 kg', totals.packing?.netComplete ? formatNumber(totals.packing.netKg, 3) : '未齐'],
      ['体积合计 m³', totals.packing?.cbmComplete ? formatNumber(totals.packing.cbm, 4) : '未齐'],
      [`发票金额 ${header.currency || ''}`.trim(), totals.invoice?.amountComplete ? formatMoney(totals.invoice.amount) : '未齐'],
    ],
    issues: validation?.issues || [],
    note: '这是两份明细的数量对照，不是银行审单结论。只填了一份单据时不做交叉核对。',
  };
}

export function buildInspectionDraft(shipment, validation) {
  const header = shipment?.header || {};
  const packing = validation?.totals?.packing;
  const lines = packingLines(shipment);
  const issues = validation?.issues || [];
  const blocking = issues.filter((issue) => issue.severity === 'error');
  const caution = issues.filter((issue) => issue.severity === 'warning');
  return {
    titleZh: '检验记录草稿',
    titleEn: 'INSPECTION NOTES DRAFT',
    draftMark: '教学用骨架，不是检验证书',
    note: DRAFT_NOTE,
    sections: [
      {
        zh: '基本情况',
        en: 'Basic information',
        paragraphs: [
          '下面是从抬头和明细抄来的背景，方便上课时练习怎么记一票货。空白的地方留着，不要为了看起来完整而编造。',
        ],
        fields: [
          ['货物', lines.map((row) => row.description || row.descriptionEn).filter(Boolean).join('、') || '待填写'],
          ['发票号 / 合同号', [header.invoiceNo, header.contractNo].filter(Boolean).join(' / ') || '待填写'],
          ['卖方', header.seller || header.sellerEn || '待填写'],
          ['买方', header.buyer || header.buyerEn || '待填写'],
          ['日期', header.date || '待填写'],
          ['装运港 → 目的港', [header.portOfLoading, header.portOfDischarge].filter(Boolean).join(' → ') || '待填写'],
          ['件数（明细加总）', packing?.packagesComplete ? String(formatNumber(packing.packages, 0)) : '待填写'],
          ['毛重 / 净重 kg', packing?.grossComplete && packing?.netComplete
            ? `${formatNumber(packing.grossKg, 3)} / ${formatNumber(packing.netKg, 3)}`
            : '待填写'],
          ['检验地点', '待填写'],
          ['检验日期', '待填写'],
        ],
      },
      {
        zh: '检验依据',
        en: 'Basis',
        paragraphs: [
          '把合同、订单或信用证里点名的标准、确认样品和技术协议写在这里。本草稿不代填标准号，也不摘录任何标准的条文。',
          '依据：待填写。',
        ],
      },
      {
        zh: '抽样',
        en: 'Sampling',
        paragraphs: [
          packing?.packagesComplete
            ? `批量可以先参考装箱单件数（${formatNumber(packing.packages, 0)} 件），也可以按合同约定改用数量。这只是记录用的参考，不是抽样方案。`
            : '批量：待填写。',
          '若合同约定用 AQL 做计数抽样，抽多少、接收数和拒收数取决于批量、检验水平和 AQL，要查双方指定的抽样标准。这里故意不附抽样表，也不填写接收数。',
          '抽样方法：待填写。样本量：待填写。接收数 / 拒收数：待填写。',
        ],
      },
      {
        zh: '项目与看到的情况',
        en: 'Items and observations',
        paragraphs: [
          '每一行的「结果」都空着，等真正看过货的人写。机器不能代替目视、测量或过磅。',
        ],
        table: {
          columns: ['品名', '数量', '件数', '外观', '规格或尺寸', '数量清点', '重量复核'],
          rows: lines.map((row) => [
            [row.description, row.descriptionEn].filter(Boolean).join(' / '),
            `${row.quantity || ''} ${row.unit || ''}`.trim(),
            row.packages || '',
            '待填写',
            '待填写',
            '待填写',
            '待填写',
          ]),
        },
      },
      {
        zh: '结论',
        en: 'Conclusion',
        paragraphs: [
          '结论：待填写。',
          '合格与否、让步接收或者不接收，只能由负责这批货的人按约定写下。本工具不给结论。',
        ],
      },
      {
        zh: '附：明细的机器核对',
        en: 'Appendix: arithmetic check',
        paragraphs: [
          '下面只检查填进本工具的数字是否自洽，例如毛重是否盖住净重、箱号是否和件数一致、发票数量是否和装箱数量相同。它不是检验结果。',
          blocking.length
            ? `有 ${blocking.length} 项需要先修改：`
            : '这些明细里，机器没有发现需要修改的计算问题。',
          ...blocking.map((issue) => issue.message),
          caution.length ? `另有 ${caution.length} 项提醒：` : '',
          ...caution.map((issue) => issue.message),
        ].filter(Boolean),
      },
    ],
  };
}

function csvCell(value) {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function tableToCsv(matrix) {
  return `\uFEFF${matrix.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function packingToCsv(shipment) {
  const matrix = [[
    '品名', '英文品名', 'HS编码', '数量', '单位', '件数', '箱号', '毛重', '毛重单位', '净重', '净重单位', '体积CBM',
  ]];
  for (const row of packingLines(shipment)) {
    matrix.push([
      row.description, row.descriptionEn, row.hsCode, row.quantity, row.unit, row.packages,
      row.cartonNos, row.grossWeight, row.grossUnit, row.netWeight, row.netUnit, row.measurement,
    ]);
  }
  return tableToCsv(matrix);
}

export function invoiceToCsv(shipment) {
  const matrix = [['品名', '英文品名', 'HS编码', '数量', '单位', '单价', '金额']];
  for (const row of invoiceLines(shipment)) {
    matrix.push([
      row.description, row.descriptionEn, row.hsCode, row.quantity, row.unit, row.unitPrice, row.amount,
    ]);
  }
  return tableToCsv(matrix);
}

export function issuesToCsv(validation) {
  const matrix = [['严重程度', '代码', '说明']];
  for (const issue of validation?.issues || []) {
    matrix.push([issue.severity === 'error' ? '需要修改' : '请确认', issue.code, issue.message]);
  }
  return tableToCsv(matrix);
}

export function reconciliationToCsv(validation) {
  const built = buildReconciliation({ header: {} }, validation);
  const matrix = [['品名', '发票数量', '装箱数量', '结果', '说明']];
  for (const row of built.rows) {
    matrix.push([row.label, row.invoiceText, row.packingText, row.status, row.message]);
  }
  return tableToCsv(matrix);
}
