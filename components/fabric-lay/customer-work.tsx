"use client";
/**
 * ✂️ แท็บลิงก์ลูกค้า — ส่วนเสริม (เจ้าของเลือก 2026-12-11)
 *   CustomerWorkModal = ดูงานของลูกค้า 1 ลิงก์ (แผน · ผ้า · รูป AI) — ลิงก์หมดอายุ/ปิดแล้วก็ดูได้
 *     ผ้า: ยกผ้าของร้านให้ลูกค้า (ลูกค้าแก้/ลบได้) ย้อนกลับได้ · ผ้าที่แชร์ (ดูอย่างเดียว) เอาออกได้
 *   TourEditorModal  = แก้หน้า "วิธีใช้" ที่ลูกค้าเห็น (ข้อความไทย/อังกฤษ · รูปประกอบ · เพิ่ม/ลบ/เรียงหน้า · กลับค่าเริ่ม)
 *   GateFabricsModal = เลือกผ้าที่สุ่มโชว์หน้าใส่รหัส (ไม่เลือก = สุ่มจากผ้าของร้านทุกผืน)
 *   API /api/fabric-lay/customer-links/[id]/work · /customer-links/tour · /customer-links/gate
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { MAX_TOUR_PAGES, type TourPage } from "@/lib/fabric-lay-customer";
import { API, api, imgUrl, planHref, sizeText, thaiDate, uploadImage, type FabricRow } from "./shared";

const BASE = `${API}/customer-links`;
type WorkPlan = { id: string; code: string; name: string; is_active: boolean; cut_done_at: string | null; updated_at: string; bags: number; fabric: { id: string; name: string; image_key: string | null } | null; star: string | null };
type Work = {
  link: { id: string; label: string; label_en: string | null; fabric_ids: string[]; expires_at: string; is_active: boolean };
  plans: WorkPlan[]; fabrics: FabricRow[]; shared: FabricRow[];
  ai: { plan_id: string; plan_name: string; bag: string; image: string; star: boolean; at: string | null }[];
};

function Thumb({ k, className = "" }: { k: string | null | undefined; className?: string }) {
  const src = imgUrl(k, 400);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" loading="lazy" className={`bg-slate-100 object-cover ${className}`} />
    : <span className={`flex items-center justify-center bg-slate-100 text-slate-300 ${className}`}><Icon value="i:photo" /></span>;
}

export function CustomerWorkModal({ linkId, shopFabrics, canEdit, onClose, onChanged }: {
  linkId: string | null; shopFabrics: FabricRow[]; canEdit: boolean; onClose: () => void; onChanged: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<"plans" | "fabrics" | "ai">("plans");
  const [w, setW] = useState<Work | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [give, setGive] = useState("");
  const load = useCallback(async () => {
    if (!linkId) return;
    setErr(null);
    try { setW(await api<Work>(`${BASE}/${linkId}/work`)); } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [linkId, t]);
  useEffect(() => { setW(null); setTab("plans"); setGive(""); void load(); }, [load]);

  const move = async (action: "give" | "take", f: { id: string; name: string }, undo = true) => {
    try {
      await api(`${BASE}/${linkId}/work`, { json: { action, fabric_id: f.id } });
      await load(); onChanged();
      const msg = action === "give" ? t(`ยก “${f.name}” ให้ลูกค้าแล้ว`, `Gave “${f.name}” to the customer`) : t(`เอา “${f.name}” คืนเป็นผ้าของร้านแล้ว`, `Took “${f.name}” back`);
      if (undo) toast.undo(msg, () => void move(action === "give" ? "take" : "give", f, false)); else toast.success(msg);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
  };
  const unshare = async (f: FabricRow) => {
    if (!w) return;
    const before = w.link.fabric_ids;
    const put = async (ids: string[]) => { await api(`${BASE}/${w.link.id}`, { method: "PATCH", json: { fabric_ids: ids } }); await load(); onChanged(); };
    try {
      await put(before.filter((x) => x !== f.id));
      toast.undo(t(`เลิกแชร์ “${f.name}” แล้ว`, `Stopped sharing “${f.name}”`), async () => { try { await put(before); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); } });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
  };

  const free = shopFabrics.filter((f) => !f.customer_link_id && f.is_active !== false);
  const tabs = [
    { k: "plans" as const, th: "แผน", en: "Plans", n: w?.plans.length ?? 0 },
    { k: "fabrics" as const, th: "ผ้า", en: "Fabrics", n: (w?.fabrics.length ?? 0) + (w?.shared.length ?? 0) },
    { k: "ai" as const, th: "รูป AI", en: "AI images", n: w?.ai.length ?? 0 },
  ];
  const title = w ? t(`งานของ ${w.link.label}`, `Work of ${w.link.label_en || w.link.label}`) : t("งานของลูกค้า", "Customer work");
  return (
    <ERPModal open={!!linkId} onClose={onClose} size="xl" defaultExpanded={false} title={title}
      description={w ? `${t("ลิงก์ใช้ได้ถึง", "Link valid until")} ${thaiDate(w.link.expires_at)}${!w.link.is_active ? ` · ${t("ปิดลิงก์แล้ว", "closed")}` : Date.parse(w.link.expires_at) <= Date.now() ? ` · ${t("หมดอายุ — ยังดูงานได้ครบ", "expired — work still here")}` : ""}` : undefined}>
      {err ? <ErrorState title={err} onRetry={() => void load()} /> : !w ? <LoadingState /> : (
        <div className="space-y-3 text-sm">
          <div className="flex gap-1 border-b border-slate-200">
            {tabs.map((x) => (
              <button key={x.k} type="button" onClick={() => setTab(x.k)} className={`-mb-px border-b-2 px-3 py-2 ${tab === x.k ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{t(x.th, x.en)} ({x.n})</button>
            ))}
          </div>
          {tab === "plans" && (w.plans.length === 0 ? <EmptyState title={t("ลูกค้ายังไม่ได้สร้างแผน", "No plans yet")} /> : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {w.plans.map((p) => (
                <div key={p.id} className="flex items-center gap-3 p-2">
                  <Thumb k={p.star ?? p.fabric?.image_key} className="h-12 w-12 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">{p.name} <span className="text-xs font-normal text-slate-400">{p.code}</span></div>
                    <div className="truncate text-xs text-slate-500">
                      {p.fabric?.name ?? "—"} · {t(`กระเป๋า ${p.bags} ใบ`, `${p.bags} bags`)} · {t("แก้ล่าสุด", "updated")} {thaiDate(p.updated_at)}
                      {p.star && <> · <Icon value="i:star" size={11} /> {t("มีรูปที่ชอบ", "has a starred image")}</>}
                      {!p.is_active && <span className="text-red-600"> · {t("ลูกค้าลบแล้ว", "deleted by customer")}</span>}
                    </div>
                  </div>
                  <Link href={planHref(p.id)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs hover:bg-slate-50">{t("เปิดแผน", "Open plan")} <Icon value="i:arrow-right" size={12} /></Link>
                </div>
              ))}
            </div>
          ))}
          {tab === "fabrics" && (
            <div className="space-y-3">
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                  <span className="text-xs text-slate-600">{t("ยกผ้าของร้านให้ลูกค้า (ลูกค้าแก้/ลบได้เหมือนของตัวเอง)", "Give a shop fabric (the customer can edit/delete it)")}</span>
                  <select value={give} onChange={(e) => setGive(e.target.value)} className="h-8 min-w-[12rem] flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs">
                    <option value="">{t("— เลือกผ้า —", "— choose fabric —")}</option>
                    {free.map((f) => <option key={f.id} value={f.id}>{f.code} · {f.name}</option>)}
                  </select>
                  <button type="button" disabled={!give} onClick={() => { const f = free.find((x) => x.id === give); if (f) { setGive(""); void move("give", f); } }} className="h-8 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40">{t("ยกให้", "Give")}</button>
                </div>
              )}
              {w.shared.length > 0 && <FabricGrid title={t("ผ้าของร้านที่แชร์ให้ (ลูกค้าแก้ไม่ได้)", "Shared shop fabrics (read-only for customer)")} rows={w.shared}
                action={canEdit ? { label: t("เลิกแชร์", "Unshare"), run: (f) => void unshare(f) } : undefined} />}
              {w.fabrics.length === 0 && w.shared.length === 0 ? <EmptyState title={t("ลูกค้ายังไม่มีผ้า", "No fabrics yet")} />
                : w.fabrics.length > 0 && <FabricGrid title={t("ผ้าของลูกค้า", "Customer's fabrics")} rows={w.fabrics}
                    action={canEdit ? { label: t("เอาคืนเป็นผ้าร้าน", "Take back"), run: (f) => void move("take", f) } : undefined} />}
            </div>
          )}
          {tab === "ai" && (w.ai.length === 0 ? <EmptyState title={t("ยังไม่มีรูป AI", "No AI images yet")} /> : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {w.ai.map((a, i) => (
                <a key={i} href={imgUrl(a.image) ?? "#"} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border border-slate-200 bg-white hover:border-indigo-300">
                  <Thumb k={a.image} className="aspect-square w-full" />
                  <div className="p-1.5 text-[11px] text-slate-600"><div className="truncate">{a.star && <Icon value="i:star" size={11} className="text-amber-500" />} {a.plan_name} · {a.bag}</div>{a.at && <div className="text-slate-400">{thaiDate(a.at)}</div>}</div>
                </a>
              ))}
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}

function FabricGrid({ title, rows, action }: { title: string; rows: FabricRow[]; action?: { label: string; run: (f: FabricRow) => void } }) {
  const t = useT();
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-500">{title}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((f) => (
          <div key={f.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <Thumb k={f.image_key} className="aspect-square w-full" />
            <div className="space-y-0.5 p-1.5">
              <div className="truncate text-xs font-medium text-slate-900">{f.name}</div>
              <div className="text-[11px] text-slate-500">{sizeText(f.width_cm, f.height_cm)}{f.is_active === false ? ` · ${t("ลบแล้ว", "deleted")}` : ""}</div>
              {action && <button type="button" onClick={() => action.run(f)} className="mt-1 h-7 w-full rounded-md border border-slate-200 text-[11px] text-slate-700 hover:bg-slate-50">{action.label}</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** เลือกผ้าของร้านที่ให้ลูกค้าใช้ (ในป๊อปลิงก์) */
