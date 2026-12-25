"use client";

/**
 * SetBrowser — 🎁 ชุดสินค้า (ชุดเสมือน / Gift set) · ใช้ที่ /master/sku-sets (เมนูในแอปช่องทางขาย + แพ็กกิ้ง) และแท็บ Bundle → "ชุดขาย" ใน /master/skus
 * SetEditModal — ป๊อปแก้ชุดเดียวตามรหัสชุด (ปุ่ม "แก้ชุดนี้" ในหน้าแพ็ก)
 * เจ้าของเลือกแบบ A + ข้อเสนอ 1-6 (2026-12-03) · เปิดใน 2 แอป + ข้อ 1-5 (2026-12-25)
 *
 * ชุดไม่เก็บยอดเอง: ยอดชุด = ชิ้นที่เหลือน้อยสุด ÷ จำนวนต่อชุด (lib/sku-set setAvailable — ตัวเดียวกับหน้าสต็อกออนไลน์)
 * ขายชุด = ตัดชิ้นในชุด · คืนของ = คืนเข้าชิ้น (ตัวตัดคลังออนไลน์แตกชุดเอง)
 * PC: รายการซ้าย + รายละเอียดขวา · มือถือ: แตะการ์ด → เปิดเต็มจอ ปุ่มบันทึกติดล่าง (ListDetailLayout)
 * แก้ได้ทุกช่อง · บันทึกแล้วย้อนได้ (แจ้งผลมุมจอ) · ลบ = ถังขยะ + ถอดรหัสร้านให้ (กู้คืน = ผูกกลับ · ลบถาวรพิมพ์ยืนยัน) · audit ฝั่ง server
 * ร่างชุดจากรหัสร้าน = ป๊อป DraftsModal → /api/sku-sets/drafts (ไม่ติ๊กให้ก่อน · ส่งเป็นรอบละ DRAFT_BATCH ชุด) · กล่อง/ถุง = เพิ่มชิ้นแท็ก Packaging
 *
 * สิทธิ์: ดู products.view · สร้าง/แก้/ลบ sku_sets.edit
 * ของกลางที่ใช้: ListDetailLayout · ToneChip · SkuPicker · SkuMultiPickerModal (tag) · ERPModal · ConfirmDialog · SaveButton · HoverImage · Icon · useToast · useT · usePermission · apiFetch · formatAmount
 * API: /api/sku-sets (GET/POST/PATCH/DELETE) · /api/sku-sets/drafts (GET/POST)
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { formatAmount } from "@/lib/money";
import { setAvailable } from "@/lib/sku-set";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { HoverImage } from "@/components/hover-image";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ListDetailLayout, ListDetailBody, ListDetailFooter, ldItem } from "@/components/list-detail-layout";
import { ToneChip } from "@/components/tone-chip";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useMediaQuery } from "@/lib/use-media-query";
import { tr } from "@/lib/lang";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import type { SkuSet } from "@/app/api/sku-sets/route";
import type { SetDraftOut, DraftUndo } from "@/app/api/sku-sets/drafts/route";

type Piece = { sku_id: string; code: string; name: string; image: string | null; qty: number; stock_all: number | null; stock_online: number | null; is_packaging: boolean; cost: number | null };
type Tag = { id: string; label: string } | null;
type StockView = "all" | "online";

const SHOP_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };
const EDIT_PERM = "sku_sets.edit" as const;
/** สร้างจากร่างครั้งละกี่ชุดต่อ 1 คำขอ (กันเกินเวลา/ถูกตัดทิ้ง) */
const DRAFT_BATCH = 30;
const setTitle = (s: SkuSet) => { const th = s.name?.trim() || s.set_sku?.name || s.set_sku?.code || ""; return tr(th, s.name_en?.trim() || th) || tr("ชุดไม่มีชื่อ", "Unnamed set"); };
/** มีชิ้นที่ยังไม่มียอดในคลังที่ดูอยู่ → ยอดชุดขึ้น 0 / ยังไม่นับ */
const missingStock = (s: SkuSet, view: StockView) => s.pieces.some((p) => (view === "all" ? p.stock_all : p.stock_online) == null);
const piecesOf = (s: SkuSet): Piece[] => s.pieces.map((p) => ({ sku_id: p.sku_id, code: p.code, name: p.name, image: p.image, qty: p.qty, stock_all: p.stock_all, stock_online: p.stock_online, is_packaging: p.is_packaging, cost: p.cost }));
const sameItems = (a: Piece[], b: Piece[]) => a.length === b.length && a.every((x, i) => x.sku_id === b[i].sku_id && x.qty === b[i].qty);
const calc = (pieces: Piece[], view: StockView) => setAvailable(pieces.map((p) => ({ sku_id: p.sku_id, code: p.code, qty: p.qty })), (id) => { const p = pieces.find((x) => x.sku_id === id); return p ? (view === "all" ? p.stock_all : p.stock_online) : null; });

function SetsBadge({ n }: { n: number | null }) {
  const t = useT();
  if (n == null) return <ToneChip tone="neutral">{t("ยังไม่นับ", "Not counted")}</ToneChip>;
  if (n <= 0) return <ToneChip tone="danger">{t("หมด", "Out")}</ToneChip>;
  return <ToneChip tone="success">{t(`${n.toLocaleString("th-TH")} ชุด`, `${n.toLocaleString("en-US")} sets`)}</ToneChip>;
}

