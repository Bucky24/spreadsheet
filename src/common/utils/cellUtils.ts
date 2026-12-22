import { CellData, CellOption, SheetHeader, SheetHeaderOptions, SheetRowGroup } from "../../common/types";

/**
 * Parse [bg:color] and [fg:color] tags from a cell value, taking off the quotes of a quoted cell.
 * Example: "[bg:#f00][fg:#0f0]some text" → { data: { backgroundColor: '#f00', color: '#0f0' }, text: 'some text' }
 */
export function parseCellData(value: string): { data: CellData; text: string } {
  const data: CellData = {};
  let text = unquoteCell(value);

  text = text.replace(/\[bg:([^\]]+)\]/g, (_: any, color: string) => {
    data.backgroundColor = color.trim();
    return '';
  });

  text = text.replace(/\[fg:([^\]]+)\]/g, (_: any, color: string) => {
    data.color = color.trim();
    return '';
  });

  // [writable] (optionally closed with [/writable]) — see CellData.writable.
  text = text.replace(/\[\/?writable\]/g, (tag: string) => {
    if (tag === '[writable]') data.writable = true;
    return '';
  });

  // [id:<name>] — see CellData.id.
  text = text.replace(/\[id:([^\]]*)\]/g, (_: any, id: string) => {
    data.id = id.trim();
    return '';
  });

  text = text.replace(/\[truncate\]/g, () => {
    data.truncate = true;
    return '';
  });

  // [action:<name> <key>:<value> ...] — see CellData.action. A pair may have a space after its colon
  // ("min: 0"); a value runs to the next whitespace, so it can't hold spaces.
  text = text.replace(/\[action:([^\s\]]+)([^\]]*)\]/g, (_: any, name: string, rest: string) => {
    const params: Record<string, string> = {};
    for (const [, key, value] of rest.matchAll(/([^\s:\]]+):\s*([^\s\]]*)/g)) params[key] = value;
    data.action = { name, params };
    return '';
  });

  // [columns N] — see CellData.columns. A span below 1 means nothing, so it reads as 1.
  text = text.replace(/\[columns (\d+)\]/g, (_: any, span: string) => {
    data.columns = Math.max(1, parseInt(span, 10));
    return '';
  });

  text = text.replace(/\[options:([^\]]*)\]/g, (_: any, opts: string) => {
    data.options = opts.split('|').map((o: string) => o.trim()).filter(Boolean).map((option: string) => {
      const separator = option.indexOf('=');
      if (!option.startsWith('@') || separator < 0) return option;
      try {
        return { value: decodeURIComponent(option.slice(1, separator)), label: decodeURIComponent(option.slice(separator + 1)) };
      } catch {
        return option;
      }
    });
    return '';
  });

  // [comment]...[/comment] holds tooltip text for the cell — pulled out into CellData.comment
  // and stripped from the visible cell text entirely (unlike [br], which becomes a real
  // character so it still affects layout). [br] inside the comment itself becomes a real
  // newline too, so a comment can span multiple lines in its tooltip.
  text = text.replace(/\[comment\]([\s\S]*?)\[\/comment\]/g, (_: any, comment: string) => {
    data.comment = comment.replace(/\[br\]/g, '\n');
    return '';
  });

  // [br] is a line-break placeholder (used in CSV cells to avoid breaking row structure)
  text = text.replace(/\[br\]/g, '\n');

  return { data, text };
}

/**
 * A quoted cell without its quotes: `"a, \"b\""` is `a, "b"`. Only a cell whose text (after leading
 * tags) is quoted from its first character to its last is unquoted; anything else comes back as it was.
 */
function unquoteCell(raw: string): string {
  const tags = leadingCellTags(raw);
  const body = raw.slice(tags.length);
  if (!body.startsWith('"') || closingQuoteIndex(body, 0) !== body.length - 1) return raw;
  return tags + body.slice(1, -1).replace(/\\(["\\])/g, '$1');
}

/**
 * The [bg:..]/[fg:..]/[writable]/[truncate]/[columns N] tags at the very start of a raw cell — what
 * an edit has to put back in front of the new text so the cell keeps its look, its behavior and its width.
 */
export function leadingCellTags(rawCell: string): string {
  return rawCell.match(/^(?:\[(?:(?:bg|fg|action|id):[^\]]*|writable|truncate|columns \d+)\])+/)?.[0] ?? '';
}

/**
 * Where the "quoted" text that starts at `open` (the index of its opening ") ends: the index of the
 * closing ", or -1 when it never closes. Inside it \" is a literal quote and \\ a literal backslash.
 */
function closingQuoteIndex(text: string, open: number): number {
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '"') return i;
  }
  return -1;
}

