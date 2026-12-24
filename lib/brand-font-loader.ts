"use client";
/**
 * โหลดฟอนต์บริษัท (คลังฟอนต์ · gift_card_fonts) เข้าเบราว์เซอร์ — ของกลาง
 *
 * ทำไมต้องมี: ไฟล์ฟอนต์อยู่หลังด่านสิทธิ์ (/api/order-gift-cards/fonts/<id>) ซึ่งอ่านแค่หัว "Authorization"
 *   แต่ @font-face{src:url(...)} ของเบราว์เซอร์ส่งหัวนี้ไม่ได้ (และระบบเก็บล็อกอินใน localStorage ไม่มีคุกกี้)
 *   → ได้ 401 ทุกครั้ง แล้วเบราว์เซอร์แอบใช้ฟอนต์สำรอง (ทุกฟอนต์หน้าตาเหมือนกัน) — บั๊ก 2026-12-10
 *   ตัวนี้ดึงไฟล์ด้วย apiFetch (มีบัตรผ่าน) แล้วลงทะเบียนด้วย FontFace API
 *
 * ใช้:
 *   loadBrandFont(id)                                   → ชื่อตระกูล uploadFontFamily(id) ("gcf-…")
 *   loadBrandFont(id, { aliases: ["Kanit Bold"], weight: 700 })  → ใช้ชื่อในไฟล์ SVG ได้ด้วย (ตัวแก้ไขเวกเตอร์)
 *   const st = useBrandFontStatus(); st(id) → "loading" | "ok" | "error" | undefined
 * ห้ามใช้: หน้าพิมพ์ที่เปิดหน้าต่างใหม่ (คนละเอกสาร) — ใช้ data URL แบบ lib/gift-card-png แทน
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { uploadFontFamily } from "@/lib/gift-card-design";

export type BrandFontStatus = "loading" | "ok" | "error";
type LoadOpts = { aliases?: string[]; weight?: number | null; italic?: boolean | null };

const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const status = new Map<string, BrandFontStatus>();
const added = new Set<string>();           // "family|weight|style" ที่ลงทะเบียนแล้ว
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const setStatus = (id: string, s: BrandFontStatus) => { if (status.get(id) !== s) { status.set(id, s); emit(); } };

function fetchBytes(id: string): Promise<ArrayBuffer | null> {
  let p = bytes.get(id);
  if (!p) {
    p = apiFetch(`/api/order-gift-cards/fonts/${id}`)
      .then(async (r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null)
      .then((b) => { if (!b) bytes.delete(id); return b; });   // พลาด = ลองใหม่ได้รอบหน้า
    bytes.set(id, p);
  }
  return p;
}

/** ดึงไฟล์ + ลงทะเบียนฟอนต์ (เรียกซ้ำได้ · ไฟล์ดึงครั้งเดียวต่อหน้า) · คืน true = ใช้ได้ */
export async function loadBrandFont(id: string, opts: LoadOpts = {}): Promise<boolean> {
  if (typeof document === "undefined" || typeof FontFace === "undefined" || !id) return false;
  const families = [uploadFontFamily(id), ...(opts.aliases ?? []).map((a) => a.replace(/['"]/g, "").trim()).filter(Boolean)];
  const weight = opts.weight ? String(opts.weight) : "normal";
  const style = opts.italic ? "italic" : "normal";
  const todo = families.filter((f) => !added.has(`${f}|${weight}|${style}`));
  if (!todo.length) return status.get(id) === "ok";
  if (status.get(id) !== "ok") setStatus(id, "loading");
  const buf = await fetchBytes(id);
  if (!buf) { setStatus(id, "error"); return false; }
  try {
    for (const fam of todo) {
      const key = `${fam}|${weight}|${style}`;
      if (added.has(key)) continue;
      const face = await new FontFace(fam, buf.slice(0), { weight, style, display: "swap" }).load();
      document.fonts.add(face);
      added.add(key);
    }
    setStatus(id, "ok");
    return true;
  } catch {
    setStatus(id, "error");   // ไฟล์เสีย/เบราว์เซอร์อ่านไม่ได้
    return false;
  }
}

/** แจ้งเมื่อสถานะฟอนต์แบรนด์เปลี่ยน (นอก React · ใช้วัดข้อความใหม่หลังฟอนต์มา) — คืนตัวยกเลิก */
export function onBrandFontChange(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

/** สถานะการโหลดฟอนต์แต่ละตัว (อัปเดตหน้าจอเองเมื่อโหลดเสร็จ/พลาด) */
export function useBrandFontStatus(): (id: string) => BrandFontStatus | undefined {
  const [, setTick] = useState(0);
  useEffect(() => { const l = () => setTick((t) => t + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return (id: string) => status.get(id);
}

/** โหลดฟอนต์หลายตัวเมื่อรายการเปลี่ยน */
export function useLoadBrandFonts(fonts: { id: string; weight?: number | null; italic?: boolean | null; aliases?: string[] }[]): void {
  const key = fonts.map((f) => `${f.id}:${f.weight ?? ""}:${f.italic ? 1 : 0}:${(f.aliases ?? []).join("/")}`).join(",");
  useEffect(() => {
    for (const f of fonts) void loadBrandFont(f.id, { weight: f.weight, italic: f.italic, aliases: f.aliases });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
