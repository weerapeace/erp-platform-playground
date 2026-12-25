"use client";
/**
 * สตูดิโอขยับรูปวาด — เก็บงานที่กลาง: /api/puppet (ตาราง erp_puppet_projects) + รูปแต่ละชั้นใน R2 โฟลเดอร์ puppet/
 *   รูปที่ไม่เปลี่ยนไม่อัปซ้ำ (จำคีย์ต่อผืน) · rev กันบันทึกทับกัน · ย้าย/สำรองนอกระบบ = ไฟล์งาน .puppet
 *   งานรอบแรกที่ค้างในเบราว์เซอร์ → local.ts
 */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { fetchR2Blob, r2ImageUrl } from "@/lib/r2-image";
import { blank, type Srcs } from "./images";
import { cleanDoc } from "./clean";
import type { PuppetDoc } from "./types";

export type PuppetRow = { id: string; name: string; thumb: string | null; updated_at: string; updated_by_name: string | null; deleted_at: string | null };
/** rev null = ยังไม่เคยบันทึก */
export type Opened = { id: string; name: string; doc: PuppetDoc; srcs: Srcs; rev: number | null };
/** มีคนบันทึกงานนี้ไปก่อน (เปิด 2 เครื่อง) */
export class ConflictError extends Error {}

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await apiFetch(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (r.status === 409 && (method === "PATCH" || url === "/api/puppet")) throw new ConflictError(j.error);
  if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
  return j.data as T;
}

const blobs = new WeakMap<HTMLCanvasElement, Blob>(), keys = new WeakMap<HTMLCanvasElement, string>();
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error("toBlob"))), type, q));
async function toPng(c: HTMLCanvasElement): Promise<Blob> {
  const hit = blobs.get(c); if (hit) return hit;
  const b = await blobOf(c, "image/png"); blobs.set(c, b); return b;
}
export async function toCanvas(b: Blob): Promise<HTMLCanvasElement> {
  const m = await createImageBitmap(b), c = blank(m.width, m.height); c.getContext("2d", { willReadFrequently: true })!.drawImage(m, 0, 0); m.close(); if (b.type === "image/png") blobs.set(c, b); return c;
}
/** เว็บรับไฟล์ได้ครั้งละ ~4.5 MB → ชั้นที่ใหญ่กว่านี้ใช้ WebP คุณภาพสูงแทน PNG */
export const UPLOAD_MAX = 4_000_000;
export async function fitBlob(c: HTMLCanvasElement, qs = [0.95, 0.88, 0.75, 0.6]): Promise<Blob> {
  for (const q of qs) { const b = await blobOf(c, "image/webp", q); if (b.size <= UPLOAD_MAX) return b; }
  throw new Error(tr("รูปใหญ่เกินไป ลองย่อไฟล์ก่อนนำเข้า", "The image is too large. Try a smaller file."));
}
async function upload(c: HTMLCanvasElement): Promise<string> {
  const hit = keys.get(c); if (hit) return hit;
  const png = await toPng(c), b = png.size <= UPLOAD_MAX ? png : await fitBlob(c);
  const fd = new FormData(); fd.append("file", new File([b], `layer.${b.type === "image/png" ? "png" : "webp"}`, { type: b.type })); fd.append("folder", "puppet"); fd.append("no_library", "1");
  const r = await apiFetch("/api/admin/upload", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.r2_key) throw new Error(j.error || tr("อัปโหลดรูปไม่สำเร็จ", "Upload failed"));
  keys.set(c, j.r2_key); return j.r2_key as string;
}
/** ทำทีละ 4 งานพร้อมกัน */
async function pool<T, R>(list: T[], fn: (v: T) => Promise<R>, each?: (done: number) => void): Promise<R[]> {
  const out: R[] = new Array(list.length); let next = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i]); each?.(++done); } }));
  return out;
}

