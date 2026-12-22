import { parseCellData, leadingCellTags, stripCellTags, splitCsvRow } from '../src/common/utils/cellUtils';
import type { CellAction } from '../src/common/types';

const changeGlobal = (params: Record<string, string>): CellAction => ({ name: 'changeGlobal', params: { variable: 'level', ...params } });

describe('the [action:...] cell tag', () => {
  it('reads the action name and every key:value pair after it', () => {
    const { data, text } = parseCellData('[action:changeGlobal variable:currentLevel type:decrease amount:1 min:0]Back');
    expect(data.action).toEqual({ name: 'changeGlobal', params: { variable: 'currentLevel', type: 'decrease', amount: '1', min: '0' } });
    expect(text).toBe('Back');
  });

  it('allows a space after a colon, as in "min: 0"', () => {
    const { data } = parseCellData('[action:changeGlobal variable:currentLevel type:decrease amount:1 min: 0]Back');
    expect(data.action?.params).toEqual({ variable: 'currentLevel', type: 'decrease', amount: '1', min: '0' });
  });

  it('works with no pairs, and alongside the other tags', () => {
    expect(parseCellData('[action:ping]Go').data.action).toEqual({ name: 'ping', params: {} });
    const { data, text } = parseCellData('[bg:#fff][action:changeGlobal variable:x type:set amount:5][columns 2]Reset');
    expect(data).toMatchObject({ backgroundColor: '#fff', columns: 2, action: { name: 'changeGlobal' } });
    expect(text).toBe('Reset');
  });

  it('is stripped from the text like the other tags, and kept when a cell is edited', () => {
    expect(stripCellTags('[action:changeGlobal variable:x type:set amount:5]Reset')).toBe('Reset');
    expect(leadingCellTags('[bg:#fff][action:changeGlobal variable:x type:set amount:5]old')).toBe('[bg:#fff][action:changeGlobal variable:x type:set amount:5]');
  });

  it('does not disturb splitting a row into cells', () => {
    expect(splitCsvRow('[action:changeGlobal variable:x type:increase amount:1]Next,Level 3')).toEqual(['[action:changeGlobal variable:x type:increase amount:1]Next', 'Level 3']);
  });
});