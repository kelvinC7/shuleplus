"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Package,
  Percent,
  Receipt,
  RefreshCw,
  Scissors,
  Search,
  ShoppingCart,
  TrendingUp,
  UserX,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PlatformPageLayout } from "@/components/platform-page-layout";
import {
  PlatformDataTable,
  type PlatformTableColumn,
} from "@/components/platform-data-table";
import { ListToolbar, StatusBadge } from "@/components/list-ui";
import { StatCard, StatsGrid } from "@/components/stat-card";
import { useAcademicPeriod } from "@/contexts/academic-period-context";
import { useAuth } from "@/contexts/auth-context";
import { usePagedRows } from "@/hooks/use-paged-rows";
import { exportToExcel, exportToPdf } from "@/lib/export-utils";
import { cn } from "@/lib/utils";
import { matchesAcademicPeriod } from "@/modules/fabric/fabric-utils";
import { uniformApi } from "@/services/uniform-api";

type ReportType =
  | "profit"
  | "sales"
  | "receivables"
  | "purchases"
  | "stock-value"
  | "stock"
  | "missing-students"
  | "fabric"
  | "tailor";

type DateMode = "all" | "date" | "week";

type ReportRow = Record<string, unknown> & { __key: string };

interface ReportDef {
  type: ReportType;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  supportsDate: boolean;
  statusOptions?: { value: string; label: string }[];
}

const REPORTS: ReportDef[] = [
  {
    type: "profit",
    label: "Profit Report",
    shortLabel: "Profit",
    description: "Revenue, cost of goods and gross margin by item and invoice.",
    icon: TrendingUp,
    tone: "bg-amber-50 text-amber-800 ring-amber-100",
    supportsDate: true,
  },
  {
    type: "sales",
    label: "Sales & Payments",
    shortLabel: "Sales",
    description: "Invoices, customers, totals and payment status.",
    icon: Wallet,
    tone: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    supportsDate: true,
    statusOptions: [
      { value: "PAID", label: "Paid" },
      { value: "PARTIAL", label: "Partial" },
      { value: "PENDING", label: "Pending" },
    ],
  },
  {
    type: "receivables",
    label: "Outstanding Payments",
    shortLabel: "Receivables",
    description: "Unpaid and partially paid invoices with balances due.",
    icon: Receipt,
    tone: "bg-amber-50 text-amber-800 ring-amber-100",
    supportsDate: true,
    statusOptions: [
      { value: "PENDING", label: "Pending" },
      { value: "PARTIAL", label: "Partial" },
    ],
  },
  {
    type: "purchases",
    label: "Purchase Spend",
    shortLabel: "Purchases",
    description: "Supplier spend, unit costs and quantities received.",
    icon: ShoppingCart,
    tone: "bg-sky-50 text-sky-800 ring-sky-100",
    supportsDate: true,
  },
  {
    type: "stock-value",
    label: "Stock Valuation",
    shortLabel: "Valuation",
    description: "Cost and retail value of available stock on hand.",
    icon: Boxes,
    tone: "bg-teal-50 text-teal-800 ring-teal-100",
    supportsDate: false,
  },
  {
    type: "stock",
    label: "Stock Health",
    shortLabel: "Stock",
    description: "Available, reserved, sold and damaged units by variant.",
    icon: Package,
    tone: "bg-sky-50 text-sky-800 ring-sky-100",
    supportsDate: false,
    statusOptions: [
      { value: "low", label: "Low stock" },
      { value: "watch", label: "Watch" },
      { value: "ok", label: "Healthy" },
    ],
  },
  {
    type: "missing-students",
    label: "Uniform Coverage",
    shortLabel: "Coverage",
    description: "Students who still have no owned uniform item.",
    icon: UserX,
    tone: "bg-rose-50 text-rose-700 ring-rose-100",
    supportsDate: false,
  },
  {
    type: "fabric",
    label: "Fabric Consumption",
    shortLabel: "Fabric",
    description: "Meters issued by roll, tailor and production date.",
    icon: Layers,
    tone: "bg-violet-50 text-violet-800 ring-violet-100",
    supportsDate: true,
  },
  {
    type: "tailor",
    label: "Tailor Performance",
    shortLabel: "Tailoring",
    description: "Production orders, received output and tailoring cost.",
    icon: Scissors,
    tone: "bg-navy/5 text-navy ring-navy/10",
    supportsDate: true,
    statusOptions: [
      { value: "WAITING", label: "Waiting" },
      { value: "IN_PROGRESS", label: "In progress" },
      { value: "COMPLETED", label: "Completed" },
      { value: "CANCELLED", label: "Cancelled" },
    ],
  },
];

const ROW_DATE_KEY: Partial<Record<ReportType, string>> = {
  profit: "date",
  sales: "createdAt",
  receivables: "date",
  purchases: "date",
  fabric: "date",
  tailor: "updatedAt",
};

function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function money(value: unknown): string {
  const n = toNumber(value);
  const sign = n < 0 ? "-" : "";
  return `${sign}RWF ${Math.abs(Math.round(n)).toLocaleString()}`;
}

function pct(value: unknown): string {
  return `${toNumber(value).toFixed(1)}%`;
}

