import fs from 'node:fs/promises';
import path from 'node:path';
import PdfPrinter from 'pdfmake';
import fontVfs from 'pdfmake/build/vfs_fonts';
import type { ContentImage, ContentSvg, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { ProformaDocument } from '@/lib/proforma';

const paperWidth = 595.28;

type LogoAsset = { type: 'svg'; data: string } | { type: 'image'; data: string };

function embeddedFont(filename: string) {
  const data = fontVfs[filename];
  if (!data) throw new Error(`PDF yazı tipi bulunamadı: ${filename}`);
  return Buffer.from(data, 'base64');
}

function formatCurrency(value: number, currencyCode: ProformaDocument['currencyCode']) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: currencyCode }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
}

async function loadLogo(logoPath: string): Promise<LogoAsset> {
  const filename = path.resolve(process.cwd(), 'public', `.${logoPath}`);
  const publicRoot = path.resolve(process.cwd(), 'public') + path.sep;
  if (!filename.startsWith(publicRoot)) throw new Error('Proforma logo yolu public klasörünün dışında olamaz.');
  const bytes = await fs.readFile(filename);
  const extension = path.extname(filename).toLowerCase();
  if (extension === '.svg') return { type: 'svg', data: bytes.toString('utf8') };
  const mimeType = extension === '.png' ? 'image/png' : extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg' : null;
  if (!mimeType) throw new Error('PDF logosu SVG, PNG veya JPEG olmalıdır.');
  return { type: 'image', data: `data:${mimeType};base64,${bytes.toString('base64')}` };
}

