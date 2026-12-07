"use client";
// คลังไฟล์: "มาจากไฟล์ไหน + ชิ้นพี่น้อง" ในหน้ารายละเอียด — PNG ที่ตัวแยกชิ้น (components/vector-splitter) แตกออกมา
//   PNG ชิ้นหนึ่ง → โชว์ไฟล์ต้นฉบับ + ชิ้นอื่นจากไฟล์เดียวกัน · ไฟล์ต้นฉบับ → โชว์ทุกชิ้นที่แยกออกมา
// ผูกด้วย assets.source_asset_id · ไม่มีความเกี่ยวข้อง = ไม่แสดงอะไร
// รอบ 5: ชิ้นที่อัปขึ้น Drive → โชว์ชื่อไฟล์บน Drive + คัดลอกลิงก์/เปิด/ลองใหม่ · ไฟล์ต้นทาง → "ลบทั้งชุด" (ลงถังขยะ + ย้อนกลับได้)
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { withImageWidth } from "@/lib/r2-image";
import type { AssetRow } from "@/app/api/assets/shared";
import { pushPieceDrive } from "@/components/vector-splitter/piece-results";
import { retryOriginal } from "@/components/vector-splitter/original-stash";
import { isImage, TYPE_ICON } from "./asset-shared";

export function SplitFamily({ asset, onOpen, onChanged }: {
  asset: Pick<AssetRow, "id" | "source_asset_id"> & Partial<Pick<AssetRow, "piece_drive">>;
  onOpen?: (id: string) => void;
  /** ลบ/กู้ชิ้นทั้งชุดแล้ว → ให้หน้าคลังโหลดใหม่ */
  onChanged?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [source, setSource] = useState<AssetRow | null>(null);
  const [pieces, setPieces] = useState<AssetRow[]>([]);
  const [total, setTotal] = useState(0);
  const [reload, setReload] = useState(0);
  const [drive, setDrive] = useState(asset.piece_drive ?? null);
  useEffect(() => { setDrive(asset.piece_drive ?? null); }, [asset.id, asset.piece_drive]);
  const [pushing, setPushing] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isOriginal = drive?.kind === "original";
  const retryDrive = async () => {
    setPushing(true);
    if (isOriginal) {
      // ไฟล์ต้นฉบับ: ไบต์อยู่ในเครื่องที่ลากไฟล์ (original-stash) — เครื่องอื่นลองแทนไม่ได้
      const r = await retryOriginal(asset.id);
      setPushing(false);
      if (r.status === "missing") { toast.warning(t("ไฟล์ต้นฉบับอยู่ในเครื่องที่ลากไฟล์ — เปิดคลังบนเครื่องนั้น ระบบลองให้เอง หรือลากไฟล์เดิมเข้าตัวแยกชิ้นอีกครั้ง", "The original lives on the computer it was dropped from — open the library there, or drop the file into the splitter again")); return; }
      setDrive({ kind: "original", status: r.status, url: r.url ?? null, name: r.name ?? null, folder_url: r.folder_url ?? null, error: r.error ?? null });
      if (r.status === "ok") { toast.success(t("อัปไฟล์ต้นฉบับขึ้น Google Drive แล้ว", "Original uploaded to Google Drive")); onChanged?.(); }
      else toast.warning(t("ยังอัปไฟล์ต้นฉบับขึ้น Drive ไม่ได้", "Original still can't upload to Drive") + (r.error ? `: ${r.error}` : ""));
      return;
    }
    const r = await pushPieceDrive(asset.id);
    setPushing(false);
    setDrive({ status: r.status, url: r.url ?? null, name: r.name ?? null, folder_url: r.folder_url ?? null, error: r.error ?? null });
    if (r.status === "ok") toast.success(t("อัปขึ้น Google Drive แล้ว", "Uploaded to Google Drive"));
    else toast.warning(t("ยังอัปขึ้น Drive ไม่ได้ — PNG ยังอยู่ในคลัง ลองใหม่ทีหลังได้", "Drive upload still failing — the PNG stays in the library") + (r.error ? `: ${r.error}` : ""));
  };

  const post = (body: unknown) => apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  });
  const deleteSet = async () => {
    setDeleting(true);
    try {
      const j = await post({ action: "trash_set", source_id: asset.id });
      const ids: string[] = j.data?.ids ?? [];
      const skipped = Number(j.data?.skipped ?? 0);
      setAskDel(false);
      setReload((n) => n + 1);
      onChanged?.();
      const msg = t(`ย้ายชิ้นลงถังขยะแล้ว ${ids.length} ชิ้น`, `Moved ${ids.length} pieces to trash`) + (skipped ? t(` · ข้าม ${skipped} ชิ้นที่ถูกใช้งานอยู่`, ` · skipped ${skipped} in use`) : "");
      if (ids.length) toast.undo(msg, async () => {
        try { await post({ action: "restore", ids }); setReload((n) => n + 1); onChanged?.(); toast.success(t("กู้ชิ้นกลับมาแล้ว", "Pieces restored")); }
        catch (e) { toast.error(t("กู้คืนไม่ได้", "Restore failed"), { details: e }); }
      });
      else toast.warning(msg);
    } catch (e) { toast.error(t("ลบชุดชิ้นไม่ได้", "Could not delete the piece set"), { details: e }); }
    finally { setDeleting(false); }
  };
  useEffect(() => {
    let alive = true;
    const rootId = asset.source_asset_id ?? asset.id;
    (async () => {
      try {
        const [srcRes, kidsRes] = await Promise.all([
          asset.source_asset_id ? apiFetch(`/api/assets?id=${encodeURIComponent(asset.source_asset_id)}&source=all&status=active`).then((r) => r.json()) : Promise.resolve(null),
          apiFetch(`/api/assets?source_asset_id=${encodeURIComponent(rootId)}&source=all&status=active&limit=60`).then((r) => r.json()),
        ]);
        if (!alive) return;
        setSource(((srcRes?.data ?? [])[0] as AssetRow | undefined) ?? null);
        setPieces((kidsRes.data ?? []) as AssetRow[]);
        setTotal(Number(kidsRes.total ?? 0));
      } catch { /* ส่วนเสริม — โหลดไม่ได้ก็ไม่โชว์ */ }
    })();
    return () => { alive = false; };
  }, [asset.id, asset.source_asset_id, reload]);

  if (!asset.source_asset_id && !pieces.length && !isOriginal) return null;
  const Thumb = ({ a, current }: { a: AssetRow; current?: boolean }) => (
    <button type="button" onClick={() => onOpen?.(a.id)} disabled={!onOpen || current} title={a.title}
      className={`w-14 h-14 shrink-0 rounded-lg border overflow-hidden bg-white flex items-center justify-center ${current ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-400"}`}>
      {isImage(a)
        // eslint-disable-next-line @next/next/no-img-element -- รูปย่อจากคลัง
        ? <img src={withImageWidth(a.url, 120) ?? a.url} alt="" className="max-w-full max-h-full object-contain" loading="lazy" />
        : <span className="text-xl">{TYPE_ICON[a.asset_type] ?? "📄"}</span>}
    </button>
  );
  return (
    <div className="mt-3 pt-3 border-t border-slate-100">
      {asset.source_asset_id && (
        <div className="mb-2">
          <p className="text-[12px] font-medium text-slate-600 mb-1">✂️ {t("แยกมาจากไฟล์", "Split from file")}</p>
          {source ? (
            <button type="button" onClick={() => onOpen?.(source.id)} disabled={!onOpen}
              className="w-full flex items-center gap-2 text-left rounded-lg border border-slate-200 px-2 py-1.5 hover:bg-slate-50">
              <Thumb a={source} />
              <span className="min-w-0 flex-1 truncate text-[12px] text-slate-700">{source.title}</span>
            </button>
          ) : <p className="text-[12px] text-slate-400">{t("ไฟล์ต้นฉบับถูกลบหรือย้ายลงถังขยะแล้ว", "The original was deleted or trashed")}</p>}
        </div>
      )}
      {drive && (asset.source_asset_id || isOriginal) && (
        <div className="mb-2 rounded-lg border border-slate-200 px-2 py-1.5 text-[12px]">
          <p className="font-medium text-slate-600 mb-0.5">{isOriginal ? t("ไฟล์ต้นฉบับใน Google Drive", "Original in Google Drive") : "Google Drive"}</p>
          {drive.status === "ok" && drive.url ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="min-w-0 flex-1 truncate text-slate-700" title={drive.name ?? ""}>{drive.name}</span>
              <CopyButton value={drive.url} title={t("คัดลอกลิงก์", "Copy link")} />
              <a href={drive.url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline shrink-0">{t("เปิดใน Drive", "Open in Drive")}</a>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="min-w-0 flex-1 text-amber-700">
                {drive.status === "pending" ? t("รออัปขึ้น Drive", "Waiting to upload") : isOriginal ? t("อัปไฟล์ต้นฉบับขึ้น Drive ไม่สำเร็จ — ลองใหม่ได้จากเครื่องที่ลากไฟล์", "Original upload failed — retry from the computer it was dropped from") : t("อัปขึ้น Drive ไม่สำเร็จ — PNG ยังอยู่ในคลัง", "Drive upload failed — PNG kept in library")}
                {drive.error && <span className="block text-[11px] text-slate-400 truncate" title={drive.error}>{drive.error}</span>}
              </span>
              <button type="button" onClick={() => void retryDrive()} disabled={pushing}
                className="h-7 px-2 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-50 shrink-0">{pushing ? t("กำลังอัป…", "Uploading…") : t("ลองใหม่", "Retry")}</button>
            </div>
          )}
        </div>
      )}
      {pieces.length > 0 && (
        <>
          <p className="text-[12px] font-medium text-slate-600 mb-1">
            {asset.source_asset_id ? t("ชิ้นอื่นจากไฟล์เดียวกัน", "Other pieces from the same file") : t("ชิ้นที่แยกออกมา", "Pieces split from this file")} <span className="font-normal text-slate-400">{total}</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {pieces.map((p) => <Thumb key={p.id} a={p} current={p.id === asset.id} />)}
          </div>
          {total > pieces.length && <p className="text-[11px] text-slate-400 mt-1">{t("แสดง", "Showing")} {pieces.length}/{total}</p>}
          {!asset.source_asset_id && (
            <button type="button" onClick={() => setAskDel(true)}
              className="mt-2 h-8 px-2.5 text-[12px] rounded-md border border-red-200 text-red-600 hover:bg-red-50">
              🗑 {t(`ลบชิ้นทั้งชุด (${total})`, `Delete whole set (${total})`)}</button>
          )}
        </>
      )}
      <ConfirmDialog open={askDel} onClose={() => !deleting && setAskDel(false)} onConfirm={() => void deleteSet()} loading={deleting} variant="danger"
        title={t("ลบชิ้นทั้งชุด?", "Delete the whole piece set?")}
        message={t(`ย้ายชิ้น PNG ${total} ชิ้นที่แยกจากไฟล์นี้ลงถังขยะ · ชิ้นที่ถูกใช้งานอยู่จะข้ามไว้ · ไฟล์ต้นทางและไฟล์บน Google Drive ไม่ถูกแตะ · กดย้อนกลับได้ทันที หรือกู้จากถังขยะทีหลัง`,
          `Move the ${total} PNG pieces split from this file to trash. Pieces in use are skipped. The original and the Drive files are untouched. You can undo right away or restore from trash later.`)}
        confirmText={t("ย้ายลงถังขยะ", "Move to trash")} />

    </div>
  );
}
