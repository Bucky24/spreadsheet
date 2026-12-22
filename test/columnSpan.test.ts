import {
  getCoveredColumns, 
  leadingCellTags,
  parseCellData,
  stripCellTags,
} from '../src/common/utils/cellUtils';

describe('the [id:name] cell tag', () => {
  it('reads the name, is stripped from the text, and is kept when a cell is edited', () => {
    expect(parseCellData('[writable][id:newPlayer]12')).toEqual({ data: { writable: true, id: 'newPlayer' }, text: '12' });
    expect(stripCellTags('[writable][id:newPlayer][fg:hidden]12')).toBe('12');
    expect(leadingCellTags('[writable][id:newPlayer][fg:hidden]12')).toBe('[writable][id:newPlayer][fg:hidden]');
  });
});

describe('the [columns N] cell tag', () => {
  it('reads the span and leaves the text', () => {
    expect(parseCellData('[columns 3][bg:#fff]Title')).toEqual({ data: { columns: 3, backgroundColor: '#fff' }, text: 'Title' });
  });

  it('treats a span of 0 as 1, and ignores a tag that is not a whole number', () => {
    expect(parseCellData('[columns 0]x').data.columns).toBe(1);
    expect(parseCellData('[columns x]x').data.columns).toBeUndefined();
  });

  it('is stripped like the other cell tags, and kept when a cell is edited', () => {
    expect(stripCellTags('[columns 2][writable]Name')).toBe('Name');
    expect(leadingCellTags('[columns 2][fg:#000]Old text')).toBe('[columns 2][fg:#000]');
  });

  describe('getCoveredColumns', () => {
    it('covers the cells after the spanning one', () => {
      expect([...getCoveredColumns(['a', '[columns 3]b', '', '', 'e'])]).toEqual([2, 3]);
    });

    it('lets a covered cell\'s own tag mean nothing', () => {
      expect([...getCoveredColumns(['[columns 2]a', '[columns 3]b', '', 'd'])]).toEqual([1]);
    });

    it('covers nothing for a span of 1 or a row with no tags', () => {
      expect(getCoveredColumns(['[columns 1]a', 'b']).size).toBe(0);
      expect(getCoveredColumns([]).size).toBe(0);
    });

    it('still covers columns past the end of the row\'s own cells', () => {
      expect([...getCoveredColumns(['x', '[columns 3]y'])]).toEqual([2, 3]);
    });
  });
});
