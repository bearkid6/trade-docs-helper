/**
 * 箱号写法：1-20、1-10,12、C/NO. 1-20、全角数字。
 * 返回展开后的箱号，供件数与交叉重叠检查使用。
 */

import { cleanText, foldDigits } from './units.js';

const MAX_SPAN = 5000;

export function parseCartonRange(raw) {
  const original = cleanText(raw);
  if (!original) return { empty: true, numbers: [], error: null };

  let text = foldDigits(original);
  text = text.replace(/c\s*\/\s*no\.?|carton\s*nos?\.?|case\s*nos?\.?|箱号|件号/gi, ' ');
  text = text.replace(/第/g, '');
  text = text.replace(/[～~～—–－至到]/g, '-');
  text = text.replace(/[，、；;|/／]/g, ',');
  text = text.replace(/\s+/g, '');

  if (!text) {
    return { empty: false, numbers: [], error: `无法识别箱号「${original}」` };
  }

  const numbers = [];
  for (const part of text.split(',').filter(Boolean)) {
    const range = part.match(/^(\d+)-(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (end < start) {
        return { empty: false, numbers: [], error: `箱号范围 ${part} 起止颠倒` };
      }
      if (end - start + 1 > MAX_SPAN) {
        return { empty: false, numbers: [], error: `箱号范围 ${part} 太大，请拆开再核对` };
      }
      for (let n = start; n <= end; n += 1) numbers.push(n);
      continue;
    }
    if (/^\d+$/.test(part)) {
      numbers.push(Number(part));
      continue;
    }
    return { empty: false, numbers: [], error: `无法识别箱号「${part}」` };
  }

  return { empty: false, numbers, error: null };
}
