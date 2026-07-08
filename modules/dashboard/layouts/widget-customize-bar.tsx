"use client";

import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check, EyeOff, GripVertical, Pencil, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DashboardWidgetConfig } from "../types";

interface WidgetCustomizeBarProps {
  widget: DashboardWidgetConfig;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (id: string, direction: "up" | "down") => void;
  onRename: (id: string, title: string) => void;
  onHide: (id: string) => void;
}

/**
 * The "you're editing this" strip shown above a widget in customize mode.
 *
 * Owns its own rename-draft state (so typing doesn't touch the dashboard's
 * override map until the user commits) and otherwise just forwards intent —
 * `DashboardWidgetBoard` decides what reordering or hiding actually means.
 */
export function WidgetCustomizeBar({ widget, canMoveUp, canMoveDown, onMove, onRename, onHide }: WidgetCustomizeBarProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(widget.title);

  function startRenaming() {
    setDraftTitle(widget.title);
    setIsRenaming(true);
  }

  function commitRename(event: FormEvent) {
    event.preventDefault();
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== widget.title) {
      onRename(widget.id, trimmed);
    }
    setIsRenaming(false);
  }

  function cancelRename() {
    setDraftTitle(widget.title);
    setIsRenaming(false);
  }

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-dashed border-[var(--glass-border)] bg-[var(--glass-surface)]/80 px-2 py-1.5 backdrop-blur-sm">
      {isRenaming ? (
        <form onSubmit={commitRename} className="flex flex-1 items-center gap-1.5">
          <Input
            autoFocus
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") cancelRename();
            }}
            aria-label={`Rename "${widget.title}"`}
            className="h-7 flex-1"
          />
          <Button type="submit" size="icon-xs" variant="ghost" aria-label="Save title">
            <Check className="size-3.5" />
          </Button>
          <Button type="button" size="icon-xs" variant="ghost" aria-label="Cancel rename" onClick={cancelRename}>
            <X className="size-3.5" />
          </Button>
        </form>
      ) : (
        <>
          <span aria-hidden="true" className="flex shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground">
            <GripVertical className="size-3.5 cursor-grab" />
          </span>
          <span className="sr-only">Drag handle. Drag and drop reordering coming soon.</span>
          <span className="flex-1 truncate text-xs font-medium text-muted-foreground">{widget.title}</span>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={`Rename "${widget.title}"`}
            onClick={startRenaming}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={`Move "${widget.title}" up`}
            disabled={!canMoveUp}
            onClick={() => onMove(widget.id, "up")}
          >
            <ArrowUp className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={`Move "${widget.title}" down`}
            disabled={!canMoveDown}
            onClick={() => onMove(widget.id, "down")}
          >
            <ArrowDown className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={`Hide "${widget.title}"`}
            onClick={() => onHide(widget.id)}
          >
            <EyeOff className="size-3.5" />
          </Button>
        </>
      )}
    </div>
  );
}
