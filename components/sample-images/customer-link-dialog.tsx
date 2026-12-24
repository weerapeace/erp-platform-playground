"use client";
/**
 * CustomerLinkDialog — "ลิงก์ให้ลูกค้า" ของหน้า SAMPLE Images (เจ้าของเลือกแบบ A 2026-12-24)
 *   เลือกอัลบั้ม + ชื่อที่ลูกค้าเห็น + ข้อความทักทาย → ดูแบบลูกค้า → สร้างลิงก์ (ลิงก์สั้น + QR)
 *   ลิงก์เดิม: คัดลอก · QR · แก้ · ยกเลิก (ย้อนกลับได้) · ดูคำตอบลูกค้า (หัวใจ/ขอแก้ · ลบแล้วเอากลับได้)
 * ของกลาง: ERPModal · SampleAlbumPickerModal · AlbumCover · CopyButton · QrCode · ToneChip · toast.undo
 * API /api/sample-gallery/links · คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { AlbumCover } from "@/components/album-cover";
import { CopyButton, copyText } from "@/components/copy-button";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { QrCode } from "@/components/qr-code";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { ToneChip } from "@/components/tone-chip";
import { apiFetch } from "@/lib/api";
import { GALLERY_MAX_ALBUMS, GALLERY_MESSAGE_MAX, GALLERY_TITLE_MAX, replyCounts, type CustomerGallery, type GalleryDetail, type GalleryLinkInfo } from "@/lib/sample-gallery";
import type { SampleAlbum } from "@/lib/sample-images";
import { isGoodGoods } from "@/components/customer-gallery/good-goods-logo";
import { ElephantColors } from "./elephant-colors";
import { SampleAlbumNamesDialog } from "./album-names-dialog";
import { SampleAlbumPickerModal } from "./album-picker";
import { sampleImgUrl } from "./parts";
import { SampleSheetMatchDialog } from "./sheet-match-dialog";
import { SampleSkuMatchDialog, type SkuMatchTarget } from "./sku-match-dialog";

const CustomerGalleryView = dynamic(() => import("@/components/customer-gallery").then((m) => m.CustomerGalleryView), { ssr: false });
const API = "/api/sample-gallery/links", SHOW = 12;
async function call<T>(method: string, body?: Record<string, unknown>, query = ""): Promise<T> {
  const r = await apiFetch(API + query, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
  return j.data as T;
}

type Form = { id: string | null; title: string; message: string; albumIds: string[]; elephants: string[] | null };
export type CustomerLinkTarget = { brandId: string | null; albumIds: string[]; linkId?: string | null };

export function CustomerLinkDialog({ target, onClose, albums, brandName, nameOf, canEdit }: {
  /** null = ปิด · albumIds = อัลบั้มที่ติ๊กไว้ให้ก่อน (มี = เปิดฟอร์มสร้างเลย) · linkId = เปิดจากกระดิ่ง */
  target: CustomerLinkTarget | null;
  onClose: () => void;
  albums: readonly SampleAlbum[];
  brandName: (brandId: string | null) => string | null;
  nameOf: (a: SampleAlbum) => string;
  canEdit: boolean;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [links, setLinks] = useState<GalleryLinkInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ data: CustomerGallery; actions: { open: (card: string) => Promise<GalleryDetail> } } | null>(null);
  const [naming, setNaming] = useState<SkuMatchTarget | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [sheeting, setSheeting] = useState<SkuMatchTarget | null>(null);
  const [matching, setMatching] = useState<SkuMatchTarget | null>(null);

  const brandId = target?.brandId ?? null, linkId = target?.linkId ?? null;
  const name = brandName(brandId);
  // ค่ากลางของแบรนด์ (หมวด ข้อความ ช้าง) อยู่หน้าตั้งค่า · เปิดจากหน้านั้นอยู่แล้ว = ไม่ต้องมีทางไป
  const settingsUrl = brandId && !(typeof window !== "undefined" && window.location.pathname.endsWith("/samples/customer")) ? `/tasks/samples/customer?brand=${brandId}` : null;
  const shared = t("เว้นว่าง = ใช้ข้อความกลางของแบรนด์", "Blank = use the brand's text");
  const blank = useCallback((ids: string[]): Form => ({ id: null, title: "", message: "", albumIds: ids, elephants: null }), []);
  const load = useCallback(async () => {
    setError(null);
    try { setLinks(await call<GalleryLinkInfo[]>("GET", undefined, linkId ? `?id=${linkId}` : brandId ? `?brand=${brandId}` : "")); }
    catch (e) { setLinks([]); setError((e as Error).message); }
  }, [brandId, linkId]);
  useEffect(() => {
    if (!target) return;
    setLinks(null); setTouched(false); setShowAll(false); setOpenId(target.linkId ?? null);
    setForm(canEdit && target.albumIds.length ? blank(target.albumIds) : null);
    void load();
  /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [target]);

  const date = (iso: string) => new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const edit = (d: Partial<Form>) => { setTouched(true); setForm((f) => f && { ...f, ...d }); };
  const payload = (f: Form) => ({ ...(f.id ? { id: f.id } : {}), title: f.title, message: f.message, album_ids: f.albumIds, elephants: f.elephants });

  const save = () => form && run(async () => {
    const made = await call<GalleryLinkInfo>(form.id ? "PATCH" : "POST", payload(form));
    const ok = !form.id && await copyText(made.short_url ?? made.url);
    toast.success(form.id ? t("บันทึกแล้ว ลิงก์เดิมใช้ต่อได้เลย", "Saved. The same link keeps working.") : ok ? t("สร้างลิงก์แล้ว คัดลอกให้แล้ว", "Link created and copied") : t("สร้างลิงก์แล้ว", "Link created"));
    setForm(null); setTouched(false); setOpenId(made.id); await load();
  });
  const revoke = (l: GalleryLinkInfo, on: boolean): Promise<void> => run(async () => {
    await call("PATCH", { id: l.id, revoke: on }); await load();
    if (on) toast.undo(t("ยกเลิกลิงก์แล้ว ลูกค้าเปิดไม่ได้อีก", "Link cancelled. The customer can no longer open it."), () => revoke(l, false), { label: t("ย้อนกลับ", "Undo") });
    else toast.success(t("เปิดใช้ลิงก์อีกครั้งแล้ว", "Link is active again"));
  });
  const removeReply = (id: string, deleted: boolean): Promise<void> => run(async () => {
    await call("PATCH", { reply_id: id, deleted }); await load();
    if (deleted) toast.undo(t("ลบหัวใจชุดนี้แล้ว", "Hearts removed"), () => removeReply(id, false), { label: t("ย้อนกลับ", "Undo") });
  });
  const showPreview = () => form && run(async () => {
    const body = { ...payload(form), preview: true };
    setPreview({ data: await call<CustomerGallery>("POST", body), actions: { open: (card) => call<GalleryDetail>("POST", { ...body, card }) } });
  });

  const picked = form ? form.albumIds.flatMap((id) => albums.find((a) => a.id === id) ?? []) : [];
  const pool = albums.filter((a) => a.brand_id === (picked[0]?.brand_id ?? brandId) && !form?.albumIds.includes(a.id));
  const photoCount = picked.reduce((n, a) => n + (a.deep?.photos ?? 0), 0);
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50 max-sm:h-11";
  const primary = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50 max-sm:h-11";
  const field = "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-400 focus:outline-none";

  return (
    <>
      <ERPModal open={!!target} onClose={onClose} size="lg" storageKey="sample-customer-link" hasUnsavedChanges={!!form && touched}
        title={name ? t(`ลิงก์ให้ลูกค้า · ${name}`, `Customer link · ${name}`) : t("ลิงก์ให้ลูกค้า", "Customer link")}
        description={t("ลูกค้าเปิดดูได้โดยไม่ต้องล็อกอิน เห็นรูป ชื่อรุ่น และสถานะงาน", "No login needed. Customers see photos, model names and sample status.")}
        footer={form ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => { setForm(null); setTouched(false); }}>{t("กลับไปที่รายการลิงก์", "Back to links")}</button>
            <button type="button" className={btn} disabled={busy || !form.albumIds.length} onClick={() => void showPreview()}><Icon value="i:eye" />{t("ดูแบบลูกค้า", "Customer preview")}</button>
            <button type="button" className={primary} disabled={busy || !form.albumIds.length} onClick={() => void save()}>{busy ? t("กำลังบันทึก…", "Saving…") : form.id ? t("บันทึก", "Save") : t("สร้างลิงก์ + คัดลอก", "Create and copy link")}</button>
          </div>
        ) : undefined}>
        {form ? (
          <div className="space-y-4">
            <label className="block text-[13px] text-slate-600">{t("ชื่อที่ลูกค้าเห็น", "Title the customer sees")}
              <input className={field} value={form.title} placeholder={shared} maxLength={GALLERY_TITLE_MAX} onChange={(e) => edit({ title: e.target.value })} /></label>
            <label className="block text-[13px] text-slate-600">{t("ข้อความทักทาย (ไม่บังคับ)", "Greeting (optional)")}
              <textarea className={field} rows={2} placeholder={shared} value={form.message} maxLength={GALLERY_MESSAGE_MAX} onChange={(e) => edit({ message: e.target.value })} /></label>
            {isGoodGoods(brandName(picked[0]?.brand_id ?? brandId)) && <ElephantColors value={form.elephants} onChange={(elephants) => edit({ elephants })} />}
            {settingsUrl && <p className="text-[12px] text-slate-500">{t("ช่องที่เว้นว่างและช้างที่ไม่ได้ปรับ ใช้ค่าจาก", "Blank fields and unchanged elephants use the")} <a href={settingsUrl} className="text-violet-700 underline">{t("หน้าตั้งค่าลูกค้า", "customer page settings")}</a></p>}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-end gap-2">
                <span className="min-w-[180px] flex-1 text-[13px] text-slate-600">{t(`อัลบั้มที่ส่ง ${picked.length} อัลบั้ม · ${photoCount} รูป (รวมอัลบั้มย่อย)`, `${picked.length} albums · ${photoCount} photos (incl. sub-albums)`)}</span>
                {pool.length > 0 && <button type="button" className={btn} onClick={() => { edit({ albumIds: [...form.albumIds, ...pool.map((a) => a.id)].slice(0, GALLERY_MAX_ALBUMS) }); toast.undo(t(`เพิ่มแล้ว ${pool.length} อัลบั้ม`, `${pool.length} albums added`), () => edit({ albumIds: form.albumIds }), { label: t("ย้อนกลับ", "Undo") }); }}><Icon value="i:check" />{t(`เลือกทั้งแบรนด์ (+${pool.length})`, `Whole brand (+${pool.length})`)}</button>}
                <button type="button" className={btn} disabled={form.albumIds.length >= GALLERY_MAX_ALBUMS} onClick={() => setPicking(true)}><Icon value="i:plus" />{t("เพิ่มอัลบั้ม", "Add album")}</button>
              </div>
              {!picked.length ? <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-[13px] text-slate-500">{t("ยังไม่ได้เลือกอัลบั้ม", "No albums selected yet")}</p> : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(showAll ? picked : picked.slice(0, SHOW)).map((a) => (
                    <div key={a.id} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <AlbumCover keys={a.preview_keys} total={a.deep?.photos} />
                      <div className="truncate p-2 text-[12.5px] text-slate-800" title={nameOf(a)}>{nameOf(a)}</div>
                      <button type="button" aria-label={t(`เอา ${nameOf(a)} ออก`, `Remove ${nameOf(a)}`)} onClick={() => edit({ albumIds: form.albumIds.filter((x) => x !== a.id) })}
                        className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-slate-600 shadow hover:text-rose-600"><Icon value="i:x" /></button>
                    </div>
                  ))}
                </div>
              )}
              {picked.length > SHOW && <button type="button" className={`${btn} mt-2`} onClick={() => setShowAll((v) => !v)}>{showAll ? t("ย่อรายการ", "Show less") : t(`ดูอีก ${picked.length - SHOW} อัลบั้ม`, `${picked.length - SHOW} more albums`)}</button>}
              {picked[0]?.brand_id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-[13px] text-slate-600">
                  <span className="min-w-[200px] flex-1">{t("ลูกค้าเห็น 1 อัลบั้มเป็น 1 ชุด ตั้งชื่อรุ่นให้แต่ละชุดได้", "Customers see one card per album. You can name each one.")}</span>
                  <button type="button" className={btn} onClick={() => setNaming({ brandId: picked[0].brand_id!, albumIds: form.albumIds })}><Icon value="i:pencil" />{t("ตั้งชื่อรุ่น", "Name sets")}</button>
                  <button type="button" className={btn} onClick={() => setMatching({ brandId: picked[0].brand_id!, albumIds: form.albumIds })}><Icon value="i:link" />{t("จับคู่รูปกับ SKU", "Match photos to SKUs")}</button>
                  <button type="button" className={btn} onClick={() => setSheeting({ brandId: picked[0].brand_id!, albumIds: form.albumIds })}><Icon value="i:link" />{t("จับคู่ใบงาน", "Match design sheets")}</button>
                </div>
              )}
              <p className="mt-2 text-[12px] text-slate-500">{t("รูปที่เพิ่มเข้าอัลบั้มเหล่านี้ทีหลัง ลูกค้าจะเห็นด้วย", "Photos added to these albums later will show up for the customer too.")}</p>
            </div>
          </div>
        ) : !links ? <LoadingState className="py-10" /> : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {canEdit && !error && <button type="button" className={primary} onClick={() => setForm(blank(target?.albumIds ?? []))}><Icon value="i:plus" />{t("สร้างลิงก์ใหม่", "New link")}</button>}
              {settingsUrl && <a href={settingsUrl} className={btn}><Icon value="i:settings" />{t("ตั้งค่าหน้าลูกค้า", "Customer page settings")}</a>}
            </div>
            {error && <ErrorState title={t("โหลดลิงก์ไม่สำเร็จ", "Could not load links")} hint={error} onRetry={() => void load()} />}
            {!error && !links.length && <p className="py-6 text-center text-[13px] text-slate-500">{t("ยังไม่มีลิงก์ของแบรนด์นี้", "No links for this brand yet")}</p>}
            {links.map((l) => {
              const share = l.short_url ?? l.url, open = openId === l.id;
              return (
                <div key={l.id} className="rounded-xl border border-slate-200 bg-white">
                  <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : l.id)} className="flex w-full flex-wrap items-center gap-2 p-3 text-left">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{l.title ?? t("ใช้ข้อความกลาง", "Uses brand text")}</span>
                    {l.replies.length > 0 && <ToneChip tone="info">{t(`มีหัวใจจาก ${l.replies.length} เครื่อง`, `Hearts from ${l.replies.length} devices`)}</ToneChip>}
                    <ToneChip tone={l.revoked ? "neutral" : "success"}>{l.revoked ? t("ยกเลิกแล้ว", "Cancelled") : t("ใช้ได้", "Active")}</ToneChip>
                    <Icon value={open ? "i:chevron-up" : "i:chevron-down"} />
                    <span className="w-full text-[12px] text-slate-500">{t(`${l.album_ids.length} อัลบั้ม · เปิดดู ${l.view_count} ครั้ง`, `${l.album_ids.length} albums · opened ${l.view_count} times`)}{l.last_viewed_at ? t(` · ล่าสุด ${date(l.last_viewed_at)}`, ` · last ${date(l.last_viewed_at)}`) : ""}{l.created_by_name ? ` · ${l.created_by_name}` : ""}</span>
                  </button>
                  {open && (
                    <div className="space-y-3 border-t border-slate-100 p-3">
                      <div className="flex flex-wrap items-start gap-3">
                        {!l.revoked && <QrCode text={share} size={112} className="border border-slate-200" alt={t("QR ของลิงก์นี้", "QR code for this link")} />}
                        <div className="min-w-0 flex-1 space-y-2">
                          {!l.revoked && <div className="break-all text-[13px] text-slate-700">{share}</div>}
                          <div className="flex flex-wrap gap-2">
                            {!l.revoked && <CopyButton value={share} label={t("คัดลอกลิงก์", "Copy link")} className="!h-9 max-sm:!h-11" />}
                            {!l.revoked && <a href={l.url} target="_blank" rel="noopener noreferrer" className={btn}><Icon value="i:external-link" />{t("เปิดดู", "Open")}</a>}
                            {canEdit && !l.revoked && <button type="button" className={btn} onClick={() => { setTouched(false); setForm({ id: l.id, title: l.title ?? "", message: l.message ?? "", albumIds: l.album_ids, elephants: l.elephants }); }}><Icon value="i:pencil" />{t("แก้ไข", "Edit")}</button>}
                            {l.brand_id && !l.revoked && <button type="button" className={btn} onClick={() => setNaming({ brandId: l.brand_id!, albumIds: l.album_ids })}><Icon value="i:pencil" />{t("ชื่อรุ่น", "Names")}</button>}
                            {l.brand_id && !l.revoked && <button type="button" className={btn} onClick={() => setMatching({ brandId: l.brand_id!, albumIds: l.album_ids })}><Icon value="i:link" />{t("จับคู่ SKU", "Match SKUs")}</button>}
                            {l.brand_id && !l.revoked && <button type="button" className={btn} onClick={() => setSheeting({ brandId: l.brand_id!, albumIds: l.album_ids })}><Icon value="i:link" />{t("ใบงาน + คุยกับลูกค้า", "Sheets + customer talk")}</button>}
                            {canEdit && <button type="button" disabled={busy} className={`${btn} ${l.revoked ? "" : "!text-rose-600"}`} onClick={() => void revoke(l, !l.revoked)}>{l.revoked ? t("เปิดใช้อีกครั้ง", "Re-activate") : t("ยกเลิกลิงก์", "Cancel link")}</button>}
                          </div>
                        </div>
                      </div>
                      {!l.replies.length && <p className="text-[13px] text-slate-500">{t("ลูกค้ายังไม่ได้กดหัวใจ", "No hearts from the customer yet")}</p>}
                      {l.replies.map((r) => { const n = replyCounts(r); return (
                        <div key={r.id} className="rounded-lg bg-slate-50 p-3">
                          <div className="flex flex-wrap items-center gap-2 text-[13px]">
                            <span className="font-medium text-slate-800">{r.customer_name ?? t("ลูกค้า (ไม่ได้ใส่ชื่อ)", "Customer (no name)")}</span>
                            <span className="text-slate-500">{date(r.created_at)} · {t(`ถูกใจ ${n.liked} รูป`, `${n.liked} liked`)}{n.notes > 0 && t(` · ขอแก้ ${n.notes}`, ` · ${n.notes} change requests`)}</span>
                            {canEdit && <button type="button" disabled={busy} onClick={() => void removeReply(r.id, true)} className="ml-auto text-rose-600 hover:underline">{t("ลบ", "Delete")}</button>}
                          </div>
                          {r.note && <p className="mt-1.5 whitespace-pre-line text-[13px] text-slate-700">{r.note}</p>}
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {r.items.map((i) => (
                              <div key={i.photo_id} className="flex gap-2 rounded-lg border border-slate-200 bg-white p-1.5">
                                {i.key ? <img src={sampleImgUrl(i.key, 160)} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded object-cover" /> : <span className="h-14 w-14 shrink-0 rounded bg-slate-100" />}
                                <div className="min-w-0 text-[12.5px]">{i.liked && <span className="text-[#12395b]">♥ {t("ถูกใจ", "Liked")}</span>}{i.note && <p className="whitespace-pre-line text-slate-700">{i.note}</p>}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ); })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ERPModal>
      <SampleAlbumPickerModal open={picking} onClose={() => setPicking(false)} title={t("เพิ่มอัลบั้มในลิงก์", "Add album to link")} albums={pool} labelOf={nameOf} brandName={name} hideEmptyDefault
        onPick={(a) => { edit({ albumIds: [...(form?.albumIds ?? []), a.id] }); setPicking(false); }} />
      <SampleAlbumNamesDialog target={naming} brandName={brandName(naming?.brandId ?? null)} canEdit={canEdit} onClose={() => setNaming(null)} />
      <SampleSkuMatchDialog target={matching} brandName={brandName(matching?.brandId ?? null)} canEdit={canEdit} onClose={() => setMatching(null)} />
      <SampleSheetMatchDialog target={sheeting} brandName={brandName(sheeting?.brandId ?? null)} canEdit={canEdit} onClose={() => setSheeting(null)} />
      {preview && createPortal(
        <div className="fixed inset-0 z-[80] overflow-auto bg-white">
          <CustomerGalleryView data={preview.data} actions={preview.actions} storageKey={null} />
          <button type="button" onClick={() => setPreview(null)} className="fixed bottom-20 right-4 z-10 inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-slate-800 shadow-lg ring-1 ring-slate-300"><Icon value="i:x" />{t("ปิดตัวอย่าง", "Close preview")}</button>
        </div>, document.body)}
    </>
  );
}
