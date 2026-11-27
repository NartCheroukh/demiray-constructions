import type ExcelJS from 'exceljs';

class FormulaValidationError extends Error {}

type Token = { type: 'number' | 'cell' | 'sum' | 'symbol'; value: string };

function tokenize(formula: string): Token[] {
  const tokens: Token[] = [];
  const expression = formula.trim().replace(/^=/, '');
  const pattern = /\s*(\$?[A-Za-z]{1,3}\$?\d+|SUM\b|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[()+\-*/:,])\s*/igy;
  let position = 0;
  while (position < expression.length) {
    pattern.lastIndex = position;
    const match = pattern.exec(expression);
    if (!match) throw new FormulaValidationError('Desteklenmeyen formül');
    const value = match[1];
    tokens.push({ type: /^SUM$/i.test(value) ? 'sum' : /^\$?[A-Za-z]/.test(value) ? 'cell' : /^\d|^\./.test(value) ? 'number' : 'symbol', value });
    position = pattern.lastIndex;
  }
  return tokens;
}

function address(value: string) {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(value);
  if (!match) throw new FormulaValidationError('Geçersiz hücre');
  let column = 0;
  for (const char of match[1].toUpperCase()) column = column * 26 + char.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (row < 1 || row > 10000 || column > 16384) throw new FormulaValidationError('Hücre sınırı aşıldı');
  return { row, column };
}

// Evaluate only a small, unambiguous arithmetic subset; unsupported formulas are held for review.
export function verifyCachedFormula(sheet: ExcelJS.Worksheet, start: ExcelJS.Cell, tryColumn = 0, conversionColumn = tryColumn + 1, dataStartRow = 3): boolean {
  const visiting = new Set<string>();
  const cache = new Map<string, number>();
  let visited = 0;

  function cellValue(cell: ExcelJS.Cell, parent?: string): number {
    const key = cell.address;
    if (tryColumn && cell.fullAddress.col === tryColumn && cell.fullAddress.row >= dataStartRow &&
      (!conversionColumn || parent !== sheet.getRow(cell.fullAddress.row).getCell(conversionColumn).address)) throw new FormulaValidationError('TL ve EUR bileşenleri karışıyor');
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    if (visiting.has(key) || ++visited > 1000) throw new FormulaValidationError('Döngü veya hesap sınırı');
    const formula = cell.formula;
    if (!formula) {
      if (cell.value === null) return 0;
      if (typeof cell.value !== 'number' || !Number.isFinite(cell.value)) throw new FormulaValidationError('Sayısal olmayan bağımlılık');
      return cell.value;
    }
    visiting.add(key);
    const tokens = tokenize(formula);
    let position = 0;
    const accept = (symbol: string) => {
      if (tokens[position]?.value !== symbol) return false;
      position += 1;
      return true;
    };
    const requireSymbol = (symbol: string) => { if (!accept(symbol)) throw new FormulaValidationError('Geçersiz formül'); };
    const readCell = (reference: string) => {
      const location = address(reference);
      return cellValue(sheet.getCell(location.row, location.column), key);
    };
    function primary(): number {
      if (accept('+')) return primary();
      if (accept('-')) return -primary();
      if (accept('(')) { const value = expression(); requireSymbol(')'); return value; }
      const token = tokens[position++];
      if (!token) throw new FormulaValidationError('Eksik formül');
      if (token.type === 'number') return Number(token.value);
      if (token.type === 'cell') return readCell(token.value);
      if (token.type !== 'sum') throw new FormulaValidationError('Desteklenmeyen işlem');
      requireSymbol('(');
      let total = 0;
      do {
        const first = tokens[position];
        if (first?.type === 'cell' && tokens[position + 1]?.value === ':') {
          position += 2;
          const last = tokens[position++];
          if (!last || last.type !== 'cell') throw new FormulaValidationError('Geçersiz aralık');
          const a = address(first.value);
          const b = address(last.value);
          if (a.row > b.row || a.column > b.column || (b.row - a.row + 1) * (b.column - a.column + 1) > 1000) throw new FormulaValidationError('Geçersiz aralık');
          for (let row = a.row; row <= b.row; row += 1) {
            for (let column = a.column; column <= b.column; column += 1) total += cellValue(sheet.getCell(row, column), key);
          }
        } else total += expression();
      } while (accept(','));
      requireSymbol(')');
      return total;
    }
    function term(): number {
      let value = primary();
      while (tokens[position]?.value === '*' || tokens[position]?.value === '/') {
        const operation = tokens[position++].value;
        const right = primary();
        value = operation === '*' ? value * right : value / right;
      }
      return value;
    }
    function expression(): number {
      let value = term();
      while (tokens[position]?.value === '+' || tokens[position]?.value === '-') {
        const operation = tokens[position++].value;
        const right = term();
        value = operation === '+' ? value + right : value - right;
      }
      return value;
    }
    const result = expression();
    if (position !== tokens.length || !Number.isFinite(result) || typeof cell.result !== 'number' || !Number.isFinite(cell.result) ||
      Math.abs(result - cell.result) > Math.max(1e-8, Math.abs(result) * 1e-9)) throw new FormulaValidationError('Hesap sonucu uyuşmuyor');
    visiting.delete(key);
    cache.set(key, result);
    return result;
  }

  try {
    cellValue(start);
    return true;
  } catch (error) {
    if (error instanceof FormulaValidationError) return false;
    throw error;
  }
}
