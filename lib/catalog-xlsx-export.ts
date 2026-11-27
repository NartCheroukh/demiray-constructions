import ExcelJS from 'exceljs';

export type CatalogExportRow = {
  productName: string;
  category: string;
  productSku: string;
  variantName: string;
  variantSku: string;
  eurPrice: string | null;
  active: boolean;
};

export const CATALOG_EXPORT_HEADERS = [
  'Ürün adı',
  'Kategori',
  'Ürün SKU',
  'Varyant adı',
  'Varyant SKU',
  'EUR satış fiyatı',
  'Aktiflik durumu',
] as const;

function safeText(value: string) {
  return /^[\t\r\n]/.test(value) || /^[\s\u0000-\u001f\u007f]*[=+\-@]/u.test(value) ? `'${value}` : value;
}

export async function createCatalogWorkbook(rows: CatalogExportRow[]) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Demiray';
  const sheet = workbook.addWorksheet('Katalog');
  sheet.columns = [
    { header: CATALOG_EXPORT_HEADERS[0], key: 'productName', width: 36 },
    { header: CATALOG_EXPORT_HEADERS[1], key: 'category', width: 28 },
    { header: CATALOG_EXPORT_HEADERS[2], key: 'productSku', width: 20 },
    { header: CATALOG_EXPORT_HEADERS[3], key: 'variantName', width: 24 },
    { header: CATALOG_EXPORT_HEADERS[4], key: 'variantSku', width: 20 },
    { header: CATALOG_EXPORT_HEADERS[5], key: 'eurPrice', width: 18, style: { numFmt: '0.00' } },
    { header: CATALOG_EXPORT_HEADERS[6], key: 'active', width: 18 },
  ];
  for (const row of rows) {
    sheet.addRow({
      productName: safeText(row.productName),
      category: safeText(row.category),
      productSku: safeText(row.productSku),
      variantName: safeText(row.variantName),
      variantSku: safeText(row.variantSku),
      eurPrice: row.eurPrice === null ? null : Number(row.eurPrice),
      active: row.active,
    });
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: 'A1', to: 'G1' };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
