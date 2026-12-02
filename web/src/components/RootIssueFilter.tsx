import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTaskboardI18n } from "../i18n";
import { listenForMenuViewportChange, listenForOutsidePointerDown } from "../menuEvents";
import type { Task } from "../types";
import { IssuePickerContent } from "./IssueRelations";
import { LinearIcon } from "./LinearIcon";
import { RelationIcon } from "./SemanticIcons";

export function RootIssueFilter({ roots, selected, onChange }: {
  roots: Task[];
  selected: Task | null;
  onChange: (task: Task | null) => void;
}) {
  const { text } = useTaskboardI18n();
  const label = text("根议题", "Root issue");
  const menuId = useId();
  const controlRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!position) return;
    const close = () => setPosition(null);
    const stopOutside = listenForOutsidePointerDown([controlRef, menuRef], close);
    const stopViewport = listenForMenuViewportChange(menuRef, close);
    return () => {
      stopOutside();
      stopViewport();
    };
  }, [position]);

  return (
    <div className={`root-issue-filter${selected ? " is-selected" : ""}`} ref={controlRef}>
      <button
        className="root-issue-filter-trigger"
        ref={triggerRef}
        type="button"
        aria-label={selected ? `${label} · ${selected.identifier} ${selected.title}` : label}
        aria-haspopup="dialog"
        aria-expanded={Boolean(position)}
        aria-controls={position ? menuId : undefined}
        title={selected ? `${selected.identifier} · ${selected.title}` : label}
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const menuWidth = Math.min(360, window.innerWidth - 32);
          setPosition(position ? null : {
            top: bounds.bottom + 6,
            left: Math.max(16, Math.min(bounds.left, window.innerWidth - menuWidth - 16)),
          });
        }}
      >
        <RelationIcon size={14} />
        <span>{selected ? selected.identifier : label}</span>
      </button>
      {selected && (
        <button
          className="root-issue-filter-clear"
          type="button"
          aria-label={text("清除根议题筛选", "Clear root issue filter")}
          title={text("清除根议题筛选", "Clear root issue filter")}
          onClick={() => {
            setPosition(null);
            onChange(null);
            triggerRef.current?.focus();
          }}
        >
          <LinearIcon name="close" />
        </button>
      )}
      {position && createPortal(
        <div
          className="issue-relation-popover root-issue-filter-popover"
          id={menuId}
          ref={menuRef}
          role="dialog"
          aria-label={label}
          style={position}
        >
          <IssuePickerContent
            candidates={roots}
            selectedIds={selected ? new Set([selected.id]) : undefined}
            searchLabel={text("搜索根议题编号或标题…", "Search root issue ID or title…")}
            onSelect={(task) => {
              setPosition(null);
              onChange(task);
              triggerRef.current?.focus();
            }}
            onEscape={() => {
              setPosition(null);
              triggerRef.current?.focus();
            }}
          />
        </div>,
        document.body,
      )}
    </div>
  );
}
