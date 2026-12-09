"use client";
/**
 * /design/vector/trash — ถังขยะ Vector Editor
 *   ไฟล์ที่ลบอยู่ที่นี่ 30 วัน แล้วระบบล้างให้เอง (ไฟล์ใน Drive ย้ายไปถังขยะ Drive)
 *   กู้คืน = vector.edit · ลบถาวรตอนนี้ = vector.manage + พิมพ์ชื่อไฟล์ยืนยัน (ConfirmDialog requireTyped)
 */
import { useCallback, useEffect, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { formatDateTime } from "@/lib/date";
import { fmtBytes, trashDaysLeft, VECTOR_KIND_LABEL, VECTOR_TRASH_DAYS, type VectorFileRow } from "@/lib/vector-editor/shared";
import { deleteVectorFile, listVectorFiles, purgeVectorFile, restoreVectorFile } from "@/lib/vector-editor/client";
import { VectorImage, thumbSrcs } from "@/components/vector-editor/vector-image";
import { VectorPageLayout } from "@/components/vector-editor/vector-nav";

function VectorTrashView() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canRestore = can("vector.edit");
  const canPurge = can("vector.manage");
  const [rows, setRows] = useState<VectorFileRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [purgeRow, setPurgeRow] = useState<VectorFileRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try { setRows(await listVectorFiles({ trash: true })); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { if (permsReady && can("vector.view")) void load(); }, [load, permsReady, can]);

  const restore = async (r: VectorFileRow) => {
    try {
      await restoreVectorFile(r.id);
      setRows((xs) => (xs ?? []).filter((x) => x.id !== r.id));
      toast.undo(`กู้คืน "${r.name}" แล้ว`, async () => { await deleteVectorFile(r.id); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  const purge = async () => {
    if (!purgeRow) return;
    setBusy(true);
    try {
      const res = await purgeVectorFile(purgeRow.id, purgeRow.name);
      setRows((xs) => (xs ?? []).filter((x) => x.id !== purgeRow.id));
      toast.success(res.drive_failed ? `ลบรายการแล้ว แต่ย้ายไฟล์ใน Drive ไม่สำเร็จ ${res.drive_failed} ไฟล์` : `ลบ "${purgeRow.name}" ถาวรแล้ว`);
      setPurgeRow(null);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูถังขยะ Vector" />;

  return (
    <div className="mx-auto max-w-5xl p-3 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <a href="/design/vector" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"><Icon value="i:arrow-back-up" /> คลังไฟล์</a>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><Icon value="i:trash" /> ถังขยะ Vector Editor</h1>
        <p className="w-full text-sm text-slate-500">ไฟล์ที่ลบจะอยู่ที่นี่ {VECTOR_TRASH_DAYS} วัน แล้วระบบล้างให้เอง (ไฟล์ใน Google Drive ย้ายไปถังขยะ Drive)</p>
      </div>
      {err && <ErrorState title="โหลดถังขยะไม่สำเร็จ" hint={err} onRetry={() => void load()} />}
      {!err && !rows && <LoadingState />}
      {rows && rows.length === 0 && <EmptyState title="ถังขยะว่าง" hint="ไม่มีไฟล์ที่ถูกลบ" />}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {rows.map((r) => {
            const left = trashDaysLeft(r.deleted_at);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="flex h-12 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-slate-50">
                  <VectorImage srcs={thumbSrcs(r, 160)} className="max-h-full max-w-full object-contain" fallback={<span className="text-[10px] text-slate-400">ไม่มีภาพ</span>} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-800">{r.name}</div>
                  <div className="text-xs text-slate-500">
                    {VECTOR_KIND_LABEL[r.file_kind]} · {fmtBytes(r.size_bytes)}{r.order_no ? ` · ${r.order_no}` : ""}{r.customer_name ? ` · ${r.customer_name}` : ""}
                  </div>
                  <div className="text-xs text-slate-500">ลบเมื่อ {formatDateTime(r.deleted_at)}{r.deleted_by_name ? ` โดย ${r.deleted_by_name}` : ""}</div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs ${left <= 3 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                  {left > 0 ? `ลบถาวรใน ${left} วัน` : "รอล้างรอบถัดไป"}
                </span>
                <div className="flex gap-2">
                  {canRestore && (
                    <button type="button" onClick={() => void restore(r)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-50">
                      <Icon value="i:arrow-back-up" /> กู้คืน
                    </button>
                  )}
                  {canPurge && (
                    <button type="button" onClick={() => setPurgeRow(r)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-sm text-red-700 hover:bg-red-50">
                      <Icon value="i:trash" /> ลบถาวรตอนนี้
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={!!purgeRow}
        onClose={() => !busy && setPurgeRow(null)}
        onConfirm={() => void purge()}
        title="ลบถาวร — ย้อนกลับไม่ได้"
        message={purgeRow ? <>ไฟล์ <b>{purgeRow.name}</b> และทุกเวอร์ชันจะถูกลบจากระบบ และไฟล์ใน Google Drive จะย้ายไปถังขยะ Drive<br />พิมพ์ชื่อไฟล์ให้ตรงเพื่อยืนยัน</> : ""}
        confirmText="ลบถาวร"
        variant="danger"
        loading={busy}
        requireTyped={purgeRow?.name}
      />
    </div>
  );
}

export default function VectorTrashPage() {
  return (
    <PlaygroundShell>
      <VectorPageLayout active="trash">
        <VectorTrashView />
      </VectorPageLayout>
    </PlaygroundShell>
  );
}
