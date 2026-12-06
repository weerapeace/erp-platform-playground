"use client";

/**
 * 📁 เก็บสำเนาคลิปแพ็คลง "โฟลเดอร์ในเครื่อง / ไดรฟ์ NAS ที่ต่อไว้" (สเปก 6 ธ.ค. ข้อ 4.1 · ข้อเสนอ 1)
 *
 * ใช้ความสามารถเบราว์เซอร์ "เลือกโฟลเดอร์" (Chrome / Edge บนคอมพิวเตอร์เท่านั้น — มือถือ/Safari ไม่มี)
 *   เลือกครั้งเดียว จำโฟลเดอร์ไว้ในเครื่องนี้ (IndexedDB) · คลิปทุกตัวยังเก็บในเบราว์เซอร์เหมือนเดิม + เขียนสำเนาเป็นไฟล์
 *   ชื่อไฟล์ = pack_<เลขออเดอร์>_<วันเวลา>.webm (clipFileName) → ค้นในโฟลเดอร์ด้วยเลขออเดอร์ได้เลย
 *   เปิดเบราว์เซอร์ใหม่ เบราว์เซอร์อาจถามสิทธิ์ซ้ำ → หน้าตั้งค่ามีปุ่ม "อนุญาตอีกครั้ง" (ต้องกดเอง ระบบกดแทนไม่ได้)
 */
import { tr } from "@/lib/lang";

type Perm = "granted" | "denied" | "prompt";
type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<Perm>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<Perm>;
  values?: () => AsyncIterable<FileSystemHandle>;
};

const DB = "erp-packing-folder";
const KEY = "dir";

export const folderSupported = (): boolean => typeof window !== "undefined" && "showDirectoryPicker" in window && typeof indexedDB !== "undefined";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore("kv"); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(tr("เปิดที่จำโฟลเดอร์ไม่สำเร็จ", "Couldn't open saved folder")));
  });
}
async function kv<T>(mode: IDBTransactionMode, run: (st: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const req = run(d.transaction("kv", mode).objectStore("kv"));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error(tr("ที่จำโฟลเดอร์มีปัญหา", "Saved folder has a problem")));
  });
}

export async function getFolder(): Promise<DirHandle | null> {
  if (!folderSupported()) return null;
  try { return (await kv<DirHandle | undefined>("readonly", (st) => st.get(KEY))) ?? null; } catch { return null; }
}

/** เปิดหน้าต่างเลือกโฟลเดอร์ (ต้องเรียกจากการกดปุ่ม) — คืนชื่อโฟลเดอร์ · ผู้ใช้กดยกเลิก = null */
export async function pickFolder(): Promise<string | null> {
  const picker = (window as unknown as { showDirectoryPicker?: (o?: { mode?: string; id?: string }) => Promise<DirHandle> }).showDirectoryPicker;
  if (!picker) throw new Error(tr("เบราว์เซอร์นี้เลือกโฟลเดอร์ไม่ได้ — ใช้ Chrome หรือ Edge บนคอมพิวเตอร์", "This browser can't pick folders — use Chrome or Edge on a computer"));
  try {
    const h = await picker({ mode: "readwrite", id: "erp-pack-clips" });
    await kv("readwrite", (st) => st.put(h, KEY));
    return h.name;
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") return null;
    throw e;
  }
}

export async function forgetFolder(): Promise<void> {
  try { await kv("readwrite", (st) => st.delete(KEY)); } catch { /* ไม่เป็นไร */ }
}

export type FolderState = { status: "none" | "ok" | "need-permission" | "unsupported"; name: string | null };

export async function folderState(): Promise<FolderState> {
  if (!folderSupported()) return { status: "unsupported", name: null };
  const h = await getFolder();
  if (!h) return { status: "none", name: null };
  const p = (await h.queryPermission?.({ mode: "readwrite" })) ?? "granted";
  return { status: p === "granted" ? "ok" : "need-permission", name: h.name };
}

/** ขอสิทธิ์เขียนโฟลเดอร์อีกครั้ง (ต้องเรียกจากการกดปุ่ม) */
export async function regrantFolder(): Promise<boolean> {
  const h = await getFolder();
  if (!h) return false;
  return ((await h.requestPermission?.({ mode: "readwrite" })) ?? "granted") === "granted";
}