export function SharedFabricPicker({ fabrics, picked, onChange, label }: { fabrics: FabricRow[]; picked: string[]; onChange: (ids: string[]) => void; /** ข้อความหัวแทนค่าเริ่ม */ label?: string }) {
  const t = useT();
  const [q, setQ] = useState("");
  const shop = fabrics.filter((f) => !f.customer_link_id && f.is_active !== false);
  const shown = shop.filter((f) => !q.trim() || `${f.code} ${f.name}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-500">{label ?? t(`ผ้าของร้านที่ให้ลูกค้าใช้ (${picked.length}) — ลูกค้าใช้วางแผนได้ แก้/ลบไม่ได้`, `Shop fabrics the customer can use (${picked.length}) — read-only for them`)}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นผ้า", "Search")} className="h-7 w-40 rounded-md border border-slate-200 px-2 text-xs" /></div>
      <div className="mt-1 grid max-h-56 grid-cols-3 gap-1.5 overflow-auto rounded-lg border border-slate-200 p-1.5 sm:grid-cols-5">
        {shown.length === 0 && <div className="col-span-full p-2 text-xs text-slate-400">{t("ไม่พบผ้าในอัลบั้มของร้าน", "No shop fabrics")}</div>}
        {shown.map((f) => {
          const on = picked.includes(f.id);
          return (
            <button key={f.id} type="button" onClick={() => onChange(on ? picked.filter((x) => x !== f.id) : [...picked, f.id])}
              className={`relative overflow-hidden rounded-md border text-left ${on ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200 hover:border-slate-300"}`}>
              <Thumb k={f.image_key} className="aspect-square w-full" />
              <span className="block truncate px-1 py-0.5 text-[11px] text-slate-700">{f.name}</span>
              {on && <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white"><Icon value="i:check" size={12} /></span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** แก้หน้า "วิธีใช้" ที่ลูกค้าเห็น (ใช้ทุกลิงก์) */
export function TourEditorModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [pages, setPages] = useState<TourPage[] | null>(null);
  const [custom, setCustom] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setPages(null); setDirty(false); setErr(null);
    api<{ pages: TourPage[]; custom: boolean }>(`${BASE}/tour`).then((r) => { setPages(r.pages); setCustom(r.custom); }, (e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")));
  }, [open, t]);
  const set = (i: number, patch: Partial<TourPage>) => { setPages((c) => c?.map((p, k) => (k === i ? { ...p, ...patch } : p)) ?? c); setDirty(true); };
  const swap = (i: number, j: number) => { setPages((c) => { if (!c || j < 0 || j >= c.length) return c; const n = [...c]; [n[i], n[j]] = [n[j], n[i]]; return n; }); setDirty(true); };
  const remove = (i: number) => {
    const before = pages; if (!before || before.length <= 1) return;
    setPages(before.filter((_, k) => k !== i)); setDirty(true);
    toast.undo(t(`ลบหน้า ${i + 1} แล้ว (ยังไม่บันทึก)`, `Removed page ${i + 1} (not saved yet)`), () => setPages(before));
  };
  const add = () => { setPages((c) => [...(c ?? []), { id: `p${Date.now().toString(36)}`, th: t("หน้าใหม่", "New page"), en: "", bth: "", ben: "", need: "", image: null }]); setDirty(true); };
  const upload = async (i: number, file: File) => {
    setBusy(`img${i}`);
    try { set(i, { image: await uploadImage(file, file.name || "tour.jpg") }); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("อัปรูปไม่สำเร็จ", "Upload failed")); }
    setBusy(null);
  };
  const save = async () => {
    if (!pages) return;
    if (pages.some((p) => !p.th.trim())) { toast.warning(t("ทุกหน้าต้องมีหัวข้อภาษาไทย", "Every page needs a Thai title")); return; }
    setBusy("save");
    try { const r = await api<{ pages: TourPage[] }>(`${BASE}/tour`, { method: "PUT", json: { pages } }); setPages(r.pages); setCustom(true); setDirty(false); toast.success(t("บันทึกแล้ว — ลูกค้าเห็นทันที", "Saved — customers see it now")); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    setBusy(null);
  };
  const reset = async () => {
    setBusy("reset");
    try { const r = await api<{ pages: TourPage[] }>(`${BASE}/tour`, { method: "DELETE" }); setPages(r.pages); setCustom(false); setDirty(false); toast.success(t("กลับเป็นค่าเริ่มแล้ว", "Reset to default")); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ไม่สำเร็จ", "Failed")); }
    setBusy(null);
  };
  return (
    <ERPModal open={open} onClose={onClose} size="xl" defaultExpanded={false} hasUnsavedChanges={dirty} loading={busy === "save"}
      title={t("หน้าวิธีใช้ของลูกค้า", "Customer how-to pages")}
      description={t("ลูกค้าทุกลิงก์เห็นชุดนี้ · ช่องรูปที่ยังว่างบอกว่าควรทำรูปอะไร · แนะนำรูปแนวนอน 1600×1000", "Every customer link sees these · empty picture boxes say which picture to make · landscape 1600×1000 recommended")}
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        {custom ? <button type="button" onClick={() => void reset()} disabled={!!busy} className="h-9 rounded-lg px-3 text-xs text-slate-500 hover:bg-slate-100">{t("กลับค่าเริ่ม", "Reset to default")}</button> : <span />}
        <span className="flex gap-2">
          <button type="button" onClick={add} disabled={!pages || pages.length >= MAX_TOUR_PAGES} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50 disabled:opacity-40"><Icon name="add" /> {t("เพิ่มหน้า", "Add page")}</button>
          <button type="button" onClick={() => void save()} disabled={!!busy || !dirty} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
        </span>
      </div>}>
      {err ? <ErrorState title={err} /> : !pages ? <LoadingState /> : (
        <div className="space-y-3 text-sm">
          {pages.map((p, i) => (
            <div key={p.id} className="grid gap-3 rounded-xl border border-slate-200 p-3 md:grid-cols-[220px_1fr]">
              <div>
                <label className={`flex aspect-[16/10] cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-lg text-center ${p.image ? "bg-slate-100" : "border-2 border-dashed border-slate-300 bg-slate-50 px-2 text-slate-500 hover:border-indigo-300"}`}>
                  {p.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={imgUrl(p.image, 600) ?? ""} alt="" className="h-full w-full object-contain" />
                    : <><Icon value="i:upload" size={20} /><span className="text-xs font-medium">{busy === `img${i}` ? t("กำลังอัป…", "Uploading…") : t("อัปรูป", "Upload picture")}</span>{p.need && <span className="text-[11px]">{t("ต้องใช้:", "Needs:")} {p.need}</span>}</>}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(i, f); }} />
                </label>
                {p.image && <div className="mt-1 flex gap-1">
                  <label className="h-7 flex-1 cursor-pointer rounded-md border border-slate-200 text-center text-[11px] leading-7 hover:bg-slate-50">{t("เปลี่ยนรูป", "Replace")}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(i, f); }} /></label>
                  <button type="button" onClick={() => set(i, { image: null })} className="h-7 rounded-md border border-slate-200 px-2 text-[11px] text-slate-500 hover:bg-red-50 hover:text-red-600">{t("เอารูปออก", "Remove")}</button>
                </div>}
                <input value={p.need} onChange={(e) => set(i, { need: e.target.value })} placeholder={t("โน้ต: ต้องทำรูปอะไร (ลูกค้าไม่เห็น)", "Note: which picture (hidden)")} className="mt-1 h-7 w-full rounded-md border border-slate-200 px-2 text-[11px]" />
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-1">
                  <span className="mr-auto text-xs font-medium text-slate-500">{t(`หน้า ${i + 1}`, `Page ${i + 1}`)}</span>
                  <button type="button" onClick={() => swap(i, i - 1)} disabled={i === 0} aria-label={t("เลื่อนขึ้น", "Move up")} className="h-7 w-7 rounded-md border border-slate-200 disabled:opacity-30"><Icon value="i:arrow-up" size={12} /></button>
                  <button type="button" onClick={() => swap(i, i + 1)} disabled={i === pages.length - 1} aria-label={t("เลื่อนลง", "Move down")} className="h-7 w-7 rounded-md border border-slate-200 disabled:opacity-30"><Icon value="i:arrow-down" size={12} /></button>
                  <button type="button" onClick={() => remove(i)} disabled={pages.length <= 1} aria-label={t("ลบหน้า", "Delete page")} className="h-7 w-7 rounded-md border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><Icon name="trash" /></button>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  <input value={p.th} onChange={(e) => set(i, { th: e.target.value })} placeholder={t("หัวข้อ (ไทย) *", "Title (Thai) *")} className="h-9 rounded-lg border border-slate-200 px-2" />
                  <input value={p.en} onChange={(e) => set(i, { en: e.target.value })} placeholder={t("หัวข้อ (อังกฤษ)", "Title (English)")} className="h-9 rounded-lg border border-slate-200 px-2" />
                  <textarea value={p.bth} onChange={(e) => set(i, { bth: e.target.value })} rows={3} placeholder={t("คำอธิบาย (ไทย)", "Text (Thai)")} className="rounded-lg border border-slate-200 px-2 py-1" />
                  <textarea value={p.ben} onChange={(e) => set(i, { ben: e.target.value })} rows={3} placeholder={t("คำอธิบาย (อังกฤษ)", "Text (English)")} className="rounded-lg border border-slate-200 px-2 py-1" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}

/** เลือกผ้าที่สุ่มโชว์ในหน้าใส่รหัส (ใช้ทุกลิงก์ · หน้านั้นเปิดดูได้ก่อนใส่รหัส) */
export function GateFabricsModal({ open, onClose, fabrics }: { open: boolean; onClose: () => void; fabrics: FabricRow[] }) {
  const t = useT();
  const toast = useToast();
  const [saved, setSaved] = useState<string[] | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setSaved(null); setErr(null);
    api<{ fabric_ids: string[] }>(`${BASE}/gate`).then((r) => { setSaved(r.fabric_ids); setIds(r.fabric_ids); }, (e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")));
  }, [open, t]);
  const put = (next: string[]) => api<{ fabric_ids: string[] }>(`${BASE}/gate`, { method: "PUT", json: { fabric_ids: next } });
  const dirty = !!saved && (saved.length !== ids.length || ids.some((x) => !saved.includes(x)));
  const save = async () => {
    if (!saved) return;
    const before = saved; setBusy(true);
    try {
      await put(ids); setSaved(ids); onClose();
      toast.undo(t("บันทึกผ้าหน้าใส่รหัสแล้ว", "Code page fabrics saved"), async () => { try { await put(before); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); } });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    setBusy(false);
  };
  return (
    <ERPModal open={open} onClose={onClose} size="lg" defaultExpanded={false} hasUnsavedChanges={dirty} loading={busy}
      title={t("ผ้าหน้าใส่รหัส", "Code page fabrics")}
      description={t("ทุกครั้งที่ลูกค้าเปิดลิงก์ ระบบสุ่มแบบหน้าและสุ่มผ้ามาโชว์ · คนที่มีลิงก์เห็นผ้าชุดนี้ได้ก่อนใส่รหัส", "Each visit shows a random look and random fabrics · anyone with the link sees these before entering a code")}
      footer={<div className="flex w-full items-center justify-between gap-2">
        <span className="flex gap-1">
          <button type="button" onClick={() => setIds(fabrics.filter((f) => !f.customer_link_id && f.is_active !== false && f.image_key).map((f) => f.id))} disabled={busy} title={t("แล้วกดผืนที่ไม่อยากโชว์ออก", "Then tap the ones to hide")} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("เลือกทุกผืน", "Select all")}</button>
          <button type="button" onClick={() => setIds([])} disabled={busy || !ids.length} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("ล้างที่เลือก", "Clear")}</button>
        </span>
        <button type="button" onClick={() => void save()} disabled={busy || !dirty} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
      </div>}>
      {err ? <ErrorState title={err} /> : !saved ? <LoadingState /> : <SharedFabricPicker fabrics={fabrics} picked={ids} onChange={setIds}
        label={ids.length ? t(`สุ่มจาก ${ids.length} ผืนที่เลือก`, `Random from ${ids.length} chosen`) : t("ยังไม่เลือก = สุ่มจากผ้าของร้านทุกผืน", "None chosen = random from all shop fabrics")} />}
    </ERPModal>
  );
}
