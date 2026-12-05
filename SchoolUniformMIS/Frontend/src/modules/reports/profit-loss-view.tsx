"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  Package,
  Percent,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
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

interface ProfitLossRow {
  item: string;
  size: string;
  color?: string;
  unitCost: number;
  purchaseQty: number;
  totalPurchase: number;
  totalSold: number;
  amountExpected: number;
  amountSold: number;
  amountReceived: number;
  outstanding: number;
  remainQty: number;
  stockValue: number;
  profit: number;
  margin: number;
}

interface ProfitLossSaleRow {
  date: string;
  invoiceNumber: string;
  studentName: string;
  item: string;
  size: string;
  color?: string;
  qty: number;
  unitPrice: number;
  gross: number;
  discount: number;
  amountSold: number;
  amountReceived: number;
  outstanding: number;
  paymentStatus: string;
}

interface Filters {
  search: string;
  year: string;
  term: string;
  week: string;
  purchaseFrom: string;
  purchaseTo: string;
  salesFrom: string;
  salesTo: string;
  item: string;
  size: string;
}

const EMPTY_FILTERS: Filters = {
  search: "",
  year: "",
  term: "",
  week: "",
  purchaseFrom: "",
  purchaseTo: "",
  salesFrom: "",
  salesTo: "",
  item: "",
  size: "",
};

function money(value: unknown) {
  const n = Number(value ?? 0);
  const sign = n < 0 ? "-" : "";
  return `${sign}RWF ${Math.abs(Math.round(n)).toLocaleString()}`;
}

