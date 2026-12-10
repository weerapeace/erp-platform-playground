"use client";
/**
 * Vector Editor — ตัวช่วยฝั่งหน้าเว็บ: เรียก API + ตรวจไฟล์ก่อนอัป (Web Worker + แถบงานเบื้องหลัง lib/bg-jobs)
 *   งานหนักทั้งหมดทำในเบราว์เซอร์ (เจ้าของเลือก D1: ไม่มีเซิร์ฟเวอร์แปลงไฟล์)
 * ใช้ที่: app/design/vector/* · components/vector-editor/*
 */
import { apiFetch } from "@/lib/api";
import type { VectorImportMeta } from "./import-meta";
import type { VectorJobStatus } from "./job-status";
import { runBgJob } from "@/lib/bg-jobs";
import { askConfirm } from "@/components/modal/ask-dialog";
import { tr } from "@/lib/lang";
import { DEFAULT_UNIT_PREF, UNIT_ATTR, isDocUnit, type DocUnit } from "./units";
import {
  VECTOR_MAX_FILES, isDuplicateOf, sniffProblem, vectorFileProblem,
  type SniffKind, type VectorFileDetail, type VectorFileRow,
} from "@/lib/vector-editor/shared";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j.data as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const listVectorFiles = (opts: { soOrderId?: string; trash?: boolean } = {}) => {
  const p = new URLSearchParams();
  if (opts.soOrderId) p.set("so_order_id", opts.soOrderId);
  if (opts.trash) p.set("trash", "1");
  return call<VectorFileRow[]>(`/api/vector-files${p.size ? `?${p}` : ""}`);
};
export const getVectorFile = (id: string, open = false) => call<VectorFileDetail>(`/api/vector-files/${id}${open ? "?open=1" : ""}`);
/** บันทึกข้อมูลจากตัวนำเข้า (มีเส้นตัด/ฟอนต์ขาด/ข้อความยังไม่แปลงเป็นเส้น) — ไม่ลงประวัติ ไม่เปลี่ยนผู้แก้ล่าสุด */
export const saveVectorImportMeta = (id: string, meta: VectorImportMeta) => call<{ id: string }>(`/api/vector-files/${id}`, json("POST", { action: "import-meta", meta }));
/** ตั้งสถานะงานต่อไฟล์ (null = ล้าง) — vector.edit · audit (lib/vector-editor/job-status) */
export const setVectorJobStatus = (id: string, status: VectorJobStatus | null) => call<{ id: string; job_status: VectorJobStatus | null; job_status_at: string | null; job_status_by_name: string | null }>(`/api/vector-files/${id}`, json("POST", { action: "job-status", status }));
export const updateVectorFile = (id: string, patch: Record<string, unknown>) => call<VectorFileDetail>(`/api/vector-files/${id}`, json("PATCH", patch));
export const deleteVectorFile = (id: string) => call<{ id: string }>(`/api/vector-files/${id}`, { method: "DELETE" });
export const restoreVectorFile = (id: string) => call<{ id: string }>(`/api/vector-files/${id}`, json("POST", { action: "restore" }));
export const purgeVectorFile = (id: string, confirmName: string) => call<{ id: string; drive_failed: number }>(`/api/vector-files/${id}`, json("POST", { action: "purge", confirm_name: confirmName }));
export const vectorThumbUrl = (id: string, w = 400, versionId?: string) => `/api/vector-files/${id}/file?as=thumb&w=${w}${versionId ? `&v=${versionId}` : ""}`;
export const vectorRawUrl = (id: string, versionId?: string) => `/api/vector-files/${id}/file?as=raw${versionId ? `&v=${versionId}` : ""}`;

/** ปลายทางของไฟล์ที่อัป: งานใหม่ (ต้นฉบับ) หรือ เวอร์ชันใหม่ของงานเดิม */
export type VectorUploadTarget =
  | { kind: "original"; soOrderId?: string | null; brandId?: string | null; customerId?: string | null; designSheetId?: string | null; skuId?: string | null; tags?: string[];
      /** เปิดมาจากไฟล์ที่อื่นในระบบ (lib/open-with) — กุญแจต้นทาง + มาจากไหน + ลิงก์กลับ */
      source?: { key: string; label?: string | null; href?: string | null } }
  | { kind: "version"; fileId: string; note?: string | null }
  | { kind: "export"; fileId: string };

const targetBody = (t: VectorUploadTarget) => t.kind !== "original"
  ? { kind: t.kind, file_id: t.fileId, ...(t.kind === "version" && t.note ? { note: t.note } : {}) }
  : { kind: "original", so_order_id: t.soOrderId ?? null, brand_id: t.brandId ?? null, customer_id: t.customerId ?? null, design_sheet_id: t.designSheetId ?? null, sku_id: t.skuId ?? null, tags: t.tags ?? [],
      ...(t.source ? { source_key: t.source.key, source_label: t.source.label ?? null, source_href: t.source.href ?? null } : {}) };

