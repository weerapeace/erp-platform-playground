"use client";
/**
 * RecordFilesField — ช่อง "ไฟล์แนบ" ของกลาง (ใช้ได้ทุกโมดูลผ่าน MasterCRUD config `fileAttachments`)
 *   เก็บไฟล์ใน Supabase Storage (bucket record-files) · ทะเบียน erp_record_files · ผูก (entityType, entityId)
 *   ลบไฟล์ออกจากช่อง = ลบไฟล์จริง · ลบ record ถาวร = ลบไฟล์ตามไปด้วย (cascade ที่ฝั่ง API)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { RECORD_FILES_BUCKET, RECORD_FILES_MAX } from "@/lib/record-files";
import { OpenWithButtons } from "@/components/open-with";
import { openWithAllowedFor } from "@/lib/open-with";

// อ่าน response แบบกัน "ไม่ใช่ JSON" (เช่น 413 Request Entity Too Large คืนข้อความเปล่า)
async function readJson(res: Response): Promise<Record<string, unknown>> {
  const txt = await res.text();
  try { return txt ? JSON.parse(txt) as Record<string, unknown> : {}; }
  catch { throw new Error(res.status === 413 ? "ไฟล์ใหญ่เกินที่เซิร์ฟเวอร์รับได้" : (txt.slice(0, 80) || `ผิดพลาด (${res.status})`)); }
}

type RecordFile = {
  id: string; file_name: string; content_type: string | null; size_bytes: number | null;
  created_at: string; url: string | null;
};

/**
 * อัปไฟล์ 1 ไฟล์ผูก record (ของกลาง — ช่องไฟล์แนบใช้ตัวนี้ · หน้าอื่นเรียกได้ เช่น สลิปตอนติ๊กจ่าย PO)
 * 3 ขั้น: ขอสิทธิ์อัปตรงเข้า Supabase Storage (ไม่วิ่งผ่านเซิร์ฟเวอร์ → ไม่ติดลิมิต ~4.5MB ของ Vercel) → อัป → บันทึกทะเบียน
 * คืน id ในทะเบียน erp_record_files · พลาด = throw Error ข้อความภาษาคน
 */
export async function uploadRecordFile({ entityType, entityId, file, actor }: { entityType: string; entityId: string; file: File; actor?: string }): Promise<{ id: string }> {
  const signRes = await apiFetch("/api/record-files/sign-upload", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entity_type: entityType, entity_id: entityId, file_name: file.name }),
  });
  const sj = await readJson(signRes);
  if (!signRes.ok || sj.error || !sj.path || !sj.token) throw new Error((sj.error as string) || "ขอสิทธิ์อัปโหลดไม่สำเร็จ");
  const { error: upErr } = await supabaseBrowser.storage.from(RECORD_FILES_BUCKET)
    .uploadToSignedUrl(sj.path as string, sj.token as string, file, { contentType: file.type || undefined });
  if (upErr) throw new Error(upErr.message || "อัปโหลดเข้าที่เก็บไฟล์ไม่สำเร็จ");
  const regRes = await apiFetch("/api/record-files", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entity_type: entityType, entity_id: entityId, storage_path: sj.path, file_name: file.name, content_type: file.type, size_bytes: file.size, actor }),
  });
  const rj = await readJson(regRes);
  if (!regRes.ok || rj.error) throw new Error((rj.error as string) || "บันทึกไม่สำเร็จ");
  return { id: String((rj.data as { id?: string } | undefined)?.id ?? "") };
}

/** แนบไฟล์ที่อัปแล้ว (id) ให้ record อื่นอีกหลายตัว — ก๊อปฝั่งเซิร์ฟเวอร์ ไม่ต้องอัปซ้ำ (POST /api/record-files/copy) */
export async function copyRecordFile(fromId: string, targets: { entityType: string; entityId: string }[], actor?: string): Promise<{ copied: number; failed: string[] }> {
  if (!targets.length) return { copied: 0, failed: [] };
  const res = await apiFetch("/api/record-files/copy", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from_id: fromId, targets: targets.map((t) => ({ entity_type: t.entityType, entity_id: t.entityId })), actor }),
  });
  const j = await readJson(res);
  if (!res.ok || j.error) throw new Error((j.error as string) || "แนบไฟล์ให้เอกสารอื่นไม่สำเร็จ");
  return j.data as { copied: number; failed: string[] };
}

