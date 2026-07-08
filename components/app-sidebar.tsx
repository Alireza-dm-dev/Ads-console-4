"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, useEffect, useCallback } from "react";
import {
  Check,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Search,
  Settings,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { navGroups, type NavItem } from "@/config/navigation";
import { setActiveBrandAction } from "@/app/(app)/brand-actions";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";

interface BrandOption {
  id: string;
  name: string;
  industry?: string | null;
}

interface AppSidebarProps {
  brands: BrandOption[];
  activeBrandId: string;
}

const brandGradients = [
  "linear-gradient(135deg, oklch(0.82 0.14 70), oklch(0.72 0.16 45))",
  "linear-gradient(135deg, oklch(0.78 0.14 170), oklch(0.62 0.14 155))",
  "linear-gradient(135deg, oklch(0.76 0.14 260), oklch(0.60 0.16 275))",
  "linear-gradient(135deg, oklch(0.76 0.16 305), oklch(0.60 0.18 320))",
  "linear-gradient(135deg, oklch(0.78 0.14 350), oklch(0.64 0.16 10))",
  "linear-gradient(135deg, oklch(0.80 0.12 200), oklch(0.64 0.14 220))",
  "linear-gradient(135deg, oklch(0.80 0.14 125), oklch(0.62 0.16 140))",
  "linear-gradient(135deg, oklch(0.78 0.12 30), oklch(0.62 0.14 15))",
] as const;

function getMonogram(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const dataSources = [
  { id: "ads", label: "Ads", tintVar: "--tint-google-ads" },
  { id: "ga4", label: "GA4", tintVar: "--tint-ga4" },
  { id: "sc", label: "SC", tintVar: "--tint-search-console" },
] as const;

function CollapseToggle() {
  const { toggleSidebar, state } = useSidebar();
  return (
    <button
      onClick={toggleSidebar}
      className={cn(
        "absolute top-[30px] -right-[13px] z-20",
        "flex size-[26px] items-center justify-center rounded-full",
        "bg-[var(--glass-surface-strong)] border border-[var(--glass-border-strong)]",
        "text-sidebar-foreground/60 hover:text-sidebar-foreground",
        "backdrop-blur-lg shadow-[0_6px_20px_-8px_var(--glass-shadow)]",
        "cursor-pointer transition-colors",
      )}
      title={state === "expanded" ? "Collapse" : "Expand"}
    >
      {state === "expanded" ? (
        <ChevronsLeft className="size-[15px]" />
      ) : (
        <ChevronsRight className="size-[15px]" />
      )}
    </button>
  );
}

function NavItemRow({ item, isActive }: { item: NavItem; isActive: boolean }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={item.href} />}
        isActive={isActive}
        tooltip={item.title}
        className={cn(
          "relative rounded-full px-3.5 py-2.5 text-sm font-medium",
          "text-sidebar-foreground/60",
          "hover:bg-[var(--glass-surface)] hover:text-sidebar-foreground",
          "transition-[background,color,box-shadow] duration-200",
          "data-active:bg-[oklch(0.80_0.12_255/16%)]",
          "data-active:text-sidebar-primary",
          "data-active:font-semibold",
          "data-active:shadow-[inset_0_0_0_1px_oklch(0.80_0.12_255/16%)]",
        )}
      >
        <span
          className={cn(
            "rounded-full bg-sidebar-primary shrink-0 transition-[width] duration-200",
            "h-1.5 shadow-[0_0_8px_var(--sidebar-accent-glow)]",
            "group-data-[collapsible=icon]:!w-0",
            isActive ? "w-1.5 -mr-0.5" : "w-0",
          )}
        />
        <item.icon className="!size-[18px]" />
        <span>{item.title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function BrandSwitcher({
  brands,
  activeBrandId,
}: {
  brands: BrandOption[];
  activeBrandId: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const activeBrand = brands.find((b) => b.id === activeBrandId) ?? brands[0];
  const monogram = activeBrand ? getMonogram(activeBrand.name) : "SM";

  const filtered = query
    ? brands.filter((b) =>
        b.name.toLowerCase().includes(query.toLowerCase()),
      )
    : brands;

  const handleSelect = useCallback(
    (brandId: string) => {
      if (brandId === activeBrandId) {
        setOpen(false);
        return;
      }
      const fd = new FormData();
      fd.set("brandId", brandId);
      setActiveBrandAction(fd);
      setOpen(false);
    },
    [activeBrandId],
  );

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger pill */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center rounded-full",
          "bg-[var(--glass-surface)] border border-[var(--glass-border)]",
          "hover:border-[var(--glass-highlight)] cursor-pointer transition-colors",
          "gap-2.5 py-1.5 px-2",
          "group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-1.5",
        )}
      >
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-[11px]",
            "bg-gradient-to-br from-[var(--tint-ai)] to-[var(--sidebar-primary)]",
            "text-[#0b0b12] font-bold text-sm",
            "shadow-[0_5px_16px_-5px_var(--sidebar-accent-glow)]",
          )}
        >
          {monogram}
        </span>
        <span
          className={cn(
            "min-w-0 overflow-hidden transition-[opacity,max-width] duration-200 text-left",
            "opacity-100 max-w-[150px]",
            "group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:max-w-0",
          )}
        >
          <span className="block text-[13.5px] font-semibold text-sidebar-foreground whitespace-nowrap">
            {activeBrand?.name ?? "Second Mind"}
          </span>
          {activeBrand?.industry && (
            <span className="block text-[10.5px] text-sidebar-foreground/45 whitespace-nowrap -mt-px">
              {activeBrand.industry}
            </span>
          )}
        </span>
        <span className="ml-auto shrink-0 text-sidebar-foreground/38 mr-1 group-data-[collapsible=icon]:hidden">
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-200",
              open && "rotate-180",
            )}
          />
        </span>
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className={cn(
            "absolute left-0 right-0 top-[calc(100%+6px)] z-50",
            "rounded-2xl overflow-hidden",
            "bg-[oklch(0.14_0.02_265/92%)] backdrop-blur-2xl",
            "border border-[var(--glass-border-strong)]",
            "shadow-[0_24px_60px_-12px_oklch(0.02_0.02_265/60%)]",
            "animate-in fade-in slide-in-from-top-2 duration-150",
          )}
        >
          {/* Search */}
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[var(--glass-border)]">
            <Search className="size-3.5 text-sidebar-foreground/38 shrink-0" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className={cn(
                "flex-1 bg-transparent text-[13px] text-sidebar-foreground",
                "placeholder:text-sidebar-foreground/30 outline-none",
              )}
            />
            <kbd className="text-[10px] font-mono text-sidebar-foreground/30 border border-[var(--glass-border)] rounded px-1 py-0.5">
              ⌘K
            </kbd>
          </div>

          {/* Brand list */}
          <div className="max-h-[280px] overflow-y-auto py-1.5">
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-center text-[12px] text-sidebar-foreground/38">
                No brands found
              </div>
            )}
            {filtered.map((brand, idx) => {
              const isActive = brand.id === activeBrandId;
              const gradientIdx =
                brands.findIndex((b) => b.id === brand.id) %
                brandGradients.length;
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => handleSelect(brand.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2",
                    "hover:bg-[oklch(1_0_0/8%)] transition-colors cursor-pointer",
                    "text-left",
                    isActive && "bg-[oklch(1_0_0/5%)]",
                  )}
                >
                  <span
                    className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] text-[#0b0b12] font-bold text-[12px]"
                    style={{ background: brandGradients[gradientIdx] }}
                  >
                    {getMonogram(brand.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-sidebar-foreground truncate">
                      {brand.name}
                    </span>
                    {brand.industry && (
                      <span className="block text-[10.5px] text-sidebar-foreground/40 truncate">
                        Client · {brand.industry}
                      </span>
                    )}
                  </span>
                  {isActive && (
                    <Check className="size-4 shrink-0 text-sidebar-primary" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function AppSidebar({ brands, activeBrandId }: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <Sidebar
      variant="floating"
      collapsible="icon"
      className={cn(
        "[&_[data-slot=sidebar-inner]]:bg-[var(--glass-surface-strong)]",
        "[&_[data-slot=sidebar-inner]]:backdrop-blur-[26px]",
        "[&_[data-slot=sidebar-inner]]:border",
        "[&_[data-slot=sidebar-inner]]:border-[var(--glass-border-strong)]",
        "[&_[data-slot=sidebar-inner]]:ring-0",
        "[&_[data-slot=sidebar-inner]]:shadow-[0_24px_60px_-28px_oklch(0.04_0.03_265/0.75),inset_0_1px_0_var(--glass-highlight)]",
      )}
    >
      <CollapseToggle />

      {/* ── Header: brand + search ── */}
      <SidebarHeader className="gap-3 border-none px-3.5 pt-4 pb-1">
        <BrandSwitcher brands={brands} activeBrandId={activeBrandId} />

        {/* Search — pill */}
        <div
          className={cn(
            "flex items-center rounded-full",
            "bg-[var(--glass-surface)] border border-[var(--glass-border)]",
            "hover:border-[var(--glass-highlight)] hover:text-sidebar-foreground/66",
            "text-sidebar-foreground/38 cursor-pointer transition-colors text-[13px]",
            "gap-2.5 px-3 py-2.5",
            "group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0",
          )}
        >
          <Search className="size-4 shrink-0" />
          <span
            className={cn(
              "flex-1 overflow-hidden whitespace-nowrap transition-[opacity,max-width] duration-200",
              "opacity-100 max-w-[180px]",
              "group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:max-w-0",
            )}
          >
            Search anything
          </span>
          <kbd
            className={cn(
              "text-[11px] font-mono text-sidebar-foreground/38",
              "border border-[var(--glass-border)] rounded-md px-1.5 py-0.5",
              "group-data-[collapsible=icon]:hidden",
            )}
          >
            ⌘K
          </kbd>
        </div>
      </SidebarHeader>

      {/* ── Flat navigation with divider ── */}
      <SidebarContent className="px-2">
        <SidebarGroup className="gap-0.5 py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {navGroups[0].items.map((item) => (
                <NavItemRow
                  key={item.href}
                  item={item}
                  isActive={
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`)
                  }
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="mx-3 bg-[var(--glass-border)] group-data-[collapsible=icon]:opacity-50" />

        <SidebarGroup className="gap-0.5 py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {navGroups[1].items.map((item) => (
                <NavItemRow
                  key={item.href}
                  item={item}
                  isActive={
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`)
                  }
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* ── Sources — horizontal pills ── */}
      <div className="mx-3.5 mb-2 flex flex-col gap-2 group-data-[collapsible=icon]:items-center">
        <div
          className={cn(
            "text-[10px] font-semibold tracking-[0.13em] uppercase font-mono",
            "text-sidebar-foreground/38 pl-1",
            "group-data-[collapsible=icon]:hidden",
          )}
        >
          Sources
        </div>
        <div className="flex flex-wrap gap-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          {dataSources.map((src) => (
            <div
              key={src.id}
              className={cn(
                "flex items-center gap-1.5 rounded-full",
                "text-[11px] font-semibold font-mono text-sidebar-foreground/60",
                "bg-[var(--glass-surface)] border border-[var(--glass-border)]",
                "px-2.5 py-1",
                "group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:border-none group-data-[collapsible=icon]:p-0",
              )}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{
                  background: `var(${src.tintVar})`,
                  boxShadow: `0 0 8px var(${src.tintVar})`,
                }}
              />
              <span
                className={cn(
                  "overflow-hidden transition-[opacity,max-width] duration-200",
                  "opacity-100 max-w-[60px]",
                  "group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:max-w-0",
                )}
              >
                {src.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Footer: user profile — pill ── */}
      <SidebarFooter className="border-none px-3.5 pb-4 pt-1">
        <div
          className={cn(
            "flex items-center rounded-full",
            "bg-[var(--glass-surface)] border border-[var(--glass-border)]",
            "gap-2.5 py-1.5 px-2",
            "group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-1.5",
          )}
        >
          <span
            className={cn(
              "flex size-[34px] shrink-0 items-center justify-center rounded-full",
              "bg-gradient-to-br from-[var(--tint-ga4)] to-[var(--tint-google-ads)]",
              "text-white font-semibold text-[12.5px]",
            )}
          >
            AM
          </span>
          <span
            className={cn(
              "flex flex-col min-w-0 overflow-hidden transition-[opacity,max-width] duration-200",
              "opacity-100 max-w-[140px]",
              "group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:max-w-0",
            )}
          >
            <span className="text-[13px] font-semibold text-sidebar-foreground whitespace-nowrap">
              Alex Morgan
            </span>
            <span className="text-[11px] text-sidebar-foreground/38 whitespace-nowrap mt-px">
              alex@agency.co
            </span>
          </span>
          <Link
            href="/settings"
            className={cn(
              "ml-auto shrink-0 text-sidebar-foreground/38",
              "hover:text-sidebar-foreground/60 cursor-pointer transition-colors mr-0.5",
              "group-data-[collapsible=icon]:hidden",
            )}
          >
            <Settings className="size-[17px]" />
          </Link>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
