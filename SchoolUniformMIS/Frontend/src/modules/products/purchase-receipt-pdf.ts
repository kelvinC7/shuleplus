import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { loadImageDataUrl } from "@/lib/public-assets";
import {
  fetchOrgSchoolProfile,
  resolveUserDisplayName,
} from "@/lib/receipt-branding";
import { uniformApi } from "@/services/uniform-api";

const PRIMARY: [number, number, number] = [252, 176, 56];
const NAVY: [number, number, number] = [0, 4, 53];
const GRAY: [number, number, number] = [100, 116, 139];
const LIGHT: [number, number, number] = [241, 245, 249];
const WHITE: [number, number, number] = [255, 255, 255];

export interface PurchaseReceiptData {
  purchaseId: string;
  receiptNumber: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  schoolEmail?: string;
  schoolPhone?: string;
  schoolPoBox?: string;
  schoolAddress?: string;
  itemName: string;
  sku?: string | null;
  size?: string | null;
  color?: string | null;
  supplier?: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  reference?: string | null;
  notes?: string | null;
  purchasedAt: string;
  issuedBy?: string;
  academicYear?: string;
  term?: string;
  signatureUrl?: string;
  stampUrl?: string;
}

function money(n: number) {
  return `RWF ${Math.round(n).toLocaleString()}`;
}

function amount(n: number) {
  return Math.round(n).toLocaleString();
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function imageFormat(dataUrl: string): "PNG" | "JPEG" {
  return /^data:image\/jpe?g/i.test(dataUrl) ? "JPEG" : "PNG";
}

function addImageSafe(
  doc: jsPDF,
  dataUrl: string | null | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!dataUrl) return;
  try {
    doc.addImage(dataUrl, imageFormat(dataUrl), x, y, w, h);
  } catch {
    /* skip broken image */
  }
}

function drawDetailRow(
  doc: jsPDF,
  y: number,
  label: string,
  value: string,
  margin: number,
  contentW: number,
) {
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...GRAY);
  doc.text(label, margin + 2, y);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...NAVY);
  const lines = doc.splitTextToSize(value || "", contentW * 0.62);
  doc.text(lines, margin + contentW * 0.32, y);
  return y + Math.max(4.5, lines.length * 4);
}

function receiptFileName(receiptNumber: string) {
  const safeNo =
    receiptNumber.replace(/[^a-zA-Z0-9_-]/g, "_") || "purchase";
  return `uniform-purchase-${safeNo}.pdf`;
}

