"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { PlatformPageLayout } from "@/components/platform-page-layout";
import {
  PlatformDataTable,
  type PlatformTableColumn,
} from "@/components/platform-data-table";
import {
  ListFilterBar,
  ListToolbar,
  inDateRange,
} from "@/components/list-ui";
import { StatCard, StatsGrid } from "@/components/stat-card";
import { useAuth } from "@/contexts/auth-context";
import { usePagedRows } from "@/hooks/use-paged-rows";
import { exportToExcel, exportToPdf } from "@/lib/export-utils";
import { uniformApi } from "@/services/uniform-api";
import type { Fabric, FabricIssue } from "@/types";
import {
  TERM_OPTIONS,
  academicYearOptions,
  fmtMeters,
  fmtMoney,
  matchesAcademicPeriod,
} from "@/modules/fabric/fabric-utils";
import { ManualFabricUsageModal } from "@/modules/fabric/manual-fabric-usage-modal";

function noteField(notes: string | null | undefined, key: string) {
  if (!notes) return "";
  const re = new RegExp(`${key}:\\s*([^·]+)`, "i");
  return notes.match(re)?.[1]?.trim() || "";
}

function colorSwatch(color?: string | null) {
  const c = (color || "").toLowerCase();
  if (c.includes("white")) return "#e8e8e8";
  if (c.includes("black")) return "#1e1e1e";
  if (c.includes("grey") || c.includes("gray")) return "#9ca3af";
  if (c.includes("blue") || c.includes("navy")) return "#1e3a8a";
  if (c.includes("green")) return "#166534";
  if (c.includes("red")) return "#b91c1c";
  if (c.includes("yellow") || c.includes("gold")) return "#ca8a04";
  return "#94a3b8";
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function startOfWeekMonday(d: Date) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfWeekSunday(d: Date) {
  const start = startOfWeekMonday(d);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return end;
}

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function weekLabelForDate(dateStr: string) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  return `${startOfWeekMonday(d).toLocaleDateString()} - ${endOfWeekSunday(d).toLocaleDateString()}`;
}

function inSpecificDate(iso: string | null | undefined, dateStr: string) {
  if (!dateStr) return true;
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return toISODate(d) === dateStr;
}

