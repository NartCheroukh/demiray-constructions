export const cableProductSku = 'İD-030';

const colors = [
  ['SIYAH', 'Siyah'],
  ['KAHVERENGI', 'Kahverengi'],
  ['MAVI', 'Mavi'],
  ['GRI', 'Gri'],
  ['KIRMIZI', 'Kırmızı'],
  ['SARI', 'Sarı'],
  ['YESIL', 'Yeşil'],
  ['SARI-YESIL', 'Sarı-yeşil (topraklama)'],
] as const;

const lengths = [
  ['METRE', 'Metre bazında', 'metre'],
  ['50', '50 metre / top', 'top'],
  ['100', '100 metre / top', 'top'],
  ['200', '200 metre / top', 'top'],
  ['500', '500 metre / top', 'top'],
] as const;

const nyaSections = [
  ['150', '1,5'], ['250', '2,5'], ['400', '4'], ['600', '6'],
  ['1000', '10'], ['1600', '16'], ['2500', '25'], ['3500', '35'],
] as const;

const nymSections = [
  ['2', '150', '1,5'], ['2', '250', '2,5'],
  ['3', '150', '1,5'], ['3', '250', '2,5'], ['3', '400', '4'], ['3', '600', '6'],
  ['4', '150', '1,5'], ['4', '250', '2,5'], ['4', '400', '4'], ['4', '600', '6'],
  ['5', '150', '1,5'], ['5', '250', '2,5'], ['5', '400', '4'], ['5', '600', '6'], ['5', '1000', '10'],
] as const;

export type CableOption = { code: string; label: string; parts: readonly string[]; unit: 'metre' | 'top' };

export const cableOptions: readonly CableOption[] = [
  ...nyaSections.flatMap(([sectionCode, section]) =>
    colors.flatMap(([colorCode, color]) =>
      lengths.map(([lengthCode, length, unit]) => {
        const parts = ['NYA (H07V-U / H07V-R)', `1×${section} mm²`, color, length];
        return { code: `ID-030-NYA-${sectionCode}-${colorCode}-${lengthCode}`, label: parts.join(' · '), parts, unit };
      }))),
  ...nymSections.flatMap(([cores, sectionCode, section]) =>
    lengths.map(([lengthCode, length, unit]) => {
      const parts = ['NYM (NVV)', `${cores}×${section} mm²`, length];
      return { code: `ID-030-NYM-${cores}X${sectionCode}-${lengthCode}`, label: parts.join(' · '), parts, unit };
    })),
];

const cableOptionsByCode = new Map(cableOptions.map((option) => [option.code, option]));

export function getCableOption(code: string): CableOption | undefined {
  return cableOptionsByCode.get(code);
}

export function formatCableOption(option: CableOption, translate: (part: string) => string): string {
  return option.parts.slice(1).map(translate).join(' · ');
}

export function isCableQuoteOnly(sku: string): boolean {
  return sku === cableProductSku;
}

export function validateCableQuoteSelection(sku: string, code?: string, variantId?: string): CableOption | null | undefined {
  if (!isCableQuoteOnly(sku)) return code ? undefined : null;
  return code && !variantId ? getCableOption(code) : undefined;
}

export function cableQuoteSnapshot(option: CableOption): string[] {
  return [`SKU: ${option.code}`, `Seçilen varyant: ${option.label}`, `Talep miktarı birimi: ${option.unit}`];
}
