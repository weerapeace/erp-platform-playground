"use client";
/**
 * แกลเลอรีคลังชิ้นส่วน (ของกลาง avatar-maker) — การ์ดรูปใหญ่บนตัวละคร
 *   แท็บสถานะ: ใช้งานอยู่ / รออนุมัติ (มีจำนวน) / ไม่ผ่าน / ถังขยะ (แอดมิน)
 *   กรองตามหมวดที่เลือกด้านบนอัตโนมัติ + "ทุกหมวด" · แอดมิน ✓ / ✕ บนการ์ดรออนุมัติ
 *   กดการ์ด = ป๊อปแก้ (PartEditModal) · ลากเรียงลำดับ = ชิ้นที่ใช้งานอยู่ในหมวดเดียว
 *   กรองตามแท็กเทศกาล (ชิปใต้แท็บสถานะ · มีแท็กแล้วเท่านั้น) · การ์ดที่ติดแท็กโชว์ชื่อแท็ก
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { DragHandle, useDragReorder } from "@/components/sortable-list";
import { avatarSrc } from "@/lib/r2-image";
import { rowToExtra, type AvatarCategory, type AvatarGender, type AvatarExtraPart, type AvatarPartRow } from "@/lib/avatar-parts";
import { AvatarPartThumb } from "./index";
import { PartEditModal } from "./part-edit-modal";
import { BuiltinDetail, builtinCards, type BuiltinCard } from "./builtin-detail";
import { CATS, callParts, cfgWith, useCatLabel, type PartTab } from "./parts-common";
import { useAvatarSeason } from "./use-season";

const VIEW_KEY = "avatar-parts-library-view";
type View = { tab: PartTab; all: boolean; gf: AvatarGender | null };
function readView(): Partial<View> | null {
  if (typeof window === "undefined") return null;
  try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) || "null"); if (!v || typeof v !== "object") return null;
    return { tab: ["approved", "pending", "rejected", "trash"].includes(v.tab) ? v.tab : undefined, all: typeof v.all === "boolean" ? v.all : undefined, gf: v.gf === "f" || v.gf === "m" ? v.gf : null }; } catch { return null; }
}
function writeView(v: View) { try { localStorage.setItem(VIEW_KEY, JSON.stringify(v)); } catch { /* เครื่องไม่ให้เก็บ = ไม่จำ */ } }

