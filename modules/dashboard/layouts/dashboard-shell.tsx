/**
 * Outermost dashboard layout: the atmospheric "Night Ops Command Deck"
 * backdrop plus a constrained content column.
 *
 * Applies `dashboard-shell dark` so the dashboard renders in its own dark,
 * glassmorphic register without changing the rest of the app (which stays
 * light-mode) — `dark` reuses the existing dark palette so Card/Badge/Button
 * read correctly here with no per-component overrides, and `.dashboard-shell`
 * layers in the atmosphere/glass/tint custom properties from `globals.css`.
 */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="dashboard-shell dark relative isolate min-h-full overflow-hidden bg-background text-foreground">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 -left-48 size-[34rem] rounded-full bg-[var(--atmosphere-glow-1)] blur-3xl" />
        <div className="absolute -top-40 -right-40 size-[30rem] rounded-full bg-[var(--atmosphere-glow-2)] blur-3xl" />
        <div className="absolute bottom-[-14rem] left-[-10rem] size-[28rem] rounded-full bg-[var(--atmosphere-glow-3)] blur-3xl" />
        <div className="absolute right-[-8rem] bottom-[-16rem] size-[32rem] rounded-full bg-[var(--atmosphere-glow-4)] blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6 lg:gap-8 lg:px-10 lg:py-10">
        {children}
      </div>
    </div>
  );
}
