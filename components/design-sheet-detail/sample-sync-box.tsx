"use client";
/**
 * 📷 เชื่อมใบงานกับอัลบั้ม SAMPLE Images แบบผูกตรง (ปุ่มแบบ B · เจ้าของเลือก 2026-12-10)
 *   - ปุ่มหัวส่วน "รูปภาพงานออกแบบ": ยังไม่ผูก = "เชื่อม SAMPLE Images" · ผูกแล้ว = "SAMPLE (n)"
 *   - กล่องฝั่งซ้ายของป๊อป (มือถือ = บนสุด): ยังไม่ผูก = กล่องเส้นประชวนเชื่อม · ผูกแล้ว = "รูปจาก SAMPLE" (รูปในอัลบั้ม + ติ๊กว่าอยู่ในใบงานแล้ว)
 *   - ผูกได้หลายอัลบั้ม (ป๊อปเลือกเปิดค้าง เลือกต่อได้) · "เลิกผูก" ถามก่อนว่าจะเก็บรูปที่ซิงค์แล้วไว้ไหม · ทุกอย่างย้อนได้ (toast)
 *   - เปิดใบงาน = ซิงค์รูปใหม่ที่ลงอัลบั้มทีหลังให้เอง · ครั้งแรกที่มีรูปเข้า + สถานะออกแบบ/ทำตัวอย่าง → "รอส่งลูกค้า" (toast มีปุ่มย้อนกลับ)
 *   - เปิดใบงาน = จำว่า "ดูแล้ว" (ป้าย SAMPLE +n บนบอร์ดหาย) — user-prefs design_sample_seen
 * ใช้ของกลาง: SampleAlbumPickerModal · ERPModal · useToast · API /api/design-sheets/sample-links
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { withImageWidth } from "@/lib/r2-image";
import { SampleAlbumPickerModal } from "@/components/sample-images/album-picker";
import { loadSamples } from "@/components/sample-images/api";
import type { SampleAlbum } from "@/lib/sample-images";
import type { SampleLink } from "@/lib/design-sheet-sample-sync";
import { markSampleSeen } from "./sample-seen";

type Photo = { id: string; r2_key: string; file_name: string; in_sheet: boolean };
type Album = { id: string; name: string; brand_id: string | null; photos: Photo[] };
type Data = { album_ids: string[]; first_synced_at: string | null; brand_auto_off: boolean; albums: Album[] };
type Move = { from: string; to: string; to_label: string } | null;
const API = "/api/design-sheets/sample-links";

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!r.ok || !j.data) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  return j.data;
}
const thumb = (key: string, w = 160) => withImageWidth(`/api/r2-image?key=${encodeURIComponent(key)}`, w);

export type SheetSamples = ReturnType<typeof useSheetSamples>;

/** state + คำสั่งของการเชื่อม SAMPLE (ใช้ร่วมกันระหว่างปุ่มหัวส่วน กับกล่องฝั่งซ้าย) */
export function useSheetSamples({ sheetId, brandId, productCodes, canEdit, statusLabel, onAttachmentsChanged, onStatusChanged }: {
  sheetId: string | null; brandId: string | null; canEdit: boolean;
  /** รหัส Parent SKU ของใบงาน → อัลบั้มที่มีสินค้าเดียวกันขึ้นก่อนในป๊อปเลือก */
  productCodes?: readonly string[];
  statusLabel: (key: string) => string;
  /** ไฟล์แนบของใบงานเปลี่ยน (ซิงค์/เอาออก) → รีเฟรชแกลเลอรี */
  onAttachmentsChanged: () => void;
  /** ระบบย้ายสถานะให้ / ย้อนกลับ → อัปเดตสถานะในป๊อป (กันกดบันทึกแล้วสถานะเดิมทับ) */
  onStatusChanged: (status: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pool, setPool] = useState<SampleAlbum[] | null>(null);
  const [unlinkOf, setUnlinkOf] = useState<Album | null>(null);
  const cb = useRef({ onAttachmentsChanged, onStatusChanged, statusLabel });
  cb.current = { onAttachmentsChanged, onStatusChanged, statusLabel };

  const load = useCallback(async () => {
    if (!sheetId) return;
    try {
      const r = await apiFetch(`${API}?sheet=${sheetId}`);
      const j = (await r.json().catch(() => ({}))) as { data?: Data; error?: string };
      if (!r.ok || !j.data) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j.data);
    } catch { setData({ album_ids: [], first_synced_at: null, brand_auto_off: false, albums: [] }); }
  }, [sheetId]);

  /** ระบบย้ายสถานะให้ → toast มีปุ่มย้อนกลับ (ย้อน = PATCH สถานะเดิม ผ่านตัวแก้ใบงานกลาง) */
  const announceMove = useCallback((moved: Move, added: number) => {
    if (!moved || !sheetId) return;
    cb.current.onStatusChanged(moved.to);
    toast.action(t(`รูป SAMPLE เข้าใบงาน ${added} รูป — ระบบย้ายไป "${moved.to_label}" ให้แล้ว`, `${added} SAMPLE photo(s) added — moved to "${moved.to_label}"`), t("ย้อนกลับ", "Undo"), async () => {
      try {
        const r = await apiFetch(`/api/design-sheets/${sheetId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: moved.from }) });
        const j = (await r.json().catch(() => ({}))) as { error?: string | null };
        if (!r.ok || j.error) throw new Error(j.error || "ย้อนสถานะไม่สำเร็จ");
        cb.current.onStatusChanged(moved.from);
        toast.success(t(`ย้อนกลับเป็น "${cb.current.statusLabel(moved.from)}" แล้ว`, `Back to "${cb.current.statusLabel(moved.from)}"`));
      } catch (e) { toast.error((e as Error).message); }
    });
  }, [sheetId, t, toast]);

  // เปิดใบงาน: โหลด → ซิงค์รูปใหม่ (ถ้าผูกอยู่) → จำว่าดูแล้ว
  useEffect(() => {
    if (!sheetId) return;
    let alive = true;
    void (async () => {
      await load();
      try {
        const r = await post<{ added: number; moved: Move }>({ op: "sync", sheet_id: sheetId });
        if (!alive) return;
        if (r.added) { cb.current.onAttachmentsChanged(); await load(); }
        announceMove(r.moved, r.added);
      } catch { /* ซิงค์ไม่ได้ (ไม่มีสิทธิ์) = ข้าม */ }
      markSampleSeen(sheetId);
    })();
    return () => { alive = false; };
  }, [sheetId, load, announceMove]);

  const openPicker = async () => {
    setPicking(true);
    if (!pool) { try { setPool((await loadSamples(null)).albums); } catch (e) { toast.error((e as Error).message); setPicking(false); } }
  };

  const link = async (a: SampleAlbum) => {
    if (!sheetId) return;
    setBusy(true);
    try {
      const r = await post<{ changed: boolean; album_name: string; before: SampleLink; added: number; moved: Move }>({ op: "link", sheet_id: sheetId, album_id: a.id });
      await load();
      if (!r.changed) { toast.info(t("อัลบั้มนี้เชื่อมอยู่แล้ว", "Already linked")); return; }
      if (r.added) cb.current.onAttachmentsChanged();
      markSampleSeen(sheetId);
      const moved = r.moved;
      toast.undo(t(`เชื่อม "${r.album_name}" แล้ว · รูปเข้าใบงาน ${r.added} รูป${moved ? ` · ย้ายไป "${moved.to_label}"` : ""}`, `Linked "${r.album_name}" · ${r.added} photo(s)${moved ? ` · moved to "${moved.to_label}"` : ""}`), async () => {
        try {
          // ย้อน = เลิกผูก + เอารูปที่เพิ่งซิงค์ออก + คืนสถานะเดิม
          await post({ op: "unlink", sheet_id: sheetId, album_id: a.id, remove_photos: true });
          if (moved) {
            await apiFetch(`/api/design-sheets/${sheetId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: moved.from }) });
            cb.current.onStatusChanged(moved.from);
          }
          cb.current.onAttachmentsChanged(); await load();
        } catch (e) { toast.error((e as Error).message); }
      });
      if (moved) cb.current.onStatusChanged(moved.to);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const unlink = async (album: Album, removePhotos: boolean) => {
    if (!sheetId) return;
    setBusy(true);
    try {
      const r = await post<{ changed: boolean; album_name: string; before: SampleLink; removed: number; removed_ids: string[] }>({ op: "unlink", sheet_id: sheetId, album_id: album.id, remove_photos: removePhotos });
      setUnlinkOf(null);
      await load();
      if (r.removed) cb.current.onAttachmentsChanged();
      toast.undo(t(`เลิกผูก "${album.name}" แล้ว${r.removed ? ` · เอารูปออก ${r.removed} รูป` : ""}`, `Unlinked "${album.name}"${r.removed ? ` · removed ${r.removed} photo(s)` : ""}`), async () => {
        try { await post({ op: "restore", sheet_id: sheetId, before: r.before, removed_ids: r.removed_ids }); cb.current.onAttachmentsChanged(); await load(); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const linkedIds = new Set(data?.album_ids ?? []);
  const options = (pool ?? []).filter((a) => !linkedIds.has(a.id));
  const sameBrand = brandId ? options.filter((a) => (a.brand_id ?? a.suggested_brand_id) === brandId) : [];
  const modals = (
    <>
      {picking && (
        <SampleAlbumPickerModal open onClose={() => setPicking(false)} busy={busy || !pool}
          title={t("เชื่อมอัลบั้ม SAMPLE Images กับใบงานนี้", "Link SAMPLE Images albums")}
          description={t("เลือกได้หลายอัลบั้ม (กดทีละอัลบั้ม) · รูปในอัลบั้มเข้าช่องไฟล์แนบเอง และรูปที่ลงทีหลังจะตามเข้ามาเองตอนเปิดใบงาน/บอร์ด", "Pick several albums · photos are added to the attachments, later photos follow automatically")}
          albums={options} initial={sameBrand.length ? sameBrand : undefined} initialLabel={t("แบรนด์ของใบงาน", "This job's brand")}
          priorityCodes={productCodes} hideEmptyDefault onPick={(a) => void link(a)} />
      )}
      {unlinkOf && (
        <ERPModal open onClose={() => setUnlinkOf(null)} size="sm" title={t(`เลิกผูก "${unlinkOf.name}"`, `Unlink "${unlinkOf.name}"`)}
          footer={<div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setUnlinkOf(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={busy} onClick={() => void unlink(unlinkOf, true)} className="h-9 rounded-lg border border-red-200 px-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">{t("เอารูปออกด้วย", "Remove photos too")}</button>
            <button type="button" disabled={busy} onClick={() => void unlink(unlinkOf, false)} className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white hover:bg-blue-700 disabled:opacity-50">{t("เก็บรูปไว้", "Keep photos")}</button>
          </div>}>
          <p className="text-sm text-slate-600">{t(`รูปที่ซิงค์เข้าใบงานแล้ว ${unlinkOf.photos.filter((p) => p.in_sheet).length} รูป จะเก็บไว้ในใบงานไหม? (รูปในอัลบั้ม SAMPLE ไม่หาย · เลิกผูกแล้วรูปใหม่จะไม่ตามเข้ามา)`, `Keep the ${unlinkOf.photos.filter((p) => p.in_sheet).length} synced photo(s) in this job? (The SAMPLE album is untouched)`)}</p>
        </ERPModal>
      )}
    </>
  );
  return { data, busy, canEdit, openPicker, askUnlink: setUnlinkOf, modals };
}

/** ปุ่มหัวส่วน "รูปภาพงานออกแบบ" (ข้างปุ่มแนบไฟล์) */
export function SampleLinkButton({ s }: { s: SheetSamples }) {
  const t = useT();
  if (!s.data || (!s.canEdit && !s.data.album_ids.length)) return null;
  const n = s.data.album_ids.length;
  return (
    <button type="button" onClick={() => { if (s.canEdit) void s.openPicker(); else document.getElementById("ds-sample-box")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }}
      title={n ? t(`ผูกอัลบั้ม SAMPLE อยู่ ${n} อัลบั้ม — กดเพื่อเชื่อมเพิ่ม`, `${n} SAMPLE album(s) linked — click to add more`) : t("เชื่อมอัลบั้ม SAMPLE Images — รูปในอัลบั้มเข้าใบงานเอง", "Link SAMPLE Images albums")}
      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium normal-case tracking-normal ${n ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100" : "border-violet-200 text-violet-700 hover:bg-violet-50"}`}>
      <Icon value="i:photo" size={13} />{n ? `SAMPLE (${n})` : t("เชื่อม SAMPLE Images", "Link SAMPLE Images")}
    </button>
  );
}

/** กล่องฝั่งซ้ายของป๊อป: ชวนเชื่อม (ยังไม่ผูก) / รูปจาก SAMPLE (ผูกแล้ว) */
export function SampleSyncBox({ s }: { s: SheetSamples }) {
  const t = useT();
  if (!s.data) return null;
  if (!s.data.albums.length) {
    if (!s.canEdit) return null;
    return (
      <button type="button" id="ds-sample-box" onClick={() => void s.openPicker()}
        className="flex w-full items-center gap-2 rounded-lg border-2 border-dashed border-violet-200 bg-violet-50/40 px-3 py-2.5 text-left hover:border-violet-300 hover:bg-violet-50">
        <Icon value="i:photo" className="shrink-0 text-violet-400" size={20} />
        <span className="min-w-0">
          <span className="block text-xs font-medium text-violet-800">{t("เชื่อมอัลบั้ม SAMPLE Images", "Link a SAMPLE Images album")}</span>
          <span className="block text-[11px] leading-snug text-slate-500">{t("รูปตัวอย่างที่ถ่ายไว้จะเข้าใบงานนี้เอง · รูปที่ลงทีหลังตามเข้ามาเอง", "Sample photos flow into this job automatically")}</span>
        </span>
      </button>
    );
  }
  const total = s.data.albums.reduce((n, a) => n + a.photos.length, 0);
  const inSheet = s.data.albums.reduce((n, a) => n + a.photos.filter((p) => p.in_sheet).length, 0);
  return (
    <div id="ds-sample-box" className="rounded-lg border border-amber-200 bg-amber-50/40 p-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-800"><Icon value="i:photo" size={13} />{t("รูปจาก SAMPLE", "Photos from SAMPLE")}</span>
        <span className="text-[10px] text-slate-500" title={t("รูปที่อยู่ในใบงานแล้ว / รูปทั้งหมดในอัลบั้มที่ผูก", "In this job / all photos in linked albums")}>
          <Icon value="i:check" size={11} className="text-emerald-600" /> {inSheet}/{total} {t("ซิงค์แล้ว", "synced")}
        </span>
      </div>
      {s.data.brand_auto_off && <p className="mb-1 text-[10px] text-slate-500">{t("แบรนด์นี้ปิด “ขยับสถานะอัตโนมัติ” ไว้ — ซิงค์รูปอย่างเดียว", "Auto status is off for this brand — photos only")}</p>}
      <div className="space-y-2">
        {s.data.albums.map((a) => (
          <div key={a.id}>
            <div className="mb-1 flex items-center gap-1">
              <a href={`/tasks/samples?album=${a.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-700 hover:text-violet-700" title={t("เปิดอัลบั้มในหน้า SAMPLE Images", "Open album")}>{a.name}</a>
              <span className="shrink-0 text-[10px] text-slate-400">{a.photos.length}</span>
              {s.canEdit && <button type="button" disabled={s.busy} onClick={() => s.askUnlink(a)} className="shrink-0 rounded px-1 text-[10px] text-slate-400 hover:bg-red-50 hover:text-red-600">{t("เลิกผูก", "Unlink")}</button>}
            </div>
            {a.photos.length === 0 ? <p className="text-[10px] text-slate-400">{t("อัลบั้มยังไม่มีรูป — ลงรูปแล้วจะเข้าใบงานเอง", "No photos yet")}</p> : (
              <div className="grid grid-cols-5 gap-1 sm:grid-cols-6 lg:grid-cols-5">
                {a.photos.slice(0, 15).map((p) => (
                  <div key={p.id} className="relative aspect-square overflow-hidden rounded border border-slate-200 bg-white" title={p.file_name}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumb(p.r2_key) ?? undefined} alt="" loading="lazy" className="h-full w-full object-cover" />
                    {p.in_sheet && <span className="absolute bottom-0.5 right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-emerald-500 text-white"><Icon value="i:check" size={9} /></span>}
                  </div>
                ))}
                {a.photos.length > 15 && <a href={`/tasks/samples?album=${a.id}`} target="_blank" rel="noopener noreferrer" className="grid aspect-square place-items-center rounded border border-slate-200 bg-white text-[10px] text-slate-500">+{a.photos.length - 15}</a>}
              </div>
            )}
          </div>
        ))}
      </div>
      {s.canEdit && <button type="button" onClick={() => void s.openPicker()} className="mt-1.5 text-[11px] text-violet-700 hover:underline">＋ {t("เชื่อมอัลบั้มเพิ่ม", "Link another album")}</button>}
    </div>
  );
}
