import { useState, useMemo, useCallback, useEffect, ReactNode } from 'react';
import Spreadsheet from './Spreadsheet';
import type { Script, CellAction, DropdownOption } from '../../common/types';
import './SheetTabs.css';

export interface TabTreeNode {
  label: string;
  fullPageName?: string;   // Set if this node corresponds to an actual page
  children: TabTreeNode[];
}

/**
 * Build a tree from flat page names by splitting on '_'.
 * When a node is both a leaf and a parent, the leaf is renamed to "OVERVIEW".
 */
export function buildTabTree(pageNames: string[]): TabTreeNode[] {
  const root: TabTreeNode[] = [];

  for (const pageName of pageNames) {
    const parts = pageName.split('_');
    let currentLevel = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;

      // Decode URL-encoded parts for display
      const decodedPart = decodeURIComponent(part);

      let existing = currentLevel.find(n => n.label === decodedPart);

      if (!existing) {
        existing = { label: decodedPart, children: [] };
        currentLevel.push(existing);
      }

      if (isLast) {
        existing.fullPageName = pageName;
      } else {
        currentLevel = existing.children;
      }
    }
  }

  // Post-process: if a node has both fullPageName and children, move the page to an OVERVIEW child
  function fixOverlapNodes(nodes: TabTreeNode[]): void {
    for (const node of nodes) {
      if (node.fullPageName && node.children.length > 0) {
        // Move this node's page to an OVERVIEW child at the front
        node.children.unshift({
          label: 'OVERVIEW',
          fullPageName: node.fullPageName,
          children: [],
        });
        node.fullPageName = undefined;
      }
      fixOverlapNodes(node.children);
    }
  }

  fixOverlapNodes(root);
  return root;
}

/**
 * Find which node label at the current tree level contains the given page name.
 */
function findActiveLabel(nodes: TabTreeNode[], fullPageName: string): string | null {
  for (const node of nodes) {
    if (node.fullPageName === fullPageName) return node.label;
    if (node.children.length > 0) {
      const found = findActiveLabel(node.children, fullPageName);
      if (found) return node.label;
    }
  }
  return null;
}

/**
 * Find the first leaf page name in a tree node (depth-first).
 */
function findFirstLeaf(node: TabTreeNode): string | undefined {
  if (node.fullPageName) return node.fullPageName;
  for (const child of node.children) {
    const leaf = findFirstLeaf(child);
    if (leaf) return leaf;
  }
  return undefined;
}

/**
 * Collect all leaf page names under a node.
 */
function collectLeafPages(node: TabTreeNode): string[] {
  const pages: string[] = [];
  if (node.fullPageName) pages.push(node.fullPageName);
  for (const child of node.children) {
    pages.push(...collectLeafPages(child));
  }
  return pages;
}

interface SheetTabsProps {
  pages: Record<string, string>;
  scripts?: Script[];
  readonlyPages?: string[];
  disabledPages?: string[];
  selectedTab?: string;
  onTabChange?: (tabName: string) => void;
  getDropdownOptions?: (page: string, columnIndex: number, rowIndex: number) => (string | number | DropdownOption)[] | null;
  // Runs an [action:...] button's action (see Spreadsheet's onAction).
  onAction?: (action: CellAction, page: string, setCell: (target: string, value: string) => void) => void;
  // Shows only the open sheet, for a holder that draws its own tabs (selectedTab then says which sheet).
  hideTabs?: boolean;
  tabBarAddon?: (nodePath: string[]) => ReactNode;
  tabAddon?: (nodePath: string[], label: string, hasChildren: boolean) => ReactNode;
  styles?: Record<string, string>;
  selectAllOnClick?: boolean,
}

interface TabBarsProps {
  tree: TabTreeNode[];
  activePage: string;
  onSelectPage: (pageName: string) => void;
  disabledPages?: string[];
  nestingLevel?: number;
  nodePath?: string[];
  tabBarAddon?: (nodePath: string[]) => ReactNode;
  tabAddon?: (nodePath: string[], label: string, hasChildren: boolean) => ReactNode;
}

/**
 * Renders only the tab bar rows (recursively for nested levels). No spreadsheet content.
 */
function isNodeDisabled(node: TabTreeNode, disabledPages: string[]): boolean {
  // A node is disabled if all its leaf pages are disabled
  const leaves = node.fullPageName ? [node.fullPageName] : collectLeafPages(node);
  return leaves.length > 0 && leaves.every(p => disabledPages.includes(p));
}

