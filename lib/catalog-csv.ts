import ExcelJS from 'exceljs';
import { TextDecoder } from 'node:util';

export class CatalogCsvError extends Error {}

const MAX_ROWS = 10000;
const MAX_COLUMNS = 256;
const MAX_CELL_LENGTH = 32767;

function parseCsv(text: string, delimiter: string, limit?: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  const pushField = () => {
    if (row.length >= MAX_COLUMNS) throw new CatalogCsvError('CSV 256 sütun sınırını aşıyor.');
    row.push(field);
    field = '';
    closed = false;
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
    if (rows.length > MAX_ROWS) throw new CatalogCsvError('Dosya toplam 10.000 satır sınırını aşıyor.');
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else { quoted = false; closed = true; }
      } else field += char;
    } else if (char === delimiter) pushField();
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      pushRow();
      if (limit !== undefined && rows.length === limit) return rows;
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"') throw new CatalogCsvError('CSV tırnak işaretleri hatalı; dosyayı yeniden kaydedin.');
    else field += char;
    if (field.length > MAX_CELL_LENGTH) throw new CatalogCsvError('CSV hücresi güvenli uzunluk sınırını aşıyor.');
  }
  if (quoted) throw new CatalogCsvError('CSV içinde kapatılmamış tırnak var.');
  if (field || row.length || closed) pushRow();
  return rows;
}

export function csvPrice(value: string): number | null {
  const text = value.trim().replace(/^(?:€\s*|EUR\s+)/i, '').replace(/(?:\s*€|\s+EUR)$/i, '').trim();
  let normalized = text;
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(text)) normalized = text.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(text)) normalized = text.replace(/,/g, '');
  else if (/^\d{1,3}(?: \d{3})+[,.]\d{1,2}$/.test(text)) normalized = text.replace(/ /g, '').replace(',', '.');
  else if (/^\d+[,.]\d{1,2}$/.test(text)) normalized = text.replace(',', '.');
  else if (!/^\d+$/.test(text)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

export function readCsvWorksheet(buffer: Buffer, detect: (row: ExcelJS.Row) => number): { workbook: ExcelJS.Workbook; widths: number[] } {
  let text: string;
  try {
    const utf16 = buffer[0] === 0xff && buffer[1] === 0xfe;
    text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new CatalogCsvError('CSV kodlaması okunamadı; dosyayı UTF-8 veya UTF-16 LE olarak kaydedin.');
  }
  if (text.includes('\0')) throw new CatalogCsvError('CSV metin içeriği geçersiz veya dosya uzantısıyla uyuşmuyor.');
  const candidates: Array<{ delimiter: string; score: number; width: number }> = [];
  for (const delimiter of [',', ';', '\t']) {
    try {
      const sample = parseCsv(text, delimiter, 50);
      const probe = new ExcelJS.Workbook().addWorksheet('CSV');
      let score = 0;
      let width = 0;
      for (const row of sample) {
        const excelRow = probe.addRow(row);
        const current = detect(excelRow);
        if (current > score || (current === score && row.length > width)) { score = current; width = row.length; }
      }
      candidates.push({ delimiter, score, width });
    } catch (error) {
      if (!(error instanceof CatalogCsvError)) throw error;
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.width - a.width);
  if (!candidates.length || (candidates.length > 1 && candidates[0].score === candidates[1].score && candidates[0].width === candidates[1].width && candidates[0].width > 1)) {
    throw new CatalogCsvError('CSV ayırıcı belirlenemedi; virgül, noktalı virgül veya sekme ile yeniden kaydedin.');
  }
  const rows = parseCsv(text, candidates[0].delimiter);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('CSV');
  for (const row of rows) sheet.addRow(row.map((value) => value === '' ? null : value));
  return { workbook, widths: rows.map((row) => row.length) };
}
