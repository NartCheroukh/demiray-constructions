import ExcelJS from 'exceljs';
import { Prisma } from '@prisma/client';
import * as yauzl from 'yauzl';
import { verifyCachedFormula } from './catalog-formula';

export const MAX_WORKBOOK_BYTES = 5 * 1024 * 1024;
export const WORKBOOK_VALIDATION_VERSION = 'catalog-eur-validation-v4';
const MAX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;
const MAX_ROWS = 10000;

export class CatalogWorkbookError extends Error {}

export const ISSUE = {
  duplicateInFile: 'Dosyada yinelenen SKU',
  missingSku: 'Ürün kodu eksik',
  invalidSku: 'SKU geçersiz',
  missingName: 'Ürün adı eksik',
  invalidPrice: 'Toplam sütunundaki fiyat geçersiz',
  unreadableFormula: 'Formülün hesaplanmış değeri okunamıyor',
  zeroPrice: 'Fiyat iki ondalık basamakta sıfır oluyor',
  missingPrice: 'Fiyat eksik (toplam sütunu boş)',
  staleTotal: 'N sütunu F–M bileşenleriyle uyuşmuyor; Excel’de yeniden hesaplayıp kaydedin',
  unverifiedFormula: 'Formül veya bağımlılıklarının kayıtlı sonuçları doğrulanamadı',
  unverifiedCurrency: 'Toplam sütunundaki fiyatın EUR olduğu doğrulanamadı',
  skuUsedByOther: 'SKU katalogda başka bir ürün veya varyantta kullanılıyor (ad uyuşmuyor)',
  extraColumns: 'Aktarılmayan ek sütunlarda veri var',
} as const;

// Issues recorded at upload time that make a row's price unusable until a corrected workbook is uploaded.
export const PRICE_BLOCKING_ISSUES: readonly string[] = [ISSUE.invalidPrice, ISSUE.unreadableFormula, ISSUE.zeroPrice, ISSUE.missingPrice, ISSUE.staleTotal, ISSUE.unverifiedFormula, ISSUE.unverifiedCurrency];

export function hasBlockingPriceIssue(issues: unknown) {
  return Array.isArray(issues) && issues.some((issue) => typeof issue === 'string' && PRICE_BLOCKING_ISSUES.some((blocked) => issue.startsWith(blocked)));
}

export function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, ' ').normalize('NFC').toLocaleUpperCase('tr-TR');
}

