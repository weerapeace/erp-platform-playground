/**
 * พิมพ์บาร์โค้ดงานเหมา / ชุดงาน / บัตรพนักงาน (จุดสแกนจ่ายงาน รอบ 4)
 * ใช้หน้าพิมพ์ป้ายกลาง /print/barcode-labels (ของกลาง barcode-print) — ไม่ทำตัวพิมพ์ใหม่
 *   งาน/ชุดงาน: ไอคอน + ชื่อ + บาร์โค้ดใหญ่ (แปะผนัง/โต๊ะกลาง)
 *   ชุดงานพร้อมเบิก (PWB-): { qr: true } = รูปสินค้า + จำนวนชิ้นตัวใหญ่ + QR ใหญ่ (รหัสเปล่า ไม่ใช่ลิงก์ /s/ — รหัสจองของจุดจ่ายงาน)
 *   บัตรพนักงาน: รูป + ชื่อเล่น/ชื่อ + บาร์โค้ดรหัสพนักงานเดิม — ไม่มีข้อมูลส่วนตัว (เงินเดือน/เลขบัตร)
 */
import { PRINT_PAYLOAD_KEY, type PrintItem, type PrintOpts } from "@/components/barcode-print/labels";

const OPTS: PrintOpts = {
  showQR: false, qrLink: false, showBarcode: true, barcodeFormat: "CODE128", labelStyle: "center",
  showCode: true, showName: true, showPrice: false, preset: "a4-2x7", custom: null,
  logoMode: "none", logo: null, codeColor: "#000000", showBorder: true,
  sizes: { barcodeH: 11, fontCode: 9, fontName: 9 },
};

/** ป้ายชุดงานพร้อมเบิก — QR ใหญ่อย่างเดียว (ไม่มีบาร์โค้ดเส้น) */
const QR_OPTS: PrintOpts = { ...OPTS, showQR: true, showBarcode: false, sizes: { qr: 15, fontCode: 8, fontName: 8 } };   // ดวง 99×38mm: ชื่อ 16pt + 2 บรรทัด + QR 15mm พอดีไม่ล้น

export type PwLabel = { code: string; name: string; sub?: string | null; icon?: string | null; image?: string | null; qty?: number };

/** เปิดหน้าพิมพ์ป้าย (แท็บใหม่) — คืน false ถ้าไม่มีอะไรให้พิมพ์ */
export function openPieceworkLabels(labels: PwLabel[], mode: { qr?: boolean } = {}): boolean {
  const items: PrintItem[] = labels.filter((l) => l.code).map((l) => ({ code: l.code, barcode: l.code, name: l.name, price: null, qty: Math.max(1, l.qty ?? 1),
    icon: l.image ? null : (l.icon || "i:list-check"), image: l.image ?? null, sub: l.sub ?? null }));
  if (!items.length) return false;
  try { sessionStorage.setItem(PRINT_PAYLOAD_KEY, JSON.stringify({ items, opts: mode.qr ? QR_OPTS : OPTS })); } catch { return false; }
  window.open("/print/barcode-labels", "_blank");   // ไม่ใส่ noopener — แท็บใหม่ต้องได้ sessionStorage (แบบเดียวกับ components/barcode-print/modal)
  return true;
}
