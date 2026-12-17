export interface RecognizedLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  slope: number;
}

const SUBTOTAL = /^(?:sub[ -]?total|sous[ -]?total)\b/i;
const JOINED_SUBTOTAL = /^(?:SUB[ -]?TOTAL|SOUS[ -]?TOTAL)[a-z]{1,4}\s/;
const TOTAL = /^(?:total(?!\s+(?:of|savings?|saved|items?|number)\b)|grand total|amount due|montant (?:dû|du|à payer))\b/i;
const TAX = /^(?:\d+[.,]\d{2}\s+)?(?:(?:sales )?tax(?:es)?|gst|hst|pst|qst|tps|tvq)(?:\s+(?:\(?\d+(?:[.,]\d+)?\)?\s*%\)?|[1-9]))?\s*:?$/i;
const QUANTITY_DETAIL = /^\d+(?:[.,]\d+)?\s*(?:(?:kg|lb|g)\s*(?:[@x×]|e)|[@x×])\s*\$/i;
const MISSING_COUNT = /^(?:\?\s*)?[@x×]\s*(\$\s*\d+[.,]\s*\d{2})$/i;
const UNIT_PRICE = /\$\s*\d+[.,]\s*\d{2}/;
const AMOUNT = /(?:^|\s)\$?\s*(-?\d+(?:[ ,.]\d{3})*[.,]\s*\d{2})(-?)\s*(?:\$|[A-Z]{1,2})?$/;
const ITEM_CODE = /^\([^)]*\)$/;
const hasLabel = (text: string) => /\p{L}/u.test(text);

function pricedRow(text: string) {
  const amount = text.match(AMOUNT);
  if (!amount) return null;
  const cents = Number(amount[1].replace(/\D/g, ''));
  const negative = amount[1].startsWith('-') || amount[2] === '-';
  return { label: text.slice(0, amount.index).trim(), cents: negative ? -cents : cents };
}

// ML Kit may put the price column in a separate block. Align the fragments using
// the tilt measured from longer lines, then preserve repeated rows in reading order.
function receiptRows(lines: RecognizedLine[]) {
  const slopes = lines.filter((line) => line.width > 0.2).map((line) => line.slope).sort((a, b) => a - b);
  const slope = slopes[Math.floor(slopes.length / 2)] ?? 0;
  const fragments = lines.map((line) => ({ ...line, rowY: line.y - slope * line.x })).sort((a, b) => a.rowY - b.rowY);
  const rows: (typeof fragments)[] = [];
  for (const line of fragments) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (row && first &&
        Math.abs(first.rowY - line.rowY) <= Math.min(first.height, line.height) * 0.85 &&
        row.every((part) => Math.abs(part.x - line.x) >= (part.width + line.width) / 2)) {
      row.push(line);
    } else {
      rows.push([line]);
    }
  }
  return rows.map((row) => ({
    text: row.sort((a, b) => a.x - b.x).map((line) => line.text.trim()).join(' '),
    clipped: row.some((line) =>
      line.x - line.width / 2 <= 0.005 || line.x + line.width / 2 >= 0.995 ||
      line.y - line.height / 2 <= 0.005 || line.y + line.height / 2 >= 0.995
    ),
  }));
}

function subtotalFromTotal(footer: ReturnType<typeof receiptRows>, totalCents: number) {
  const first = pricedRow(footer[0]?.text ?? '');
  const detachedSubtotal = first?.label === '' ? first.cents : undefined;
  let subtotalCents = totalCents;
  for (const { text } of detachedSubtotal === undefined ? footer : footer.slice(1)) {
    const tax = pricedRow(text);
    if (!tax || !TAX.test(tax.label) || tax.cents < 0) return null;
    subtotalCents -= tax.cents;
  }
  if (subtotalCents <= 0 || (detachedSubtotal !== undefined && detachedSubtotal !== subtotalCents)) return null;
  return subtotalCents;
}

export type ReceiptTextRejection =
  | 'subtotal_missing'
  | 'purchase_section_missing'
  | 'subtotal_invalid'
  | 'total_missing'
  | 'subtotal_label_uncertain'
  | 'purchase_section_clipped'
  | 'purchase_row_invalid'
  | 'subtotal_mismatch'
  | 'text_too_long';

type ReceiptTextResult = { text: string; rejection?: never } | { text: null; rejection: ReceiptTextRejection };

