/**
 * Small helpers for importing bank-statement CSVs.
 * Everything here is pure so it can be unit tested without a database.
 */
import { USD, formatAmount, type MoneyFormat } from '@familydream/finance';
import { CURRENCY_CODES } from '@familydream/schemas';

const CURRENCY_CODE = new RegExp(`^(${CURRENCY_CODES.join('|')})|(${CURRENCY_CODES.join('|')})$`, 'i');

export interface CsvRecord {
  /** 1-based physical line number where the record starts */
  line: number;
  fields: string[];
}

/**
 * RFC 4180 parser: quoted fields, "" escapes, embedded commas/newlines, CRLF / LF / CR line endings,
 * and a leading UTF-8 BOM. Fully blank records are dropped.
 */
export function parseCsv(input: string): CsvRecord[] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const out: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  const endRecord = () => {
    fields.push(field);
    if (fields.some((f) => f.trim() !== '')) out.push({ line: recordLine, fields });
    fields = [];
    field = '';
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else {
        if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) line++;
        field += c;
      }
      continue;
    }
    if (c === '"' && field.trim() === '') { field = ''; inQuotes = true; }
    else if (c === ',') { fields.push(field); field = ''; }
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
      recordLine = line;
    } else field += c;
  }
  if (field !== '' || fields.length) endRecord();
  return out;
}

/** Largest |amount| accepted from a statement row, in the smallest unit: $1B. Keeps a 5,000-row sum far below Number.MAX_SAFE_INTEGER. */
export const MAX_AMOUNT_CENTS = 1_000_000_000_00;

/** strip whitespace/currency and pull the sign out of "(12.00)", "-$5", "5.00-", "+7" … */
function splitSign(raw: string, currency: MoneyFormat = USD): { neg: boolean; body: string } | null {
  // the code goes before the symbol: "R" is the symbol of ZAR and also part of its code
  let s = raw.normalize('NFKC').replace(/\s/g, '').replace(CURRENCY_CODE, '');
  s = s.replace(currency.symbol.replace(/\s/g, ''), '').replace(/\p{Sc}|[円원]$/gu, '');
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  s = s.replace(CURRENCY_CODE, ''); // "-EUR 5", "(EUR 5)"
  return { neg, body: s };
}

/** commas are only accepted as thousands separators: 12,345,678.90, or 1,23,45,678.90 as written in India */
const THOUSANDS = /^(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d*)?$/;

/**
 * "$1,234.56" → 123456, "(12.00)" → -1200, "-12" → -1200, "1.5" → 150, "-$5" → -500, "5.00-" → -500.
 * String arithmetic only (no float drift). Returns null for blanks or anything unparseable — including
 * currencies without decimals: "1,500" and "1500.00" → 1500, but not "1500.50" or "1.500". Also null:
 * decimal-comma amounts like "12,50" (see decimalCommaHint), which would otherwise be read 100x too big.
 */
export function parseAmountCents(raw: string, currency: MoneyFormat = USD): number | null {
  const { decimals } = currency;
  const parts = splitSign(raw, currency);
  if (!parts) return null;
  let s = parts.body;
  if (s.includes(',')) {
    if (!THOUSANDS.test(s)) return null;
    s = s.replace(/,/g, '');
  }
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const whole = m[1] ?? '';
  const frac = m[2] ?? '';
  if (!whole && !frac) return null;
  if (whole.length > 12) return null;
  // round half-up on the first extra decimal if a bank ever sends one
  if (!decimals && /[1-9]|^0{3}$/.test(frac)) return null;
  let cents = Number(whole + frac.padEnd(decimals, '0').slice(0, decimals));
  if (decimals && Number(frac[decimals] ?? 0) >= 5) cents += 1;
  return parts.neg ? -cents : cents;
}

/** "12,50" → "12.50", "-1.234,56" → "-1234.56"; null if the text doesn't look like a decimal-comma amount */
export function decimalCommaHint(raw: string): string | null {
  const parts = splitSign(raw);
  if (!parts || !/^[\d.]*\d,\d{1,2}$/.test(parts.body)) return null;
  return `${parts.neg ? '-' : ''}${parts.body.replace(/\./g, '').replace(',', '.')}`;
}

/** row error for an amount cell that parseAmountCents rejected */
function amountError(kind: string, raw: string): string {
  const hint = decimalCommaHint(raw);
  if (hint) return `${kind} "${raw}" looks like a decimal comma — use a dot (${hint})`;
  return `Couldn't read ${kind.toLowerCase()} "${raw}"`;
}

const pad = (n: number) => String(n).padStart(2, '0');
function validYmd(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** YYYY-MM-DD (or YYYY/MM/DD, optional time suffix), MM/DD/YYYY, M/D/YY, MM-DD-YYYY → "YYYY-MM-DD" */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (m) {
    let y = Number(m[3]);
    if (m[3]!.length === 2) y += y < 70 ? 2000 : 1900;
    return validYmd(y, Number(m[1]), Number(m[2]));
  }
  return null;
}