function qty(value: unknown) {
  return Number(value ?? 0).toLocaleString();
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stockTone(value: number) {
  if (value <= 0) return "text-rose-600";
  if (value <= 5) return "text-amber-700";
  return "text-navy";
}

function toDateInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** Monday–Sunday range for an HTML week value such as 2026-W49. */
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

export function ProfitLossView() {
  const { user, summary } = useAuth();
  const { settings } = useAcademicPeriod();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus Uniforms";

  const [rawRows, setRawRows] = useState<ProfitLossRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);
  const [selectedRow, setSelectedRow] = useState<ProfitLossRow | null>(null);
  const [detailRows, setDetailRows] = useState<ProfitLossSaleRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [catalog, setCatalog] = useState<{ items: string[]; sizes: string[] }>({
    items: [],
    sizes: [],
  });

  function patch(patchValue: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patchValue }));
  }

  /** A week selection sets both purchase and sales ranges to Monday–Sunday. */
  function applyWeek(value: string) {
    setFilters((current) => {
      if (!value) {
        const previous = current.week ? weekRange(current.week) : null;
        const matchesPrevious =
          previous &&
          current.purchaseFrom === previous.from &&
          current.purchaseTo === previous.to &&
          current.salesFrom === previous.from &&
          current.salesTo === previous.to;
        return matchesPrevious
          ? {
              ...current,
              week: "",
              purchaseFrom: "",
              purchaseTo: "",
              salesFrom: "",
              salesTo: "",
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
        salesFrom: range.from,
        salesTo: range.to,
      };
    });
  }

  async function loadReport(overrides?: Partial<Filters>) {
    const next = { ...filters, ...overrides };
    setLoading(true);
    try {
      const data = await uniformApi.reports.get<ProfitLossRow>(
        "profit-loss",
        {
          academicYear: next.year || undefined,
          term: next.term || undefined,
          purchaseDateFrom: next.purchaseFrom || undefined,
          purchaseDateTo: next.purchaseTo || undefined,
          salesDateFrom: next.salesFrom || undefined,
          salesDateTo: next.salesTo || undefined,
        },
      );
      const nextRows = Array.isArray(data.rows) ? data.rows : [];
      setRawRows(nextRows);
      setCatalog((current) => ({
        items: Array.from(
          new Set([...current.items, ...nextRows.map((row) => row.item)]),
        ).sort((a, b) => a.localeCompare(b)),
        sizes: Array.from(
          new Set([...current.sizes, ...nextRows.map((row) => row.size)]),
        ).sort((a, b) => a.localeCompare(b)),
      }));
    } catch {
      toast.error("Failed to load the profit & loss report");
      setRawRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport();
    // Load once on mount; filters are applied by the Run report button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedRow) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedRow(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedRow]);

  useEffect(() => {
    if (!selectedRow) {
      setDetailRows([]);
      return;
    }
    let cancelled = false;
    setDetailRows([]);
    setDetailLoading(true);
    uniformApi.reports
      .get<ProfitLossSaleRow>("profit-loss-sales", {
        item: selectedRow.item,
        size: selectedRow.size,
        academicYear: filters.year || undefined,
        term: filters.term || undefined,
        purchaseDateFrom: filters.purchaseFrom || undefined,
        purchaseDateTo: filters.purchaseTo || undefined,
        salesDateFrom: filters.salesFrom || undefined,
        salesDateTo: filters.salesTo || undefined,
      })
      .then((data) => {
        if (!cancelled) {
          setDetailRows(Array.isArray(data.rows) ? data.rows : []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error("Failed to load sales details");
          setDetailRows([]);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    selectedRow,
    filters.year,
    filters.term,
    filters.purchaseFrom,
    filters.purchaseTo,
    filters.salesFrom,
    filters.salesTo,
  ]);

  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const item = filters.item.trim().toLowerCase();
    const size = filters.size.trim().toLowerCase();
    return rawRows.filter((row) => {
      if (item && !row.item.toLowerCase().includes(item)) return false;
      if (size && row.size.toLowerCase() !== size) return false;
      if (
        search &&
        !`${row.item} ${row.size} ${row.color ?? ""}`
          .toLowerCase()
          .includes(search)
      )
        return false;
      return true;
    });
  }, [rawRows, filters.search, filters.item, filters.size]);

  const exportRows = useMemo(
    () => rows.map((row, index) => ({ ...row, no: index + 1 })),
    [rows],
  );

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, row) => ({
        purchaseQty: acc.purchaseQty + Number(row.purchaseQty ?? 0),
        totalPurchase: acc.totalPurchase + Number(row.totalPurchase ?? 0),
        totalSold: acc.totalSold + Number(row.totalSold ?? 0),
        amountExpected: acc.amountExpected + Number(row.amountExpected ?? 0),
        amountSold: acc.amountSold + Number(row.amountSold ?? 0),
        amountReceived: acc.amountReceived + Number(row.amountReceived ?? 0),
        outstanding: acc.outstanding + Number(row.outstanding ?? 0),
        remainQty: acc.remainQty + Number(row.remainQty ?? 0),
        stockValue: acc.stockValue + Number(row.stockValue ?? 0),
        profit: acc.profit + Number(row.profit ?? 0),
      }),
      {
        purchaseQty: 0,
        totalPurchase: 0,
        totalSold: 0,
        amountExpected: 0,
        amountSold: 0,
        amountReceived: 0,
        outstanding: 0,
        remainQty: 0,
        stockValue: 0,
        profit: 0,
      },
    );
  }, [rows]);

  const margin =
    totals.amountSold > 0 ? (totals.profit / totals.amountSold) * 100 : 0;

  const periodLabel = useMemo(() => {
    const parts: string[] = [];
    if (filters.year) parts.push(filters.year);
    if (filters.term) parts.push(filters.term);
    if (filters.week) {
      parts.push(weekLabel(filters.week) || `Week ${filters.week}`);
    } else {
      if (filters.purchaseFrom || filters.purchaseTo) {
        parts.push(
          `Purchases ${filters.purchaseFrom || "…"} to ${
            filters.purchaseTo || "…"
          }`,
        );
      }
      if (filters.salesFrom || filters.salesTo) {
        parts.push(
          `Sales ${filters.salesFrom || "…"} to ${filters.salesTo || "…"}`,
        );
      }
    }
    if (filters.item) parts.push(`Item: ${filters.item}`);
    if (filters.size) parts.push(`Size: ${filters.size}`);
    return parts.length ? parts.join(" · ") : "All periods";
  }, [
    filters.year,
    filters.term,
    filters.week,
    filters.purchaseFrom,
    filters.purchaseTo,
    filters.salesFrom,
    filters.salesTo,
    filters.item,
    filters.size,
  ]);

  const exportColumns: ExportColumn[] = useMemo(
    () => [
      {
        header: "No.",
        accessor: "no",
        format: "number",
        align: "right",
      },
      {
        header: "Item Name",
        accessor: "item",
        group: "Item Information",
        format: "text",
      },
      {
        header: "Size",
        accessor: "size",
        group: "Item Information",
        format: "text",
      },
      {
        header: "Unit Cost",
        accessor: "unitCost",
        group: "Purchase Summary",
        format: "money",
        align: "right",
      },
      {
        header: "Quantity Bought",
        accessor: "purchaseQty",
        group: "Purchase Summary",
        format: "number",
        align: "right",
      },
      {
        header: "Total Purchase",
        accessor: "totalPurchase",
        group: "Purchase Summary",
        format: "money",
        align: "right",
      },
      {
        header: "Total Sold",
        accessor: "totalSold",
        group: "Sales Summary",
        format: "number",
        align: "right",
      },
      {
        header: "Amount Expected",
        accessor: "amountExpected",
        group: "Sales Summary",
        format: "money",
        align: "right",
      },
      {
        header: "Amount Sold",
        accessor: "amountSold",
        group: "Sales Summary",
        format: "money",
        align: "right",
      },
      {
        header: "Remain Quantity",
        accessor: "remainQty",
        group: "Stock Summary",
        format: "number",
        align: "right",
      },
      {
        header: "Profit / Loss",
        accessor: "profit",
        group: "Profit / Loss",
        format: "money",
        align: "right",
      },
    ],
    [],
  );

  const exportTotals = useMemo(
    () => ({
      no: "",
      item: "GRAND TOTAL",
      size: `${rows.length} item${rows.length === 1 ? "" : "s"}`,
      unitCost:
        totals.purchaseQty > 0
          ? totals.totalPurchase / totals.purchaseQty
          : 0,
      totalPurchase: totals.totalPurchase,
      purchaseQty: totals.purchaseQty,
      totalSold: totals.totalSold,
      amountExpected: totals.amountExpected,
      amountSold: totals.amountSold,
      remainQty: totals.remainQty,
      profit: totals.profit,
    }),
    [rows.length, totals],
  );

  const exportSummary = useMemo(
    () => [
      { label: "Purchase Cost", value: money(totals.totalPurchase) },
      { label: "Sales Expected", value: money(totals.amountExpected) },
      { label: "Cash Received", value: money(totals.amountReceived) },
      { label: "Remaining Units", value: qty(totals.remainQty) },
      { label: "Profit / Loss", value: money(totals.profit) },
    ],
    [totals],
  );

  async function handlePdf() {
    if (!rows.length) return;
    setExporting("pdf");
    try {
      await exportToPdf({
        title: "Uniform Profit & Loss Report",
        subtitle: `${orgName} · ${periodLabel}`,
        organizationName: orgName,
        userName: user?.email,
        columns: exportColumns,
        data: exportRows as unknown as Record<string, unknown>[],
        totals: exportTotals,
        summary: exportSummary,
        fileName: `${orgName}_profit_and_loss_report`,
        orientation: "landscape",
      });
      toast.success("Profit & loss PDF exported");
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
        title: "Uniform Profit & Loss Report",
        subtitle: `${orgName} · ${periodLabel}`,
        organizationName: orgName,
        userName: user?.email,
        columns: exportColumns,
        data: exportRows as unknown as Record<string, unknown>[],
        totals: exportTotals,
        fileName: `${orgName}_profit_and_loss_report`,
        sheetName: "Profit & Loss",
      });
      toast.success("Profit & loss Excel exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  function handlePrint() {
    if (!rows.length) return;
    const win = window.open("", "_blank", "width=1280,height=900");
    if (!win) {
      toast.error("Allow pop-ups to print the report");
      return;
    }
    win.document.write(buildPrintHtml(rows, totals, orgName, periodLabel));
    win.document.close();
    win.focus();
    win.setTimeout(() => win.print(), 350);
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
    setShowMoreFilters(false);
    void loadReport(EMPTY_FILTERS);
  }

  return (
    <PlatformPageLayout
      title="Uniform Profit & Loss Report"
      subtitle="One combined view of purchases, sales, stock and realised profit for every uniform item."
    >
      <div className="space-y-4">
        <StatsGrid columns={5}>
          <StatCard
            variant="compact"
            label="Purchase Cost"
            value={money(totals.totalPurchase)}
            hint={`${qty(totals.purchaseQty)} units purchased`}
            icon={<ShoppingCart size={20} strokeWidth={1.75} />}
          />
          <StatCard
            variant="compact"
            label="Sales Expected"
            value={money(totals.amountExpected)}
            hint={`${qty(totals.totalSold)} units sold`}
            icon={<Wallet size={20} strokeWidth={1.75} />}
          />
          <StatCard
            variant="compact"
            label="Cash Received"
            value={money(totals.amountReceived)}
            hint={`Outstanding ${money(totals.outstanding)}`}
            icon={<CheckCircle2 size={20} strokeWidth={1.75} />}
            valueClassName="text-emerald-700"
          />
          <StatCard
            variant="compact"
            label="Remaining Stock"
            value={qty(totals.remainQty)}
            hint={`Stock value ${money(totals.stockValue)}`}
            icon={<Boxes size={20} strokeWidth={1.75} />}
            valueClassName={stockTone(totals.remainQty)}
          />
          <StatCard
            variant="compact"
            label="Profit / Loss"
            value={money(totals.profit)}
            hint="Amount sold − total purchase"
            icon={
              totals.profit >= 0 ? (
                <TrendingUp size={20} strokeWidth={1.75} />
              ) : (
                <TrendingDown size={20} strokeWidth={1.75} />
              )
            }
            valueClassName={
              totals.profit >= 0 ? "text-emerald-700" : "text-rose-600"
            }
          />
        </StatsGrid>

        <section className="rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy/5 text-navy">
                <Filter className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-navy">
                  Report filters
                </p>
                <p className="text-[11px] text-muted">
                  Pick a week or use custom date ranges in more filters.
                </p>
              </div>
            </div>
            {(() => {
              const activeCount = [
                filters.search,
                filters.year,
                filters.term,
                filters.week,
                filters.purchaseFrom,
                filters.purchaseTo,
                filters.salesFrom,
                filters.salesTo,
                filters.item,
                filters.size,
              ].filter(Boolean).length;
              return activeCount > 0 ? (
                <span className="rounded-full bg-primary/15 px-2.5 py-1 text-[10px] font-bold text-navy">
                  {activeCount} active filter{activeCount === 1 ? "" : "s"}
                </span>
              ) : null;
            })()}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block min-w-0 xl:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Search
              </span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  className="input !rounded-lg pl-9"
                  value={filters.search}
                  onChange={(event) => patch({ search: event.target.value })}
                  placeholder="Search item name, size or color…"
                />
                {filters.search ? (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-navy"
                    onClick={() => patch({ search: "" })}
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </label>

            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Academic year
              </span>
              <select
                className="input !rounded-lg !py-2"
                value={filters.year}
                onChange={(event) => patch({ year: event.target.value })}
              >
                <option value="">All years</option>
                {settings.academicYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>

            <label className="block min-w-0">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Term
              </span>
              <select
                className="input !rounded-lg !py-2"
                value={filters.term}
                onChange={(event) => patch({ term: event.target.value })}
              >
                <option value="">All terms</option>
                {settings.terms.map((term) => (
                  <option key={term} value={term}>
                    {term}
                  </option>
                ))}
              </select>
            </label>

            <label className="block min-w-0 sm:col-span-2 xl:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Week
              </span>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="week"
                  className="input !rounded-lg !py-2 pl-9"
                  value={filters.week}
                  onChange={(event) => applyWeek(event.target.value)}
                />
                {filters.week ? (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-navy"
                    onClick={() => applyWeek("")}
                    aria-label="Clear week"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <p className="mt-1 text-[10px] text-muted">
                {filters.week
                  ? weekLabel(filters.week) || "Week selected"
                  : "Select a week to filter purchases and sales together."}
              </p>
            </label>

            <div className="flex items-end sm:col-span-2 xl:col-span-2">
              <button
                type="button"
                onClick={() => setShowMoreFilters((value) => !value)}
                className={cn(
                  "inline-flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-semibold transition",
                  showMoreFilters
                    ? "border-navy/20 bg-navy/5 text-navy"
                    : "border-border bg-white text-muted hover:border-navy/20 hover:text-navy",
                )}
                aria-expanded={showMoreFilters}
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  {showMoreFilters ? "Hide more filters" : "More filters"}
                </span>
                <span className="flex items-center gap-2">
                  {[
                    filters.purchaseFrom,
                    filters.purchaseTo,
                    filters.salesFrom,
                    filters.salesTo,
                    filters.item,
                    filters.size,
                  ].filter(Boolean).length > 0 ? (
                    <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-navy">
                      {
                        [
                          filters.purchaseFrom,
                          filters.purchaseTo,
                          filters.salesFrom,
                          filters.salesTo,
                          filters.item,
                          filters.size,
                        ].filter(Boolean).length
                      }
                    </span>
                  ) : null}
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 transition-transform",
                      showMoreFilters && "rotate-180",
                    )}
                  />
                </span>
              </button>
            </div>
          </div>

          {showMoreFilters ? (
            <div className="mt-4 rounded-xl border border-border/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  More filters
                </p>
                <p className="text-[10px] text-muted">
                  Date ranges override the week when changed.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label className="block min-w-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Purchase from
                  </span>
                  <input
                    type="date"
                    className="input !rounded-lg !py-2"
                    value={filters.purchaseFrom}
                    onChange={(event) =>
                      patch({ purchaseFrom: event.target.value, week: "" })
                    }
                  />
                </label>

                <label className="block min-w-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Purchase to
                  </span>
                  <input
                    type="date"
                    className="input !rounded-lg !py-2"
                    value={filters.purchaseTo}
                    min={filters.purchaseFrom || undefined}
                    onChange={(event) =>
                      patch({ purchaseTo: event.target.value, week: "" })
                    }
                  />
                </label>

                <label className="block min-w-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Sales from
                  </span>
                  <input
                    type="date"
                    className="input !rounded-lg !py-2"
                    value={filters.salesFrom}
                    onChange={(event) =>
                      patch({ salesFrom: event.target.value, week: "" })
                    }
                  />
                </label>

                <label className="block min-w-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Sales to
                  </span>
                  <input
                    type="date"
                    className="input !rounded-lg !py-2"
                    value={filters.salesTo}
                    min={filters.salesFrom || undefined}
                    onChange={(event) =>
                      patch({ salesTo: event.target.value, week: "" })
                    }
                  />
                </label>

                <label className="block min-w-0 sm:col-span-2 xl:col-span-2">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Uniform item
                  </span>
                  <input
                    className="input !rounded-lg"
                    list="pl-items"
                    value={filters.item}
                    onChange={(event) => patch({ item: event.target.value })}
                    placeholder="All items"
                  />
                  <datalist id="pl-items">
                    {catalog.items.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </label>

                <label className="block min-w-0 sm:col-span-2 xl:col-span-2">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Size
                  </span>
                  <input
                    className="input !rounded-lg"
                    list="pl-sizes"
                    value={filters.size}
                    onChange={(event) => patch({ size: event.target.value })}
                    placeholder="All sizes"
                  />
                  <datalist id="pl-sizes">
                    {catalog.sizes.map((size) => (
                      <option key={size} value={size} />
                    ))}
                  </datalist>
                </label>
              </div>
            </div>
          ) : null}

          <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-primary !rounded-lg !py-2.5"
                onClick={() => void loadReport()}
                disabled={loading}
              >
                <RefreshCw
                  size={15}
                  className={cn(loading && "animate-spin")}
                />
                {loading ? "Running…" : "Run report"}
              </button>
              <button
                type="button"
                className="btn-ghost !rounded-lg !py-2.5"
                onClick={resetFilters}
              >
                Reset
              </button>
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted sm:ml-2">
                <CalendarDays className="h-3.5 w-3.5" />
                {periodLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary !rounded-lg !py-2.5"
                disabled={!!exporting || !rows.length}
                onClick={() => void handlePdf()}
              >
                <Download size={15} />
                {exporting === "pdf" ? "Exporting…" : "Download PDF"}
              </button>
              <button
                type="button"
                className="btn-secondary !rounded-lg !py-2.5"
                disabled={!!exporting || !rows.length}
                onClick={handleExcel}
              >
                <FileSpreadsheet size={15} />
                {exporting === "excel" ? "Exporting…" : "Export Excel"}
              </button>
              <button
                type="button"
                className="btn-secondary !rounded-lg !py-2.5"
                disabled={!rows.length}
                onClick={handlePrint}
              >
                <Printer size={15} />
                Print Report
              </button>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
            <div>
              <p className="text-sm font-bold text-navy">
                Purchase, sales, stock and profit
              </p>
              <p className="text-xs text-muted">
                Profit / loss is net sold value after discounts minus total
                purchase cost. Remaining quantity is current stock on hand.
              </p>
              <p className="mt-1 text-[11px] font-medium text-navy/60">
                Click any row to open the item detail view.
              </p>
            </div>
            <span className="rounded-full bg-primary/20 px-3 py-1 text-[11px] font-bold text-navy">
              {rows.length} item{rows.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[1280px] border-separate border-spacing-0 text-left text-sm">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th
                    rowSpan={2}
                    className="border-b border-slate-700 bg-[#000435] px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    No.
                  </th>
                  <th
                    colSpan={2}
                    className="border-b border-slate-700 bg-[#000435] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    Item Information
                  </th>
                  <th
                    colSpan={3}
                    className="border-b border-sky-800 bg-sky-700 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    Purchase Summary
                  </th>
                  <th
                    colSpan={3}
                    className="border-b border-emerald-800 bg-emerald-700 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    Sales Summary
                  </th>
                  <th
                    className="border-b border-amber-700 bg-amber-600 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    Stock Summary
                  </th>
                  <th
                    className="border-b border-violet-800 bg-violet-700 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    Profit / Loss
                  </th>
                </tr>
                <tr>
                  <th className="border-b border-slate-200 bg-slate-100 px-3 py-2 text-left text-[11px] font-bold text-navy">
                    Item Name
                  </th>
                  <th className="border-b border-slate-200 bg-slate-100 px-3 py-2 text-left text-[11px] font-bold text-navy">
                    Size
                  </th>
                  <th className="border-b border-sky-100 bg-sky-50 px-3 py-2 text-right text-[11px] font-bold text-sky-900">
                    Unit Cost
                  </th>
                  <th className="border-b border-sky-100 bg-sky-50 px-3 py-2 text-right text-[11px] font-bold text-sky-900">
                    Quantity Bought
                  </th>
                  <th className="border-b border-sky-100 bg-sky-50 px-3 py-2 text-right text-[11px] font-bold text-sky-900">
                    Total Purchase
                  </th>
                  <th className="border-b border-emerald-100 bg-emerald-50 px-3 py-2 text-right text-[11px] font-bold text-emerald-900">
                    Total Sold
                  </th>
                  <th className="border-b border-emerald-100 bg-emerald-50 px-3 py-2 text-right text-[11px] font-bold text-emerald-900">
                    Amount Expected
                  </th>
                  <th className="border-b border-emerald-100 bg-emerald-50 px-3 py-2 text-right text-[11px] font-bold text-emerald-900">
                    Amount Sold
                  </th>
                  <th className="border-b border-amber-100 bg-amber-50 px-3 py-2 text-right text-[11px] font-bold text-amber-900">
                    Remain Quantity
                  </th>
                  <th className="border-b border-violet-100 bg-violet-50 px-3 py-2 text-right text-[11px] font-bold text-violet-900">
                    Profit / Loss
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-4 py-14 text-center text-sm text-muted"
                    >
                      <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-primary" />
                      Building the report from purchases, sales and stock…
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-14 text-center">
                      <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-amber-500" />
                      <p className="text-sm font-semibold text-navy">
                        No items match these filters
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        Try clearing the item, size or date filters.
                      </p>
                      <button
                        type="button"
                        className="btn-secondary mt-4 !py-2"
                        onClick={resetFilters}
                      >
                        Reset filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => {
                    const profit = Number(row.profit ?? 0);
                    const outstanding = Number(row.outstanding ?? 0);
                    return (
                      <tr
                        key={`${row.item}-${row.size}-${index}`}
                        role="button"
                        tabIndex={0}
                        title="View item details"
                        onClick={() => setSelectedRow(row)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedRow(row);
                          }
                        }}
                        className={cn(
                          "cursor-pointer transition hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60",
                          index % 2 === 1 ? "bg-slate-50/60" : "bg-white",
                        )}
                      >
                        <td className="border-b border-slate-100 px-3 py-2.5 text-center text-xs font-semibold tabular-nums text-muted">
                          {index + 1}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5">
                          <p className="max-w-[220px] truncate font-semibold text-navy">
                            {row.item || "—"}
                          </p>
                          {row.color ? (
                            <p className="text-[10px] text-muted">
                              {row.color}
                            </p>
                          ) : null}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-xs font-medium text-muted">
                          {row.size || "—"}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-600">
                          {money(row.unitCost)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">
                          {qty(row.purchaseQty)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">
                          {money(row.totalPurchase)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">
                          {qty(row.totalSold)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-navy">
                          {money(row.amountExpected)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2.5 text-right">
                          <p className="tabular-nums font-semibold text-navy">
                            {money(row.amountSold)}
                          </p>
                          <p className="text-[10px] text-muted">
                            Received {money(row.amountReceived)}
                          </p>
                          {outstanding > 0 ? (
                            <p className="text-[10px] font-semibold text-amber-700">
                              Balance {money(outstanding)}
                            </p>
                          ) : null}
                        </td>
                        <td
                          className={cn(
                            "border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-bold",
                            stockTone(Number(row.remainQty ?? 0)),
                          )}
                        >
                          {qty(row.remainQty)}
                        </td>
                        <td
                          className={cn(
                            "border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-bold",
                            profit >= 0 ? "text-emerald-700" : "text-rose-600",
                          )}
                        >
                          {money(profit)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {rows.length > 0 ? (
                <tfoot>
                  <tr className="bg-[#FFF7E6] font-bold text-navy">
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-center text-xs text-muted">
                      —
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3">
                      GRAND TOTAL
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-xs text-muted">
                      {rows.length} item{rows.length === 1 ? "" : "s"}
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                      {totals.purchaseQty > 0
                        ? money(totals.totalPurchase / totals.purchaseQty)
                        : "—"}
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                      {qty(totals.purchaseQty)}
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                      {money(totals.totalPurchase)}
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                      {qty(totals.totalSold)}
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                      {money(totals.amountExpected)}
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right">
                      <p className="tabular-nums">{money(totals.amountSold)}</p>
                      <p className="text-[10px] font-medium text-muted">
                        Received {money(totals.amountReceived)}
                      </p>
                    </td>
                    <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                      {qty(totals.remainQty)}
                    </td>
                    <td
                      className={cn(
                        "border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums",
                        totals.profit >= 0
                          ? "text-emerald-700"
                          : "text-rose-600",
                      )}
                    >
                      {money(totals.profit)}
                    </td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <InsightCard
            icon={<Package size={16} />}
            label="Total purchase cost"
            value={money(totals.totalPurchase)}
            hint="Full purchase value deducted"
          />
          <InsightCard
            icon={<Percent size={16} />}
            label="Realised margin"
            value={`${margin.toFixed(1)}%`}
            hint="Profit ÷ net sold value"
          />
          <InsightCard
            icon={<Wallet size={16} />}
            label="Outstanding balances"
            value={money(totals.outstanding)}
            hint="Invoiced but not yet received"
          />
          <InsightCard
            icon={<Boxes size={16} />}
            label="Remaining stock value"
            value={money(totals.stockValue)}
            hint="Cost value of unsold units"
          />
        </div>

        <ProfitLossDetailModal
          row={selectedRow}
          sales={detailRows}
          loading={detailLoading}
          onClose={() => setSelectedRow(null)}
        />
      </div>
    </PlatformPageLayout>
  );
}

function ProfitLossDetailModal({
  row,
  sales,
  loading,
  onClose,
}: {
  row: ProfitLossRow | null;
  sales: ProfitLossSaleRow[];
  loading: boolean;
  onClose: () => void;
}) {
  if (!row) return null;

  const profit = Number(row.profit ?? 0);
  const detailTotals = sales.reduce(
    (acc, sale) => ({
      count: acc.count + 1,
      qty: acc.qty + Number(sale.qty ?? 0),
      gross: acc.gross + Number(sale.gross ?? 0),
      discount: acc.discount + Number(sale.discount ?? 0),
      amountSold: acc.amountSold + Number(sale.amountSold ?? 0),
      amountReceived: acc.amountReceived + Number(sale.amountReceived ?? 0),
      outstanding: acc.outstanding + Number(sale.outstanding ?? 0),
    }),
    {
      count: 0,
      qty: 0,
      gross: 0,
      discount: 0,
      amountSold: 0,
      amountReceived: 0,
      outstanding: 0,
    },
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#000435]/55 p-0 backdrop-blur-sm sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-label={`${row.item} ${row.size} sales details`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-[1600px] flex-col overflow-hidden bg-[#F8FAFC] shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-white px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
              Profit &amp; loss item detail
            </p>
            <h3 className="mt-1 truncate text-xl font-extrabold tracking-tight text-navy sm:text-2xl">
              {row.item || "—"}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-navy">
                Size {row.size || "—"}
              </span>
              {row.color ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-navy">
                  {row.color}
                </span>
              ) : null}
              <span className="rounded-full bg-primary/15 px-2.5 py-1 font-semibold text-navy">
                {detailTotals.count} sale{detailTotals.count === 1 ? "" : "s"}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-muted transition hover:bg-slate-50 hover:text-navy"
            aria-label="Close details"
          >
            <X className="h-4 w-4" />
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="space-y-5">
            <StatsGrid columns={6}>
              <StatCard
                variant="compact"
                label="Total Sales"
                value={qty(detailTotals.count)}
                hint="Sales transactions"
                icon={<ShoppingCart size={20} strokeWidth={1.75} />}
              />
              <StatCard
                variant="compact"
                label="Qty Sold"
                value={qty(detailTotals.qty)}
                hint="Total units sold"
                icon={<Package size={20} strokeWidth={1.75} />}
              />
              <StatCard
                variant="compact"
                label="Amount Sold"
                value={money(detailTotals.amountSold)}
                hint={`Gross ${money(detailTotals.gross)}`}
                icon={<Wallet size={20} strokeWidth={1.75} />}
              />
              <StatCard
                variant="compact"
                label="Amount Received"
                value={money(detailTotals.amountReceived)}
                hint={`Outstanding ${money(detailTotals.outstanding)}`}
                icon={<CheckCircle2 size={20} strokeWidth={1.75} />}
                valueClassName="text-emerald-700"
              />
              <StatCard
                variant="compact"
                label="Outstanding"
                value={money(detailTotals.outstanding)}
                hint="Balance not yet received"
                icon={<AlertTriangle size={20} strokeWidth={1.75} />}
                valueClassName={
                  detailTotals.outstanding > 0 ? "text-amber-700" : "text-navy"
                }
              />
              <StatCard
                variant="compact"
                label="Profit / Loss"
                value={money(profit)}
                hint="Amount sold − total purchase"
                icon={
                  profit >= 0 ? (
                    <TrendingUp size={20} strokeWidth={1.75} />
                  ) : (
                    <TrendingDown size={20} strokeWidth={1.75} />
                  )
                }
                valueClassName={
                  profit >= 0 ? "text-emerald-700" : "text-rose-600"
                }
              />
            </StatsGrid>

            <section className="overflow-hidden rounded-2xl border border-border bg-white shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
                <div>
                  <p className="text-sm font-bold text-navy">All sales</p>
                  <p className="text-xs text-muted">
                    Every sale for this item and size in the selected report
                    period.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-muted">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-navy">
                    {detailTotals.count} sales
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-navy">
                    {qty(detailTotals.qty)} units
                  </span>
                </div>
              </div>

              <div className="max-h-[calc(100vh-320px)] overflow-auto">
                <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-left text-sm">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-wider text-navy">
                      <th className="border-b border-slate-200 px-3 py-3 text-center">
                        No.
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3">
                        Date
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3">
                        Invoice
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3">
                        Student / Customer
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3 text-right">
                        Qty
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3 text-right">
                        Unit Price
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3 text-right">
                        Amount Sold
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3 text-right">
                        Received
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3 text-right">
                        Balance
                      </th>
                      <th className="border-b border-slate-200 px-3 py-3 text-center">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td
                          colSpan={10}
                          className="px-4 py-16 text-center text-sm text-muted"
                        >
                          <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-primary" />
                          Loading sales details…
                        </td>
                      </tr>
                    ) : sales.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-16 text-center">
                          <p className="text-sm font-semibold text-navy">
                            No sales found for this item
                          </p>
                          <p className="mt-1 text-xs text-muted">
                            Try adjusting the report period or filters.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      sales.map((sale, index) => {
                        const status = String(sale.paymentStatus || "").toUpperCase();
                        const paid = status === "PAID";
                        const partial = status === "PARTIAL";
                        return (
                          <tr
                            key={`${sale.invoiceNumber}-${sale.date}-${index}`}
                            className={cn(
                              "transition hover:bg-primary/5",
                              index % 2 === 1 ? "bg-slate-50/50" : "bg-white",
                            )}
                          >
                            <td className="border-b border-slate-100 px-3 py-2.5 text-center text-xs font-semibold tabular-nums text-muted">
                              {index + 1}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-xs text-slate-600">
                              {sale.date || "—"}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-xs font-semibold text-navy">
                              {sale.invoiceNumber || "—"}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5">
                              <p className="max-w-[240px] truncate font-semibold text-navy">
                                {sale.studentName || "—"}
                              </p>
                              {sale.color ? (
                                <p className="text-[10px] text-muted">
                                  {sale.color}
                                </p>
                              ) : null}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">
                              {qty(sale.qty)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-slate-600">
                              {money(sale.unitPrice)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold text-navy">
                              {money(sale.amountSold)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-right tabular-nums text-emerald-700">
                              {money(sale.amountReceived)}
                            </td>
                            <td
                              className={cn(
                                "border-b border-slate-100 px-3 py-2.5 text-right tabular-nums font-semibold",
                                Number(sale.outstanding) > 0
                                  ? "text-amber-700"
                                  : "text-slate-400",
                              )}
                            >
                              {money(sale.outstanding)}
                            </td>
                            <td className="border-b border-slate-100 px-3 py-2.5 text-center">
                              <span
                                className={cn(
                                  "inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide",
                                  paid
                                    ? "bg-emerald-100 text-emerald-700"
                                    : partial
                                      ? "bg-amber-100 text-amber-700"
                                      : "bg-rose-100 text-rose-700",
                                )}
                              >
                                {status || "—"}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {!loading && sales.length > 0 ? (
                    <tfoot>
                      <tr className="bg-[#FFF7E6] font-bold text-navy">
                        <td className="border-t-2 border-[#FCB038] px-3 py-3 text-center text-xs text-muted">
                          —
                        </td>
                        <td
                          colSpan={3}
                          className="border-t-2 border-[#FCB038] px-3 py-3"
                        >
                          TOTAL
                          <span className="ml-2 text-xs font-medium text-muted">
                            {detailTotals.count} sale
                            {detailTotals.count === 1 ? "" : "s"}
                          </span>
                        </td>
                        <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                          {qty(detailTotals.qty)}
                        </td>
                        <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right text-xs text-muted">
                          —
                        </td>
                        <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums">
                          {money(detailTotals.amountSold)}
                        </td>
                        <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums text-emerald-700">
                          {money(detailTotals.amountReceived)}
                        </td>
                        <td className="border-t-2 border-[#FCB038] px-3 py-3 text-right tabular-nums text-amber-700">
                          {money(detailTotals.outstanding)}
                        </td>
                        <td className="border-t-2 border-[#FCB038] px-3 py-3" />
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function InsightCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-white p-4 shadow-soft">
      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-muted">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/20 text-navy">
          {icon}
        </span>
        {label}
      </div>
      <p className="mt-2 text-lg font-extrabold text-navy">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted">{hint}</p>
    </div>
  );
}

function buildPrintHtml(
  rows: ProfitLossRow[],
  totals: {
    purchaseQty: number;
    totalPurchase: number;
    totalSold: number;
    amountExpected: number;
    amountSold: number;
    amountReceived: number;
    outstanding: number;
    remainQty: number;
    stockValue: number;
    profit: number;
  },
  orgName: string,
  periodLabel: string,
) {
  const margin =
    totals.amountSold > 0 ? (totals.profit / totals.amountSold) * 100 : 0;
  const body = rows
    .map((row, index) => {
      const profit = Number(row.profit ?? 0);
      return `<tr>
        <td class="num">${index + 1}</td>
        <td class="item">${escapeHtml(row.item)}</td>
        <td>${escapeHtml(row.size)}</td>
        <td class="num">${escapeHtml(money(row.unitCost))}</td>
        <td class="num">${escapeHtml(qty(row.purchaseQty))}</td>
        <td class="num">${escapeHtml(money(row.totalPurchase))}</td>
        <td class="num">${escapeHtml(qty(row.totalSold))}</td>
        <td class="num">${escapeHtml(money(row.amountExpected))}</td>
        <td class="num">${escapeHtml(money(row.amountSold))}</td>
        <td class="num">${escapeHtml(qty(row.remainQty))}</td>
        <td class="num ${profit >= 0 ? "positive" : "negative"}">${escapeHtml(
          money(profit),
        )}</td>
      </tr>`;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Uniform Profit & Loss Report</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; }
    .brand { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #FCB038; padding-bottom: 8px; }
    .brand h1 { margin: 0; color: #000435; font-size: 20px; }
    .brand p { margin: 2px 0 0; color: #64748b; font-size: 10px; }
    .brand .right { text-align: right; font-size: 10px; color: #64748b; }
    .summary { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin: 10px 0; }
    .summary div { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 6px; padding: 6px 8px; }
    .summary span { display: block; color: #64748b; font-size: 8px; text-transform: uppercase; letter-spacing: .04em; }
    .summary strong { display: block; color: #000435; font-size: 11px; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 9px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td { border: 1px solid #e2e8f0; padding: 4px 5px; }
    th { font-size: 8px; text-transform: uppercase; letter-spacing: .04em; }
    .group-item { background: #000435; color: #fff; text-align: left; }
    .group-purchase { background: #0e7490; color: #fff; text-align: center; }
    .group-sales { background: #047857; color: #fff; text-align: center; }
    .group-stock { background: #b45309; color: #fff; text-align: center; }
    .group-profit { background: #6d28d9; color: #fff; text-align: center; }
    .sub-item { background: #e2e8f0; color: #000435; text-align: left; }
    .sub-purchase { background: #cffafe; color: #164e63; text-align: right; }
    .sub-sales { background: #d1fae5; color: #064e3b; text-align: right; }
    .sub-stock { background: #fef3c7; color: #78350f; text-align: right; }
    .sub-profit { background: #ede9fe; color: #4c1d95; text-align: right; }
    td.num { text-align: right; font-variant-numeric: tabular-nums; }
    td.item { font-weight: 700; color: #000435; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .positive { color: #047857; font-weight: 700; }
    .negative { color: #be123c; font-weight: 700; }
    tfoot td { background: #FFF7E6; font-weight: 700; border-top: 2px solid #FCB038; }
    .footer { margin-top: 8px; color: #64748b; font-size: 8px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="brand">
    <div>
      <h1>${escapeHtml(orgName)}</h1>
      <p>Uniform Profit & Loss Report</p>
      <p>${escapeHtml(periodLabel)}</p>
    </div>
    <div class="right">
      <p>Generated ${escapeHtml(new Date().toLocaleString())}</p>
      <p>${rows.length} item${rows.length === 1 ? "" : "s"}</p>
    </div>
  </div>

  <div class="summary">
    <div><span>Purchase Cost</span><strong>${escapeHtml(
      money(totals.totalPurchase),
    )}</strong></div>
    <div><span>Sales Expected</span><strong>${escapeHtml(
      money(totals.amountExpected),
    )}</strong></div>
    <div><span>Cash Received</span><strong>${escapeHtml(
      money(totals.amountReceived),
    )}</strong></div>
    <div><span>Remaining Units</span><strong>${escapeHtml(
      qty(totals.remainQty),
    )}</strong></div>
    <div><span>Profit / Loss</span><strong>${escapeHtml(
      money(totals.profit),
    )} (${margin.toFixed(1)}%)</strong></div>
  </div>

  <table>
    <thead>
      <tr>
        <th rowspan="2" class="group-item">No.</th>
        <th colspan="2" class="group-item">Item Information</th>
        <th colspan="3" class="group-purchase">Purchase Summary</th>
        <th colspan="3" class="group-sales">Sales Summary</th>
        <th class="group-stock">Stock Summary</th>
        <th class="group-profit">Profit / Loss</th>
      </tr>
      <tr>
        <th class="sub-item">Item Name</th>
        <th class="sub-item">Size</th>
        <th class="sub-purchase">Unit Cost</th>
        <th class="sub-purchase">Quantity Bought</th>
        <th class="sub-purchase">Total Purchase</th>
        <th class="sub-sales">Total Sold</th>
        <th class="sub-sales">Amount Expected</th>
        <th class="sub-sales">Amount Sold</th>
        <th class="sub-stock">Remain Quantity</th>
        <th class="sub-profit">Profit / Loss</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
    <tfoot>
      <tr>
        <td class="num">—</td>
        <td>GRAND TOTAL</td>
        <td>${rows.length} item${rows.length === 1 ? "" : "s"}</td>
        <td class="num">${escapeHtml(
          totals.purchaseQty > 0
            ? money(totals.totalPurchase / totals.purchaseQty)
            : "—",
        )}</td>
        <td class="num">${escapeHtml(qty(totals.purchaseQty))}</td>
        <td class="num">${escapeHtml(money(totals.totalPurchase))}</td>
        <td class="num">${escapeHtml(qty(totals.totalSold))}</td>
        <td class="num">${escapeHtml(money(totals.amountExpected))}</td>
        <td class="num">${escapeHtml(money(totals.amountSold))}</td>
        <td class="num">${escapeHtml(qty(totals.remainQty))}</td>
        <td class="num ${totals.profit >= 0 ? "positive" : "negative"}">${escapeHtml(
          money(totals.profit),
        )}</td>
      </tr>
    </tfoot>
  </table>

  <div class="footer">
    <span>Profit / loss = amount sold − total purchase · Generated by ShulePlus · Uniforms</span>
    <span>Cash received: ${escapeHtml(
      money(totals.amountReceived),
    )} · Outstanding: ${escapeHtml(money(totals.outstanding))}</span>
  </div>
</body>
</html>`;
}
