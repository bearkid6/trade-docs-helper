/**
 * 数量和重量的换算。只处理常见外贸单位，不猜测「一套等于几个」。
 */

export function foldDigits(value) {
  return String(value ?? '').replace(/[０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
}

export function cleanText(value) {
  return foldDigits(value).replace(/\u3000/g, ' ').trim();
}

export function parseNumber(raw) {
  const text = cleanText(raw).replace(/，/g, ',').replace(/．/g, '.');
  if (!text) return { empty: true, invalid: false, value: null };
  const normalized = text.replace(/,/g, '');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return { empty: false, invalid: true, value: null };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) return { empty: false, invalid: true, value: null };
  return { empty: false, invalid: false, value };
}

const WEIGHT_TO_KG = {
  kg: 1,
  kgs: 1,
  kilogram: 1,
  kilograms: 1,
  kilo: 1,
  公斤: 1,
  千克: 1,
  g: 0.001,
  gr: 0.001,
  gram: 0.001,
  grams: 0.001,
  克: 0.001,
  lb: 0.45359237,
  lbs: 0.45359237,
  pound: 0.45359237,
  pounds: 0.45359237,
  磅: 0.45359237,
  mt: 1000,
  tonne: 1000,
  tonnes: 1000,
  吨: 1000,
  公吨: 1000,
  ton: 1000,
  tons: 1000,
};

const QTY_UNITS = {
  pcs: { family: 'piece', factor: 1, base: 'pcs' },
  pc: { family: 'piece', factor: 1, base: 'pcs' },
  piece: { family: 'piece', factor: 1, base: 'pcs' },
  pieces: { family: 'piece', factor: 1, base: 'pcs' },
  ea: { family: 'piece', factor: 1, base: 'pcs' },
  each: { family: 'piece', factor: 1, base: 'pcs' },
  个: { family: 'piece', factor: 1, base: 'pcs' },
  只: { family: 'piece', factor: 1, base: 'pcs' },
  件: { family: 'piece', factor: 1, base: 'pcs' },
  台: { family: 'piece', factor: 1, base: 'pcs' },
  支: { family: 'piece', factor: 1, base: 'pcs' },
  条: { family: 'piece', factor: 1, base: 'pcs' },
  张: { family: 'piece', factor: 1, base: 'pcs' },
  把: { family: 'piece', factor: 1, base: 'pcs' },
  set: { family: 'set', factor: 1, base: 'set' },
  sets: { family: 'set', factor: 1, base: 'set' },
  套: { family: 'set', factor: 1, base: 'set' },
  dozen: { family: 'piece', factor: 12, base: 'pcs' },
  dozens: { family: 'piece', factor: 12, base: 'pcs' },
  doz: { family: 'piece', factor: 12, base: 'pcs' },
  dz: { family: 'piece', factor: 12, base: 'pcs' },
  打: { family: 'piece', factor: 12, base: 'pcs' },
  pair: { family: 'pair', factor: 1, base: 'pair' },
  pairs: { family: 'pair', factor: 1, base: 'pair' },
  pr: { family: 'pair', factor: 1, base: 'pair' },
  prs: { family: 'pair', factor: 1, base: 'pair' },
  双: { family: 'pair', factor: 1, base: 'pair' },
  对: { family: 'pair', factor: 1, base: 'pair' },
  kg: { family: 'mass', factor: 1, base: 'kg' },
  kgs: { family: 'mass', factor: 1, base: 'kg' },
  公斤: { family: 'mass', factor: 1, base: 'kg' },
  千克: { family: 'mass', factor: 1, base: 'kg' },
  g: { family: 'mass', factor: 0.001, base: 'kg' },
  gram: { family: 'mass', factor: 0.001, base: 'kg' },
  grams: { family: 'mass', factor: 0.001, base: 'kg' },
  克: { family: 'mass', factor: 0.001, base: 'kg' },
  lb: { family: 'mass', factor: 0.45359237, base: 'kg' },
  lbs: { family: 'mass', factor: 0.45359237, base: 'kg' },
  磅: { family: 'mass', factor: 0.45359237, base: 'kg' },
  mt: { family: 'mass', factor: 1000, base: 'kg' },
  tonne: { family: 'mass', factor: 1000, base: 'kg' },
  tonnes: { family: 'mass', factor: 1000, base: 'kg' },
  吨: { family: 'mass', factor: 1000, base: 'kg' },
  公吨: { family: 'mass', factor: 1000, base: 'kg' },
  ton: { family: 'mass', factor: 1000, base: 'kg' },
  tons: { family: 'mass', factor: 1000, base: 'kg' },
};

export function normalizeUnitToken(raw) {
  return cleanText(raw).toLowerCase().replace(/\./g, '').replace(/\s+/g, '');
}

export function weightToKg(value, unit) {
  const token = normalizeUnitToken(unit);
  if (!token || !Object.prototype.hasOwnProperty.call(WEIGHT_TO_KG, token)) return null;
  if (!Number.isFinite(value)) return null;
  return value * WEIGHT_TO_KG[token];
}

export function describeWeightUnit(unit) {
  const token = normalizeUnitToken(unit);
  if (!token) return { known: false, empty: true, ambiguousTon: false, token };
  if (!Object.prototype.hasOwnProperty.call(WEIGHT_TO_KG, token)) {
    return { known: false, empty: false, ambiguousTon: false, token };
  }
  return {
    known: true,
    empty: false,
    ambiguousTon: token === 'ton' || token === 'tons',
    token,
  };
}

export function quantityToBase(value, unit) {
  const token = normalizeUnitToken(unit);
  const spec = QTY_UNITS[token];
  if (!spec || !Number.isFinite(value)) {
    return { ok: false, token, family: null, base: null, baseUnit: null };
  }
  return {
    ok: true,
    token,
    family: spec.family,
    base: value * spec.factor,
    baseUnit: spec.base,
    ambiguousTon: token === 'ton' || token === 'tons',
  };
}

export function sameKg(a, b) {
  if (a == null || b == null) return false;
  return Math.abs(Math.round(a * 1000) - Math.round(b * 1000)) <= 1;
}

export function sameMoney(a, b) {
  if (a == null || b == null) return false;
  return Math.abs(Math.round(a * 100) - Math.round(b * 100)) <= 1;
}

export function sameCbm(a, b) {
  if (a == null || b == null) return false;
  return Math.abs(a - b) <= 0.001;
}

export function addKg(a, b) {
  return (Math.round(a * 1000) + Math.round(b * 1000)) / 1000;
}

export function addMoney(a, b) {
  return (Math.round(a * 100) + Math.round(b * 100)) / 100;
}

export function addCbm(a, b) {
  return (Math.round(a * 10000) + Math.round(b * 10000)) / 10000;
}

export function roundMoney(value) {
  if (!Number.isFinite(value)) return null;
  const sign = value < 0 ? -1 : 1;
  return (Math.round(value * 100 + sign * 1e-8)) / 100;
}

export function splitMeasured(raw) {
  const text = cleanText(raw);
  const matched = text.match(/^([+-]?\d[\d,]*(?:\.\d+)?)\s*([^\d\s].*)$/);
  if (!matched) return null;
  return { value: matched[1].replace(/,/g, ''), unit: matched[2].trim() };
}

export function formatNumber(value, maxDigits = 3) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  const n = Number(value);
  return n.toLocaleString('en-US', {
    maximumFractionDigits: maxDigits,
    minimumFractionDigits: 0,
    useGrouping: false,
  });
}

export function formatMoney(value) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });
}
