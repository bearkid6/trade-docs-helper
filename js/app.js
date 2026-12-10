/**
 * 工作台界面。所有计算都在本地完成，这里不发起网络请求。
 */

import { rowsFromMatrix, parseTable } from './parse.js';
import { RULES, validateShipment } from './validate.js';
import {
  blankHeader,
  blankInvoiceRow,
  blankPackingRow,
  HEADER_FIELDS,
  sampleShipment,
  sampleWithErrors,
} from './sample.js';
import {
  buildInspectionDraft,
  buildPackingDraft,
  buildReconciliation,
  invoiceToCsv,
  issuesToCsv,
  packingToCsv,
  reconciliationToCsv,
} from './documents.js';

const STORAGE_KEY = 'trade-docs-helper.v1';

const PACKING_COLUMNS = [
  { field: 'description', label: '品名', wide: true },
  { field: 'descriptionEn', label: '英文品名', wide: true },
  { field: 'hsCode', label: 'HS' },
  { field: 'quantity', label: '数量' },
  { field: 'unit', label: '单位', list: 'qty-units', placeholder: 'pcs' },
  { field: 'packages', label: '件数' },
  { field: 'cartonNos', label: '箱号', placeholder: '1-20' },
  { field: 'grossWeight', label: '毛重' },
  { field: 'grossUnit', label: '毛重单位', list: 'weight-units', placeholder: 'kg' },
  { field: 'netWeight', label: '净重' },
  { field: 'netUnit', label: '净重单位', list: 'weight-units', placeholder: 'kg' },
  { field: 'measurement', label: '体积m³' },
];

const INVOICE_COLUMNS = [
  { field: 'description', label: '品名', wide: true },
  { field: 'descriptionEn', label: '英文品名', wide: true },
  { field: 'hsCode', label: 'HS' },
  { field: 'quantity', label: '数量' },
  { field: 'unit', label: '单位', list: 'qty-units', placeholder: 'pcs' },
  { field: 'unitPrice', label: '单价' },
  { field: 'amount', label: '金额' },
];

const state = {
  header: blankHeader(),
  packing: [blankPackingRow(), blankPackingRow(), blankPackingRow()],
  invoice: [blankInvoiceRow(), blankInvoiceRow()],
  editor: 'packing',
  output: 'packing',
  armed: '',
  importNote: '',
  result: null,
};

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, String(value));
  }
  for (const child of [].concat(children || [])) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function columnsOf(doc) {
  return doc === 'packing' ? PACKING_COLUMNS : INVOICE_COLUMNS;
}

function blankRow(doc) {
  return doc === 'packing' ? blankPackingRow() : blankInvoiceRow();
}

function mergeRow(doc, raw) {
  const row = blankRow(doc);
  for (const column of columnsOf(doc)) {
    if (raw && raw[column.field] != null) row[column.field] = String(raw[column.field]);
  }
  return row;
}

function shipment() {
  return { header: state.header, packing: state.packing, invoice: state.invoice };
}

function persist() {
  const note = document.getElementById('storage-note');
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      v: 1,
      header: state.header,
      packing: state.packing,
      invoice: state.invoice,
    }));
    if (note) note.textContent = '';
  } catch {
    if (note) note.textContent = '浏览器拒绝了本地保存，刷新后这次输入会丢。数据仍然不会上传。';
  }
}

function loadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || data.v !== 1) return false;
    state.header = { ...blankHeader(), ...(data.header || {}) };
    state.packing = Array.isArray(data.packing) && data.packing.length
      ? data.packing.map((row) => mergeRow('packing', row))
      : [blankPackingRow()];
    state.invoice = Array.isArray(data.invoice) && data.invoice.length
      ? data.invoice.map((row) => mergeRow('invoice', row))
      : [blankInvoiceRow()];
    return true;
  } catch {
    return false;
  }
}

function fillHeader() {
  for (const field of HEADER_FIELDS) {
    const input = document.getElementById(`h-${field}`);
    if (input) input.value = state.header[field] ?? '';
  }
}

function hasContent() {
  const headerDirty = ['seller', 'buyer', 'invoiceNo', 'contractNo', 'marks'].some((key) => String(state.header[key] || '').trim());
  const rowDirty = [...state.packing, ...state.invoice].some((row) =>
    ['description', 'descriptionEn', 'quantity', 'packages', 'amount'].some((key) => String(row[key] || '').trim()),
  );
  return headerDirty || rowDirty;
}

