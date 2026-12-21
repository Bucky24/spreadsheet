import './ContextMenu.css';

export interface ContextMenuAction {
  label: string;
  onClick: () => void;
  className?: string;
}

interface ContextMenuProps {
  x: number;
  y: number;
  actions: ContextMenuAction[];
  onClose: () => void;
}

function ContextMenu({ x, y, actions, onClose }: ContextMenuProps) {
  const handleAction = (action: ContextMenuAction) => {
    action.onClick();
    onClose();
  };

  return (
    <div
      className="context-menu"
      style={{
        position: 'fixed',
        left: `${x}px`,
        top: `${y}px`,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {actions.map((action, index) => (
        <button
          key={index}
          onClick={() => handleAction(action)}
          className={action.className}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

export default ContextMenu;
