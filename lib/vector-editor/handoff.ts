/**
 * ส่งงานเข้าตัวแก้ไข Vector แล้วรับกลับเมื่อบันทึก (handoff API · ของกลาง)
 *
 * ผู้ส่ง (เช่น สร้างฟอนต์เอง):
 *   1) อัปไฟล์ SVG เข้าคลัง Vector ด้วย uploadVectorBlob(..., { kind: "original", source: { key, label, href } })
 *      key ซ้ำ = งานเดิม (ดัชนี source_key ไม่ซ้ำ) → ครั้งต่อไปส่งเป็นเวอร์ชันใหม่ของไฟล์เดิมได้ (findHandoffFile)
 *   2) startVectorHandoff({ fileId, app, label, returnHref, meta }) แล้วเปิด /design/vector/<fileId> (แท็บใหม่)
 *   3) onHandoffResult(app, (r) => …) — ได้ SVG ทุกครั้งที่ตัวแก้ไขบันทึก · takeHandoffResults(app) เก็บที่ค้าง (แท็บผู้ส่งปิดไปแล้วเปิดใหม่)
 * ตัวแก้ไข (app/design/vector/[id]/editor-view.tsx):
 *   readVectorHandoff(fileId) → โชว์แถบ "งานนี้ส่งมาจาก …" + ลิงก์กลับ · บันทึกสำเร็จ → publishHandoffResult(fileId, svgText)
 * เก็บในเครื่อง (localStorage) + BroadcastChannel ข้ามแท็บ · ไม่มีตาราง/ API ใหม่ · หมดอายุ 7 วัน
 * ไม่ทำ: แก้ข้อมูลฝั่งผู้ส่งเอง — ผู้ส่งตัดสินใจเองว่าจะบันทึกผลยังไง (และทำปุ่มย้อนกลับเอง)
 */
import { apiFetch } from "@/lib/api";

export type HandoffApp = "font-glyph";
export type VectorHandoff = {
  fileId: string; app: HandoffApp;
  /** ข้อความบนแถบในตัวแก้ไข เช่น "สร้างฟอนต์ · MyFont · ตัว ก" */
  label: string;
  /** ลิงก์กลับหน้าผู้ส่ง */
  returnHref: string;
  /** ข้อมูลของผู้ส่ง (ตัวแก้ไขไม่อ่าน) */
  meta: Record<string, string | number | null>;
  at: number;
};
export type HandoffResult = { fileId: string; app: HandoffApp; svg: string; at: number; meta: VectorHandoff["meta"] };

const TTL = 7 * 24 * 3600 * 1000;
const K = (fileId: string) => `vector-handoff:${fileId}`;
const R = (fileId: string) => `vector-handoff-result:${fileId}`;
const CHANNEL = "vector-handoff";
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; } };
const read = <T,>(k: string): T | null => { try { const v = ls()?.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } };

export function startVectorHandoff(h: Omit<VectorHandoff, "at">) {
  try { ls()?.setItem(K(h.fileId), JSON.stringify({ ...h, at: Date.now() })); } catch { /* เต็ม/โหมดส่วนตัว */ }
}
export function readVectorHandoff(fileId: string | null | undefined): VectorHandoff | null {
  if (!fileId) return null;
  const h = read<VectorHandoff>(K(fileId));
  if (!h || Date.now() - h.at > TTL) return null;
  return h;
}
export function endVectorHandoff(fileId: string) {
  try { ls()?.removeItem(K(fileId)); ls()?.removeItem(R(fileId)); } catch { /* */ }
}

/** ตัวแก้ไขเรียกหลังบันทึกเวอร์ชันสำเร็จ (ไม่มี handoff = ไม่ทำอะไร) */
export function publishHandoffResult(fileId: string, svg: string): boolean {
  const h = readVectorHandoff(fileId);
  if (!h) return false;
  const r: HandoffResult = { fileId, app: h.app, svg, at: Date.now(), meta: h.meta };
  try { ls()?.setItem(R(fileId), JSON.stringify(r)); } catch { /* ใหญ่เกิน — ยังส่งผ่านช่องสัญญาณได้ */ }
  try { const bc = new BroadcastChannel(CHANNEL); bc.postMessage(r); bc.close(); } catch { /* เบราว์เซอร์เก่า — ผู้ส่งอ่านจาก localStorage ตอนกลับมาที่แท็บ */ }
  return true;
}

/** ไฟล์ในคลัง Vector ที่เคยส่งด้วยกุญแจนี้ (ยังไม่ลบ) → id · ไม่มี = null (ต้องมีสิทธิ์ vector.edit) */
export async function findHandoffFile(sourceKey: string): Promise<string | null> {
  const r = await apiFetch("/api/vector-files/from-source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lookup", source_key: sourceKey }) });
  const j = (await r.json().catch(() => ({}))) as { data?: { id: string } | null; error?: string };
  if (!r.ok) throw new Error(j.error || "ตรวจงานเดิมในคลัง Vector ไม่ได้");
  return j.data?.id ?? null;
}

/** ผลที่ค้างอยู่ของแอปนี้ (อ่านแล้วลบ · accept = เลือกเฉพาะที่หน้านี้รับ ที่เหลือค้างไว้) */
export function takeHandoffResults(app: HandoffApp, accept: (r: HandoffResult) => boolean = () => true): HandoffResult[] {
  const s = ls(); if (!s) return [];
  const out: HandoffResult[] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (!k?.startsWith("vector-handoff-result:")) continue;
    const r = read<HandoffResult>(k);
    if (r && r.app === app && Date.now() - r.at < TTL && accept(r)) { out.push(r); s.removeItem(k); }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** ฟังผลจากตัวแก้ไข (แท็บอื่น) — คืนตัวยกเลิกการฟัง · ผลที่รับแล้วลบออกจากที่ค้าง */
export function onHandoffResult(app: HandoffApp, cb: (r: HandoffResult) => void, accept: (r: HandoffResult) => boolean = () => true): () => void {
  const seen = new Set<string>();
  const deliver = (r: HandoffResult | null) => {
    if (!r || r.app !== app || !accept(r)) return;
    const id = `${r.fileId}:${r.at}`;
    if (seen.has(id)) return;
    seen.add(id);
    try { ls()?.removeItem(R(r.fileId)); } catch { /* */ }
    cb(r);
  };
  let bc: BroadcastChannel | null = null;
  try { bc = new BroadcastChannel(CHANNEL); bc.onmessage = (e) => deliver(e.data as HandoffResult); } catch { bc = null; }
  const onStorage = (e: StorageEvent) => { if (e.key?.startsWith("vector-handoff-result:") && e.newValue) { try { deliver(JSON.parse(e.newValue) as HandoffResult); } catch { /* */ } } };
  const onFocus = () => takeHandoffResults(app, accept).forEach(deliver);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", onFocus);
  onFocus();
  return () => { bc?.close(); window.removeEventListener("storage", onStorage); window.removeEventListener("focus", onFocus); };
}