/** ขั้น 1: ขอที่อัปใน Drive (ใช้กับ DriveUploadBox startUpload) */
export const startVectorUpload = (file: File, target: VectorUploadTarget) =>
  call<{ upload_url: string; folder_url: string }>("/api/vector-files/upload", json("POST", { action: "start", name: file.name, size: file.size, mime: file.type, ...targetBody(target) }));

/** ขั้น 2: อัปเสร็จ → ลงรายการ (ใช้กับ DriveUploadBox onFileUploaded) */
export const finishVectorUpload = (file: File, driveFileId: string, target: VectorUploadTarget, sha256?: string | null) =>
  call<VectorFileRow>("/api/vector-files/upload", json("POST", { action: "finish", drive_file_id: driveFileId, name: file.name, size: file.size, mime: file.type, sha256: sha256 ?? null, ...targetBody(target) }));

// ── ตรวจไฟล์ใน Web Worker ──
type CheckResult = { sha256: string | null; sniffed: SniffKind; error?: string };

function checkInWorker(files: File[]): Promise<CheckResult[]> {
  return new Promise((resolve) => {
    let w: Worker;
    try { w = new Worker(new URL("./file-check.worker.ts", import.meta.url)); }
    catch { resolve(files.map(() => ({ sha256: null, sniffed: null, error: "browser" }))); return; }
    const out: CheckResult[] = new Array(files.length);
    let left = files.length;
    w.onmessage = (e: MessageEvent<{ id: number; sha256?: string; sniffed?: SniffKind; error?: string }>) => {
      const d = e.data;
      out[d.id] = { sha256: d.sha256 ?? null, sniffed: d.sniffed ?? null, error: d.error };
      if (--left === 0) { w.terminate(); resolve(out); }
    };
    w.onerror = () => { w.terminate(); resolve(files.map((_, i) => out[i] ?? { sha256: null, sniffed: null, error: "worker" })); };
    files.forEach((file, id) => w.postMessage({ id, file }));
  });
}

/** ลายนิ้วมือของไฟล์ที่ตรวจแล้ว (ให้ finishVectorUpload ใช้ต่อ ไม่ต้องคำนวณซ้ำ) */
const shaOf = new WeakMap<File, string>();
export const fileSha256 = (f: File) => shaOf.get(f) ?? null;

/**
 * ตรวจไฟล์ก่อนอัป (ใช้เป็น DriveUploadBox prepareFiles): จำนวน · ชนิด · ขนาด · เนื้อไฟล์ตรงนามสกุล · ไฟล์ซ้ำในใบสั่งขายเดียวกัน
 *   ตรวจใน Web Worker โชว์ชิป "กำลังตรวจไฟล์" ที่แถบงานเบื้องหลัง · ไฟล์ซ้ำ = ถามก่อน (ข้าม / อัปซ้ำ)
 *   คืนไฟล์ที่ผ่าน · ข้อความปัญหาส่งให้ onProblem (หน้าโชว์เป็นแจ้งเตือน)
 */
export async function prepareVectorFiles(files: File[], opts: { existing?: VectorFileRow[]; onProblem: (msg: string, level: "error" | "warn") => void }): Promise<File[]> {
  let list = files;
  if (list.length > VECTOR_MAX_FILES) {
    opts.onProblem(tr(`อัปได้ครั้งละไม่เกิน ${VECTOR_MAX_FILES} ไฟล์ — รับ ${VECTOR_MAX_FILES} ไฟล์แรก`, `Up to ${VECTOR_MAX_FILES} files at a time — taking the first ${VECTOR_MAX_FILES}`), "warn");
    list = list.slice(0, VECTOR_MAX_FILES);
  }
  list = list.filter((f) => {
    const p = vectorFileProblem(f.name, f.size);
    if (p) opts.onProblem(p, "error");
    return !p;
  });
  if (!list.length) return [];

  const checks = await runBgJob(tr(`ตรวจไฟล์ ${list.length} ไฟล์`, `Checking ${list.length} file(s)`), () => checkInWorker(list), {
    hint: tr("อ่านหัวไฟล์ + ลายนิ้วมือ (ในเครื่อง)", "Reading headers + fingerprints (on this device)"),
    onDone: () => ({ detail: tr("ตรวจเสร็จ", "Checked") }), autoDismissMs: 4000,
  }) ?? list.map(() => ({ sha256: null, sniffed: null } as CheckResult));

  const passed: File[] = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i], c = checks[i];
    if (!c.error) {
      const sp = sniffProblem(f.name, c.sniffed);
      if (sp) { opts.onProblem(sp.message, sp.level); if (sp.level === "error") continue; }
    }
    if (c.sha256) shaOf.set(f, c.sha256);
    const dup = (opts.existing ?? []).find((x) => isDuplicateOf({ name: f.name, size: f.size, sha256: c.sha256 }, { name: x.name, size: x.size_bytes, sha256: x.original_sha256 }))
      ?? passed.find((p) => isDuplicateOf({ name: f.name, size: f.size, sha256: c.sha256 }, { name: p.name, size: p.size, sha256: shaOf.get(p) ?? null }));
    if (dup) {
      const again = await askConfirm({
        title: tr("ไฟล์นี้มีอยู่แล้ว", "This file already exists"),
        message: tr(`"${f.name}" ซ้ำกับ "${dup.name}" ที่มีอยู่แล้ว — ต้องการอัปซ้ำเป็นงานใหม่ไหม?`, `"${f.name}" matches existing "${dup.name}". Upload it again as a new file?`),
        confirmText: tr("อัปซ้ำ", "Upload anyway"), cancelText: tr("ข้ามไฟล์นี้", "Skip this file"),
      });
      if (!again) continue;
    }
    passed.push(f);
  }
  return passed;
}

