"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Package,
  PackageX,
  Plus,
  Printer,
  Receipt,
  Search,
  Upload,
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
  ItemThumb,
  ListToolbar,
  StatusBadge,
  inDateRange,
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
import type { StockPurchase, UniformProduct } from "@/types";
import { ProductFormWizard } from "./product-form-wizard";
import { ProductDetailDrawer } from "./product-detail-drawer";
import {
  downloadPurchaseReceiptPdf,
  printPurchaseReceiptPdf,
  type PurchaseReceiptData,
} from "./purchase-receipt-pdf";

type Tab = "purchases" | "items";
type DateMode = "all" | "date" | "week";

function money(n: number) {
  return `RWF ${Math.round(n).toLocaleString()}`;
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

function productImage(p: UniformProduct): string | null {
  const images = p.images as { role?: string; dataUrl?: string }[] | undefined;
  if (!Array.isArray(images)) return null;
  const main =
    images.find((i) => i?.role === "main" && i.dataUrl) ??
    images.find((i) => i?.dataUrl);
  return main?.dataUrl ?? null;
}

function stockFor(p: UniformProduct) {
  return (p.variants ?? []).reduce(
    (sum, v) => sum + (v.stockBalance?.available ?? 0),
    0,
  );
}

function stockStatus(qty: number, reorder = 20): "in" | "low" | "out" {
  if (qty <= 0) return "out";
  if (qty <= reorder) return "low";
  return "in";
}

function genderLabel(g: string) {
  if (g === "MALE") return "Boys";
  if (g === "FEMALE") return "Girls";
  return "Unisex";
}

function educationLabel(e: string) {
  const map: Record<string, string> = {
    NURSERY: "Nursery",
    PRIMARY: "Primary",
    SECONDARY: "O-Level",
    TVET: "A-Level",
    ALL: "All levels",
  };
  return map[e] ?? e;
}

function variantLabel(p: StockPurchase) {
  return [
    p.variant.size,
    p.variant.color,
    p.variant.sleeve && p.variant.sleeve !== "NA"
      ? p.variant.sleeve.toLowerCase()
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function purchaseReceipt(p: StockPurchase): PurchaseReceiptData {
  return {
    purchaseId: p.id,
    receiptNumber: `PUR-${p.id.slice(0, 8).toUpperCase()}`,
    itemName: p.variant.product.name,
    sku: p.variant.sku,
    size: p.variant.size,
    color: p.variant.color,
    supplier: p.supplier,
    quantity: p.quantity,
    unitCost: p.unitCost,
    totalCost: p.totalCost,
    reference: p.reference,
    notes: p.notes,
    purchasedAt: p.createdAt,
    issuedBy: p.createdBy ?? undefined,
    academicYear: p.academicYear,
    term: p.term,
  };
}

export function ProductsView() {
  const { user, summary } = useAuth();
  const { settings, year: periodYear, term: periodTerm } = useAcademicPeriod();
  const orgName =
    (summary as { organizationName?: string } | null)?.organizationName ??
    "ShulePlus School";

  const [tab, setTab] = useState<Tab>("purchases");

  // Purchase history
  const [purchases, setPurchases] = useState<StockPurchase[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [year, setYear] = useState("");
  const [term, setTerm] = useState("");
  const [dateMode, setDateMode] = useState<DateMode>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [week, setWeek] = useState(currentWeekValue());
  const [selectedPurchase, setSelectedPurchase] =
    useState<StockPurchase | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  // Items catalog
  const [products, setProducts] = useState<UniformProduct[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemSearch, setItemSearch] = useState("");
  const [status, setStatus] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<UniformProduct | null>(null);
  const [viewProduct, setViewProduct] = useState<UniformProduct | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const loadPurchases = useCallback(async () => {
    setPurchasesLoading(true);
    try {
      setPurchases(await uniformApi.stock.purchases());
    } catch {
      toast.error("Failed to load purchase history");
    } finally {
      setPurchasesLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setItemsLoading(true);
    try {
      setProducts(await uniformApi.products.list());
    } catch {
      toast.error("Failed to load uniform items");
    } finally {
      setItemsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPurchases();
    void loadProducts();
  }, [loadPurchases, loadProducts]);

  useEffect(() => {
    setYear(periodYear || "");
    setTerm(periodTerm || "");
  }, [periodYear, periodTerm]);

  const weekBounds = useMemo(
    () => (dateMode === "week" ? weekRange(week) : null),
    [dateMode, week],
  );
  const effectiveFrom =
    dateMode === "week" ? (weekBounds?.from ?? "") : dateMode === "date" ? dateFrom : "";
  const effectiveTo =
    dateMode === "week" ? (weekBounds?.to ?? "") : dateMode === "date" ? dateTo : "";

  const supplierOptions = useMemo(
    () =>
      Array.from(new Set(purchases.map((p) => p.supplier).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [purchases],
  );

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (supplier && p.supplier !== supplier) return false;
      if ((year || term) && !matchesAcademicPeriod(p.createdAt, year, term))
        return false;
      if (!inDateRange(p.createdAt, effectiveFrom, effectiveTo)) return false;
      if (!q) return true;
      const product = p.variant.product;
      return `${product.name} ${product.sku ?? ""} ${p.variant.sku} ${p.variant.size} ${p.variant.color ?? ""} ${p.supplier} ${p.reference ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [purchases, search, supplier, year, term, effectiveFrom, effectiveTo]);

  const purchaseKpis = useMemo(() => {
    const units = filteredPurchases.reduce((s, p) => s + p.quantity, 0);
    const value = filteredPurchases.reduce((s, p) => s + p.totalCost, 0);
    const suppliers = new Set(
      filteredPurchases.map((p) => p.supplier).filter(Boolean),
    ).size;
    return { count: filteredPurchases.length, units, value, suppliers };
  }, [filteredPurchases]);

  const purchasePager = usePagedRows(filteredPurchases);

  const filteredProducts = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (status === "active" && !p.isActive) return false;
      if (status === "hidden" && p.isActive) return false;
      const qty = stockFor(p);
      const ss = stockStatus(qty);
      if (stockFilter === "in" && ss !== "in") return false;
      if (stockFilter === "low" && ss !== "low") return false;
      if (stockFilter === "out" && ss !== "out") return false;
      if (!q) return true;
      return `${p.name} ${p.sku ?? ""} ${p.barcode ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [products, itemSearch, status, stockFilter]);

  const itemKpis = useMemo(() => {
    const total = filteredProducts.length;
    const active = filteredProducts.filter((p) => p.isActive).length;
    const low = filteredProducts.filter(
      (p) => stockStatus(stockFor(p)) === "low",
    ).length;
    const out = filteredProducts.filter(
      (p) => stockStatus(stockFor(p)) === "out",
    ).length;
    return { total, active, low, out };
  }, [filteredProducts]);

  const itemPager = usePagedRows(filteredProducts);

  const periodLabel = useMemo(() => {
    if (dateMode === "week" && week)
      return `Week ${week}${weekBounds ? ` · ${weekBounds.from} to ${weekBounds.to}` : ""}`;
    if (dateMode === "date" && (dateFrom || dateTo))
      return `${dateFrom || "Start"} to ${dateTo || "Today"}`;
    return [year, term].filter(Boolean).join(" · ") || "All periods";
  }, [dateMode, week, weekBounds, dateFrom, dateTo, year, term]);

  const purchaseExportRows = useMemo(
    () =>
      filteredPurchases.map((p) => ({
        date: new Date(p.createdAt).toLocaleDateString(),
        item: p.variant.product.name,
        sku: p.variant.sku,
        variant: variantLabel(p),
        supplier: p.supplier || "—",
        quantity: p.quantity,
        unitCost: Math.round(p.unitCost),
        totalCost: Math.round(p.totalCost),
        reference: p.reference || "",
      })),
    [filteredPurchases],
  );

  const purchaseExportColumns = [
    { header: "Date", accessor: "date" },
    { header: "Item", accessor: "item" },
    { header: "SKU", accessor: "sku" },
    { header: "Variant", accessor: "variant" },
    { header: "Supplier", accessor: "supplier" },
    { header: "Qty", accessor: "quantity" },
    { header: "Unit Cost (RWF)", accessor: "unitCost" },
    { header: "Total Cost (RWF)", accessor: "totalCost" },
    { header: "Reference", accessor: "reference" },
  ];

  const purchaseExportTotals = {
    date: "TOTAL",
    item: "",
    sku: "",
    variant: "",
    supplier: "",
    quantity: purchaseKpis.units,
    unitCost: "",
    totalCost: Math.round(purchaseKpis.value),
    reference: "",
  };

  const monthlyReport = useMemo(() => {
    const buckets = new Map<
      string,
      { key: string; label: string; units: number; value: number }
    >();
    for (const p of filteredPurchases) {
      const d = new Date(p.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const current = buckets.get(key) ?? {
        key,
        label: d.toLocaleString(undefined, {
          month: "short",
          year: "2-digit",
        }),
        units: 0,
        value: 0,
      };
      current.units += p.quantity;
      current.value += p.totalCost;
      buckets.set(key, current);
    }
    return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-8);
  }, [filteredPurchases]);

  const topItems = useMemo(() => {
    const buckets = new Map<
      string,
      { name: string; units: number; value: number }
    >();
    for (const p of filteredPurchases) {
      const key = p.variant.product.id;
      const current = buckets.get(key) ?? {
        name: p.variant.product.name,
        units: 0,
        value: 0,
      };
      current.units += p.quantity;
      current.value += p.totalCost;
      buckets.set(key, current);
    }
    return [...buckets.values()].sort((a, b) => b.units - a.units).slice(0, 6);
  }, [filteredPurchases]);

  const maxMonthValue = Math.max(1, ...monthlyReport.map((m) => m.value));
  const maxItemUnits = Math.max(1, ...topItems.map((i) => i.units));

  async function handlePurchasePdf() {
    if (!purchaseExportRows.length) return;
    setExporting("pdf");
    try {
      await exportToPdf({
        title: "Uniform Purchase Report",
        subtitle: periodLabel,
        organizationName: orgName,
        userName: user?.email || undefined,
        columns: purchaseExportColumns,
        data: purchaseExportRows,
        totals: purchaseExportTotals,
        summary: [
          { label: "Purchases", value: String(purchaseKpis.count) },
          { label: "Units", value: String(purchaseKpis.units) },
          { label: "Purchase value", value: money(purchaseKpis.value) },
          { label: "Suppliers", value: String(purchaseKpis.suppliers) },
        ],
        fileName: `${orgName}_uniform_purchases`,
        orientation: "landscape",
      });
      toast.success("Purchase report PDF exported");
    } catch {
      toast.error("PDF export failed");
    } finally {
      setExporting(null);
    }
  }

  function handlePurchaseExcel() {
    if (!purchaseExportRows.length) return;
    setExporting("excel");
    try {
      exportToExcel({
        title: "Uniform Purchase Report",
        subtitle: periodLabel,
        organizationName: orgName,
        userName: user?.email || undefined,
        columns: purchaseExportColumns,
        data: purchaseExportRows,
        totals: purchaseExportTotals,
        fileName: `${orgName}_uniform_purchases`,
      });
      toast.success("Purchase report Excel exported");
    } catch {
      toast.error("Excel export failed");
    } finally {
      setExporting(null);
    }
  }

  async function downloadReceipt(p: StockPurchase) {
    try {
      await downloadPurchaseReceiptPdf(purchaseReceipt(p));
      toast.success("Purchase receipt downloaded");
    } catch {
      toast.error("Could not build purchase receipt");
    }
  }

  async function printReceipt(p: StockPurchase) {
    try {
      await printPurchaseReceiptPdf(purchaseReceipt(p));
    } catch {
      toast.error("Print window blocked");
    }
  }

  function resetPurchaseFilters() {
    setSearch("");
    setSupplier("");
    setYear("");
    setTerm("");
    setDateMode("all");
    setDateFrom("");
    setDateTo("");
    setWeek(currentWeekValue());
  }

  const purchaseColumns: PlatformTableColumn<StockPurchase>[] = [
    {
      key: "date",
      header: "Purchased",
      render: (p) => (
        <div className="min-w-[96px]">
          <p className="text-sm font-semibold text-navy">
            {new Date(p.createdAt).toLocaleDateString()}
          </p>
          <p className="text-[11px] text-muted">{timeAgo(p.createdAt)}</p>
        </div>
      ),
    },
    {
      key: "item",
      header: "Item",
      render: (p) => (
        <div className="flex items-center gap-3">
          <ItemThumb
            src={productImage(p.variant.product)}
            fallback={p.variant.product.name}
          />
          <div className="min-w-0">
            <p className="truncate font-semibold text-navy">
              {p.variant.product.name}
            </p>
            <p className="truncate font-mono text-[11px] text-muted">
              {p.variant.sku}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "variant",
      header: "Variant",
      render: (p) => (
        <span className="text-sm text-navy">{variantLabel(p) || "—"}</span>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      render: (p) =>
        p.supplier ? (
          <span className="text-sm text-navy">{p.supplier}</span>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
    {
      key: "qty",
      header: "Qty",
      render: (p) => (
        <span className="tabular-nums font-semibold text-navy">
          {p.quantity}
        </span>
      ),
    },
    {
      key: "unitCost",
      header: "Unit Cost",
      render: (p) => (
        <span className="tabular-nums text-sm text-muted">
          {money(p.unitCost)}
        </span>
      ),
    },
    {
      key: "totalCost",
      header: "Total",
      render: (p) => (
        <span className="tabular-nums font-semibold text-navy">
          {money(p.totalCost)}
        </span>
      ),
    },
    {
      key: "reference",
      header: "Reference",
      render: (p) => (
        <span className="font-mono text-[11px] text-muted">
          {p.reference || "—"}
        </span>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (p) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-ghost !px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedPurchase(p);
            }}
          >
            <Eye className="h-3.5 w-3.5" /> View
          </button>
          <button
            type="button"
            className="btn-ghost !px-2 text-xs"
            title="Download purchase receipt"
            onClick={(e) => {
              e.stopPropagation();
              void downloadReceipt(p);
            }}
          >
            <Receipt className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const itemColumns: PlatformTableColumn<UniformProduct>[] = [
    {
      key: "item",
      header: "Item",
      render: (p) => (
        <div className="flex items-center gap-3">
          <ItemThumb src={productImage(p)} fallback={p.name} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-navy">{p.name}</p>
            <p className="text-xs text-muted">
              {educationLabel(p.educationLevel)} · {genderLabel(p.gender)}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "code",
      header: "Code",
      render: (p) => (
        <span className="font-mono text-xs font-medium text-navy">
          {p.sku || ""}
        </span>
      ),
    },
    {
      key: "variants",
      header: "Variants",
      render: (p) => {
        const variants = p.variants ?? [];
        const sizes = new Set(variants.map((v) => v.size)).size;
        const colors = new Set(variants.map((v) => v.color ?? "")).size;
        return (
          <span className="text-muted">
            {sizes} size{sizes === 1 ? "" : "s"}, {colors} color
            {colors === 1 ? "" : "s"}
          </span>
        );
      },
    },
    {
      key: "price",
      header: "Selling Price",
      render: (p) => (
        <span className="font-semibold tabular-nums text-navy">
          {money(Number(p.sellingPrice))}
        </span>
      ),
    },
    {
      key: "stock",
      header: "Stock",
      render: (p) => (
        <span className="tabular-nums text-navy">{stockFor(p)} pcs</span>
      ),
    },
    {
      key: "stockStatus",
      header: "Stock Status",
      render: (p) => {
        const ss = stockStatus(stockFor(p));
        return (
          <StatusBadge
            tone={ss === "in" ? "success" : ss === "low" ? "warning" : "danger"}
          >
            {ss === "in"
              ? "In Stock"
              : ss === "low"
                ? "Low Stock"
                : "Out of Stock"}
          </StatusBadge>
        );
      },
    },
    {
      key: "updated",
      header: "Updated",
      render: (p) => <span className="text-muted">{timeAgo(p.updatedAt)}</span>,
    },
  ];

  async function duplicate(p: UniformProduct) {
    try {
      await uniformApi.products.create({
        name: `${p.name} (Copy)`,
        sku: undefined,
        barcode: undefined,
        gender: p.gender,
        educationLevel: p.educationLevel,
        color: p.color ?? undefined,
        material: p.material ?? undefined,
        sellingPrice: p.sellingPrice,
        costPrice: p.costPrice,
        supplyMethod: p.supplyMethod,
        fabricMetersPerItem: p.fabricMetersPerItem ?? undefined,
        isActive: false,
        variants: (p.variants ?? []).map((v) => ({
          size: v.size,
          color: v.color ?? undefined,
          sleeve: v.sleeve,
          sellingPrice: v.sellingPrice ?? p.sellingPrice,
          costPrice: v.costPrice ?? p.costPrice,
          openingStock: 0,
        })),
      });
      toast.success("Item duplicated as draft");
      void loadProducts();
    } catch {
      toast.error("Duplicate failed");
    }
  }

  function openView(p: UniformProduct) {
    setViewProduct(p);
  }

  function openEdit(p: UniformProduct) {
    setViewProduct(null);
    setEditProduct(p);
    setOpen(true);
  }

  function exportItemsCsv() {
    const header =
      "name,sku,gender,educationLevel,sellingPrice,costPrice,color,material,isActive";
    const lines = products.map((p) =>
      [
        p.name,
        p.sku ?? "",
        p.gender,
        p.educationLevel,
        p.sellingPrice,
        p.costPrice,
        p.color ?? "",
        p.material ?? "",
        p.isActive ? "true" : "false",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...lines].join("\n")], {
      type: "text/csv",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "uniform-items.csv";
    a.click();
    toast.success("Items CSV downloaded");
  }

  async function importCsv(file: File) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) {
      toast.error("CSV needs a header and rows");
      return;
    }
    const header = lines[0]
      .split(",")
      .map((h) => h.trim().toLowerCase().replace(/"/g, ""));
    const nameIdx = header.findIndex((h) => h === "name");
    if (nameIdx < 0) {
      toast.error("CSV must include a name column");
      return;
    }
    let created = 0;
    for (const line of lines.slice(1)) {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const name = cols[nameIdx];
      if (!name) continue;
      try {
        await uniformApi.products.create({
          name,
          sku: cols[header.indexOf("sku")] || undefined,
          gender: cols[header.indexOf("gender")] || "UNISEX",
          educationLevel: cols[header.indexOf("educationlevel")] || "ALL",
          sellingPrice: cols[header.indexOf("sellingprice")] || "0",
          costPrice: cols[header.indexOf("costprice")] || "0",
          color: cols[header.indexOf("color")] || undefined,
          material: cols[header.indexOf("material")] || undefined,
          isActive: cols[header.indexOf("isactive")] !== "false",
        });
        created += 1;
      } catch {
        /* skip invalid row */
      }
    }
    toast.success(`Imported ${created} item(s)`);
    void loadProducts();
  }

  return (
    <PlatformPageLayout
      title="Uniform Purchase"
      subtitle="Record uniform stock purchases, print receipts, and review purchase performance."
      actions={
        tab === "purchases" ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary !py-2"
              disabled={!!exporting || !purchaseExportRows.length}
              onClick={() => void handlePurchasePdf()}
            >
              <FileText size={15} />
              {exporting === "pdf" ? "Exporting…" : "Export PDF"}
            </button>
            <button
              type="button"
              className="btn-secondary !py-2"
              disabled={!!exporting || !purchaseExportRows.length}
              onClick={handlePurchaseExcel}
            >
              <FileSpreadsheet size={15} />
              {exporting === "excel" ? "Exporting…" : "Excel"}
            </button>
            <button
              type="button"
              className="btn-primary !py-2"
              onClick={() => {
                setEditProduct(null);
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> New Purchase
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary !py-2"
              onClick={exportItemsCsv}
            >
              <Download size={15} /> Export CSV
            </button>
            <button
              type="button"
              className="btn-secondary !py-2"
              onClick={() => importRef.current?.click()}
            >
              <Upload size={15} /> Import
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importCsv(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="btn-primary !py-2"
              onClick={() => {
                setEditProduct(null);
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add New Item
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        <div className="inline-flex rounded-xl border border-border bg-white p-1 shadow-soft">
          {(
            [
              { id: "purchases", label: "Purchase history" },
              { id: "items", label: "Uniform items" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm",
                tab === t.id
                  ? "bg-navy text-white shadow-sm"
                  : "text-muted hover:text-navy",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "purchases" ? (
          <>
            <div className="rounded-xl border border-border bg-white p-3 shadow-soft sm:p-4">
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      className="input !rounded-lg pl-9"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search item, SKU, supplier, reference…"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-ghost !rounded-lg !px-3"
                    onClick={resetPurchaseFilters}
                  >
                    Reset
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block min-w-0">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Date filter
                    </span>
                    <select
                      className="input !rounded-lg !py-2"
                      value={dateMode}
                      onChange={(e) => setDateMode(e.target.value as DateMode)}
                    >
                      <option value="all">All dates</option>
                      <option value="date">Specific dates</option>
                      <option value="week">Week</option>
                    </select>
                  </label>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Supplier
                    </span>
                    <select
                      className="input !rounded-lg !py-2"
                      value={supplier}
                      onChange={(e) => setSupplier(e.target.value)}
                    >
                      <option value="">All suppliers</option>
                      {supplierOptions.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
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
                </div>

                {dateMode !== "all" ? (
                  <div className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3">
                    {dateMode === "date" ? (
                      <>
                        <label className="block min-w-[140px] flex-1">
                          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
                            From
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
                            To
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
                    <span className="text-xs text-muted">
                      Showing: {periodLabel}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            <StatsGrid>
              <StatCard
                label="Purchases"
                value={purchaseKpis.count}
                icon={<Package size={20} strokeWidth={1.75} />}
                hint="Receipts in this filter"
              />
              <StatCard
                label="Units Purchased"
                value={purchaseKpis.units}
                icon={<CheckCircle2 size={20} strokeWidth={1.75} />}
                hint="Pieces added to stock"
              />
              <StatCard
                label="Purchase Value"
                value={money(purchaseKpis.value)}
                icon={<Wallet size={20} strokeWidth={1.75} />}
                hint="Cost of selected purchases"
              />
              <StatCard
                label="Suppliers"
                value={purchaseKpis.suppliers}
                icon={<Receipt size={20} strokeWidth={1.75} />}
                hint="Distinct suppliers"
              />
            </StatsGrid>

            <PlatformDataTable
              className="[&_table]:min-w-[1080px]"
              columns={purchaseColumns}
              data={purchasePager.pageRows}
              rowKey={(p) => p.id}
              loading={purchasesLoading}
              emptyMessage="No uniform purchases match these filters"
              emptyAction={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setEditProduct(null);
                    setOpen(true);
                  }}
                >
                  <Plus size={15} /> New Purchase
                </button>
              }
              page={purchasePager.page}
              pageSize={purchasePager.pageSize}
              total={filteredPurchases.length}
              totalPages={purchasePager.totalPages}
              onPageChange={purchasePager.setPage}
              onPageSizeChange={purchasePager.setPageSize}
              onRowClick={setSelectedPurchase}
              onView={setSelectedPurchase}
              toolbar={
                <ListToolbar
                  resultLabel={`${filteredPurchases.length} purchase${filteredPurchases.length === 1 ? "" : "s"}`}
                  resultHint={periodLabel}
                  pageSize={purchasePager.pageSize}
                  onPageSizeChange={purchasePager.setPageSize}
                />
              }
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-white p-4 shadow-soft sm:p-5">
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-navy">
                      Purchase report · by month
                    </p>
                    <p className="text-xs text-muted">
                      Cost of purchases across the selected period.
                    </p>
                  </div>
                  <span className="rounded-full bg-primary/20 px-2.5 py-1 text-[10px] font-bold text-navy">
                    {money(purchaseKpis.value)}
                  </span>
                </div>
                {monthlyReport.length ? (
                  <ul className="space-y-2.5">
                    {monthlyReport.map((m) => (
                      <li key={m.key}>
                        <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                          <span className="font-semibold text-navy">
                            {m.label}
                          </span>
                          <span className="tabular-nums text-muted">
                            {money(m.value)} · {m.units} pcs
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{
                              width: `${Math.max(4, Math.round((m.value / maxMonthValue) * 100))}%`,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-muted">
                    No purchases in this period.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-border bg-white p-4 shadow-soft sm:p-5">
                <div className="mb-4">
                  <p className="text-sm font-bold text-navy">
                    Purchase report · top items
                  </p>
                  <p className="text-xs text-muted">
                    Items contributing the most purchased units.
                  </p>
                </div>
                {topItems.length ? (
                  <ul className="space-y-3">
                    {topItems.map((item, index) => (
                      <li
                        key={item.name}
                        className="flex items-center gap-3"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-navy">
                              {item.name}
                            </span>
                            <span className="shrink-0 tabular-nums text-muted">
                              {item.units} pcs
                            </span>
                          </div>
                          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{
                                width: `${Math.max(4, Math.round((item.units / maxItemUnits) * 100))}%`,
                              }}
                            />
                          </div>
                          <p className="mt-0.5 text-[10px] text-muted">
                            {money(item.value)} spent
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-center text-sm text-muted">
                    No item purchases in this period.
                  </p>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-xl border border-border bg-white p-3 shadow-soft sm:p-4">
              <div className="flex flex-col gap-3">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    className="input !rounded-lg pl-9"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Search by name, code or barcode…"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                      <option value="active">Active</option>
                      <option value="hidden">Hidden / Draft</option>
                    </select>
                  </label>
                  <label className="block min-w-0">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Stock
                    </span>
                    <select
                      className="input !rounded-lg !py-2"
                      value={stockFilter}
                      onChange={(e) => setStockFilter(e.target.value)}
                    >
                      <option value="">All stock levels</option>
                      <option value="in">In Stock</option>
                      <option value="low">Low Stock</option>
                      <option value="out">Out of Stock</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>

            <StatsGrid>
              <StatCard
                label="Total Items"
                value={itemKpis.total}
                icon={<Package size={20} strokeWidth={1.75} />}
                hint="Uniform catalog"
              />
              <StatCard
                label="Active Items"
                value={itemKpis.active}
                icon={<CheckCircle2 size={20} strokeWidth={1.75} />}
                hint="Visible for selling"
              />
              <StatCard
                label="Low Stock"
                value={itemKpis.low}
                icon={<AlertTriangle size={20} strokeWidth={1.75} />}
                hint="At or below reorder level"
              />
              <StatCard
                label="Out of Stock"
                value={itemKpis.out}
                icon={<PackageX size={20} strokeWidth={1.75} />}
                hint="No units available"
              />
            </StatsGrid>

            <PlatformDataTable
              columns={itemColumns}
              data={itemPager.pageRows}
              rowKey={(p) => p.id}
              loading={itemsLoading}
              emptyMessage="No uniform items found"
              emptyAction={
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setEditProduct(null);
                    setOpen(true);
                  }}
                >
                  <Plus size={15} /> Add New Item
                </button>
              }
              selected={selected}
              onSelectRow={(id) => {
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
              onSelectAll={() => {
                if (selected.size === itemPager.pageRows.length)
                  setSelected(new Set());
                else
                  setSelected(
                    new Set(itemPager.pageRows.map((p) => p.id)),
                  );
              }}
              allSelected={
                itemPager.pageRows.length > 0 &&
                selected.size === itemPager.pageRows.length
              }
              page={itemPager.page}
              pageSize={itemPager.pageSize}
              total={filteredProducts.length}
              totalPages={itemPager.totalPages}
              onPageChange={itemPager.setPage}
              onPageSizeChange={itemPager.setPageSize}
              onRowClick={openView}
              onView={openView}
              onEdit={openEdit}
              onDuplicate={(p) => void duplicate(p)}
              toolbar={
                <ListToolbar
                  resultLabel={`${filteredProducts.length} item${filteredProducts.length === 1 ? "" : "s"} found`}
                  pageSize={itemPager.pageSize}
                  onPageSizeChange={itemPager.setPageSize}
                />
              }
            />
          </>
        )}
      </div>

      <ProductFormWizard
        open={open}
        editProduct={editProduct}
        onClose={() => {
          setOpen(false);
          setEditProduct(null);
        }}
        onSaved={() => {
          void loadProducts();
          void loadPurchases();
        }}
      />

      {viewProduct ? (
        <ProductDetailDrawer
          product={viewProduct}
          onClose={() => setViewProduct(null)}
          onEdit={() => openEdit(viewProduct)}
        />
      ) : null}

      {selectedPurchase ? (
        <PurchaseDetailDrawer
          purchase={selectedPurchase}
          onClose={() => setSelectedPurchase(null)}
          onDownload={() => void downloadReceipt(selectedPurchase)}
          onPrint={() => void printReceipt(selectedPurchase)}
        />
      ) : null}
    </PlatformPageLayout>
  );
}

function PurchaseDetailDrawer({
  purchase,
  onClose,
  onDownload,
  onPrint,
}: {
  purchase: StockPurchase;
  onClose: () => void;
  onDownload: () => void;
  onPrint: () => void;
}) {
  const receipt = purchaseReceipt(purchase);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy/40">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 bg-navy px-5 py-4 text-white">
          <div>
            <p className="text-[11px] font-medium text-white/70">
              Purchase receipt
            </p>
            <h3 className="font-mono text-lg font-bold">
              {receipt.receiptNumber}
            </h3>
            <p className="text-xs text-white/60">
              {new Date(purchase.createdAt).toLocaleString()}
            </p>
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
            <ItemThumb
              src={productImage(purchase.variant.product)}
              fallback={purchase.variant.product.name}
              className="h-14 w-14 rounded-2xl"
            />
            <div className="min-w-0">
              <p className="font-bold text-navy">
                {purchase.variant.product.name}
              </p>
              <p className="mt-1 text-xs text-muted">
                {variantLabel(purchase) || "Standard"} · {purchase.variant.sku}
              </p>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-border p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                Quantity
              </p>
              <p className="mt-1 text-lg font-bold text-navy">
                {purchase.quantity} pcs
              </p>
            </div>
            <div className="rounded-xl border border-border p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                Total cost
              </p>
              <p className="mt-1 text-lg font-bold text-navy">
                {money(purchase.totalCost)}
              </p>
            </div>
          </section>

          <section className="space-y-2 rounded-2xl border border-border p-4 text-sm">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
              Purchase details
            </p>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Supplier</span>
              <span className="font-medium text-navy">
                {purchase.supplier || "—"}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Unit cost</span>
              <span className="tabular-nums font-medium text-navy">
                {money(purchase.unitCost)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Reference</span>
              <span className="font-mono text-xs font-medium text-navy">
                {purchase.reference || "—"}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Academic period</span>
              <span className="font-medium text-navy">
                {[purchase.academicYear, purchase.term]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </span>
            </div>
          </section>

          {purchase.notes ? (
            <section className="rounded-2xl bg-slate-50 p-4 text-sm">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Notes
              </p>
              <p className="mt-1 text-navy">{purchase.notes}</p>
            </section>
          ) : null}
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
            onClick={onDownload}
          >
            <Download className="h-4 w-4" /> Receipt PDF
          </button>
        </footer>
      </div>
    </div>
  );
}