function renderTables() {
  renderOne('packing');
  renderOne('invoice');
  document.getElementById('packing-wrap').hidden = state.editor !== 'packing';
  document.getElementById('invoice-wrap').hidden = state.editor !== 'invoice';
  document.getElementById('tab-packing').setAttribute('aria-selected', String(state.editor === 'packing'));
  document.getElementById('tab-invoice').setAttribute('aria-selected', String(state.editor === 'invoice'));
}

function renderOne(doc) {
  const columns = columnsOf(doc);
  const table = el('table', { class: 'grid' });
  table.append(el('thead', {}, el('tr', {}, [
    el('th', {}, '行'),
    ...columns.map((column) => el('th', {}, column.label)),
    el('th', {}, '操作'),
  ])));
  const body = el('tbody');
  state[doc].forEach((row, index) => {
    const tr = el('tr', { class: 'data', 'data-doc': doc, 'data-row': index });
    tr.append(el('td', { 'data-label': '行' }, String(index + 1)));
    for (const column of columns) {
      const input = el('input', {
        'data-doc': doc,
        'data-row': index,
        'data-field': column.field,
        value: row[column.field] ?? '',
        placeholder: column.placeholder || '',
        list: column.list || null,
        'aria-label': `${doc === 'packing' ? '装箱单' : '发票'}第 ${index + 1} 行${column.label}`,
      });
      input.value = row[column.field] ?? '';
      tr.append(el('td', { 'data-label': column.label, class: column.wide ? 'wide' : '' }, input));
    }
    const remove = el('button', { type: 'button', 'data-action': 'remove', 'data-doc': doc, 'data-row': index }, '删除');
    tr.append(el('td', { 'data-label': '操作' }, remove));
    const note = el('tr', { class: 'note', 'data-doc': doc, 'data-note': index, hidden: true }, el('td', { colspan: columns.length + 2 }));
    body.append(tr, note);
  });
  table.append(body);
  const wrap = document.getElementById(`${doc}-wrap`);
  wrap.replaceChildren(el('div', { class: 'table-scroll' }, table));
}

function issuesFor(result, doc, index) {
  return result.issues.filter((issue) => {
    const rows = doc === 'packing' ? issue.packingRows : issue.invoiceRows;
    return Array.isArray(rows) && rows.includes(index);
  });
}

function paint(result) {
  for (const doc of ['packing', 'invoice']) {
    state[doc].forEach((_, index) => {
      const tr = document.querySelector(`tr.data[data-doc="${doc}"][data-row="${index}"]`);
      const note = document.querySelector(`tr.note[data-doc="${doc}"][data-note="${index}"]`);
      if (!tr || !note) return;
      const found = issuesFor(result, doc, index);
      const hasError = found.some((issue) => issue.severity === 'error');
      const hasWarn = found.some((issue) => issue.severity === 'warning');
      tr.classList.toggle('is-error', hasError);
      tr.classList.toggle('is-warn', !hasError && hasWarn);
      note.classList.toggle('is-warn', !hasError && hasWarn);
      note.hidden = found.length === 0;
      note.querySelector('td').textContent = found.map((issue) => issue.message).join(' ');
      const fields = new Map();
      for (const issue of found) {
        for (const field of issue.fields || []) {
          const prev = fields.get(field);
          if (prev !== 'error') fields.set(field, issue.severity === 'error' ? 'error' : 'warning');
        }
      }
      tr.querySelectorAll('input').forEach((input) => {
        const level = fields.get(input.dataset.field);
        input.classList.toggle('bad', level === 'error');
        input.classList.toggle('warn', level === 'warning');
        if (level === 'error') input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      });
    });
  }
  const packingTab = document.getElementById('tab-packing');
  const invoiceTab = document.getElementById('tab-invoice');
  packingTab.textContent = `装箱单 ${result.totals.packing.lines} 行`;
  invoiceTab.textContent = `商业发票 ${result.totals.invoice.lines} 行`;
}