export function SetBrowser({ kindSwitch }: { kindSwitch?: ReactNode }) {
  const t = useT();
  const wide = useMediaQuery("(min-width: 1024px)");
  const toast = useToast();
  const canEdit = usePermission(EDIT_PERM);
  const [sets, setSets] = useState<SkuSet[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [trash, setTrash] = useState(false);
  const [trashCount, setTrashCount] = useState(0);
  const [canCost, setCanCost] = useState(false);
  const [packTag, setPackTag] = useState<Tag>(null);
  const [view, setView] = useState<StockView>("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(false);   // ตัวกรอง "ชิ้นยังไม่มียอด"
  const [dirty, setDirty] = useState(false);
  const [pendingSel, setPendingSel] = useState<string | null>(null);   // เปลี่ยนชุดตอนยังไม่บันทึก → ถามก่อน
  const [purge, setPurge] = useState<SkuSet | null>(null);

  useEffect(() => { const id = setTimeout(() => setQ(search.trim()), 250); return () => clearTimeout(id); }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams(); if (q) p.set("search", q); if (trash) p.set("trash", "1");
      const j = await apiFetch(`/api/sku-sets?${p}`).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      setSets(j.sets as SkuSet[]); setTrashCount(Number(j.trash_count ?? 0)); setCanCost(!!j.can_cost); setPackTag(j.packaging_tag ?? null);
    } catch { toast.error(tr("โหลดชุดสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the sets — try again")); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, trash]);
  useEffect(() => { void load(); }, [load]);
  const missingCount = useMemo(() => sets.filter((s) => missingStock(s, view)).length, [sets, view]);
  const filtering = onlyMissing && !trash;
  const shown = useMemo(() => (filtering ? sets.filter((s) => missingStock(s, view)) : sets), [sets, filtering, view]);
  useEffect(() => { if (!trash && !dirty && shown.length && !shown.some((s) => s.id === selId)) setSelId(shown[0].id); }, [shown, selId, trash, dirty]);

  const sel = useMemo(() => sets.find((s) => s.id === selId) ?? null, [sets, selId]);
  const pick = (id: string | null) => {
    if (id === null) { if (dirty) setPendingSel("__close__"); else setMobileOpen(false); return; }
    if (id === selId) { setMobileOpen(true); return; }
    if (dirty) { setPendingSel(id); return; }
    setSelId(id); setMobileOpen(true);
  };

  const restore = useCallback(async (s: SkuSet, quiet = false) => {
    const j = await apiFetch("/api/sku-sets", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, restore: true }) }).then((r) => r.json());
    if (j.error) { toast.error(j.error); return; }
    const taken = (j.taken ?? []) as string[];
    if (taken.length) toast.warning(tr(`กู้คืนแล้ว แต่รหัสร้าน ${taken.length} รหัสถูกจับคู่กับสินค้าอื่นไปแล้ว จึงไม่ผูกกลับ`, `Restored, but ${taken.length} shop codes are now matched to other items, so they weren't linked back`));
    else if (!quiet) toast.success(tr(`กู้คืน “${setTitle(s)}” แล้ว${j.rebound ? ` · ผูกรหัสร้านกลับ ${j.rebound} รหัส` : ""}`, `Restored “${setTitle(s)}”${j.rebound ? ` · linked ${j.rebound} shop codes back` : ""}`));
    void load();
  }, [load, toast]);
  const moveToTrash = useCallback(async (s: SkuSet) => {
    const j = await apiFetch(`/api/sku-sets?id=${s.id}`, { method: "DELETE" }).then((r) => r.json());
    if (j.error) { toast.error(j.error); return; }
    toast.undo(tr(`ย้าย “${setTitle(s)}” ไปถังขยะแล้ว${j.unbound ? ` · ถอดรหัสร้าน ${j.unbound} รหัส` : ""}`, `Moved “${setTitle(s)}” to the trash${j.unbound ? ` · unlinked ${j.unbound} shop codes` : ""}`), () => restore(s, true), { ms: 8000 });
    setMobileOpen(false); setDirty(false); setSelId(null); void load();
  }, [load, restore, toast]);
  const doPurge = async () => {
    if (!purge) return;
    const j = await apiFetch(`/api/sku-sets?id=${purge.id}&permanent=1`, { method: "DELETE" }).then((r) => r.json());
    if (j.error) { toast.error(j.error); return; }
    toast.success(tr(`ลบ “${setTitle(purge)}” ถาวรแล้ว`, `Deleted “${setTitle(purge)}” for good`)); setPurge(null); void load();
  };

  const toolbar = (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {kindSwitch}
        <div className="relative min-w-[200px] flex-1">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} disabled={dirty} title={dirty ? t("บันทึกหรือยกเลิกที่แก้ก่อน แล้วค่อยค้น", "Save or discard your changes before searching") : undefined} onChange={(e) => setSearch(e.target.value)} placeholder={t("ค้นชื่อชุด / รหัสชุด / รหัสชิ้น / รหัสบนร้าน", "Search set name / set code / piece code / shop code")}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        </div>
        <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
          <button type="button" disabled={dirty} aria-pressed={!trash} onClick={() => setTrash(false)} className={`h-9 px-3 ${!trash ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}>{t("ใช้อยู่", "In use")}</button>
          <button type="button" disabled={dirty} aria-pressed={trash} onClick={() => setTrash(true)} className={`inline-flex h-9 items-center gap-1 border-l border-slate-200 px-3 ${trash ? "bg-rose-50 font-medium text-rose-700" : "text-slate-600 hover:bg-slate-50"}`}><Icon name="trash" /> {t("ถังขยะ", "Trash")}{trashCount > 0 ? ` ${trashCount.toLocaleString("th-TH")}` : ""}</button>
        </div>
        {!trash && canEdit && <>
          <button type="button" onClick={() => setDraftsOpen(true)} className="h-9 shrink-0 rounded-lg border border-indigo-200 bg-white px-3 text-sm text-indigo-700 hover:bg-indigo-50">{t("ร่างชุดจากรหัสร้าน", "Draft from shop codes")}</button>
          <button type="button" onClick={() => setCreateOpen(true)} className="h-9 shrink-0 rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700">+ {t("สร้างชุด", "New set")}</button>
        </>}
      </div>
      {!trash && (missingCount > 0 || onlyMissing) && (
        <button type="button" disabled={dirty} aria-pressed={onlyMissing} onClick={() => setOnlyMissing((v) => !v)} className={`rounded-full ${onlyMissing ? "ring-2 ring-amber-400" : ""}`}
          title={t("ชุดที่ขึ้น 0 หรือยังไม่นับ เพราะบางชิ้นยังไม่เคยใส่ยอดสต๊อก", "Sets showing 0 or not counted because a piece has no stock entered yet")}>
          <ToneChip tone="warning" size="md" dot>{t(`ชิ้นยังไม่มียอด ${missingCount}`, `Piece with no stock ${missingCount}`)}{onlyMissing ? " ✕" : ""}</ToneChip>
        </button>
      )}
      {!canEdit && !trash && <p className="text-xs text-slate-500">{t("ดูได้อย่างเดียว — ถ้าต้องแก้ชุด ให้หัวหน้าเปิดสิทธิ์ “แก้ชุดสินค้า”", "View only — ask a manager for the “Edit product sets” permission to make changes")}</p>}
    </div>
  );

  return (
    <div>
      {/* อยู่นอกสองแบบด้านล่างเสมอ — ค้นแล้วไม่เจอ ช่องพิมพ์ต้องไม่หลุดโฟกัส */}
      {toolbar}
      {trash || !shown.length ? (
        <div className="space-y-3">
          {trash && <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">{t("ชุดที่ลบแล้วอยู่ที่นี่ — “กู้คืน” เพื่อใช้ต่อ (ผูกรหัสร้านกลับให้) · “ลบถาวร” แล้วเอากลับไม่ได้ (ชิ้นในชุดและ SKU ของชุดไม่ถูกลบทั้งสองแบบ)", "Deleted sets are kept here — “Restore” to use again (shop codes are linked back) · “Delete for good” can't be undone (pieces and the set SKU are never deleted)")}</div>}
          {loading && !sets.length ? (
            <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}</div>
          ) : !shown.length ? (
            <div className="py-16 text-center text-sm text-slate-400">
              {q ? t("ไม่พบชุดที่ตรงกับคำค้น ลองค้นด้วยรหัสชิ้นในชุด", "No matching set — try searching by a piece code")
                : trash ? t("ถังขยะว่าง", "The trash is empty")
                : filtering ? t("ทุกชุดมียอดครบแล้ว", "Every set has stock entered")
                : canEdit ? t("ยังไม่มีชุดสินค้า — กด “ร่างชุดจากรหัสร้าน” (ระบบอ่านสูตรจากรหัสอย่าง LM-GS140(MGN369-01L,TTM061-04) ให้) หรือ “+ สร้างชุด” เอง", "No sets yet — press “Draft from shop codes” (reads recipes from codes like LM-GS140(MGN369-01L,TTM061-04)) or “+ New set”")
                : t("ยังไม่มีชุดสินค้า", "No sets yet")}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {shown.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{setTitle(s)}</div><div className="font-mono text-xs text-slate-400">{s.set_sku?.code ?? "—"} · {t(`${s.pieces.length} ชิ้น`, `${s.pieces.length} pieces`)}</div></div>
                  {canEdit && <><button type="button" onClick={() => void restore(s)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
                    <button type="button" onClick={() => setPurge(s)} className="h-8 rounded-lg border border-rose-200 px-3 text-xs text-rose-700 hover:bg-rose-50">{t("ลบถาวร", "Delete for good")}</button></>}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <ListDetailLayout ids={shown.map((s) => s.id)} activeId={wide || mobileOpen ? sel?.id ?? null : null} onActivate={pick} storageKey="sku-sets" detailWidth="minmax(420px,62%)"
          mobileTitle={sel ? <span className="font-mono">{sel.set_sku?.code ?? setTitle(sel)}</span> : null}
          list={<div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {shown.map((s) => (
              <button type="button" key={s.id} {...ldItem(s.id)} onClick={() => pick(s.id)} className={`flex w-full gap-2.5 px-3 py-2.5 text-left ${s.id === selId ? "lg:bg-indigo-50/60" : "hover:bg-slate-50"}`}>
                <div className="shrink-0"><HoverImage url={s.set_sku?.image ?? s.pieces[0]?.image ?? null} alt={setTitle(s)} size={40} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-mono text-[13px] font-medium">{s.set_sku?.code ?? "—"}</span><SetsBadge n={view === "all" ? s.sets_all : s.sets_online} /></div>
                  <div className="truncate text-xs text-slate-500">{setTitle(s)}</div>
                  <div className="truncate text-[11px] text-slate-400">{t(`${s.pieces.length} ชิ้นต่อชุด`, `${s.pieces.length} pieces per set`)}{(() => { const b = view === "all" ? s.bottleneck_all : s.bottleneck_online; const p = s.pieces.find((x) => x.sku_id === b); return p ? t(` · ติดที่ ${p.code}`, ` · limited by ${p.code}`) : ""; })()}</div>
                </div>
              </button>
            ))}
          </div>}
          detail={sel ? <SetEditor key={`${sel.id}|${sel.updated_at}`} s={sel} view={view} setView={setView} canEdit={canEdit} canCost={canCost} packTag={packTag} compact={!wide} pane
            onDirty={setDirty} onSaved={() => void load()} onTrash={() => void moveToTrash(sel)} /> : null} />
      )}

      <ConfirmDialog open={!!pendingSel} onClose={() => setPendingSel(null)} title={t("ยังไม่ได้บันทึก", "Not saved yet")}
        message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")} confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} variant="danger"
        onConfirm={() => { const id = pendingSel; setPendingSel(null); setDirty(false); if (id === "__close__") setMobileOpen(false); else if (id) { setSelId(id); setMobileOpen(true); } }} />
      <ConfirmDialog open={!!purge} onClose={() => setPurge(null)} title={t("ลบชุดถาวร", "Delete set for good")} variant="danger" requireTyped={t("ลบ", "DELETE")}
        message={t(`ลบ “${purge ? setTitle(purge) : ""}” ถาวร เอากลับไม่ได้ · ชิ้นในชุดและ SKU ของชุดไม่ถูกลบ · พิมพ์ “ลบ” เพื่อยืนยัน`, `Delete “${purge ? setTitle(purge) : ""}” for good? This can't be undone · the pieces and the set SKU are kept · type “DELETE” to confirm`)} confirmText={t("ลบถาวร", "Delete for good")} onConfirm={() => void doPurge()} />
      {createOpen && <CreateSetModal packTag={packTag} onClose={() => setCreateOpen(false)} onDone={(id) => { setCreateOpen(false); setSelId(id); void load(); }} />}
      {draftsOpen && <DraftsModal onClose={() => setDraftsOpen(false)} onDone={() => { setDraftsOpen(false); void load(); }} />}
    </div>
  );
}

