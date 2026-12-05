"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Package,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PlatformPageLayout } from "@/components/platform-page-layout";
import {
  PlatformDataTable,
  type PlatformTableColumn,
} from "@/components/platform-data-table";
import {
  DateRangeFilter,
  inDateRange,
  ListToolbar,
  StatusBadge,
  timeAgo,
} from "@/components/list-ui";
import { StatCard, StatsGrid } from "@/components/stat-card";
import { useAcademicPeriod } from "@/contexts/academic-period-context";
import { useAuth } from "@/contexts/auth-context";
import { usePagedRows } from "@/hooks/use-paged-rows";
import { exportToExcel, exportToPdf } from "@/lib/export-utils";
import { cn } from "@/lib/utils";
import { matchesAcademicPeriod } from "@/modules/fabric/fabric-utils";
import { uniformApi } from "@/services/uniform-api";
import type {
  DistributionReceipt,
  DistributionStatus,
  StockBalance,
  UniformStudent,
} from "@/types";
import { DistributionWizard } from "./distribution-wizard";
import {
  DistributionReceipt as ReceiptModal,
  downloadDistributionReceiptPdf,
  type ReceiptData,
} from "./distribution-receipt";

function money(n: number) {
  return `RWF ${Math.round(n).toLocaleString()}`;
}

function num(v: string | number | null | undefined) {
  return Number(v ?? 0) || 0;
}

function statusTone(status: DistributionStatus) {
  if (status === "PAID") return "success" as const;
  if (status === "FREE") return "info" as const;
  return "warning" as const;
}

function statusLabel(r: DistributionReceipt) {
  const bal = num(r.balance);
  if (bal <= 0 && num(r.total) > 0) return "Complete";
  if (num(r.paid) > 0 && bal > 0) return "Partial";
  if (r.status === "FREE" || num(r.total) <= 0) return "Complete";
  return "Pending";
}

function shuleCode(s?: UniformStudent | null) {
  if (!s) return "";
  const meta = s.profileMeta as
    { shuleCode?: string; studentCode?: string } | null | undefined;
  const code = (
    meta?.studentCode ||
    meta?.shuleCode ||
    s.academicStudentId ||
    ""
  ).trim();
  if (!code || /^[0-9a-f-]{36}$/i.test(code)) return "";
  return code;
}