function statusText(result) {
  const lines = result.totals.packing.lines + result.totals.invoice.lines;
  if (!lines) return { className: '', text: '还没有明细。可以粘贴、导入，或载入虚构示例。' };
  if (result.errorCount === 0 && result.warningCount === 0) {
    return {
      className: 'ok',
      text: result.crossChecked
        ? '没有发现需要修改的问题，发票数量和装箱数量也对得上。'
        : '没有发现需要修改的问题。另一份单据还是空的，所以没有做交叉核对。',
    };
  }
  const parts = [];
  if (result.errorCount) parts.push(`${result.errorCount} 项需要修改`);
  if (result.warningCount) parts.push(`${result.warningCount} 项请你确认`);
  return { className: result.errorCount ? 'bad' : 'warn', text: `${parts.join('，')}。点下面的说明可以跳到对应行。` };
}

function renderStatus(result) {
  const node = document.getElementById('status-line');
  const view = statusText(result);
  node.className = `status-line ${view.className}`.trim();
  node.textContent = view.text;
}

function renderIssues(result) {
  const list = document.getElementById('issue-list');
  const empty = document.getElementById('issue-empty');
  list.replaceChildren();
  result.issues.forEach((issue, index) => {
    const button = el('button', { type: 'button', 'data-issue': index }, issue.message);
    list.append(el('li', { class: issue.severity }, button));
  });
  empty.hidden = result.issues.length > 0;
}

function renderRules() {
  const list = document.getElementById('rules-list');
  list.replaceChildren();
  for (const rule of RULES) {
    const label = rule.severity === 'error' ? '需要修改' : '请确认';
    list.append(el('li', {}, [
      el('strong', {}, `${rule.title}（${label}）`),
      ` ${rule.detail}`,
    ]));
  }
}

function renderSheet(result) {
  const root = document.getElementById('sheet-root');
  const current = shipment();
  if (state.output === 'packing') root.replaceChildren(renderPacking(buildPackingDraft(current, result)));
  else if (state.output === 'recon') root.replaceChildren(renderRecon(buildReconciliation(current, result), result));
  else root.replaceChildren(renderInspection(buildInspectionDraft(current, result)));
  for (const id of ['out-packing', 'out-recon', 'out-inspection']) {
    document.getElementById(id).setAttribute('aria-selected', String(id === `out-${state.output}`));
  }
}

function renderPacking(draft) {
  const article = el('article', { class: 'sheet' });
  article.append(el('header', { class: 'sheet-head' }, [
    el('div', {}, [
      el('p', { class: 'draft-mark' }, draft.draftMark),
      el('h2', {}, [draft.titleZh, el('span', { class: 'en' }, draft.titleEn)]),
    ]),
  ]));
  article.append(metaGrid(draft.meta));
  if (draft.marks) {
    article.append(el('div', { class: 'marks' }, [
      el('div', { class: 'label' }, '唛头 Shipping marks'),
      draft.marks,
    ]));
  }
  const table = el('table', { class: 'doc-table' });
  table.append(el('thead', {}, el('tr', {}, [
    '序号\nNo.', '品名\nDescription', 'HS', '数量\nQty', '单位\nUnit', '件数\nPkgs', '箱号\nCarton', '毛重\nG.W.', '净重\nN.W.', '体积\nCBM',
  ].map((label) => el('th', {}, label)))));
  const body = el('tbody');
  if (!draft.rows.length) body.append(el('tr', {}, el('td', { colspan: '10' }, '还没有装箱单明细。')));
  for (const row of draft.rows) {
    const name = [row.description, row.descriptionEn].filter(Boolean).join('\n');
    body.append(el('tr', {}, [row.no, name, row.hsCode, row.quantity, row.unit, row.packages, row.cartonNos, row.gross, row.net, row.measurement].map((value) => el('td', {}, value))));
  }
  table.append(body);
  if (draft.totals) {
    table.append(el('tfoot', {}, el('tr', {}, [
      el('td', { colspan: '5' }, '合计 Total'),
      el('td', {}, draft.totals.packages),
      el('td', {}, ''),
      el('td', {}, draft.totals.grossKg ? `${draft.totals.grossKg} kg` : ''),
      el('td', {}, draft.totals.netKg ? `${draft.totals.netKg} kg` : ''),
      el('td', {}, draft.totals.cbm),
    ])));
  }
  article.append(table);
  if (draft.totals?.incomplete) {
    article.append(el('p', { class: 'footnote' }, '有的行缺重量、体积或件数，上表合计没有把读不全的项目加进去。'));
  }
  article.append(el('p', { class: 'note' }, draft.note));
  return article;
}

