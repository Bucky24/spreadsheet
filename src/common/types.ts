export type SpreadsheetData = Record<string, string>;

export enum SpreadsheetTrigger {
  LOAD = 'LOAD',
  CHANGE = 'CHANGE',
}

export interface Script {
  trigger: SpreadsheetTrigger;
  // Sync scripts return SpreadsheetData (can modify the data).
  // Async scripts return Promise<boolean>: true = keep change, false = revert to previous data.
  run: (data: SpreadsheetData, newData?: SpreadsheetData, changedPage?: string) => SpreadsheetData | Promise<boolean>;
}

export interface CellAction {
  name: string;
  params: Record<string, string>;
}

export interface DropdownOption {
  label: string;
  value: string;
}

export interface CellOption {
  label: string;
  value: string;
}

export interface CellData {
  backgroundColor?: string;
  color?: string;
  options?: (string | CellOption)[];
  // Tooltip text from a [comment]...[/comment] tag (see parseCellData) — rendered as a hoverable
  // info icon next to the cell (see CellCommentIcon) rather than as part of the cell's own text.
  comment?: string;
  // True when the cell carries a [writable] tag — only meaningful on a sheet whose header sets
  // `readonly`, where it opts this one cell back in to editing (see isCellReadonly).
  writable?: boolean;
  // True when the cell carries a [truncate] tag — its text stays on one line and is cut off with an
  // ellipsis (full text in a tooltip) instead of wrapping onto more lines. See Spreadsheet.tsx.
  truncate?: boolean;
  // How many columns the cell spans, from a [columns N] tag (1 or absent = just its own). The N - 1
  // CSV cells after it are covered by it and not shown — they stay in the row (normally empty) so
  // every other cell keeps its column index. See getCoveredColumns.
  columns?: number;
  // From an [action:<name> <key>:<value> ...] tag: the cell is a button, and clicking it runs this
  // action in the sheet (see client/spreadsheet/sheetActions.ts); the cell's text is the button's label.
  action?: CellAction;
  // From an [id:<name>] tag: what an action calls this cell when it writes to it.
  id?: string;
}

export interface SheetHeader {
  rowGroups?: SheetRowGroup[];
  // Whole-sheet read-only flag: when true every cell is read-only except those tagged [writable].
  // Absent/false means every cell is editable.
  readonly?: boolean;
  // Per-column width multipliers, indexed by column (0 = first column). 1 is the default width;
  // a missing or invalid entry also means 1.
  columnWidths?: number[];
  // How many leading body rows stay pinned while scrolling — and so can't be deleted. 0/absent = none.
  frozenRows?: number;
  [key: string]: unknown;
}

export interface SheetRowGroup {
  id: string;
  // One-based body rows, inclusive; headerRow remains visible when collapsed.
  headerRow: number;
  endRow: number;
  // Start collapsed (set by the template's "accordion: <id> collapsed"); a preference the player has
  // stored for this group always wins over it.
  collapsed?: boolean;
}

/** What a sheet's [header] block can carry besides rowGroups, which are computed during rendering. */
export interface SheetHeaderOptions {
  readonly?: boolean;
  columnWidths?: number[];
  frozenRows?: number;
}