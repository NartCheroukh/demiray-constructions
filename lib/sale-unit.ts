export function isCartUnitSupported(unit: string) {
  return ['AD', 'ADET'].includes(unit.trim().toLocaleUpperCase('tr-TR'));
}
