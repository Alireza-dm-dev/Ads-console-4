"use client";

import { useState } from "react";
import { Eye } from "lucide-react";

import { cn } from "@/lib/utils";
import { WidgetRenderer } from "../widgets";
import type { DashboardWidgetConfig, WidgetSize } from "../types";
import type { DataTableData, InsightPromptCardData, MetricCardData, QueryComparisonRow } from "../mock-data";
import { WidgetCustomizeBar } from "./widget-customize-bar";

/**
 * Each widget's `size` maps to a span on a 12-column grid — the one place
 * that turns "size" into actual layout. `sm` (metric cards) packs four per
 * row on desktop; `md` (insight cards) three; `lg` (tables) two side by side
 * to cut down on vertical scrolling; `full` (headers, the comparison table)
 * spans the whole section.
 */
const widgetSizeColSpanClassName: Record<WidgetSize, string> = {
  sm: "col-span-12 sm:col-span-6 lg:col-span-4 xl:col-span-3",
  md: "col-span-12 lg:col-span-6 xl:col-span-4",
  lg: "col-span-12 xl:col-span-6",
  full: "col-span-12",
};

interface DashboardSectionProps {
  widgets: DashboardWidgetConfig[];
  className?: string;
  /** When true, every content widget gets a customize bar and hidden widgets surface in a restore strip. */
  editMode?: boolean;
  onMoveWidget?: (id: string, direction: "up" | "down") => void;
  onSwapWidgets?: (idA: string, idB: string) => void;
  onSetWidgetVisible?: (id: string, visible: boolean) => void;
  onRenameWidget?: (id: string, title: string) => void;
  liveMetricCards?: Record<string, MetricCardData>;
  liveTableData?: Record<string, DataTableData>;
  liveComparisonRows?: QueryComparisonRow[];
  liveInsightCards?: InsightPromptCardData[];
  brandName?: string;
}

/**
 * Groups and renders one section's widgets as a glass panel.
 *
 * Content widgets are filtered by `visible`, sorted by `order`, and laid out
 * by `size` — exactly how a database-backed per-user layout would behave once
 * `Dashboard` / `DashboardWidget` rows replace the static registry. In
 * `editMode`, this is also where the customization controls live: each
 * visible widget gets a `WidgetCustomizeBar` (rename / reorder / hide), and
 * anything hidden resurfaces as a "show again" chip below the grid.
 */
export function DashboardSection({
  widgets,
  className,
  editMode = false,
  onMoveWidget,
  onSwapWidgets,
  onSetWidgetVisible,
  onRenameWidget,
  liveMetricCards,
  liveTableData,
  liveComparisonRows,
  liveInsightCards,
  brandName,
}: DashboardSectionProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const headerWidget = widgets.find((widget) => widget.type === "section_header");
  const contentWidgets = widgets.filter((widget) => widget.type !== "section_header");
  const visibleWidgets = contentWidgets.filter((widget) => widget.visible).sort((a, b) => a.order - b.order);
  const hiddenWidgets = contentWidgets.filter((widget) => !widget.visible);

  const showCustomizeControls = editMode && onMoveWidget && onSetWidgetVisible && onRenameWidget;
  const showHiddenStrip = hiddenWidgets.length > 0 && onSetWidgetVisible;

  if (visibleWidgets.length === 0 && !showHiddenStrip) return null;

  return (
    <section
      aria-label={headerWidget?.title ?? "Dashboard section"}
      className={cn(
        "rounded-3xl border border-[var(--glass-border)] bg-[var(--glass-surface)]",
        "p-4 shadow-[0_24px_60px_-24px_var(--glass-shadow)] backdrop-blur-xl sm:p-6",
        className,
      )}
    >
      {headerWidget && <WidgetRenderer widget={headerWidget} liveMetricCards={liveMetricCards} liveTableData={liveTableData} liveComparisonRows={liveComparisonRows} liveInsightCards={liveInsightCards} brandName={brandName} />}

      {visibleWidgets.length > 0 && (
        <div className={cn("grid grid-cols-12 gap-4", headerWidget && "mt-4")}>
          {visibleWidgets.map((widget, index) =>
            showCustomizeControls ? (
              <div
                key={widget.id}
                draggable={!!onSwapWidgets}
                onDragStart={
                  onSwapWidgets
                    ? (e) => {
                        setDraggedId(widget.id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", widget.id);
                      }
                    : undefined
                }
                onDragOver={
                  onSwapWidgets
                    ? (e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverId !== widget.id) setDragOverId(widget.id);
                      }
                    : undefined
                }
                onDragLeave={
                  onSwapWidgets
                    ? (e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setDragOverId(null);
                        }
                      }
                    : undefined
                }
                onDrop={
                  onSwapWidgets
                    ? (e) => {
                        e.preventDefault();
                        if (draggedId && draggedId !== widget.id) {
                          onSwapWidgets(draggedId, widget.id);
                        }
                        setDraggedId(null);
                        setDragOverId(null);
                      }
                    : undefined
                }
                onDragEnd={
                  onSwapWidgets
                    ? () => {
                        setDraggedId(null);
                        setDragOverId(null);
                      }
                    : undefined
                }
                className={cn(
                  "flex flex-col gap-2",
                  widgetSizeColSpanClassName[widget.size],
                  onSwapWidgets && "cursor-grab active:cursor-grabbing",
                  draggedId === widget.id && "opacity-50",
                  dragOverId === widget.id && draggedId !== widget.id && "rounded-2xl ring-2 ring-primary",
                )}
              >
                <WidgetCustomizeBar
                  widget={widget}
                  canMoveUp={index > 0}
                  canMoveDown={index < visibleWidgets.length - 1}
                  onMove={onMoveWidget!}
                  onRename={onRenameWidget!}
                  onHide={(id) => onSetWidgetVisible!(id, false)}
                />
                <WidgetRenderer widget={widget} liveMetricCards={liveMetricCards} liveTableData={liveTableData} liveComparisonRows={liveComparisonRows} liveInsightCards={liveInsightCards} brandName={brandName} />
              </div>
            ) : (
              <div key={widget.id} className={widgetSizeColSpanClassName[widget.size]}>
                <WidgetRenderer widget={widget} liveMetricCards={liveMetricCards} liveTableData={liveTableData} liveComparisonRows={liveComparisonRows} liveInsightCards={liveInsightCards} brandName={brandName} />
              </div>
            ),
          )}
        </div>
      )}

      {showHiddenStrip && (
        <div className={cn(
          "mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-3",
          editMode
            ? "border-border bg-muted/40"
            : "border-[var(--glass-border)] bg-[var(--glass-surface)]",
        )}>
          <span className={cn(
            "text-xs font-medium tracking-wide uppercase",
            editMode ? "text-foreground" : "text-muted-foreground/50",
          )}>
            {editMode ? "Hidden in this section" : "More metrics"}
          </span>
          {hiddenWidgets.map((widget) => (
            <button
              key={widget.id}
              type="button"
              onClick={() => onSetWidgetVisible!(widget.id, true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <Eye className="size-3" />
              {widget.title}
              {widget.source && <span className="text-muted-foreground/40">· {widget.source}</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
