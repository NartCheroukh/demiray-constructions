import ExcelJS from 'exceljs';
import { Prisma } from '@prisma/client';
import * as yauzl from 'yauzl';
import * as XLSX from 'xlsx';
import { verifyCachedFormula } from './catalog-formula';
import { CatalogCsvError, csvPrice, readCsvWorksheet } from './catalog-csv';

export const MAX_WORKBOOK_BYTES = 4 * 1024 * 1024;
export const WORKBOOK_VALIDATION_VERSION = 'catalog-eur-validation-v7';
const MAX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;
const MAX_ROWS = 10000;
const XLS_SIGNATURE = Buffer.from('D0CF11E0A1B11AE1', 'hex');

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
  staleTotal: 'Toplam fiyat bileşenleriyle uyuşmuyor; Excel’de yeniden hesaplayıp kaydedin',
  staleTotalP: 'Toplam fiyat bileşenleriyle uyuşmuyor; Excel’de yeniden hesaplayıp kaydedin',
  unusualComponents: 'Fiyat bileşenleri dosyadaki oranlarla uyuşmuyor; manuel inceleme gerekli',
  manualConflict: 'Çakışan ürün kodu nedeniyle fiyat manuel incelemeye alındı',
  unverifiedFormula: 'Formül veya bağımlılıklarının kayıtlı sonuçları doğrulanamadı',
  cachedFormula: 'Formülün kayıtlı sonucu kullanılıyor; Excel’de yeniden hesaplanma zamanı doğrulanamıyor',
  unverifiedCurrency: 'Toplam sütunundaki fiyatın EUR olduğu doğrulanamadı',
  skuUsedByOther: 'SKU katalogda başka bir ürün veya varyantta kullanılıyor (ad uyuşmuyor)',
  extraColumns: 'Aktarılmayan ek sütunlarda veri var',
  csvStructure: 'CSV satırındaki sütun sayısı başlıkla uyuşmuyor; ayırıcı ve tırnakları kontrol edin',
} as const;

// Issues recorded at upload time that require review before using the workbook price.
export const PRICE_BLOCKING_ISSUES: readonly string[] = [ISSUE.invalidPrice, ISSUE.unreadableFormula, ISSUE.zeroPrice, ISSUE.missingPrice, ISSUE.staleTotal, ISSUE.staleTotalP, ISSUE.unusualComponents, ISSUE.manualConflict, ISSUE.unverifiedFormula, ISSUE.unverifiedCurrency, ISSUE.csvStructure];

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
  sheet?: string;
  excelRow?: number;
  headerRow?: number;
  columns?: Record<string, number>;
  sku: string;
  name: string;
  category: string;
  generalName: string;
  price: string | null;
  issues: string[];
  source: Array<{ value: string | number | boolean | null; formula?: string }>;
};

export type CatalogColumn = 'category' | 'generalName' | 'sku' | 'name' | 'variant' | 'brand' | 'unit' | 'tryPrice' | 'conversion' | 'price';
export type CatalogColumns = Partial<Record<CatalogColumn, number>>;
export type CatalogSheetMapping = { sheet: string; headerRow: number; columns: CatalogColumns; skip?: boolean };

const HEADER_ALIASES: Record<CatalogColumn, string[]> = {
  category: ['KATEGORI', 'KATAGORI', 'ANA KATEGORI', 'CATEGORY'],
  generalName: ['GENEL ADI', 'ALT KATEGORI', 'URUN GRUBU', 'SUBCATEGORY', 'SUB CATEGORY'],
  sku: ['URUN KODU', 'STOK KODU', 'SKU', 'STOK KOD', 'PRODUCT CODE', 'ITEM CODE'],
  name: ['URUN ADI', 'URUN ISMI', 'MALZEME ADI', 'PRODUCT NAME', 'ITEM NAME'],
  variant: ['VARYANT', 'VARYANT ADI', 'MODEL', 'VARIANT', 'VARIANT NAME'],
  brand: ['MARKA', 'BRAND'],
  unit: ['BR', 'BIRIM', 'SATIS BIRIMI', 'UNIT', 'SALES UNIT'],
  tryPrice: ['TL FIYAT', 'FIYAT TL', 'TRY FIYAT'],
  conversion: ['EUR KUR', 'KUR EUR', 'EURO KUR'],
  price: ['TOPLAM', 'TOPLAM EUR', 'EUR TOPLAM', 'EUR SATIS FIYATI', 'SATIS FIYATI EUR', 'EUR FIYAT', 'FIYAT EUR', 'SATIS FIYATI', 'FIYAT', 'TOTAL', 'TOTAL EUR', 'EUR TOTAL', 'EUR PRICE', 'PRICE EUR', 'SALES PRICE EUR'],
};

