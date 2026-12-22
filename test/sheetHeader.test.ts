import {
  parseCellData,
  parseSheetData,
  stripCellTags,
  isCellReadonly,
  getColumnWidthMultiplier,
  buildSheetHeaderBlock,
  leadingCellTags,
  withSheetHeader,
} from '../src/common/utils/cellUtils';

describe('[truncate] cell tag', () => {
  it('is parsed, stripped from the text, and removed by stripCellTags', () => {
    expect(parseCellData('[truncate][bg:#fff]long name')).toEqual({ data: { backgroundColor: '#fff', truncate: true }, text: 'long name' });
    expect(parseCellData('plain').data.truncate).toBeUndefined();
    expect(stripCellTags('[writable][truncate]x')).toBe('x');
  });

  it('is kept, with the other leading tags, by leadingCellTags', () => {
    expect(leadingCellTags('[writable][truncate][bg:#fff]text[bg:#000]')).toBe('[writable][truncate][bg:#fff]');
    expect(leadingCellTags('text')).toBe('');
  });
});

describe('[writable] cell tag', () => {
  it('is parsed anywhere among the leading tags and stripped from the text', () => {
    expect(parseCellData('[writable][bg:#fff]hello')).toEqual({ data: { backgroundColor: '#fff', writable: true }, text: 'hello' });
    expect(parseCellData('[bg:#fff][writable]hello').data.writable).toBe(true);
  });

  it('tolerates a closing [/writable] and leaves other cells unmarked', () => {
    expect(parseCellData('[writable]hello[/writable]')).toEqual({ data: { writable: true }, text: 'hello' });
    expect(parseCellData('hello').data.writable).toBeUndefined();
  });

  it('is removed by stripCellTags along with the style tags', () => {
    expect(stripCellTags('[writable][bg:#fff][fg:#000][options:A|B]x[/writable]')).toBe('x');
  });
});

describe('sheet header readonly and columnWidths', () => {
  const header = (json: unknown) => parseSheetData(`[header]\n${JSON.stringify(json)}\n[/header]\nA,B`).header;

  it('reads a boolean readonly flag and a numeric width array, keeping other keys', () => {
    expect(header({ readonly: true, columnWidths: [1, 2.5], other: 'kept' })).toMatchObject({ readonly: true, columnWidths: [1, 2.5], other: 'kept' });
  });

  it('drops a non-boolean readonly and turns invalid widths into the default 1', () => {
    expect(header({ readonly: 'yes' }).readonly).toBeUndefined();
    expect(header({ columnWidths: [2, 'x', -1, 0, null] }).columnWidths).toEqual([2, 1, 1, 1, 1]);
    expect(header({ columnWidths: 'wide' }).columnWidths).toBeUndefined();
  });

  it('ignores a broken header block without losing the cells', () => {
    const parsed = parseSheetData('[header]\n{broken\n[/header]\nA,B');
    expect(parsed.header).toEqual({});
    expect(parsed.cellCsv).toBe('A,B');
  });

  it('treats a cell as readonly only on a readonly sheet and only without [writable]', () => {
    expect(isCellReadonly({ readonly: true }, 'x')).toBe(true);
    expect(isCellReadonly({ readonly: true }, '[writable]x')).toBe(false);
    expect(isCellReadonly({}, 'x')).toBe(false);
    expect(isCellReadonly({ readonly: false }, 'x')).toBe(false);
  });

  it('defaults a column width to 1 when missing or invalid', () => {
    expect(getColumnWidthMultiplier({ columnWidths: [1, 2] }, 1)).toBe(2);
    expect(getColumnWidthMultiplier({ columnWidths: [1, 2] }, 5)).toBe(1);
    expect(getColumnWidthMultiplier({}, 0)).toBe(1);
  });

  it('builds a header block only when there is something to say, and round-trips through parseSheetData', () => {
    expect(buildSheetHeaderBlock({})).toBe('');
    expect(buildSheetHeaderBlock({ readonly: false, columnWidths: [] })).toBe('');
    const csv = withSheetHeader('A,B', { readonly: true, columnWidths: [1, 3] });
    expect(parseSheetData(csv)).toMatchObject({ header: { readonly: true, columnWidths: [1, 3] }, cellCsv: 'A,B' });
  });
});