/** Separate metadata blocks from cell rows, retaining the exact prefix for edits. */
export function splitSheetPrefix(csv: string): { prefix: string; body: string } {
  const prefix = csv.match(/^(?:\[(header|sheet-style)\]\r?\n[\s\S]*?\r?\n\[\/\1\](?:\r?\n|$))*/)?.[0] ?? '';
  return { prefix, body: csv.slice(prefix.length) };
}

/** Parse sheet metadata without counting it as cell rows. Invalid group metadata is ignored. */
export function parseSheetData(csv: string): { sheetData: CellData; header: SheetHeader; cellCsv: string; strippedCsv: string } {
  const sheetData: CellData = {};
  let header: SheetHeader = {};
  const { prefix, body: cellCsv } = splitSheetPrefix(csv);
  const headerMatch = prefix.match(/\[header\]\r?\n([\s\S]*?)\r?\n\[\/header\]/);
  if (headerMatch) {
    try {
      const parsed = JSON.parse(headerMatch[1]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        header = { ...parsed, rowGroups: [] };
        if (typeof parsed.readonly !== 'boolean') delete header.readonly;
        if (Array.isArray(parsed.columnWidths)) {
          header.columnWidths = parsed.columnWidths.map((width: unknown) => (typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 1));
        } else {
          delete header.columnWidths;
        }
        if (!Number.isInteger(parsed.frozenRows) || parsed.frozenRows < 0) delete header.frozenRows;
        const ids = new Set<string>();
        if (Array.isArray(parsed.rowGroups)) {
          header.rowGroups = parsed.rowGroups.filter((group: SheetRowGroup) => {
            if (!group || typeof group.id !== 'string' || !group.id || ids.has(group.id)
              || !Number.isInteger(group.headerRow) || !Number.isInteger(group.endRow)
              || group.headerRow < 1 || group.endRow <= group.headerRow
              || group.endRow > cellCsv.split('\n').length) return false;
            ids.add(group.id);
            return true;
          });
        }
      }
    } catch { /* A broken metadata block must not prevent the sheet from loading. */ }
  }
  const match = prefix.match(/\[sheet-style\]\r?\n([\s\S]*?)\r?\n\[\/sheet-style\]/);
  if (match) {
    for (const line of match[1].split('\n')) {
      const bgMatch = line.trim().match(/^bg:(.+)$/);
      if (bgMatch) sheetData.backgroundColor = bgMatch[1].trim();
      const fgMatch = line.trim().match(/^fg:(.+)$/);
      if (fgMatch) sheetData.color = fgMatch[1].trim();
    }
  }
  const strippedCsv = stripCellTags(cellCsv)
    .replace(/\[comment\][\s\S]*?\[\/comment\]/g, '')
    .replace(/\[br\]/g, ' ');
  return { sheetData, header, cellCsv, strippedCsv };
}

/** Keep accordion ranges aligned when a user inserts or deletes a body row. */
export function updateSheetRowGroups(prefix: string, rowIndex: number, change: 1 | -1): string {
  return prefix.replace(/(\[header\]\r?\n)([\s\S]*?)(\r?\n\[\/header\])/, (block, start, json, end) => {
    try {
      const header = JSON.parse(json);
      if (!Array.isArray(header.rowGroups)) return block;
      const row = rowIndex + 1;
      header.rowGroups = header.rowGroups.flatMap((group: SheetRowGroup) => {
        if (change === -1 && group.headerRow === row) return [];
        const headerRow = group.headerRow >= row ? group.headerRow + change : group.headerRow;
        const endRow = group.endRow >= row ? group.endRow + change : group.endRow;
        return endRow > headerRow ? [{ ...group, headerRow, endRow }] : [];
      });
      return start + JSON.stringify(header) + end;
    } catch {
      return block;
    }
  });
}

