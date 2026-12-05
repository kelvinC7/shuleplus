import { prisma } from "../config/database";

export type ReportFilters = {
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  search?: string;
  purchaseDateFrom?: string;
  purchaseDateTo?: string;
  salesDateFrom?: string;
  salesDateTo?: string;
  item?: string;
  size?: string;
  academicYear?: string;
  term?: string;
};

function rangeFrom(from?: string, to?: string) {
  const createdAt: { gte?: Date; lte?: Date } = {};
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(0, 0, 0, 0);
      createdAt.gte = d;
    }
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      createdAt.lte = d;
    }
  }
  return Object.keys(createdAt).length ? createdAt : undefined;
}

function dateRange(filters?: ReportFilters) {
  return rangeFrom(filters?.dateFrom, filters?.dateTo);
}

function matchesSearch(haystack: string, search?: string) {
  if (!search?.trim()) return true;
  return haystack.toLowerCase().includes(search.trim().toLowerCase());
}

/** Academic year label for a date, e.g. 2025-2026 (school year starts in September). */
function academicYearOfDate(date: Date) {
  const year = date.getFullYear();
  const start = date.getMonth() >= 8 ? year : year - 1;
  return `${start}-${start + 1}`;
}

/** Term for a date: Term 1 Sep–Dec, Term 2 Jan–Apr, Term 3 May–Aug. */
function termOfDate(date: Date) {
  const month = date.getMonth();
  if (month >= 8) return "Term 1";
  if (month <= 3) return "Term 2";
  return "Term 3";
}

function matchesAcademicPeriod(date: Date, year?: string, term?: string) {
  if (!year && !term) return true;
  if (year && academicYearOfDate(date) !== year) return false;
  if (term && termOfDate(date) !== term) return false;
  return true;
}

