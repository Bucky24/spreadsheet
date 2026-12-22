import { useState, useEffect, useMemo, useRef } from 'react';
import ContextMenu, { ContextMenuAction } from './ContextMenu';
import CellCommentIcon from './CellCommentIcon';
import { DropdownOption, SearchableDropdown } from '@bucky24/toolbox/client';
import { evaluateCellValue } from '../../common/utils/formula';
import {
  parseCellData,
  splitSheetPrefix,
  parseSheetData,
  updateSheetRowGroups,
  isCellReadonly as isCellReadonlyInHeader,
  getColumnWidthMultiplier,
  getCoveredColumns,
  leadingCellTags,
  splitCsvRow,
} from '../../common/utils/cellUtils';
import { CellAction, CellData, SpreadsheetData, Script, SpreadsheetTrigger } from '../../common/types';
import { loadSheetSettings, saveCollapsedGroup } from '../utils/settings';

import './Spreadsheet.css';

interface SpreadsheetProps {
  pages: Record<string, string>;
  scripts?: Script[];
  readonlyPages?: string[];
  activePage: string;
  selectAllOnClick?: boolean;
  getDropdownOptions?: (columnIndex: number, rowIndex: number) => (string | number | DropdownOption)[] | null;
  // Runs an [action:...] button's action, with the page the button is on; without it the buttons are drawn but do nothing.
  // setCell writes into the cell tagged [id:<target>], as if the player had typed it.
  onAction?: (action: CellAction, page: string, setCell: (target: string, value: string) => void) => void;
  // Called with every page's current text (edits included) whenever the sheet's data changes, e.g. so a host can read it live.
  onPagesChange?: (pages: SpreadsheetData) => void;
  variables: Record<string, string>;
}

function parseCsv(csv: string): string[][] {
  return csv.split('\n').map(splitCsvRow);
}

function getColumnLabel(index: number): string {
  let label = '';
  let num = index;
  while (num >= 0) {
    label = String.fromCharCode(65 + (num % 26)) + label;
    num = Math.floor(num / 26) - 1;
  }
  return label;
}

function getCellCoordinate(rowIndex: number, columnIndex: number): string {
  const columnLabel = getColumnLabel(columnIndex);
  const rowLabel = rowIndex + 1; // Rows are 1-indexed in spreadsheet notation
  return `${columnLabel}${rowLabel}`;
}

interface ContextMenuState {
  x: number;
  y: number;
  actions: ContextMenuAction[];
}

const EMPTY_SCRIPTS: Script[] = [];