export function PartsGallery({ cat, rows, extra, canManage, loading, error, reloadAll, reloadUse, onCat, hidden = [] }: {
  cat: AvatarCategory; /** มี = แสดงปุ่มทุกหมวดให้เลือกเอง (แท็บคลังชิ้นส่วน) */ onCat?: (c: AvatarCategory) => void;
  /** ชิ้นตั้งต้นที่ซ่อน (หมวด:id) */ hidden?: string[]; rows: AvatarPartRow[]; extra: AvatarExtraPart[]; canManage: boolean;
  loading: boolean; error: string | null; reloadAll: () => void; reloadUse: () => void;
}) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  // แท็บคลังชิ้นส่วน: ค่าเริ่ม = ทุกหมวด + ใช้งานอยู่ · จำตัวเลือกล่าสุดไว้ในเครื่อง
  const lib = !!onCat;
  const [saved] = useState(() => (lib ? readView() : null));
  const [tabPick, setTabPick] = useState<PartTab | null>(saved?.tab ?? (lib ? "approved" : null));
  const [all, setAll] = useState(saved?.all ?? lib);
  const [gf, setGf] = useState<AvatarGender | null>(saved?.gf ?? null);
  useEffect(() => { if (lib) writeView({ tab: tabPick ?? "approved", all, gf }); }, [lib, tabPick, all, gf]);
  const [builtin, setBuiltin] = useState<BuiltinCard | null>(null);
  const [editing, setEditing] = useState<AvatarPartRow | null>(null);
  const [rejecting, setRejecting] = useState<AvatarPartRow | null>(null);
  const [reason, setReason] = useState("");
  const [trashing, setTrashing] = useState<AvatarPartRow | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [tagF, setTagF] = useState<string | null>(null);
  const { tags: allTags } = useAvatarSeason();
  const tags = allTags.filter((g) => g.status === "active");
  const tagName = (id: string) => { const g = tags.find((x) => x.id === id); return g ? t(g.name_th, g.name_en || g.name_th) : null; };
  // เปลี่ยนหมวดด้านบน = แกลเลอรีตามไปหมวดนั้น
  useEffect(() => { if (!lib) setAll(false); setOrder(null); }, [cat, lib]);

  const counts: Record<PartTab, number> = { pending: 0, approved: 0, rejected: 0, trash: 0 };
  for (const r of rows) counts[r.status]++;
  const tab: PartTab = tabPick ?? (canManage && counts.pending ? "pending" : "approved");
  const inCat = (r: AvatarPartRow) => (all || r.category === cat) && (!gf || !r.gender || r.gender === gf);
  // ชิ้นตั้งต้นในโค้ด: แท็บใช้งานอยู่ ก่อนชิ้นที่อัปโหลด · ไม่ใช่แอดมิน = ไม่เห็นชิ้นที่ซ่อน
  const builtins = tab === "approved" && !tagF ? builtinCards(all ? CATS : [cat], gf, hidden).filter((b) => canManage || !b.hidden) : [];
  let list = rows.filter((r) => r.status === tab && inCat(r) && (!tagF || (Array.isArray(r.meta?.tags) && r.meta.tags.includes(tagF))));
  if (order && tab === "approved") list = [...list].sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
  const canReorder = canManage && tab === "approved" && !all && !tagF && !gf && list.length > 1;
  const otherCats = all ? 0 : rows.filter((r) => r.status === tab && r.category !== cat).length;

  const done = () => { reloadAll(); setOrder(null); };
  const act = async (row: AvatarPartRow, action: "approve" | "reject" | "trash" | "restore", extraBody: Record<string, unknown> = {}) => {
    try {
      await callParts("PATCH", { id: row.id, action, ...extraBody });
      done();
      if (action === "trash" && canManage) toast.undo(t("ย้ายไปถังขยะแล้ว", "Moved to trash"), async () => { await callParts("PATCH", { id: row.id, action: "restore" }); done(); });
      else toast.success(action === "approve" ? t("อนุมัติแล้ว · ทุกคนเลือกใช้ได้", "Approved. Everyone can use it now.") : action === "reject" ? t("ตีกลับแล้ว", "Rejected") : action === "restore" ? t("กู้คืนแล้ว", "Restored") : t("ลบแล้ว", "Deleted"));
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };
  const drag = useDragReorder((from, to) => {
    const ids = list.map((r) => r.id); const [m] = ids.splice(from, 1); ids.splice(to, 0, m);
    setOrder(ids);
    void callParts("PATCH", { action: "reorder", ids }).then(() => { reloadUse(); toast.success(t("เรียงลำดับแล้ว", "Order saved")); }).catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  });

  const tabs: { key: PartTab; label: string }[] = [
    { key: "approved", label: t("ใช้งานอยู่", "In use") }, { key: "pending", label: t("รออนุมัติ", "Pending") },
    { key: "rejected", label: t("ไม่ผ่าน", "Rejected") }, ...(canManage ? [{ key: "trash" as PartTab, label: t("ถังขยะ", "Trash") }] : []),
  ];
  const fChip = (on: boolean) => `h-7 rounded-full px-3 text-xs ${on ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`;
  const iconBtn = "inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-50";

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-800">{t("คลังชิ้นส่วน", "Parts library")}</h2>
        <div className="flex flex-wrap gap-1">
          {onCat ? CATS.map((c) => <button key={c} type="button" className={fChip(!all && cat === c)} onClick={() => { onCat(c); setAll(false); setOrder(null); }}>{catLabel(c)}</button>)
            : <button type="button" className={fChip(!all)} onClick={() => { setAll(false); setOrder(null); }}>{catLabel(cat)}</button>}
          <button type="button" className={fChip(all)} onClick={() => { setAll(true); setOrder(null); }}>{t("ทุกหมวด", "All categories")}</button>
        </div>
      </div>
      <ScrollTabs ariaLabel={t("สถานะชิ้นส่วน", "Part status")} activeKey={tab} onChange={(k) => { setTabPick(k as PartTab); setOrder(null); }}
        items={tabs.map((x) => ({ key: x.key, label: x.label, count: x.key === "pending" && counts.pending ? counts.pending : null }))} />
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[11px] text-slate-500">{t("เพศ:", "Gender:")}</span>
        {([[null, t("ทุกเพศ", "All")], ["f", t("ผู้หญิง", "Female")], ["m", t("ผู้ชาย", "Male")]] as const).map(([k, l]) => <button key={k ?? "all"} type="button" className={fChip(gf === k)} onClick={() => { setGf(k); setOrder(null); }}>{l}</button>)}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[11px] text-slate-500">{t("แท็ก:", "Tag:")}</span>
          <button type="button" className={fChip(!tagF)} onClick={() => setTagF(null)}>{t("ทั้งหมด", "All")}</button>
          {tags.map((g) => <button key={g.id} type="button" className={fChip(tagF === g.id)} onClick={() => { setTagF(tagF === g.id ? null : g.id); setOrder(null); }}>{t(g.name_th, g.name_en || g.name_th)}</button>)}
        </div>
      )}
      {!canManage && <p className="text-[11px] text-slate-500">{t("รายการที่คุณส่ง + ชิ้นที่อนุมัติแล้ว · แอดมินเป็นคนอนุมัติ", "Your submissions and approved parts. An admin approves new parts.")}</p>}
      {canManage && tab === "approved" && list.length > 1 && <p className="text-[11px] text-slate-500">{all ? t("เลือกหมวดเดียวก่อน แล้วลากเรียงลำดับได้", "Pick one category to drag and reorder.") : t("ลากที่หูจับมุมการ์ดเพื่อเรียงลำดับ", "Drag the handle on a card to reorder.")}</p>}
      {loading && !rows.length ? <div className="py-8 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
        : error ? <div className="py-8 text-center text-sm text-red-600">{t("โหลดคลังชิ้นส่วนไม่สำเร็จ", "Couldn't load the parts library")} <button type="button" className="underline" onClick={reloadAll}>{t("ลองใหม่", "Retry")}</button></div>
        : !list.length && !builtins.length ? (
          <div className="py-8 text-center text-sm text-slate-400">
            {tab === "pending" ? t("ยังไม่มีชิ้นที่รออนุมัติในหมวดนี้", "Nothing waiting in this category") : t("ไม่มีรายการ", "Nothing here")}
            {otherCats > 0 && <div className="mt-2"><button type="button" className="text-xs text-blue-600 underline" onClick={() => setAll(true)}>{t(`มีในหมวดอื่น ${otherCats} ชิ้น · ดูทุกหมวด`, `${otherCats} in other categories. See all`)}</button></div>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {builtins.map((b) => (
              <div key={`b-${b.cat}-${b.id}`} className={`group relative flex flex-col items-center rounded-2xl border border-amber-200 bg-amber-50/30 p-2.5 transition-shadow hover:shadow-md ${b.hidden ? "opacity-50" : ""}`}>
                <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{t("ตั้งต้น", "Built-in")}</span>
                {b.hidden && <span className="absolute right-1.5 top-1.5 z-10 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{t("ซ่อนอยู่", "Hidden")}</span>}
                <button type="button" onClick={() => setBuiltin(b)} title={t("ดูรายละเอียด", "View details")} className="flex w-full flex-col items-center gap-1.5 rounded-xl pt-1 text-center">
                  <AvatarPartThumb config={cfgWith(b.cat, b.g ?? "f", b.id, extra)} cat={b.cat} extra={extra} size={104} className="transition-transform group-hover:scale-[1.03]" />
                  <span className="line-clamp-1 w-full text-sm font-medium text-slate-800">{t(b.th, b.en || b.th)}</span>
                  <span className="line-clamp-1 w-full text-[11px] text-slate-500">{all ? `${catLabel(b.cat)} · ` : ""}{b.g === "f" ? t("ผู้หญิง", "Female") : b.g === "m" ? t("ผู้ชาย", "Male") : t("ทั้งสองเพศ", "Both")}</span>
                </button>
              </div>
            ))}
            {list.map((r, i) => {
              const ex = rowToExtra(r); const g = r.gender ?? "f"; const ext = [...extra, ex];
              const editable = r.status !== "trash" && (canManage || r.status !== "approved");
              const canDelete = r.status !== "trash" && (canManage || r.status !== "approved");
              return (
                <div key={r.id} {...(canReorder ? drag.rowProps(i) : {})}
                  className={`group relative flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-2.5 transition-shadow hover:shadow-md ${canReorder ? drag.rowCls(i) : ""}`}>
                  {canReorder && <DragHandle {...drag.handleProps(i)} title={t("ลากเรียงลำดับ", "Drag to reorder")} className="absolute left-1.5 top-1.5 z-10" />}
                  {canManage && (r.status === "pending" || r.status === "rejected") && (
                    <div className="absolute right-1.5 top-1.5 z-10 flex gap-1">
                      <button type="button" onClick={() => act(r, "approve")} title={t("อนุมัติ", "Approve")} aria-label={t("อนุมัติ", "Approve")}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"><Icon name="check" /></button>
                      {r.status === "pending" && <button type="button" onClick={() => { setRejecting(r); setReason(""); }} title={t("ไม่ผ่าน", "Reject")} aria-label={t("ไม่ผ่าน", "Reject")}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-red-600 shadow-sm ring-1 ring-red-200 hover:bg-red-50"><Icon name="x" /></button>}
                    </div>
                  )}
                  <button type="button" onClick={editable ? () => setEditing(r) : undefined} disabled={!editable} title={editable ? t("กดเพื่อแก้", "Click to edit") : undefined}
                    className="flex w-full flex-col items-center gap-1.5 rounded-xl pt-1 text-center disabled:cursor-default">
                    <AvatarPartThumb config={cfgWith(r.category, g, r.part_key, ext)} cat={r.category} extra={ext} size={104} className="transition-transform group-hover:scale-[1.03]" />
                    <span className="line-clamp-1 w-full text-sm font-medium text-slate-800">{t(r.name_th, r.name_en || r.name_th)}</span>
                    <span className="line-clamp-1 w-full text-[11px] text-slate-500">
                      {all ? `${catLabel(r.category)} · ` : ""}{r.gender === "f" ? t("ผู้หญิง", "Female") : r.gender === "m" ? t("ผู้ชาย", "Male") : t("ทั้งสองเพศ", "Both")} · {r.submitted_by_name || new Date(r.created_at).toLocaleDateString()}
                    </span>
                  </button>
                  {Array.isArray(r.meta?.tags) && r.meta.tags.some((x) => tagName(x)) && (
                    <div className="mt-1 flex flex-wrap justify-center gap-1">
                      {r.meta.tags.map((x) => tagName(x)).filter(Boolean).map((n) => <span key={n} className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] text-rose-700 ring-1 ring-rose-200">{n}</span>)}
                      {r.meta.season_only && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">{t("เฉพาะเทศกาล", "Season only")}</span>}
                    </div>
                  )}
                  {r.status === "rejected" && r.reject_reason && <div className="mt-1 line-clamp-2 w-full text-center text-[11px] text-red-600">{r.reject_reason}</div>}
                  <div className="mt-1.5 flex gap-1 opacity-80 group-hover:opacity-100">
                    {editable && <button type="button" className={iconBtn} onClick={() => setEditing(r)} title={t("แก้", "Edit")} aria-label={t("แก้", "Edit")}><Icon name="edit" /></button>}
                    {r.source_key && <a className={iconBtn} href={avatarSrc(r.source_key) ?? "#"} target="_blank" rel="noreferrer" title={t("รูปต้นฉบับ", "Source image")} aria-label={t("รูปต้นฉบับ", "Source image")}><Icon name="photo" /></a>}
                    {canDelete && <button type="button" className={`${iconBtn} hover:text-red-600`} onClick={() => setTrashing(r)} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")}><Icon name="trash" /></button>}
                    {canManage && r.status === "trash" && <button type="button" className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 text-xs hover:bg-slate-50" onClick={() => act(r, "restore")}><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      <p className="text-[11px] text-slate-400">{t("อนุมัติแล้ว = ทุกคนเห็นในตัวแต่งตัวละครทันที · ลบ = ย้ายไปถังขยะ กู้คืนได้ · ทุกการกดลงประวัติ", "Approved parts show up for everyone right away. Deleting moves a part to trash, where it can be restored. Every action is logged.")}</p>

      {editing && <PartEditModal row={editing} onClose={() => setEditing(null)} onSaved={done} />}
      <BuiltinDetail card={builtin} canManage={canManage} onClose={() => setBuiltin(null)} onChanged={reloadAll} onDuplicated={(row) => { done(); setTabPick("pending"); setEditing(row); }} />
      <ERPModal open={!!rejecting} onClose={() => setRejecting(null)} title={t("ไม่ผ่าน — บอกเหตุผล", "Reject: add a reason")} size="sm"
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setRejecting(null)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => { const r = rejecting!; setRejecting(null); void act(r, "reject", { reason }); }} className="h-9 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white">{t("ตีกลับ", "Reject")}</button></div>}>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder={t("เช่น ขอบผมยังมีพื้นขาวติด ลองเก็บขอบอีกนิด", "Like: white edges around the hair, touch it up a bit more")} className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
      </ERPModal>
      <ConfirmDialog open={!!trashing} onClose={() => setTrashing(null)} variant="danger"
        title={t("ลบชิ้นส่วนนี้?", "Delete this part?")}
        message={canManage ? t("ย้ายไปถังขยะ (กู้คืนได้) · คนที่ใช้ชิ้นนี้อยู่จะกลับเป็นแบบเริ่มต้นของหมวด", "It moves to trash and can be restored. People using it go back to the default for that category.")
          : t("ลบชิ้นที่คุณส่ง · กู้คืนเองไม่ได้ (ให้แอดมินกู้คืนได้)", "Deletes your submission. Only an admin can restore it.")}
        confirmText={t("ลบ", "Delete")} onConfirm={() => { const r = trashing!; setTrashing(null); void act(r, "trash"); }} />
    </section>
  );
}