export async function buildPurchaseReceiptPdf(
  receipt: PurchaseReceiptData,
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;
  const contentW = pageW - margin * 2;
  const centerX = pageW / 2;

  const [schoolLogo, brandLogo, signature, stamp] = await Promise.all([
    loadImageDataUrl(receipt.schoolLogoUrl),
    loadImageDataUrl("/logo.png"),
    loadImageDataUrl(receipt.signatureUrl),
    loadImageDataUrl(receipt.stampUrl),
  ]);

  let y = margin;

  const brandW = 44;
  addImageSafe(doc, brandLogo, centerX - brandW / 2, y, brandW, 15);
  y += 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...NAVY);
  doc.text("PURCHASE RECEIPT", centerX, y, { align: "center" });
  y += 7;

  const bandH = 20;
  doc.setFillColor(...LIGHT);
  doc.roundedRect(margin, y, contentW, bandH, 2, 2, "F");

  if (schoolLogo) {
    addImageSafe(doc, schoolLogo, margin + 3, y + 3, 13, 13);
  }

  const schoolX = schoolLogo ? margin + 18 : margin + 4;
  const schoolColW = contentW * 0.52 - (schoolLogo ? 14 : 0);

  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...GRAY);
  doc.text("SCHOOL", schoolX, y + 4.5);
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.text(receipt.schoolName?.trim() || "School", schoolX, y + 9);

  const contactParts = [
    receipt.schoolPhone,
    receipt.schoolEmail,
    receipt.schoolPoBox ? `P.O. Box ${receipt.schoolPoBox}` : "",
    receipt.schoolAddress,
  ].filter(Boolean);
  if (contactParts.length) {
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...GRAY);
    const contactLines = doc.splitTextToSize(
      contactParts.join(" · "),
      schoolColW,
    );
    doc.text(contactLines, schoolX, y + 13.5);
  }

  const dateX = margin + contentW * 0.58;
  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...GRAY);
  doc.text("PURCHASE DATE", dateX, y + 4.5);
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.text(formatDate(receipt.purchasedAt), dateX, y + 9);

  doc.setFontSize(7);
  doc.setTextColor(...GRAY);
  doc.text("RECEIPT NO.", dateX, y + 13.5);
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text(receipt.receiptNumber, dateX, y + 17.5);

  y += bandH + 5;

  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...NAVY);
  doc.text("PURCHASE DETAILS", margin + 2, y);
  doc.setDrawColor(...PRIMARY);
  doc.setLineWidth(0.7);
  doc.line(margin + 2, y + 1.5, margin + 58, y + 1.5);
  y += 6;

  y = drawDetailRow(doc, y, "Supplier", receipt.supplier || "—", margin, contentW);
  y = drawDetailRow(
    doc,
    y,
    "Reference",
    receipt.reference || "—",
    margin,
    contentW,
  );
  if (receipt.academicYear || receipt.term) {
    y = drawDetailRow(
      doc,
      y,
      "Academic period",
      [receipt.academicYear, receipt.term].filter(Boolean).join(" · "),
      margin,
      contentW,
    );
  }
  if (receipt.issuedBy) {
    y = drawDetailRow(
      doc,
      y,
      "Recorded by",
      receipt.issuedBy,
      margin,
      contentW,
    );
  }
  y += 2;

  const itemLabel = [
    receipt.itemName,
    receipt.color ? `(${receipt.color})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    tableWidth: contentW,
    head: [["ITEM", "SKU", "SIZE", "QTY", "UNIT COST", "TOTAL"]],
    body: [
      [
        itemLabel,
        receipt.sku ?? "",
        receipt.size ?? "",
        String(receipt.quantity),
        amount(receipt.unitCost),
        amount(receipt.totalCost),
      ],
    ],
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 7.5,
      textColor: NAVY,
      cellPadding: { top: 2, right: 2, bottom: 2, left: 2 },
      overflow: "linebreak",
      valign: "middle",
    },
    headStyles: {
      fillColor: NAVY,
      textColor: WHITE,
      fontStyle: "bold",
      fontSize: 7.5,
      halign: "left",
      cellPadding: { top: 2.4, right: 2, bottom: 2.4, left: 2 },
    },
    columnStyles: {
      0: { cellWidth: contentW * 0.32 },
      1: { cellWidth: contentW * 0.17 },
      2: { cellWidth: contentW * 0.1, halign: "center" },
      3: { cellWidth: contentW * 0.09, halign: "center" },
      4: { cellWidth: contentW * 0.16, halign: "right" },
      5: { cellWidth: contentW * 0.16, halign: "right", fontStyle: "bold" },
    },
    showHead: "firstPage",
    rowPageBreak: "avoid",
  });

  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable
    ?.finalY
    ? (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 6
    : y + 6;

  const totalsW = 72;
  const totalsX = pageW - margin - totalsW - 2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...GRAY);
  doc.text("Quantity", totalsX, y);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...NAVY);
  doc.text(String(receipt.quantity), pageW - margin, y, { align: "right" });
  y += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...GRAY);
  doc.text("Unit cost", totalsX, y);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...NAVY);
  doc.text(money(receipt.unitCost), pageW - margin, y, { align: "right" });
  y += 5;

  doc.setFillColor(...PRIMARY);
  doc.roundedRect(totalsX - 2, y - 3.5, totalsW + 4, 8.5, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text("TOTAL COST", totalsX, y + 1.8);
  doc.setFontSize(11);
  doc.text(money(receipt.totalCost), pageW - margin, y + 1.8, {
    align: "right",
  });
  y += 10;

  if (receipt.notes?.trim()) {
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...GRAY);
    const noteLines = doc.splitTextToSize(
      `Notes: ${receipt.notes.trim()}`,
      contentW,
    );
    doc.text(noteLines, margin + 2, y);
    y += noteLines.length * 3.5 + 3;
  }

  y += 4;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(margin, y, pageW - margin, y);

  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...GRAY);
  doc.text("UNIFORM DEPARTMENT", pageW - margin, y + 5, { align: "right" });

  const sigY = y + 7;
  if (signature) {
    addImageSafe(doc, signature, pageW - margin - 52, sigY, 28, 10);
  } else {
    doc.setDrawColor(203, 213, 225);
    doc.line(pageW - margin - 40, sigY + 8, pageW - margin - 8, sigY + 8);
  }
  if (stamp) {
    addImageSafe(doc, stamp, pageW - margin - 17, sigY - 1, 13, 13);
  }

  return doc;
}

async function enrichPurchaseReceipt(
  receipt: PurchaseReceiptData,
): Promise<PurchaseReceiptData> {
  const [profile, settings, issuedByName] = await Promise.all([
    fetchOrgSchoolProfile(),
    uniformApi.settings.get().catch(() => null),
    resolveUserDisplayName(receipt.issuedBy),
  ]);

  return {
    ...receipt,
    schoolName: profile?.schoolName || receipt.schoolName || "School",
    schoolLogoUrl: profile?.logoUrl ?? receipt.schoolLogoUrl,
    schoolEmail: profile?.email ?? receipt.schoolEmail,
    schoolPhone: profile?.phone ?? receipt.schoolPhone,
    schoolPoBox: profile?.poBox ?? receipt.schoolPoBox,
    schoolAddress: profile?.address ?? receipt.schoolAddress,
    signatureUrl:
      settings?.receiptSignatureUrl ||
      profile?.signatureUrl ||
      receipt.signatureUrl,
    stampUrl:
      settings?.receiptStampUrl || profile?.stampUrl || receipt.stampUrl,
    issuedBy: issuedByName || receipt.issuedBy,
  };
}

export async function downloadPurchaseReceiptPdf(
  receipt: PurchaseReceiptData,
): Promise<void> {
  const enriched = await enrichPurchaseReceipt(receipt);
  const doc = await buildPurchaseReceiptPdf(enriched);
  doc.save(receiptFileName(receipt.receiptNumber));
}

export async function printPurchaseReceiptPdf(
  receipt: PurchaseReceiptData,
): Promise<void> {
  const enriched = await enrichPurchaseReceipt(receipt);
  const doc = await buildPurchaseReceiptPdf(enriched);
  const blobUrl = doc.output("bloburl");
  const printWin = window.open(blobUrl, "_blank", "noopener,noreferrer");
  if (!printWin) {
    URL.revokeObjectURL(blobUrl.toString());
    throw new Error("Print window blocked");
  }
  const triggerPrint = () => {
    try {
      printWin.focus();
      printWin.print();
    } catch {
      /* viewer may not be ready yet */
    }
  };
  printWin.addEventListener("load", triggerPrint);
  window.setTimeout(triggerPrint, 600);
}