/** สร้าง "ไฟล์เปล่า" (SVG ขนาด A4 แนวตั้ง 210×297 มม.) เป็นต้นฉบับของงานใหม่ แล้วคืนแถวที่ลงรายการ */
/** หน่วยเริ่มต้นของผู้ใช้สำหรับไฟล์ใหม่ (ตั้งที่ปุ่มหน่วยในแผงคุณสมบัติ · useUserPref เก็บ cache ใน localStorage) */
function blankUnit(): DocUnit {
  try { const raw: unknown = JSON.parse(localStorage.getItem(`userpref:${DEFAULT_UNIT_PREF}`) ?? "null"); return isDocUnit(raw) ? raw : "mm"; } catch { return "mm"; }
}
export async function createBlankVectorFile(target: Extract<VectorUploadTarget, { kind: "original" }>, name?: string): Promise<VectorFileRow> {
  const { uploadFileToDrive } = await import("@/lib/drive-chunk-upload");
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297" ${UNIT_ATTR}="${blankUnit()}">\n  <title>${(name ?? "ไฟล์เปล่า").replace(/[<&>]/g, "")}</title>\n</svg>\n`;
  const fname = `${(name ?? "ไฟล์เปล่า").replace(/\.svg$/i, "").replace(/[\/:*?"<>|]+/g, " ").trim() || "ไฟล์เปล่า"}-${stamp}.svg`;
  const file = new File([svg], fname, { type: "image/svg+xml" });
  const s = await startVectorUpload(file, target);
  const driveId = await uploadFileToDrive(file, s.upload_url);
  return finishVectorUpload(file, driveId, target, null);
}

/**
 * อัปไฟล์ที่สร้างในเบราว์เซอร์ (เช่น รูปที่แยกออกจากไฟล์) ขึ้น Drive ทั้งก้อน: ขอที่อัป → ส่งทีละชิ้น → ลงรายการ
 *   target kind=export = โฟลเดอร์ "ส่งออก" ของงาน (ไม่นับเป็นเวอร์ชัน)
 */
export async function uploadVectorBlob(file: File, target: VectorUploadTarget, onProgress?: (pct: number) => void): Promise<VectorFileRow> {
  const { uploadFileToDrive } = await import("@/lib/drive-chunk-upload");
  const s = await startVectorUpload(file, target);
  const driveId = await uploadFileToDrive(file, s.upload_url, onProgress ? (sent: number, total: number) => onProgress(total ? Math.round((sent / total) * 100) : 0) : undefined);
  return finishVectorUpload(file, driveId, target, null);
}

/** รายชื่อแบรนด์ที่ใช้งานอยู่ (สำหรับ BrandSelect) — โหลดครั้งเดียวต่อหน้า */
let brandCache: Promise<{ id: string; name: string; color: string | null }[]> | null = null;
export function loadVectorBrands(): Promise<{ id: string; name: string; color: string | null }[]> {
  brandCache ??= apiFetch("/api/brands").then((r) => r.json()).then((j) => ((j.data ?? []) as { id: string; name: string; color?: string | null }[]).map((b) => ({ id: b.id, name: b.name, color: b.color ?? null }))).catch(() => { brandCache = null; return []; });
  return brandCache;
}

/**
 * หลังส่งออกลงคลังรูปกลาง: ผูกรูปให้ใช้ต่อได้ทันที (หมวด Artwork · โฟลเดอร์ Drive "ส่งออก" ของงาน · PNG = ไฟล์พิมพ์ของลาย · ขนาดชิ้นงาน มม. → การ์ดลาย cm)
 * พลาด = รูปยังอยู่ในคลัง แค่ยังไม่ผูก → คืน null (ไม่ทำให้การส่งออกล้ม)
 */
export async function linkExportToLibrary(fileId: string, assetId: string, sizeMm?: { w: number; h: number } | null): Promise<{ print: boolean; folder: boolean; warnings: string[]; size: { w: number; h: number } | null; sizeAdded: boolean } | null> {
  try {
    const r = await apiFetch(`/api/vector-files/${fileId}/library-link`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ asset_id: assetId, size_mm: sizeMm ?? null }) });
    const j = (await r.json().catch(() => ({}))) as { data?: { print?: unknown; folder_url?: string | null; warnings?: string[]; skipped?: boolean; size?: { w: number; h: number } | null; size_added?: boolean } };
    if (!r.ok || !j.data || j.data.skipped) return null;
    return { print: !!j.data.print, folder: !!j.data.folder_url, warnings: j.data.warnings ?? [], size: j.data.size ?? null, sizeAdded: !!j.data.size_added };
  } catch { return null; }
}