// Require visible purchase lines and reconcile them against the printed subtotal.
export function inspectReceiptText(lines: RecognizedLine[]): ReceiptTextResult {
  const rows = receiptRows(lines).filter((row) => /[\p{L}\d]/u.test(row.text));
  const subtotalIndex = rows.findIndex((row) => SUBTOTAL.test(row.text) || JOINED_SUBTOTAL.test(row.text));
  if (subtotalIndex === -1) return { text: null, rejection: 'subtotal_missing' };
  if (subtotalIndex < 2) return { text: null, rejection: 'purchase_section_missing' };

  const subtotalText = rows[subtotalIndex].text;
  // OCR may read the subtotal's decimal mark as a dash. Item prices must still reconcile.
  const subtotal = pricedRow(subtotalText.replace(/(\d)-(\d{2})(\s*\$)?$/, '$1.$2$3'));
  const totalIndex = rows.findIndex((row, index) => index > subtotalIndex && TOTAL.test(row.text) && pricedRow(row.text));
  const total = pricedRow(rows[totalIndex]?.text ?? '');
  if (!total) return { text: null, rejection: 'total_missing' };
  // If OCR joined the subtotal label with nearby print, require a matching total as a second check.
  if (subtotal && subtotal.cents > 0 && JOINED_SUBTOTAL.test(subtotalText) && total.cents !== subtotal.cents) {
    return { text: null, rejection: 'subtotal_label_uncertain' };
  }
  const subtotalCents = subtotal && subtotal.cents > 0
    ? subtotal.cents
    : subtotalFromTotal(rows.slice(subtotalIndex + 1, totalIndex), total.cents);
  if (subtotalCents === null) return { text: null, rejection: 'subtotal_invalid' };

  let firstPurchase = rows.findIndex((row) => pricedRow(row.text) !== null);
  const firstPrice = pricedRow(rows[firstPurchase]?.text ?? '');
  if (firstPrice && (QUANTITY_DETAIL.test(rows[firstPurchase].text) || MISSING_COUNT.test(firstPrice.label))) {
    firstPurchase -= ITEM_CODE.test(rows[firstPurchase - 1]?.text ?? '') ? 2 : 1;
  }
  if (firstPurchase < 1 || firstPurchase >= subtotalIndex || !hasLabel(rows[0].text)) {
    return { text: null, rejection: 'purchase_section_missing' };
  }
  // Cropping on branding or payment lines can leave the whole purchase section intact.
  if (rows.slice(firstPurchase, totalIndex + 1).some((row) => row.clipped)) return { text: null, rejection: 'purchase_section_clipped' };

  let cents = 0;
  const purchases: string[] = [];
  for (const { text } of rows.slice(firstPurchase, subtotalIndex)) {
    const price = pricedRow(text);
    if (price && price.cents >= 0 && /^savings?$/i.test(price.label)) continue;
    const missingCount = price?.label.match(MISSING_COUNT);
    if (price && (QUANTITY_DETAIL.test(text) || missingCount)) {
      if (UNIT_PRICE.test(price.label)) {
        // A line ending with the extended charge belongs to the preceding description.
        const previous = purchases.at(-1) ?? '';
        const description = ITEM_CODE.test(previous) ? purchases.at(-2) ?? '' : previous;
        if (!hasLabel(description) || pricedRow(description) || description.startsWith('&&')) {
          return { text: null, rejection: 'purchase_row_invalid' };
        }
        cents += price.cents;
        if (missingCount) {
          const unitCents = pricedRow(missingCount[1])?.cents ?? 0;
          const count = price.cents / unitCents;
          if (Number.isSafeInteger(count) && count > 0) purchases.push(`${count} ${text.replace(/^\?\s*/, '')}`);
          continue;
        }
      }
    } else if (price) {
      if (!hasLabel(price.label)) return { text: null, rejection: 'purchase_row_invalid' };
      cents += price.cents;
    }
    purchases.push(text);
  }
  if (cents !== subtotalCents) return { text: null, rejection: 'subtotal_mismatch' };

  const text = purchases.join('\n');
  return text.length <= 6000 ? { text } : { text: null, rejection: 'text_too_long' };
}

export function receiptPurchaseLines(lines: RecognizedLine[]): string | null {
  return inspectReceiptText(lines).text;
}
