/**
 * อ่าน/สร้างไฟล์ตารางฝั่งเบราว์เซอร์ (ของกลาง) — .xlsx / .xls / .csv
 * ไลบรารี xlsx หนัก → โหลดเฉพาะตอนใช้ · ข้อความที่วาง ใช้ lib/paste-table
 */
import { parseTableText } from "@/lib/paste-table";

/** CSV: UTF-8 ก่อน · ไม่ใช่ = ไทยแบบ Windows (Excel ไทย "บันทึกเป็น CSV") */
export function decodeCsv(buf: ArrayBuffer): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-874").decode(buf); }
}

/** ชีตแรกของไฟล์ → ตาราง 2 มิติ (ตัดแถวว่าง) */
export async function readSheetFile(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseTableText(decodeCsv(await file.arrayBuffer()).replace(/^\uFEFF/, ""));
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, blankrows: false, raw: false });
  return grid.map((r) => Array.from(r ?? [], (c) => String(c ?? "").trim()));
}

/** ดาวน์โหลดแม่แบบ — ทุกช่องเป็น "ข้อความ" เบอร์โทร/รหัสที่ขึ้นต้น 0 จึงไม่หาย */
export async function downloadSheetTemplate(fileName: string, sheetName: string, rows: string[][], widths?: number[]): Promise<void> {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet(rows);
  if (widths) ws["!cols"] = widths.map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, fileName);
}
