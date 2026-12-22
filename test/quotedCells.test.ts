import { parseCellData, parseSheetData, splitCsvRow } from '../src/common/utils/cellUtils';
import { evaluateCellValue } from '../src/common/utils/formula';

describe('splitCsvRow', () => {
  it('splits on commas as it always did when no cell is quoted', () => {
    expect(splitCsvRow('a,b,,c')).toEqual(['a', 'b', '', 'c']);
    expect(splitCsvRow('')).toEqual(['']);
    expect(splitCsvRow('only')).toEqual(['only']);
  });

  it('keeps a quoted cell\'s commas inside it, quotes left on for parseCellData to take off', () => {
    expect(splitCsvRow('x,"a, b",y')).toEqual(['x', '"a, b"', 'y']);
    expect(splitCsvRow('"a,b,c"')).toEqual(['"a,b,c"']);
    expect(splitCsvRow('"a,b",')).toEqual(['"a,b"', '']);
  });

  it('finds the quote after leading tags, and the tags may also sit inside the quotes', () => {
    expect(splitCsvRow('[bg:#fff][writable]"a, b",z')).toEqual(['[bg:#fff][writable]"a, b"', 'z']);
    expect(splitCsvRow('"[bg:#fff]a, b",z')).toEqual(['"[bg:#fff]a, b"', 'z']);
  });

  it('treats \\" inside a quoted cell as a quote, not its end', () => {
    expect(splitCsvRow('"say \\"hi, there\\"",next')).toEqual(['"say \\"hi, there\\""', 'next']);
    expect(splitCsvRow('"ends with a backslash\\\\",next')).toEqual(['"ends with a backslash\\\\"', 'next']);
  });

  it('only opens a quote at the start of a cell: a quote further in is just a character', () => {
    expect(splitCsvRow('12" pipe, 3 m,z')).toEqual(['12" pipe', ' 3 m', 'z']);
    expect(splitCsvRow('a"b,c"d,e')).toEqual(['a"b', 'c"d', 'e']);
  });

  it('treats a quote that never closes as a plain character, so the row still splits', () => {
    expect(splitCsvRow('"open,still split,x')).toEqual(['"open', 'still split', 'x']);
  });

  it('carries on to the next comma after a closing quote', () => {
    expect(splitCsvRow('"a,b"tail,c')).toEqual(['"a,b"tail', 'c']);
  });
});

describe('parseCellData on a quoted cell', () => {
  it('takes the quotes off and keeps the commas', () => {
    expect(parseCellData('"2 logs, 1 plank"').text).toBe('2 logs, 1 plank');
  });

  it('unescapes \\" and \\\\', () => {
    expect(parseCellData('"say \\"hi\\""').text).toBe('say "hi"');
    expect(parseCellData('"a\\\\b"').text).toBe('a\\b');
  });

  it('still reads the tags, whether before the quote or inside it', () => {
    expect(parseCellData('[bg:#fff]"a, b"')).toEqual({ data: { backgroundColor: '#fff' }, text: 'a, b' });
    expect(parseCellData('"[bg:#fff]a, b"')).toEqual({ data: { backgroundColor: '#fff' }, text: 'a, b' });
    expect(parseCellData('[writable][columns 2]"x, y"').data).toMatchObject({ writable: true, columns: 2 });
  });

  it('leaves everything else as it was: a lone quote, quotes inside, text after the closing quote', () => {
    expect(parseCellData('"').text).toBe('"');
    expect(parseCellData('12" pipe').text).toBe('12" pipe');
    expect(parseCellData('"a"b').text).toBe('"a"b');
    expect(parseCellData('say "hi"').text).toBe('say "hi"');
    expect(parseCellData('""').text).toBe('');
  });
});

describe('quoted cells in a sheet', () => {
  const csv = 'Name,Notes,Count\nLumber,"fast, cheap",3\n[bg:#fff]"a, b",x,y';
  const rows = parseSheetData(csv).cellCsv.split('\n').map(splitCsvRow);

  it('keeps every row\'s cells in their columns', () => {
    expect(rows.map(row => row.length)).toEqual([3, 3, 3]);
    expect(rows[1].map(cell => parseCellData(cell).text)).toEqual(['Lumber', 'fast, cheap', '3']);
    expect(rows[2].map(cell => parseCellData(cell).text)).toEqual(['a, b', 'x', 'y']);
  });

  it('lets a formula read the cell after a quoted one in the same row', () => {
    const data = { S: 'a,"x, y",5\n=C1' };
    expect(evaluateCellValue('=C1', data, 'S', 1, 0)).toBe('5');
  });
});