function text(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function formatDay(value: unknown): string {
  if (!value) return "—";
  const raw = String(value);
  const d = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusLabel(value: unknown): string {
  const s = String(value ?? "").trim();
  if (!s) return "—";
  if (s.toUpperCase() === "OK") return "Healthy";
  return s
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}

function statusTone(status: string) {
  const s = status.toUpperCase();
  if (["PAID", "COMPLETED", "OK", "HEALTHY"].includes(s))
    return "success" as const;
  if (["PARTIAL", "WATCH", "IN_PROGRESS", "WAITING"].includes(s))
    return "warning" as const;
  if (["PENDING", "LOW", "CANCELLED"].includes(s)) return "danger" as const;
  return "neutral" as const;
}

function toDateInput(d: Date) {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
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

function currentWeekValue() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor(
    (now.getTime() - start.getTime()) / (24 * 60 * 60 * 1000),
  );
  const week = Math.ceil((days + start.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(week).padStart(2, "0")}`;
}

function prettyHeader(key: string) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function formatCell(key: string, value: unknown) {
  if (value == null || value === "") return "";
  if (typeof value === "number") {
    if (/total|revenue|cost|profit|price|amount/i.test(key)) return money(value);
    if (/meter/i.test(key))
      return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} m`;
    return value.toLocaleString();
  }
  return String(value);
}

function badgeForStatus(value: unknown) {
  const raw = String(value ?? "");
  if (!raw) return <span className="text-muted">—</span>;
  return (
    <StatusBadge tone={statusTone(raw)} pill>
      {statusLabel(raw)}
    </StatusBadge>
  );
}

function MoneyCell({
  value,
  tone = "default",
}: {
  value: unknown;
  tone?: "default" | "profit" | "cost";
}) {
  const n = toNumber(value);
  return (
    <span
      className={cn(
        "tabular-nums text-sm font-semibold",
        tone === "cost"
          ? "text-slate-600"
          : tone === "profit"
            ? n < 0
              ? "text-rose-600"
              : "text-emerald-700"
            : "text-navy",
      )}
    >
      {money(n)}
    </span>
  );
}

function NumberCell({
  value,
  suffix,
}: {
  value: unknown;
  suffix?: string;
}) {
  return (
    <span className="tabular-nums text-sm font-semibold text-navy">
      {toNumber(value).toLocaleString()}
      {suffix ? ` ${suffix}` : ""}
    </span>
  );
}

function buildColumns(type: ReportType): PlatformTableColumn<ReportRow>[] {
  if (type === "profit") {
    return [
      {
        key: "date",
        header: "Date",
        render: (r) => (
          <span className="text-xs font-medium text-muted">
            {formatDay(r.date)}
          </span>
        ),
      },
      {
        key: "invoice",
        header: "Invoice",
        render: (r) => (
          <span className="font-mono text-xs font-semibold text-navy">
            {text(r.invoice)}
          </span>
        ),
      },
      {
        key: "product",
        header: "Item",
        render: (r) => (
          <div className="min-w-[140px]">
            <p className="truncate text-sm font-semibold text-navy">
              {text(r.product)}
            </p>
            <p className="text-[11px] text-muted">Size {text(r.size)}</p>
          </div>
        ),
      },
      {
        key: "qty",
        header: "Qty",
        className: "text-right",
        render: (r) => <NumberCell value={r.qty} />,
      },
      {
        key: "revenue",
        header: "Revenue",
        className: "text-right",
        render: (r) => <MoneyCell value={r.revenue} />,
      },
      {
        key: "cost",
        header: "Cost",
        className: "text-right",
        render: (r) => <MoneyCell value={r.cost} tone="cost" />,
      },
      {
        key: "profit",
        header: "Gross Profit",
        className: "text-right",
        render: (r) => <MoneyCell value={r.profit} tone="profit" />,
      },
      {
        key: "margin",
        header: "Margin",
        className: "text-right",
        render: (r) => {
          const m = toNumber(r.margin);
          return (
            <span
              className={cn(
                "inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                m >= 25
                  ? "bg-emerald-50 text-emerald-700"
                  : m >= 10
                    ? "bg-amber-50 text-amber-700"
                    : "bg-rose-50 text-rose-700",
              )}
            >
              {pct(m)}
            </span>
          );
        },
      },
    ];
  }

  if (type === "sales") {
    return [
      {
        key: "invoiceNumber",
        header: "Invoice",
        render: (r) => (
          <span className="font-mono text-xs font-bold text-navy">
            {text(r.invoiceNumber)}
          </span>
        ),
      },
      {
        key: "customerName",
        header: "Customer",
        render: (r) => (
          <span className="text-sm font-semibold text-navy">
            {text(r.customerName)}
          </span>
        ),
      },
      {
        key: "total",
        header: "Total",
        className: "text-right",
        render: (r) => <MoneyCell value={r.total} />,
      },
      {
        key: "paymentStatus",
        header: "Payment",
        render: (r) => badgeForStatus(r.paymentStatus),
      },
      {
        key: "createdAt",
        header: "Date",
        render: (r) => (
          <span className="text-xs font-medium text-muted">
            {formatDay(r.createdAt)}
          </span>
        ),
      },
    ];
  }

  if (type === "receivables") {
    return [
      {
        key: "invoice",
        header: "Invoice",
        render: (r) => (
          <span className="font-mono text-xs font-bold text-navy">
            {text(r.invoice)}
          </span>
        ),
      },
      {
        key: "customer",
        header: "Customer",
        render: (r) => (
          <span className="text-sm font-semibold text-navy">
            {text(r.customer)}
          </span>
        ),
      },
      {
        key: "total",
        header: "Total",
        className: "text-right",
        render: (r) => <MoneyCell value={r.total} />,
      },
      {
        key: "paid",
        header: "Paid",
        className: "text-right",
        render: (r) => <MoneyCell value={r.paid} />,
      },
      {
        key: "balance",
        header: "Balance",
        className: "text-right",
        render: (r) => (
          <span className="tabular-nums text-sm font-bold text-amber-700">
            {money(r.balance)}
          </span>
        ),
      },
      {
        key: "status",
        header: "Status",
        render: (r) => badgeForStatus(r.status),
      },
      {
        key: "date",
        header: "Date",
        render: (r) => (
          <span className="text-xs font-medium text-muted">
            {formatDay(r.date)}
          </span>
        ),
      },
    ];
  }

  if (type === "purchases") {
    return [
      {
        key: "date",
        header: "Date",
        render: (r) => (
          <span className="text-xs font-medium text-muted">
            {formatDay(r.date)}
          </span>
        ),
      },
      {
        key: "reference",
        header: "Reference",
        render: (r) => (
          <span className="font-mono text-xs text-muted">
            {text(r.reference)}
          </span>
        ),
      },
      {
        key: "item",
        header: "Item",
        render: (r) => (
          <div className="min-w-[150px]">
            <p className="truncate text-sm font-semibold text-navy">
              {text(r.item)}
            </p>
            <p className="text-[11px] text-muted">Size {text(r.size)}</p>
          </div>
        ),
      },
      {
        key: "qty",
        header: "Qty",
        className: "text-right",
        render: (r) => <NumberCell value={r.qty} suffix="pcs" />,
      },
      {
        key: "unitCost",
        header: "Unit Cost",
        className: "text-right",
        render: (r) => <MoneyCell value={r.unitCost} tone="cost" />,
      },
      {
        key: "totalCost",
        header: "Total Cost",
        className: "text-right",
        render: (r) => <MoneyCell value={r.totalCost} />,
      },
      {
        key: "supplier",
        header: "Supplier",
        render: (r) => (
          <span className="text-sm text-navy">{text(r.supplier)}</span>
        ),
      },
    ];
  }

  if (type === "stock-value") {
    return [
      {
        key: "product",
        header: "Item",
        render: (r) => (
          <div className="min-w-[160px]">
            <p className="truncate text-sm font-semibold text-navy">
              {text(r.product)}
            </p>
            <p className="text-[11px] text-muted">Size {text(r.size)}</p>
          </div>
        ),
      },
      {
        key: "available",
        header: "Available",
        className: "text-right",
        render: (r) => <NumberCell value={r.available} suffix="pcs" />,
      },
      {
        key: "unitCost",
        header: "Unit Cost",
        className: "text-right",
        render: (r) => <MoneyCell value={r.unitCost} tone="cost" />,
      },
      {
        key: "stockValue",
        header: "Stock Value",
        className: "text-right",
        render: (r) => <MoneyCell value={r.stockValue} />,
      },
      {
        key: "retailValue",
        header: "Retail Value",
        className: "text-right",
        render: (r) => <MoneyCell value={r.retailValue} />,
      },
      {
        key: "potentialProfit",
        header: "Potential Profit",
        className: "text-right",
        render: (r) => <MoneyCell value={r.potentialProfit} tone="profit" />,
      },
    ];
  }

  if (type === "stock") {
    return [
      {
        key: "product",
        header: "Item",
        render: (r) => (
          <div className="min-w-[160px]">
            <p className="truncate text-sm font-semibold text-navy">
              {text(r.product)}
            </p>
            <p className="text-[11px] text-muted">Size {text(r.size)}</p>
          </div>
        ),
      },
      {
        key: "available",
        header: "Available",
        className: "text-right",
        render: (r) => <NumberCell value={r.available} suffix="pcs" />,
      },
      {
        key: "reserved",
        header: "Reserved",
        className: "text-right",
        render: (r) => <NumberCell value={r.reserved} />,
      },
      {
        key: "sold",
        header: "Sold",
        className: "text-right",
        render: (r) => <NumberCell value={r.sold} />,
      },
      {
        key: "damaged",
        header: "Damaged",
        className: "text-right",
        render: (r) => <NumberCell value={r.damaged} />,
      },
      {
        key: "status",
        header: "Status",
        render: (r) => badgeForStatus(r.status),
      },
    ];
  }

  if (type === "missing-students") {
    return [
      {
        key: "studentId",
        header: "Student ID",
        render: (r) => (
          <span className="font-mono text-xs font-semibold text-navy">
            {text(r.studentId)}
          </span>
        ),
      },
      {
        key: "name",
        header: "Student",
        render: (r) => (
          <span className="text-sm font-semibold text-navy">
            {text(r.name)}
          </span>
        ),
      },
      {
        key: "className",
        header: "Class",
        render: (r) => (
          <span className="text-sm text-navy">{text(r.className)}</span>
        ),
      },
      {
        key: "gender",
        header: "Gender",
        render: (r) => (
          <span className="text-sm capitalize text-muted">
            {String(r.gender ?? "").toLowerCase() || "—"}
          </span>
        ),
      },
    ];
  }

  if (type === "fabric") {
    return [
      {
        key: "date",
        header: "Date",
        render: (r) => (
          <span className="text-xs font-medium text-muted">
            {formatDay(r.date)}
          </span>
        ),
      },
      {
        key: "fabric",
        header: "Fabric",
        render: (r) => (
          <span className="text-sm font-semibold text-navy">
            {text(r.fabric)}
          </span>
        ),
      },
      {
        key: "roll",
        header: "Roll",
        render: (r) => (
          <span className="font-mono text-xs text-muted">{text(r.roll)}</span>
        ),
      },
      {
        key: "meters",
        header: "Meters",
        className: "text-right",
        render: (r) => (
          <span className="tabular-nums text-sm font-semibold text-navy">
            {toNumber(r.meters).toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}{" "}
            m
          </span>
        ),
      },
      {
        key: "tailor",
        header: "Tailor",
        render: (r) => (
          <span className="text-sm text-navy">{text(r.tailor)}</span>
        ),
      },
      {
        key: "expectedPieces",
        header: "Est. Pieces",
        className: "text-right",
        render: (r) => <NumberCell value={r.expectedPieces} />,
      },
      {
        key: "notes",
        header: "Notes",
        render: (r) => (
          <span className="line-clamp-1 max-w-[220px] text-xs text-muted">
            {text(r.notes)}
          </span>
        ),
      },
    ];
  }

  return [
    {
      key: "updatedAt",
      header: "Updated",
      render: (r) => (
        <span className="text-xs font-medium text-muted">
          {formatDay(r.updatedAt)}
        </span>
      ),
    },
    {
      key: "tailor",
      header: "Tailor",
      render: (r) => (
        <span className="text-sm font-semibold text-navy">
          {text(r.tailor)}
        </span>
      ),
    },
    {
      key: "fabric",
      header: "Fabric",
      render: (r) => (
        <span className="text-sm text-navy">{text(r.fabric)}</span>
      ),
    },
    {
      key: "metersIssued",
      header: "Meters Issued",
      className: "text-right",
      render: (r) => (
        <span className="tabular-nums text-sm font-semibold text-navy">
          {toNumber(r.metersIssued).toLocaleString(undefined, {
            maximumFractionDigits: 2,
          })}{" "}
          m
        </span>
      ),
    },
    {
      key: "expectedOutput",
      header: "Expected",
      className: "text-right",
      render: (r) => <NumberCell value={r.expectedOutput} />,
    },
    {
      key: "received",
      header: "Received",
      className: "text-right",
      render: (r) => <NumberCell value={r.received} />,
    },
    {
      key: "cost",
      header: "Cost",
      className: "text-right",
      render: (r) => <MoneyCell value={r.cost} />,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => badgeForStatus(r.status),
    },
  ];
}

function buildKpis(type: ReportType, rows: ReportRow[]) {
  if (type === "profit") {
    const revenue = rows.reduce((s, r) => s + toNumber(r.revenue), 0);
    const cost = rows.reduce((s, r) => s + toNumber(r.cost), 0);
    const profit = rows.reduce((s, r) => s + toNumber(r.profit), 0);
    const qty = rows.reduce((s, r) => s + toNumber(r.qty), 0);
    const invoices = new Set(
      rows.map((r) => r.invoice).filter(Boolean),
    ).size;
    const products = new Set(
      rows.map((r) => r.product).filter(Boolean),
    ).size;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
    return [
      {
        label: "Revenue",
        value: money(revenue),
        hint: `${qty.toLocaleString()} units sold`,
        icon: <Wallet size={20} strokeWidth={1.75} />,
      },
      {
        label: "Cost of Goods",
        value: money(cost),
        hint: `${invoices} invoice${invoices === 1 ? "" : "s"}`,
        icon: <Package size={20} strokeWidth={1.75} />,
      },
      {
        label: "Gross Profit",
        value: money(profit),
        hint: profit >= 0 ? "Profitable period" : "Loss-making period",
        icon: <TrendingUp size={20} strokeWidth={1.75} />,
        valueClassName: profit >= 0 ? "text-emerald-700" : "text-rose-600",
      },
      {
        label: "Profit Margin",
        value: pct(margin),
        hint: `${products} product${products === 1 ? "" : "s"}`,
        icon: <Percent size={20} strokeWidth={1.75} />,
        valueClassName:
          margin >= 20
            ? "text-emerald-700"
            : margin >= 0
              ? "text-amber-700"
              : "text-rose-600",
      },
    ];
  }

  if (type === "sales") {
    const revenue = rows.reduce((s, r) => s + toNumber(r.total), 0);
    const paid = rows.filter(
      (r) => String(r.paymentStatus ?? "").toUpperCase() === "PAID",
    ).length;
    const followUp = rows.filter((r) => {
      const st = String(r.paymentStatus ?? "").toUpperCase();
      return st === "PARTIAL" || st === "PENDING";
    }).length;
    return [
      {
        label: "Invoices",
        value: rows.length,
        hint: "Sales in this period",
        icon: <FileText size={20} strokeWidth={1.75} />,
      },
      {
        label: "Revenue",
        value: money(revenue),
        hint: "Total invoiced value",
        icon: <Wallet size={20} strokeWidth={1.75} />,
      },
      {
        label: "Paid",
        value: paid,
        hint: "Fully settled invoices",
        icon: <CheckCircle2 size={20} strokeWidth={1.75} />,
        valueClassName: "text-emerald-700",
      },
      {
        label: "Follow-up",
        value: followUp,
        hint: "Partial or pending payment",
        icon: <AlertTriangle size={20} strokeWidth={1.75} />,
        valueClassName: followUp > 0 ? "text-amber-700" : undefined,
      },
    ];
  }

  if (type === "receivables") {
    const total = rows.reduce((s, r) => s + toNumber(r.total), 0);
    const paid = rows.reduce((s, r) => s + toNumber(r.paid), 0);
    const balance = rows.reduce((s, r) => s + toNumber(r.balance), 0);
    return [
      {
        label: "Open Invoices",
        value: rows.length,
        hint: "Awaiting settlement",
        icon: <Receipt size={20} strokeWidth={1.75} />,
      },
      {
        label: "Invoiced",
        value: money(total),
        hint: "Value of open invoices",
        icon: <FileText size={20} strokeWidth={1.75} />,
      },
      {
        label: "Collected",
        value: money(paid),
        hint: "Paid against open invoices",
        icon: <CheckCircle2 size={20} strokeWidth={1.75} />,
        valueClassName: "text-emerald-700",
      },
      {
        label: "Outstanding",
        value: money(balance),
        hint: "Balance still due",
        icon: <AlertTriangle size={20} strokeWidth={1.75} />,
        valueClassName: balance > 0 ? "text-amber-700" : undefined,
      },
    ];
  }

  if (type === "purchases") {
    const qty = rows.reduce((s, r) => s + toNumber(r.qty), 0);
    const spend = rows.reduce((s, r) => s + toNumber(r.totalCost), 0);
    const suppliers = new Set(
      rows.map((r) => r.supplier).filter(Boolean),
    ).size;
    const references = new Set(
      rows.map((r) => r.reference).filter(Boolean),
    ).size;
    return [
      {
        label: "Purchase Records",
        value: references || rows.length,
        hint: `${rows.length} stock-in line${rows.length === 1 ? "" : "s"}`,
        icon: <ShoppingCart size={20} strokeWidth={1.75} />,
      },
      {
        label: "Units Received",
        value: qty.toLocaleString(),
        hint: "Pieces added to stock",
        icon: <Package size={20} strokeWidth={1.75} />,
      },
      {
        label: "Purchase Spend",
        value: money(spend),
        hint: "Cost of received stock",
        icon: <Wallet size={20} strokeWidth={1.75} />,
      },
      {
        label: "Suppliers",
        value: suppliers,
        hint: "Suppliers in this period",
        icon: <Users size={20} strokeWidth={1.75} />,
      },
    ];
  }

  if (type === "stock-value") {
    const units = rows.reduce((s, r) => s + toNumber(r.available), 0);
    const stockValue = rows.reduce((s, r) => s + toNumber(r.stockValue), 0);
    const retailValue = rows.reduce((s, r) => s + toNumber(r.retailValue), 0);
    const potentialProfit = rows.reduce(
      (s, r) => s + toNumber(r.potentialProfit),
      0,
    );
    return [
      {
        label: "Variants",
        value: rows.length,
        hint: "In-stock variants",
        icon: <Boxes size={20} strokeWidth={1.75} />,
      },
      {
        label: "Units On Hand",
        value: units.toLocaleString(),
        hint: "Available pieces",
        icon: <Package size={20} strokeWidth={1.75} />,
      },
      {
        label: "Stock Value",
        value: money(stockValue),
        hint: `Retail ${money(retailValue)}`,
        icon: <Wallet size={20} strokeWidth={1.75} />,
      },
      {
        label: "Potential Profit",
        value: money(potentialProfit),
        hint: "If all stock sells at list price",
        icon: <TrendingUp size={20} strokeWidth={1.75} />,
        valueClassName: "text-emerald-700",
      },
    ];
  }

  if (type === "stock") {
    const available = rows.reduce((s, r) => s + toNumber(r.available), 0);
    const reserved = rows.reduce((s, r) => s + toNumber(r.reserved), 0);
    const sold = rows.reduce((s, r) => s + toNumber(r.sold), 0);
    const low = rows.filter(
      (r) => String(r.status ?? "").toUpperCase() === "LOW",
    ).length;
    return [
      {
        label: "Available Units",
        value: available.toLocaleString(),
        hint: "Ready to sell",
        icon: <Package size={20} strokeWidth={1.75} />,
      },
      {
        label: "Reserved",
        value: reserved.toLocaleString(),
        hint: "Held for students",
        icon: <Users size={20} strokeWidth={1.75} />,
      },
      {
        label: "Sold",
        value: sold.toLocaleString(),
        hint: "Lifetime units sold",
        icon: <CheckCircle2 size={20} strokeWidth={1.75} />,
      },
      {
        label: "Low Stock",
        value: low,
        hint: "Variants needing restock",
        icon: <AlertTriangle size={20} strokeWidth={1.75} />,
        valueClassName: low > 0 ? "text-amber-700" : undefined,
      },
    ];
  }

  if (type === "missing-students") {
    const girls = rows.filter(
      (r) => String(r.gender ?? "").toUpperCase() === "FEMALE",
    ).length;
    const boys = rows.filter(
      (r) => String(r.gender ?? "").toUpperCase() === "MALE",
    ).length;
    const classes = new Set(
      rows.map((r) => r.className).filter(Boolean),
    ).size;
    return [
      {
        label: "Students Missing",
        value: rows.length,
        hint: "No owned uniform recorded",
        icon: <UserX size={20} strokeWidth={1.75} />,
      },
      {
        label: "Girls",
        value: girls,
        hint: "Female students",
        icon: <Users size={20} strokeWidth={1.75} />,
      },
      {
        label: "Boys",
        value: boys,
        hint: "Male students",
        icon: <Users size={20} strokeWidth={1.75} />,
      },
      {
        label: "Classes",
        value: classes,
        hint: "Classes affected",
        icon: <Layers size={20} strokeWidth={1.75} />,
      },
    ];
  }

  if (type === "fabric") {
    const meters = rows.reduce((s, r) => s + toNumber(r.meters), 0);
    const pieces = rows.reduce((s, r) => s + toNumber(r.expectedPieces), 0);
    const tailors = new Set(rows.map((r) => r.tailor).filter(Boolean)).size;
    return [
      {
        label: "Fabric Issues",
        value: rows.length,
        hint: "Stock-out batches",
        icon: <Layers size={20} strokeWidth={1.75} />,
      },
      {
        label: "Meters Issued",
        value: `${meters.toLocaleString(undefined, {
          maximumFractionDigits: 1,
        })} m`,
        hint: "Total fabric consumption",
        icon: <Scissors size={20} strokeWidth={1.75} />,
      },
      {
        label: "Estimated Pieces",
        value: pieces.toLocaleString(),
        hint: "Expected uniform output",
        icon: <Package size={20} strokeWidth={1.75} />,
      },
      {
        label: "Tailors",
        value: tailors,
        hint: "Tailors involved",
        icon: <Users size={20} strokeWidth={1.75} />,
      },
    ];
  }

  const completed = rows.filter(
    (r) => String(r.status ?? "").toUpperCase() === "COMPLETED",
  ).length;
  const received = rows.reduce((s, r) => s + toNumber(r.received), 0);
  const cost = rows.reduce((s, r) => s + toNumber(r.cost), 0);
  return [
    {
      label: "Orders",
      value: rows.length,
      hint: "Production orders",
      icon: <Scissors size={20} strokeWidth={1.75} />,
    },
    {
      label: "Completed",
      value: completed,
      hint: "Finished by tailors",
      icon: <CheckCircle2 size={20} strokeWidth={1.75} />,
      valueClassName: "text-emerald-700",
    },
    {
      label: "Received",
      value: received.toLocaleString(),
      hint: "Pieces received back",
      icon: <Package size={20} strokeWidth={1.75} />,
    },
    {
      label: "Tailoring Cost",
      value: money(cost),
      hint: "Total production cost",
      icon: <Wallet size={20} strokeWidth={1.75} />,
    },
  ];
}

function buildTotals(
  type: ReportType,
  rows: ReportRow[],
): Record<string, unknown> | undefined {
  if (type === "profit") {
    const revenue = rows.reduce((s, r) => s + toNumber(r.revenue), 0);
    const cost = rows.reduce((s, r) => s + toNumber(r.cost), 0);
    const profit = rows.reduce((s, r) => s + toNumber(r.profit), 0);
    return {
      date: "TOTAL",
      invoice: "",
      product: "",
      qty: rows.reduce((s, r) => s + toNumber(r.qty), 0),
      revenue,
      cost,
      profit,
      margin: revenue > 0 ? (profit / revenue) * 100 : 0,
    };
  }
  if (type === "sales") {
    return {
      invoiceNumber: "TOTAL",
      customerName: "",
      total: rows.reduce((s, r) => s + toNumber(r.total), 0),
      paymentStatus: "",
      createdAt: "",
    };
  }
  if (type === "receivables") {
    return {
      invoice: "TOTAL",
      customer: "",
      total: rows.reduce((s, r) => s + toNumber(r.total), 0),
      paid: rows.reduce((s, r) => s + toNumber(r.paid), 0),
      balance: rows.reduce((s, r) => s + toNumber(r.balance), 0),
      status: "",
      date: "",
    };
  }
  if (type === "purchases") {
    return {
      date: "TOTAL",
      reference: "",
      item: "",
      qty: rows.reduce((s, r) => s + toNumber(r.qty), 0),
      unitCost: "",
      totalCost: rows.reduce((s, r) => s + toNumber(r.totalCost), 0),
      supplier: "",
    };
  }
  if (type === "stock-value") {
    return {
      product: "TOTAL",
      size: "",
      available: rows.reduce((s, r) => s + toNumber(r.available), 0),
      unitCost: "",
      stockValue: rows.reduce((s, r) => s + toNumber(r.stockValue), 0),
      retailValue: rows.reduce((s, r) => s + toNumber(r.retailValue), 0),
      potentialProfit: rows.reduce(
        (s, r) => s + toNumber(r.potentialProfit),
        0,
      ),
    };
  }
  if (type === "stock") {
    return {
      product: "TOTAL",
      available: rows.reduce((s, r) => s + toNumber(r.available), 0),
      reserved: rows.reduce((s, r) => s + toNumber(r.reserved), 0),
      sold: rows.reduce((s, r) => s + toNumber(r.sold), 0),
      damaged: rows.reduce((s, r) => s + toNumber(r.damaged), 0),
      status: "",
    };
  }
  if (type === "missing-students") {
    return {
      studentId: "TOTAL",
      name: `${rows.length} student${rows.length === 1 ? "" : "s"}`,
      className: "",
      gender: "",
    };
  }
  if (type === "fabric") {
    return {
      date: "TOTAL",
      fabric: "",
      roll: "",
      meters: rows.reduce((s, r) => s + toNumber(r.meters), 0),
      tailor: "",
      expectedPieces: rows.reduce(
        (s, r) => s + toNumber(r.expectedPieces),
        0,
      ),
      notes: "",
    };
  }
  return {
    updatedAt: "TOTAL",
    tailor: "",
    fabric: "",
    metersIssued: rows.reduce((s, r) => s + toNumber(r.metersIssued), 0),
    expectedOutput: rows.reduce(
      (s, r) => s + toNumber(r.expectedOutput),
      0,
    ),
    received: rows.reduce((s, r) => s + toNumber(r.received), 0),
    cost: rows.reduce((s, r) => s + toNumber(r.cost), 0),
    status: "",
  };
}

export function ReportsView() {
  const { user, summary } = useAuth();
  const { settings } = useAcademicPeriod();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus Uniforms";

  const [activeType, setActiveType] = useState<ReportType>("profit");
  const [result, setResult] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [reportQuery, setReportQuery] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [dateMode, setDateMode] = useState<DateMode>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [week, setWeek] = useState(currentWeekValue());

  const active = REPORTS.find((r) => r.type === activeType) ?? REPORTS[0];
  const ActiveIcon = active.icon;
  const weekBounds = useMemo(
    () => (dateMode === "week" ? weekRange(week) : null),
    [dateMode, week],
  );
  const effectiveFrom =
    dateMode === "week"
      ? (weekBounds?.from ?? "")
      : dateMode === "date"
        ? dateFrom
        : "";
  const effectiveTo =
    dateMode === "week"
      ? (weekBounds?.to ?? "")
      : dateMode === "date"
        ? dateTo
        : "";

  const rows = useMemo<ReportRow[]>(() => {
    return result.map((row, index) => {
      const base = {
        ...row,
        __key: `${activeType}-${index}-${String(
          row.invoice ??
            row.invoiceNumber ??
            row.studentId ??
            row.product ??
            row.date ??
            index,
        )}`,
      };
      if (activeType !== "profit") return base;
      const revenue = toNumber(row.revenue);
      const profit = toNumber(row.profit);
      return {
        ...base,
        margin: revenue > 0 ? (profit / revenue) * 100 : 0,
      };
    });
  }, [result, activeType]);

  const filteredRows = useMemo(() => {
    const dateKey = ROW_DATE_KEY[activeType];
    if (!dateKey || (!year && !term)) return rows;
    return rows.filter((row) =>
      matchesAcademicPeriod(String(row[dateKey] ?? ""), year, term),
    );
  }, [rows, activeType, year, term]);

  const columns = useMemo(() => buildColumns(activeType), [activeType]);
  const kpis = useMemo(
    () => buildKpis(activeType, filteredRows),
    [activeType, filteredRows],
  );
  const paging = usePagedRows(filteredRows, 10);

  const filteredReports = useMemo(() => {
    const q = reportQuery.trim().toLowerCase();
    if (!q) return REPORTS;
    return REPORTS.filter((r) =>
      `${r.label} ${r.shortLabel} ${r.description}`
        .toLowerCase()
        .includes(q),
    );
  }, [reportQuery]);

  useEffect(() => {
    function onDocMouseDown(event: MouseEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  const periodLabel = useMemo(() => {
    if (dateMode === "week" && weekBounds) {
      const weekNumber = week.split("-W")[1] ?? week;
      return `Week ${weekNumber} · ${weekBounds.from} to ${weekBounds.to}`;
    }
    if (dateMode === "date" && (dateFrom || dateTo))
      return `${dateFrom || "Start"} to ${dateTo || "Today"}`;
    const period = [year, term].filter(Boolean).join(" · ");
    return period || "All periods";
  }, [dateMode, week, weekBounds, dateFrom, dateTo, year, term]);

  const exportRows = useMemo(
    () => filteredRows.map(({ __key, ...rest }) => rest),
    [filteredRows],
  );
  const exportColumns = useMemo(
    () => columns.map((column) => ({
      header: column.header,
      accessor: column.key,
    })),
    [columns],
  );
  const exportTotals = useMemo(
    () => buildTotals(activeType, filteredRows),
    [activeType, filteredRows],
  );
  const exportSummary = useMemo(
    () =>
      kpis.map((kpi) => ({
        label: kpi.label,
        value: String(kpi.value),
      })),
    [kpis],
  );

  const profitInsights = useMemo(() => {
    if (activeType !== "profit" || !filteredRows.length) return null;
    const months = new Map<
      string,
      { key: string; label: string; revenue: number; profit: number }
    >();
    const items = new Map<
      string,
      { name: string; profit: number; units: number; revenue: number }
    >();

    for (const row of filteredRows) {
      const raw = String(row.date ?? "");
      const d = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
      const key = Number.isNaN(d.getTime())
        ? "unknown"
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const month = months.get(key) ?? {
        key,
        label: Number.isNaN(d.getTime())
          ? "Unknown"
          : d.toLocaleString(undefined, { month: "short", year: "2-digit" }),
        revenue: 0,
        profit: 0,
      };
      month.revenue += toNumber(row.revenue);
      month.profit += toNumber(row.profit);
      months.set(key, month);

      const name = String(row.product ?? "Item");
      const item = items.get(name) ?? {
        name,
        profit: 0,
        units: 0,
        revenue: 0,
      };
      item.profit += toNumber(row.profit);
      item.units += toNumber(row.qty);
      item.revenue += toNumber(row.revenue);
      items.set(name, item);
    }

    return {
      months: [...months.values()]
        .filter((m) => m.key !== "unknown")
        .sort((a, b) => a.key.localeCompare(b.key))
        .slice(-8),
      items: [...items.values()].sort((a, b) => b.profit - a.profit).slice(0, 6),
    };
  }, [activeType, filteredRows]);

  const maxMonthProfit = Math.max(
    1,
    ...(profitInsights?.months.map((m) => Math.max(0, m.profit)) ?? [1]),
  );
  const maxItemProfit = Math.max(
    1,
    ...(profitInsights?.items.map((i) => Math.max(0, i.profit)) ?? [1]),
  );

  async function runReport(
    type: ReportType,
    overrides?: Partial<{
      search: string;
      status: string;
      dateFrom: string;
      dateTo: string;
    }>,
  ) {
    setActiveType(type);
    setLoading(true);
    try {
      const data = await uniformApi.reports.get<Record<string, unknown>>(type, {
        search: overrides?.search ?? search,
        status: overrides?.status ?? status,
        dateFrom: overrides?.dateFrom ?? effectiveFrom,
        dateTo: overrides?.dateTo ?? effectiveTo,
      });
      setResult(Array.isArray(data.rows) ? data.rows : []);
    } catch {
      toast.error("Failed to load report");
      setResult([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runReport("profit");
    // Only load the default report once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectReport(type: ReportType) {
    const def = REPORTS.find((r) => r.type === type) ?? REPORTS[0];
    setActiveType(type);
    setStatus("");
    setPickerOpen(false);
    setReportQuery("");
    paging.setPage(1);
    if (!def.supportsDate) {
      setYear("");
      setTerm("");
      setDateMode("all");
      setDateFrom("");
      setDateTo("");
    }
    void runReport(type, {
      status: "",
      dateFrom: def.supportsDate ? effectiveFrom : "",
      dateTo: def.supportsDate ? effectiveTo : "",
    });
  }

  function resetFilters() {
    setSearch("");
    setStatus("");
    setYear("");
    setTerm("");
    setDateMode("all");
    setDateFrom("");
    setDateTo("");
    setWeek(currentWeekValue());
    paging.setPage(1);
    void runReport(activeType, {
      search: "",
      status: "",
      dateFrom: "",
      dateTo: "",
    });
  }

  async function handlePdf() {
    if (!exportRows.length) return;
    setExporting("pdf");
    try {
      await exportToPdf({
        title: active.label,
        subtitle: `${orgName} · ${periodLabel}`,
        organizationName: orgName,
        userName: user?.email,
        columns: exportColumns,
        data: exportRows,
        totals: exportTotals,
        summary: exportSummary,
        fileName: `${orgName}_${active.type}_report`,
        orientation: "landscape",
      });
      toast.success("PDF report exported");
    } catch {
      toast.error("PDF export failed");
    } finally {
      setExporting(null);
    }
  }

  async function handleExcel() {
    if (!exportRows.length) return;
    setExporting("excel");
    try {
      exportToExcel({
        title: active.label,
        subtitle: `${orgName} · ${periodLabel}`,
        organizationName: orgName,
        userName: user?.email,
        columns: exportColumns,
        data: exportRows,
        totals: exportTotals,
        fileName: `${orgName}_${active.type}_report`,
      });
      toast.success("Excel report exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  return (
    <PlatformPageLayout
      title="Reports"
      subtitle="Profit-first analytics across sales, payments, purchases, stock, fabric and tailoring."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportedRowsAvailable(filteredRows)}
            onClick={() => void handlePdf()}
          >
            <FileText size={15} />
            {exporting === "pdf" ? "Exporting…" : "Export PDF"}
          </button>
          <button
            type="button"
            className="btn-secondary !py-2"
            disabled={!!exporting || !exportedRowsAvailable(filteredRows)}
            onClick={() => void handleExcel()}
          >
            <FileSpreadsheet size={15} />
            {exporting === "excel" ? "Exporting…" : "Export Excel"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <section className="rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div ref={pickerRef} className="relative min-w-0 flex-1">
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-white px-3.5 py-3 text-left shadow-sm transition hover:border-navy/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                aria-expanded={pickerOpen}
                onClick={() => setPickerOpen((v) => !v)}
              >
                <span
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1",
                    active.tone,
                  )}
                >
                  <ActiveIcon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                    Selected report
                  </span>
                  <span className="block truncate text-sm font-bold text-navy">
                    {active.label}
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    {active.description}
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted transition",
                    pickerOpen && "rotate-180",
                  )}
                />
              </button>

              {pickerOpen ? (
                <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-border bg-white shadow-xl">
                  <div className="border-b border-border p-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                      <input
                        autoFocus
                        className="input !rounded-lg !py-2 pl-9 pr-9"
                        value={reportQuery}
                        onChange={(e) => setReportQuery(e.target.value)}
                        placeholder="Search reports…"
                      />
                      {reportQuery ? (
                        <button
                          type="button"
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-navy"
                          onClick={() => setReportQuery("")}
                          aria-label="Clear report search"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <ul className="max-h-72 overflow-y-auto p-1.5">
                    {filteredReports.map((report) => {
                      const ReportIcon = report.icon;
                      const selected = report.type === activeType;
                      return (
                        <li key={report.type}>
                          <button
                            type="button"
                            className={cn(
                              "flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-left transition",
                              selected
                                ? "bg-primary/15"
                                : "hover:bg-slate-50",
                            )}
                            onClick={() => selectReport(report.type)}
                          >
                            <span
                              className={cn(
                                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1",
                                report.tone,
                              )}
                            >
                              <ReportIcon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-navy">
                                {report.label}
                              </span>
                              <span className="block text-[11px] leading-snug text-muted">
                                {report.description}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {!filteredReports.length ? (
                      <li className="px-3 py-6 text-center text-sm text-muted">
                        No report matches “{reportQuery}”.
                      </li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-primary !rounded-xl !py-2.5"
                onClick={() => void runReport(activeType)}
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
                className="btn-ghost !rounded-xl !py-2.5"
                onClick={resetFilters}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted">
              <Filter className="h-3.5 w-3.5" />
              Filters
            </div>
            <div
              className={cn(
                "grid gap-2 sm:grid-cols-2",
                active.supportsDate
                  ? "xl:grid-cols-5"
                  : "xl:grid-cols-3",
              )}
            >
              <label className="block min-w-0">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Search
                </span>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    className="input !rounded-lg pl-9"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      active.type === "profit"
                        ? "Invoice, item or size…"
                        : "Search this report…"
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void runReport(activeType);
                    }}
                  />
                </div>
              </label>

              {active.supportsDate ? (
                <>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Date mode
                    </span>
                    <select
                      className="input !rounded-lg !py-2"
                      value={dateMode}
                      onChange={(e) =>
                        setDateMode(e.target.value as DateMode)
                      }
                    >
                      <option value="all">All dates</option>
                      <option value="date">Specific dates</option>
                      <option value="week">Week</option>
                    </select>
                  </label>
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
                </>
              ) : null}

              {active.statusOptions?.length ? (
                <label className="block min-w-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Status
                  </span>
                  <select
                    className="input !rounded-lg !py-2"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {active.statusOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            {dateMode !== "all" ? (
              <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-3">
                {dateMode === "date" ? (
                  <>
                    <label className="block min-w-[140px] flex-1">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
                        From date
                      </span>
                      <input
                        type="date"
                        className="input !rounded-lg !py-2"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                      />
                    </label>
                    <label className="block min-w-[140px] flex-1">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
                        To date
                      </span>
                      <input
                        type="date"
                        className="input !rounded-lg !py-2"
                        value={dateTo}
                        min={dateFrom || undefined}
                        onChange={(e) => setDateTo(e.target.value)}
                      />
                    </label>
                  </>
                ) : (
                  <label className="block min-w-[180px] flex-1">
                    <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
                      Select week
                    </span>
                    <input
                      type="week"
                      className="input !rounded-lg !py-2"
                      value={week}
                      onChange={(e) => setWeek(e.target.value)}
                    />
                  </label>
                )}
                <span className="flex items-center gap-1.5 pb-2 text-xs font-medium text-muted">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {periodLabel}
                </span>
              </div>
            ) : null}
          </div>
        </section>

        <StatsGrid>
          {kpis.map((kpi) => (
            <StatCard
              key={kpi.label}
              label={kpi.label}
              value={kpi.value}
              hint={kpi.hint}
              icon={kpi.icon}
              valueClassName={kpi.valueClassName}
            />
          ))}
        </StatsGrid>

        {profitInsights ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-white p-4 shadow-soft sm:p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-navy">
                    Monthly profit trend
                  </p>
                  <p className="text-xs text-muted">
                    Gross profit across the selected period.
                  </p>
                </div>
                <span className="rounded-full bg-primary/20 px-2.5 py-1 text-[10px] font-bold text-navy">
                  {money(
                    filteredRows.reduce(
                      (s, r) => s + toNumber(r.profit),
                      0,
                    ),
                  )}
                </span>
              </div>
              {profitInsights.months.length ? (
                <ul className="space-y-2.5">
                  {profitInsights.months.map((month) => (
                    <li key={month.key}>
                      <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-navy">
                          {month.label}
                        </span>
                        <span
                          className={cn(
                            "tabular-nums",
                            month.profit >= 0
                              ? "text-muted"
                              : "text-rose-600",
                          )}
                        >
                          {money(month.profit)}
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            month.profit >= 0
                              ? "bg-emerald-500"
                              : "bg-rose-400",
                          )}
                          style={{
                            width: `${Math.max(
                              4,
                              Math.round(
                                (Math.max(0, month.profit) / maxMonthProfit) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-sm text-muted">
                  No dated profit rows in this period.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-border bg-white p-4 shadow-soft sm:p-5">
              <div className="mb-4">
                <p className="text-sm font-bold text-navy">
                  Top profit items
                </p>
                <p className="text-xs text-muted">
                  Items contributing the most gross profit.
                </p>
              </div>
              {profitInsights.items.length ? (
                <ul className="space-y-3">
                  {profitInsights.items.map((item, index) => (
                    <li key={item.name} className="flex items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-navy">
                            {item.name}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 tabular-nums",
                              item.profit >= 0
                                ? "text-muted"
                                : "text-rose-600",
                            )}
                          >
                            {money(item.profit)}
                          </span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{
                              width: `${Math.max(
                                4,
                                Math.round(
                                  (Math.max(0, item.profit) / maxItemProfit) *
                                    100,
                                ),
                              )}%`,
                            }}
                          />
                        </div>
                        <p className="mt-0.5 text-[10px] text-muted">
                          {item.units.toLocaleString()} pcs ·{" "}
                          {money(item.revenue)} revenue
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-center text-sm text-muted">
                  No item profit rows in this period.
                </p>
              )}
            </div>
          </div>
        ) : null}

        <PlatformDataTable
          className="[&_table]:min-w-[980px]"
          variant="soft"
          showRowNumbers
          columns={columns}
          data={paging.pageRows}
          rowKey={(row) => row.__key}
          loading={loading}
          emptyMessage={`No ${active.shortLabel.toLowerCase()} records match these filters`}
          emptyAction={
            <button
              type="button"
              className="btn-secondary !py-2"
              onClick={resetFilters}
            >
              Reset filters
            </button>
          }
          page={paging.page}
          pageSize={paging.pageSize}
          total={filteredRows.length}
          totalPages={paging.totalPages}
          onPageChange={paging.setPage}
          onPageSizeChange={paging.setPageSize}
          toolbar={
            <ListToolbar
              icon={<ActiveIcon />}
              resultLabel={`${filteredRows.length} record${
                filteredRows.length === 1 ? "" : "s"
              }`}
              resultHint={periodLabel}
              pageSize={paging.pageSize}
              onPageSizeChange={paging.setPageSize}
            />
          }
        />
      </div>
    </PlatformPageLayout>
  );
}

function exportedRowsAvailable(rows: ReportRow[]) {
  return rows.length > 0;
}