function nameWords(value: string) {
  return ` ${normalizeName(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

// Variant matches must identify both the parent and the variant, not just either name.
export function namesCompatible(sourceName: string, productName: string, variantName?: string | null) {
  const source = nameWords(sourceName);
  if (source.trim() === '') return false;
  if (variantName) return source === nameWords(`${productName} ${variantName}`);
  return source === nameWords(productName);
}

export type WorkbookRow = {
  row: number;
  sku: string;
  name: string;
  category: string;
  generalName: string;
  price: string | null;
  issues: string[];
  source: Array<{ value: string | number | boolean | null; formula?: string }>;
};

function inspectArchive(buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) return reject(new CatalogWorkbookError('Geçerli bir XLSX arşivi değil.'));
      let total = 0;
      let entries = 0;
      let contentTypes = false;
      let workbook = false;
      const names = new Set<string>();
      zip.on('error', () => reject(new CatalogWorkbookError('XLSX arşivi okunamadı.')));
      zip.on('entry', (entry: yauzl.Entry) => {
        entries += 1;
        total += entry.uncompressedSize;
        if (entries > 2000 || total > MAX_UNCOMPRESSED_BYTES || entry.uncompressedSize > 16 * 1024 * 1024 ||
          (entry.generalPurposeBitFlag & 1) !== 0 || /(^|\/)\.\.(\/|$)/.test(entry.fileName) || names.has(entry.fileName)) {
          zip.close();
          reject(new CatalogWorkbookError('XLSX arşivi güvenlik sınırlarını aşıyor.'));
          return;
        }
        names.add(entry.fileName);
        if (entry.fileName === '[Content_Types].xml') contentTypes = true;
        if (entry.fileName === 'xl/workbook.xml') workbook = true;
        if (entry.fileName.endsWith('/')) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) {
            zip.close();
            reject(new CatalogWorkbookError('XLSX arşivi okunamadı.'));
            return;
          }
          let actualSize = 0;
          stream.on('data', (chunk: Buffer) => {
            actualSize += chunk.length;
            if (actualSize > entry.uncompressedSize || actualSize > 16 * 1024 * 1024) {
              stream.destroy();
              zip.close();
              reject(new CatalogWorkbookError('XLSX arşivi güvenlik sınırlarını aşıyor.'));
            }
          });
          stream.on('error', () => {
            zip.close();
            reject(new CatalogWorkbookError('XLSX arşivi okunamadı.'));
          });
          stream.on('end', () => zip.readEntry());
        });
      });
      zip.on('end', () => {
        if (!contentTypes || !workbook) reject(new CatalogWorkbookError('XLSX çalışma kitabı bulunamadı.'));
        else resolve();
      });
      zip.readEntry();
    });
  });
}

function scalar(value: ExcelJS.CellValue): string | number | boolean | null {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (value && typeof value === 'object' && 'richText' in value) return value.richText.map((part) => part.text).join('');
  if (value && typeof value === 'object' && 'error' in value) return value.error;
  return null;
}

function cellSource(cell: ExcelJS.Cell): WorkbookRow['source'][number] {
  const value = cell.value;
  if (value && typeof value === 'object' && 'formula' in value) {
    return { formula: value.formula, value: scalar(value.result ?? null) };
  }
  if (value && typeof value === 'object' && 'sharedFormula' in value) {
    return { formula: cell.formula ?? value.sharedFormula, value: scalar(value.result ?? null) };
  }
  return { value: scalar(value) };
}

export function normalizeSku(value: string) {
  return value.trim().normalize('NFC').toLocaleUpperCase('tr-TR');
}

export function importSku(value: string) {
  const trimmed = value.trim().normalize('NFC');
  const match = /^([\p{L}]{1,8})[\s-]*(\d+)\s*,?$/u.exec(trimmed);
  return match ? `${match[1].toLocaleUpperCase('tr-TR')}-${match[2]}` : trimmed;
}

// Exact, observed spelling corrections only; unrelated or ambiguous categories remain blocked.
const CATEGORY_SPELLING_ALIASES = new Map([
  ['DEKARASYON', 'DEKORASYON'],
  ['ÇELİK ÜRETİM ALAETLERİ', 'ÇELİK ÜRETİM ALETLERİ'],
  ['İŞ ELBİSLERİ', 'İŞ ELBİSELERİ'],
]);

function normalizeCategory(value: string) {
  const name = normalizeName(value);
  return CATEGORY_SPELLING_ALIASES.get(name) ?? name;
}

export function categoriesCompatible(
  labels: Array<string | null | undefined>,
  category: { name: string; parent: { name: string } | null } | null,
) {
  const source = labels.filter((value): value is string => Boolean(value?.trim())).map(normalizeCategory);
  if (!source.length) return true;
  const catalog = [category?.name, category?.parent?.name].filter((value): value is string => Boolean(value)).map(normalizeCategory);
  return source.every((name) => catalog.includes(name));
}

export async function readCatalogWorkbook(buffer: Buffer): Promise<WorkbookRow[]> {
  if (!buffer.length || buffer.length > MAX_WORKBOOK_BYTES) throw new CatalogWorkbookError('Dosya boş veya 5 MB sınırını aşıyor.');
  await inspectArchive(buffer);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Uint8Array.from(buffer).buffer);
  } catch {
    throw new CatalogWorkbookError('XLSX çalışma kitabı okunamadı.');
  }
  if (workbook.worksheets.length !== 1) throw new CatalogWorkbookError('Dosyada tam olarak bir çalışma sayfası bulunmalıdır.');
  const sheet = workbook.worksheets[0];
  if (sheet.rowCount > MAX_ROWS) throw new CatalogWorkbookError('Dosya 10.000 satır sınırını aşıyor.');
  const header = (column: number) => String(scalar(sheet.getRow(1).getCell(column).value) ?? '').trim().toLocaleUpperCase('tr-TR');
  const totalHeader = /^TOPLAM(?:\s*(?:EUR|€|\(EUR\)|\(€\)))?$/;
  const totalColumn = totalHeader.test(header(15)) ? 15 : totalHeader.test(header(14)) ? 14 : 0;
  if (header(3) !== 'ÜRÜN KODU' || header(4) !== 'ÜRÜN ADI' || !totalColumn) {
    throw new CatalogWorkbookError('C ve D sütunları ÜRÜN KODU ve ÜRÜN ADI, N veya O sütunu TOPLAM olmalıdır.');
  }
  const conversionColumn = totalColumn === 15 ? 7 : 6;
  const tryColumn = totalColumn === 15 ? 6 : 5;
  if (!/€|EUR/.test(`${header(conversionColumn)} ${header(totalColumn)}`)) {
    throw new CatalogWorkbookError('Fiyat para birimi EUR olarak tanımlı değil: kur veya toplam sütun başlığında € ya da EUR bulunmalıdır.');
  }
  let extraHeader = false;
  sheet.getRow(1).eachCell((cell, column) => { if (column > totalColumn && cell.value !== null) extraHeader = true; });
  const rows: WorkbookRow[] = [];
  for (let index = 2; index <= sheet.rowCount; index += 1) {
    const row = sheet.getRow(index);
    const source = Array.from({ length: totalColumn }, (_, column) => cellSource(row.getCell(column + 1)));
    const category = typeof source[0].value === 'string' ? source[0].value.trim() : '';
    const generalName = typeof source[1].value === 'string' ? source[1].value.trim() : '';
    const skuValue = source[2].value;
    const missingSku = skuValue === null || (typeof skuValue === 'string' && !skuValue.trim());
    // Rows containing only category labels or calculation parameters are not product rows.
    const hasComponents = source.slice(conversionColumn - 1, totalColumn - 1).some((cell) => cell.value !== null || cell.formula);
    if (missingSku && source[3].value === null && source[4].value === null && source[totalColumn - 1].value === null && (index === 2 || !hasComponents)) continue;
    const sku = missingSku ? '' : String(skuValue).trim();
    const name = typeof source[3].value === 'string' ? source[3].value.trim() : '';
    const issues: string[] = [];
    let extraData = false;
    row.eachCell((cell, column) => { if (column > totalColumn && cell.value !== null) extraData = true; });
    if (extraHeader || extraData) issues.push(ISSUE.extraColumns);
    if (missingSku) issues.push(ISSUE.missingSku);
    else if (typeof skuValue !== 'string' || sku.length > 80 || source[2].formula) issues.push(ISSUE.invalidSku);
    if (!name) issues.push(ISSUE.missingName);
    const finalCell = source[totalColumn - 1];
    let price: string | null = null;
    if (finalCell.value === null) {
      issues.push(finalCell.formula ? ISSUE.unreadableFormula : ISSUE.missingPrice);
    } else if (typeof finalCell.value !== 'number' || !Number.isFinite(finalCell.value) || finalCell.value <= 0 || finalCell.value > 100000000) {
      issues.push(ISSUE.invalidPrice);
    } else {
      price = new Prisma.Decimal(finalCell.value.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
      if (price === '0.00') {
        price = null;
        issues.push(ISSUE.zeroPrice);
      }
    }
    if (price && finalCell.formula && !verifyCachedFormula(sheet, row.getCell(totalColumn), /TL|TRY|₺/.test(header(tryColumn)) && /€|EUR/.test(header(conversionColumn)) ? tryColumn : 0)) issues.push(ISSUE.unverifiedFormula);
    if (price && !/€|EUR/i.test(`${header(totalColumn)} ${row.getCell(totalColumn).numFmt ?? ''}`) &&
      !(totalColumn === 15 && /TL|TRY|₺/.test(header(tryColumn)) && /€|EUR/.test(header(conversionColumn)))) issues.push(ISSUE.unverifiedCurrency);
    // Cached formula results can be stale: N must equal the sum of its F–M components when those are filled in.
    const components = source.slice(5, 13).map((cell) => cell.value);
    if (totalColumn === 14 && price && typeof finalCell.value === 'number' && typeof components[0] === 'number' &&
      components.every((value) => value === null || (typeof value === 'number' && Number.isFinite(value))) &&
      Math.abs(components.reduce<number>((sum, value) => sum + (typeof value === 'number' ? value : 0), 0) - finalCell.value) > 0.011) {
      issues.push(ISSUE.staleTotal);
    }
    rows.push({ row: index, sku, name, category, generalName, price, issues, source });
  }
  const counts = new Map<string, number>();
  for (const row of rows) if (row.sku) counts.set(normalizeSku(importSku(row.sku)), (counts.get(normalizeSku(importSku(row.sku))) ?? 0) + 1);
  for (const row of rows) if (row.sku && (counts.get(normalizeSku(importSku(row.sku))) ?? 0) > 1) row.issues.push(ISSUE.duplicateInFile);
  if (!rows.length) throw new CatalogWorkbookError('Dosyada ürün satırı bulunamadı.');
  return rows;
}