export class ReportsService {
  async run(organizationId: string, type: string, filters: ReportFilters = {}) {
    const range = dateRange(filters);
    const status = filters.status?.trim() || "";
    const search = filters.search?.trim() || "";

    switch (type) {
      case "sales": {
        const sales = await prisma.uniformSale.findMany({
          where: {
            organizationId,
            ...(range ? { createdAt: range } : {}),
            ...(status
              ? { paymentStatus: status as "PAID" | "PARTIAL" | "PENDING" }
              : {}),
          },
          include: { lines: true, student: true },
          orderBy: { createdAt: "desc" },
          take: 500,
        });
        const rows = sales
          .map((s) => ({
            invoiceNumber: s.invoiceNumber,
            customerName:
              s.customerName ??
              `${s.student?.firstName ?? ""} ${s.student?.lastName ?? ""}`.trim(),
            total: Number(s.total),
            paymentStatus: s.paymentStatus,
            createdAt: s.createdAt.toISOString().slice(0, 10),
          }))
          .filter((r) =>
            matchesSearch(
              `${r.invoiceNumber} ${r.customerName} ${r.paymentStatus}`,
              search,
            ),
          );
        return { type, rows };
      }

      case "profit": {
        const lines = await prisma.saleLine.findMany({
          where: {
            organizationId,
            ...(range ? { sale: { createdAt: range } } : {}),
          },
          include: {
            variant: { include: { product: true } },
            sale: {
              select: {
                invoiceNumber: true,
                createdAt: true,
                discount: true,
              },
            },
          },
          take: 500,
        });
        const saleSubtotals = new Map<string, number>();
        for (const line of lines) {
          const lineRevenue = Number(line.unitPrice) * line.quantity;
          saleSubtotals.set(
            line.saleId,
            (saleSubtotals.get(line.saleId) ?? 0) + lineRevenue,
          );
        }
        const rows = lines
          .map((l) => {
            const unitPrice = Number(l.unitPrice);
            const cost = Number(l.variant.costPrice ?? 0);
            const lineRevenue = unitPrice * l.quantity;
            const subtotal = saleSubtotals.get(l.saleId) ?? lineRevenue;
            const discount = Number(l.sale.discount ?? 0);
            const discountShare =
              subtotal > 0 ? discount * (lineRevenue / subtotal) : 0;
            const revenue = Math.max(0, lineRevenue - discountShare);
            const profit = revenue - cost * l.quantity;
            return {
              invoice: l.sale.invoiceNumber,
              product: l.variant.product.name,
              size: l.variant.size,
              qty: l.quantity,
              revenue,
              discount: discountShare,
              cost: cost * l.quantity,
              profit,
              date: l.sale.createdAt.toISOString().slice(0, 10),
            };
          })
          .filter((r) =>
            matchesSearch(`${r.invoice} ${r.product} ${r.size}`, search),
          )
          .sort((a, b) => (a.date < b.date ? 1 : -1));
        return { type, rows };
      }

      case "profit-loss": {
        const purchaseRange = rangeFrom(
          filters.purchaseDateFrom,
          filters.purchaseDateTo,
        );
        const salesRange = rangeFrom(
          filters.salesDateFrom,
          filters.salesDateTo,
        );
        const itemFilter = filters.item?.trim().toLowerCase() ?? "";
        const sizeFilter = filters.size?.trim().toLowerCase() ?? "";
        const academicYear = filters.academicYear?.trim() || "";
        const term = filters.term?.trim() || "";
        const hasPurchasePeriod = Boolean(
          purchaseRange || academicYear || term,
        );

        const variants = await prisma.uniformVariant.findMany({
          where: { organizationId },
          include: { product: true, stockBalance: true },
        });
        const variantMap = new Map(
          variants.map((variant) => [variant.id, variant]),
        );

        const movements = await prisma.stockMovement.findMany({
          where: {
            organizationId,
            type: "IN",
            ...(purchaseRange ? { createdAt: purchaseRange } : {}),
          },
          select: {
            variantId: true,
            quantity: true,
            reference: true,
            notes: true,
            createdAt: true,
          },
        });

        const purchases = new Map<
          string,
          { qty: number; cost: number }
        >();
        for (const movement of movements) {
          // Returns are restocked as IN movements but are not purchases.
          if ((movement.reference ?? "").toUpperCase().startsWith("RET-"))
            continue;
          if (/returned to stock/i.test(movement.notes ?? "")) continue;
          if (!matchesAcademicPeriod(movement.createdAt, academicYear, term))
            continue;
          const variant = variantMap.get(movement.variantId);
          if (!variant) continue;
          const unitCost = Number(
            variant.costPrice ?? variant.product.costPrice ?? 0,
          );
          const agg = purchases.get(movement.variantId) ?? {
            qty: 0,
            cost: 0,
          };
          agg.qty += movement.quantity;
          agg.cost += movement.quantity * unitCost;
          purchases.set(movement.variantId, agg);
        }

        const saleLines = await prisma.saleLine.findMany({
          where: {
            organizationId,
            ...(salesRange ? { sale: { createdAt: salesRange } } : {}),
          },
          include: {
            variant: { include: { product: true } },
            sale: { include: { payments: true } },
          },
        });

        const saleSubtotals = new Map<string, number>();
        for (const line of saleLines) {
          const gross = Number(line.unitPrice) * line.quantity;
          saleSubtotals.set(
            line.saleId,
            (saleSubtotals.get(line.saleId) ?? 0) + gross,
          );
        }

        const lineNet = new Map<string, number>();
        const saleNet = new Map<string, number>();
        for (const line of saleLines) {
          const gross = Number(line.unitPrice) * line.quantity;
          const subtotal = saleSubtotals.get(line.saleId) ?? gross;
          const discount = Number(line.sale.discount ?? 0);
          const discountShare =
            subtotal > 0 ? discount * (gross / subtotal) : 0;
          const net = Math.max(0, gross - discountShare);
          lineNet.set(line.id, net);
          saleNet.set(line.saleId, (saleNet.get(line.saleId) ?? 0) + net);
        }

        const salePaid = new Map<string, number>();
        for (const line of saleLines) {
          if (salePaid.has(line.saleId)) continue;
          salePaid.set(
            line.saleId,
            line.sale.payments.reduce(
              (sum, payment) => sum + Number(payment.amount),
              0,
            ),
          );
        }

        const sales = new Map<
          string,
          { qty: number; net: number; received: number }
        >();
        for (const line of saleLines) {
          if (!matchesAcademicPeriod(line.sale.createdAt, academicYear, term))
            continue;
          if (!variantMap.has(line.variantId)) continue;
          const net = lineNet.get(line.id) ?? 0;
          const totalNet = saleNet.get(line.saleId) ?? 0;
          const paid = Math.min(salePaid.get(line.saleId) ?? 0, totalNet);
          const received = totalNet > 0 ? paid * (net / totalNet) : 0;
          const agg = sales.get(line.variantId) ?? {
            qty: 0,
            net: 0,
            received: 0,
          };
          agg.qty += line.quantity;
          agg.net += net;
          agg.received += received;
          sales.set(line.variantId, agg);
        }

        const returns = await prisma.uniformReturn.findMany({
          where: {
            organizationId,
            ...(salesRange ? { createdAt: salesRange } : {}),
          },
          include: {
            lines: {
              include: {
                variant: { include: { product: true } },
                distribution: true,
              },
            },
          },
        });

        const returned = new Map<
          string,
          { qty: number; refund: number }
        >();
        for (const ret of returns) {
          if (!matchesAcademicPeriod(ret.createdAt, academicYear, term))
            continue;
          const totalValue = ret.lines.reduce((sum, line) => {
            const unitPrice = Number(
              line.distribution?.unitPrice ??
                line.variant.sellingPrice ??
                line.variant.product.sellingPrice ??
                0,
            );
            return sum + unitPrice * line.quantity;
          }, 0);
          for (const line of ret.lines) {
            const unitPrice = Number(
              line.distribution?.unitPrice ??
                line.variant.sellingPrice ??
                line.variant.product.sellingPrice ??
                0,
            );
            const value = unitPrice * line.quantity;
            const refund =
              totalValue > 0
                ? Number(ret.refundAmount) * (value / totalValue)
                : 0;
            const agg = returned.get(line.variantId) ?? {
              qty: 0,
              refund: 0,
            };
            agg.qty += line.quantity;
            agg.refund += refund;
            returned.set(line.variantId, agg);
          }
        }

        type GroupedRow = {
          item: string;
          size: string;
          colors: Set<string>;
          purchaseQty: number;
          totalPurchase: number;
          costBasisValue: number;
          costBasisQty: number;
          totalSold: number;
          amountExpected: number;
          amountSold: number;
          amountReceived: number;
          outstanding: number;
          remainQty: number;
          stockValue: number;
          profit: number;
        };

        const grouped = new Map<string, GroupedRow>();
        for (const variant of variants) {
          const product = variant.product;
          const purchase = purchases.get(variant.id);
          const sale = sales.get(variant.id);
          const returnLine = returned.get(variant.id);
          const balance = variant.stockBalance;
          const opening = balance
            ? balance.available +
              balance.reserved +
              balance.sold +
              balance.damaged
            : 0;

          const purchaseQty = purchase
            ? purchase.qty
            : !hasPurchasePeriod && opening > 0
              ? opening
              : 0;
          const purchaseCost = purchase
            ? purchase.cost
            : !hasPurchasePeriod && opening > 0
              ? opening *
                Number(variant.costPrice ?? product.costPrice ?? 0)
              : 0;
          const unitCost =
            purchaseQty > 0
              ? purchaseCost / purchaseQty
              : Number(variant.costPrice ?? product.costPrice ?? 0);
          const sellingPrice = Number(
            variant.sellingPrice ?? product.sellingPrice ?? 0,
          );
          const returnedQty = returnLine?.qty ?? 0;
          const netUnitPrice =
            sale && sale.qty > 0 ? sale.net / sale.qty : sellingPrice;
          const soldQty = Math.max(0, (sale?.qty ?? 0) - returnedQty);
          const amountSold = Math.max(
            0,
            (sale?.net ?? 0) - returnedQty * netUnitPrice,
          );
          const amountReceived = Math.max(
            0,
            (sale?.received ?? 0) - (returnLine?.refund ?? 0),
          );
          const amountExpected = soldQty * sellingPrice;
          const profit = amountSold - purchaseCost;
          const remainQty =
            balance?.available ??
            Math.max(0, purchaseQty - soldQty - (balance?.damaged ?? 0));

          if (purchaseQty <= 0 && soldQty <= 0 && remainQty <= 0) continue;

          const key = `${product.name.trim().toLowerCase()}||${variant.size
            .trim()
            .toLowerCase()}`;
          const row = grouped.get(key) ?? {
            item: product.name,
            size: variant.size,
            colors: new Set<string>(),
            purchaseQty: 0,
            totalPurchase: 0,
            costBasisValue: 0,
            costBasisQty: 0,
            totalSold: 0,
            amountExpected: 0,
            amountSold: 0,
            amountReceived: 0,
            outstanding: 0,
            remainQty: 0,
            stockValue: 0,
            profit: 0,
          };

          if (variant.color) row.colors.add(variant.color);
          row.purchaseQty += purchaseQty;
          row.totalPurchase += purchaseCost;
          const costBasisQty = purchaseQty > 0 ? purchaseQty : soldQty + remainQty;
          row.costBasisValue += unitCost * costBasisQty;
          row.costBasisQty += costBasisQty;
          row.totalSold += soldQty;
          row.amountExpected += amountExpected;
          row.amountSold += amountSold;
          row.amountReceived += amountReceived;
          row.outstanding += Math.max(0, amountSold - amountReceived);
          row.remainQty += remainQty;
          row.stockValue += remainQty * unitCost;
          row.profit += profit;
          grouped.set(key, row);
        }

        const rows = [...grouped.values()]
          .map((row) => ({
            item: row.item,
            size: row.size,
            color: [...row.colors].join(", "),
            unitCost:
              row.costBasisQty > 0
                ? row.costBasisValue / row.costBasisQty
                : 0,
            purchaseQty: row.purchaseQty,
            totalPurchase: row.totalPurchase,
            totalSold: row.totalSold,
            amountExpected: row.amountExpected,
            amountSold: row.amountSold,
            amountReceived: row.amountReceived,
            outstanding: row.outstanding,
            remainQty: row.remainQty,
            stockValue: row.stockValue,
            profit: row.profit,
            margin:
              row.amountSold > 0
                ? (row.profit / row.amountSold) * 100
                : 0,
          }))
          .filter((row) => {
            if (itemFilter && !row.item.toLowerCase().includes(itemFilter))
              return false;
            if (sizeFilter && row.size.toLowerCase() !== sizeFilter)
              return false;
            return matchesSearch(
              `${row.item} ${row.size} ${row.color}`,
              search,
            );
          })
          .sort(
            (a, b) =>
              a.item.localeCompare(b.item) || a.size.localeCompare(b.size),
          );

        return { type, rows };
      }

      case "profit-loss-sales": {
        const salesRange = rangeFrom(filters.salesDateFrom, filters.salesDateTo);
        const itemFilter = filters.item?.trim().toLowerCase() ?? "";
        const sizeFilter = filters.size?.trim().toLowerCase() ?? "";
        const academicYear = filters.academicYear?.trim() || "";
        const term = filters.term?.trim() || "";

        const saleLines = await prisma.saleLine.findMany({
          where: {
            organizationId,
            ...(salesRange ? { sale: { createdAt: salesRange } } : {}),
          },
          include: {
            variant: { include: { product: true } },
            sale: { include: { payments: true, student: true } },
          },
          orderBy: { sale: { createdAt: "desc" } },
        });

        const saleSubtotals = new Map<string, number>();
        for (const line of saleLines) {
          const gross = Number(line.unitPrice) * line.quantity;
          saleSubtotals.set(
            line.saleId,
            (saleSubtotals.get(line.saleId) ?? 0) + gross,
          );
        }

        const lineNet = new Map<string, number>();
        const saleNet = new Map<string, number>();
        for (const line of saleLines) {
          const gross = Number(line.unitPrice) * line.quantity;
          const subtotal = saleSubtotals.get(line.saleId) ?? gross;
          const discount = Number(line.sale.discount ?? 0);
          const discountShare = subtotal > 0 ? discount * (gross / subtotal) : 0;
          const net = Math.max(0, gross - discountShare);
          lineNet.set(line.id, net);
          saleNet.set(line.saleId, (saleNet.get(line.saleId) ?? 0) + net);
        }

        const salePaid = new Map<string, number>();
        for (const line of saleLines) {
          if (salePaid.has(line.saleId)) continue;
          salePaid.set(
            line.saleId,
            line.sale.payments.reduce(
              (sum, payment) => sum + Number(payment.amount),
              0,
            ),
          );
        }

        const rows = saleLines
          .filter((line) => {
            if (!matchesAcademicPeriod(line.sale.createdAt, academicYear, term))
              return false;
            const item = line.variant.product.name.trim().toLowerCase();
            const size = line.variant.size.trim().toLowerCase();
            if (itemFilter && item !== itemFilter) return false;
            if (sizeFilter && size !== sizeFilter) return false;
            return true;
          })
          .map((line) => {
            const gross = Number(line.unitPrice) * line.quantity;
            const net = lineNet.get(line.id) ?? 0;
            const totalNet = saleNet.get(line.saleId) ?? 0;
            const paid = Math.min(salePaid.get(line.saleId) ?? 0, totalNet);
            const received = totalNet > 0 ? paid * (net / totalNet) : 0;
            const studentName = line.sale.student
              ? `${line.sale.student.firstName} ${line.sale.student.lastName}`.trim()
              : line.sale.customerName || "Walk-in customer";
            return {
              date: line.sale.createdAt.toISOString().slice(0, 10),
              invoiceNumber: line.sale.invoiceNumber,
              studentName,
              item: line.variant.product.name,
              size: line.variant.size,
              color: line.variant.color ?? "",
              qty: line.quantity,
              unitPrice: Number(line.unitPrice),
              gross,
              discount: Math.max(0, gross - net),
              amountSold: net,
              amountReceived: received,
              outstanding: Math.max(0, net - received),
              paymentStatus: line.sale.paymentStatus,
            };
          });

        return { type, rows };
      }

      case "purchases": {
        const movements = await prisma.stockMovement.findMany({
          where: {
            organizationId,
            type: "IN",
            ...(range ? { createdAt: range } : {}),
          },
          include: { variant: { include: { product: true } } },
          orderBy: { createdAt: "desc" },
          take: 1000,
        });
        const rows = movements
          .map((movement) => {
            const product = movement.variant.product;
            const meta = (product.metadata ?? {}) as Record<string, unknown>;
            const unitCost = Number(
              movement.variant.costPrice ?? product.costPrice ?? 0,
            );
            return {
              date: movement.createdAt.toISOString().slice(0, 10),
              reference: movement.reference || "",
              item: product.name,
              size: movement.variant.size,
              qty: movement.quantity,
              unitCost,
              totalCost: unitCost * movement.quantity,
              supplier:
                typeof meta.preferredSupplier === "string"
                  ? meta.preferredSupplier
                  : "",
              notes: movement.notes || "",
            };
          })
          .filter((r) =>
            matchesSearch(
              `${r.reference} ${r.item} ${r.size} ${r.supplier} ${r.notes}`,
              search,
            ),
          );
        return { type, rows };
      }

      case "receivables": {
        const sales = await prisma.uniformSale.findMany({
          where: {
            organizationId,
            ...(range ? { createdAt: range } : {}),
            ...(status
              ? { paymentStatus: status as "PAID" | "PARTIAL" | "PENDING" }
              : {
                  paymentStatus: {
                    in: ["PENDING", "PARTIAL"] as (
                      | "PENDING"
                      | "PARTIAL"
                    )[],
                  },
                }),
          },
          include: { payments: true, student: true },
          orderBy: { createdAt: "desc" },
          take: 1000,
        });
        const rows = sales
          .map((sale) => {
            const paid = sale.payments.reduce(
              (sum, payment) => sum + Number(payment.amount),
              0,
            );
            const total = Number(sale.total);
            return {
              invoice: sale.invoiceNumber,
              customer:
                sale.customerName ??
                `${sale.student?.firstName ?? ""} ${sale.student?.lastName ?? ""}`.trim(),
              total,
              paid,
              balance: total - paid,
              status: sale.paymentStatus,
              date: sale.createdAt.toISOString().slice(0, 10),
            };
          })
          .filter((r) => r.balance > 0)
          .filter((r) =>
            matchesSearch(
              `${r.invoice} ${r.customer} ${r.status}`,
              search,
            ),
          )
          .sort((a, b) => b.balance - a.balance);
        return { type, rows };
      }

      case "stock-value": {
        const balances = await prisma.stockBalance.findMany({
          where: { organizationId, available: { gt: 0 } },
          include: { variant: { include: { product: true } } },
        });
        const rows = balances
          .map((balance) => {
            const variant = balance.variant;
            const product = variant.product;
            const unitCost = Number(variant.costPrice ?? product.costPrice ?? 0);
            const unitPrice = Number(
              variant.sellingPrice ?? product.sellingPrice ?? 0,
            );
            const available = balance.available;
            return {
              product: product.name,
              size: variant.size,
              available,
              unitCost,
              unitPrice,
              stockValue: unitCost * available,
              retailValue: unitPrice * available,
              potentialProfit: (unitPrice - unitCost) * available,
            };
          })
          .filter((r) =>
            matchesSearch(`${r.product} ${r.size}`, search),
          )
          .sort((a, b) => b.stockValue - a.stockValue);
        return { type, rows };
      }

      case "stock": {
        const balances = await prisma.stockBalance.findMany({
          where: { organizationId },
          include: { variant: { include: { product: true } } },
        });
        let rows = balances.map((b) => ({
          product: b.variant.product.name,
          size: b.variant.size,
          available: b.available,
          reserved: b.reserved,
          sold: b.sold,
          damaged: b.damaged,
          status:
            b.available <= 10 ? "Low" : b.available <= 30 ? "Watch" : "OK",
        }));
        if (status === "low") rows = rows.filter((r) => r.status === "Low");
        if (status === "watch") rows = rows.filter((r) => r.status === "Watch");
        if (status === "ok") rows = rows.filter((r) => r.status === "OK");
        rows = rows.filter((r) =>
          matchesSearch(`${r.product} ${r.size} ${r.status}`, search),
        );
        return { type, rows };
      }

      case "missing-students": {
        const students = await prisma.uniformStudent.findMany({
          where: {
            organizationId,
            isActive: true,
            items: { none: { owned: true } },
          },
          orderBy: { lastName: "asc" },
        });
        const rows = students
          .map((s) => ({
            studentId: s.academicStudentId || s.id.slice(-8).toUpperCase(),
            name: `${s.firstName} ${s.lastName}`,
            className: s.className || "",
            gender: s.gender || "",
          }))
          .filter((r) =>
            matchesSearch(`${r.studentId} ${r.name} ${r.className}`, search),
          );
        return { type, rows };
      }

      case "fabric": {
        const issues = await prisma.fabricIssue.findMany({
          where: {
            organizationId,
            ...(range ? { issuedAt: range } : {}),
          },
          include: { fabric: true, tailor: true },
          orderBy: { issuedAt: "desc" },
          take: 500,
        });
        const rows = issues
          .map((i) => ({
            fabric: i.fabric.name,
            roll: i.fabric.rollNumber || "",
            meters: Number(i.meters),
            tailor: i.tailor?.name || "",
            expectedPieces: i.expectedPieces ?? "",
            date: i.issuedAt.toISOString().slice(0, 10),
            notes: i.notes || "",
          }))
          .filter((r) =>
            matchesSearch(
              `${r.fabric} ${r.roll} ${r.tailor} ${r.notes}`,
              search,
            ),
          );
        return { type, rows };
      }

      case "tailor": {
        const orders = await prisma.productionOrder.findMany({
          where: {
            organizationId,
            ...(range ? { createdAt: range } : {}),
            ...(status
              ? {
                  status: status as
                    "WAITING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED",
                }
              : {}),
          },
          include: {
            tailor: true,
            fabric: true,
            receipts: true,
          },
          orderBy: { updatedAt: "desc" },
          take: 500,
        });
        const rows = orders
          .map((o) => {
            const received = o.receipts.reduce(
              (sum, r) => sum + r.receivedQty,
              0,
            );
            return {
              tailor: o.tailor?.name || "",
              fabric: o.fabric?.name || "",
              metersIssued: Number(o.metersIssued),
              expectedOutput: o.expectedOutput,
              received,
              status: o.status,
              cost: Number(o.tailoringCost ?? 0),
              updatedAt: o.updatedAt.toISOString().slice(0, 10),
            };
          })
          .filter((r) =>
            matchesSearch(`${r.tailor} ${r.fabric} ${r.status}`, search),
          );
        return { type, rows };
      }

      default:
        return { type, rows: [] };
    }
  }
}

export const reportsService = new ReportsService();
