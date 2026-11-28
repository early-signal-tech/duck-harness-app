// A system utility's card: its strip and its panel, the same panel DH-1 shows (@dh/parts),
// at the same size. Collapsed, it's just the strip.

import { DeviceStrip } from "@dh/ui-kit";
import type { ReactNode } from "react";

export function PartCard({ name, collapsed, onToggleCollapse, cardProps, children }: {
  name: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  cardProps?: { selected: boolean; onSelect: () => void; onContextMenu: (e: React.MouseEvent) => void };
  children: ReactNode;
}) {
  return (
    <section
      className={`rack-card part-card${collapsed ? " collapsed" : ""}${cardProps?.selected ? " selected" : ""}`}
      aria-selected={cardProps ? cardProps.selected : undefined}
      aria-label={name}
      onMouseDown={cardProps?.onSelect}
      onContextMenu={cardProps?.onContextMenu}
    >
      <DeviceStrip name={name} kind="utility" collapsed={collapsed} onToggleCollapse={onToggleCollapse} />
      {!collapsed && <div className="part-face">{children}</div>}
    </section>
  );
}
