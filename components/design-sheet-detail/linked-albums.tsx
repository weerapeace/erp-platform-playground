"use client";
/**
 * 📷 อัลบั้มรูปที่เชื่อมกับใบงาน (สเปก 3-content-captions §11 · แบบ A "ผูกผ่านสินค้า" · เจ้าของเลือก 2026-12-06)
 *   - อัลบั้ม SAMPLE / Contents ที่มีสินค้า (Parent SKU) ตรงกับใบงาน ขึ้นเอง · ใต้รูปบอกสี (SKU ลูก) ที่อัลบั้มเลือกไว้ หรือ "ทั้งรุ่น"
 *   - "+ เชื่อมอัลบั้ม" = เลือกอัลบั้ม SAMPLE → ระบบเติมสินค้าของใบงานให้อัลบั้ม · ✕ = เอาสินค้าของใบงานออกจากอัลบั้ม · ทั้งคู่ย้อนได้ (toast.undo)
 *   - ใบงานยังไม่มีสินค้า → บอกให้ใส่ในกล่อง "สินค้าของงานนี้" ก่อน
 * ใช้ของกลาง: AlbumCover · SampleAlbumPickerModal · useToast · API /api/design-sheet-links
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { AlbumCover } from "@/components/album-cover";
import { SampleAlbumPickerModal } from "@/components/sample-images/album-picker";
import { loadSamples } from "@/components/sample-images/api";
import type { SampleAlbum } from "@/lib/sample-images";
import type { AlbumProducts, LinkedAlbum } from "@/lib/design-sheet-album-links-server";

type LinkRes = { kind: "sample" | "content"; album_name: string; before: AlbumProducts; after: AlbumProducts; changed: boolean };
const albumHref = (a: Pick<LinkedAlbum, "id" | "kind">) => (a.kind === "sample" ? `/tasks/samples?album=${a.id}` : `/master/assets?source=contents&album=${a.id}`);

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch("/api/design-sheet-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!r.ok || !j.data) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  return j.data;
}

export function SheetLinkedAlbums({ sheetId, codes, canEdit }: { sheetId: string; codes: readonly string[]; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [albums, setAlbums] = useState<LinkedAlbum[] | null>(null);
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [pool, setPool] = useState<SampleAlbum[] | null>(null);
  const [busy, setBusy] = useState(false);
  const codeKey = codes.join(",");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/design-sheet-links?sheet=${sheetId}`);
      const j = (await r.json().catch(() => ({}))) as { data?: { codes: string[]; albums: LinkedAlbum[] }; error?: string };
      if (!r.ok || !j.data) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setAlbums(j.data.albums); setSavedCodes(j.data.codes);
    } catch (e) { setErr((e as Error).message); setAlbums([]); }
  }, [sheetId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, codeKey]);

  const openPicker = async () => {
    setPicking(true);
    if (!pool) { try { setPool((await loadSamples(null)).albums); } catch (e) { toast.error((e as Error).message); setPicking(false); } }
  };
  const run = async (albumId: string, op: "link" | "unlink") => {
    setBusy(true);
    try {
      const r = await post<LinkRes>({ sheet_id: sheetId, album_id: albumId, op });
      setPicking(false);
      await load();
      if (!r.changed) { toast.info(op === "link" ? t("อัลบั้มนี้เชื่อมกับใบงานอยู่แล้ว", "Already linked") : t("ไม่มีอะไรต้องเอาออก", "Nothing to remove")); return; }
      toast.undo(op === "link" ? t(`เชื่อม "${r.album_name}" แล้ว (เติมสินค้า ${r.after.parent_sku_codes.join(", ")})`, `Linked "${r.album_name}"`) : t(`เลิกเชื่อม "${r.album_name}" แล้ว`, `Unlinked "${r.album_name}"`),
        async () => { try { await post({ op: "restore", album_id: albumId, before: r.before }); await load(); } catch (e) { toast.error((e as Error).message); } });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const linkedIds = new Set((albums ?? []).map((a) => a.id));
  const noProduct = !savedCodes.length;
  return (
    <div className="rounded-lg border border-slate-200 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Icon value="i:photo" className="text-slate-400" />{t("อัลบั้มรูปที่เชื่อม", "Linked photo albums")}{albums && albums.length > 0 && <span className="text-slate-400">({albums.length})</span>}</div>
        {canEdit && !noProduct && (
          <button type="button" onClick={() => void openPicker()} className="inline-flex h-7 items-center gap-1 rounded-lg border border-violet-200 px-2 text-xs text-violet-700 hover:bg-violet-50"><Icon value="i:plus" size={14} />{t("เชื่อมอัลบั้ม", "Link album")}</button>
        )}
      </div>
      {err && <div className="mt-1 text-xs text-red-600">{err}</div>}
      {albums === null ? <div className="mt-2 h-16 animate-pulse rounded-lg bg-slate-100" />
        : noProduct ? <p className="mt-1 text-xs text-slate-400">{t("ยังไม่มีสินค้า — ใส่ Parent SKU ในกล่อง “สินค้าของงานนี้” แล้วกดบันทึก อัลบั้มที่มีสินค้าเดียวกันจะขึ้นเอง", "No product yet — add a Parent SKU above and save; albums with that product appear here")}</p>
        : !albums.length ? <p className="mt-1 text-xs text-slate-400">{t(`ยังไม่มีอัลบั้มของ ${savedCodes.join(", ")} — กด “เชื่อมอัลบั้ม” หรือเชื่อมสินค้าที่หน้า SAMPLE Images`, `No albums for ${savedCodes.join(", ")} yet`)}</p>
        : (
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {albums.map((a) => (
              <div key={a.id} className="group relative">
                <a href={albumHref(a)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-slate-200 hover:border-violet-300" title={t("เปิดอัลบั้ม", "Open album")}>
                  <AlbumCover keys={a.cover_keys} total={a.photos} />
                </a>
                {canEdit && (
                  <button type="button" disabled={busy} onClick={() => void run(a.id, "unlink")} aria-label={t("เลิกเชื่อม", "Unlink")} title={t("เลิกเชื่อม (เอาสินค้าของใบงานออกจากอัลบั้ม)", "Unlink")}
                    className="absolute right-1 top-1 hidden h-6 w-6 place-items-center rounded-full bg-white/95 text-slate-500 shadow hover:text-red-600 group-hover:grid"><Icon name="cancel" size={12} /></button>
                )}
                <div className="mt-1 truncate text-[11px] font-medium text-slate-700" title={a.name}>
                  <span className={`mr-1 rounded px-1 text-[10px] font-normal ${a.kind === "sample" ? "bg-amber-50 text-amber-700" : "bg-violet-50 text-violet-700"}`}>{a.kind === "sample" ? "SAMPLE" : "Content"}</span>{a.name || t("(ไม่มีชื่อ)", "(no name)")}
                </div>
                <div className="flex flex-wrap gap-0.5">
                  {a.sku_codes.length
                    ? a.sku_codes.map((s) => <span key={s} className="rounded-full bg-slate-100 px-1.5 font-mono text-[10px] text-slate-600">{s}</span>)
                    : <span className="text-[10px] text-slate-400">{a.match_codes.join(", ")} · {t("ทั้งรุ่น", "all colours")}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      {picking && (
        <SampleAlbumPickerModal open onClose={() => setPicking(false)} busy={busy || !pool}
          title={t("เชื่อมอัลบั้ม SAMPLE กับใบงานนี้", "Link a SAMPLE album")}
          description={t(`ระบบจะเติมสินค้า ${savedCodes.join(", ")} ให้อัลบั้มที่เลือก · อัลบั้ม Contents เชื่อมเองเมื่อใส่สินค้าเดียวกัน`, `Adds ${savedCodes.join(", ")} to the album`)}
          albums={(pool ?? []).filter((a) => !linkedIds.has(a.id))} hideEmptyDefault onPick={(a) => void run(a.id, "link")} />
      )}
    </div>
  );
}