export const listPuppets = (trash = false) => call<PuppetRow[]>(`/api/puppet${trash ? "?trash=1" : ""}`);
/** บันทึก → คืนเลขรอบใหม่ · ConflictError = มีคนบันทึกไปก่อน */
export async function savePuppet(p: Opened, thumb: string, onProgress?: (p: number) => void): Promise<number> {
  const ids = [...new Set(p.doc.layers.map((l) => l.src))].filter((s) => p.srcs.has(s));
  const ks = await pool(ids, (s) => upload(p.srcs.get(s)!), (n) => onProgress?.(n / ids.length));
  const body = { name: p.name, doc: p.doc, thumb, images: Object.fromEntries(ids.map((s, i) => [s, ks[i]])) };
  const r = p.rev == null ? await call<{ rev: number }>("/api/puppet", "POST", { id: p.id, ...body }) : await call<{ rev: number }>(`/api/puppet/${p.id}`, "PATCH", { rev: p.rev, ...body });
  return r.rev;
}
export async function loadPuppet(id: string): Promise<Opened> {
  const r = await call<{ id: string; name: string; doc: unknown; images: Record<string, string>; rev: number }>(`/api/puppet/${encodeURIComponent(id)}`), doc = cleanDoc(r.doc);
  if (!doc) throw new Error(tr("ข้อมูลตัวละครเสียหาย", "This character's data is damaged"));
  const list = Object.entries(r.images), cs = await pool(list, async ([, k]) => { const c = await toCanvas(await fetchR2Blob(r2ImageUrl(k)!)); keys.set(c, k); return c; });
  return { id: r.id, name: r.name, doc, rev: r.rev, srcs: new Map(list.map(([s], i) => [s, cs[i]])) };
}
export const trashPuppet = (id: string) => call(`/api/puppet/${id}`, "DELETE");
export const restorePuppet = (id: string) => call(`/api/puppet/${id}`, "POST", { action: "restore" });
export const copyPuppet = (id: string) => call(`/api/puppet/${id}`, "POST", { action: "duplicate" });

async function pack(doc: PuppetDoc, srcs: Srcs): Promise<Record<string, Blob>> {
  const out: Record<string, Blob> = {};
  for (const l of doc.layers) { const c = srcs.get(l.src); if (c && !out[l.src]) out[l.src] = await toPng(c); }
  return out;
}
export async function unpack(images: Record<string, Blob>): Promise<Srcs> {
  return new Map(await Promise.all(Object.entries(images).map(async ([k, b]) => [k, await toCanvas(b)] as const)));
}

/* ── ไฟล์งาน (.puppet) = ย้ายเครื่อง/ส่งต่อ ── */
export const PUPPET_EXT = ".puppet";
const dataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
export async function puppetFile(p: Omit<Opened, "rev">): Promise<Blob> {
  const images = await pack(p.doc, p.srcs), out: Record<string, string> = {};
  for (const [k, b] of Object.entries(images)) out[k] = await dataUrl(b);
  return new Blob([JSON.stringify({ kind: "erp-puppet2d", v: 1, name: p.name, doc: p.doc, images: out })], { type: "application/json" });
}
export async function readPuppetFile(f: File, id: string): Promise<Opened | null> {
  let j: { kind?: string; name?: unknown; doc?: unknown; images?: Record<string, unknown> };
  try { j = JSON.parse(await f.text()); } catch { return null; }
  const doc = j?.kind === "erp-puppet2d" ? cleanDoc(j.doc) : null; if (!doc) return null;
  const images: Record<string, Blob> = {};
  for (const l of doc.layers) {
    const u = j.images?.[l.src]; if (typeof u !== "string" || !u.startsWith("data:image/png;base64,")) return null;   // รับเฉพาะรูปที่ฝังมาในไฟล์
    images[l.src] ??= await (await fetch(u)).blob();
  }
  return { id, name: typeof j.name === "string" && j.name.trim() ? j.name.trim().slice(0, 80) : f.name.replace(/\.[^.]+$/, ""), doc, srcs: await unpack(images), rev: null };
}
