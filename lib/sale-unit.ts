export function isCartUnitSupported(unit: string) {
  return unit.trim().toLocaleLowerCase('tr-TR') === 'adet';
}
