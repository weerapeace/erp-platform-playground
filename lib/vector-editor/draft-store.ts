"use client";
/**
 * ⚠️ เลิกใช้ 2026-12-10 (เจ้าของสั่ง): ตัวแก้ไขไม่เก็บสำเนาอัตโนมัติแล้ว — บันทึกเฉพาะกดปุ่ม/Ctrl+S แบบ Illustrator
 *   เหลือไว้แค่ clearAllDrafts() ให้ตัวแก้ไขลบสำเนาเก่าที่ค้างในเครื่องเงียบ ๆ ตอนเปิด
 * Vector Editor — สำเนางานที่ยังไม่บันทึก เก็บในเบราว์เซอร์ (IndexedDB · เซสชัน 5 · สเปก 8 Autosave / 22.3 กู้คืน)
 *   ปิดแท็บ/ไฟดับกลางคัน → เปิดไฟล์เดิมอีกครั้งจะเจอแถบ "กู้คืนงานที่ยังไม่ได้บันทึก"
 *   กุญแจ = ไฟล์ + เวอร์ชันที่เปิด + หน้า · เก็บเฉพาะเครื่องนี้ (ไม่ส่งขึ้นเซิร์ฟเวอร์จนกว่าจะกดบันทึก)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
export type VectorDraft = { key: string; svg: string; at: number; label: string | null; steps: number };

const DB = "vector-editor-drafts", STORE = "drafts";
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "key" }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await open();
    return await new Promise<T | null>((res) => {
      const t = db.transaction(STORE, mode);
      const rq = fn(t.objectStore(STORE));
      rq.onsuccess = () => res(rq.result ?? null);
      rq.onerror = () => res(null);
      t.oncomplete = () => db.close();
    });
  } catch { return null; }
}
export const draftKey = (fileId: string, versionId: string | null, page: number) => `${fileId}:${versionId ?? "-"}:${page}`;
export const loadDraft = (key: string) => tx<VectorDraft>("readonly", (s) => s.get(key) as IDBRequest<VectorDraft>);
export const saveDraft = (d: VectorDraft) => tx("readwrite", (s) => s.put(d));
export const clearDraft = (key: string) => tx("readwrite", (s) => s.delete(key));
/** ลบสำเนาเก่าทั้งหมดในเครื่องนี้ (ไม่เปิดฐานข้อมูลใหม่ถ้าไม่เคยมี) */
export async function clearAllDrafts(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const dbs = (indexedDB as IDBFactory & { databases?: () => Promise<{ name?: string }[]> }).databases;
    if (dbs && !(await dbs.call(indexedDB)).some((d) => d.name === DB)) return;
  } catch { /* เบราว์เซอร์เก่า: ลบตรง ๆ */ }
  await tx("readwrite", (s) => s.clear());
}
