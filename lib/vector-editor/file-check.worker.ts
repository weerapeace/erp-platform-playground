/// <reference lib="webworker" />
/**
 * Web Worker: ตรวจไฟล์ก่อนอัปเข้า Vector Editor โดยไม่ทำให้หน้าเว็บค้าง (สเปกข้อ 1 + 13)
 *   รับ { id, file } → ส่งกลับ { id, sha256, sniffed } หรือ { id, error }
 *   sha256 = ลายนิ้วมือไฟล์ (ตรวจไฟล์ซ้ำ) · sniffed = ชนิดจริงจากหัวไฟล์ (lib/vector-editor/shared sniffVectorKind)
 * เรียกผ่าน lib/vector-editor/client.ts (checkVectorFiles) — ห้ามสร้าง Worker ตรงจากหน้า
 */
import { sniffVectorKind } from "./shared";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (e: MessageEvent<{ id: number; file: File }>) => {
  const { id, file } = e.data;
  try {
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    const sniffed = sniffVectorKind(head);
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(digest)).map((x) => x.toString(16).padStart(2, "0")).join("");
    ctx.postMessage({ id, sha256, sniffed });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
