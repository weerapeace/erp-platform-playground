"use client";
/**
 * ไฟล์ต้นฉบับที่ลากจากเครื่อง → Google Drive (ตัวแยกชิ้นรอบ 5 · เจ้าของเลือก 2026-12-07 ข้อ 1-5)
 *   กฎที่เก็บไฟล์ artwork_source: .ai/.psd/.pdf/.eps/.svg ต้นฉบับ = Drive · คลังรูปเก็บแค่ภาพย่อทั้งแผ่น (การ์ด)
 *
 * uploadOriginalToDrive — คิดรหัสเนื้อไฟล์ (sha256) → POST original_start
 *   เนื้อไฟล์ตรงกับไฟล์ในโฟลเดอร์แล้ว = ใช้ไฟล์เดิม (ไม่อัปซ้ำ · ข้อ 4) · ไม่ตรง = อัปทีละชิ้น (lib/drive-chunk-upload ถึง 5GB) → original_done
 *   พัง = original_failed (ป้าย "Drive รอลองใหม่") + เก็บไฟล์ไว้ใน IndexedDB ของเครื่องนี้ → เปิดคลังครั้งหน้าลองให้เอง (ข้อ 3)
 *   ⚠️ ไบต์อยู่ในเครื่องที่ลากไฟล์เท่านั้น — เครื่องอื่นลองแทนไม่ได้ (บอกผู้ใช้)
 */
import { apiFetch } from "@/lib/api";
import { uploadFileToDrive } from "@/lib/drive-chunk-upload";

export type OriginalDriveState = { status: "ok" | "failed"; url?: string | null; name?: string | null; folder_url?: string | null; error?: string | null; reused?: boolean };
type Stash = { id: string; file: File; brandId: string | null; folderName: string; at: number };

/** คิดรหัสเนื้อไฟล์ไม่เกินขนาดนี้ (ใหญ่กว่านี้ข้ามการเช็กไฟล์ซ้ำ กันเครื่องอืด) */
const HASH_MAX_BYTES = 300 * 1024 * 1024;
const DB = "erp-split-originals", STORE = "files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const r = fn(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally { db.close(); }
}
const saveStash = (s: Stash) => tx("readwrite", (st) => st.put(s)).catch(() => undefined);
const dropStash = (id: string) => tx("readwrite", (st) => st.delete(id)).catch(() => undefined);
const getStash = (id: string) => tx<Stash | undefined>("readonly", (st) => st.get(id) as IDBRequest<Stash | undefined>).catch(() => undefined);
const listStash = () => tx<Stash[]>("readonly", (st) => st.getAll() as IDBRequest<Stash[]>).catch(() => [] as Stash[]);

async function sha256Hex(file: File): Promise<string | null> {
  if (file.size > HASH_MAX_BYTES || !globalThis.crypto?.subtle) return null;
  try {
    const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

const post = async (body: Record<string, unknown>) => {
  const res = await apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j.data;
};

/** อัปไฟล์ต้นฉบับของการ์ด assetId ขึ้น Drive (โฟลเดอร์เดียวกับชิ้น) · onPct 0-100 */
export async function uploadOriginalToDrive(o: { assetId: string; file: File; brandId: string | null; folderName: string; onPct?: (pct: number) => void }): Promise<OriginalDriveState> {
  try {
    const sha = await sha256Hex(o.file);
    const st = await post({ action: "original_start", brand_id: o.brandId, folder_name: o.folderName, name: o.file.name, size: o.file.size, sha256: sha, mime: o.file.type || null }) as
      { reused: boolean; file_id?: string; upload_url?: string; name: string; folder_id: string; folder_url: string };
    const fileId = st.reused ? String(st.file_id) : await uploadFileToDrive(o.file, String(st.upload_url), (sent, total) => o.onPct?.(Math.round((sent / total) * 100)));
    o.onPct?.(100);
    const done = await post({ action: "original_done", id: o.assetId, file_id: fileId, name: st.name, folder_id: st.folder_id, folder_name: o.folderName, size: o.file.size, reused: st.reused }) as OriginalDriveState;
    await dropStash(o.assetId);
    return { ...done, status: "ok", reused: st.reused };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (/ไม่พบการ์ดต้นฉบับ/.test(error)) { await dropStash(o.assetId); return { status: "failed", error }; }   // การ์ดถูกลบถาวร — ไม่ต้องเก็บไว้ลองอีก
    await saveStash({ id: o.assetId, file: o.file, brandId: o.brandId, folderName: o.folderName, at: Date.now() });
    await post({ action: "original_failed", id: o.assetId, folder_name: o.folderName, size: o.file.size, error }).catch(() => undefined);
    return { status: "failed", error };
  }
}

/** กด "ลองใหม่" บนการ์ดต้นฉบับ — ไม่มีไฟล์ในเครื่องนี้ = missing (ต้องเปิดจากเครื่องที่ลากไฟล์ หรือลากไฟล์เดิมใหม่) */
export async function retryOriginal(assetId: string): Promise<OriginalDriveState | { status: "missing" }> {
  const s = await getStash(assetId);
  if (!s) return { status: "missing" };
  return uploadOriginalToDrive({ assetId, file: s.file, brandId: s.brandId, folderName: s.folderName });
}

/** เปิดคลังแล้วลองต้นฉบับที่ค้างในเครื่องนี้ให้เอง (ครั้งละไม่เกิน 3 ไฟล์) → จำนวนที่สำเร็จ */
export async function retryStashedOriginals(): Promise<number> {
  if (typeof indexedDB === "undefined") return 0;
  const all = (await listStash()).sort((a, b) => a.at - b.at).slice(0, 3);
  let ok = 0;
  for (const s of all) if ((await uploadOriginalToDrive({ assetId: s.id, file: s.file, brandId: s.brandId, folderName: s.folderName })).status === "ok") ok++;
  return ok;
}