function Spreadsheet({
  pages,
  scripts = EMPTY_SCRIPTS,
  readonlyPages = [],
  activePage,
  getDropdownOptions,
  onAction,
  onPagesChange,
  selectAllOnClick,
  variables,
}: SpreadsheetProps) {
  const [sheetSettings, setSheetSettings] = useState(loadSheetSettings);
  const [spreadsheetData, setSpreadsheetData] = useState<SpreadsheetData>(pages);
  const loadedPagesRef = useRef<SpreadsheetData | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  // The sticky `top` of each frozen body row, by row index: the header's height plus the heights of the frozen rows above it.
  const [frozenTops, setFrozenTops] = useState<number[]>([]);
  const scrollPositions = useRef<Record<string, { scrollTop: number; scrollLeft: number }>>({});
  const spreadsheetRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);

  // Parent rerenders recreate script wrappers. Only new page data should run LOAD and replace local edits.
  useEffect(() => {
    if (loadedPagesRef.current === pages) return;
    if (Object.keys(pages).length > 0) {
      loadedPagesRef.current = pages;
      const loadScripts = scripts.filter(script => script.trigger === SpreadsheetTrigger.LOAD);

      let updatedData = {...pages};
      for (const script of loadScripts) {
        updatedData = script.run(updatedData) as SpreadsheetData;
      }

      setSpreadsheetData(updatedData);
    }
  }, [pages, scripts]);

  // The latest callback is read through a ref so a host passing a new function each render doesn't re-fire this.
  const onPagesChangeRef = useRef(onPagesChange);
  onPagesChangeRef.current = onPagesChange;
  useEffect(() => {
    onPagesChangeRef.current?.(spreadsheetData);
  }, [spreadsheetData]);

  // Memoize parsed CSV to avoid re-parsing on every render
  const { rows, sheetData, header } = useMemo(() => {
    const csv = spreadsheetData[activePage] || '';
    const { sheetData: parsedSheetData, cellCsv, header } = parseSheetData(csv);
    return { rows: parseCsv(cellCsv), sheetData: parsedSheetData, header };
  }, [spreadsheetData, activePage]);

  // Leading body rows pinned under the column letters while scrolling — set by the sheet's own
  // [header] (frozenrows:). A frozen row is also never deletable, and nothing is inserted above it.
  const frozenBodyRows = header.frozenRows ?? 0;

  const collapsedGroups = sheetSettings.sheets?.[activePage]?.collapsedGroups;
  const rowGroups = header.rowGroups ?? [];
  // A group is collapsed if the player stored a preference saying so; with no stored preference it
  // follows the template's default (an accordion declared "collapsed" starts that way).
  const isGroupCollapsed = (group: { id: string; collapsed?: boolean }) => collapsedGroups?.[group.id] ?? group.collapsed === true;
  const hiddenRows = useMemo(() => {
    const hidden = new Set<number>();
    for (const group of header.rowGroups ?? []) {
      if (!(collapsedGroups?.[group.id] ?? group.collapsed === true)) continue;
      for (let row = group.headerRow; row < group.endRow; row++) hidden.add(row);
    }
    return hidden;
  }, [header, collapsedGroups]);

  const toggleGroup = (id: string) => {
    const group = rowGroups.find(candidate => candidate.id === id);
    const collapsed = !(group ? isGroupCollapsed(group) : collapsedGroups?.[id] === true);
    saveCollapsedGroup(activePage, id, collapsed);
    setSheetSettings(previous => ({
      ...previous,
      sheets: {
        ...previous.sheets,
        [activePage]: {
          ...previous.sheets?.[activePage],
          collapsedGroups: { ...previous.sheets?.[activePage]?.collapsedGroups, [id]: collapsed },
        },
      },
    }));
  };

  // Determine the maximum number of columns
  const maxColumns = Math.max(...rows.map(row => row.length), 0);

  // Ensure we have at least 26 columns (A-Z) for display
  const displayColumns = Math.max(maxColumns, 26);

  // Ensure we have at least 20 rows for display
  const displayRows = Math.max(rows.length, 20);

  // A page is fully readonly when the caller forces it (readonlyPages — e.g. the admin viewer) or
  // when the sheet's own [header] makes it readonly and no cell opts back in with [writable].
  const hasWritableCells = useMemo(() => rows.some(row => row.some(cell => cell.includes('[writable]'))), [rows]);
  const isPageReadonly = readonlyPages.includes(activePage) || (header.readonly === true && !hasWritableCells);

  // Whether a cell is read-only is decided by the sheet itself (see cellStyles.ts's
  // isCellReadonly). A row past the end of the data (the blank row the Enter key appends) takes
  // the last row's tags, so continuing to type below a writable blank row stays possible.
  const isCellReadonly = (rowIndex: number, cellIndex: number): boolean => {
    if (isPageReadonly) return true;
    const sourceRow = rowIndex < rows.length ? rows[rowIndex] : rows[rows.length - 1];
    return isCellReadonlyInHeader(header, sourceRow?.[cellIndex] ?? '');
  };

  // Whether a [columns N] cell before this one in its row spans over it, so it isn't drawn or focusable.
  const isCellCovered = (rowIndex: number, cellIndex: number): boolean => getCoveredColumns(rows[rowIndex] ?? []).has(cellIndex);

  // Column width style from the sheet's [header] columnWidths (1, the default, needs no style)
  const getColumnStyle = (columnIndex: number): React.CSSProperties | undefined => {
    const multiplier = getColumnWidthMultiplier(header, columnIndex);
    if (multiplier === 1) return undefined;
    const minWidth = Math.round(80 * multiplier);
    const maxWidth = Math.round(100 * multiplier);
    return { minWidth: `${minWidth}px`, maxWidth: `${maxWidth}px` };
  };

  // A blank row for insertion: empty cells, except that any column the source row marks
  // [writable] stays writable, so a row added to a readonly sheet can actually be typed into.
  const makeBlankRowLike = (source: string[] | undefined): string[] =>
    Array.from({ length: displayColumns }, (_, column) => (source?.[column]?.includes('[writable]') ? '[writable]' : ''));

  // Measure the header and the frozen rows so each frozen row sticks just below the ones above it
  // (otherwise they'd all stick at the same spot and cover each other).
  useEffect(() => {
    const head = theadRef.current;
    if (!head) return;
    const frozenRows = () => Array.from({ length: frozenBodyRows }, (_, i) => document.getElementById(`row-${i}`));
    const measure = () => {
      let top = head.offsetHeight;
      const tops = frozenRows().map(row => {
        const current = top;
        top += row?.offsetHeight ?? 0;
        return current;
      });
      setFrozenTops(previous => (previous.length === tops.length && previous.every((t, i) => t === tops[i]) ? previous : tops));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    frozenRows().forEach(row => row && observer.observe(row));
    measure();
    return () => observer.disconnect();
  }, [frozenBodyRows, spreadsheetData, activePage]);

  // Close context menu on click outside
  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Save and restore scroll position when switching tabs
  useEffect(() => {
    const spreadsheetElement = spreadsheetRef.current;
    if (!spreadsheetElement) return;

    // Check if this page has been visited before
    const hasVisitedBefore = scrollPositions.current[activePage] !== undefined;

    if (hasVisitedBefore) {
      // Restore previous scroll position
      const savedPosition = scrollPositions.current[activePage];
      spreadsheetElement.scrollTop = savedPosition.scrollTop;
      spreadsheetElement.scrollLeft = savedPosition.scrollLeft;
    } else {
      // First visit - scroll to top
      spreadsheetElement.scrollTop = 0;
      spreadsheetElement.scrollLeft = 0;
      // Mark as visited
      scrollPositions.current[activePage] = { scrollTop: 0, scrollLeft: 0 };
    }

    // Save scroll position when it changes
    const handleScroll = () => {
      scrollPositions.current[activePage] = {
        scrollTop: spreadsheetElement.scrollTop,
        scrollLeft: spreadsheetElement.scrollLeft,
      };
    };

    spreadsheetElement.addEventListener('scroll', handleScroll);
    return () => spreadsheetElement.removeEventListener('scroll', handleScroll);
  }, [activePage]);

  // Handle right-click on row number
  const handleRowContextMenu = (e: React.MouseEvent, rowIndex: number) => {
    e.preventDefault();

    // Don't show context menu on readonly pages
    if (isPageReadonly) {
      return;
    }

    const isFrozen = rowIndex < frozenBodyRows;
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      actions: [
        ...(isFrozen ? [] : [{ label: 'Insert Row Above', onClick: () => addRowAbove(rowIndex) }]),
        { label: 'Insert Row Below', onClick: () => addRowBelow(rowIndex) },
        ...(isFrozen ? [] : [{ label: 'Delete Row', onClick: () => removeRow(rowIndex), className: 'danger' }]),
      ],
    });
  };

  // Add row above
  const addRowAbove = (rowIndex: number) => {
    const { prefix, body } = splitSheetPrefix(spreadsheetData[activePage] || '');
    const currentRows = parseCsv(body);
    const newRow = makeBlankRowLike(currentRows[rowIndex]);
    const newRows = [
      ...currentRows.slice(0, rowIndex),
      newRow,
      ...currentRows.slice(rowIndex),
    ];
    const newCsv = updateSheetRowGroups(prefix, rowIndex, 1) + newRows.map(row => row.join(',')).join('\n');
    setSpreadsheetData({
      ...spreadsheetData,
      [activePage]: newCsv,
    });
    setContextMenu(null);
  };

  // Add row below
  const addRowBelow = (rowIndex: number) => {
    const { prefix, body } = splitSheetPrefix(spreadsheetData[activePage] || '');
    const currentRows = parseCsv(body);
    const newRow = makeBlankRowLike(currentRows[rowIndex]);
    const newRows = [
      ...currentRows.slice(0, rowIndex + 1),
      newRow,
      ...currentRows.slice(rowIndex + 1),
    ];
    const newCsv = updateSheetRowGroups(prefix, rowIndex + 1, 1) + newRows.map(row => row.join(',')).join('\n');
    setSpreadsheetData({
      ...spreadsheetData,
      [activePage]: newCsv,
    });
    setContextMenu(null);
  };

  // Remove row
  const removeRow = (rowIndex: number) => {
    const { prefix, body } = splitSheetPrefix(spreadsheetData[activePage] || '');
    const currentRows = parseCsv(body);
    if (rowIndex < frozenBodyRows) return; // Frozen rows are fixed
    if (currentRows.length <= 1) return; // Don't remove the last row
    const newRows = [
      ...currentRows.slice(0, rowIndex),
      ...currentRows.slice(rowIndex + 1),
    ];
    const newCsv = updateSheetRowGroups(prefix, rowIndex, -1) + newRows.map(row => row.join(',')).join('\n');
    const previousData = spreadsheetData;
    let updatedData = { ...spreadsheetData, [activePage]: newCsv };

    const changeScripts = scripts.filter(script => script.trigger === SpreadsheetTrigger.CHANGE);
    for (const script of changeScripts) {
      const result = script.run(previousData, updatedData, activePage);
      if (result instanceof Promise) {
        result.then(accepted => {
          if (!accepted) setSpreadsheetData(previousData);
        });
      } else {
        updatedData = result;
      }
    }

    setSpreadsheetData(updatedData);
    setContextMenu(null);
  };

  // Handle cell blur (update cell value and run change scripts)
  const handleCellBlur = (e: React.FocusEvent<HTMLDivElement>, rowIndex: number, cellIndex: number, rawValue: string, shownText: string) => {
    const newText = e.currentTarget.textContent || '';
    // Focusing a cell and leaving it untouched is not an edit, so no change script runs.
    if (newText === shownText) return;
    // Re-attach any leading style tags from the original cell value
    const stylePrefix = leadingCellTags(rawValue);
    const value = stylePrefix + newText;
    const { prefix, body } = splitSheetPrefix(spreadsheetData[activePage] || '');
    const newRows = [...parseCsv(body)];

    // Ensure row exists
    if (!newRows[rowIndex]) {
      newRows[rowIndex] = Array(displayColumns).fill('');
    }

    // Ensure cell exists in row
    while (newRows[rowIndex].length <= cellIndex) {
      newRows[rowIndex].push('');
    }

    newRows[rowIndex][cellIndex] = value;

    const newCsv = prefix + newRows.map(row => row.join(',')).join('\n');
    let updatedData = {
      ...spreadsheetData,
      [activePage]: newCsv,
    };

    // Execute CHANGE trigger scripts.
    // Sync scripts return SpreadsheetData and can modify the data.
    // Async scripts return Promise<boolean>: if it resolves false the change is reverted.
    const previousData = spreadsheetData;
    const changeScripts = scripts.filter(script => script.trigger === SpreadsheetTrigger.CHANGE);
    for (const script of changeScripts) {
      const result = script.run(previousData, updatedData, activePage);
      if (result instanceof Promise) {
        // Apply optimistically; revert if the promise resolves false
        result.then(accepted => {
          if (!accepted) setSpreadsheetData(previousData);
        });
      } else {
        updatedData = result;
      }
    }

    setSpreadsheetData(updatedData);
  };

  // Handle dropdown selection change
  const handleDropdownChange = (value: string, rowIndex: number, cellIndex: number) => {
    const { prefix, body } = splitSheetPrefix(spreadsheetData[activePage] || '');
    const newRows = [...parseCsv(body)];

    // Ensure row exists
    if (!newRows[rowIndex]) {
      newRows[rowIndex] = Array(displayColumns).fill('');
    }

    // Ensure cell exists in row
    while (newRows[rowIndex].length <= cellIndex) {
      newRows[rowIndex].push('');
    }

    const existingCell = newRows[rowIndex][cellIndex] ?? '';
    const optionTag = existingCell.match(/\[options:[^\]]*\]/)?.[0] ?? '';
    const keptTags = leadingCellTags(existingCell);
    // A [truncate] written after the option list isn't one of the leading tags, but has to survive too
    const truncateTag = existingCell.includes('[truncate]') && !keptTags.includes('[truncate]') ? '[truncate]' : '';
    newRows[rowIndex][cellIndex] = keptTags + truncateTag + optionTag + value;

    const newCsv = prefix + newRows.map(row => row.join(',')).join('\n');
    let updatedData = {
      ...spreadsheetData,
      [activePage]: newCsv,
    };

    // Execute CHANGE trigger scripts (same logic as handleCellBlur)
    const previousData = spreadsheetData;
    const changeScripts = scripts.filter(script => script.trigger === SpreadsheetTrigger.CHANGE);
    for (const script of changeScripts) {
      const result = script.run(previousData, updatedData, activePage);
      if (result instanceof Promise) {
        result.then(accepted => {
          if (!accepted) setSpreadsheetData(previousData);
        });
      } else {
        updatedData = result;
      }
    }

    setSpreadsheetData(updatedData);
  };

  // An action may write long after its button was clicked (e.g. once a dialog closes), so it goes
  // through a ref to the sheet as it is now. The button's own row is searched for the target first.
  const setCellByIdRef = useRef<(page: string, fromRow: number, target: string, value: string) => void>(() => {});
  setCellByIdRef.current = (page, fromRow, target, value) => {
    if (page !== activePage) return;
    const columnIn = (row: string[] | undefined) => row?.findIndex(cell => parseCellData(cell).data.id === target) ?? -1;
    const rowIndex = columnIn(rows[fromRow]) >= 0 ? fromRow : rows.findIndex(row => columnIn(row) >= 0);
    if (rowIndex >= 0) handleDropdownChange(value, rowIndex, columnIn(rows[rowIndex]));
  };

  // Handle keyboard navigation
  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, rowIndex: number, cellIndex: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // Find next editable cell in same column (skip readonly rows)
      let nextRow = rowIndex + 1;
      while (nextRow < displayRows && (hiddenRows.has(nextRow) || isCellCovered(nextRow, cellIndex) || isCellReadonly(nextRow, cellIndex))) {
        nextRow++;
      }
      if (nextRow >= displayRows) {
        e.currentTarget.blur();
        return;
      }

      // If we're at or past the last row with data, add a new row
      const { prefix, body } = splitSheetPrefix(spreadsheetData[activePage] || '');
      const currentRows = parseCsv(body);
      if (nextRow >= currentRows.length) {
        const newRows = [...currentRows, makeBlankRowLike(currentRows[currentRows.length - 1])];
        const newCsv = prefix + newRows.map(row => row.join(',')).join('\n');
        setSpreadsheetData({
          ...spreadsheetData,
          [activePage]: newCsv,
        });
      }

      setTimeout(() => {
        const nextCell = document.getElementById(`cell-${nextRow}-${cellIndex}`);
        if (nextCell) nextCell.focus();
      }, 0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      // Find next editable cell in same row, then wrap to next rows
      let r = rowIndex;
      let c = cellIndex + 1;
      while (r < displayRows) {
        while (c < displayColumns) {
          if (!hiddenRows.has(r) && !isCellCovered(r, c) && !isCellReadonly(r, c)) {
            const nextCellElement = document.getElementById(`cell-${r}-${c}`);
            if (nextCellElement) nextCellElement.focus();
            return;
          }
          c++;
        }
        r++;
        c = 0;
      }
      e.currentTarget.blur();
    }
  };

  return (
    <div className="spreadsheet-container" id="spreadsheet-container">
      <div className="spreadsheet" ref={spreadsheetRef}>
        <table>
          <thead ref={theadRef}>
            <tr>
              <th className="row-header"></th>
              {Array.from({ length: displayColumns }, (_, i) => (
                <th key={i} className="column-header" style={getColumnStyle(i)}>{getColumnLabel(i)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: displayRows }, (_, rowIndex) => {
              if (hiddenRows.has(rowIndex)) return null;
              const groups = rowGroups.filter(group => group.headerRow === rowIndex + 1);
              const row = rows[rowIndex] || [];
              const coveredColumns = getCoveredColumns(row);
              const isFrozenRow = rowIndex < frozenBodyRows;
              return (
                <tr key={rowIndex} id={`row-${rowIndex}`}>
                  <td
                    className="row-number"
                    onContextMenu={(e) => handleRowContextMenu(e, rowIndex)}
                    style={isFrozenRow ? { position: 'sticky', top: frozenTops[rowIndex] ?? 0, left: 0, zIndex: 6 } : undefined}
                  >
                    {!isPageReadonly && !isFrozenRow && (
                      <button
                        className="row-delete-btn"
                        onClick={() => removeRow(rowIndex)}
                        title="Delete row"
                      >×</button>
                    )}
                    {groups.map(group => (
                      <button
                        key={group.id}
                        type="button"
                        data-test-id={`row_toggle_${group.id}`}
                        className="row-group-toggle"
                        aria-expanded={!isGroupCollapsed(group)}
                        aria-label={`${isGroupCollapsed(group) ? 'Expand' : 'Collapse'} ${parseCellData(row[0] || group.id).text}`}
                        onClick={() => toggleGroup(group.id)}
                      >{isGroupCollapsed(group) ? '▸' : '▾'}</button>
                    ))}
                    {rowIndex + 1}
                  </td>
                  {Array.from({ length: displayColumns }, (_, cellIndex) => {
                    // A cell an earlier [columns N] cell spans over isn't drawn (it stays in the row so column indexes hold).
                    if (coveredColumns.has(cellIndex)) return null;
                    const rawValue = row[cellIndex] || '';
                    const { data: cellData, text: cleanValue } = parseCellData(rawValue);
                    const mergedData: CellData = { ...sheetData, ...cellData };
                    if (mergedData.color === 'hidden') {
                      mergedData.color = 'transparent';
                    }
                    const isFormula = cleanValue.startsWith('=');
                    const displayValue = isFormula
                      ? evaluateCellValue(cleanValue, spreadsheetData, activePage, rowIndex, cellIndex)
                      : cleanValue;
                    // Only show dropdown for non-header rows (rowIndex > 0)
                    const dropdownOptions = rowIndex > 0 ? (cellData.options ?? getDropdownOptions?.(cellIndex, rowIndex) ?? null) : null;

                    const selectedOption = dropdownOptions?.find(option => typeof option === 'object' && option.value === displayValue);
                    const cellLabel = typeof selectedOption === 'object' ? selectedOption.label : displayValue;
                    const cellCoordinate = getCellCoordinate(rowIndex, cellIndex);
                    const cellReadonly = isCellReadonly(rowIndex, cellIndex);

                    return (
                      <td key={cellIndex} colSpan={Math.min(cellData.columns ?? 1, displayColumns - cellIndex)} className={`cell ${isFormula ? 'formula-cell' : ''} ${cellReadonly ? 'readonly-cell' : ''}`} style={{ ...getColumnStyle(cellIndex), backgroundColor: cellData.action ? undefined : mergedData.backgroundColor, ...(isFrozenRow ? { position: 'sticky', top: frozenTops[rowIndex] ?? 0, zIndex: 4 } : {}) }} data-test-id={`cell_${cellCoordinate}`}>
                        <div
                          className={`cell-inner ${cellData.truncate ? 'cell-truncate' : ''}`}
                          style={cellData.truncate ? { maxWidth: `${Math.round(100 * getColumnWidthMultiplier(header, cellIndex))}px` } : undefined}
                        >
                        {cellData.action ? (
                          // An [action:...] cell is a button: the cell's text is its label, and a click runs the action in the sheet. Cell and sheet colours don't apply to it: buttons always use the button style.
                          <button
                            type="button"
                            id={`cell-${rowIndex}-${cellIndex}`}
                            className="cell-action-button"
                            data-test-id={`cell_${cellCoordinate}_action`}
                            disabled={!onAction}
                            onClick={() => onAction?.(cellData.action!, activePage, (target, value) => setCellByIdRef.current(activePage, rowIndex, target, value))}
                          >
                            {cellLabel}
                          </button>
                        ) : dropdownOptions && !cellReadonly ? (
                          <SearchableDropdown
                            id={`cell-${rowIndex}-${cellIndex}`}
                            options={dropdownOptions}
                            value={displayValue}
                            onChange={(value: string) => handleDropdownChange(value, rowIndex, cellIndex)}
                            data-test-id={`cell_${cellCoordinate}_dropdown`}
                            truncate={cellData.truncate}
                            style={{
                              ...(mergedData.backgroundColor ? { backgroundColor: mergedData.backgroundColor } : {}),
                              ...(mergedData.color ? { color: mergedData.color } : {}),
                            }}
                          />
                        ) : (
                          <div
                            id={`cell-${rowIndex}-${cellIndex}`}
                            className={`cell-input ${cellData.truncate ? 'truncate' : ''}`}
                            data-test-id={`cell_${cellCoordinate}_input`}
                            contentEditable={!cellReadonly}
                            suppressContentEditableWarning
                            onFocus={(e) => {
                              if (!selectAllOnClick) return;
                              const el = e.currentTarget;
                              const range = document.createRange();
                              range.selectNodeContents(el);
                              const sel = window.getSelection();
                              if (sel) { sel.removeAllRanges(); sel.addRange(range); }
                            }}
                            // With the content selected on click, a touch (or Chrome's mobile emulation) on
                            // it would also open the browser's context menu over the sheet.
                            onContextMenu={(e) => { if (selectAllOnClick) e.preventDefault(); }}
                            onKeyDown={(e) => handleCellKeyDown(e, rowIndex, cellIndex)}
                            onBlur={(e) => handleCellBlur(e, rowIndex, cellIndex, rawValue, String(cellLabel))}
                            title={isFormula ? rawValue : (cellData.truncate ? cleanValue : undefined)}
                            style={{ backgroundColor: mergedData.backgroundColor, color: mergedData.color }}
                          >
                            {cellLabel}
                          </div>
                        )}
                        {mergedData.comment && <CellCommentIcon
                          comment={mergedData.comment}
                          backgroundColor={mergedData.backgroundColor}
                          variables={variables}
                        />}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          actions={contextMenu.actions}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
}

export default Spreadsheet;
