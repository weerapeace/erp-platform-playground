/**
 * 🛋️ แอปจัดร้าน รอบ 3 — ตัวช่วยฝั่งเบราว์เซอร์: บันทึกรูปผัง (PNG) · ส่งผังไปหน้าพิมพ์ · Excel
 *   ภาพ 2D = lib/shop-planner-print planSvg · ภาพ 3D = plan3dSnapshot (plan-3d.tsx)
 *   หน้าพิมพ์เปิดแท็บใหม่ → ส่งผังที่เห็นอยู่ (รวมที่ยังไม่บันทึก) ผ่าน localStorage แล้วหน้าพิมพ์อ่านต่อ · ไม่มี = หน้าพิมพ์โหลดผังที่บันทึกล่าสุดเอง
 */
import { downloadBlob } from "@/lib/image-clipboard";
import { imageFileName } from "@/lib/html-to-png";
import { exportWorkbook } from "@/lib/export";
import { planSvg, shopPlanExcelSheets } from "@/lib/shop-planner-print";
import type { PlanData } from "@/lib/shop-planner";

export type PrintStash = { planId: string; name: string; branch: string | null; data: PlanData; img3d: string | null; at: number };
const PREFIX = "shop-plan-print:";
const MAX_AGE = 24 * 3600 * 1000;

/** เก็บผังไว้ให้หน้าพิมพ์ (ลบของเก่าเกิน 1 วันทิ้งด้วย) — คืน key · เก็บไม่ได้ (เต็ม) = null */
export function stashForPrint(p: Omit<PrintStash, "at">): string | null {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const at = Number(k.split(":")[2] ?? 0);
      if (!at || Date.now() - at > MAX_AGE) localStorage.removeItem(k);
    }
    const key = `${PREFIX}${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem(key, JSON.stringify({ ...p, at: Date.now() }));
    return key;
  } catch {
    return null;
  }
}

export function readPrintStash(key: string | null): PrintStash | null {
  if (!key?.startsWith(PREFIX)) return null;
  try {
    const raw = localStorage.getItem(key);
    const j = raw ? (JSON.parse(raw) as PrintStash) : null;
    return j?.data?.room ? j : null;
  } catch {
    return null;
  }
}

/** SVG → PNG (ไม่มีรูปจากที่อื่นในภาพ จึงแปลงในเบราว์เซอร์ได้เลย) */
export function svgToPngBlob(svg: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
      const ctx = c.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error("สร้างรูปไม่ได้")); return; }
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("สร้างรูปไม่ได้"))), "image/png");
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("สร้างรูปไม่ได้")); };
    img.src = url;
  });
}

const dataUrlToBlob = async (u: string) => (await fetch(u)).blob();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** บันทึกรูปผัง: snapshot3d มี = รูป 3D มุมที่เห็น · ไม่มี = ผัง 2D มองจากบน (กว้าง 2000 px) */
export async function savePlanImage(data: PlanData, name: string, snapshot3d: string | null): Promise<void> {
  const blob = snapshot3d ? await dataUrlToBlob(snapshot3d) : await svgToPngBlob(planSvg(data, { widthPx: 2000 }));
  downloadBlob(blob, imageFileName(`ผังร้าน ${name} ${snapshot3d ? "3D" : "2D"} ${today()}`, "png"));
}

/** Excel 2 แผ่น (เฟอร์นิเจอร์ + กระเป๋าบนชั้น) ผ่านตัวส่งออกกลาง (บันทึกประวัติการส่งออก) */
export async function exportPlanExcel(data: PlanData, name: string, planId: string): Promise<number> {
  const sheets = shopPlanExcelSheets(data).filter((s, i) => i === 0 || s.rows.length > 0);
  const r = await exportWorkbook({
    filename: `ผังร้าน ${name}`.replace(/[\\/:*?"<>|]/g, "-"),
    sheets,
    context: { entityType: "shop_plan", mode: "visible", totalRows: data.items.length, filterDesc: `plan ${planId}` },
  });
  return r.exported;
}
