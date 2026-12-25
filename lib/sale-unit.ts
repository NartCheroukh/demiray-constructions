const aliases: Record<string, string> = {
  ÇİFT: 'ÇİFT', AD: 'ADET', ADET: 'ADET',
  KG: 'KG', KILOGRAM: 'KG', KİLOGRAM: 'KG',
  TON: 'TON', T: 'TON',
  M: 'M', MT: 'M', METRE: 'M', 'M/T': 'M',
  M2: 'M2', 'M²': 'M2', METREKARE: 'M2',
  M3: 'M3', 'M³': 'M3', METREKÜP: 'M3',
  PAKET: 'PAKET', PK: 'PAKET', SET: 'SET', TK: 'SET', TAKIM: 'SET',
  TORBA: 'TORBA', LT: 'LT', L: 'LT', LITRE: 'LT', LİTRE: 'LT',
  ML: 'ML', GR: 'GR',
};

export function normalizeSaleUnit(unit: string): string | null {
  const value = unit.trim().toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ');
  const direct = Object.prototype.hasOwnProperty.call(aliases, value) ? aliases[value] : undefined;
  if (direct) return direct;
  const pack = /^([1-9]\d*)\s*(AD|ADET|KG|GR|LT|ML|M|MT|M2|M²)$/.exec(value);
  if (!pack) return null;
  return `${pack[1]} ${aliases[pack[2]]}`;
}

export function isCartUnitSupported(unit: string) {
  return normalizeSaleUnit(unit) !== null;
}

export function saleUnitsMatch(left: string, right: string) {
  const normalized = normalizeSaleUnit(left);
  return normalized !== null && normalized === normalizeSaleUnit(right);
}

export function isStockUnitCompatible(unit: string, stockUnit: string | null) {
  return isCartUnitSupported(unit) && (stockUnit === null || saleUnitsMatch(unit, stockUnit));
}

export function cartUnitMatches(unit: string, unitSnapshot: string | null) {
  return saleUnitsMatch(unit, unitSnapshot ?? 'adet');
}