export function DistributionsView() {
  const { user, summary } = useAuth();
  const { settings, year: periodYear, term: periodTerm } = useAcademicPeriod();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus School";

  const [receipts, setReceipts] = useState<DistributionReceipt[]>([]);
  const [students, setStudents] = useState<UniformStudent[]>([]);
  const [stock, setStock] = useState<StockBalance[]>([]);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [selected, setSelected] = useState<DistributionReceipt | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [printReceipt, setPrintReceipt] = useState<ReceiptData | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  async function load() {
    try {
      const [r, s, st] = await Promise.all([
        uniformApi.distributions.listReceipts(),
        uniformApi.students.list(),
        uniformApi.stock.list(),
      ]);
      setReceipts(r);
      setStudents(s);
      setStock(st);
    } catch {
      toast.error("Failed to load sells");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    setYear(periodYear || "");
    setTerm(periodTerm || "");
  }, [periodYear, periodTerm]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      if (!inDateRange(r.issuedAt, dateFrom, dateTo)) return false;
      if ((year || term) && !matchesAcademicPeriod(r.issuedAt, year, term))
        return false;
      if (!q) return true;
      const student = `${r.student?.firstName ?? ""} ${r.student?.lastName ?? ""}`;
      const code = shuleCode(r.student);
      return `${r.receiptNumber} ${student} ${r.student?.className ?? ""} ${code}`
        .toLowerCase()
        .includes(q);
    });
  }, [receipts, search, dateFrom, dateTo, year, term]);

  const kpis = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const today = filtered.filter((r) => new Date(r.issuedAt) >= start);
    const totalItems = filtered.reduce((s, r) => s + r.totalQty, 0);
    const amount = filtered.reduce((s, r) => s + num(r.total), 0);
    const paid = filtered.reduce((s, r) => s + num(r.paid), 0);
    const balance = filtered.reduce((s, r) => s + num(r.balance), 0);
    return { today: today.length, totalItems, amount, paid, balance };
  }, [filtered]);

  const { page, pageSize, totalPages, pageRows, setPage, setPageSize } =
    usePagedRows(filtered);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toReceiptData(r: DistributionReceipt): ReceiptData {
    return {
      receiptNumber: r.receiptNumber,
      schoolName: orgName,
      student: r.student ?? {
        id: r.studentId,
        firstName: "Student",
        lastName: "",
        className: null,
        academicStudentId: null,
        phone: null,
        gender: null,
      },
      items: (r.lines ?? []).map((l) => ({
        name: l.variant?.product?.name ?? "Item",
        size: l.variant?.size,
        color: l.variant?.color,
        quantity: l.quantity,
        unitPrice: num(l.unitPrice),
        total: num(l.unitPrice) * l.quantity,
      })),
      subtotal: num(r.subtotal),
      discount: num(r.discount),
      total: num(r.total),
      paid: num(r.paid),
      balance: num(r.balance),
      issuedAt: r.issuedAt,
      issuedBy: r.issuedBy ?? undefined,
      notes: r.notes ?? undefined,
    };
  }

  const exportRows = useMemo(
    () =>
      filtered.map((r) => ({
        receipt: r.receiptNumber,
        student: r.student
          ? `${r.student.firstName} ${r.student.lastName}`
          : "",
        className: r.student?.className ?? "",
        shuleCode: shuleCode(r.student),
        items: r.itemCount,
        qty: r.totalQty,
        subtotal: Math.round(num(r.subtotal)),
        discount: Math.round(num(r.discount)),
        total: Math.round(num(r.total)),
        paid: Math.round(num(r.paid)),
        balance: Math.round(num(r.balance)),
        status: statusLabel(r),
        date: new Date(r.issuedAt).toLocaleDateString(),
      })),
    [filtered],
  );

  const exportColumns = [
    { header: "Receipt", accessor: "receipt" },
    { header: "Student", accessor: "student" },
    { header: "Class", accessor: "className" },
    { header: "ShuleCode", accessor: "shuleCode" },
    { header: "Items", accessor: "items" },
    { header: "Qty", accessor: "qty" },
    { header: "Subtotal (RWF)", accessor: "subtotal" },
    { header: "Discount (RWF)", accessor: "discount" },
    { header: "Total (RWF)", accessor: "total" },
    { header: "Paid (RWF)", accessor: "paid" },
    { header: "Balance (RWF)", accessor: "balance" },
    { header: "Status", accessor: "status" },
    { header: "Date", accessor: "date" },
  ];

  const exportTotals = {
    receipt: "TOTAL",
    student: "",
    className: "",
    shuleCode: "",
    items: filtered.reduce((s, r) => s + r.itemCount, 0),
    qty: kpis.totalItems,
    subtotal: Math.round(filtered.reduce((s, r) => s + num(r.subtotal), 0)),
    discount: Math.round(filtered.reduce((s, r) => s + num(r.discount), 0)),
    total: Math.round(kpis.amount),
    paid: Math.round(kpis.paid),
    balance: Math.round(kpis.balance),
    status: "",
    date: "",
  };

  const periodText = useMemo(
    () =>
      [dateFrom || dateTo ? `${dateFrom || "Start"} to ${dateTo || "Today"}` : "", year, term]
        .filter(Boolean)
        .join(" · ") || "All periods",
    [dateFrom, dateTo, year, term],
  );

  const monthlyReport = useMemo(() => {
    const buckets = new Map<
      string,
      { key: string; label: string; total: number; receipts: number }
    >();
    for (const r of filtered) {
      const d = new Date(r.issuedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const current = buckets.get(key) ?? {
        key,
        label: d.toLocaleString(undefined, {
          month: "short",
          year: "2-digit",
        }),
        total: 0,
        receipts: 0,
      };
      current.total += num(r.total);
      current.receipts += 1;
      buckets.set(key, current);
    }
    return [...buckets.values()]
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-8);
  }, [filtered]);

  const topItems = useMemo(() => {
    const buckets = new Map<string, { name: string; qty: number; value: number }>();
    for (const r of filtered) {
      for (const line of r.lines ?? []) {
        const name = line.variant?.product?.name ?? "Item";
        const current = buckets.get(name) ?? { name, qty: 0, value: 0 };
        current.qty += line.quantity;
        current.value += num(line.unitPrice) * line.quantity;
        buckets.set(name, current);
      }
    }
    return [...buckets.values()].sort((a, b) => b.qty - a.qty).slice(0, 6);
  }, [filtered]);

  const maxMonthValue = Math.max(1, ...monthlyReport.map((m) => m.total));
  const maxItemQty = Math.max(1, ...topItems.map((i) => i.qty));

  async function handlePdf() {
    if (!exportRows.length) return;
    setExporting("pdf");
    try {
      await exportToPdf({
        title: "Uniform Sells Report",
        subtitle: periodText,
        organizationName: orgName,
        userName: user?.email || undefined,
        columns: exportColumns,
        data: exportRows,
        totals: exportTotals,
        summary: [
          { label: "Receipts", value: String(filtered.length) },
          { label: "Items sold", value: String(kpis.totalItems) },
          { label: "Total sales", value: money(kpis.amount) },
          { label: "Collected", value: money(kpis.paid) },
        ],
        fileName: `${orgName}_uniform_sells`,
        orientation: "landscape",
      });
      toast.success("Sells report PDF exported");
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
        title: "Uniform Sells Report",
        subtitle: periodText,
        organizationName: orgName,
        userName: user?.email || undefined,
        columns: exportColumns,
        data: exportRows,
        totals: exportTotals,
        fileName: `${orgName}_uniform_sells`,
      });
      toast.success("Sells report Excel exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  async function downloadReceipt(r: DistributionReceipt) {
    try {
      await downloadDistributionReceiptPdf(toReceiptData(r));
      toast.success("Receipt PDF downloaded");
    } catch {
      toast.error("PDF export failed");
    }
  }

  const columns: PlatformTableColumn<DistributionReceipt>[] = [
    {
      key: "receipt",
      header: "Receipt",
      render: (r) => (
        <span className="font-mono text-xs font-bold text-navy">
          {r.receiptNumber}
        </span>
      ),
    },
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy text-[10px] font-bold text-white">
            {r.student
              ? `${r.student.firstName[0]}${r.student.lastName[0]}`
              : "?"}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-navy">
              {r.student ? `${r.student.firstName} ${r.student.lastName}` : ""}
            </p>
            <p className="truncate text-[11px] text-muted">
              {shuleCode(r.student)}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "class",
      header: "Class",
      render: (r) => (
        <span className="text-sm text-navy">{r.student?.className ?? ""}</span>
      ),
    },
    {
      key: "items",
      header: "Items",
      render: (r) => {
        const open = expanded.has(r.id);
        const lines = r.lines ?? [];
        return (
          <div>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-primary/20 px-2.5 py-1 text-[11px] font-bold text-navy"
              onClick={() => toggleExpand(r.id)}
            >
              {r.itemCount} item{r.itemCount === 1 ? "" : "s"}
              <ChevronDown
                className={cn("h-3.5 w-3.5 transition", open && "rotate-180")}
              />
            </button>
            {open ? (
              <ul className="mt-2 space-y-1 text-[11px] text-muted">
                {lines.map((l) => (
                  <li key={l.id}>
                    {l.variant?.product?.name ?? "Item"}
                    {l.variant?.size ? ` · ${l.variant.size}` : ""} ×
                    {l.quantity}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "qty",
      header: "Qty",
      render: (r) => (
        <span className="tabular-nums font-semibold text-navy">
          {r.totalQty}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (r) => (
        <span className="tabular-nums text-sm font-semibold text-navy">
          {money(num(r.total))}
        </span>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      render: (r) => (
        <span className="tabular-nums text-sm font-medium text-emerald-700">
          {money(num(r.paid))}
        </span>
      ),
    },
    {
      key: "balance",
      header: "Balance",
      render: (r) => (
        <span
          className={cn(
            "tabular-nums text-sm font-semibold",
            num(r.balance) > 0 ? "text-amber-700" : "text-muted",
          )}
        >
          {money(num(r.balance))}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <StatusBadge tone={statusTone(r.status)} pill>
          {statusLabel(r)}
        </StatusBadge>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="text-muted">{timeAgo(r.issuedAt)}</span>,
    },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-ghost !px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelected(r);
            }}
          >
            <Eye className="h-3.5 w-3.5" /> View
          </button>
          <button
            type="button"
            className="btn-ghost !px-2 text-xs"
            title="Download receipt"
            onClick={(e) => {
              e.stopPropagation();
              void downloadReceipt(r);
            }}
          >
            <Receipt className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <PlatformPageLayout
      title="Uniform Sells"
      subtitle="Issue uniform items to students, collect payments, and print branded receipts."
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
          <button
            type="button"
            className="btn-primary !py-2"
            onClick={() => setWizardOpen(true)}
          >
            <Plus className="h-4 w-4" /> New Sell
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-white p-3 shadow-soft sm:p-4">
          <div className="flex flex-col gap-3">
            <div className="relative min-w-[200px] flex-1">
              <Package className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                className="input !rounded-lg pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by receipt, student, class, ShuleCode…"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block min-w-0">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Academic year
                </span>
                <select
                  className="input !rounded-lg !py-2"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                >
                  <option value="">All years</option>
                  {settings.academicYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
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
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                >
                  <option value="">All terms</option>
                  {settings.terms.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        <DateRangeFilter
          from={dateFrom}
          to={dateTo}
          onFromChange={setDateFrom}
          onToChange={setDateTo}
          onClear={() => {
            setDateFrom("");
            setDateTo("");
          }}
          label="Sell date"
        />

        <StatsGrid>
          <StatCard
            label="Today's Sells"
            value={kpis.today}
            icon={<Package size={20} strokeWidth={1.75} />}
            hint={`${filtered.length} receipts in period`}
          />
          <StatCard
            label="Items Sold"
            value={kpis.totalItems}
            icon={<PackageCheck size={20} strokeWidth={1.75} />}
            hint="Pieces issued"
          />
          <StatCard
            label="Total Sales"
            value={money(kpis.amount)}
            icon={<Wallet size={20} strokeWidth={1.75} />}
            hint="Value of receipts"
          />
          <StatCard
            label="Collected"
            value={money(kpis.paid)}
            icon={<Receipt size={20} strokeWidth={1.75} />}
            hint={`${money(kpis.balance)} outstanding`}
          />
        </StatsGrid>

        <PlatformDataTable
          className="[&_table]:min-w-[1180px]"
          columns={columns}
          data={pageRows}
          rowKey={(r) => r.id}
          loading={loading}
          emptyMessage="No sells yet"
          emptyAction={
            <button
              type="button"
              className="btn-primary"
              onClick={() => setWizardOpen(true)}
            >
              <Plus className="h-4 w-4" /> New Sell
            </button>
          }
          page={page}
          pageSize={pageSize}
          total={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          onRowClick={setSelected}
          onView={setSelected}
          toolbar={
            <ListToolbar
              resultLabel={`${filtered.length} receipt${filtered.length === 1 ? "" : "s"}`}
              resultHint={periodText}
              pageSize={pageSize}
              onPageSizeChange={setPageSize}
            />
          }
        />

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-white p-4 shadow-soft sm:p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-navy">
                  Sells report · by month
                </p>
                <p className="text-xs text-muted">
                  Revenue collected across the selected period.
                </p>
              </div>
              <span className="rounded-full bg-primary/20 px-2.5 py-1 text-[10px] font-bold text-navy">
                {money(kpis.amount)}
              </span>
            </div>
            {monthlyReport.length ? (
              <ul className="space-y-2.5">
                {monthlyReport.map((m) => (
                  <li key={m.key}>
                    <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                      <span className="font-semibold text-navy">{m.label}</span>
                      <span className="tabular-nums text-muted">
                        {money(m.total)} · {m.receipts} receipts
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.max(4, Math.round((m.total / maxMonthValue) * 100))}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted">
                No sells in this period.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-white p-4 shadow-soft sm:p-5">
            <div className="mb-4">
              <p className="text-sm font-bold text-navy">
                Sells report · top items
              </p>
              <p className="text-xs text-muted">
                Uniform items sold most often in this period.
              </p>
            </div>
            {topItems.length ? (
              <ul className="space-y-3">
                {topItems.map((item, index) => (
                  <li key={item.name} className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-navy">
                          {item.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted">
                          {item.qty} pcs
                        </span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{
                            width: `${Math.max(4, Math.round((item.qty / maxItemQty) * 100))}%`,
                          }}
                        />
                      </div>
                      <p className="mt-0.5 text-[10px] text-muted">
                        {money(item.value)} sold
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted">
                No item sales in this period.
              </p>
            )}
          </div>
        </div>
      </div>

      {wizardOpen ? (
        <DistributionWizard
          open={wizardOpen}
          onClose={() => setWizardOpen(false)}
          onIssued={() => void load()}
          students={students}
          stock={stock}
        />
      ) : null}

      {selected ? (
        <DistributionDetailDrawer
          receipt={selected}
          orgName={orgName}
          onClose={() => setSelected(null)}
          onPrint={() => setPrintReceipt(toReceiptData(selected))}
          onPdf={() => void downloadReceipt(selected)}
        />
      ) : null}

      {printReceipt ? (
        <ReceiptModal
          receipt={printReceipt}
          onClose={() => setPrintReceipt(null)}
        />
      ) : null}
    </PlatformPageLayout>
  );
}

function DistributionDetailDrawer({
  receipt,
  orgName,
  onClose,
  onPrint,
  onPdf,
}: {
  receipt: DistributionReceipt;
  orgName: string;
  onClose: () => void;
  onPrint: () => void;
  onPdf: () => void;
}) {
  const student = receipt.student;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy/40">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 bg-navy px-5 py-4 text-white">
          <div>
            <p className="text-[11px] font-medium text-white/70">Sell receipt</p>
            <h3 className="font-mono text-lg font-bold">
              {receipt.receiptNumber}
            </h3>
            <p className="text-xs text-white/60">{orgName}</p>
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 hover:bg-white/10"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <section className="flex items-center gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-border">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy text-lg font-bold text-white">
              {student ? `${student.firstName[0]}${student.lastName[0]}` : "?"}
            </span>
            <div className="min-w-0">
              <p className="font-bold text-navy">
                {student ? `${student.firstName} ${student.lastName}` : ""}
              </p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <span className="rounded-full bg-primary/25 px-2 py-0.5 text-[10px] font-bold text-navy">
                  {student?.className ?? ""}
                </span>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-muted">
                  {shuleCode(student)}
                </span>
              </div>
            </div>
          </section>

          <section>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted">
              Items
            </p>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              {(receipt.lines ?? []).map((l) => (
                <li
                  key={l.id}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-navy">
                      {l.variant?.product?.name ?? "Item"}
                    </p>
                    <p className="text-xs text-muted">
                      Size {l.variant?.size ?? ""}
                      {l.variant?.color ? ` · ${l.variant.color}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold tabular-nums text-navy">
                      ×{l.quantity}
                    </p>
                    <p className="text-[11px] text-muted">
                      {money(num(l.unitPrice) * l.quantity)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2 rounded-2xl border border-border p-4 text-sm">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
              Payment
            </p>
            <div className="flex justify-between">
              <span className="text-muted">Subtotal</span>
              <span className="tabular-nums font-medium">
                {money(num(receipt.subtotal))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Discount</span>
              <span className="tabular-nums font-medium">
                {money(num(receipt.discount))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Paid</span>
              <span className="tabular-nums font-semibold text-emerald-700">
                {money(num(receipt.paid))}
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 font-bold">
              <span>Balance</span>
              <span className="tabular-nums text-amber-700">
                {money(num(receipt.balance))}
              </span>
            </div>
          </section>
        </div>

        <footer className="flex gap-2 border-t border-border p-4">
          <button
            type="button"
            className="btn-secondary flex-1"
            onClick={onPrint}
          >
            <Printer className="h-4 w-4" /> Print
          </button>
          <button
            type="button"
            className="btn-primary flex-1"
            onClick={onPdf}
          >
            <Download className="h-4 w-4" /> Receipt PDF
          </button>
        </footer>
      </div>
    </div>
  );
}