export async function generateProformaPdf(snapshot: ProformaDocument) {
  const fonts = {
    Roboto: {
      normal: embeddedFont('Roboto-Regular.ttf'),
      bold: embeddedFont('Roboto-Medium.ttf'),
      italics: embeddedFont('Roboto-Italic.ttf'),
      bolditalics: embeddedFont('Roboto-MediumItalic.ttf'),
    },
  };
  const printer = new PdfPrinter(fonts);
  const logo = await loadLogo(snapshot.company.logoPath);
  const logoContent: ContentImage | ContentSvg = logo.type === 'svg'
    ? { svg: logo.data, width: 43, height: 43 }
    : { image: 'companyLogo', width: 43, height: 43 };
  const itemsTable = snapshot.items.map((item, index) => [
    { text: String(index + 1), alignment: 'center' },
    {
      stack: [
        { text: item.name, bold: true },
        ...(item.sku ? [{ text: `SKU: ${item.sku}`, style: 'smallMuted' }] : []),
        ...(item.variant ? [{ text: `Varyant: ${item.variant}`, style: 'smallMuted' }] : []),
      ],
    },
    { text: String(item.quantity), alignment: 'right' },
    { text: item.unit, alignment: 'center' },
    { text: formatCurrency(item.unitPrice, snapshot.currencyCode), alignment: 'right' },
    {
      text: item.vatRate === null ? '—' : `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(item.vatRate)}%`,
      alignment: 'center',
    },
    { text: formatCurrency(item.subtotal, snapshot.currencyCode), alignment: 'right' },
  ]);
  const tableBody = [
    [
      { text: 'No', style: 'tableHeader', alignment: 'center' },
      { text: 'Açıklama', style: 'tableHeader' },
      { text: 'Miktar', style: 'tableHeader', alignment: 'right' },
      { text: 'Birim', style: 'tableHeader', alignment: 'center' },
      { text: 'Birim Fiyat', style: 'tableHeader', alignment: 'right' },
      { text: 'KDV', style: 'tableHeader', alignment: 'center' },
      { text: 'Tutar', style: 'tableHeader', alignment: 'right' },
    ],
    ...itemsTable,
  ];

  const definition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [38, 158, 38, 52],
    defaultStyle: { font: 'Roboto', fontSize: 8, color: '#222222' },
    ...(logo.type === 'image' ? { images: { companyLogo: logo.data } } : {}),
    background: () => [{
      canvas: [
        { type: 'rect', x: 0, y: 0, w: paperWidth, h: 142, color: '#111110' },
        { type: 'rect', x: 0, y: 142, w: paperWidth, h: 5, color: '#b88e3d' },
      ],
    }],
    header: () => ({
      margin: [38, 22, 38, 0],
      columns: [
        { ...logoContent, margin: [0, 4, 10, 0] },
        {
          width: '*',
          stack: [
            { text: snapshot.company.companyName.toLocaleUpperCase('tr-TR'), color: '#f5f2e9', fontSize: 18, bold: true, characterSpacing: 0.4 },
            { text: snapshot.company.subtitle, color: '#c4b897', fontSize: 7, margin: [0, 4, 0, 0] },
            { text: snapshot.company.address, color: '#b7b2a7', fontSize: 7, margin: [0, 6, 0, 0] },
          ],
        },
        {
          width: 198,
          alignment: 'right',
          stack: [
            { text: 'PROFORMA INVOICE', color: '#fffdf8', fontSize: 16, bold: true, alignment: 'right' },
            { text: 'RESMÎ VERGİ FATURASI DEĞİLDİR', color: '#d8b15c', fontSize: 7, bold: true, alignment: 'right', margin: [0, 6, 0, 0] },
            { text: snapshot.orderNumber ? `SİPARİŞ NO: ${snapshot.orderNumber}${snapshot.orderDate ? ` · TARİH: ${formatDate(snapshot.orderDate)}` : ''}` : 'PROFORMA BELGESİ', color: '#c4b897', fontSize: 7, alignment: 'right', margin: [0, 5, 0, 0] },
          ],
        },
      ],
    }),
    footer: (currentPage, pageCount) => ({
      margin: [38, 0, 38, 15],
      columns: [
        { text: snapshot.company.footerNote, color: '#77736a', fontSize: 6.5, width: '*' },
        { text: `${currentPage} / ${pageCount}`, color: '#77736a', fontSize: 7, alignment: 'right', width: 50 },
      ],
    }),
    content: [
      {
        table: {
          widths: ['*', '*', '*', '*'],
          body: [[
            ['Belge No', snapshot.number],
            ['Tarih', formatDate(snapshot.issuedAt)],
            ['Para Birimi', snapshot.currencyCode],
            ['Geçerlilik', `15 gün · ${formatDate(snapshot.validUntil)}`],
          ].map(([label, value]) => ({
            stack: [
              { text: label, color: '#77736a', fontSize: 6.5 },
              { text: value, color: '#26231d', fontSize: 8, bold: true, margin: [0, 5, 0, 0] },
            ],
            margin: [9, 8, 4, 8],
          }))],
        },
        layout: {
          hLineColor: () => '#d5d0c4',
          vLineColor: () => '#e1ddd5',
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          paddingLeft: () => 0,
          paddingRight: () => 0,
          paddingTop: () => 0,
          paddingBottom: () => 0,
        },
        margin: [0, 0, 0, 12],
      },
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: 'SATICI', style: 'cardLabel' },
              { text: snapshot.company.companyName, style: 'cardTitle' },
              ...(snapshot.company.subtitle ? [{ text: snapshot.company.subtitle, style: 'cardMuted' }] : []),
              { text: snapshot.company.address, style: 'cardBody' },
              ...(snapshot.company.phone ? [{ text: `Tel: ${snapshot.company.phone}`, style: 'cardBody' }] : []),
              ...(snapshot.company.email ? [{ text: `E-posta: ${snapshot.company.email}`, style: 'cardBody' }] : []),
              ...(snapshot.company.taxOffice ? [{ text: `Vergi Dairesi: ${snapshot.company.taxOffice}`, style: 'cardBody' }] : []),
              ...(snapshot.company.taxNumber ? [{ text: `Vergi No: ${snapshot.company.taxNumber}`, style: 'cardBody' }] : []),
            ],
          },
          {
            width: '*',
            stack: [
              { text: 'ALICI', style: 'cardLabel' },
              { text: snapshot.buyer.companyName || snapshot.buyer.name, style: 'cardTitle' },
              ...(snapshot.buyer.companyName ? [{ text: `İlgili: ${snapshot.buyer.name}`, style: 'cardMuted' }] : []),
              { text: snapshot.billingAddress, style: 'cardBody' },
              ...(snapshot.buyer.phone ? [{ text: `Tel: ${snapshot.buyer.phone}`, style: 'cardBody' }] : []),
              ...(snapshot.buyer.email ? [{ text: `E-posta: ${snapshot.buyer.email}`, style: 'cardBody' }] : []),
              ...(snapshot.buyer.taxOffice ? [{ text: `Vergi Dairesi: ${snapshot.buyer.taxOffice}`, style: 'cardBody' }] : []),
              ...(snapshot.buyer.taxNumber ? [{ text: `Vergi No: ${snapshot.buyer.taxNumber}`, style: 'cardBody' }] : []),
            ],
          },
        ],
        columnGap: 12,
        margin: [0, 0, 0, 9],
      },
      {
        table: {
          widths: ['*', '*'],
          body: [[
            { text: [{ text: 'TESLİMAT  ', bold: true, color: '#997431' }, snapshot.deliveryAddress || 'Belirtilmedi'], margin: [8, 6, 8, 6] },
            { text: [{ text: 'ÖDEME  ', bold: true, color: '#997431' }, snapshot.paymentTerms], margin: [8, 6, 8, 6] },
          ]],
        },
        layout: {
          fillColor: () => '#f6f2e7',
          hLineColor: () => '#eee7d6',
          vLineColor: () => '#eee7d6',
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
        },
        margin: [0, 0, 0, 12],
      },
      {
        table: {
          widths: ['*'],
          body: [[{ text: 'ITEM DETAILS', color: '#f6f2e7', bold: true, fontSize: 9, margin: [10, 7, 10, 7] }]],
        },
        layout: { fillColor: () => '#151514', hLineWidth: () => 0, vLineWidth: () => 0 },
        margin: [0, 0, 0, 5],
      },
      {
        table: {
          headerRows: 1,
          keepWithHeaderRows: 1,
          dontBreakRows: true,
          widths: [23, '*', 40, 35, 67, 38, 76],
          body: tableBody,
        },
        layout: {
          fillColor: (rowIndex) => rowIndex === 0 ? '#b88e3d' : rowIndex % 2 === 0 ? '#f5f3ee' : null,
          hLineColor: () => '#e6e2d9',
          vLineColor: () => '#ffffff',
          hLineWidth: (index) => index === 1 ? 0 : 0.35,
          vLineWidth: () => 0,
          paddingLeft: () => 5,
          paddingRight: () => 5,
          paddingTop: (rowIndex) => rowIndex === 0 ? 7 : 6,
          paddingBottom: (rowIndex) => rowIndex === 0 ? 7 : 6,
        },
        margin: [0, 0, 0, 13],
      },
      {
        columns: [
          { width: '*', text: `Termin: ${snapshot.leadTime}`, color: '#77736a', fontSize: 7, margin: [0, 12, 0, 0] },
          {
            width: 228,
            table: {
              widths: ['*', 94],
              body: [
                [{ text: 'Ara Toplam', style: 'totalLabel' }, { text: formatCurrency(snapshot.subtotal, snapshot.currencyCode), style: 'totalValue' }],
                [{ text: 'İndirim', style: 'totalLabel' }, { text: `− ${formatCurrency(snapshot.discountAmount, snapshot.currencyCode)}`, style: 'totalValue' }],
                [{ text: 'KDV', style: 'totalLabel' }, { text: formatCurrency(snapshot.taxAmount, snapshot.currencyCode), style: 'totalValue' }],
                [{ text: 'Kargo', style: 'totalLabel' }, { text: formatCurrency(snapshot.shippingAmount, snapshot.currencyCode), style: 'totalValue' }],
                [{ text: 'GENEL TOPLAM', color: '#fffdf8', bold: true, fontSize: 9, margin: [9, 9, 4, 9] }, { text: formatCurrency(snapshot.total, snapshot.currencyCode), color: '#fffdf8', bold: true, fontSize: 9, alignment: 'right', margin: [4, 9, 9, 9] }],
              ],
            },
            layout: {
              fillColor: (rowIndex) => rowIndex === 4 ? '#181715' : rowIndex % 2 === 1 ? '#f5f3ee' : null,
              hLineColor: () => '#e6e2d9',
              vLineColor: () => '#ffffff',
              hLineWidth: () => 0.35,
              vLineWidth: () => 0,
              paddingLeft: () => 0,
              paddingRight: () => 0,
              paddingTop: () => 0,
              paddingBottom: () => 0,
            },
          },
        ],
        columnGap: 14,
      },
      { text: 'This document is a proforma invoice and is not an official tax invoice.', color: '#77736a', fontSize: 7, alignment: 'center', margin: [0, 20, 0, 0] },
    ],
    styles: {
      smallMuted: { color: '#77736a', fontSize: 6.5, margin: [0, 2, 0, 0] },
      tableHeader: { color: '#211d16', bold: true, fontSize: 7 },
      cardLabel: { color: '#6f561f', bold: true, fontSize: 7, margin: [0, 0, 0, 6] },
      cardTitle: { color: '#25231f', bold: true, fontSize: 9, margin: [0, 0, 0, 4] },
      cardMuted: { color: '#69655d', fontSize: 7, margin: [0, 0, 0, 4] },
      cardBody: { color: '#55514a', fontSize: 7, lineHeight: 1.25, margin: [0, 2, 0, 0] },
      totalLabel: { color: '#56524b', fontSize: 7.5, margin: [9, 7, 4, 7] },
      totalValue: { color: '#26231d', fontSize: 7.5, alignment: 'right', margin: [4, 7, 9, 7] },
    },
  };

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const document = printer.createPdfKitDocument(definition);
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
    document.end();
  });
}
