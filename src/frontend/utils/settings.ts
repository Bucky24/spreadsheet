export const SHEET_SETTINGS_KEY = 'spreadsheetSettings';

export interface SheetSettings {
  collapsedGroups?: Record<string, boolean>;
  [key: string]: unknown;
}

export interface SpreadsheetSettings {
  sheets?: Record<string, SheetSettings>;
  [key: string]: unknown;
}

export function loadSheetSettings(): SpreadsheetSettings {
  try {
    const value = JSON.parse(localStorage.getItem(SHEET_SETTINGS_KEY) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function saveCollapsedGroup(page: string, id: string, collapsed: boolean): void {
  try {
    const settings = loadSheetSettings();
    const sheet = settings.sheets?.[page];
    localStorage.setItem(SHEET_SETTINGS_KEY, JSON.stringify({
      ...settings,
      sheets: {
        ...settings.sheets,
        [page]: { ...sheet, collapsedGroups: { ...sheet?.collapsedGroups, [id]: collapsed } },
      },
    }));
  } catch { /* Keep the sheet usable when browser storage is unavailable or full. */ }
}
