import { evaluateFormula, evaluateCellValue } from '../src/common/utils/formula';
import { factory, SystemLoggerType, NoopSystemLogger } from '@bucky24/toolbox';

beforeEach(() => {
  factory.clear(SystemLoggerType);
  factory.register(SystemLoggerType, new NoopSystemLogger());
});

describe('Formula Parser', () => {
  describe('Basic Arithmetic', () => {
    const emptyData = {};

    it('should evaluate simple addition', () => {
      expect(evaluateFormula('=1+2', emptyData, 'Sheet1')).toBe('3');
    });

    it('should evaluate simple subtraction', () => {
      expect(evaluateFormula('=5-3', emptyData, 'Sheet1')).toBe('2');
    });

    it('should evaluate simple multiplication', () => {
      expect(evaluateFormula('=4*3', emptyData, 'Sheet1')).toBe('12');
    });

    it('should evaluate simple division', () => {
      expect(evaluateFormula('=10/2', emptyData, 'Sheet1')).toBe('5');
    });

    it('should handle division by zero', () => {
      expect(evaluateFormula('=10/0', emptyData, 'Sheet1')).toBe('0');
    });

    it('should respect operator precedence (multiplication before addition)', () => {
      expect(evaluateFormula('=2+3*4', emptyData, 'Sheet1')).toBe('14');
    });

    it('should respect operator precedence (division before subtraction)', () => {
      expect(evaluateFormula('=10-6/2', emptyData, 'Sheet1')).toBe('7');
    });

    it('should handle parentheses', () => {
      expect(evaluateFormula('=(2+3)*4', emptyData, 'Sheet1')).toBe('20');
    });

    it('should handle nested parentheses', () => {
      expect(evaluateFormula('=((2+3)*4)+1', emptyData, 'Sheet1')).toBe('21');
    });

    it('should handle negative numbers', () => {
      expect(evaluateFormula('=-5+3', emptyData, 'Sheet1')).toBe('-2');
    });

    it('should handle decimal numbers', () => {
      expect(evaluateFormula('=1.5+2.5', emptyData, 'Sheet1')).toBe('4');
    });

    it('should handle complex expressions', () => {
      expect(evaluateFormula('=(10+5)*2/3-1', emptyData, 'Sheet1')).toBe('9');
    });

    it('should handle whitespace in expressions', () => {
      expect(evaluateFormula('= 1 + 2 * 3 ', emptyData, 'Sheet1')).toBe('7');
    });
  });

  describe('Cell References', () => {
    it('should resolve simple cell reference', () => {
      const data = {
        'Sheet1': '10,20,30\n40,50,60',
      };
      // A1 = 10
      expect(evaluateFormula('=A1', data, 'Sheet1')).toBe('10');
    });

    it('should resolve cell reference in different column', () => {
      const data = {
        'Sheet1': '10,20,30\n40,50,60',
      };
      // B1 = 20
      expect(evaluateFormula('=B1', data, 'Sheet1')).toBe('20');
    });

    it('should resolve cell reference in different row', () => {
      const data = {
        'Sheet1': '10,20,30\n40,50,60',
      };
      // A2 = 40
      expect(evaluateFormula('=A2', data, 'Sheet1')).toBe('40');
    });

    it('should handle cell reference with arithmetic', () => {
      const data = {
        'Sheet1': '10,20,30\n40,50,60',
      };
      // A1 + B1 = 10 + 20 = 30
      expect(evaluateFormula('=A1+B1', data, 'Sheet1')).toBe('30');
    });

    it('should return 0 for empty cell reference', () => {
      const data = {
        'Sheet1': '10,20',
      };
      // C1 doesn't exist
      expect(evaluateFormula('=C1+5', data, 'Sheet1')).toBe('5');
    });

    it('should return 0 for non-numeric cell value', () => {
      const data = {
        'Sheet1': 'hello,20',
      };
      // A1 = "hello" which can't be parsed as number
      expect(evaluateFormula('=A1+5', data, 'Sheet1')).toBe('5');
    });

    it('should handle double-letter column references', () => {
      const data = {
        'Sheet1': Array(27).fill('0').join(',') + '100', // AA1 = 100 (27th column, 0-indexed 26)
      };
      expect(evaluateFormula('=AA1', data, 'Sheet1')).toBe('100');
    });
  });

  describe('Cross-Sheet References', () => {
    it('should resolve cross-sheet reference without quotes', () => {
      const data = {
        'Sheet1': '10,20',
        'Sheet2': '100,200',
      };
      expect(evaluateFormula('=Sheet2!A1', data, 'Sheet1')).toBe('100');
    });

    it('should resolve cross-sheet reference with quotes', () => {
      const data = {
        'Sheet1': '10,20',
        'My Sheet': '100,200',
      };
      expect(evaluateFormula('="My Sheet"!A1', data, 'Sheet1')).toBe('100');
    });

    it('should handle cross-sheet reference in arithmetic', () => {
      const data = {
        'Sheet1': '10,20',
        'Sheet2': '100,200',
      };
      expect(evaluateFormula('=A1+Sheet2!A1', data, 'Sheet1')).toBe('110');
    });

    it('should return 0 for non-existent sheet', () => {
      const data = {
        'Sheet1': '10,20',
      };
      expect(evaluateFormula('=NonExistent!A1+5', data, 'Sheet1')).toBe('5');
    });
  });

  describe('Recursive Formula Evaluation', () => {
    it('should evaluate formula that references another formula', () => {
      const data = {
        'Sheet1': '=5+5,=A1*2', // A1=10, B1=A1*2=20
      };
      expect(evaluateFormula('=B1', data, 'Sheet1')).toBe('20');
    });

    it('should handle chain of formula references', () => {
      const data = {
        'Sheet1': '5,=A1+5,=B1+5', // A1=5, B1=10, C1=15
      };
      expect(evaluateFormula('=C1', data, 'Sheet1')).toBe('15');
    });

    it('should handle cross-sheet formula references', () => {
      const data = {
        'Sheet1': '10,=Sheet2!A1+A1', // A1=10, B1=100+10=110
        'Sheet2': '=50*2', // A1=100
      };
      expect(evaluateFormula('=B1', data, 'Sheet1')).toBe('110');
    });
  });

  describe('Circular Reference Detection', () => {
    it('should return 0 for direct self-reference', () => {
      // This tests evaluateCellValue which includes the cell's own position
      const data = {
        'Sheet1': '=A1+1',
      };
      // A1 references itself - should detect and return 0
      const result = evaluateCellValue('=A1+1', data, 'Sheet1', 0, 0);
      expect(result).toBe('1'); // 0 (circular ref returns 0) + 1 = 1
    });

    it('should return 0 for indirect circular reference', () => {
      const data = {
        'Sheet1': '=B1,=A1', // A1 refs B1, B1 refs A1
      };
      // Start evaluating from A1's perspective
      const result = evaluateCellValue('=B1', data, 'Sheet1', 0, 0);
      // B1 tries to reference A1, but A1 is already being evaluated
      expect(result).toBe('0');
    });
  });

  describe('evaluateCellValue function', () => {
    it('should return raw value if not a formula', () => {
      const data = { 'Sheet1': 'hello' };
      expect(evaluateCellValue('hello', data, 'Sheet1', 0, 0)).toBe('hello');
    });

    it('should evaluate formula starting with =', () => {
      const data = { 'Sheet1': '=1+1' };
      expect(evaluateCellValue('=1+1', data, 'Sheet1', 0, 0)).toBe('2');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty formula', () => {
      expect(evaluateFormula('=', {}, 'Sheet1')).toBe('0');
    });

    it('should handle formula with only whitespace', () => {
      expect(evaluateFormula('=   ', {}, 'Sheet1')).toBe('0');
    });

    it('should handle non-formula strings', () => {
      expect(evaluateFormula('hello', {}, 'Sheet1')).toBe('hello');
    });

    it('should preserve decimal precision', () => {
      expect(evaluateFormula('=1/3', {}, 'Sheet1')).toBe('0.3333333333');
    });

    it('should handle multiple operations of same precedence left-to-right', () => {
      expect(evaluateFormula('=10-3-2', {}, 'Sheet1')).toBe('5');
      expect(evaluateFormula('=24/4/2', {}, 'Sheet1')).toBe('3');
    });
  });
});