/** True when the header makes the sheet read-only and this raw cell has not opted back in. */
export function isCellReadonly(header: SheetHeader, rawCell: string): boolean {
  return header.readonly === true && !parseCellData(rawCell).data.writable;
}

/** Width multiplier for a column: the header's entry, or 1 (the default) when absent/invalid. */
export function getColumnWidthMultiplier(header: SheetHeader, columnIndex: number): number {
  const value = header.columnWidths?.[columnIndex];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * The column indexes of a row that an earlier cell's [columns N] tag covers, so they are not
 * shown. A covered cell's own tags mean nothing (it is hidden under the cell before it).
 */
export function getCoveredColumns(rawRow: string[]): Set<number> {
  const covered = new Set<number>();
  for (let column = 0; column < rawRow.length; column++) {
    if (covered.has(column)) continue;
    const span = parseCellData(rawRow[column] ?? '').data.columns ?? 1;
    for (let offset = 1; offset < span; offset++) covered.add(column + offset);
  }
  return covered;
}

/**
 * Splits one row of sheet text into its cells on commas, except that a cell whose text starts with a
 * quote (after any leading [bg:]/[fg:]/[writable]/... tags) runs to its closing quote and may hold
 * commas: `[bg:#fff]"2 logs, 1 plank",x` is two cells. A quote that never closes is just a character.
 * The cells come back exactly as written, quotes included; parseCellData takes them off.
 */
export function splitCsvRow(row: string): string[] {
  const cells: string[] = [];
  let start = 0;
  for (;;) {
    let end = start + leadingCellTags(row.slice(start)).length;
    if (row[end] === '"') {
      const close = closingQuoteIndex(row, end);
      if (close !== -1) end = close + 1;
    }
    const comma = row.indexOf(',', end);
    if (comma === -1) {
      cells.push(row.slice(start));
      return cells;
    }
    cells.push(row.slice(start, comma));
    start = comma + 1;
  }
}

// Every cell-level tag that is pure formatting/metadata rather than cell text: [bg:..], [fg:..],
// [options:..], [id:..], [truncate], [columns N] and the optional [writable] / [/writable] markers.
// [comment]...[/comment] and [br] carry content of their own, so they are handled separately by
// whoever needs them.
const CELL_TAG_PATTERN = /\[(?:(?:bg|fg|options|action|id):[^\]]*|\/?writable|truncate|columns \d+)\]/g;

/** Removes every cell-level tag (see CELL_TAG_PATTERN), leaving the cell's text. */
export function stripCellTags(text: string): string {
  return text.replace(CELL_TAG_PATTERN, '');
}

/** Serialises a [header] block ([header]\n<json>\n[/header]\n), or '' when there is nothing to say. */
export function buildSheetHeaderBlock(header: SheetHeaderOptions & { rowGroups?: SheetRowGroup[] }): string {
  const out: SheetHeader = {};
  if (header.readonly) out.readonly = true;
  if (header.columnWidths?.length) out.columnWidths = header.columnWidths;
  if (header.frozenRows && header.frozenRows > 0) out.frozenRows = header.frozenRows;
  if (header.rowGroups?.length) out.rowGroups = header.rowGroups;
  return Object.keys(out).length ? `[header]\n${JSON.stringify(out)}\n[/header]\n` : '';
}

/**
 * Prepends a [header] block to a hand-built (non-template) sheet's CSV. Templates get the same
 * block from the readonly:/columnwidths: commands instead.
 */
export function withSheetHeader(csv: string, options: SheetHeaderOptions): string {
  return buildSheetHeaderBlock(options) + csv;
}

/** Whether a cell is a quoted one that splitCsvRow keeps whole: its text, after any leading tags, opens with a quote that closes. */
export function isQuotedCell(rawCell: string): boolean {
  const body = rawCell.slice(leadingCellTags(rawCell).length);
  return body.startsWith('"') && closingQuoteIndex(body, 0) !== -1;
}

/* its quotes and backslashes escaped, so it can't end the quote early. */
export function escapeForQuotedCell(text: string): string {
  return text.replace(/[\\"]/g, '\\$&');
}

/** Label/value options use URI-encoded @value=label pairs; plain options remain supported. */
export function formatCellOptions(options: CellOption[]): string {
  return `[options:${options.map(({ value, label }) => `@${encodeURIComponent(value)}=${encodeURIComponent(label)}`).join('|')}]`;
}