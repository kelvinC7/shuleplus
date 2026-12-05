"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CalendarDays,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  Package,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { PlatformPageLayout } from "@/components/platform-page-layout";
import { StatCard, StatsGrid } from "@/components/stat-card";
import { useAcademicPeriod } from "@/contexts/academic-period-context";
import { useAuth } from "@/contexts/auth-context";
import {
  exportToExcel,
  exportToPdf,
  type ExportColumn,
} from "@/lib/export-utils";
import { cn } from "@/lib/utils";
import { uniformApi } from "@/services/uniform-api";
import type { Fabric, FabricIssue, FabricPurchase } from "@/types";
import { matchesAcademicPeriod } from "@/modules/fabric/fabric-utils";

interface FabricReportRow {
  fabricId: string;
  fabricName: string;
  fabricType: string;
  metersIn: number;
  unitCostIn: number;
  totalCostBought: number;
  metersOut: number;
  unitCostOut: number;
  totalValueIssued: number;
  openingStock: number;
  totalMetersIn: number;
  totalMetersOut: number;
  totalRemain: number;
  remainingStockValue: number;
  lowStock: boolean;
}

interface FabricFilters {
  search: string;
  year: string;
  term: string;
  week: string;
  fabricName: string;
  category: string;
  purchaseFrom: string;
  purchaseTo: string;
  issueFrom: string;
  issueTo: string;
}

const EMPTY_FILTERS: FabricFilters = {
  search: "",
  year: "",
  term: "",
  week: "",
  fabricName: "",
  category: "",
  purchaseFrom: "",
  purchaseTo: "",
  issueFrom: "",
  issueTo: "",
};

function toDateInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function weekRange(value: string): { from: string; to: string } | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const simple = new Date(year, 0, 1 + (week - 1) * 7);
  const dow = simple.getDay() === 0 ? 7 : simple.getDay();
  const monday = new Date(simple);
  monday.setDate(simple.getDate() - dow + 1);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { from: toDateInput(monday), to: toDateInput(sunday) };
}

function weekLabel(value: string) {
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  const range = weekRange(value);
  if (!match || !range) return "";
  return `Week ${Number(match[2])} · ${range.from} to ${range.to}`;
}

function fmtMeters(value: unknown) {
  const n = Number(value ?? 0);
  const rounded = Math.round(n * 100) / 100;
  return `${rounded.toLocaleString()} m`;
}

function fmtMoney(value: unknown) {
  const n = Number(value ?? 0);
  const sign = n < 0 ? "-" : "";
  return `${sign}RWF ${Math.abs(Math.round(n)).toLocaleString()}`;
}

