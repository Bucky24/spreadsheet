import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TooltipPosition, computeTooltipPosition } from '@bucky24/toolbox/client';
import './CellCommentIcon.css';

interface CellCommentIconProps {
  comment: string;
  // The cell's own background color (CellData.backgroundColor), so the icon strip blends into
  // the cell instead of always showing the default --backgroundHoverColor regardless of the cell's [bg:...]
  // tag. Falls back to --backgroundHoverColor (via CSS) when the cell has no explicit background.
  backgroundColor?: string;
  variables: Record<string, string>;
}

// Matches .cell-comment-icon-tooltip's max-width in CellCommentIcon.css.
const TOOLTIP_MAX_WIDTH = 280;

// The tooltip is anchored beside and top-aligned with the icon (left by default, see
// computeTooltipPosition) — same approach as RequirementHint.tsx, computed on hover/focus via
// getBoundingClientRect so the tooltip can render `fixed` and escape the spreadsheet's
// scrollable/sticky-header container instead of being clipped by it.

/**
 * Full-height info-icon strip rendered as a sibling of a spreadsheet cell's contentEditable div
 * (see Spreadsheet.tsx, and CellData.comment / [comment][/comment] in cellStyles.ts) — sits
 * outside the editable area entirely so it's never part of what gets selected, copied, or typed
 * into. Hovering or focusing it shows the cell's comment text as a tooltip.
 */
function CellCommentIcon({ comment, backgroundColor, variables }: CellCommentIconProps) {
  const iconRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<TooltipPosition | null>(null);

  const updatePosition = () => {
    const rect = iconRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition(computeTooltipPosition(rect, 'left', TOOLTIP_MAX_WIDTH));
  };

  return (
    <span
      ref={iconRef}
      className="cell-comment-icon"
      style={backgroundColor ? { backgroundColor } : undefined}
      tabIndex={0}
      aria-label={comment}
      onMouseEnter={updatePosition}
      onFocus={updatePosition}
      onMouseLeave={() => setPosition(null)}
      onBlur={() => setPosition(null)}
    >
      <span className="cell-comment-icon-glyph" aria-hidden="true">i</span>
      {/* Portaled to the body: a frozen row's cell is sticky with its own z-index, which makes it a
          stacking context, so a tooltip rendered inside it would sit under the sticky row markers
          and header no matter how high its own z-index is. The theme variables live on the body, so
          the tooltip still gets them. */}
      {position && createPortal(
        <span
          className="cell-comment-icon-tooltip"
          role="tooltip"
          style={{...position, ...variables}}
        >
          {comment}
        </span>,
        document.body,
      )}
    </span>
  );
}

export default CellCommentIcon;
