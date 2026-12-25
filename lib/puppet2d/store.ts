"use client";
/**
 * สตูดิโอขยับรูปวาด — เก็บงาน (รอบ 1 = ในเบราว์เซอร์เครื่องนี้ IndexedDB · ย้ายเครื่องด้วยไฟล์งาน)
 *   ลบ = ลงถังขยะก่อน (deletedAt) · ลบถาวรต้องยืนยัน
 */
import { blank, type Srcs } from "./images";
import { cleanDoc } from "./clean";
import type { PuppetDoc } from "./types";

export type PuppetRow = { id: string; name: string; thumb: string; updatedAt: number; deletedAt: number | null };
type Stored = PuppetRow & { doc: PuppetDoc; images: Record<string, Blob> };
export type Opened = { id: string; name: string; doc: PuppetDoc; srcs: Srcs };

const DB = "erp-puppet2d", ST = "projects";
const openDb = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(ST)) r.result.createObjectStore(ST, { keyPath: "id" }); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
/** รอจน transaction เขียนเสร็จจริง (พื้นที่เต็ม = แจ้ง error ไม่เงียบ) */
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((res, rej) => {
      const t = db.transaction(ST, mode), rq = fn(t.objectStore(ST));
      t.oncomplete = () => res(rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error("aborted"));
    });
  } finally { db.close(); }
}

const blobs = new WeakMap<HTMLCanvasElement, Blob>();
async function toPng(c: HTMLCanvasElement): Promise<Blob> {
  const hit = blobs.get(c); if (hit) return hit;
  const b = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error("toBlob"))), "image/png"));
  blobs.set(c, b); return b;
}
async function toCanvas(b: Blob): Promise<HTMLCanvasElement> {
  const m = await createImageBitmap(b), c = blank(m.width, m.height); c.getContext("2d", { willReadFrequently: true })!.drawImage(m, 0, 0); m.close(); blobs.set(c, b); return c;
}
async function pack(doc: PuppetDoc, srcs: Srcs): Promise<Record<string, Blob>> {
  const out: Record<string, Blob> = {};
  for (const l of doc.layers) { const c = srcs.get(l.src); if (c && !out[l.src]) out[l.src] = await toPng(c); }
  return out;
}
async function unpack(images: Record<string, Blob>): Promise<Srcs> {
  return new Map(await Promise.all(Object.entries(images).map(async ([k, b]) => [k, await toCanvas(b)] as const)));
}

export async function listPuppets(trash = false): Promise<PuppetRow[]> {
  const all = (await run("readonly", (s) => s.getAll())) as Stored[];
  return all.filter((r) => !!r.deletedAt === trash).sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, name, thumb, updatedAt, deletedAt }) => ({ id, name, thumb, updatedAt, deletedAt }));
}
export async function savePuppet(p: Opened, thumb: string): Promise<void> {
  const images = await pack(p.doc, p.srcs);
  await run("readwrite", (s) => s.put({ id: p.id, name: p.name, doc: p.doc, images, thumb, updatedAt: Date.now(), deletedAt: null } satisfies Stored));
}
export async function loadPuppet(id: string): Promise<Opened | null> {
  const r = (await run("readonly", (s) => s.get(id))) as Stored | undefined; if (!r) return null;
  const doc = cleanDoc(r.doc); if (!doc) return null;
  return { id: r.id, name: r.name, doc, srcs: await unpack(r.images) };
}
async function patch(id: string, p: Partial<Stored>) {
  const r = (await run("readonly", (s) => s.get(id))) as Stored | undefined; if (!r) return;
  await run("readwrite", (s) => s.put({ ...r, ...p }));
}
export const trashPuppet = (id: string) => patch(id, { deletedAt: Date.now() });
export const restorePuppet = (id: string) => patch(id, { deletedAt: null });
export const removePuppet = (id: string) => run("readwrite", (s) => s.delete(id));
export async function copyPuppet(id: string, newKey: string, name: string) {
  const r = (await run("readonly", (s) => s.get(id))) as Stored | undefined; if (!r) return;
  await run("readwrite", (s) => s.put({ ...r, id: newKey, name, updatedAt: Date.now(), deletedAt: null }));
}

/* ── ไฟล์งาน (.puppet) = ย้ายเครื่อง/ส่งต่อ ── */
export const PUPPET_EXT = ".puppet";
const dataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
export async function puppetFile(p: Opened): Promise<Blob> {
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
  return { id, name: typeof j.name === "string" && j.name.trim() ? j.name.trim().slice(0, 80) : f.name.replace(/\.[^.]+$/, ""), doc, srcs: await unpack(images) };
}