function TabBars({
  tree,
  activePage,
  onSelectPage,
  disabledPages = [],
  nestingLevel = 0,
  nodePath = [],
  tabBarAddon,
  tabAddon,
}: TabBarsProps) {
  const activeLabel = findActiveLabel(tree, activePage) || tree[0]?.label || '';
  const activeNode = tree.find(n => n.label === activeLabel);

  const handleTabClick = (node: TabTreeNode) => {
    if (isNodeDisabled(node, disabledPages)) return;
    if (node.fullPageName) {
      onSelectPage(node.fullPageName);
    } else {
      const firstLeaf = findFirstLeaf(node);
      if (firstLeaf) onSelectPage(firstLeaf);
    }
  };

  return (
    <>
      <div className="sheet-tabs-bar">
        <span className="sheet-tab-level-number">{nestingLevel + 1}</span>
        {tree.map((node, tabIndex) => {
          const isActive = node.label === activeLabel;
          const isDisabled = isNodeDisabled(node, disabledPages);
          const tabPositionId = `tab_${nestingLevel}_${tabIndex}`;
          const leafPages = node.fullPageName ? [] : collectLeafPages(node);
          const addon = tabAddon?.(nodePath, node.label, node.children.length > 0);

          return (
            <div key={node.label} className="sheet-tab-wrapper">
              <button
                className={`sheet-tab ${isActive ? 'active' : ''} ${node.children.length > 0 ? 'has-children' : ''} ${isDisabled ? 'disabled' : ''}`}
                data-test-id={tabPositionId}
                id={tabPositionId}
                data-page-name={node.fullPageName}
                onClick={() => handleTabClick(node)}
                disabled={isDisabled && !isActive}
              >
                {node.label}
                {leafPages.map(p => (
                  <span key={p} data-test-id={`tab-${p}`} style={{ display: 'none' }} />
                ))}
              </button>
              {addon}
            </div>
          );
        })}
        {tabBarAddon?.(nodePath)}
      </div>

      {activeNode && activeNode.children.length > 0 && (
        <TabBars
          tree={activeNode.children}
          activePage={activePage}
          onSelectPage={onSelectPage}
          disabledPages={disabledPages}
          nestingLevel={nestingLevel + 1}
          nodePath={[...nodePath, activeLabel]}
          tabBarAddon={tabBarAddon}
          tabAddon={tabAddon}
        />
      )}
    </>
  );
}

/**
 * Finds the active leaf page name given the tree and current active page.
 */
function findActivePage(tree: TabTreeNode[], activePage: string): string | null {
  for (const node of tree) {
    if (node.fullPageName === activePage) return activePage;
    if (node.children.length > 0) {
      const found = findActivePage(node.children, activePage);
      if (found) return found;
    }
  }
  return null;
}

function collectStyleVariables(styles: Record<string, string> | undefined): Record<string, string> {
  const defaultStyles: Record<string, string> = {
    tabBarBackgroundColor: '#999999',
    tabBackgroundColor: '#ffffff',
    tabActiveBackgroundColor: "#aaaaaa",
    borderColor: '#000000',
    backgroundHoverColor: '#aaaaaa',
    textMutedColor: '#666666',
    activeColor: '#cccccc',
    backgroundColor: '#ffffff',
    hoverBackgroundColor: '#eeeeee',
    tabBorderColor: '#000000',
    actionBackgroundColor: '#00ff00',
    deleteRowActiveBackground: "#ff0000",
    deleteRowActive: "#ffffff",
    ...styles,
  };

  const variables = Object.keys(defaultStyles).reduce((obj: Record<string, string>, style: string) => {
    return {
      ...obj,
      [`--${style}`]: defaultStyles[style],
    }
  }, {});

  return variables;
}

/**
 * Top-level SheetTabs component. Builds the tree and manages active page state.
 */
function SheetTabs({
  pages,
  scripts = [],
  readonlyPages = [],
  disabledPages = [],
  selectedTab,
  onTabChange,
  getDropdownOptions,
  onAction,
  hideTabs = false,
  tabBarAddon,
  tabAddon,
  styles,
  selectAllOnClick,
}: SheetTabsProps) {
  const pageNames = useMemo(() => Object.keys(pages), [pages]);
  const tree = useMemo(() => buildTabTree(pageNames), [pageNames]);
  const cssVariables = useMemo(() => collectStyleVariables(styles), [styles]);

  const [internalActivePage, setInternalActivePage] = useState(() => {
    if (selectedTab && pageNames.includes(selectedTab)) return selectedTab;
    return pageNames[0] || '';
  });

  // When selectedTab prop is valid, use it directly (avoids an extra render cycle via useEffect).
  // Falls back to the first available page whenever internalActivePage isn't (or is no longer) a
  // valid page — e.g. it was initialized to '' before `pages` had loaded any content yet, and
  // nothing else re-derives it once real page names arrive since useState's initializer only
  // runs once.
  const activePage = (selectedTab && pageNames.includes(selectedTab))
    ? selectedTab
    : (pageNames.includes(internalActivePage) ? internalActivePage : (pageNames[0] || ''));

  const handleSelectPage = useCallback((pageName: string) => {
    setInternalActivePage(pageName);
    onTabChange?.(pageName);
  }, [onTabChange]);

  // The page shown by default (the first one) is a selection too: tell the owner of selectedTab,
  // so anything that reads it (e.g. a scenario goal to view that tab) sees what the player sees.
  useEffect(() => {
    if (activePage && selectedTab !== activePage) onTabChange?.(activePage);
    // Only when the page being shown changes, not on every new onTabChange callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage, selectedTab]);

  if (pageNames.length === 0) return null;

  const currentPage = findActivePage(tree, activePage) ?? activePage;

  return (
    <div className="sheet-tabs-container" style={{...cssVariables}}>
      {!hideTabs && (
        <div
          id="spreadsheet-tabs"
          data-test-id="spreadsheet-tabs"
          className="sheet-tabs-bars"
        >
          <TabBars
            tree={tree}
            activePage={activePage}
            onSelectPage={handleSelectPage}
            disabledPages={disabledPages}
            tabBarAddon={tabBarAddon}
            tabAddon={tabAddon}
          />
        </div>
      )}
      <Spreadsheet
        pages={pages}
        scripts={scripts}
        readonlyPages={readonlyPages}
        activePage={currentPage}
        getDropdownOptions={getDropdownOptions ? (col: number, row: number) => getDropdownOptions(currentPage, col, row) : undefined}
        onAction={onAction}
        selectAllOnClick={selectAllOnClick}
        variables={cssVariables}
      />
    </div>
  );
}

export default SheetTabs;
