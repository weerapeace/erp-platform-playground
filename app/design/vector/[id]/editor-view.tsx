"use client";
/**
 * ตัวแก้ไข Vector — เซสชัน 0 (โครงหน้า)
 *   กลาง: ผ้าใบ — SVG/PNG/JPG ≤4MB เปิดไฟล์จริง · ชนิดอื่น (PDF/AI/EPS/DXF) แสดงภาพตัวอย่างจาก Drive จนกว่าตัวแปลงไฟล์ในเบราว์เซอร์จะมา
 *   ขวา: ข้อมูลไฟล์ · รายการเวอร์ชัน (ต้นฉบับมีป้ายล็อก) · อัปเวอร์ชันใหม่ · เปิดใน Drive (สิทธิ์ vector.export)
 *   เปิดหน้า = ลง audit "vector.open"
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { BgJobsDock } from "@/components/bg-jobs-dock";
import { ErrorState, LoadingState } from "@/components/state-views";
import { formatDateTime } from "@/lib/date";
import { fmtBytes, VECTOR_INLINE_KINDS, VECTOR_INLINE_MAX_BYTES, VECTOR_KIND_LABEL, vectorKindOf, type VectorFileDetail, type VectorVersionRow } from "@/lib/vector-editor/shared";
import { deleteVectorFile, getVectorFile, restoreVectorFile, vectorRawUrl, vectorThumbUrl } from "@/lib/vector-editor/client";
import { VectorUploadBox } from "@/components/vector-editor/upload-box";
import { VectorEditModal } from "@/components/vector-editor/edit-modal";
import { VectorImage } from "@/components/vector-editor/vector-image";

const KIND_TH: Record<VectorVersionRow["kind"], string> = { original: "ต้นฉบับ", version: "เวอร์ชัน", export: "ส่งออก" };

export function VectorEditorView({ id }: { id: string }) {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canEdit = can("vector.edit");
  const canExport = can("vector.export");
  const [file, setFile] = useState<VectorFileDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [zoom, setZoom] = useState(1);

  const load = useCallback(async (open = false) => {
    try { const d = await getVectorFile(id, open); setFile(d); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { if (permsReady && can("vector.view")) void load(true); }, [load, permsReady, can]);

  // เวอร์ชันที่กำลังดู: ค่าเริ่ม = ล่าสุด (เวอร์ชันใหม่สุด ถ้าไม่มี = ต้นฉบับ)
  const versions = useMemo(() => [...(file?.versions ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), [file]);
  const current = versions.find((v) => v.id === selId) ?? versions.find((v) => v.kind !== "export") ?? versions[0] ?? null;
  const kind = current ? vectorKindOf(current.file_name) : null;
  const inline = !!current && !!kind && VECTOR_INLINE_KINDS.includes(kind) && (current.size_bytes ?? 0) <= VECTOR_INLINE_MAX_BYTES;

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์เปิด Vector Editor" />;
  if (err) return <div className="p-6"><ErrorState title="เปิดไฟล์ไม่สำเร็จ" hint={err} onRetry={() => void load()} /></div>;
  if (!file) return <LoadingState label="กำลังเปิดไฟล์…" />;

  const trash = async () => {
    try {
      await deleteVectorFile(file.id);
      toast.undo(`ย้าย "${file.name}" ไปถังขยะแล้ว`, async () => { await restoreVectorFile(file.id); void load(); });
      void load();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="flex h-[calc(100dvh-56px)] min-h-[520px] flex-col bg-slate-100">
      {/* แถบบน */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <a href={file.so_order_id ? `/design/vector?so=${file.so_order_id}` : "/design/vector"} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
          <Icon value="i:arrow-back-up" /> คลังไฟล์
        </a>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-slate-900">{file.name}</div>
          <div className="truncate text-xs text-slate-500">{[file.order_no, file.customer_name, file.brand_name].filter(Boolean).join(" · ") || "ไม่ผูกออเดอร์"}</div>
        </div>
        {file.deleted_at && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">อยู่ในถังขยะ</span>}
        <div className="flex items-center gap-1 rounded-md border border-slate-200 px-1 text-sm">
          <button type="button" className="px-1.5 py-0.5" onClick={() => setZoom((z) => Math.max(0.1, +(z / 1.25).toFixed(2)))} title="ซูมออก">−</button>
          <button type="button" className="w-12 tabular-nums" onClick={() => setZoom(1)} title="พอดี">{Math.round(zoom * 100)}%</button>
          <button type="button" className="px-1.5 py-0.5" onClick={() => setZoom((z) => Math.min(8, +(z * 1.25).toFixed(2)))} title="ซูมเข้า">＋</button>
        </div>
        {canEdit && !file.deleted_at && (
          <button type="button" onClick={() => setEditOpen(true)} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-50">
            <Icon value="i:pencil" /> แก้ข้อมูล
          </button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* ผ้าใบ */}
        <div className="relative min-h-[320px] flex-1 overflow-auto">
          <div className="flex min-h-full min-w-full items-center justify-center p-6">
            {current ? (
              <div className="bg-white shadow-md" style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}>
                <VectorImage key={current.id} eager alt={current.file_name} className="block max-h-[70vh] max-w-[70vw]"
                  srcs={inline ? [vectorRawUrl(file.id, current.id), vectorThumbUrl(file.id, 1600, current.id)] : [vectorThumbUrl(file.id, 1600, current.id)]}
                  fallback={<div className="p-8 text-sm text-slate-500">ยังไม่มีภาพตัวอย่างจาก Drive — ลองรีเฟรชอีกครู่ หรือเปิดใน Drive</div>} />
              </div>
            ) : (
              <div className="text-sm text-slate-500">ยังไม่มีไฟล์ในงานนี้</div>
            )}
          </div>
          {current && !inline && (
            <div className="absolute bottom-2 left-2 right-2 rounded-md bg-amber-50/95 px-3 py-1.5 text-xs text-amber-800 shadow-sm md:right-auto">
              ไฟล์ {kind ? VECTOR_KIND_LABEL[kind] : ""} แสดงเป็นภาพตัวอย่างจาก Drive — ตัวเปิดไฟล์แบบแก้ได้จะมาในขั้นถัดไป
            </div>
          )}
        </div>

        {/* แผงขวา */}
        <aside className="w-full shrink-0 space-y-4 overflow-y-auto border-t border-slate-200 bg-white p-3 md:w-80 md:border-l md:border-t-0">
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">ข้อมูลไฟล์</h3>
            <dl className="grid grid-cols-[88px_1fr] gap-x-2 gap-y-1 text-sm">
              <dt className="text-slate-500">ชนิด</dt><dd>{VECTOR_KIND_LABEL[file.file_kind]}</dd>
              <dt className="text-slate-500">ใบสั่งขาย</dt><dd>{file.order_no ?? "—"}</dd>
              <dt className="text-slate-500">ลูกค้า</dt><dd>{file.customer_name ?? "—"}</dd>
              <dt className="text-slate-500">แบรนด์</dt><dd>{file.brand_name ?? "—"}</dd>
              <dt className="text-slate-500">Design sheet</dt><dd>{file.design_sheet_code ? `${file.design_sheet_code} · ${file.design_sheet_name ?? ""}` : "—"}</dd>
              <dt className="text-slate-500">SKU</dt><dd>{file.sku_code ?? "—"}</dd>
              <dt className="text-slate-500">แท็ก</dt>
              <dd className="flex flex-wrap gap-1">{file.tags?.length ? file.tags.map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 text-xs">{t}</span>) : "—"}</dd>
              {file.note && <><dt className="text-slate-500">โน้ต</dt><dd className="whitespace-pre-wrap">{file.note}</dd></>}
            </dl>
          </section>

          <section>
            <div className="mb-1 flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">เวอร์ชัน ({versions.length})</h3>
              {canExport && file.drive_folder_url && (
                <a href={file.drive_folder_url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline">
                  <Icon value="i:folder" /> โฟลเดอร์ Drive
                </a>
              )}
            </div>
            <ul className="space-y-1">
              {versions.map((v) => (
                <li key={v.id}>
                  <button type="button" onClick={() => setSelId(v.id)}
                    className={`w-full rounded-md border px-2 py-1.5 text-left text-sm ${current?.id === v.id ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium">{KIND_TH[v.kind]}{v.kind !== "original" ? ` ${v.version_no}` : ""}</span>
                      {v.locked && <span className="rounded bg-slate-800 px-1 text-[10px] text-white" title="ล็อกใน Drive — แก้ทับไม่ได้">ล็อก</span>}
                      <span className="ml-auto text-xs text-slate-500">{fmtBytes(v.size_bytes)}</span>
                    </div>
                    <div className="truncate text-xs text-slate-500">{formatDateTime(v.created_at)}{v.created_by_name ? ` · ${v.created_by_name}` : ""}</div>
                  </button>
                  {canExport && v.drive_url && current?.id === v.id && (
                    <a href={v.drive_url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 px-2 text-xs text-indigo-600 hover:underline">
                      <Icon value="i:external-link" /> เปิดไฟล์นี้ใน Drive
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {canEdit && !file.deleted_at && (
            <section>
              <button type="button" onClick={() => setShowUpload((s) => !s)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-50">
                <Icon value="i:upload" /> อัปเวอร์ชันใหม่
              </button>
              {showUpload && (
                <div className="mt-2">
                  <VectorUploadBox target={{ kind: "version", fileId: file.id }} multiple={false}
                    hint="ไฟล์เดียว · ต้นฉบับเดิมยังอยู่ครบ"
                    onUploaded={() => { setShowUpload(false); setSelId(null); void load(); toast.success("เพิ่มเวอร์ชันใหม่แล้ว"); }} />
                </div>
              )}
            </section>
          )}

          {canEdit && !file.deleted_at && (
            <section className="border-t border-slate-100 pt-3">
              <button type="button" onClick={() => void trash()} className="inline-flex items-center gap-1 text-sm text-red-600 hover:underline">
                <Icon value="i:trash" /> ย้ายไปถังขยะ
              </button>
            </section>
          )}
          {file.deleted_at && canEdit && (
            <button type="button" onClick={() => void restoreVectorFile(file.id).then(() => load()).catch((e) => toast.error((e as Error).message))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm">
              <Icon value="i:arrow-back-up" /> กู้คืนจากถังขยะ
            </button>
          )}
        </aside>
      </div>

      <VectorEditModal row={file} open={editOpen} onClose={() => setEditOpen(false)} onSaved={() => void load()} />
      <BgJobsDock />
    </div>
  );
}