function headerKey(value: string) {
  return value.replace(/[\u200B-\u200D\uFEFF]/g, '').toLocaleUpperCase('tr-TR').replace(/€/g, ' EUR ').replace(/₺/g, ' TL ')
    .replace(/İ/g, 'I').replace(/ı/g, 'I').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function detectColumns(row: ExcelJS.Row): CatalogColumns {
  const found: CatalogColumns = {};
  const ambiguous = new Set<CatalogColumn>();
  row.eachCell((cell, column) => {
    const key = headerKey(String(scalar(cell.value) ?? ''));
    for (const field of Object.keys(HEADER_ALIASES) as CatalogColumn[]) {
      if (!HEADER_ALIASES[field].includes(key)) continue;
      if (found[field]) ambiguous.add(field);
      else found[field] = column;
    }
  });
  for (const field of ambiguous) delete found[field];
  return found;
}

function ambiguousHeaders(row: ExcelJS.Row) {
  const counts = new Map<CatalogColumn, number>();
  row.eachCell((cell) => {
    const key = headerKey(String(scalar(cell.value) ?? ''));
    for (const field of Object.keys(HEADER_ALIASES) as CatalogColumn[]) {
      if (HEADER_ALIASES[field].includes(key)) counts.set(field, (counts.get(field) ?? 0) + 1);
    }
  });
  return [...counts.values()].some((count) => count > 1);
}

export class CatalogMappingRequiredError extends CatalogWorkbookError {
  constructor(public sheets: Array<{ sheet: string; headerRow: number; columns: CatalogColumns; headers: Array<{ column: number; label: string }> }>) {
    super('Sütunlar güvenle algılanamadı; sütun eşleştirmesi seçin.');
  }
}

function inspectArchive(buffer: Buffer): Promise<'xlsx' | 'xlsm'> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) return reject(new CatalogWorkbookError('Dosya okunabilir bir Excel arşivi değil. Parolayı kaldırın ve XLSX veya XLSM olarak kaydedin.'));
      let total = 0;
      let entries = 0;
      let contentTypes = false;
      let workbook = false;
      let contentTypeXml = '';
      const names = new Set<string>();
      zip.on('error', () => reject(new CatalogWorkbookError('XLSX arşivi okunamadı.')));
      zip.on('entry', (entry: yauzl.Entry) => {
        entries += 1;
        total += entry.uncompressedSize;
        if (entries > 2000 || total > MAX_UNCOMPRESSED_BYTES || entry.uncompressedSize > 16 * 1024 * 1024 ||
          (entry.fileName === '[Content_Types].xml' && entry.uncompressedSize > 256 * 1024) ||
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
            if (entry.fileName === '[Content_Types].xml') contentTypeXml += chunk.toString('utf8');
          });
          stream.on('error', () => {
            zip.close();
            reject(new CatalogWorkbookError('XLSX arşivi okunamadı.'));
          });
          stream.on('end', () => zip.readEntry());
        });
      });
      zip.on('end', () => {
        const xlsx = contentTypeXml.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml');
        const xlsm = contentTypeXml.includes('application/vnd.ms-excel.sheet.macroEnabled.main+xml');
        if (!contentTypes || !workbook || xlsx === xlsm) reject(new CatalogWorkbookError('Desteklenen XLSX veya XLSM çalışma kitabı bulunamadı.'));
        else resolve(xlsm ? 'xlsm' : 'xlsx');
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

function legacyXlsWorkbook(buffer: Buffer): ExcelJS.Workbook {
  let source: XLSX.WorkBook;
  try {
    source = XLSX.read(buffer, { type: 'buffer', cellFormula: true, cellNF: true, cellText: false, sheetRows: MAX_ROWS + 1 });
  } catch {
    throw new CatalogWorkbookError('XLS çalışma kitabı okunamadı.');
  }
  if (!source.SheetNames.length || source.SheetNames.length > 50) throw new CatalogWorkbookError('Dosyada 1 ile 50 arasında çalışma sayfası bulunmalıdır.');
  const workbook = new ExcelJS.Workbook();
  try {
    for (const name of source.SheetNames) {
      const sourceSheet = source.Sheets[name];
      if (!sourceSheet) throw new CatalogWorkbookError('XLS çalışma sayfası okunamadı.');
      const sheet = workbook.addWorksheet(name);
      if (!sourceSheet['!ref']) continue;
      const range = XLSX.utils.decode_range(sourceSheet['!ref']);
      if (range.e.r >= MAX_ROWS + 1 || range.e.c >= 256) throw new CatalogWorkbookError('XLS çalışma sayfası güvenli satır veya sütun sınırını aşıyor.');
      for (let rowIndex = range.s.r; rowIndex <= range.e.r; rowIndex += 1) {
        const row = sheet.getRow(rowIndex + 1);
        for (let columnIndex = range.s.c; columnIndex <= range.e.c; columnIndex += 1) {
          const value = sourceSheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
          if (!value) continue;
          const cell = row.getCell(columnIndex + 1);
          const result = value.t === 'e' ? String(value.w ?? value.v ?? '#ERROR') :
            value.t === 'd' && value.v instanceof Date ? value.v.toISOString() :
              typeof value.v === 'string' || typeof value.v === 'number' || typeof value.v === 'boolean' ? value.v : null;
          cell.value = value.f ? { formula: value.f, result } : result;
          if (typeof value.z === 'string') cell.numFmt = value.z;
        }
      }
      for (const merge of sourceSheet['!merges'] ?? []) {
        if (merge.s.r < 0 || merge.s.c < 0 || merge.e.r >= MAX_ROWS + 1 || merge.e.c >= 256) {
          throw new CatalogWorkbookError('XLS birleştirilmiş hücre sınırları geçersiz.');
        }
        sheet.mergeCells(merge.s.r + 1, merge.s.c + 1, merge.e.r + 1, merge.e.c + 1);
      }
    }
  } catch (error) {
    if (error instanceof CatalogWorkbookError) throw error;
    throw new CatalogWorkbookError('XLS çalışma sayfaları güvenli biçimde okunamadı.');
  }
  return workbook;
}

function cellSource(cell: ExcelJS.Cell): WorkbookRow['source'][number] {
  const value = cell.value;
  if (value && typeof value === 'object' && 'formula' in value) {
    return { formula: value.formula, value: scalar(cell.result ?? null) };
  }
  if (value && typeof value === 'object' && 'sharedFormula' in value) {
    return { formula: cell.formula ?? value.sharedFormula, value: scalar(cell.result ?? null) };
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

export async function readCatalogWorkbook(buffer: Buffer, mappings: CatalogSheetMapping[] = [], expectedFormat?: 'xlsx' | 'xlsm' | 'xls' | 'csv'): Promise<WorkbookRow[]> {
  if (!buffer.length || buffer.length > MAX_WORKBOOK_BYTES) throw new CatalogWorkbookError('Dosya boş veya 4 MB sınırını aşıyor; dosyayı daha küçük parçalara ayırın.');
  let workbook: ExcelJS.Workbook;
  let csvWidths: number[] | undefined;
  if (expectedFormat === 'csv') {
    try {
      const csv = readCsvWorksheet(buffer, (row) => {
        const columns = detectColumns(row);
        return Object.keys(columns).length + (columns.sku ? 3 : 0) + (columns.name ? 3 : 0);
      });
      workbook = csv.workbook;
      csvWidths = csv.widths;
    } catch (error) {
      if (error instanceof CatalogCsvError) throw new CatalogWorkbookError(error.message);
      throw error;
    }
  } else if (buffer.subarray(0, XLS_SIGNATURE.length).equals(XLS_SIGNATURE)) {
    if (expectedFormat && expectedFormat !== 'xls') throw new CatalogWorkbookError('Dosya uzantısı içeriğiyle uyuşmuyor; Excel’den doğru biçimde kaydedin.');
    workbook = legacyXlsWorkbook(buffer);
  } else if (expectedFormat === 'xls') {
    throw new CatalogWorkbookError('Dosya uzantısı içeriğiyle uyuşmuyor; gerçek bir XLS dosyası seçin.');
  } else {
    const format = await inspectArchive(buffer);
    if (expectedFormat && expectedFormat !== format) throw new CatalogWorkbookError('Dosya uzantısı içeriğiyle uyuşmuyor; Excel’den doğru biçimde kaydedin.');
    workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(Uint8Array.from(buffer).buffer);
    } catch {
      throw new CatalogWorkbookError('XLSX çalışma kitabı okunamadı.');
    }
  }
  if (!workbook.worksheets.length || workbook.worksheets.length > 50) throw new CatalogWorkbookError('Dosyada 1 ile 50 arasında çalışma sayfası bulunmalıdır.');
  if (workbook.worksheets.reduce((sum, sheet) => sum + sheet.rowCount, 0) > MAX_ROWS) throw new CatalogWorkbookError('Dosya toplam 10.000 satır sınırını aşıyor.');
  const resolved: CatalogSheetMapping[] = [];
  const unresolved: CatalogMappingRequiredError['sheets'] = [];
  for (const sheet of workbook.worksheets) {
    let best = { headerRow: 1, columns: {} as CatalogColumns, score: -1 };
    for (let index = 1; index <= Math.min(sheet.rowCount, 50); index += 1) {
      const columns = detectColumns(sheet.getRow(index));
      const score = Object.keys(columns).length + (columns.sku ? 3 : 0) + (columns.name ? 3 : 0);
      if (score > best.score) best = { headerRow: index, columns, score };
    }
    const manual = mappings.find((item) => item.sheet === sheet.name);
    if (manual?.skip) continue;
    const headerRow = manual?.headerRow ?? best.headerRow;
    const columns = manual?.columns ?? best.columns;
    const values = Object.values(columns);
    if (!Number.isInteger(headerRow) || headerRow < 1 || headerRow > Math.max(sheet.rowCount, 1) ||
      values.some((value) => !Number.isInteger(value) || value < 1 || value > 256) || new Set(values).size !== values.length) {
      throw new CatalogWorkbookError(`${sheet.name}: sütun eşleştirmesi geçersiz.`);
    }
    if ((!columns.sku && !columns.name) || (!manual && ambiguousHeaders(sheet.getRow(headerRow)) ||
      (!manual && workbook.worksheets.length > 1))) {
      const headers: Array<{ column: number; label: string }> = [];
      sheet.getRow(headerRow).eachCell((cell, column) => {
        const label = scalar(cell.value);
        if (column <= 256 && label !== null) headers.push({ column, label: String(label) });
      });
      unresolved.push({ sheet: sheet.name, headerRow, columns, headers });
    } else resolved.push({ sheet: sheet.name, headerRow, columns });
  }
  if (unresolved.length) throw new CatalogMappingRequiredError(unresolved);
  const rows: WorkbookRow[] = [];
  let sheetOffset = 0;
  for (const mapping of resolved) {
    const sheet = workbook.getWorksheet(mapping.sheet)!;
    const { columns, headerRow } = mapping;
    if (expectedFormat === 'csv' && columns.price) {
      for (let index = headerRow + 1; index <= sheet.rowCount; index += 1) {
        const priceCell = sheet.getRow(index).getCell(columns.price);
        if (typeof priceCell.value === 'string') {
          const parsed = csvPrice(priceCell.value);
          if (parsed !== null) priceCell.value = parsed;
        }
      }
    }
    const header = (column?: number) => column ? String(scalar(sheet.getRow(headerRow).getCell(column).value) ?? '') : '';
    const cell = (row: ExcelJS.Row, column?: number): WorkbookRow['source'][number] => column ? cellSource(row.getCell(column)) : { value: null };
    const parameterRow = sheet.getRow(headerRow + 1);
    const parameterIsProduct = Boolean(cell(parameterRow, columns.sku).value || cell(parameterRow, columns.name).value);
    const rateColumns: number[] = [];
    if (!parameterIsProduct && columns.conversion) {
      sheet.getRow(headerRow).eachCell((heading, column) => {
        const key = headerKey(String(scalar(heading.value) ?? ''));
        if (/^(KAR MARJI|GUMRUK|NAKLIYE|NAKLIE)(?: ?\d+)?$/.test(key) && typeof scalar(parameterRow.getCell(column).value) === 'number') rateColumns.push(column);
      });
    }
    for (let index = headerRow + 1; index <= sheet.rowCount; index += 1) {
    const row = sheet.getRow(index);
    const repeated = detectColumns(row);
    if ((columns.sku || columns.name) && (!columns.sku || repeated.sku === columns.sku) &&
      (!columns.name || repeated.name === columns.name) && Object.keys(repeated).length >= 2) continue;
    const source: WorkbookRow['source'] = [
      cell(row, columns.category), cell(row, columns.generalName), cell(row, columns.sku), cell(row, columns.name),
      cell(row, columns.brand), cell(row, columns.unit), cell(row, columns.tryPrice), cell(row, columns.conversion),
      ...Array.from({ length: 7 }, () => ({ value: null })), cell(row, columns.price), cell(row, columns.variant),
    ];
    const category = typeof source[0].value === 'string' ? source[0].value.trim() : '';
    const generalName = typeof source[1].value === 'string' ? source[1].value.trim() : '';
    const skuValue = source[2].value;
    const missingSku = skuValue === null || (typeof skuValue === 'string' && !skuValue.trim());
    if (missingSku && (source[3].value === null || String(source[3].value).trim() === '')) continue;
    const sku = missingSku ? '' : String(skuValue).trim();
    const name = typeof source[3].value === 'string' ? source[3].value.trim() : '';
    const issues: string[] = [];
    if (csvWidths && csvWidths[index - 1] !== csvWidths[headerRow - 1]) issues.push(ISSUE.csvStructure);
    if (missingSku) issues.push(ISSUE.missingSku);
    else if (typeof skuValue !== 'string' || sku.length > 80 || source[2].formula ||
      (expectedFormat === 'csv' && (/^[=+\-@]/.test(sku) || issues.includes(ISSUE.csvStructure)))) issues.push(ISSUE.invalidSku);
    if (!name && columns.name) issues.push(ISSUE.missingName);
    const finalCell = source[15];
    let price: string | null = null;
    if (finalCell.value === null) {
      issues.push(finalCell.formula ? ISSUE.unreadableFormula : ISSUE.missingPrice);
    } else if (finalCell.value === 0) {
      issues.push(ISSUE.zeroPrice);
    } else if (typeof finalCell.value !== 'number' || !Number.isFinite(finalCell.value) || finalCell.value < 0 || finalCell.value > 100000000) {
      issues.push(ISSUE.invalidPrice);
    } else {
      price = new Prisma.Decimal(finalCell.value.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
      if (price === '0.00') {
        price = null;
        issues.push(ISSUE.zeroPrice);
      }
    }
    if (issues.includes(ISSUE.csvStructure)) price = null;
    if (price && finalCell.formula && columns.price) {
      issues.push(ISSUE.cachedFormula);
      if (!verifyCachedFormula(sheet, row.getCell(columns.price), columns.tryPrice ?? 0, columns.conversion ?? 0, headerRow + 1)) issues.push(ISSUE.unverifiedFormula);
    }
    if (price && columns.price && !/€|EUR/i.test(`${header(columns.price)} ${row.getCell(columns.price).numFmt ?? ''}`) &&
      !(columns.tryPrice && columns.conversion && /TL|TRY|₺/i.test(header(columns.tryPrice)) && /€|EUR/i.test(header(columns.conversion)))) issues.push(ISSUE.unverifiedCurrency);
    const base = source[7].value;
    if (price && typeof base === 'number' && base > 0 && rateColumns.length >= 3) {
      const amounts = rateColumns.map((column) => cell(row, column).value);
      if (amounts.some((amount, offset) => {
        const rate = scalar(parameterRow.getCell(rateColumns[offset]).value);
        return typeof amount === 'number' && typeof rate === 'number' &&
          Math.abs(amount - base * rate) > Math.max(0.011, Math.abs(base * rate) * 1e-9);
      })) issues.push(ISSUE.unusualComponents);
      if (!finalCell.formula && rateColumns.length >= 6 && typeof finalCell.value === 'number' &&
        amounts.every((value) => typeof value === 'number' && Number.isFinite(value)) &&
        Math.abs(base + amounts.reduce<number>((sum, value) => sum + (typeof value === 'number' ? value : 0), 0) - finalCell.value) > 0.011) issues.push(ISSUE.staleTotal);
    }
    if (price && columns.conversion && rateColumns.length === 0 && typeof base === 'number' && typeof finalCell.value === 'number') {
      const unnamed: number[] = [];
      sheet.getRow(headerRow).eachCell({ includeEmpty: true }, (heading, column) => {
        if (column === columns.conversion || column === columns.price || scalar(heading.value) !== null) return;
        const value = cell(row, column).value;
        if (typeof value === 'number' && Number.isFinite(value)) unnamed.push(value);
      });
      if (unnamed.length >= 5 && Math.abs(base + unnamed.reduce((sum, value) => sum + value, 0) - finalCell.value) > 0.011) issues.push(ISSUE.staleTotal);
    }
    rows.push({ row: sheetOffset + index, sheet: sheet.name, excelRow: index, headerRow, columns, sku, name, category, generalName, price, issues, source });
    }
    sheetOffset += sheet.rowCount;
  }
  const counts = new Map<string, number>();
  for (const row of rows) if (row.sku) counts.set(normalizeSku(importSku(row.sku)), (counts.get(normalizeSku(importSku(row.sku))) ?? 0) + 1);
  for (const row of rows) if (row.sku && (counts.get(normalizeSku(importSku(row.sku))) ?? 0) > 1) {
    row.issues.push(ISSUE.duplicateInFile);
    row.issues.push(ISSUE.manualConflict);
  }
  if (!rows.length) throw new CatalogWorkbookError('Dosyada ürün satırı bulunamadı.');
  return rows;
}