export interface ColumnMap {
  date: number;
  description: number;
  amount: number | null;
  debit: number | null;
  credit: number | null;
}

const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z]+/g, ' ').trim();
/** "Amount (JPY)" → "amount" */
const CODE_SUFFIX = new RegExp(` (${CURRENCY_CODES.join('|')})$`, 'i');
const DATE_HEADERS = ['date', 'transaction date', 'trans date', 'posted date', 'posting date', 'post date'];
const DESC_HEADERS = ['description', 'payee', 'memo', 'name', 'details', 'merchant', 'transaction description'];
const AMOUNT_HEADERS = ['amount', 'transaction amount'];
const DEBIT_HEADERS = ['debit', 'debits', 'withdrawal', 'withdrawals', 'money out', 'debit amount'];
const CREDIT_HEADERS = ['credit', 'credits', 'deposit', 'deposits', 'money in', 'credit amount'];

function find(headers: string[], names: string[]): number | null {
  // honour the preference order of `names` (e.g. Description before Memo)
  for (const n of names) {
    const i = headers.indexOf(n);
    if (i >= 0) return i;
  }
  return null;
}

/** Map header names (case-insensitive) to column indexes. Null if the row is not a usable header. */
export function detectColumns(header: string[]): ColumnMap | null {
  const h = header.map((x) => norm(x).replace(CODE_SUFFIX, ''));
  const date = find(h, DATE_HEADERS);
  const description = find(h, DESC_HEADERS);
  const amount = find(h, AMOUNT_HEADERS);
  const debit = find(h, DEBIT_HEADERS);
  const credit = find(h, CREDIT_HEADERS);
  if (date == null || description == null) return null;
  if (amount == null && debit == null && credit == null) return null;
  return { date, description, amount, debit, credit };
}

export interface ParsedRow {
  line: number;
  date: string | null;
  description: string;
  amountCents: number | null;
  error: string | null;
  /** raw date text, shown back to the user when it can't be parsed */
  rawDate: string;
}

export interface ParsedCsv {
  columns: ColumnMap;
  rows: ParsedRow[];
}

/** How many leading lines we scan for the header (some banks prepend an account summary). */
const HEADER_SCAN = 10;

/**
 * Parse a bank CSV into rows. Returns null if no header row with date + description + amount
 * (or debit/credit) columns is found. Sign convention: negative = money out.
 */
export function parseStatement(csv: string, currency: MoneyFormat = USD): ParsedCsv | null {
  const records = parseCsv(csv);
  let headerIdx = -1;
  let columns: ColumnMap | null = null;
  for (let i = 0; i < Math.min(HEADER_SCAN, records.length); i++) {
    columns = detectColumns(records[i]!.fields);
    if (columns) { headerIdx = i; break; }
  }
  if (!columns) return null;
  const cols = columns;
  const rows = records.slice(headerIdx + 1).map(({ line, fields }): ParsedRow => {
    const get = (i: number | null) => (i == null ? '' : (fields[i] ?? '').trim());
    const rawDate = get(cols.date);
    const description = get(cols.description).replace(/\s+/g, ' ');
    const date = parseDate(rawDate);
    let amountCents: number | null = null;
    let error: string | null = null;

    if (cols.amount != null && get(cols.amount) !== '') {
      amountCents = parseAmountCents(get(cols.amount), currency);
      if (amountCents == null) error = amountError('Amount', get(cols.amount));
    } else {
      const d = get(cols.debit);
      const c = get(cols.credit);
      const dv = d ? parseAmountCents(d, currency) : null;
      const cv = c ? parseAmountCents(c, currency) : null;
      if (d && dv == null) error = amountError('Debit', d);
      else if (c && cv == null) error = amountError('Credit', c);
      else if (dv == null && cv == null) error = 'Missing amount';
      else amountCents = (cv == null ? 0 : Math.abs(cv)) - (dv == null ? 0 : Math.abs(dv));
    }
    if (!error && amountCents === 0) error = 'Amount is zero';
    if (!error && Math.abs(amountCents!) > MAX_AMOUNT_CENTS) error = `Amount is over ${formatAmount(MAX_AMOUNT_CENTS, currency, 0)} — check this row`;
    if (!error && !date) error = rawDate ? `Couldn't read date "${rawDate}"` : 'Missing date';
    if (!error && !description) error = 'Missing description';
    return { line, date, description, amountCents, error, rawDate };
  });
  return { columns: cols, rows };
}

/** lower-case, collapse punctuation/whitespace, keep letters of every script — used for dedupe keys */
export function normalizeDescription(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

export function dedupeKey(date: string, amountCents: number, description: string): string {
  return `${date}|${amountCents}|${normalizeDescription(description)}`;
}
