"use client";
/**
 * ส่วน "ไฟล์ Vector" ในหน้าใบสั่งขาย — รายการไฟล์งานที่ผูกใบนี้ + กล่องอัปไฟล์ลูกค้า (ต้นฉบับล็อกใน Drive)
 *   ปุ่ม "เปิดใน Vector Editor": มี 1 ไฟล์ = เปิดตัวแก้ไขเลย · หลายไฟล์ = เปิดคลังที่กรองใบนี้
 *   ไม่มีสิทธิ์ vector.view = ไม่แสดง
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { fmtBytes, VECTOR_KIND_LABEL, type VectorFileRow } from "@/lib/vector-editor/shared";
import { deleteVectorFile, listVectorFiles, restoreVectorFile, vectorThumbUrl } from "@/lib/vector-editor/client";
import { VectorUploadBox } from "./upload-box";

export function VectorFilesSoPanel({ soOrderId, customerId }: { soOrderId: string; customerId?: string | null }) {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const allowed = can("vector.view");
  const canEdit = can("vector.edit");
  const [rows, setRows] = useState<VectorFileRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const load = useCallback(async () => {
    if (!allowed) return;
    try { setRows(await listVectorFiles({ soOrderId })); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [allowed, soOrderId]);
  useEffect(() => { void load(); }, [load]);

  if (!permsReady || !allowed) return null;
  const list = rows ?? [];
  const openHref = list.length === 1 ? `/design/vector/${list[0].id}` : `/design/vector?so=${soOrderId}`;

  const remove = async (r: VectorFileRow) => {
    try {
      await deleteVectorFile(r.id);
      void load();
      toast.undo(`ย้าย "${r.name}" ไปถังขยะแล้ว`, async () => { await restoreVectorFile(r.id); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-3 md:p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-800">
          <Icon value="i:vector-bezier" /> ไฟล์ Vector
        </h3>
        <span className="text-[12px] text-slate-500">{rows ? `${list.length} ไฟล์` : "กำลังโหลด…"}</span>
        <div className="ml-auto flex items-center gap-2">
          {canEdit && (
            <button type="button" onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[12px] hover:bg-slate-50">
              <Icon value="i:upload" /> อัปไฟล์ลูกค้า
            </button>
          )}
          {list.length > 0 && (
            <a href={openHref} className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[12px] font-medium text-white hover:bg-indigo-700">
              <Icon value="i:external-link" /> เปิดใน Vector Editor
            </a>
          )}
        </div>
      </div>
      {err && <p className="text-[12px] text-red-600">โหลดรายการไฟล์ไม่สำเร็จ: {err} <button type="button" className="underline" onClick={() => void load()}>ลองใหม่</button></p>}
      {showUpload && canEdit && (
        <div className="mb-3">
          <VectorUploadBox target={{ kind: "original", soOrderId, customerId: customerId ?? null }} existing={list}
            onUploaded={() => void load()} />
        </div>
      )}
      {rows && list.length === 0 && !showUpload && (
        <p className="text-[12px] text-slate-500">ยังไม่มีไฟล์งานของใบนี้{canEdit ? " — กด \"อัปไฟล์ลูกค้า\" เพื่อเพิ่ม (ต้นฉบับจะถูกล็อกไว้ ไม่ถูกแก้ทับ)" : ""}</p>
      )}
      {list.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {list.map((r) => (
            <li key={r.id} className="group relative overflow-hidden rounded-lg border border-slate-200">
              <a href={`/design/vector/${r.id}`} className="block">
                <div className="flex aspect-[4/3] items-center justify-center bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={vectorThumbUrl(r.id, 320)} alt="" loading="lazy" className="max-h-full max-w-full object-contain"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                </div>
                <div className="p-1.5">
                  <div className="truncate text-[12px] font-medium text-slate-800" title={r.name}>{r.name}</div>
                  <div className="text-[11px] text-slate-500">{VECTOR_KIND_LABEL[r.file_kind]} · {fmtBytes(r.size_bytes)} · {r.version_count} เวอร์ชัน</div>
                </div>
              </a>
              {canEdit && (
                <button type="button" title="ย้ายไปถังขยะ" onClick={() => void remove(r)}
                  className="absolute right-1 top-1 hidden rounded bg-white/90 p-1 text-slate-500 shadow hover:text-red-600 group-hover:block">
                  <Icon value="i:trash" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
