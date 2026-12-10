"use client";
/**
 * Vector Editor — แปลงฉากที่แก้แล้วเป็นไฟล์ SVG สำหรับบันทึกเป็นเวอร์ชันใหม่ (เซสชัน 5)
 *   รูปฝัง: ตัวนำเข้าเก็บเป็น href="vector-img:<id>" → แปลงกลับเป็นรูปในไฟล์ (data URL) ให้เปิดที่ไหนก็เห็นรูป
 *   ลบของชั่วคราวของผ้าใบ (data-ve-src = ลิงก์ blob ในเครื่อง) · คงชื่อ/ซ่อน/ล็อก (data-name · data-ve-hidden · data-ve-locked) ไว้เปิดต่อได้เหมือนเดิม
 *   ไฟล์หลายหน้า (PDF/AI) → save-pdf.ts pagesToPdf
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import type { VectorScene } from "./scene";

const XLINK = "http://www.w3.org/1999/xlink";
const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

/** ข้อความ SVG ของฉาก (ฝังรูปแล้ว) */
export async function sceneToSvgText(scene: VectorScene, resolveImage: (id: string) => string | undefined): Promise<string> {
  const root = scene.svg.cloneNode(true) as Element;
  const cache = new Map<string, string>();
  for (const im of Array.from(root.getElementsByTagName("image"))) {
    im.removeAttribute("data-ve-src");
    const h = im.getAttribute("href") ?? im.getAttributeNS(XLINK, "href") ?? "";
    if (!h.startsWith("vector-img:")) continue;
    const id = h.slice(11);
    let data = cache.get(id);
    if (!data) {
      const u = resolveImage(id);
      if (!u) continue;
      try { data = await blobToDataUrl(await (await fetch(u)).blob()); cache.set(id, data); } catch { continue; }
    }
    im.setAttribute("href", data);
    if (im.hasAttributeNS(XLINK, "href")) im.setAttributeNS(XLINK, "xlink:href", data);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(root)}`;
}

/** ชื่อไฟล์เวอร์ชันใหม่: <ชื่องาน>[-หน้า N].svg */
export function versionFileName(name: string, page: number, pages: number): string {
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[\/:*?"<>|]+/g, "-").slice(0, 100) || "vector";
  return `${base}${pages > 1 ? `-หน้า${page + 1}` : ""}.svg`;
}

