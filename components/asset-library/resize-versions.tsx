"use client";
/**
 * คลังไฟล์: กล่อง "ประวัติไฟล์" ในหน้ารายละเอียด — ต้นฉบับที่ถูกแทนที่/ย่อไซส์ · กดกู้คืนได้ (เจ้าของสั่ง 2026-12-06)
 *   ข้อมูล: GET/POST /api/assets/[id]/versions (lib/asset-file-versions-server) · ไม่มีประวัติ = ไม่แสดงกล่อง
 *   กู้คืน = ไฟล์ปัจจุบันถูกเก็บเป็นเวอร์ชันใหม่ก่อน → กู้แล้วย้อนได้อีก
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { withImageWidth } from "@/lib/r2-image";
import { fmtBytes } from "@/lib/image-library-resize";

type Ver = {
  id: string; changed_at: string; source: string; actor_name: string | null; url: string | null; restored_at: string | null;
  old: { file_name: string | null; size_bytes: number | null; width: number | null; height: number | null };
  new: { size_bytes: number | null } | null;
};

const SOURCE_LABEL: Record<string, [string, string]> = {
  asset_resize: ["ย่อไซส์", "Resized"], asset_replace: ["แทนที่ไฟล์", "Replaced"], asset_restore: ["ก่อนกู้คืน", "Before restore"],
};

export function AssetFileVersions({ assetId, reloadKey, canRestore, actor, onRestored }: {
  assetId: string; reloadKey: number; canRestore: boolean; actor: string | null; onRestored: () => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<Ver[]>([]);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<Ver | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    apiFetch(`/api/assets/${assetId}/versions`).then((r) => r.json()).then((j) => { if (alive) setList(Array.isArray(j?.data) ? j.data : []); }).catch(() => {});
    return () => { alive = false; };
  }, [assetId, reloadKey]);
  if (!list.length) return null;

  const restore = async (v: Ver) => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/assets/${assetId}/versions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version_id: v.id, actor }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("กู้คืนไม่สำเร็จ", "Restore failed"));
      toast.success(t("กู้ไฟล์เวอร์ชันนี้แล้ว · ไฟล์ก่อนหน้าเก็บในประวัติ", "Restored · previous file kept in history"));
      setConfirm(null);
      await onRestored();
      const lj = await apiFetch(`/api/assets/${assetId}/versions`).then((x) => x.json()).catch(() => null);
      if (Array.isArray(lj?.data)) setList(lj.data);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Restore failed")); }
    finally { setBusy(false); }
  };

  return (
    <div className="mt-3 rounded-lg border border-slate-200">
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-1.5 px-3 py-2 text-[12px] text-slate-600 hover:bg-slate-50">
        <Icon value="i:history" /> {t("ประวัติไฟล์", "File history")} <span className="text-slate-400">({list.length})</span>
        <span className="ml-auto text-[10px] text-slate-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {list.map((v) => {
            const lbl = SOURCE_LABEL[v.source] ?? [v.source, v.source];
            return (
              <div key={v.id} className="flex items-center gap-2 px-3 py-2 text-[12px]">
                {v.url && <img src={withImageWidth(v.url, 120) ?? undefined} alt="" className="w-10 h-10 rounded object-cover bg-slate-100 shrink-0" loading="lazy" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-slate-700">{t("ต้นฉบับก่อน", "Before")} {t(lbl[0], lbl[1])} · {fmtBytes(v.old.size_bytes)}{v.old.width && v.old.height ? ` · ${v.old.width}×${v.old.height}` : ""}</p>
                  <p className="text-[11px] text-slate-400">{new Date(v.changed_at).toLocaleString("th-TH")}{v.actor_name ? ` · ${v.actor_name}` : ""}{v.restored_at ? ` · ${t("กู้คืนแล้ว", "restored")}` : ""}</p>
                </div>
                {canRestore && <button type="button" onClick={() => setConfirm(v)} className="h-7 px-2.5 rounded-md border border-slate-200 text-[12px] hover:bg-slate-50 shrink-0">{t("กู้คืน", "Restore")}</button>}
              </div>
            );
          })}
        </div>
      )}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => { if (confirm) void restore(confirm); }} loading={busy}
        title={t("กู้ไฟล์เวอร์ชันนี้?", "Restore this version?")}
        message={t("ไฟล์ปัจจุบันจะถูกเก็บในประวัติก่อน (ย้อนได้) · ลิงก์และทุกที่ที่ใช้รูปนี้จะเห็นไฟล์ที่กู้คืน", "The current file is kept in history first · every place using it will show the restored file")}
        confirmText={t("กู้คืน", "Restore")} />
    </div>
  );
}