function metaGrid(items) {
  return el('div', { class: 'meta-grid' }, items.map((item) => el('div', {}, [
    el('div', { class: 'label' }, `${item.zh} / ${item.en}`),
    el('div', { class: 'value' }, item.value),
  ])));
}

function renderRecon(draft, result) {
  const article = el('article', { class: 'sheet' });
  article.append(el('header', { class: 'sheet-head' }, [
    el('div', {}, [
      el('p', { class: 'draft-mark' }, draft.draftMark),
      el('h2', {}, [draft.titleZh, el('span', { class: 'en' }, draft.titleEn)]),
    ]),
  ]));
  article.append(metaGrid(draft.meta));
  if (!draft.crossChecked) {
    article.append(el('p', {}, '目前只有一份单据有明细，所以没有做发票和装箱单的数量对照。'));
  }
  const table = el('table', { class: 'doc-table' });
  table.append(el('thead', {}, el('tr', {}, ['品名', '发票数量', '装箱数量', '结果', '说明'].map((label) => el('th', {}, label)))));
  const body = el('tbody');
  if (!draft.rows.length) body.append(el('tr', {}, el('td', { colspan: '5' }, '还没有可以对照的品名。')));
  for (const row of draft.rows) {
    body.append(el('tr', {}, [row.label, row.invoiceText, row.packingText, row.status, row.message].map((value) => el('td', {}, value))));
  }
  table.append(body);
  article.append(table);
  const totals = el('table', { class: 'doc-table' });
  totals.append(el('tbody', {}, draft.totals.map(([label, value]) => el('tr', {}, [el('th', {}, label), el('td', {}, value)]))));
  article.append(el('h3', {}, '合计'));
  article.append(totals);
  if (result.issues.length) {
    article.append(el('h3', {}, '问题清单'));
    article.append(el('ul', {}, result.issues.map((issue) => el('li', {}, issue.message))));
  }
  article.append(el('p', { class: 'note' }, draft.note));
  return article;
}

function renderInspection(draft) {
  const article = el('article', { class: 'sheet' });
  article.append(el('header', { class: 'sheet-head' }, [
    el('div', {}, [
      el('p', { class: 'draft-mark' }, draft.draftMark),
      el('h2', {}, [draft.titleZh, el('span', { class: 'en' }, draft.titleEn)]),
    ]),
  ]));
  for (const section of draft.sections) {
    const block = el('section', { class: 'section-block' });
    block.append(el('h3', {}, [section.zh, el('span', {}, section.en)]));
    for (const paragraph of section.paragraphs || []) block.append(el('p', {}, paragraph));
    if (section.fields) {
      block.append(el('table', { class: 'kv' }, el('tbody', {}, section.fields.map(([label, value]) => el('tr', {}, [
        el('th', {}, label),
        el('td', {}, value),
      ])))));
    }
    if (section.table) {
      const table = el('table', { class: 'doc-table' });
      table.append(el('thead', {}, el('tr', {}, section.table.columns.map((column) => el('th', {}, column)))));
      const body = el('tbody');
      if (!section.table.rows.length) body.append(el('tr', {}, el('td', { colspan: section.table.columns.length }, '待填写')));
      for (const row of section.table.rows) body.append(el('tr', {}, row.map((value) => el('td', {}, value))));
      table.append(body);
      block.append(table);
    }
    article.append(block);
  }
  article.append(el('p', { class: 'note' }, draft.note));
  return article;
}

function refresh() {
  const result = validateShipment(shipment());
  state.result = result;
  paint(result);
  renderStatus(result);
  renderIssues(result);
  renderSheet(result);
  document.getElementById('import-note').textContent = state.importNote;
}

function setEditor(doc) {
  state.editor = doc;
  document.getElementById('packing-wrap').hidden = doc !== 'packing';
  document.getElementById('invoice-wrap').hidden = doc !== 'invoice';
  document.getElementById('tab-packing').setAttribute('aria-selected', String(doc === 'packing'));
  document.getElementById('tab-invoice').setAttribute('aria-selected', String(doc === 'invoice'));
}