// ── ตารางชิ้นในชุด (ใช้ทั้งหน้าแก้และป๊อปสร้าง) ─────────────────────────────
function PiecesEditor({ pieces, setPieces, view, canEdit, packTag, compact }: { pieces: Piece[]; setPieces: (p: Piece[]) => void; view: StockView; canEdit: boolean; packTag: Tag; compact?: boolean }) {
  const t = useT();
  const [boxOpen, setBoxOpen] = useState(false);
  const av = calc(pieces, view);
  const add = (v: SkuPickerValue[]) => {
    const fresh = v.filter((x) => !pieces.some((p) => p.sku_id === x.id)).map((x) => ({ sku_id: x.id, code: x.code, name: x.name, image: x.image_url ?? null, qty: 1, stock_all: null, stock_online: null, is_packaging: false, cost: null }));
    if (fresh.length) setPieces([...pieces, ...fresh]);
  };
  return (
    <div>
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm table-fixed">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr><th className="text-left font-normal px-2 py-1.5">{t("ชิ้นในชุด", "Piece")}</th><th className="font-normal w-[68px]">{t("ต่อชุด", "Per set")}</th><th className="font-normal w-[60px]">{t("เหลือ", "Stock")}</th><th className={`font-normal ${compact ? "w-[64px]" : "w-[96px]"}`}>{t("พอทำ", "Makes")}</th>{canEdit && <th className="w-[34px]" />}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pieces.map((p, i) => {
              const per = av.perItem[i];
              return (
                <tr key={p.sku_id}>
                  <td className="px-2 py-1.5"><div className="flex items-center gap-2 min-w-0">
                    <div className="shrink-0"><HoverImage url={p.image} alt={p.name} size={32} /></div>
                    <div className="min-w-0"><div className="text-[13px] font-mono truncate">{p.code}{p.is_packaging && <span className="ml-1 text-[10px] px-1 rounded bg-amber-50 text-amber-700 font-sans">{t("กล่อง/ถุง", "Box/bag")}</span>}</div><div className="text-[11px] text-slate-400 truncate">{p.name}</div></div>
                  </div></td>
                  <td className="text-center">{canEdit
                    ? <input type="number" min={1} step={1} value={p.qty} aria-label={t("จำนวนต่อชุด", "Quantity per set")} onChange={(e) => setPieces(pieces.map((x, k) => k === i ? { ...x, qty: Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1))) } : x))}
                      className="w-14 h-8 text-center text-sm border border-slate-200 rounded-md" />
                    : p.qty}</td>
                  <td className="text-center text-slate-600">{per?.stock == null ? <span className="text-slate-300">—</span> : per.stock.toLocaleString("th-TH")}</td>
                  <td className="text-center">{per?.can == null ? <span className="text-slate-300">—</span> : per.can.toLocaleString("th-TH")}{av.bottleneck === p.sku_id && pieces.length > 1 && <span className="ml-1 text-[10px] px-1 rounded bg-amber-100 text-amber-800">{t("คอขวด", "Limit")}</span>}</td>
                  {canEdit && <td className="text-center"><button onClick={() => setPieces(pieces.filter((_, k) => k !== i))} className="h-7 w-7 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600" aria-label={t(`เอา ${p.code} ออกจากชุด`, `Remove ${p.code} from the set`)}>✕</button></td>}
                </tr>
              );
            })}
            {!pieces.length && <tr><td colSpan={5} className="text-center text-xs text-slate-400 py-4">{t("ยังไม่มีชิ้นในชุด — เพิ่มด้านล่าง", "No pieces yet — add them below")}</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="mt-2 flex flex-wrap gap-2 items-center">
          <div className="flex-1 min-w-[220px]"><SkuPicker value={null} onChange={(v) => v && add([v])} placeholder={t("+ เพิ่มชิ้น (ค้นรหัส / ชื่อ / ยิงบาร์โค้ด)", "+ Add a piece (code / name / scan barcode)")} /></div>
          {packTag && <button onClick={() => setBoxOpen(true)} className="h-9 px-3 text-sm rounded-lg border border-amber-200 text-amber-800 bg-amber-50/50 hover:bg-amber-50">{t("+ กล่อง/ถุงของขวัญ", "+ Gift box/bag")}</button>}
        </div>
      )}
      {packTag && <SkuMultiPickerModal open={boxOpen} onClose={() => setBoxOpen(false)} tag={packTag} excludeIds={pieces.map((p) => p.sku_id)} title={t("เลือกกล่อง / ถุงของขวัญ", "Choose a gift box / bag")}
        description={t("กล่อง/ถุงนับเป็นชิ้นในชุด — กล่องหมด = ชุดหมดด้วย", "A box/bag counts as a piece — no boxes left means no sets left")} onConfirm={(v) => { add(v.map((x) => x)); setBoxOpen(false); }} />}
    </div>
  );
}

