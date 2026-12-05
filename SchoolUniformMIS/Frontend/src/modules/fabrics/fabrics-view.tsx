"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Layers,
  Package,
  Plus,
  Ruler,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { PlatformPageLayout } from "@/components/platform-page-layout";
import {
  PlatformDataTable,
  type PlatformTableColumn,
} from "@/components/platform-data-table";
import { ListFilterBar, ListToolbar, StatusBadge } from "@/components/list-ui";
import { StatCard, StatsGrid } from "@/components/stat-card";
import { useAuth } from "@/contexts/auth-context";
import { usePagedRows } from "@/hooks/use-paged-rows";
import { exportToExcel, exportToPdf } from "@/lib/export-utils";
import { uniformApi } from "@/services/uniform-api";
import type { Fabric } from "@/types";
import {
  TERM_OPTIONS,
  academicYearOptions,
  currentAcademicYear,
  fabricStatus,
  fmtMeters,
  fmtMoney,
  matchesAcademicPeriod,
} from "@/modules/fabric/fabric-utils";

const emptyForm = {
  name: "",
  color: "",
  rollNumber: "",
  metersTotal: "",
  cost: "",
  academicYear: currentAcademicYear(),
};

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

export function FabricsView() {
  const { user, summary } = useAuth();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus Uniforms";

  const [rows, setRows] = useState<Fabric[]>([]);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [showFinished, setShowFinished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);
  const [form, setForm] = useState(emptyForm);

  async function load() {
    try {
      setRows(await uniformApi.fabrics.list());
    } catch {
      toast.error("Failed to load fabric rolls");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const remaining = Number(r.metersRemaining);
      if (!showFinished && remaining <= 0) return false;
      if (
        (year || term) &&
        !matchesAcademicPeriod(r.purchaseDate ?? r.updatedAt, year, term)
      ) {
        return false;
      }
      if (!q) return true;
      return `${r.name} ${r.color ?? ""} ${r.rollNumber ?? ""} ${r.supplier?.name ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, year, term, showFinished]);

  const kpis = useMemo(() => {
    const active = filtered.filter((r) => Number(r.metersRemaining) > 0);
    const totalMeters = filtered.reduce(
      (s, r) => s + Number(r.metersRemaining),
      0,
    );
    const stockValue = filtered.reduce(
      (s, r) => s + Number(r.metersRemaining) * Number(r.cost),
      0,
    );
    const lowStock = filtered.filter((r) => {
      const rem = Number(r.metersRemaining);
      return rem > 0 && rem < 50;
    }).length;
    return { active: active.length, totalMeters, stockValue, lowStock };
  }, [filtered]);

  const { page, pageSize, totalPages, pageRows, setPage, setPageSize } =
    usePagedRows(filtered);

  function openCreate() {
    setForm({ ...emptyForm, academicYear: currentAcademicYear() });
    setOpen(true);
  }

  async function save() {
    if (!form.name.trim()) {
      toast.error("Fabric name is required");
      return;
    }
    if (!(Number(form.metersTotal) > 0)) {
      toast.error("Enter the roll meters");
      return;
    }
    setSaving(true);
    try {
      await uniformApi.fabrics.create({
        name: form.name.trim(),
        metersTotal: Number(form.metersTotal),
        metersRemaining: Number(form.metersTotal),
        cost: Number(form.cost) || 0,
        color: form.color || undefined,
        rollNumber: form.rollNumber || undefined,
        academicYear: form.academicYear || undefined,
      });
      toast.success("Fabric roll added");
      setOpen(false);
      void load();
    } catch {
      toast.error("Could not add fabric roll");
    } finally {
      setSaving(false);
    }
  }

  const columns: PlatformTableColumn<Fabric>[] = [
    {
      key: "fabric",
      header: "Fabric",
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <span
            className="h-9 w-9 shrink-0 rounded-md border border-slate-200 shadow-sm"
            style={{ backgroundColor: colorSwatch(r.color) }}
            title={r.color || "Fabric"}
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-navy">{r.name}</p>
            <p className="truncate text-[11px] text-muted">
              {r.rollNumber || "No roll code"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "color",
      header: "Color",
      render: (r) =>
        r.color ? (
          <StatusBadge tone="sky">{r.color}</StatusBadge>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: "remaining",
      header: "Remaining",
      render: (r) => (
        <span className="tabular-nums font-semibold text-navy">
          {fmtMeters(Number(r.metersRemaining))}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total",
      render: (r) => (
        <span className="tabular-nums text-muted">
          {fmtMeters(Number(r.metersTotal))}
        </span>
      ),
    },
    {
      key: "used",
      header: "Usage",
      render: (r) => {
        const total = Number(r.metersTotal);
        const rem = Number(r.metersRemaining);
        const usedPct = total > 0 ? Math.round(((total - rem) / total) * 100) : 0;
        return (
          <div className="min-w-[110px]">
            <div className="h-2 w-full max-w-[120px] overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, usedPct)}%` }}
              />
            </div>
            <span className="text-[11px] text-muted">{usedPct}% used</span>
          </div>
        );
      },
    },
    {
      key: "value",
      header: "Stock Value",
      render: (r) => (
        <span className="tabular-nums text-muted">
          {fmtMoney(Number(r.metersRemaining) * Number(r.cost))}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => {
        const s = fabricStatus(Number(r.metersRemaining));
        const tone =
          s.label === "Healthy" ? "success" : s.label === "Low" ? "warning" : "danger";
        return <StatusBadge tone={tone}>{s.label}</StatusBadge>;
      },
    },
  ];

  const exportRows = useMemo(
    () =>
      filtered.map((r) => ({
        fabric: r.name,
        code: r.rollNumber || "",
        color: r.color || "",
        remaining: Number(r.metersRemaining),
        total: Number(r.metersTotal),
        costPerMeter: Number(r.cost),
        stockValue: Math.round(Number(r.metersRemaining) * Number(r.cost)),
        supplier: r.supplier?.name || "",
        academicYear: r.academicYear || "",
        status: fabricStatus(Number(r.metersRemaining)).label,
      })),
    [filtered],
  );

  const exportColumns = [
    { header: "Fabric", accessor: "fabric" },
    { header: "Roll", accessor: "code" },
    { header: "Color", accessor: "color" },
    { header: "Remaining (m)", accessor: "remaining" },
    { header: "Total (m)", accessor: "total" },
    { header: "Cost (RWF/m)", accessor: "costPerMeter" },
    { header: "Stock Value (RWF)", accessor: "stockValue" },
    { header: "Supplier", accessor: "supplier" },
    { header: "Academic Year", accessor: "academicYear" },
    { header: "Status", accessor: "status" },
  ];

  const exportTotals = {
    fabric: "TOTAL",
    code: "",
    color: "",
    remaining: Math.round(kpis.totalMeters * 10) / 10,
    total: "",
    costPerMeter: "",
    stockValue: Math.round(kpis.stockValue),
    supplier: "",
    academicYear: "",
    status: "",
  };

  async function handlePdf() {
    if (!exportRows.length) return;
    setExporting("pdf");
    try {
      await exportToPdf({
        title: "Fabric Rolls Report",
        subtitle: "Active rolls and remaining stock",
        organizationName: orgName,
        userName: user?.email || undefined,
        columns: exportColumns,
        data: exportRows,
        totals: exportTotals,
        summary: [
          { label: "Active Rolls", value: String(kpis.active) },
          { label: "Remaining", value: fmtMeters(kpis.totalMeters) },
          { label: "Stock Value", value: fmtMoney(kpis.stockValue) },
        ],
        fileName: `${orgName}_fabric_rolls`,
        orientation: "landscape",
      });
      toast.success("PDF exported");
    } catch {
      toast.error("PDF export failed");
    } finally {
      setExporting(null);
    }
  }

  function handleExcel() {
    if (!exportRows.length) return;
    setExporting("excel");
    try {
      exportToExcel({
        title: "Fabric Rolls Report",
        subtitle: "Active rolls and remaining stock",
        organizationName: orgName,
        userName: user?.email || undefined,
        columns: exportColumns,
        data: exportRows,
        totals: exportTotals,
        fileName: `${orgName}_fabric_rolls`,
      });
      toast.success("Excel exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  const hiddenCount = rows.filter(
    (r) => Number(r.metersRemaining) <= 0,
  ).length;

  return (
    <PlatformPageLayout
      subtitle="Search active rolls and track remaining meters."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportRows.length}
            onClick={() => void handlePdf()}
          >
            <FileText size={15} />
            {exporting === "pdf" ? "Exporting…" : "Export PDF"}
          </button>
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportRows.length}
            onClick={handleExcel}
          >
            <FileSpreadsheet size={15} />
            {exporting === "excel" ? "Exporting…" : "Excel"}
          </button>
          <button type="button" className="btn-primary !py-2" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Roll
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <StatsGrid>
          <StatCard
            label="Active Rolls"
            value={kpis.active}
            icon={<Layers size={20} strokeWidth={1.75} />}
            hint="With meters remaining"
          />
          <StatCard
            label="Remaining Fabric"
            value={fmtMeters(kpis.totalMeters)}
            icon={<Ruler size={20} strokeWidth={1.75} />}
            hint="Across active rolls"
          />
          <StatCard
            label="Stock Value"
            value={fmtMoney(kpis.stockValue)}
            icon={<Wallet size={20} strokeWidth={1.75} />}
            hint="Remaining meters × cost"
          />
          <StatCard
            label="Low Stock"
            value={kpis.lowStock}
            valueClassName={kpis.lowStock ? "text-amber-600" : undefined}
            icon={<Package size={20} strokeWidth={1.75} />}
            hint="Rolls under 50 m"
          />
        </StatsGrid>

        <ListFilterBar
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search fabric, roll, color, or supplier…"
          filters={[
            {
              key: "year",
              label: "Academic Year",
              value: year,
              onChange: (v) => {
                setYear(v);
                setPage(1);
              },
              options: academicYearOptions().map((y) => ({ value: y, label: y })),
            },
            {
              key: "term",
              label: "Term",
              value: term,
              onChange: (v) => {
                setTerm(v);
                setPage(1);
              },
              options: TERM_OPTIONS.map((t) => ({ value: t, label: t })),
            },
          ]}
          onReset={() => {
            setSearch("");
            setYear("");
            setTerm("");
            setPage(1);
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-xs text-muted">
            {hiddenCount > 0
              ? `${hiddenCount} finished roll${hiddenCount === 1 ? "" : "s"} hidden`
              : "No finished rolls"}
          </p>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-navy">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary/30"
              checked={showFinished}
              onChange={(e) => {
                setShowFinished(e.target.checked);
                setPage(1);
              }}
            />
            Show finished rolls
          </label>
        </div>

        <PlatformDataTable
          variant="soft"
          showRowNumbers
          className="[&_table]:min-w-[900px]"
          columns={columns}
          data={pageRows}
          rowKey={(r) => r.id}
          loading={loading}
          emptyMessage="No fabric rolls to show"
          emptyAction={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus size={15} /> Add Roll
            </button>
          }
          page={page}
          pageSize={pageSize}
          total={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          toolbar={
            <ListToolbar
              resultLabel={`${filtered.length} roll${filtered.length === 1 ? "" : "s"}`}
              resultHint="Finished rolls are hidden by default"
              pageSize={pageSize}
              onPageSizeChange={setPageSize}
            />
          }
        />
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <button
            type="button"
            className="absolute inset-0 bg-navy/45 backdrop-blur-sm"
            aria-label="Close"
            onClick={() => setOpen(false)}
          />
          <div className="relative w-full max-w-lg overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-navy">Add Fabric Roll</h3>
                <p className="text-xs text-muted">Register a new roll in stock.</p>
              </div>
              <button
                type="button"
                className="rounded-md p-2 text-muted hover:bg-slate-100 hover:text-navy"
                onClick={() => setOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <Field label="Fabric Name *" className="sm:col-span-2">
                <input
                  className="input"
                  placeholder="e.g. Navy Cotton"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Roll / Batch Code">
                <input
                  className="input"
                  placeholder="FAB-0001"
                  value={form.rollNumber}
                  onChange={(e) =>
                    setForm({ ...form, rollNumber: e.target.value })
                  }
                />
              </Field>
              <Field label="Color">
                <input
                  className="input"
                  placeholder="Navy / Blue"
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                />
              </Field>
              <Field label="Total Meters *">
                <input
                  type="number"
                  className="input"
                  placeholder="0"
                  value={form.metersTotal}
                  onChange={(e) =>
                    setForm({ ...form, metersTotal: e.target.value })
                  }
                />
              </Field>
              <Field label="Cost / Meter (RWF)">
                <input
                  type="number"
                  className="input"
                  placeholder="0"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </Field>
              <Field label="Academic Year" className="sm:col-span-2">
                <select
                  className="input"
                  value={form.academicYear}
                  onChange={(e) =>
                    setForm({ ...form, academicYear: e.target.value })
                  }
                >
                  {academicYearOptions().map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={saving}
                onClick={() => void save()}
              >
                {saving ? "Saving…" : "Save Roll"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </PlatformPageLayout>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={className}>
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </span>
      {children}
    </label>
  );
}