function applyShipment(next, note) {
  state.header = { ...blankHeader(), ...next.header };
  state.packing = next.packing.map((row) => mergeRow('packing', row));
  state.invoice = next.invoice.map((row) => mergeRow('invoice', row));
  state.importNote = note;
  state.armed = '';
  fillHeader();
  renderTables();
  persist();
  refresh();
}

function arm(action, button, text) {
  if (state.armed === action) return true;
  resetArmLabels();
  state.armed = action;
  button.textContent = text;
  return false;
}

function resetArmLabels() {
  document.getElementById('load-sample').textContent = '载入虚构示例';
  document.getElementById('load-errors').textContent = '载入含错示例';
  document.getElementById('clear-data').textContent = '清空本地数据';
}

function focusIssue(issue) {
  const packing = issue.packingRows || [];
  const invoice = issue.invoiceRows || [];
  if (issue.doc === 'header' || (!packing.length && !invoice.length && issue.doc === 'header')) {
    document.getElementById('header-form').scrollIntoView({ block: 'start' });
    const field = issue.fields?.[0];
    if (field) document.getElementById(`h-${field}`)?.focus();
    return;
  }
  let doc = state.editor;
  let index = null;
  if (doc === 'packing' && packing.length) index = packing[0];
  else if (doc === 'invoice' && invoice.length) index = invoice[0];
  else if (packing.length) {
    doc = 'packing';
    index = packing[0];
  } else if (invoice.length) {
    doc = 'invoice';
    index = invoice[0];
  }
  if (index == null) return;
  setEditor(doc);
  const row = document.querySelector(`tr.data[data-doc="${doc}"][data-row="${index}"]`);
  row?.scrollIntoView({ block: 'center' });
  const field = (issue.fields || []).find((name) => row?.querySelector(`[data-field="${name}"]`));
  (field ? row.querySelector(`[data-field="${field}"]`) : row?.querySelector('input'))?.focus();
}

function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(buffer);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('gbk').decode(buffer);
  }
}

function applyParsed(parsed) {
  if (parsed.error) {
    state.importNote = parsed.error;
    refresh();
    return;
  }
  const rows = parsed.rows.slice(0, 1000).map((row) => mergeRow(state.editor, row));
  state[state.editor] = rows.length ? rows : [blankRow(state.editor)];
  const where = state.editor === 'packing' ? '装箱单' : '商业发票';
  const hint = parsed.docHint && parsed.docHint !== state.editor
    ? `这些列更像${parsed.docHint === 'invoice' ? '发票' : '装箱单'}，已按你当前打开的「${where}」导入。`
    : '';
  state.importNote = [hint, ...parsed.notes, parsed.rows.length > 1000 ? '只保留了前 1000 行。' : ''].filter(Boolean).join(' ');
  renderTables();
  persist();
  refresh();
}