// ── รายละเอียด / แก้ชุด ──────────────────────────────────────────────────
function SetEditor({ s, view, setView, canEdit, canCost, packTag, compact, pane, onDirty, onSaved, onTrash }: {
  s: SkuSet; view: StockView; setView: (v: StockView) => void; canEdit: boolean; canCost: boolean; packTag: Tag; compact?: boolean;
  /** อยู่ใน ListDetailLayout (เนื้อหาเลื่อนเอง + ปุ่มติดล่าง) · ไม่ส่ง = ในป๊อป */
  pane?: boolean;
  /** onTrash ไม่ส่ง = ไม่มีปุ่มลบ (ป๊อปในหน้าแพ็ก) */
  onDirty: (d: boolean) => void; onSaved: () => void; onTrash?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState(s.name ?? "");
  const [nameEn, setNameEn] = useState(s.name_en ?? "");
  const [note, setNote] = useState(s.note ?? "");
  const [pieces, setPieces] = useState<Piece[]>(piecesOf(s));
  const [confirmDel, setConfirmDel] = useState(false);
  const orig = useMemo(() => piecesOf(s), [s]);
  const dirty = name !== (s.name ?? "") || nameEn !== (s.name_en ?? "") || note !== (s.note ?? "") || !sameItems(pieces, orig);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const av = calc(pieces, view);

  const patch = async (body: Record<string, unknown>) => apiFetch("/api/sku-sets", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, ...body }) }).then((r) => r.json());
  const save = async () => {
    if (!pieces.length) { toast.error(t("ชุดต้องมีชิ้นอย่างน้อย 1 ชิ้น", "A set needs at least 1 piece")); return; }
    const j = await patch({ name, name_en: nameEn, note, items: pieces.map((p) => ({ sku_id: p.sku_id, qty: p.qty })) });
    if (j.error) { toast.error(j.error); return; }
    const before = j.before as { name?: string | null; name_en?: string | null; note?: string | null; items?: { sku_id: string; qty: number }[] } | undefined;
    onDirty(false);
    if (before && Object.keys(before).length) toast.action(t("บันทึกชุดแล้ว", "Set saved"), t("ย้อนกลับ", "Undo"), async () => { const r = await patch(before); if (r.error) toast.error(r.error); else { toast.success(t("ย้อนกลับแล้ว", "Undone")); onSaved(); } });
    else toast.success(t("บันทึกชุดแล้ว", "Set saved"));
    onSaved();
  };

  const bott = pieces.find((p) => p.sku_id === av.bottleneck);
  const cost = canCost ? (() => { let sum = 0; for (const p of pieces) { if (!(p.cost && p.cost > 0)) return null; sum += p.cost * p.qty; } return pieces.length ? sum : null; })() : null;

  const body = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-start">
        <div className="flex-1 min-w-[200px] space-y-1.5">
          {canEdit
            ? <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("ชื่อชุด เช่น Gift set กระเป๋า + เข็มขัด", "Set name (Thai)")} className="w-full h-9 px-2.5 text-[15px] font-medium border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200" />
            : <div className="text-[15px] font-medium">{setTitle(s)}</div>}
          {canEdit && <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)")} className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />}
          <div className="text-xs text-slate-500">{t("SKU ของชุด", "Set SKU")} <span className="font-mono text-slate-700">{s.set_sku?.code ?? "—"}</span> · {t("ชุดไม่เก็บยอดเอง — นับจากชิ้นในชุด", "A set has no stock of its own — counted from its pieces")}</div>
        </div>
        <div className="rounded-xl bg-slate-50 px-4 py-2 text-center shrink-0">
          <div className="text-[11px] text-slate-500">{t("ประกอบได้", "Can make")}</div>
          <div className="text-2xl font-semibold leading-tight">{av.sets == null ? "—" : av.sets.toLocaleString("th-TH")} <span className="text-sm font-normal">{t("ชุด", "sets")}</span></div>
          {bott && pieces.length > 1 && <div className="text-[11px] text-amber-700">{t("ติดที่", "Limited by")} {bott.code}</div>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">{t("นับยอดจาก", "Count from")}</span>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden">
          <button onClick={() => setView("all")} className={`h-7 px-2.5 ${view === "all" ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>{t("ทุกคลัง", "All warehouses")}</button>
          <button onClick={() => setView("online")} className={`h-7 px-2.5 border-l border-slate-200 ${view === "online" ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>{t("คลังขายออนไลน์", "Online warehouse")}</button>
        </div>
        {av.perItem.some((p) => p.stock == null) && <ToneChip tone="warning">{t(`ยังไม่มียอด: ${pieces.filter((_, i) => av.perItem[i]?.stock == null).map((p) => p.code).join(", ")}`, `No stock entered: ${pieces.filter((_, i) => av.perItem[i]?.stock == null).map((p) => p.code).join(", ")}`)}</ToneChip>}
      </div>

      <PiecesEditor pieces={pieces} setPieces={setPieces} view={view} canEdit={canEdit} packTag={packTag} compact={compact} />

      <div className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
        {t("ขาย 1 ชุด = ตัด", "Selling 1 set takes")} {pieces.map((p) => `${p.code} −${p.qty}`).join(" · ") || "—"} · {t("คืนของ = คืนเข้าชิ้นเดิม · ใบหยิบ/หน้าแพ็กแตกเป็นชิ้นให้ยิงทีละชิ้น", "Returns go back to the same pieces · picking lists and the packing page split the set into pieces")}
      </div>

      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[11px] text-slate-500">{t("ขาย 30 วัน", "Sold in 30 days")}</div><div className="font-medium">{s.sold_30d.toLocaleString("th-TH")} {t("ชุด", "sets")}</div></div>
        {canCost && <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[11px] text-slate-500">{t("ต้นทุนชุด (รวมชิ้น)", "Set cost (all pieces)")}</div><div className="font-medium">{cost == null ? <span className="text-slate-400 text-xs">{t("ชิ้นบางตัวยังไม่มีต้นทุน", "Some pieces have no cost")}</span> : formatAmount(cost, "THB")}</div></div>}
        <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[11px] text-slate-500">{t("รหัสบนร้านที่ผูกไว้", "Linked shop codes")}</div><div className="font-medium">{s.shop_codes.length.toLocaleString("th-TH")} {t("รหัส", "codes")}</div></div>
      </div>

      {s.shop_codes.length > 0 && (
        <div>
          <div className="text-xs font-medium text-slate-600 mb-1">{t("รหัสบนร้านที่ผูกกับชุดนี้ (ส่งยอดชุดขึ้นร้านได้เมื่อเปิดซิงก์)", "Shop codes linked to this set (set stock can be sent once sync is on)")}</div>
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
            {s.shop_codes.map((c) => (
              <div key={`${c.shop}|${c.code}`} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">{SHOP_LABEL[c.shop] ?? c.shop}</span>
                <span className="font-mono truncate flex-1">{c.code}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="text-[11px] text-slate-400">{t("จับคู่รหัสบนร้านเพิ่มที่หน้า", "Link more shop codes on the")} <a href="/master/sku-match" className="text-indigo-600 hover:underline">{t("จับคู่รหัส SKU", "SKU matching page")}</a> → {t("เลือก SKU ของชุด", "pick the set SKU")} <span className="font-mono">{s.set_sku?.code}</span></div>

      {canEdit && <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={t("โน้ต (ไม่บังคับ)", "Note (optional)")} className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg" />}

    </div>
  );
  const actions = canEdit ? (
    <div className="flex items-center gap-2">
      {onTrash && <button type="button" onClick={() => setConfirmDel(true)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 text-sm text-rose-700 hover:bg-rose-50"><Icon name="trash" /> {t("ลบ", "Delete")}</button>}
      <div className="flex-1" />
      {dirty && <button type="button" onClick={() => { setName(s.name ?? ""); setNameEn(s.name_en ?? ""); setNote(s.note ?? ""); setPieces(orig); }} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">{t("ยกเลิกที่แก้", "Discard")}</button>}
      <SaveButton onSave={save} disabled={!dirty} label={t("บันทึก", "Save")} />
    </div>
  ) : null;
  const n = s.shop_codes.length;
  const confirm = (
    <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} title={t("ย้ายชุดไปถังขยะ", "Move set to the trash")} variant="danger" confirmText={t("ย้ายไปถังขยะ", "Move to trash")}
      message={t(
        `ย้าย “${setTitle(s)}” ไปถังขยะ?${n ? ` ระบบจะถอดรหัสร้าน ${n} รหัสให้ด้วย` : ""} · ออเดอร์เดิมที่ยังไม่ได้แพ็กจะไม่แตกเป็นชิ้นให้แล้ว · ชิ้นในชุดไม่ถูกลบ · กู้คืนได้จากถังขยะ${n ? " (ผูกรหัสร้านกลับให้)" : ""}`,
        `Move “${setTitle(s)}” to the trash?${n ? ` Its ${n} shop codes will be unlinked too` : ""} · Existing orders not packed yet will no longer be split into pieces · The pieces are kept · You can restore it from the trash${n ? " (shop codes are linked back)" : ""}`)}
      onConfirm={() => { setConfirmDel(false); onTrash?.(); }} />
  );
  if (pane) return <><ListDetailBody>{body}</ListDetailBody>{actions && <ListDetailFooter>{actions}</ListDetailFooter>}{confirm}</>;
  return <div>{body}{actions && <div className="sticky bottom-0 mt-3 border-t border-slate-200 bg-white py-2">{actions}</div>}{confirm}</div>;
}

// ── ป๊อปแก้ชุดเดียว (หน้าแพ็ก: ปุ่ม "แก้ชุดนี้" ข้างป้าย "จากชุด") ─────────────────
export function SetEditModal({ code, note, onClose, onSaved }: { /** รหัส SKU ของชุด */ code: string; /** ข้อความเตือนบนสุดของป๊อป */ note?: ReactNode; onClose: () => void; onSaved?: () => void }) {
  const t = useT();
  const canEdit = usePermission(EDIT_PERM);
  const [s, setS] = useState<SkuSet | null>(null);
  const [meta, setMeta] = useState<{ canCost: boolean; packTag: Tag }>({ canCost: false, packTag: null });
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<StockView>("all");
  const [dirty, setDirty] = useState(false);
  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await apiFetch(`/api/sku-sets?code=${encodeURIComponent(code)}`).then((r) => r.json());
      if (j.error) { setErr(j.error); return; }
      setS((j.sets as SkuSet[])[0] ?? null); setMeta({ canCost: !!j.can_cost, packTag: j.packaging_tag ?? null });
    } catch { setErr(tr("โหลดชุดไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the set — try again")); }
  }, [code]);
  useEffect(() => { void load(); }, [load]);
  return (
    <ERPModal open onClose={onClose} hasUnsavedChanges={dirty} size="lg" title={t(`แก้ชุด ${code}`, `Edit set ${code}`)}>
      <div className="space-y-3">
        {note && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{note}</div>}
        {err ? <div className="py-6 text-center text-sm text-rose-600">{err} <button type="button" onClick={() => void load()} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button></div>
          : !s ? <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div>
          : <SetEditor key={`${s.id}|${s.updated_at}`} s={s} view={view} setView={setView} canEdit={canEdit} canCost={meta.canCost} packTag={meta.packTag} compact onDirty={setDirty} onSaved={() => { void load(); onSaved?.(); }} />}
      </div>
    </ERPModal>
  );
}

// ── ป๊อปสร้างชุด ─────────────────────────────────────────────────────────
function CreateSetModal({ packTag, onClose, onDone }: { packTag: Tag; onClose: () => void; onDone: (id: string) => void }) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [code, setCode] = useState("");
  const [existing, setExisting] = useState<SkuPickerValue | null>(null);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = !!(name || nameEn || code || existing || pieces.length);
  const [askClose, setAskClose] = useState(false);

  const submit = async () => {
    setErr(null);
    if (!name.trim()) { setErr(t("ใส่ชื่อชุดก่อน", "Enter a set name")); return; }
    if (mode === "new" && !code.trim()) { setErr(t("ใส่รหัส SKU ของชุด เช่น LM-GS140-L", "Enter the set SKU code, e.g. LM-GS140-L")); return; }
    if (mode === "existing" && !existing) { setErr(t("เลือก SKU ของชุดก่อน", "Pick the set SKU")); return; }
    if (!pieces.length) { setErr(t("เพิ่มชิ้นในชุดอย่างน้อย 1 ชิ้น", "Add at least 1 piece")); return; }
    setSaving(true);
    try {
      const j = await apiFetch("/api/sku-sets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, name_en: nameEn, new_code: mode === "new" ? code.trim() : null, set_sku_id: mode === "existing" ? existing?.id : null, items: pieces.map((p) => ({ sku_id: p.sku_id, qty: p.qty })) }) }).then((r) => r.json());
      if (j.error) { setErr(j.error); return; }
      toast.success(t("สร้างชุดแล้ว", "Set created")); onDone(j.id);
    } catch { setErr(t("สร้างไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't create — try again")); }
    finally { setSaving(false); }
  };
  return (
    <>
      <ERPModal open onClose={() => (dirty ? setAskClose(true) : onClose())} title={t("สร้างชุดสินค้า", "New product set")} size="lg" storageKey="sku-set-create" loading={saving}
        footer={<div className="flex items-center gap-2 w-full">{err && <span className="text-xs text-rose-600 flex-1">{err}</span>}<div className="flex-1" /><button onClick={() => (dirty ? setAskClose(true) : onClose())} className="h-9 px-3 text-sm rounded-lg border border-slate-200">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={submit} saving={saving} label={t("สร้างชุด", "Create set")} /></div>}>
        <div className="space-y-3">
          <label className="block"><span className="text-xs text-slate-500">{t("ชื่อชุด", "Set name")}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Gift set กระเป๋า + เข็มขัด (L)" className="mt-1 w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" /></label>
          <label className="block"><span className="text-xs text-slate-500">{t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)")}</span>
            <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Gift set bag + belt (L)" className="mt-1 w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" /></label>
          <div>
            <span className="text-xs text-slate-500">{t("SKU ของชุด (ร้าน/ออเดอร์/รายงานอ้างรหัสนี้)", "Set SKU (used by shops, orders and reports)")}</span>
            <div className="mt-1 flex rounded-lg border border-slate-200 overflow-hidden w-fit text-sm">
              <button onClick={() => setMode("new")} className={`h-8 px-3 ${mode === "new" ? "bg-indigo-50 text-indigo-700" : ""}`}>{t("สร้างรหัสใหม่", "New code")}</button>
              <button onClick={() => setMode("existing")} className={`h-8 px-3 border-l border-slate-200 ${mode === "existing" ? "bg-indigo-50 text-indigo-700" : ""}`}>{t("ใช้ SKU ที่มีอยู่", "Use an existing SKU")}</button>
            </div>
            <div className="mt-2">{mode === "new"
              ? <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="LM-GS140-L" className="w-full h-9 px-2.5 text-sm font-mono border border-slate-200 rounded-lg" />
              : <SkuPicker value={existing} onChange={setExisting} placeholder={t("ค้น SKU ของชุด เช่น LM-GS140", "Search the set SKU, e.g. LM-GS140")} />}</div>
          </div>
          <div><span className="text-xs text-slate-500">{t("ชิ้นในชุด + จำนวนต่อชุด", "Pieces + quantity per set")}</span><div className="mt-1"><PiecesEditor pieces={pieces} setPieces={setPieces} view="all" canEdit packTag={packTag} /></div></div>
        </div>
      </ERPModal>
      <ConfirmDialog open={askClose} onClose={() => setAskClose(false)} title={t("ยังไม่ได้บันทึก", "Not saved yet")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")} confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} variant="danger" onConfirm={() => { setAskClose(false); onClose(); }} />
    </>
  );
}

const postDrafts = (body: unknown): Promise<Record<string, unknown>> => apiFetch("/api/sku-sets/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json());

// ── ป๊อปร่างชุดจากรหัสร้าน (ข้อเสนอ 1+2) ───────────────────────────────────
type DraftRow = SetDraftOut & { on: boolean; editName: string; pick: Record<number, SkuPickerValue | null> };
function DraftsModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<DraftRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [filter, setFilter] = useState<"todo" | "all">("todo");

  useEffect(() => {
    let alive = true;
    apiFetch("/api/sku-sets/drafts").then((r) => r.json()).then((j) => {
      if (!alive) return;
      if (j.error) { setErr(j.error); return; }
      setRows((j.drafts as SetDraftOut[]).map((d) => ({ ...d, on: false, editName: d.name, pick: {} })));
    }).catch(() => alive && setErr(tr("โหลดร่างชุดไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the drafts — try again")));
    return () => { alive = false; };
  }, []);

  const partSku = (r: DraftRow, i: number) => r.pick[i]?.id ?? r.parts[i].sku_id;
  const complete = (r: DraftRow) => r.parts.every((_, i) => !!partSku(r, i));
  const shown = (rows ?? []).filter((r) => filter === "all" || !r.exists_set_id);
  const chosen = (rows ?? []).filter((r) => r.on && !r.exists_set_id && complete(r));
  const upd = (code: string, f: (r: DraftRow) => DraftRow) => setRows((rs) => rs && rs.map((r) => (r.set_code === code ? f(r) : r)));

  const submit = async () => {
    if (!chosen.length) { setErr(t("ติ๊กชุดที่จะสร้างอย่างน้อย 1 ชุด", "Tick at least 1 set")); return; }
    setSaving(true); setErr(null);
    const undos: DraftUndo[] = []; const failed: string[] = []; let created = 0, mappings = 0;
    let stopped: string | null = null;
    try {
      const drafts = chosen.map((r) => {
        const items = new Map<string, number>();
        r.parts.forEach((p, i) => { const id = partSku(r, i)!; items.set(id, (items.get(id) ?? 0) + p.qty); });
        return { set_code: r.set_code, name: r.editName.trim() || r.name, items: [...items].map(([sku_id, qty]) => ({ sku_id, qty })), shop_codes: r.shop_codes };
      });
      // ส่งเป็นรอบ ๆ — เลือกกี่ร้อยชุดก็สร้างครบ ไม่ถูกตัดทิ้ง
      for (let k = 0; k < drafts.length; k += DRAFT_BATCH) {
        setProgress({ done: k, total: drafts.length });
        const j = await postDrafts({ drafts: drafts.slice(k, k + DRAFT_BATCH) });
        if (j.error) { stopped = String(j.error); break; }
        undos.push(j.undo as DraftUndo); created += Number(j.created) || 0; mappings += Number(j.mappings) || 0; failed.push(...((j.failed ?? []) as string[]));
      }
    } catch { stopped = t("เน็ตหลุดหรือใช้เวลานานเกินไป", "Connection lost or it took too long"); }
    finally { setSaving(false); setProgress(null); }
    if (failed.length) toast.error(t(`สร้างไม่สำเร็จ ${failed.length} ชุด: ${failed.slice(0, 3).join(" · ")}`, `${failed.length} sets failed: ${failed.slice(0, 3).join(" · ")}`));
    if (stopped) toast.error(t(`หยุดกลางทาง: ${stopped} — ชุดที่เหลือยังไม่ได้สร้าง เปิดร่างใหม่เพื่อทำต่อ`, `Stopped part-way: ${stopped} — open the drafts again to create the rest`));
    if (!undos.length) { if (stopped) setErr(stopped); return; }
    toast.action(t(`สร้าง ${created} ชุด · ผูกรหัสร้าน ${mappings} รหัส`, `Created ${created} sets · linked ${mappings} shop codes`), t("ย้อนทั้งหมด", "Undo all"), async () => {
      let n = 0;
      try {
        for (const undo of undos) { const x = await postDrafts({ undo }); if (x.error) throw new Error(String(x.error)); n += Number(x.sets) || 0; }
        toast.success(t(`ย้อนแล้ว — ${n} ชุดลงถังขยะ`, `Undone — ${n} sets moved to the trash`));
      } catch (e) { toast.error(t(`ย้อนได้ ${n} ชุด ที่เหลือย้อนไม่สำเร็จ`, `Undid ${n} sets, the rest couldn't be undone`), { details: e }); }
      onDone();
    }, { ms: 30000 });
    onDone();
  };

  return (
    <ERPModal open onClose={() => { if (!saving) onClose(); }} title={t("ร่างชุดจากรหัสบนร้าน", "Draft sets from shop codes")} size="xl" storageKey="sku-set-drafts" loading={saving}
      description={t("รหัสบนร้านที่มีวงเล็บบอกชิ้นในชุด เช่น LM-GS140(MGN369-01L,TTM061-04) — ตรวจแล้วติ๊กชุดที่จะสร้าง · ชุดหลายไซซ์แยกเป็นชุดต่อไซซ์ · บันทึกแล้วย้อนทั้งหมดได้", "Shop codes that list the pieces in brackets, e.g. LM-GS140(MGN369-01L,TTM061-04) — check, then tick the sets to create · one set per size · you can undo them all afterwards")}
      footer={<div className="flex items-center gap-2 w-full">{err && <span className="text-xs text-rose-600">{err}</span>}<div className="flex-1" /><span className="text-xs text-slate-500">{progress ? t(`กำลังสร้าง ${progress.done}/${progress.total}…`, `Creating ${progress.done}/${progress.total}…`) : t(`เลือก ${chosen.length} ชุด`, `${chosen.length} selected`)}</span><button type="button" disabled={saving} onClick={onClose} className="h-9 px-3 text-sm rounded-lg border border-slate-200 disabled:opacity-50">{t("ปิด", "Close")}</button><SaveButton onSave={submit} saving={saving} disabled={!chosen.length} label={t(`สร้าง ${chosen.length} ชุด`, `Create ${chosen.length} sets`)} /></div>}>
      {!rows ? (err ? <div className="text-sm text-rose-600 py-6 text-center">{err}</div> : <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-14 rounded-lg bg-slate-100 animate-pulse" />)}<div className="text-xs text-slate-400 text-center">{t("กำลังอ่านรหัสจากทุกร้าน (อาจใช้เวลาครึ่งนาที)…", "Reading codes from every shop (may take half a minute)…")}</div></div>) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs">
            <div className="flex rounded-lg border border-slate-200 overflow-hidden">
              <button onClick={() => setFilter("todo")} className={`h-7 px-2.5 ${filter === "todo" ? "bg-indigo-50 text-indigo-700" : ""}`}>{t("ยังไม่ได้สร้าง", "To create")} {rows.filter((r) => !r.exists_set_id).length}</button>
              <button onClick={() => setFilter("all")} className={`h-7 px-2.5 border-l border-slate-200 ${filter === "all" ? "bg-indigo-50 text-indigo-700" : ""}`}>{t("ทั้งหมด", "All")} {rows.length}</button>
            </div>
            <button onClick={() => setRows((rs) => rs && rs.map((r) => ({ ...r, on: !r.exists_set_id && complete(r) })))} className="h-7 px-2.5 rounded-lg border border-slate-200">{t("ติ๊กทุกชุดที่ครบ", "Tick all complete sets")}</button>
            <button onClick={() => setRows((rs) => rs && rs.map((r) => ({ ...r, on: false })))} className="h-7 px-2.5 rounded-lg border border-slate-200">{t("ไม่ติ๊กเลย", "Untick all")}</button>
          </div>
          {!shown.length && <div className="text-sm text-slate-400 text-center py-8">{t("ไม่พบรหัสบนร้านที่มีสูตรชุดในวงเล็บ (หรือสร้างครบแล้ว)", "No shop codes with a set recipe in brackets (or all are created)")}</div>}
          {shown.map((r) => (
            <div key={r.set_code} className={`border rounded-lg p-2.5 ${r.exists_set_id ? "border-slate-100 bg-slate-50/60" : r.on ? "border-indigo-200 bg-indigo-50/30" : "border-slate-200"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" checked={r.on} disabled={!!r.exists_set_id || !complete(r)} onChange={(e) => upd(r.set_code, (x) => ({ ...x, on: e.target.checked }))} aria-label={t(`เลือก ${r.set_code}`, `Select ${r.set_code}`)} />
                <span className="font-mono text-sm font-medium">{r.set_code}</span>
                {r.set_sku ? <span className="text-[10px] px-1.5 rounded bg-slate-100 text-slate-600">{t("ใช้ SKU เดิม", "Existing SKU")}</span> : <span className="text-[10px] px-1.5 rounded bg-sky-50 text-sky-700">{t("สร้าง SKU ใหม่", "New SKU")}</span>}
                {r.exists_set_id && <span className="text-[10px] px-1.5 rounded bg-emerald-50 text-emerald-700">{t("สร้างแล้ว", "Created")}</span>}
                {!complete(r) && <span className="text-[10px] px-1.5 rounded bg-rose-50 text-rose-700">{t("หาชิ้นไม่เจอ — เลือกเอง", "Piece not found — pick it")}</span>}
                <span className="text-xs text-slate-400 ml-auto">{t(`ขาย 1 ปี ${r.sold.toLocaleString("th-TH")} · ${r.shop_codes.length} รหัสร้าน`, `Sold in 1 year ${r.sold.toLocaleString("en-US")} · ${r.shop_codes.length} shop codes`)}</span>
              </div>
              {!r.exists_set_id && <input value={r.editName} onChange={(e) => upd(r.set_code, (x) => ({ ...x, editName: e.target.value }))} className="mt-1.5 w-full h-8 px-2 text-sm border border-slate-200 rounded-md" aria-label={t("ชื่อชุด", "Set name")} />}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {r.parts.map((p, i) => {
                  const found = partSku(r, i);
                  return found
                    ? <span key={i} className="text-xs px-2 py-1 rounded-md bg-white border border-slate-200"><span className="font-mono">{r.pick[i]?.code ?? p.sku_code}</span>{p.qty > 1 && ` ×${p.qty}`}{p.sku_code && p.sku_code.toUpperCase() !== p.code.toUpperCase() && !r.pick[i] && <span className="text-slate-400"> ({t("บนร้าน", "on shop")} {p.code})</span>}</span>
                    : <div key={i} className="w-full sm:w-72"><div className="text-[11px] text-rose-600 mb-0.5">{t(`บนร้านเขียน “${p.code}” — หา SKU ไม่เจอ`, `Shop says “${p.code}” — SKU not found`)}</div><SkuPicker value={r.pick[i] ?? null} onChange={(v) => upd(r.set_code, (x) => ({ ...x, pick: { ...x.pick, [i]: v } }))} placeholder={t(`เลือก SKU แทน ${p.code}`, `Pick an SKU for ${p.code}`)} /></div>;
                })}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 truncate">{r.shop_codes.map((c) => `${SHOP_LABEL[c.shop] ?? c.shop}: ${c.code}`).join(" · ")}</div>
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}
