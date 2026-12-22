# Spreadsheet

This package exports a spreadsheet component. It's pretty basic, and mostly is output so I can use it myself. It's also been pulled from an existing project so some things may be more specific than desired. But if you want to use it, here is how:

## SheetTabs

The main component you'll be working with is `SheetTabs`. This takes care of figuring out the different spreadsheet pages, forming them into tabs, and instructing the Spreadsheet on what to display.

| prop | type | description |
| -- | -- | -- |
| pages | Record<string, string> | The actual spreadsheet data. The key is the tab name and the value is the data in CSV format |
| scripts | Script[]? | Scripts to run on certain events (see below) |
| readonlyPages | string[]? | An optional list of pages that should be entirely read only
| disabledPages | string[]? | An optional list of pages that are shown in the tab bar, but cannot be opened |
| selectedTab | string? | The selected tab (defaults to the first tab). If provided, the system will use it, but the spreadsheet also does its own internal tab tracking so it's not required |
| onTabChange | (tabName: string) => void | Optional method that is called when the tab changes |
| getDropdownOptions | (page: string, columnIndex: number, rowIndex: number) => (string | number | DropdownOption)[] | null | Optional. method that the spreadsheet will call in order to determine the options for a cell's dropdown. This can be provided via `Format` so this method is here in case you want to do it dynamically |
| onAction | (action: CellAction, page: string, setCell: (target: string, value: string) => void) => void | Optional. This method will be called when a cell runs its `Action` |
| hideTabs | boolean? | Shows only the open sheet (selectedTab then says which sheet) |
| tabBarAddon | (nodePath: string[]) => ReactNode | Optional method that allows dynamically determining a custom Node to be at the end of the list of tabs. Nodepath in this case is the tree of where this tab bar is in the hierarchy. For example for "sample_foo_bar" a node path might be ["sample", "foo"] |
| tabAddon | (nodePath: string[], label: string, hasChildren: boolean) => ReactNode | Similar to tabBarAddon, but for an individual tab |
| styles | Record<string, string>? | See [Styles](#styles)

## Styles

The system has its own default styling. If you override, it expects the following (you can override individual styles but it's generally recommended to do the whole thing)

| style | usage |
| -- | -- |
| tabBarBackgroundColor | background color of tab bar and of the comment icon on hover |
| tabBackgroundColor | background color of inactive tabs |
| tabActiveBackgroundColor | background color of active tabs |
| borderColor | border color of comment icon, comment tooltip, context menu, tab bar, spreadsheet container, and spreadsheet cells |
| backgroundHover | background color of comment icon, comment tooltip, tab hover, tab info hover, sheet headers, focused cells, read-only cells, and focused dropdowns |
| textMutedColor | text color for comment icons, sheet level numbers, sheet info buttons, row delete buttons, and read only cells |
| activeColor | background color for hovered or focused comment icons, text color for hovered info buttons, outline for focused editable cells and dropdowns |
| backgroundColor | background color for the sheet, context menu, context menu button, cells, and row toggles |
| hoverBackgroundColor | background color for hover on context menu buttons, and hover for rows |
| tabBorderColor | border color for sheet tabs and the tab info button |
| actionBackgroundColor | background color for cell actions |
| deleteRowActiveBackground | background color for delete row button on hover |
| deleteRowActive | text color for delete row button on hover |

## Script

A `Script` is some custom code that the spreadsheet will call on a given event.

| parameter | type | description |
| trigger | SpreadsheetTrigger | The action that will trigger this script |
| run | (data: SpreadsheetData, newData?: SpreadsheetData, changedPage?: string) => SpreadsheetData | Promise<boolean> | A function to call when the trigger occurs. Note in this case SpreadsheetData is a Record<String, String>. This method can return the SpreadsheetData, changed as desired, which the spreadsheet will then update with, or a Promise that resolves to a boolean.

## Types

### SpreadsheetTrigger

SpreadsheetTrigger is an enum that represents the possible triggers for a spreadsheet `Script`

| name | description |
| -- | -- |
| LOAD | Fires when the sheet is loaded (first paint) |
| CHANGE | Fires when the sheet data changes |

### RowGroup

Represents a group of rows in the sheet

| key | value | description |
| -- | -- | -- |
| id | string | Specific id of this row group |
| headerRow | number | Which row counts as the "header". This row stays visible and has the toggle |
| endRow | number | Which row ends the group. All rows between header (exclusive) and this row (inclusive) collapse |
| collapsed | boolean | If this group starts collapsed

```
{"rowGroups":[{"id":"building:farm","headerRow":2,"endRow":8,"collapsed":true}]}
```

### CellAction

Represents a fired Action

| key | type | description |
| -- | -- | -- |
| name | string | the name of the action |
| params | Record<string, string> | All params passed into the action |

## Format

The spreadsheet exposes a rich format for styling, comments, dropdowns, etc. Below is information on this format.

### Page Format
A page is zero, one or two metadata blocks followed by the rows (note that indenting is not required but is supported for readability)
```
[header]
  {"readonly":true,"columnWidths":[1,2],"frozenRows":1}
[/header]
[sheet-style]
  bg:#202020
  fg:#ffffff
[/sheet-style]
header,header
foo,bar
```

Each line of the body is a row and commas separate its cells (see Quoted cells for the exception). Metadata
blocks are only read at the very start of the page, in either order, and are not counted as rows

Cells are addressed like any spreadsheet: columns A, B, ... Z, AA, ... and rows from 1. The first body line
is row 1.

### [header] block
One JSON object. Every key is optional. Broken JSON or an invalid value is ignored, and the page still loads.

| key | values | description |
| -- | -- | -- |
| readonly | boolean | If true, makes every cell read-only except those tagged [writable] |
| columnWidths | number[] | Width multipliers, one per column from column A. 1 is the default.
| frozenRows | number | Number of leading rows that stay pinned while scrolling. A frozen row can't be deleted and no row can be inserted above it |
| rowGroups | RowGroup[] | Collapsible sections, see [RowGroup](#row-group) |

### [sheet-style] block
Default colors for every cell of the page, one "bg:<color>" or "fg:<color>" per line. A cell's own [bg:]
or [fg:] tag wins. Note that this is not formatted as JSON, but raw key value pairs.

### Cell tags
A cell is text with any number of tags in it. Tags are not displayed.

| tag | description |
| [bg:<color>] | Background color |
| [fg:<color>] | Text color. [fg:hidden] makes the text transparent |
| [writable] | Editable even when the page is read-only. [/writable] is allowed and ignored |
| [truncate] | Restricts cell to one line, cut off with an ellipsis; the full text is the tooltip |
| [columns N] | The cell spans N columns. The N - 1 cells after it are hidden but must stay in the row (normally empty) so later cells keep their column |
| [id:<name>] | Provides an id for the cell (usually so an action can write to it) |
| [action:...] | Turns the cell into a button, see [Actions](#actions) |
| [options:...] | Turns the cell into a dropdown, see [Dropdowns](#dropdowns) |
| [comment]...[/comment] | Tooltip text, shown from an info icon in the cell |
| [br] | Line break, in cell text or in a comment |

Example:
```
[bg:#1565c0][fg:#ffffff][columns 3]Zone Info,,
```

Put [bg:], [fg:], [writable], [truncate], [columns N], [id:] and [action:] at the start of the cell, before
any text, [options:] or [comment]. Only the tags in that leading position are kept when the player types
into the cell, and only they may contain commas in an unquoted cell.

### Quoted cells
A cell whose text starts with a quote, at the start or after leading tags, runs to the closing quote and may
contain commas. Inside it \" is a literal quote and \\ a literal backslash (not the doubled "" of CSV).
```
[bg:#ffffff]"2 logs, 1 plank",5
```
A quote anywhere else, or one that never closes, is an ordinary character. A [comment] or [options:] that
contains commas has to be inside the quotes. Quoting is understood by drawing and formulas only: editing a
quoted cell writes it back without quotes, and the code that reads edited pages splits on every comma. Use
it on read-only cells.

### Dropdowns

Build labelled lists with formatCellOptions() so commas, brackets and pipes are safe. The cell's text is the
selected value; the label is what is shown.

Some pages also get a dropdown for a whole column without any tag. A cell's own [options:] wins over it. Row 1 never shows a dropdown, and neither does a read-only cell.

```
[options:open|closed]                       each entry is both the label and the value
[options:@42=North%20Harbor|@43=South]      @value=label, both URI-encoded
```

### Actions

The cell's text is the button's label. Parameter values can't contain spaces. Buttons use the button style,
not the cell's or page's background. A view with no action handler draws them disabled. An unknown action
does nothing.

```
[action:<name> <key>:<value> ...]Label
```

Clicking the button will cause `onAction` to be called. See [CellAction](#cellaction) for details on what this looks like on the other side.

### Formulas

A cell whose text starts with "=" shows the result; hovering shows the formula.

```
=A1+B2*2
=(C3-C4)/10
="Forest%20Valley"!B4+1
```

Only numbers, cell references, + - * / and parentheses are supported; there are no functions. Another page
is referenced by its page name before "!", quoted if it has characters other than letters, digits and "_".
An empty, missing or non-numeric cell counts as 0, as do division by zero and a circular reference.

### Editing
Every cell is editable unless the page is read-only (see [header]) or the view forces it. An edit is saved
into the page text when the cell loses focus. Enter moves down to the next editable cell and Tab moves
right, wrapping to the next row.

Rows are inserted by right-clicking the row number and deleted from there or with the × button. A read-only
page with no [writable] cells offers neither. An inserted row is blank, but keeps [writable] in the columns
where its neighbour has it.

An edit is then handled by the change script CHANGE.

### Limitations
  - A comma typed into a cell splits it into two cells unless the cell is quoted.
  - Editing a cell drops its [comment].
  - Editing a cell that contains [br] writes a real line break into the page, which splits the row.
