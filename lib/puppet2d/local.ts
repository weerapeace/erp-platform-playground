"use client";
/** งานรุ่นแรกที่เก็บในเบราว์เซอร์ (IndexedDB · ก่อนมีที่เก็บกลาง 2026-12-25) — อ่านเพื่อย้ายขึ้นกลางเท่านั้น · ย้ายแล้วติดป้าย ไม่ลบของเดิม */
import { cleanDoc } from "./clean";
import { unpack, type Opened } from "./store";

const DB = "erp-puppet2d", ST = "projects";
type Old = { id: string; name: string; doc: unknown; images: Record<string, Blob>; thumb: string; deletedAt: number | null; movedAt?: number };
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore(ST, { keyPath: "id" }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try { return await new Promise<T>((res, rej) => { const t = db.transaction(ST, mode), q = fn(t.objectStore(ST)); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); } finally { db.close(); }
}
const pending = (r: Old) => !r.deletedAt && !r.movedAt;
export async function localPuppets(): Promise<{ id: string; name: string }[]> { return (((await run("readonly", (s) => s.getAll())) ?? []) as Old[]).filter(pending).map(({ id, name }) => ({ id, name })); }
export async function openLocal(id: string, newKey: string): Promise<(Opened & { thumb: string }) | null> {
  const r = (await run("readonly", (s) => s.get(id))) as Old | null, doc = r && cleanDoc(r.doc); if (!r || !doc) return null;
  return { id: newKey, name: r.name, doc, srcs: await unpack(r.images), rev: null, thumb: r.thumb };
}
export async function markMoved(id: string): Promise<void> { const r = (await run("readonly", (s) => s.get(id))) as Old | null; if (r) await run("readwrite", (s) => s.put({ ...r, movedAt: Date.now() })); }