export function FabricStockOutView() {
  const { user, summary } = useAuth();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus Uniforms";

  const [fabrics, setFabrics] = useState<Fabric[]>([]);
  const [issues, setIssues] = useState<FabricIssue[]>([]);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [specificDate, setSpecificDate] = useState("");
  const [weekDate, setWeekDate] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [manualOpen, setManualOpen] = useState(false);
  const [editingIssue, setEditingIssue] = useState<FabricIssue | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "excel" | "week" | null>(
    null,
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  async function load() {
    try {
      const [f, i] = await Promise.all([
        uniformApi.fabrics.list(),
        uniformApi.fabricIssues.list(),
      ]);
      setFabrics(f);
      setIssues(i);
    } catch {
      toast.error("Failed to load fabric out records");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const effectiveFrom = weekDate
    ? toISODate(startOfWeekMonday(new Date(`${weekDate}T00:00:00`)))
    : dateFrom;
  const effectiveTo = weekDate
    ? toISODate(endOfWeekSunday(new Date(`${weekDate}T00:00:00`)))
    : dateTo;

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((r) => {
      if (!inSpecificDate(r.issuedAt, specificDate)) return false;
      if (!inDateRange(r.issuedAt, effectiveFrom, effectiveTo)) return false;
      if (!matchesAcademicPeriod(r.issuedAt, year, term)) return false;
      if (!q) return true;
      return `${r.fabric?.name ?? ""} ${r.fabric?.rollNumber ?? ""} ${
        r.tailor?.name ?? ""
      } ${r.notes ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [issues, search, specificDate, effectiveFrom, effectiveTo, year, term]);

  const issuePaging = usePagedRows(filteredIssues);
  const pageRows = issuePaging.pageRows;

  const kpis = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    let totalMeters = 0;
    let monthMeters = 0;
    let valueImpact = 0;
    for (const r of filteredIssues) {
      const m = Number(r.meters);
      totalMeters += m;
      valueImpact += m * Number(r.fabric?.cost ?? 0);
      if (new Date(r.issuedAt) >= monthStart) monthMeters += m;
    }
    return {
      totalIssues: filteredIssues.length,
      totalMeters,
      monthMeters,
      valueImpact: Math.round(valueImpact),
    };
  }, [filteredIssues]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [search, dateFrom, dateTo, year, term]);

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    const ids = pageRows.map((r) => r.id);
    if (ids.length > 0 && selectedIds.size === ids.length)
      setSelectedIds(new Set());
    else setSelectedIds(new Set(ids));
  }

  function openCreate() {
    setEditingIssue(null);
    setManualOpen(true);
  }

  function openEdit(issue: FabricIssue) {
    setEditingIssue(issue);
    setManualOpen(true);
  }

  async function handleDelete(issue: FabricIssue) {
    const name = issue.fabric?.name ?? "this issue";
    if (
      !window.confirm(
        `Delete ${fmtMeters(Number(issue.meters))} out from “${name}”? Meters will be restored to stock.`,
      )
    ) {
      return;
    }
    try {
      await uniformApi.fabricIssues.remove(issue.id);
      toast.success("Fabric out deleted. Meters restored.");
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(issue.id);
        return next;
      });
      void load();
    } catch (e: unknown) {
      toast.error(
        (e as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Delete failed",
      );
    }
  }

  const issueColumns: PlatformTableColumn<FabricIssue>[] = [
    {
      key: "fabric",
      header: "Fabric",
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <span
            className="h-9 w-9 shrink-0 rounded-md border border-slate-200 shadow-sm"
            style={{ backgroundColor: colorSwatch(r.fabric?.color) }}
            title={r.fabric?.color || "Fabric"}
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-navy">
              {r.fabric?.name ?? ""}
            </p>
            <p className="truncate text-[11px] text-muted">
              {r.fabric?.rollNumber || "No roll code"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "meters",
      header: "Meters Out",
      render: (r) => (
        <span className="tabular-nums font-semibold text-navy">
          {fmtMeters(Number(r.meters))}
        </span>
      ),
    },
    {
      key: "purpose",
      header: "Purpose",
      render: (r) => {
        const purpose = noteField(r.notes, "Purpose") || "Fabric Out";
        const uniform = noteField(r.notes, "Uniform");
        return (
          <div>
            <p className="font-medium text-navy">{purpose}</p>
            {uniform ? (
              <p className="text-[11px] text-muted">{uniform}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "usedBy",
      header: "Used By",
      render: (r) => {
        const name =
          noteField(r.notes, "Responsible") ||
          r.tailor?.name ||
          user?.email?.split("@")[0] ||
          "Staff";
        const role = r.tailor?.company || "Store Manager";
        return (
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy/10 text-[10px] font-bold text-navy">
              {initials(name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold capitalize text-navy">
                {name}
              </p>
              <p className="truncate text-[11px] text-muted">{role}</p>
            </div>
          </div>
        );
      },
    },
    {
      key: "value",
      header: "Value",
      render: (r) => (
        <span className="tabular-nums text-muted">
          {fmtMoney(Number(r.meters) * Number(r.fabric?.cost ?? 0))}
        </span>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (r) => (
        <span className="whitespace-nowrap text-sm text-muted">
          {new Date(r.issuedAt).toLocaleDateString()}
        </span>
      ),
    },
  ];

  const exportCanRun = filteredIssues.length > 0;

  function periodLabel() {
    if (specificDate)
      return `Date: ${new Date(`${specificDate}T00:00:00`).toLocaleDateString()}`;
    if (weekDate) return `Week: ${weekLabelForDate(weekDate)}`;
    if (effectiveFrom || effectiveTo)
      return `Period: ${effectiveFrom || "…"} to ${effectiveTo || "…"}`;
    return "All dates";
  }

  function buildExport() {
    const rows = filteredIssues.map((r) => {
      const meters = Number(r.meters);
      const unitCost = Number(r.fabric?.cost ?? 0);
      const purchaseValue = Math.round(meters * unitCost);
      return {
        fabric: r.fabric?.name ?? "",
        roll: r.fabric?.rollNumber || "",
        meters,
        purpose: noteField(r.notes, "Purpose") || "Fabric Out",
        uniform: noteField(r.notes, "Uniform") || "",
        usedBy: noteField(r.notes, "Responsible") || r.tailor?.name || "",
        department: noteField(r.notes, "Department") || "",
        purchaseValue,
        date: new Date(r.issuedAt).toLocaleDateString(),
      };
    });
    const totalMeters = rows.reduce((s, r) => s + r.meters, 0);
    const totalPurchase = rows.reduce((s, r) => s + r.purchaseValue, 0);
    const filters = [
      periodLabel(),
      year ? `Year: ${year}` : null,
      term ? term : null,
    ]
      .filter(Boolean)
      .join(" · ");

    return {
      title: "Fabric Out Report",
      subtitle: filters,
      columns: [
        { header: "Fabric", accessor: "fabric" },
        { header: "Roll / Batch", accessor: "roll" },
        { header: "Meters Out", accessor: "meters" },
        { header: "Purpose", accessor: "purpose" },
        { header: "Uniform", accessor: "uniform" },
        { header: "Used By", accessor: "usedBy" },
        { header: "Department", accessor: "department" },
        { header: "Value (RWF)", accessor: "purchaseValue" },
        { header: "Date", accessor: "date" },
      ],
      data: rows,
      totals: {
        fabric: "TOTAL",
        roll: "",
        meters: Math.round(totalMeters * 10) / 10,
        purpose: "",
        uniform: "",
        usedBy: "",
        department: "",
        purchaseValue: totalPurchase,
        date: "",
      },
      summary: [
        { label: "Total Issues", value: String(kpis.totalIssues) },
        { label: "Total Meters", value: fmtMeters(kpis.totalMeters) },
        { label: "This Month", value: fmtMeters(kpis.monthMeters) },
        { label: "Value Used", value: fmtMoney(kpis.valueImpact) },
      ],
      fileName: `${orgName}_fabric_out`,
    };
  }

  async function handlePdf(weekMode = false) {
    if (!exportCanRun) return;
    setExporting(weekMode ? "week" : "pdf");
    try {
      const payload = buildExport();
      await exportToPdf({
        ...payload,
        title: weekMode ? "Fabric Out Week Report" : payload.title,
        organizationName: orgName,
        userName: user?.email || undefined,
        orientation: "landscape",
      });
      toast.success(weekMode ? "Week report exported" : "PDF exported");
    } catch {
      toast.error("PDF export failed");
    } finally {
      setExporting(null);
    }
  }

  function handleExcel() {
    if (!exportCanRun) return;
    setExporting("excel");
    try {
      const payload = buildExport();
      exportToExcel({
        ...payload,
        organizationName: orgName,
        userName: user?.email || undefined,
      });
      toast.success("Excel exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  return (
    <PlatformPageLayout
      subtitle="Record meters leaving the store and track fabric usage."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportCanRun}
            onClick={() => void handlePdf(false)}
          >
            <FileText size={15} />
            {exporting === "pdf" ? "Exporting…" : "PDF"}
          </button>
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportCanRun || !weekDate}
            onClick={() => void handlePdf(true)}
            title={weekDate ? `Week: ${weekLabelForDate(weekDate)}` : "Pick a week date first"}
          >
            <FileText size={15} />
            {exporting === "week" ? "Exporting…" : "Week"}
          </button>
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportCanRun}
            onClick={handleExcel}
          >
            <FileSpreadsheet size={15} />
            {exporting === "excel" ? "Exporting…" : "Excel"}
          </button>
          <button type="button" className="btn-primary !py-2" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Fabric Out
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <StatsGrid>
          <StatCard
            label="Fabric Out Records"
            value={kpis.totalIssues}
            icon={<Layers size={20} strokeWidth={1.75} />}
            hint="Matching filters"
          />
          <StatCard
            label="Total Meters Out"
            value={fmtMeters(kpis.totalMeters)}
            icon={<CheckCircle2 size={20} strokeWidth={1.75} />}
            hint="Issued from stock"
          />
          <StatCard
            label="This Month"
            value={fmtMeters(kpis.monthMeters)}
            icon={<Clock3 size={20} strokeWidth={1.75} />}
            hint={new Date().toLocaleString("en", {
              month: "long",
              year: "numeric",
            })}
          />
          <StatCard
            label="Value Used"
            value={fmtMoney(kpis.valueImpact)}
            icon={<TrendingUp size={20} strokeWidth={1.75} />}
            hint="At purchase cost"
          />
        </StatsGrid>

        <ListFilterBar
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            issuePaging.setPage(1);
          }}
          searchPlaceholder="Search fabric, roll, person, or notes…"
          filters={[
            {
              key: "year",
              label: "Academic Year",
              value: year,
              onChange: (v) => {
                setYear(v);
                issuePaging.setPage(1);
              },
              options: academicYearOptions().map((y) => ({ value: y, label: y })),
            },
            {
              key: "term",
              label: "Term",
              value: term,
              onChange: (v) => {
                setTerm(v);
                issuePaging.setPage(1);
              },
              options: TERM_OPTIONS.map((t) => ({ value: t, label: t })),
            },
          ]}
          onReset={() => {
            setSearch("");
            setYear("");
            setTerm("");
            setSpecificDate("");
            setWeekDate("");
            setDateFrom("");
            setDateTo("");
            issuePaging.setPage(1);
          }}
        />

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-soft sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Specific Date
              </span>
              <input
                type="date"
                className="input !rounded-lg !py-2"
                value={specificDate}
                onChange={(e) => {
                  setSpecificDate(e.target.value);
                  if (e.target.value) {
                    setWeekDate("");
                    setDateFrom("");
                    setDateTo("");
                  }
                  issuePaging.setPage(1);
                }}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                Week
              </span>
              <input
                type="date"
                className="input !rounded-lg !py-2"
                value={weekDate}
                onChange={(e) => {
                  setWeekDate(e.target.value);
                  if (e.target.value) setSpecificDate("");
                  issuePaging.setPage(1);
                }}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                From
              </span>
              <input
                type="date"
                className="input !rounded-lg !py-2"
                value={effectiveFrom}
                onChange={(e) => {
                  setWeekDate("");
                  setDateFrom(e.target.value);
                  issuePaging.setPage(1);
                }}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                To
              </span>
              <input
                type="date"
                className="input !rounded-lg !py-2"
                value={effectiveTo}
                min={effectiveFrom || undefined}
                onChange={(e) => {
                  setWeekDate("");
                  setDateTo(e.target.value);
                  issuePaging.setPage(1);
                }}
              />
            </label>
          </div>
          {weekDate ? (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs font-medium text-navy">
              <span>Week: {weekLabelForDate(weekDate)}</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-muted hover:text-navy"
                onClick={() => setWeekDate("")}
              >
                <X size={13} /> Clear
              </button>
            </div>
          ) : null}
        </div>

        <PlatformDataTable
          variant="soft"
          showRowNumbers
          className="[&_table]:min-w-[900px]"
          columns={issueColumns}
          data={issuePaging.pageRows}
          rowKey={(r) => r.id}
          loading={loading}
          emptyMessage="No fabric out records yet"
          emptyAction={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={15} /> Add Fabric Out
            </button>
          }
          selected={selectedIds}
          onSelectRow={toggleRow}
          onSelectAll={toggleAll}
          allSelected={
            issuePaging.pageRows.length > 0 &&
            selectedIds.size === issuePaging.pageRows.length
          }
          page={issuePaging.page}
          pageSize={issuePaging.pageSize}
          total={filteredIssues.length}
          totalPages={issuePaging.totalPages}
          onPageChange={(p) => {
            issuePaging.setPage(p);
            setSelectedIds(new Set());
          }}
          onPageSizeChange={(n) => {
            issuePaging.setPageSize(n);
            setSelectedIds(new Set());
          }}
          onEdit={openEdit}
          onDelete={(r) => void handleDelete(r)}
          toolbar={
            <ListToolbar
              resultLabel={`${filteredIssues.length} record${filteredIssues.length === 1 ? "" : "s"}`}
              resultHint="Meters already deducted from stock"
              icon={<Layers size={16} />}
              pageSize={issuePaging.pageSize}
              onPageSizeChange={(n) => {
                issuePaging.setPageSize(n);
                setSelectedIds(new Set());
              }}
            />
          }
        />
      </div>

      <ManualFabricUsageModal
        open={manualOpen}
        fabrics={fabrics}
        editing={editingIssue}
        onClose={() => {
          setManualOpen(false);
          setEditingIssue(null);
        }}
        onSaved={() => void load()}
      />
    </PlatformPageLayout>
  );
}
