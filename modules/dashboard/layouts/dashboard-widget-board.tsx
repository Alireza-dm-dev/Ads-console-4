"use client";

import { useMemo, useState } from "react";
import { LayoutGrid, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DashboardSection } from "./dashboard-section";
import type { DashboardWidgetConfig, WidgetOverrides, WidgetSection } from "../types";
import type { DataTableData, InsightPromptCardData, MetricCardData, QueryComparisonRow } from "../mock-data";

/** Layers a user's `visible` / `order` / `title` edits onto the default registry — the same shape a `DashboardWidget` row would carry. */
function withOverrides(widgets: DashboardWidgetConfig[], overrides: WidgetOverrides): DashboardWidgetConfig[] {
  return widgets.map((widget) => {
    const override = overrides[widget.id];
    if (!override) return widget;
    return {
      ...widget,
      ...(override.title !== undefined ? { title: override.title } : {}),
      ...(override.visible !== undefined ? { visible: override.visible } : {}),
      ...(override.order !== undefined ? { order: override.order } : {}),
    };
  });
}

/**
 * Owns the dashboard's customization state (show/hide, reorder, rename) and
 * lays out every section in `sectionOrder` from `registry`.
 *
 * The registry stays the "default layout"; edits live separately as
 * `WidgetOverrides` keyed by widget id — exactly the three columns
 * (`visible`, `order`, `title`) a real `DashboardWidget` row already has, so
 * wiring this up to a per-user saved layout later only changes where the
 * overrides come from and go to (a database query/mutation instead of this
 * component's state), not how they're applied or edited. Edits live for the
 * session only at this mock-data stage — saving them is the database-backed
 * follow-up the roadmap already accounts for.
 */
export function DashboardWidgetBoard({
  registry,
  sectionOrder,
  liveMetricCards,
  liveTableData,
  liveComparisonRows,
  liveInsightCards,
  brandName,
}: {
  registry: DashboardWidgetConfig[];
  sectionOrder: WidgetSection[];
  liveMetricCards?: Record<string, MetricCardData>;
  liveTableData?: Record<string, DataTableData>;
  liveComparisonRows?: QueryComparisonRow[];
  liveInsightCards?: InsightPromptCardData[];
  brandName?: string;
}) {
  const [overrides, setOverrides] = useState<WidgetOverrides>({});
  const [isCustomizing, setIsCustomizing] = useState(false);

  const widgets = useMemo(() => withOverrides(registry, overrides), [registry, overrides]);
  const hasEdits = Object.keys(overrides).length > 0;

  /**
   * Swaps the resolved `order` values of two visible, same-section content
   * widgets — the shared primitive behind both the move up/down buttons and
   * drag-and-drop reordering. Returns early without mutating state if either
   * ID is unknown, both IDs are identical, either widget is hidden, either is
   * a `section_header`, or the widgets belong to different sections.
   */
  function swapWidgets(idA: string, idB: string) {
    if (idA === idB) return;
    setOverrides((prev) => {
      const a = widgets.find((w) => w.id === idA);
      const b = widgets.find((w) => w.id === idB);
      if (!a || !b) return prev;
      if (!a.visible || !b.visible) return prev;
      if (a.type === "section_header" || b.type === "section_header") return prev;
      if (a.section !== b.section) return prev;
      return {
        ...prev,
        [idA]: { ...prev[idA], order: b.order },
        [idB]: { ...prev[idB], order: a.order },
      };
    });
  }

  function moveWidget(id: string, direction: "up" | "down") {
    const widget = widgets.find((entry) => entry.id === id);
    if (!widget) return;

    const siblings = widgets
      .filter((entry) => entry.section === widget.section && entry.type !== "section_header" && entry.visible)
      .sort((a, b) => a.order - b.order);
    const index = siblings.findIndex((entry) => entry.id === id);
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (index === -1 || swapIndex < 0 || swapIndex >= siblings.length) return;

    swapWidgets(id, siblings[swapIndex].id);
  }

  function setWidgetVisible(id: string, visible: boolean) {
    setOverrides((prev) => ({ ...prev, [id]: { ...prev[id], visible } }));
  }

  function renameWidget(id: string, title: string) {
    setOverrides((prev) => ({ ...prev, [id]: { ...prev[id], title } }));
  }

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LayoutGrid className="size-4 shrink-0" />
          <span>
            {isCustomizing
              ? "Use each widget's bar to rename, reorder, or hide it — hidden widgets can be brought back from the strip at the end of their section."
              : "Customize layout to show or hide widgets, reorder them, or rename their titles for this session."}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {hasEdits && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setOverrides({})}>
              <RotateCcw className="size-3.5" />
              Reset to default
            </Button>
          )}
          <Button
            type="button"
            variant={isCustomizing ? "default" : "outline"}
            size="sm"
            aria-pressed={isCustomizing}
            onClick={() => setIsCustomizing((value) => !value)}
          >
            {isCustomizing ? "Done customizing" : "Customize layout"}
          </Button>
        </div>
      </div>

      {sectionOrder.map((section) => (
        <DashboardSection
          key={section}
          widgets={widgets.filter((widget) => widget.section === section)}
          editMode={isCustomizing}
          onMoveWidget={moveWidget}
          onSwapWidgets={swapWidgets}
          onSetWidgetVisible={setWidgetVisible}
          onRenameWidget={renameWidget}
          liveMetricCards={liveMetricCards}
          liveTableData={liveTableData}
          liveComparisonRows={liveComparisonRows}
          liveInsightCards={liveInsightCards}
          brandName={brandName}
        />
      ))}
    </div>
  );
}