const fmtBytes = (n: number | null) => {
  if (!n && n !== 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

// ไอคอนตามชนิดไฟล์
const iconOf = (f: RecordFile): string => {
  const ct = (f.content_type ?? "").toLowerCase();
  const ext = (f.file_name.match(/\.([^.]+)$/)?.[1] ?? "").toLowerCase();
  if (ct.startsWith("image/")) return "🖼";
  if (ct.includes("pdf") || ext === "pdf") return "📄";
  if (["ai", "psd", "eps", "sketch", "fig", "xd"].includes(ext)) return "🎨";
  if (["zip", "rar", "7z"].includes(ext)) return "🗜";
  if (["doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv"].includes(ext)) return "📝";
  if (ct.startsWith("video/")) return "🎬";
  return "📎";
};

export function RecordFilesField({ entityType, entityId, actor, readonly, title, description, maxItems, maxSizeBytes, noUpload = false, hideWhenEmpty = false, openWith }: {
  entityType: string; entityId: string; actor?: string; readonly?: boolean;
  title?: string; description?: string; maxItems?: number; maxSizeBytes?: number;
  /** ซ่อนช่องอัปเพิ่ม (ยังเปิด/ลบได้) — เช่น ไฟล์เดิมของสินค้าที่ย้ายไปแนบใน Drive แล้ว */
  noUpload?: boolean;
  /** ไม่มีไฟล์ = ไม่โชว์อะไรเลย */
  hideWhenEmpty?: boolean;
  /** ปุ่ม "เปิดใน Vector Editor" ตามชนิดไฟล์ (lib/open-with) · ไม่ส่ง = เปิด ยกเว้นเอกสารลับ (พนักงาน/เงินเดือน/สัญญา/บัญชี) */
  openWith?: boolean;
}) {
  const toast = useToast();
  const [files, setFiles] = useState<RecordFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [delTarget, setDelTarget] = useState<RecordFile | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const maxBytes = maxSizeBytes ?? RECORD_FILES_MAX;
  const showOpenWith = openWith ?? openWithAllowedFor(entityType);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiFetch(`/api/record-files?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`);
      const j = await r.json();
      setFiles((j.data ?? []) as RecordFile[]);
    } catch { /* เงียบ */ }
    finally { setLoading(false); }
  }, [entityType, entityId]);
  useEffect(() => { void load(); }, [load]);

  const addFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (!arr.length) return;
    if (maxItems && files.length + arr.length > maxItems) { toast.error(`แนบได้สูงสุด ${maxItems} ไฟล์`); return; }
    setBusy(true);
    let ok = 0, fail = 0;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      setProg({ done: i, total: arr.length });
      if (f.size > maxBytes) { fail++; toast.error(`"${f.name}" ใหญ่เกิน ${Math.round(maxBytes / 1024 / 1024)}MB`); continue; }
      try {
        await uploadRecordFile({ entityType, entityId, file: f, actor });
        ok++;
      } catch (e) { fail++; toast.error(`"${f.name}": ${e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"}`); }
    }
    setProg(null); setBusy(false);
    if (ok) toast.success(`แนบไฟล์แล้ว ${ok} ไฟล์${fail ? ` · ล้มเหลว ${fail}` : ""}`);
    await load();
  };

  const doDelete = async () => {
    if (!delTarget) return;
    const f = delTarget; setDelTarget(null); setBusy(true);
    try {
      const res = await apiFetch(`/api/record-files/${f.id}${actor ? `?actor=${encodeURIComponent(actor)}` : ""}`, { method: "DELETE" });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error((j.error as string) || "ลบไม่สำเร็จ");
      setFiles((cur) => cur.filter((x) => x.id !== f.id));
      toast.success("ลบไฟล์แล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const canAdd = !readonly && !noUpload && (!maxItems || files.length < maxItems);
  if (hideWhenEmpty && files.length === 0) return null;   // รวมตอนกำลังโหลด (ไม่กระพริบ "กำลังโหลด…")

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <div>
          <p className="text-[13px] font-medium text-slate-700">📎 {title ?? "ไฟล์แนบ"} {files.length > 0 && <span className="text-slate-400 font-normal">({files.length}{maxItems ? `/${maxItems}` : ""})</span>}</p>
          {description && <p className="text-[11px] text-slate-400">{description}</p>}
        </div>
        {prog && <span className="text-[11px] text-indigo-600">⏳ กำลังอัป {prog.done + 1}/{prog.total}…</span>}
      </div>

      {loading ? (
        <p className="text-[12px] text-slate-400 py-3 text-center">กำลังโหลด…</p>
      ) : (
        <>
          {files.length > 0 && (
            <div className="space-y-1.5 mb-2">
              {files.map((f) => (
                <div key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                  <span className="text-lg shrink-0">{iconOf(f)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[12px] text-slate-700 truncate">{f.file_name}</span>
                    <span className="block text-[10px] text-slate-400">{fmtBytes(f.size_bytes)}</span>
                  </span>
                  {f.url && showOpenWith && <OpenWithButtons variant="icon" file={{ name: f.file_name, size: f.size_bytes }} source={{ type: "url", url: f.url, key: `record-file:${f.id}` }} />}
                  {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="text-[11px] text-indigo-600 hover:underline shrink-0" title="เปิด/ดาวน์โหลด">↗ เปิด</a>}
                  {!readonly && (
                    <button type="button" onClick={() => setDelTarget(f)} disabled={busy}
                      className="text-slate-400 hover:text-red-500 shrink-0 text-sm" title="ลบไฟล์">🗑</button>
                  )}
                </div>
              ))}
            </div>
          )}

          {canAdd && (
            <div
              onClick={() => !busy && inputRef.current?.click()}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!busy && e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files); }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              className={`cursor-pointer rounded-lg border border-dashed px-3 py-3 text-center text-[12px] ${dragOver ? "border-indigo-400 bg-indigo-50" : "border-slate-300 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50/40"} ${busy ? "opacity-50 pointer-events-none" : ""}`}>
              {busy ? "กำลังอัป…" : `+ ลากไฟล์มาวาง หรือคลิกเลือก (ไม่เกิน ${Math.round(maxBytes / 1024 / 1024)}MB/ไฟล์)`}
              <input ref={inputRef} type="file" multiple className="hidden"
                onChange={(e) => { if (e.target.files?.length) void addFiles(e.target.files); e.target.value = ""; }} />
            </div>
          )}
          {files.length === 0 && readonly && <p className="text-[12px] text-slate-400 py-2 text-center">ยังไม่มีไฟล์แนบ</p>}
        </>
      )}

      {delTarget && (
        <ConfirmDialog open title="ลบไฟล์แนบ?" variant="danger" confirmText="ลบไฟล์"
          message={`ลบ "${delTarget.file_name}" ออกจากระบบถาวร (ลบไฟล์จริงใน Storage ด้วย) — ยืนยันไหม?`}
          onConfirm={doDelete} onClose={() => setDelTarget(null)} />
      )}
    </div>
  );
}