/** เขียนไฟล์ลงโฟลเดอร์ — ไม่มีสิทธิ์/ไม่ได้ตั้ง = false (ไม่ถามสิทธิ์ตอนแพ็ค กันป๊อปเด้งกลางงาน) */
export async function writeToFolder(name: string, blob: Blob): Promise<boolean> {
  const h = await getFolder();
  if (!h) return false;
  if (((await h.queryPermission?.({ mode: "readwrite" })) ?? "granted") !== "granted") return false;
  const f = await h.getFileHandle(name, { create: true });
  const w = await f.createWritable();
  await w.write(blob);
  await w.close();
  return true;
}

/** ปุ่ม "ทดสอบ": เขียนไฟล์ทดลอง → อ่านกลับ → ลบ · บอกผล + วิธีแก้ */
export async function testFolder(): Promise<{ ok: boolean; message: string }> {
  try {
    const st = await folderState();
    if (st.status === "unsupported") return { ok: false, message: tr("เบราว์เซอร์นี้เลือกโฟลเดอร์ไม่ได้ — เปิดหน้านี้ด้วย Chrome หรือ Edge บนคอมพิวเตอร์", "This browser can't pick folders — open this page in Chrome or Edge on a computer") };
    if (st.status === "none") return { ok: false, message: tr("ยังไม่ได้เลือกโฟลเดอร์ — กด “เลือกโฟลเดอร์” ก่อน", "No folder picked yet — press “Pick folder” first") };
    if (st.status === "need-permission") return { ok: false, message: tr("เบราว์เซอร์ยังไม่อนุญาตให้เขียนโฟลเดอร์นี้ — กด “อนุญาตอีกครั้ง” แล้วเลือก “อนุญาต”", "The browser hasn't allowed writing to this folder — press “Allow again” then choose “Allow”") };
    const h = (await getFolder())!;
    const name = `erp-test-${Date.now()}.txt`;
    const text = `ทดสอบที่เก็บคลิป ${new Date().toISOString()}`;
    await writeToFolder(name, new Blob([text], { type: "text/plain" }));
    const back = await (await (await h.getFileHandle(name)).getFile()).text();
    await h.removeEntry(name).catch(() => {});
    return back === text ? { ok: true, message: tr(`ผ่าน — เขียนไฟล์ลง “${h.name}” ได้`, `Passed — can write files to “${h.name}”`) } : { ok: false, message: tr("เขียนได้แต่อ่านกลับไม่ตรง — ลองเลือกโฟลเดอร์ใหม่", "Wrote the file but it read back wrong — try picking the folder again") };
  } catch (e) {
    const n = (e as { name?: string })?.name;
    if (n === "NotFoundError") return { ok: false, message: tr("หาโฟลเดอร์ไม่เจอ (ไดรฟ์ NAS หลุด/ถูกย้าย?) — เช็กว่าไดรฟ์ยังต่ออยู่ แล้วเลือกโฟลเดอร์ใหม่", "Folder not found (NAS drive disconnected/moved?) — check the drive is connected, then pick the folder again") };
    if (n === "NoModificationAllowedError" || n === "NotAllowedError") return { ok: false, message: tr("โฟลเดอร์นี้เขียนไม่ได้ (สิทธิ์ไม่พอ) — เลือกโฟลเดอร์อื่น หรือขอสิทธิ์เขียนจากคนดูแล NAS", "Can't write to this folder (no permission) — pick another folder or ask the NAS admin for write access") };
    if (n === "QuotaExceededError") return { ok: false, message: tr("ที่เก็บเต็ม — ลบไฟล์เก่าหรือเลือกไดรฟ์อื่น", "Storage full — delete old files or pick another drive") };
    return { ok: false, message: tr("ทดสอบไม่ผ่าน — ลองเลือกโฟลเดอร์ใหม่", "Test failed — try picking the folder again") };
  }
}

/** ลบไฟล์คลิปในโฟลเดอร์ที่เก่ากว่า N วัน (เฉพาะไฟล์ที่ระบบตั้งชื่อ pack_*) — คืนจำนวนที่ลบ */
export async function pruneFolder(keepDays: number): Promise<number> {
  const h = await getFolder();
  if (!h?.values || ((await h.queryPermission?.({ mode: "readwrite" })) ?? "granted") !== "granted") return 0;
  const cutoff = Date.now() - keepDays * 86_400_000;
  let n = 0;
  for await (const e of h.values()) {
    if (e.kind !== "file" || !/^pack_.+\.(webm|mp4|jpg)$/.test(e.name)) continue;
    const f = await (e as FileSystemFileHandle).getFile();
    if (f.lastModified < cutoff) { await h.removeEntry(e.name).catch(() => {}); n++; }
  }
  return n;
}
