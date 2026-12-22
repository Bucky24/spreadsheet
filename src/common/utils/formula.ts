import { SpreadsheetData } from "../types";
import { parseCellData, parseSheetData, splitCsvRow } from "./cellUtils";
import { logError, logWarning } from '@bucky24/toolbox';

/**
 * Evaluate a formula string
 * @param formula - The formula starting with '='
 * @param data - All spreadsheet data
 * @param currentSheet - The name of the current sheet
 * @param evaluatingCells - Set of cells currently being evaluated (for loop detection)
 * @returns The evaluated result as a string
 */
export function evaluateFormula(
  formula: string,
  data: SpreadsheetData,
  currentSheet: string,
  evaluatingCells: Set<string> = new Set()
): string {
  if (!formula.startsWith('=')) {
    return formula;
  }

  const expression = formula.slice(1); // Remove the '='

  try {
    const tokens = tokenize(expression);
    const parser = new FormulaParser(tokens, data, currentSheet, evaluatingCells);
    const result = parser.parseExpression();

    // Format the result
    if (Number.isInteger(result)) {
      return result.toString();
    }
    // Round to reasonable precision
    return parseFloat(result.toFixed(10)).toString();
  } catch (error) {
    void logError('Formula evaluation error:', error);
    return '#ERROR';
  }
}

/**
 * Evaluate a cell value, handling formulas
 * @param value - The raw cell value
 * @param data - All spreadsheet data
 * @param currentSheet - The name of the current sheet
 * @param row - The row index of this cell
 * @param col - The column index of this cell
 * @returns The evaluated value
 */
export function evaluateCellValue(
  value: string,
  data: SpreadsheetData,
  currentSheet: string,
  row: number,
  col: number
): string {
  if (!value.startsWith('=')) {
    return value;
  }

  // Create the cell key for loop detection
  const cellKey = `${currentSheet}!${col}:${row}`;
  const evaluatingCells = new Set<string>([cellKey]);

  return evaluateFormula(value, data, currentSheet, evaluatingCells);
}

/**
 * Tokenize a formula expression
 */
