"use client";
/**
 * RecordFilesField — ช่อง "ไฟล์แนบ" ของกลาง (ใช้ได้ทุกโมดูลผ่าน MasterCRUD config `fileAttachments`)
 *   เก็บไฟล์ใน Supabase Storage (bucket record-files) · ทะเบียน erp_record_files · ผูก (entityType, entityId)
 *   ลบไฟล์ออกจากช่อง = ลบไฟล์จริง · ลบ record ถาวร = ลบไฟล์ตามไปด้วย (cascade ที่ฝั่ง API)
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ConfirmDialog } from "@/components/modal";
import { RECORD_FILES_MAX } from "@/lib/record-files";
import { OpenWithButtons } from "@/components/open-with";
import { openWithAllowedFor } from "@/lib/open-with";
import { readJson, uploadRecordFile } from "./upload";

// ตัวอัป/ก๊อปไฟล์อยู่ไฟล์เบา ./upload (หน้าที่แค่อัปไฟล์ import จากนั้นตรงได้) · ส่งต่อชื่อเดิมให้ที่ import จากตรงนี้อยู่แล้ว
export { uploadRecordFile, copyRecordFile } from "./upload";

type RecordFile = {
  id: string; file_name: string; content_type: string | null; size_bytes: number | null;
  created_at: string; url: string | null;
};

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

export function RecordFilesField({ entityType, entityId, actor, readonly, title, description, maxItems, maxSizeBytes, noUpload = false, hideWhenEmpty = false, openWith, fileAction }: {
  /** ปุ่มเพิ่มต่อไฟล์จากหน้าที่ใช้ (เช่น แบบตัด: "เลือกชิ้นต่อ" ของไฟล์เวกเตอร์) · คืน null = ไม่มีปุ่ม */
  fileAction?: (f: { id: string; file_name: string; url: string | null }) => ReactNode;
  entityType: string; entityId: string; actor?: string; readonly?: boolean;
  title?: string; description?: string; maxItems?: number; maxSizeBytes?: number;
  /** ซ่อนช่องอัปเพิ่ม (ยังเปิด/ลบได้) — เช่น ไฟล์เดิมของสินค้าที่ย้ายไปแนบใน Drive แล้ว */
  noUpload?: boolean;
  /** ไม่มีไฟล์ = ไม่โชว์อะไรเลย */
  hideWhenEmpty?: boolean;
  /** ปุ่ม "เปิดใน Vector Editor" ตามชนิดไฟล์ (lib/open-with) · ไม่ส่ง = เปิด ยกเว้นเอกสารลับ (พนักงาน/เงินเดือน/สัญญา/บัญชี) */
  openWith?: boolean;
}) {
  const t = useT();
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
    if (maxItems && files.length + arr.length > maxItems) { toast.error(tr(`แนบได้สูงสุด ${maxItems} ไฟล์`, `Up to ${maxItems} files allowed`)); return; }
    setBusy(true);
    let ok = 0, fail = 0;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      setProg({ done: i, total: arr.length });
      if (f.size > maxBytes) { fail++; toast.error(tr(`"${f.name}" ใหญ่เกิน ${Math.round(maxBytes / 1024 / 1024)}MB`, `"${f.name}" is larger than ${Math.round(maxBytes / 1024 / 1024)}MB`)); continue; }
      try {
        await uploadRecordFile({ entityType, entityId, file: f, actor });
        ok++;
      } catch (e) { fail++; toast.error(`"${f.name}": ${e instanceof Error ? e.message : tr("อัปโหลดไม่สำเร็จ", "Upload failed")}`); }
    }
    setProg(null); setBusy(false);
    if (ok) toast.success(tr(`แนบไฟล์แล้ว ${ok} ไฟล์`, `Attached ${ok} file(s)`) + (fail ? tr(` · ล้มเหลว ${fail}`, ` · ${fail} failed`) : ""));
    await load();
  };

  const doDelete = async () => {
    if (!delTarget) return;
    const f = delTarget; setDelTarget(null); setBusy(true);
    try {
      const res = await apiFetch(`/api/record-files/${f.id}${actor ? `?actor=${encodeURIComponent(actor)}` : ""}`, { method: "DELETE" });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error((j.error as string) || tr("ลบไม่สำเร็จ", "Delete failed"));
      setFiles((cur) => cur.filter((x) => x.id !== f.id));
      toast.success(tr("ลบไฟล์แล้ว", "File deleted"));
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("ลบไม่สำเร็จ", "Delete failed")); }
    finally { setBusy(false); }
  };

  const canAdd = !readonly && !noUpload && (!maxItems || files.length < maxItems);
  if (hideWhenEmpty && files.length === 0) return null;   // รวมตอนกำลังโหลด (ไม่กระพริบ "กำลังโหลด…")

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <div>
          <p className="text-[13px] font-medium text-slate-700">📎 {title ?? t("ไฟล์แนบ", "Attachments")} {files.length > 0 && <span className="text-slate-400 font-normal">({files.length}{maxItems ? `/${maxItems}` : ""})</span>}</p>
          {description && <p className="text-[11px] text-slate-400">{description}</p>}
        </div>
        {prog && <span className="text-[11px] text-indigo-600">{t(`⏳ กำลังอัป ${prog.done + 1}/${prog.total}…`, `⏳ Uploading ${prog.done + 1}/${prog.total}…`)}</span>}
      </div>

      {loading ? (
        <p className="text-[12px] text-slate-400 py-3 text-center">{t("กำลังโหลด…", "Loading…")}</p>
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
                  {fileAction?.(f)}
                  {f.url && showOpenWith && <OpenWithButtons variant="icon" file={{ name: f.file_name, size: f.size_bytes }} source={{ type: "url", url: f.url, key: `record-file:${f.id}` }} />}
                  {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="text-[11px] text-indigo-600 hover:underline shrink-0" title={t("เปิด/ดาวน์โหลด", "Open/download")}>{t("↗ เปิด", "↗ Open")}</a>}
                  {!readonly && (
                    <button type="button" onClick={() => setDelTarget(f)} disabled={busy}
                      className="text-slate-400 hover:text-red-500 shrink-0 text-sm" title={t("ลบไฟล์", "Delete file")}>🗑</button>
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
              {busy ? t("กำลังอัป…", "Uploading…") : t(`+ ลากไฟล์มาวาง หรือคลิกเลือก (ไม่เกิน ${Math.round(maxBytes / 1024 / 1024)}MB/ไฟล์)`, `+ Drag files here or click to choose (max ${Math.round(maxBytes / 1024 / 1024)}MB each)`)}
              <input ref={inputRef} type="file" multiple className="hidden"
                onChange={(e) => { if (e.target.files?.length) void addFiles(e.target.files); e.target.value = ""; }} />
            </div>
          )}
          {files.length === 0 && readonly && <p className="text-[12px] text-slate-400 py-2 text-center">{t("ยังไม่มีไฟล์แนบ", "No attachments yet")}</p>}
        </>
      )}

      {delTarget && (
        <ConfirmDialog open title={t("ลบไฟล์แนบ?", "Delete attachment?")} variant="danger" confirmText={t("ลบไฟล์", "Delete file")}
          message={t(`ลบ "${delTarget.file_name}" ออกจากระบบถาวร (ลบไฟล์จริงใน Storage ด้วย) — ยืนยันไหม?`, `Permanently delete "${delTarget.file_name}" (the file in Storage is deleted too) — continue?`)}
          onConfirm={doDelete} onClose={() => setDelTarget(null)} />
      )}
    </div>
  );
}