function inDateRange(dateValue: string | null | undefined, from: string, to: string) {
  if (!from && !to) return true;
  if (!dateValue) return false;
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return false;
  if (from) {
    const f = new Date(from);
    f.setHours(0, 0, 0, 0);
    if (d < f) return false;
  }
  if (to) {
    const t = new Date(to);
    t.setHours(23, 59, 59, 999);
    if (d > t) return false;
  }
  return true;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function FabricReportsView() {
  const { user, summary } = useAuth();
  const { settings } = useAcademicPeriod();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus Uniforms";

  const [fabrics, setFabrics] = useState<Fabric[]>([]);
  const [purchases, setPurchases] = useState<FabricPurchase[]>([]);
  const [issues, setIssues] = useState<FabricIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);
  const [filters, setFilters] = useState<FabricFilters>(EMPTY_FILTERS);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [selected, setSelected] = useState<FabricReportRow | null>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await uniformApi.fabrics.summary();
      setFabrics(Array.isArray(data?.fabrics) ? data.fabrics : []);
      setPurchases(Array.isArray(data?.purchases) ? data.purchases : []);
      setIssues(Array.isArray(data?.issues) ? data.issues : []);
    } catch {
      toast.error("Failed to load fabric general report");
      setFabrics([]);
      setPurchases([]);
      setIssues([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function patch(p: Partial<FabricFilters>) {
    setFilters((current) => ({ ...current, ...p }));
  }

  function applyWeek(value: string) {
    setFilters((current) => {
      if (!value) {
        const prev = current.week ? weekRange(current.week) : null;
        const matchesPrev =
          prev &&
          current.purchaseFrom === prev.from &&
          current.purchaseTo === prev.to &&
          current.issueFrom === prev.from &&
          current.issueTo === prev.to;
        return matchesPrev
          ? {
              ...current,
              week: "",
              purchaseFrom: "",
              purchaseTo: "",
              issueFrom: "",
              issueTo: "",
            }
          : { ...current, week: "" };
      }
      const range = weekRange(value);
      if (!range) return { ...current, week: value };
      return {
        ...current,
        week: value,
        purchaseFrom: range.from,
        purchaseTo: range.to,
        issueFrom: range.from,
        issueTo: range.to,
      };
    });
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
    setShowMoreFilters(false);
  }

  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const fabricName = filters.fabricName.trim().toLowerCase();
    const category = filters.category.trim().toLowerCase();
    const hasPeriod =
      Boolean(filters.week) ||
      Boolean(filters.purchaseFrom) ||
      Boolean(filters.purchaseTo) ||
      Boolean(filters.issueFrom) ||
      Boolean(filters.issueTo) ||
      Boolean(filters.year) ||
      Boolean(filters.term);

    return fabrics
      .map((fabric) => {
        const fabricPurchases = purchases.filter((p) => p.fabricId === fabric.id);
        const fabricIssues = issues.filter((i) => i.fabricId === fabric.id);

        const purchasesInPeriod = fabricPurchases.filter(
          (p) =>
            inDateRange(p.purchaseDate, filters.purchaseFrom, filters.purchaseTo) &&
            matchesAcademicPeriod(p.purchaseDate, filters.year, filters.term),
        );
        const issuesInPeriod = fabricIssues.filter(
          (i) =>
            inDateRange(i.issuedAt, filters.issueFrom, filters.issueTo) &&
            matchesAcademicPeriod(i.issuedAt, filters.year, filters.term),
        );

        const metersIn = purchasesInPeriod.reduce((s, p) => s + Number(p.meters ?? 0), 0);
        const totalCostBought = purchasesInPeriod.reduce((s, p) => s + Number(p.cost ?? 0), 0);
        const metersOut = issuesInPeriod.reduce((s, i) => s + Number(i.meters ?? 0), 0);

        const allPurchaseMeters = fabricPurchases.reduce((s, p) => s + Number(p.meters ?? 0), 0);
        const allPurchaseCost = fabricPurchases.reduce((s, p) => s + Number(p.cost ?? 0), 0);
        const weightedAvgCost =
          allPurchaseMeters > 0
            ? allPurchaseCost / allPurchaseMeters
            : Number(fabric.cost ?? 0);

        const unitCostIn = metersIn > 0 ? totalCostBought / metersIn : weightedAvgCost;
        const unitCostOut = weightedAvgCost;
        const totalValueIssued = metersOut * unitCostOut;

        const currentRemaining = Number(fabric.metersRemaining ?? 0);
        const totalRemain = currentRemaining;
        const openingStock = Math.max(0, totalRemain - metersIn + metersOut);
        const totalMetersIn = metersIn;
        const totalMetersOut = metersOut;
        const remainingStockValue = totalRemain * weightedAvgCost;
        const fabricType = fabric.quality || fabric.color || "—";

        return {
          fabricId: fabric.id,
          fabricName: fabric.name,
          fabricType,
          metersIn,
          unitCostIn,
          totalCostBought,
          metersOut,
          unitCostOut,
          totalValueIssued,
          openingStock,
          totalMetersIn,
          totalMetersOut,
          totalRemain,
          remainingStockValue,
          lowStock: totalRemain > 0 && totalRemain < 50,
        } satisfies FabricReportRow;
      })
      .filter((row) => {
        if (fabricName && !row.fabricName.toLowerCase().includes(fabricName)) return false;
        if (category && !row.fabricType.toLowerCase().includes(category)) return false;
        if (
          search &&
          !`${row.fabricName} ${row.fabricType}`.toLowerCase().includes(search)
        )
          return false;
        if (
          hasPeriod &&
          row.metersIn === 0 &&
          row.metersOut === 0 &&
          row.totalRemain === 0 &&
          row.openingStock === 0
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.fabricName.localeCompare(b.fabricName));
  }, [fabrics, purchases, issues, filters]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, row) => ({
        metersIn: acc.metersIn + row.metersIn,
        totalCostBought: acc.totalCostBought + row.totalCostBought,
        metersOut: acc.metersOut + row.metersOut,
        totalValueIssued: acc.totalValueIssued + row.totalValueIssued,
        openingStock: acc.openingStock + row.openingStock,
        totalMetersIn: acc.totalMetersIn + row.totalMetersIn,
        totalMetersOut: acc.totalMetersOut + row.totalMetersOut,
        totalRemain: acc.totalRemain + row.totalRemain,
        remainingStockValue: acc.remainingStockValue + row.remainingStockValue,
      }),
      {
        metersIn: 0,
        totalCostBought: 0,
        metersOut: 0,
        totalValueIssued: 0,
        openingStock: 0,
        totalMetersIn: 0,
        totalMetersOut: 0,
        totalRemain: 0,
        remainingStockValue: 0,
      },
    );
  }, [rows]);

  const periodLabel = useMemo(() => {
    const parts: string[] = [];
    if (filters.year) parts.push(filters.year);
    if (filters.term) parts.push(filters.term);
    if (filters.week) {
      parts.push(weekLabel(filters.week) || `Week ${filters.week}`);
    } else {
      if (filters.purchaseFrom || filters.purchaseTo)
        parts.push(`Purchases ${filters.purchaseFrom || "…"} to ${filters.purchaseTo || "…"}`);
      if (filters.issueFrom || filters.issueTo)
        parts.push(`Issues ${filters.issueFrom || "…"} to ${filters.issueTo || "…"}`);
    }
    if (filters.fabricName) parts.push(`Fabric: ${filters.fabricName}`);
    if (filters.category) parts.push(`Category: ${filters.category}`);
    return parts.length ? parts.join(" · ") : "All periods";
  }, [filters]);

  const exportColumns: ExportColumn[] = useMemo(
    () => [
      { header: "Fabric Name", accessor: "fabricName", group: "Fabric Information", format: "text" },
      { header: "Type / Category", accessor: "fabricType", group: "Fabric Information", format: "text" },
      { header: "Meters In", accessor: "metersIn", group: "Fabric In", format: "text", align: "right" },
      { header: "Unit Cost / m", accessor: "unitCostIn", group: "Fabric In", format: "money", align: "right" },
      { header: "Total Cost Bought", accessor: "totalCostBought", group: "Fabric In", format: "money", align: "right" },
      { header: "Meters Out", accessor: "metersOut", group: "Fabric Out", format: "text", align: "right" },
      { header: "Unit Cost / m", accessor: "unitCostOut", group: "Fabric Out", format: "money", align: "right" },
      { header: "Total Value Issued", accessor: "totalValueIssued", group: "Fabric Out", format: "money", align: "right" },
      { header: "Opening Stock", accessor: "openingStock", group: "Stock Summary", format: "text", align: "right" },
      { header: "Total Meters In", accessor: "totalMetersIn", group: "Stock Summary", format: "text", align: "right" },
      { header: "Total Meters Out", accessor: "totalMetersOut", group: "Stock Summary", format: "text", align: "right" },
      { header: "Total Remain", accessor: "totalRemain", group: "Stock Summary", format: "text", align: "right" },
      { header: "Remaining Stock Value", accessor: "remainingStockValue", group: "Stock Summary", format: "money", align: "right" },
    ],
    [],
  );

  const exportRows = useMemo(
    () =>
      rows.map((r) => ({
        ...r,
        metersIn: fmtMeters(r.metersIn),
        metersOut: fmtMeters(r.metersOut),
        openingStock: fmtMeters(r.openingStock),
        totalMetersIn: fmtMeters(r.totalMetersIn),
        totalMetersOut: fmtMeters(r.totalMetersOut),
        totalRemain: fmtMeters(r.totalRemain),
      })),
    [rows],
  );

  const exportTotals = useMemo(
    () => ({
      fabricName: "GRAND TOTAL",
      fabricType: `${rows.length} fabric${rows.length === 1 ? "" : "s"}`,
      metersIn: fmtMeters(totals.metersIn),
      unitCostIn: totals.metersIn > 0 ? totals.totalCostBought / totals.metersIn : 0,
      totalCostBought: totals.totalCostBought,
      metersOut: fmtMeters(totals.metersOut),
      unitCostOut: totals.metersOut > 0 ? totals.totalValueIssued / totals.metersOut : 0,
      totalValueIssued: totals.totalValueIssued,
      openingStock: fmtMeters(totals.openingStock),
      totalMetersIn: fmtMeters(totals.totalMetersIn),
      totalMetersOut: fmtMeters(totals.totalMetersOut),
      totalRemain: fmtMeters(totals.totalRemain),
      remainingStockValue: totals.remainingStockValue,
    }),
    [rows.length, totals],
  );

  async function handlePdf() {
    if (!rows.length) return;
    setExporting("pdf");
    try {
      await exportToPdf({
        title: "Fabric General Report",
        subtitle: `${orgName} · ${periodLabel}`,
        organizationName: orgName,
        userName: user?.email,
        columns: exportColumns,
        data: exportRows as unknown as Record<string, unknown>[],
        totals: exportTotals,
        summary: [
          { label: "Meters In", value: fmtMeters(totals.metersIn) },
          { label: "Meters Out", value: fmtMeters(totals.metersOut) },
          { label: "Remaining", value: fmtMeters(totals.totalRemain) },
          { label: "Purchase Cost", value: fmtMoney(totals.totalCostBought) },
          { label: "Stock Value", value: fmtMoney(totals.remainingStockValue) },
        ],
        fileName: `${orgName}_fabric_general_report`,
        orientation: "landscape",
      });
      toast.success("Fabric report PDF exported");
    } catch {
      toast.error("PDF export failed");
    } finally {
      setExporting(null);
    }
  }

  function handleExcel() {
    if (!rows.length) return;
    setExporting("excel");
    try {
      exportToExcel({
        title: "Fabric General Report",
        subtitle: `${orgName} · ${periodLabel}`,
        organizationName: orgName,
        userName: user?.email,
        columns: exportColumns,
        data: exportRows as unknown as Record<string, unknown>[],
        totals: exportTotals,
        fileName: `${orgName}_fabric_general_report`,
        sheetName: "Fabric Report",
      });
      toast.success("Fabric report Excel exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  function handlePrint() {
    if (!rows.length) return;
    const win = window.open("", "_blank", "width=1400,height=900");
    if (!win) {
      toast.error("Allow pop-ups to print the report");
      return;
    }
    win.document.write(buildPrintHtml(rows, totals, orgName, periodLabel));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 350);
  }

  const activeFilterCount = [
    filters.search, filters.year, filters.term, filters.week,
    filters.fabricName, filters.category,
    filters.purchaseFrom, filters.purchaseTo, filters.issueFrom, filters.issueTo,
  ].filter(Boolean).length;

  const lowStockCount = rows.filter((r) => r.lowStock).length;

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const selectedDetails = useMemo(() => {
    if (!selected) return { purchases: [] as FabricPurchase[], issues: [] as FabricIssue[] };
    const fp = purchases.filter((p) => p.fabricId === selected.fabricId && inDateRange(p.purchaseDate, filters.purchaseFrom, filters.purchaseTo) && matchesAcademicPeriod(p.purchaseDate, filters.year, filters.term));
    const fi = issues.filter((i) => i.fabricId === selected.fabricId && inDateRange(i.issuedAt, filters.issueFrom, filters.issueTo) && matchesAcademicPeriod(i.issuedAt, filters.year, filters.term));
    return { purchases: fp, issues: fi };
  }, [selected, purchases, issues, filters]);

  return (
    <PlatformPageLayout
      title="Fabric General Report"
      subtitle="One combined view of fabric in, fabric out, stock and value across all fabric records."
    >
      <div className="space-y-4">
        <StatsGrid columns={6}>
          <StatCard variant="compact" label="Meters Purchased" value={fmtMeters(totals.metersIn)} hint="Fabric in (filtered period)" icon={<Layers size={20} strokeWidth={1.75} />} />
          <StatCard variant="compact" label="Meters Issued" value={fmtMeters(totals.metersOut)} hint="Fabric out (filtered period)" icon={<TrendingDown size={20} strokeWidth={1.75} />} />
          <StatCard variant="compact" label="Remaining Meters" value={fmtMeters(totals.totalRemain)} hint={lowStockCount > 0 ? `${lowStockCount} low-stock item${lowStockCount === 1 ? "" : "s"}` : "Current stock on hand"} icon={<Boxes size={20} strokeWidth={1.75} />} valueClassName={lowStockCount > 0 ? "text-amber-700" : "text-navy"} />
          <StatCard variant="compact" label="Purchase Cost" value={fmtMoney(totals.totalCostBought)} hint="Total cost bought" icon={<Wallet size={20} strokeWidth={1.75} />} />
          <StatCard variant="compact" label="Value Issued" value={fmtMoney(totals.totalValueIssued)} hint="Fabric issued value" icon={<TrendingUp size={20} strokeWidth={1.75} />} />
          <StatCard variant="compact" label="Stock Value" value={fmtMoney(totals.remainingStockValue)} hint="Remaining stock value" icon={<Package size={20} strokeWidth={1.75} />} />
        </StatsGrid>

        <section className="rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy/5 text-navy"><Filter className="h-4 w-4" /></span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-navy">Report filters</p>
                <p className="text-[11px] text-muted">Use week or custom purchase/issue dates in more filters.</p>
              </div>
            </div>
            {activeFilterCount > 0 ? (
              <span className="rounded-full bg-primary/15 px-2.5 py-1 text-[10px] font-bold text-navy">{activeFilterCount} active filter{activeFilterCount === 1 ? "" : "s"}</span>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block min-w-0 xl:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Search</span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input className="input !rounded-lg pl-9" value={filters.search} onChange={(e) => patch({ search: e.target.value })} placeholder="Search fabric name or type…" />
                {filters.search ? <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-navy" onClick={() => patch({ search: "" })} aria-label="Clear search"><X className="h-3.5 w-3.5" /></button> : null}
              </div>
            </label>

            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Academic year</span>
              <select className="input !rounded-lg !py-2" value={filters.year} onChange={(e) => patch({ year: e.target.value })}>
                <option value="">All years</option>
                {settings.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>

            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Term</span>
              <select className="input !rounded-lg !py-2" value={filters.term} onChange={(e) => patch({ term: e.target.value })}>
                <option value="">All terms</option>
                {settings.terms.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>

            <label className="block min-w-0 sm:col-span-2 xl:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Week</span>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input type="week" className="input !rounded-lg !py-2 pl-9" value={filters.week} onChange={(e) => applyWeek(e.target.value)} />
                {filters.week ? <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-navy" onClick={() => applyWeek("")} aria-label="Clear week"><X className="h-3.5 w-3.5" /></button> : null}
              </div>
              <p className="mt-1 text-[10px] text-muted">{filters.week ? weekLabel(filters.week) || "Week selected" : "Select a week to filter purchases and issues together."}</p>
            </label>

            <div className="flex items-end sm:col-span-2 xl:col-span-2">
              <button type="button" onClick={() => setShowMoreFilters((v) => !v)} className={cn("inline-flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-semibold transition", showMoreFilters ? "border-navy/20 bg-navy/5 text-navy" : "border-border bg-white text-muted hover:border-navy/20 hover:text-navy")} aria-expanded={showMoreFilters}>
                <span className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" />{showMoreFilters ? "Hide more filters" : "More filters"}</span>
                <ChevronDown className={cn("h-4 w-4 transition-transform", showMoreFilters && "rotate-180")} />
              </button>
            </div>
          </div>

          {showMoreFilters ? (
            <div className="mt-4 rounded-xl border border-border/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">More filters</p>
                <p className="text-[10px] text-muted">Date ranges override the selected week.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label className="block min-w-0"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Purchase from</span><input type="date" className="input !rounded-lg !py-2" value={filters.purchaseFrom} onChange={(e) => patch({ purchaseFrom: e.target.value, week: "" })} /></label>
                <label className="block min-w-0"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Purchase to</span><input type="date" className="input !rounded-lg !py-2" value={filters.purchaseTo} min={filters.purchaseFrom || undefined} onChange={(e) => patch({ purchaseTo: e.target.value, week: "" })} /></label>
                <label className="block min-w-0"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Issue from</span><input type="date" className="input !rounded-lg !py-2" value={filters.issueFrom} onChange={(e) => patch({ issueFrom: e.target.value, week: "" })} /></label>
                <label className="block min-w-0"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Issue to</span><input type="date" className="input !rounded-lg !py-2" value={filters.issueTo} min={filters.issueFrom || undefined} onChange={(e) => patch({ issueTo: e.target.value, week: "" })} /></label>
                <label className="block min-w-0 sm:col-span-2"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Fabric name</span><input className="input !rounded-lg" list="fabric-names" value={filters.fabricName} onChange={(e) => patch({ fabricName: e.target.value })} placeholder="All fabrics" /><datalist id="fabric-names">{Array.from(new Set(fabrics.map((f) => f.name))).sort().map((n) => <option key={n} value={n} />)}</datalist></label>
                <label className="block min-w-0 sm:col-span-2"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Category / type</span><input className="input !rounded-lg" list="fabric-categories" value={filters.category} onChange={(e) => patch({ category: e.target.value })} placeholder="All categories" /><datalist id="fabric-categories">{Array.from(new Set(fabrics.map((f) => f.quality || f.color || "").filter(Boolean))).sort().map((n) => <option key={n} value={n} />)}</datalist></label>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-primary !rounded-lg !py-2.5" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={cn(loading && "animate-spin")} />{loading ? "Refreshing…" : "Refresh"}</button>
              <button type="button" className="btn-ghost !rounded-lg !py-2.5" onClick={resetFilters}>Reset</button>
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted sm:ml-2"><CalendarDays className="h-3.5 w-3.5" />{periodLabel}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary !rounded-lg !py-2.5" disabled={!!exporting || !rows.length} onClick={() => void handlePdf()}><Download size={15} />{exporting === "pdf" ? "Exporting…" : "Download PDF"}</button>
              <button type="button" className="btn-secondary !rounded-lg !py-2.5" disabled={!!exporting || !rows.length} onClick={handleExcel}><FileSpreadsheet size={15} />{exporting === "excel" ? "Exporting…" : "Export Excel"}</button>
              <button type="button" className="btn-secondary !rounded-lg !py-2.5" disabled={!rows.length} onClick={handlePrint}><Printer size={15} />Print Report</button>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
            <div>
              <p className="text-sm font-bold text-navy">Fabric in, fabric out, stock and value</p>
              <p className="text-xs text-muted">One combined table with purchase, issue and remaining stock for every fabric. Quantities in meters (m), values in RWF.</p>
            </div>
            <span className="rounded-full bg-primary/20 px-3 py-1 text-[11px] font-bold text-navy">{rows.length} fabric{rows.length === 1 ? "" : "s"}</span>
          </div>

          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[1500px] border-separate border-spacing-0 text-left text-sm">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th colSpan={2} className="border-b border-slate-700 bg-[#000435] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white">Fabric Information</th>
                  <th colSpan={3} className="border-b border-sky-800 bg-sky-700 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white">Fabric In</th>
                  <th colSpan={3} className="border-b border-emerald-800 bg-emerald-700 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white">Fabric Out</th>
                  <th colSpan={5} className="border-b border-amber-700 bg-amber-600 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white">Stock Summary</th>
                </tr>
                <tr>
                  {["Fabric Name", "Type / Category"].map((h) => <th key={h} className="border-b border-slate-200 bg-slate-100 px-3 py-2 text-left text-[11px] font-bold text-navy">{h}</th>)}
                  {["Meters In", "Unit Cost / m", "Total Cost Bought"].map((h) => <th key={h} className="border-b border-sky-100 bg-sky-50 px-3 py-2 text-right text-[11px] font-bold text-sky-900">{h}</th>)}
                  {["Meters Out", "Unit Cost / m", "Total Value Issued"].map((h) => <th key={h} className="border-b border-emerald-100 bg-emerald-50 px-3 py-2 text-right text-[11px] font-bold text-emerald-900">{h}</th>)}
                  {["Opening Stock", "Total Meters In", "Total Meters Out", "Total Remain", "Remaining Stock Value"].map((h) => <th key={h} className="border-b border-amber-100 bg-amber-50 px-3 py-2 text-right text-[11px] font-bold text-amber-900">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={13} className="px-4 py-14 text-center text-sm text-muted"><RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-primary" />Loading fabric report…</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={13} className="px-4 py-14 text-center"><AlertTriangle className="mx-auto mb-2 h-6 w-6 text-amber-500" /><p className="text-sm font-semibold text-navy">No fabric records match these filters</p><p className="mt-1 text-xs text-muted">Try clearing filters or refreshing.</p><button type="button" className="btn-secondary mt-4 !py-2" onClick={resetFilters}>Reset filters</button></td></tr>
                ) : rows.map((row, index) => (
                  <tr key={row.fabricId} role="button" tabIndex={0} onClick={() => setSelected(row)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(row); } }} className={cn("cursor-pointer transition hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60", index % 2 === 1 ? "bg-slate-50/60" : "bg-white")}>
                    <td className="border-b border-slate-100 px-3 py-2.5"><p className="max-w-[220px] truncate font-semibold text-navy">{row.fabricName || "—"}</p>{row.lowStock ? <p className="text-[10px] font-semibold text-amber-700">Low stock</p> : null}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-xs text-muted">{row.fabricType || "—"}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-navy">{fmtMeters(row.metersIn)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-600">{fmtMoney(row.unitCostIn)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">{fmtMoney(row.totalCostBought)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-navy">{fmtMeters(row.metersOut)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-600">{fmtMoney(row.unitCostOut)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">{fmtMoney(row.totalValueIssued)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-600">{fmtMeters(row.openingStock)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-navy">{fmtMeters(row.totalMetersIn)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-navy">{fmtMeters(row.totalMetersOut)}</td>
                    <td className={cn("border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-bold", row.totalRemain <= 0 ? "text-rose-600" : row.lowStock ? "text-amber-700" : "text-navy")}>{fmtMeters(row.totalRemain)}</td>
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">{fmtMoney(row.remainingStockValue)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 ? (
                <tfoot>
                  <tr className="bg-[#FFF7E6] font-bold text-navy">
                    <td className="border-t-2 border-[#FCB038] px-3 py-3">GRAND TOTAL</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-xs text-muted">{rows.length} fabric{rows.length === 1 ? "" : "s"}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMeters(totals.metersIn)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{totals.metersIn > 0 ? fmtMoney(totals.totalCostBought / totals.metersIn) : "—"}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMoney(totals.totalCostBought)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMeters(totals.metersOut)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{totals.metersOut > 0 ? fmtMoney(totals.totalValueIssued / totals.metersOut) : "—"}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMoney(totals.totalValueIssued)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMeters(totals.openingStock)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMeters(totals.totalMetersIn)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMeters(totals.totalMetersOut)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMeters(totals.totalRemain)}</td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">{fmtMoney(totals.remainingStockValue)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>

        {selected ? (
          <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#000435]/55 p-0 backdrop-blur-sm sm:p-3" role="dialog" aria-modal="true" onClick={() => setSelected(null)}>
            <div className="flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-[#F8FAFC] shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-white px-5 py-4 sm:px-6">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Fabric detail</p>
                  <h3 className="mt-1 text-xl font-extrabold text-navy">{selected.fabricName}</h3>
                  <p className="mt-1 text-xs text-muted">{selected.fabricType} · {periodLabel}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-muted hover:bg-slate-50 hover:text-navy"><X className="h-4 w-4" />Close</button>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-5">
                <StatsGrid columns={4}>
                  <StatCard variant="compact" label="Meters In" value={fmtMeters(selected.metersIn)} hint="Filtered period" icon={<Layers size={20} strokeWidth={1.75} />} />
                  <StatCard variant="compact" label="Meters Out" value={fmtMeters(selected.metersOut)} hint="Filtered period" icon={<TrendingDown size={20} strokeWidth={1.75} />} />
                  <StatCard variant="compact" label="Remaining" value={fmtMeters(selected.totalRemain)} hint={selected.lowStock ? "Low stock" : "Current stock"} icon={<Boxes size={20} strokeWidth={1.75} />} valueClassName={selected.lowStock ? "text-amber-700" : "text-navy"} />
                  <StatCard variant="compact" label="Stock Value" value={fmtMoney(selected.remainingStockValue)} hint="Remaining stock value" icon={<Wallet size={20} strokeWidth={1.75} />} />
                </StatsGrid>

                <div className="grid gap-4 xl:grid-cols-2">
                  <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-soft">
                    <div className="border-b border-border px-4 py-3"><p className="text-sm font-bold text-navy">Fabric In / Purchases</p><p className="text-xs text-muted">{selectedDetails.purchases.length} record{selectedDetails.purchases.length === 1 ? "" : "s"}</p></div>
                    <div className="max-h-[360px] overflow-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-navy"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Supplier</th><th className="px-3 py-2 text-right">Meters</th><th className="px-3 py-2 text-right">Total Cost</th></tr></thead>
                        <tbody>
                          {selectedDetails.purchases.length === 0 ? <tr><td colSpan={4} className="px-3 py-8 text-center text-xs text-muted">No purchases in selected period.</td></tr> : selectedDetails.purchases.map((p) => (
                            <tr key={p.id} className="border-t border-slate-100"><td className="px-3 py-2 text-xs text-slate-600">{String(p.purchaseDate).slice(0, 10)}</td><td className="px-3 py-2 text-xs font-medium text-navy">{p.supplier?.name || "—"}</td><td className="px-3 py-2 text-right tabular-nums">{fmtMeters(p.meters)}</td><td className="px-3 py-2 text-right tabular-nums font-semibold text-navy">{fmtMoney(p.cost)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-soft">
                    <div className="border-b border-border px-4 py-3"><p className="text-sm font-bold text-navy">Fabric Out / Issues</p><p className="text-xs text-muted">{selectedDetails.issues.length} record{selectedDetails.issues.length === 1 ? "" : "s"}</p></div>
                    <div className="max-h-[360px] overflow-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-navy"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Tailor / Notes</th><th className="px-3 py-2 text-right">Meters</th></tr></thead>
                        <tbody>
                          {selectedDetails.issues.length === 0 ? <tr><td colSpan={3} className="px-3 py-8 text-center text-xs text-muted">No issues in selected period.</td></tr> : selectedDetails.issues.map((i) => (
                            <tr key={i.id} className="border-t border-slate-100"><td className="px-3 py-2 text-xs text-slate-600">{String(i.issuedAt).slice(0, 10)}</td><td className="px-3 py-2 text-xs font-medium text-navy">{i.tailor?.name || i.notes || "—"}</td><td className="px-3 py-2 text-right tabular-nums font-semibold text-navy">{fmtMeters(i.meters)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </PlatformPageLayout>
  );
}

function buildPrintHtml(rows: FabricReportRow[], totals: any, orgName: string, periodLabel: string) {
  const body = rows.map((row) => `<tr>
    <td class="item">${escapeHtml(row.fabricName)}</td>
    <td>${escapeHtml(row.fabricType)}</td>
    <td class="num">${escapeHtml(fmtMeters(row.metersIn))}</td>
    <td class="num">${escapeHtml(fmtMoney(row.unitCostIn))}</td>
    <td class="num">${escapeHtml(fmtMoney(row.totalCostBought))}</td>
    <td class="num">${escapeHtml(fmtMeters(row.metersOut))}</td>
    <td class="num">${escapeHtml(fmtMoney(row.unitCostOut))}</td>
    <td class="num">${escapeHtml(fmtMoney(row.totalValueIssued))}</td>
    <td class="num">${escapeHtml(fmtMeters(row.openingStock))}</td>
    <td class="num">${escapeHtml(fmtMeters(row.totalMetersIn))}</td>
    <td class="num">${escapeHtml(fmtMeters(row.totalMetersOut))}</td>
    <td class="num">${escapeHtml(fmtMeters(row.totalRemain))}</td>
    <td class="num">${escapeHtml(fmtMoney(row.remainingStockValue))}</td>
  </tr>`).join("");

  return `<!doctype html><html><head><meta charset="utf-8"/><title>Fabric General Report</title><style>
  @page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0}
  .brand{display:flex;justify-content:space-between;border-bottom:3px solid #FCB038;padding-bottom:8px}.brand h1{margin:0;color:#000435;font-size:20px}.brand p{margin:2px 0 0;color:#64748b;font-size:10px}
  table{width:100%;border-collapse:collapse;font-size:9px;margin-top:10px}thead{display:table-header-group}th,td{border:1px solid #e2e8f0;padding:4px 5px}th{font-size:8px;text-transform:uppercase}
  .g-info{background:#000435;color:#fff}.g-in{background:#0e7490;color:#fff;text-align:center}.g-out{background:#047857;color:#fff;text-align:center}.g-stock{background:#b45309;color:#fff;text-align:center}
  .s-info{background:#e2e8f0;color:#000435;text-align:left}.s-in{background:#cffafe;color:#164e63;text-align:right}.s-out{background:#d1fae5;color:#064e3b;text-align:right}.s-stock{background:#fef3c7;color:#78350f;text-align:right}
  .num{text-align:right;font-variant-numeric:tabular-nums}.item{font-weight:700;color:#000435}tbody tr:nth-child(even){background:#f8fafc}tfoot td{background:#FFF7E6;font-weight:700;border-top:2px solid #FCB038}
  </style></head><body>
  <div class="brand"><div><h1>${escapeHtml(orgName)}</h1><p>Fabric General Report</p><p>${escapeHtml(periodLabel)}</p></div><div style="text-align:right;font-size:10px;color:#64748b"><p>Generated ${escapeHtml(new Date().toLocaleString())}</p><p>${rows.length} fabric${rows.length === 1 ? "" : "s"}</p></div></div>
  <table><thead><tr><th colspan="2" class="g-info">Fabric Information</th><th colspan="3" class="g-in">Fabric In</th><th colspan="3" class="g-out">Fabric Out</th><th colspan="5" class="g-stock">Stock Summary</th></tr>
  <tr><th class="s-info">Fabric Name</th><th class="s-info">Type / Category</th><th class="s-in">Meters In</th><th class="s-in">Unit Cost / m</th><th class="s-in">Total Cost Bought</th><th class="s-out">Meters Out</th><th class="s-out">Unit Cost / m</th><th class="s-out">Total Value Issued</th><th class="s-stock">Opening Stock</th><th class="s-stock">Total Meters In</th><th class="s-stock">Total Meters Out</th><th class="s-stock">Total Remain</th><th class="s-stock">Remaining Stock Value</th></tr></thead>
  <tbody>${body}</tbody><tfoot><tr><td>GRAND TOTAL</td><td>${rows.length} fabric${rows.length === 1 ? "" : "s"}</td><td class="num">${escapeHtml(fmtMeters(totals.metersIn))}</td><td class="num">${escapeHtml(totals.metersIn > 0 ? fmtMoney(totals.totalCostBought / totals.metersIn) : "—")}</td><td class="num">${escapeHtml(fmtMoney(totals.totalCostBought))}</td><td class="num">${escapeHtml(fmtMeters(totals.metersOut))}</td><td class="num">${escapeHtml(totals.metersOut > 0 ? fmtMoney(totals.totalValueIssued / totals.metersOut) : "—")}</td><td class="num">${escapeHtml(fmtMoney(totals.totalValueIssued))}</td><td class="num">${escapeHtml(fmtMeters(totals.openingStock))}</td><td class="num">${escapeHtml(fmtMeters(totals.totalMetersIn))}</td><td class="num">${escapeHtml(fmtMeters(totals.totalMetersOut))}</td><td class="num">${escapeHtml(fmtMeters(totals.totalRemain))}</td><td class="num">${escapeHtml(fmtMoney(totals.remainingStockValue))}</td></tr></tfoot></table>
  </body></html>`;
}