function download(filename, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function bind() {
  document.getElementById('header-form').addEventListener('submit', (event) => event.preventDefault());
  document.getElementById('header-form').addEventListener('input', (event) => {
    const field = event.target.dataset.field;
    if (!field) return;
    state.header[field] = event.target.value;
    persist();
    refresh();
  });

  document.getElementById('tab-packing').addEventListener('click', () => setEditor('packing'));
  document.getElementById('tab-invoice').addEventListener('click', () => setEditor('invoice'));

  document.getElementById('editor').addEventListener('input', (event) => {
    const input = event.target;
    if (!input.dataset || input.dataset.field == null || input.dataset.row == null) return;
    const doc = input.dataset.doc;
    state[doc][Number(input.dataset.row)][input.dataset.field] = input.value;
    persist();
    refresh();
  });

  document.getElementById('editor').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="remove"]');
    if (!button) return;
    const doc = button.dataset.doc;
    const index = Number(button.dataset.row);
    state[doc].splice(index, 1);
    if (!state[doc].length) state[doc].push(blankRow(doc));
    renderTables();
    persist();
    refresh();
  });

  document.getElementById('add-row').addEventListener('click', () => {
    state[state.editor].push(blankRow(state.editor));
    renderTables();
    persist();
    refresh();
    const inputs = document.querySelectorAll(`#${state.editor}-wrap input[data-field="description"]`);
    inputs[inputs.length - 1]?.focus();
  });

  document.getElementById('paste-open').addEventListener('click', () => {
    document.getElementById('paste-panel').hidden = false;
    document.getElementById('paste-box').focus();
  });
  document.getElementById('paste-close').addEventListener('click', () => {
    document.getElementById('paste-panel').hidden = true;
  });
  document.getElementById('paste-apply').addEventListener('click', () => {
    applyParsed(parseTable(document.getElementById('paste-box').value));
  });

  document.getElementById('pick-file').addEventListener('click', () => {
    document.getElementById('file-input').click();
  });
  document.getElementById('file-input').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const name = file.name.toLowerCase();
    try {
      if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
        if (typeof XLSX === 'undefined') {
          state.importNote = '没能加载本地的 xlsx 库，请改用 CSV 或粘贴。';
          refresh();
          return;
        }
        const buffer = await file.arrayBuffer();
        const book = XLSX.read(buffer, { type: 'array' });
        const sheet = book.Sheets[book.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
        applyParsed(rowsFromMatrix(matrix));
        return;
      }
      const text = decodeText(await file.arrayBuffer());
      applyParsed(parseTable(text));
    } catch {
      state.importNote = '这个文件没有读成功。请确认它是 xlsx 或 csv，或改用粘贴。';
      refresh();
    }
  });

  document.getElementById('load-sample').addEventListener('click', (event) => {
    if (hasContent() && !arm('sample', event.currentTarget, '再点一次，用虚构示例覆盖')) return;
    resetArmLabels();
    applyShipment(sampleShipment(), '已载入虚构示例。公司、地址和 HS 编码都是编的。');
  });
  document.getElementById('load-errors').addEventListener('click', (event) => {
    if (hasContent() && !arm('errors', event.currentTarget, '再点一次，用含错示例覆盖')) return;
    resetArmLabels();
    applyShipment(sampleWithErrors(), '已载入含错示例，用来看高亮和中文说明。数据同样是虚构的。');
  });
  document.getElementById('clear-data').addEventListener('click', (event) => {
    if (!arm('clear', event.currentTarget, '再点一次确认清空')) return;
    resetArmLabels();
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* 仍然清空内存里的表 */ }
    applyShipment({ header: blankHeader(), packing: [blankPackingRow(), blankPackingRow(), blankPackingRow()], invoice: [blankInvoiceRow(), blankInvoiceRow()] }, '已清空这台浏览器里保存的明细。');
  });

  document.getElementById('issue-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-issue]');
    if (!button || !state.result) return;
    focusIssue(state.result.issues[Number(button.dataset.issue)]);
  });

  document.getElementById('out-packing').addEventListener('click', () => { state.output = 'packing'; renderSheet(state.result); });
  document.getElementById('out-recon').addEventListener('click', () => { state.output = 'recon'; renderSheet(state.result); });
  document.getElementById('out-inspection').addEventListener('click', () => { state.output = 'inspection'; renderSheet(state.result); });
  document.getElementById('print-btn').addEventListener('click', () => window.print());
  document.getElementById('export-packing').addEventListener('click', () => download('packing-list.csv', packingToCsv(shipment())));
  document.getElementById('export-invoice').addEventListener('click', () => download('commercial-invoice.csv', invoiceToCsv(shipment())));
  document.getElementById('export-recon').addEventListener('click', () => download('reconciliation.csv', reconciliationToCsv(state.result)));
  document.getElementById('export-issues').addEventListener('click', () => download('issues.csv', issuesToCsv(state.result)));
}

function boot() {
  const params = new URLSearchParams(location.search);
  const demo = params.get('demo');
  if (demo === 'ok') applyShipment(sampleShipment(), '已按链接载入虚构示例。');
  else if (demo === 'errors') applyShipment(sampleWithErrors(), '已按链接载入含错示例。');
  else if (!loadStored()) fillHeader();
  const view = params.get('view');
  if (view === 'recon' || view === 'inspection' || view === 'packing') state.output = view;
  if (demo !== 'ok' && demo !== 'errors') {
    fillHeader();
    renderTables();
  }
  renderRules();
  bind();
  refresh();
}

boot();