type Token =
  | { type: 'number'; value: number }
  | { type: 'reference'; value: string }
  | { type: 'operator'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expression.length) {
    const char = expression[i];

    // Skip whitespace
    if (/\s/.test(char)) {
      i++;
      continue;
    }

    // Numbers (including decimals and negative)
    if (/\d/.test(char) || (char === '.' && /\d/.test(expression[i + 1]))) {
      let numStr = '';
      while (i < expression.length && (/\d/.test(expression[i]) || expression[i] === '.')) {
        numStr += expression[i];
        i++;
      }
      tokens.push({ type: 'number', value: parseFloat(numStr) });
      continue;
    }

    // Operators
    if (['+', '-', '*', '/'].includes(char)) {
      // Check if minus is unary (at start or after operator/lparen)
      if (char === '-') {
        const prevToken = tokens[tokens.length - 1];
        if (!prevToken || prevToken.type === 'operator' || prevToken.type === 'lparen') {
          // Unary minus - read the next number or reference
          i++;
          // Skip whitespace
          while (i < expression.length && /\s/.test(expression[i])) i++;

          if (/\d/.test(expression[i]) || expression[i] === '.') {
            let numStr = '-';
            while (i < expression.length && (/\d/.test(expression[i]) || expression[i] === '.')) {
              numStr += expression[i];
              i++;
            }
            tokens.push({ type: 'number', value: parseFloat(numStr) });
            continue;
          }
        }
      }
      tokens.push({ type: 'operator', value: char });
      i++;
      continue;
    }

    // Parentheses
    if (char === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (char === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    // Cell references (including cross-sheet)
    // Can start with letter, quote, or be like "Sheet"!A1 or Sheet!A1 or A1
    if (/[A-Za-z"]/.test(char)) {
      let refStr = '';

      // Handle quoted sheet name
      if (char === '"') {
        refStr += char;
        i++;
        while (i < expression.length && expression[i] !== '"') {
          refStr += expression[i];
          i++;
        }
        if (i < expression.length) {
          refStr += expression[i]; // closing quote
          i++;
        }
      }

      // Continue reading the reference (SheetName!A1 or just A1)
      while (i < expression.length && /[A-Za-z0-9_!]/.test(expression[i])) {
        refStr += expression[i];
        i++;
      }

      tokens.push({ type: 'reference', value: refStr });
      continue;
    }

    // Unknown character, skip
    i++;
  }

  return tokens;
}

/**
 * Simple recursive descent parser for arithmetic expressions
 */
class FormulaParser {
  private tokens: Token[];
  private pos: number;
  private data: SpreadsheetData;
  private currentSheet: string;
  private evaluatingCells: Set<string>;

  constructor(
    tokens: Token[],
    data: SpreadsheetData,
    currentSheet: string,
    evaluatingCells: Set<string>
  ) {
    this.tokens = tokens;
    this.pos = 0;
    this.data = data;
    this.currentSheet = currentSheet;
    this.evaluatingCells = evaluatingCells;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token | undefined {
    return this.tokens[this.pos++];
  }

  private isAddSubOperator(): boolean {
    const token = this.peek();
    return token?.type === 'operator' && (token.value === '+' || token.value === '-');
  }

  private isMulDivOperator(): boolean {
    const token = this.peek();
    return token?.type === 'operator' && (token.value === '*' || token.value === '/');
  }

  // Parse expression with + and - (lowest precedence)
  parseExpression(): number {
    let left = this.parseTerm();

    while (this.isAddSubOperator()) {
      const token = this.consume() as { type: 'operator'; value: string };
      const op = token.value;
      const right = this.parseTerm();
      if (op === '+') {
        left = left + right;
      } else {
        left = left - right;
      }
    }

    return left;
  }

  // Parse term with * and / (higher precedence)
  private parseTerm(): number {
    let left = this.parseFactor();

    while (this.isMulDivOperator()) {
      const token = this.consume() as { type: 'operator'; value: string };
      const op = token.value;
      const right = this.parseFactor();
      if (op === '*') {
        left = left * right;
      } else {
        left = right !== 0 ? left / right : 0; // Avoid division by zero
      }
    }

    return left;
  }

  // Parse factor (numbers, references, parentheses)
  private parseFactor(): number {
    const token = this.peek();

    if (!token) return 0;

    if (token.type === 'number') {
      this.consume();
      return token.value;
    }

    if (token.type === 'reference') {
      this.consume();
      return this.resolveReference(token.value);
    }

    if (token.type === 'lparen') {
      this.consume(); // consume '('
      const result = this.parseExpression();
      if (this.peek()?.type === 'rparen') {
        this.consume(); // consume ')'
      }
      return result;
    }

    // Handle unary minus for references
    if (token.type === 'operator' && token.value === '-') {
      this.consume();
      return -this.parseFactor();
    }

    return 0;
  }

  private resolveReference(refStr: string): number {
    const ref = parseFullReference(refStr);
    if (!ref) return 0;

    const targetSheet = ref.sheet || this.currentSheet;
    const cellKey = `${targetSheet}!${ref.col}:${ref.row}`;

    // Check for circular reference
    if (this.evaluatingCells.has(cellKey)) {
      void logWarning(`Circular reference detected: ${cellKey}`);
      return 0;
    }

    // Get raw cell value
    const rawValue = getCellValue(this.data, this.currentSheet, ref.sheet, ref.row, ref.col);

    // If the referenced cell is also a formula, evaluate it recursively
    if (rawValue.startsWith('=')) {
      const result = evaluateFormula(
        rawValue,
        this.data,
        targetSheet,
        this.evaluatingCells
      );
      const num = parseFloat(result);
      return isNaN(num) ? 0 : num;
    }

    // Try to parse as number
    const num = parseFloat(rawValue);
    return isNaN(num) ? 0 : num;
  }
}

/**
 * Parse a full reference which may include a sheet name
 * Formats: A1, SheetName!A1, "Sheet Name"!A1
 */
function parseFullReference(ref: string): { sheet: string | null; row: number; col: number } | null {
  // Check for sheet reference with quotes: "Sheet Name"!A1
  const quotedMatch = ref.match(/^"([^"]+)"!([A-Z]+\d+)$/i);
  if (quotedMatch) {
    const cellRef = parseCellReference(quotedMatch[2]);
    if (!cellRef) return null;
    return { sheet: quotedMatch[1], ...cellRef };
  }

  // Check for sheet reference without quotes: SheetName!A1
  const unquotedMatch = ref.match(/^([^!"]+)!([A-Z]+\d+)$/i);
  if (unquotedMatch) {
    const cellRef = parseCellReference(unquotedMatch[2]);
    if (!cellRef) return null;
    return { sheet: unquotedMatch[1], ...cellRef };
  }

  // Just a cell reference: A1
  const cellRef = parseCellReference(ref);
  if (!cellRef) return null;
  return { sheet: null, ...cellRef };
}

/**
 * Get a cell value from spreadsheet data
 */
function getCellValue(
  data: SpreadsheetData,
  currentSheet: string,
  sheet: string | null,
  row: number,
  col: number
): string {
  const targetSheet = sheet || currentSheet;
  const sheetData = data[targetSheet];
  if (!sheetData) return '';

  const rows = parseSheetData(sheetData).cellCsv.split('\n');
  if (row < 0 || row >= rows.length) return '';

  const cells = splitCsvRow(rows[row]);
  if (col < 0 || col >= cells.length) return '';

  return parseCellData(cells[col] || '').text;
}

/**
 * Parse a cell reference like "A1" or "AA123" into row and column indices
 */
function parseCellReference(ref: string): { row: number; col: number } | null {
  const match = ref.match(/^([A-Z]+)(\d+)$/i);
  if (!match) return null;

  const col = parseColumnLabel(match[1].toUpperCase());
  const row = parseInt(match[2], 10) - 1; // Convert to 0-based

  return { row, col };
}

/**
 * Parse a column label (A, B, ..., Z, AA, AB, etc.) to a 0-based index
 */
function parseColumnLabel(label: string): number {
  let result = 0;
  for (let i = 0; i < label.length; i++) {
    result = result * 26 + (label.charCodeAt(i) - 64);
  }
  return result - 1;
}