"use client";

/**
 * SetBrowser — 🎁 ชุดสินค้า (ชุดเสมือน / Gift set) · แท็บ 📦 Bundle → "ชุดขาย (นับสต๊อก)" ในหน้า /master/skus
 * เจ้าของเลือกแบบ A + ข้อเสนอ 1-6 (2026-12-03)
 *
 * ชุดไม่เก็บยอดเอง: ยอดชุด = ชิ้นที่เหลือน้อยสุด ÷ จำนวนต่อชุด (lib/sku-set setAvailable — ตัวเดียวกับหน้าสต็อกออนไลน์)
 * ขายชุด = ตัดชิ้นในชุด · คืนของ = คืนเข้าชิ้น (ตัวตัดคลังออนไลน์แตกชุดเอง)
 * PC: รายการซ้าย + รายละเอียดขวา · มือถือ: แตะการ์ด → เปิดเต็มจอ ปุ่มบันทึกติดล่าง
 * แก้ได้ทุกช่อง · บันทึกแล้วย้อนได้ (แจ้งผลมุมจอ) · ลบ = ถังขยะ (กู้คืน/ลบถาวรพิมพ์ยืนยัน) · audit ฝั่ง server
 * ร่างชุดจากรหัสร้าน (ข้อ 1+2) = ป๊อป DraftsModal → /api/sku-sets/drafts · กล่อง/ถุง (ข้อ 6) = เพิ่มชิ้นแท็ก Packaging
 *
 * ของกลางที่ใช้: SkuPicker · SkuMultiPickerModal (tag) · ERPModal · ConfirmDialog · SaveButton · HoverImage · useToast · usePermission · apiFetch · formatAmount
 * API: /api/sku-sets (GET/POST/PATCH/DELETE) · /api/sku-sets/drafts (GET/POST)
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import { formatAmount } from "@/lib/money";
import { setAvailable } from "@/lib/sku-set";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { HoverImage } from "@/components/hover-image";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import type { SkuSet } from "@/app/api/sku-sets/route";
import type { SetDraftOut, DraftUndo } from "@/app/api/sku-sets/drafts/route";

type Piece = { sku_id: string; code: string; name: string; image: string | null; qty: number; stock_all: number | null; stock_online: number | null; is_packaging: boolean; cost: number | null };
type Tag = { id: string; label: string } | null;
type StockView = "all" | "online";

const SHOP_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };
const setTitle = (s: SkuSet) => s.name?.trim() || s.set_sku?.name || s.set_sku?.code || "ชุดไม่มีชื่อ";
const piecesOf = (s: SkuSet): Piece[] => s.pieces.map((p) => ({ sku_id: p.sku_id, code: p.code, name: p.name, image: p.image, qty: p.qty, stock_all: p.stock_all, stock_online: p.stock_online, is_packaging: p.is_packaging, cost: p.cost }));
const sameItems = (a: Piece[], b: Piece[]) => a.length === b.length && a.every((x, i) => x.sku_id === b[i].sku_id && x.qty === b[i].qty);
const calc = (pieces: Piece[], view: StockView) => setAvailable(pieces.map((p) => ({ sku_id: p.sku_id, code: p.code, qty: p.qty })), (id) => { const p = pieces.find((x) => x.sku_id === id); return p ? (view === "all" ? p.stock_all : p.stock_online) : null; });

function SetsBadge({ n }: { n: number | null }) {
  if (n == null) return <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 whitespace-nowrap">ยังไม่นับ</span>;
  if (n <= 0) return <span className="text-[11px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 whitespace-nowrap">หมด</span>;
  return <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 whitespace-nowrap">{n.toLocaleString("th-TH")} ชุด</span>;
}

export function SetBrowser({ kindSwitch }: { kindSwitch: ReactNode }) {
  const toast = useToast();
  const canEdit = usePermission("products.edit");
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
  const [dirty, setDirty] = useState(false);
  const [pendingSel, setPendingSel] = useState<string | null>(null);   // เปลี่ยนชุดตอนยังไม่บันทึก → ถามก่อน
  const [purge, setPurge] = useState<SkuSet | null>(null);

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 250); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams(); if (q) p.set("search", q); if (trash) p.set("trash", "1");
      const j = await apiFetch(`/api/sku-sets?${p}`).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      setSets(j.sets as SkuSet[]); setTrashCount(Number(j.trash_count ?? 0)); setCanCost(!!j.can_cost); setPackTag(j.packaging_tag ?? null);
    } catch { toast.error("โหลดชุดสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, trash]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!trash && sets.length && !sets.some((s) => s.id === selId)) setSelId(sets[0].id); }, [sets, selId, trash]);

  const sel = useMemo(() => sets.find((s) => s.id === selId) ?? null, [sets, selId]);
  const pick = (id: string) => {
    if (id === selId) { setMobileOpen(true); return; }
    if (dirty) { setPendingSel(id); return; }
    setSelId(id); setMobileOpen(true);
  };

  const restore = useCallback(async (s: SkuSet, quiet = false) => {
    const j = await apiFetch("/api/sku-sets", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, restore: true }) }).then((r) => r.json());
    if (j.error) { toast.error(j.error); return; }
    if (!quiet) toast.success(`กู้คืน “${setTitle(s)}” แล้ว`);
    void load();
  }, [load, toast]);
  const moveToTrash = useCallback(async (s: SkuSet) => {
    const j = await apiFetch(`/api/sku-sets?id=${s.id}`, { method: "DELETE" }).then((r) => r.json());
    if (j.error) { toast.error(j.error); return; }
    toast.undo(`ย้าย “${setTitle(s)}” ไปถังขยะแล้ว (ชิ้นในชุดไม่ถูกลบ)`, () => restore(s, true), { ms: 8000 });
    setMobileOpen(false); setDirty(false); setSelId(null); void load();
  }, [load, restore, toast]);
  const doPurge = async () => {
    if (!purge) return;
    const j = await apiFetch(`/api/sku-sets?id=${purge.id}&permanent=1`, { method: "DELETE" }).then((r) => r.json());
    if (j.error) { toast.error(j.error); return; }
    toast.success(`ลบ “${setTitle(purge)}” ถาวรแล้ว`); setPurge(null); void load();
  };

  return (
    <div>
      {/* แถบบน */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {kindSwitch}
        <div className="relative flex-1 min-w-[200px]">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">🔍</span>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นชื่อชุด / รหัสชุด / รหัสชิ้น / รหัสบนร้าน"
            className="w-full h-9 pl-9 pr-3 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        </div>
        <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0 text-sm">
          <button onClick={() => setTrash(false)} className={`h-9 px-3 ${!trash ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-600 hover:bg-slate-50"}`}>ใช้อยู่</button>
          <button onClick={() => setTrash(true)} className={`h-9 px-3 border-l border-slate-200 ${trash ? "bg-rose-50 text-rose-700 font-medium" : "text-slate-600 hover:bg-slate-50"}`}>🗑 ถังขยะ{trashCount > 0 ? ` ${trashCount.toLocaleString("th-TH")}` : ""}</button>
        </div>
        {!trash && canEdit && <>
          <button onClick={() => setDraftsOpen(true)} className="h-9 px-3 text-sm rounded-lg border border-indigo-200 text-indigo-700 bg-white hover:bg-indigo-50 shrink-0">✨ ร่างชุดจากรหัสร้าน</button>
          <button onClick={() => setCreateOpen(true)} className="h-9 px-3 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shrink-0">+ สร้างชุด</button>
        </>}
      </div>
      {trash && <div className="mb-3 px-3 py-2 rounded-lg bg-rose-50 border border-rose-100 text-xs text-rose-700">ชุดที่ลบแล้วอยู่ที่นี่ — “กู้คืน” เพื่อใช้ต่อ · “ลบถาวร” แล้วเอากลับไม่ได้ (ชิ้นในชุดและ SKU ของชุดไม่ถูกลบทั้งสองแบบ)</div>}

      {loading && !sets.length ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />)}</div>
      ) : !sets.length ? (
        <div className="text-center py-16 text-slate-400 text-sm">
          {q ? "ไม่พบชุดที่ตรงกับคำค้น ลองค้นด้วยรหัสชิ้นในชุด" : trash ? "ถังขยะว่าง" : <>ยังไม่มีชุดสินค้า — กด <b>✨ ร่างชุดจากรหัสร้าน</b> (ระบบอ่านสูตรจากรหัสอย่าง LM-GS140(MGN369-01L,TTM061-04) ให้) หรือ <b>+ สร้างชุด</b> เอง</>}
        </div>
      ) : trash ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {sets.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="flex-1 min-w-0"><div className="text-sm font-medium truncate">{setTitle(s)}</div><div className="text-xs text-slate-400 font-mono">{s.set_sku?.code ?? "—"} · {s.pieces.length} ชิ้น</div></div>
              {canEdit && <><button onClick={() => void restore(s)} className="h-8 px-3 text-xs rounded-lg border border-slate-200 hover:bg-slate-50">กู้คืน</button>
                <button onClick={() => setPurge(s)} className="h-8 px-3 text-xs rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50">ลบถาวร</button></>}
            </div>
          ))}
        </div>
      ) : (
        <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* รายการชุด */}
          <div className="lg:border-r border-slate-200 lg:max-h-[calc(100vh-240px)] lg:overflow-y-auto divide-y divide-slate-100">
            {sets.map((s) => (
              <button key={s.id} onClick={() => pick(s.id)} className={`w-full text-left px-3 py-2.5 flex gap-2.5 ${s.id === selId ? "lg:bg-indigo-50/60" : "hover:bg-slate-50"}`}>
                <div className="shrink-0"><HoverImage url={s.set_sku?.image ?? s.pieces[0]?.image ?? null} alt={setTitle(s)} size={40} /></div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2"><span className="text-[13px] font-medium font-mono truncate">{s.set_sku?.code ?? "—"}</span><SetsBadge n={view === "all" ? s.sets_all : s.sets_online} /></div>
                  <div className="text-xs text-slate-500 truncate">{setTitle(s)}</div>
                  <div className="text-[11px] text-slate-400 truncate">{s.pieces.length} ชิ้นต่อชุด{(() => { const b = view === "all" ? s.bottleneck_all : s.bottleneck_online; const p = s.pieces.find((x) => x.sku_id === b); return p ? ` · ติดที่ ${p.code}` : ""; })()}</div>
                </div>
              </button>
            ))}
          </div>
          {/* รายละเอียด (PC) */}
          <div className="hidden lg:block p-4 min-w-0">
            {sel && <SetEditor key={sel.id} s={sel} view={view} setView={setView} canEdit={canEdit} canCost={canCost} packTag={packTag}
              onDirty={setDirty} onSaved={() => void load()} onTrash={() => void moveToTrash(sel)} />}
          </div>
        </div>
      )}

      {/* มือถือ: เปิดเต็มจอ */}
      {mobileOpen && sel && !trash && typeof document !== "undefined" && createPortal(
        <div className="lg:hidden fixed inset-0 z-[140] bg-white flex flex-col">
          <div className="flex items-center gap-2 px-3 h-12 border-b border-slate-200 shrink-0">
            <button onClick={() => { if (dirty) setPendingSel("__close__"); else setMobileOpen(false); }} className="h-9 w-9 -ml-1 rounded-lg hover:bg-slate-100" aria-label="กลับ">←</button>
            <span className="font-medium text-sm font-mono truncate">{sel.set_sku?.code ?? setTitle(sel)}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <SetEditor key={`m-${sel.id}`} s={sel} view={view} setView={setView} canEdit={canEdit} canCost={canCost} packTag={packTag} mobile
              onDirty={setDirty} onSaved={() => void load()} onTrash={() => void moveToTrash(sel)} />
          </div>
        </div>, document.body)}

      <ConfirmDialog open={!!pendingSel} onClose={() => setPendingSel(null)} title="ยังไม่ได้บันทึก"
        message="คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?" confirmText="ออกโดยไม่บันทึก" cancelText="อยู่ต่อ" variant="danger"
        onConfirm={() => { const id = pendingSel; setPendingSel(null); setDirty(false); if (id === "__close__") setMobileOpen(false); else if (id) { setSelId(id); setMobileOpen(true); } }} />
      <ConfirmDialog open={!!purge} onClose={() => setPurge(null)} title="ลบชุดถาวร" variant="danger" requireTyped="ลบ"
        message={`ลบ “${purge ? setTitle(purge) : ""}” ถาวร เอากลับไม่ได้ · ชิ้นในชุดและ SKU ของชุดไม่ถูกลบ · พิมพ์ “ลบ” เพื่อยืนยัน`} confirmText="ลบถาวร" onConfirm={() => void doPurge()} />
      {createOpen && <CreateSetModal packTag={packTag} onClose={() => setCreateOpen(false)} onDone={(id) => { setCreateOpen(false); setSelId(id); void load(); }} />}
      {draftsOpen && <DraftsModal onClose={() => setDraftsOpen(false)} onDone={() => { setDraftsOpen(false); void load(); }} />}
    </div>
  );
}

// ── ตารางชิ้นในชุด (ใช้ทั้งหน้าแก้และป๊อปสร้าง) ─────────────────────────────
function PiecesEditor({ pieces, setPieces, view, canEdit, packTag, compact }: { pieces: Piece[]; setPieces: (p: Piece[]) => void; view: StockView; canEdit: boolean; packTag: Tag; compact?: boolean }) {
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
            <tr><th className="text-left font-normal px-2 py-1.5">ชิ้นในชุด</th><th className="font-normal w-[68px]">ต่อชุด</th><th className="font-normal w-[60px]">เหลือ</th><th className={`font-normal ${compact ? "w-[64px]" : "w-[96px]"}`}>พอทำ</th>{canEdit && <th className="w-[34px]" />}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pieces.map((p, i) => {
              const per = av.perItem[i];
              return (
                <tr key={p.sku_id}>
                  <td className="px-2 py-1.5"><div className="flex items-center gap-2 min-w-0">
                    <div className="shrink-0"><HoverImage url={p.image} alt={p.name} size={32} /></div>
                    <div className="min-w-0"><div className="text-[13px] font-mono truncate">{p.code}{p.is_packaging && <span className="ml-1 text-[10px] px-1 rounded bg-amber-50 text-amber-700 font-sans">กล่อง/ถุง</span>}</div><div className="text-[11px] text-slate-400 truncate">{p.name}</div></div>
                  </div></td>
                  <td className="text-center">{canEdit
                    ? <input type="number" min={1} step={1} value={p.qty} aria-label="จำนวนต่อชุด" onChange={(e) => setPieces(pieces.map((x, k) => k === i ? { ...x, qty: Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1))) } : x))}
                      className="w-14 h-8 text-center text-sm border border-slate-200 rounded-md" />
                    : p.qty}</td>
                  <td className="text-center text-slate-600">{per?.stock == null ? <span className="text-slate-300">—</span> : per.stock.toLocaleString("th-TH")}</td>
                  <td className="text-center">{per?.can == null ? <span className="text-slate-300">—</span> : per.can.toLocaleString("th-TH")}{av.bottleneck === p.sku_id && pieces.length > 1 && <span className="ml-1 text-[10px] px-1 rounded bg-amber-100 text-amber-800">คอขวด</span>}</td>
                  {canEdit && <td className="text-center"><button onClick={() => setPieces(pieces.filter((_, k) => k !== i))} className="h-7 w-7 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600" aria-label={`เอา ${p.code} ออกจากชุด`}>✕</button></td>}
                </tr>
              );
            })}
            {!pieces.length && <tr><td colSpan={5} className="text-center text-xs text-slate-400 py-4">ยังไม่มีชิ้นในชุด — เพิ่มด้านล่าง</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="mt-2 flex flex-wrap gap-2 items-center">
          <div className="flex-1 min-w-[220px]"><SkuPicker value={null} onChange={(v) => v && add([v])} placeholder="+ เพิ่มชิ้น (ค้นรหัส / ชื่อ / ยิงบาร์โค้ด)" /></div>
          {packTag && <button onClick={() => setBoxOpen(true)} className="h-9 px-3 text-sm rounded-lg border border-amber-200 text-amber-800 bg-amber-50/50 hover:bg-amber-50">+ กล่อง/ถุงของขวัญ</button>}
        </div>
      )}
      {packTag && <SkuMultiPickerModal open={boxOpen} onClose={() => setBoxOpen(false)} tag={packTag} excludeIds={pieces.map((p) => p.sku_id)} title="เลือกกล่อง / ถุงของขวัญ"
        description="กล่อง/ถุงนับเป็นชิ้นในชุด — กล่องหมด = ชุดหมดด้วย" onConfirm={(v) => { add(v.map((x) => x)); setBoxOpen(false); }} />}
    </div>
  );
}

// ── รายละเอียด / แก้ชุด ──────────────────────────────────────────────────
function SetEditor({ s, view, setView, canEdit, canCost, packTag, mobile, onDirty, onSaved, onTrash }: {
  s: SkuSet; view: StockView; setView: (v: StockView) => void; canEdit: boolean; canCost: boolean; packTag: Tag; mobile?: boolean;
  onDirty: (d: boolean) => void; onSaved: () => void; onTrash: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(s.name ?? "");
  const [note, setNote] = useState(s.note ?? "");
  const [pieces, setPieces] = useState<Piece[]>(piecesOf(s));
  const [confirmDel, setConfirmDel] = useState(false);
  const orig = useMemo(() => piecesOf(s), [s]);
  const dirty = name !== (s.name ?? "") || note !== (s.note ?? "") || !sameItems(pieces, orig);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  const av = calc(pieces, view);

  const patch = async (body: Record<string, unknown>) => apiFetch("/api/sku-sets", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, ...body }) }).then((r) => r.json());
  const save = async () => {
    if (!pieces.length) { toast.error("ชุดต้องมีชิ้นอย่างน้อย 1 ชิ้น"); return; }
    const j = await patch({ name, note, items: pieces.map((p) => ({ sku_id: p.sku_id, qty: p.qty })) });
    if (j.error) { toast.error(j.error); return; }
    const before = j.before as { name?: string | null; note?: string | null; items?: { sku_id: string; qty: number }[] } | undefined;
    onDirty(false);
    if (before && Object.keys(before).length) toast.action("บันทึกชุดแล้ว", "ย้อนกลับ", async () => { const r = await patch(before); if (r.error) toast.error(r.error); else { toast.success("ย้อนกลับแล้ว"); onSaved(); } });
    else toast.success("บันทึกชุดแล้ว");
    onSaved();
  };

  const bott = pieces.find((p) => p.sku_id === av.bottleneck);
  const cost = canCost ? (() => { let sum = 0; for (const p of pieces) { if (!(p.cost && p.cost > 0)) return null; sum += p.cost * p.qty; } return pieces.length ? sum : null; })() : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-start">
        <div className="flex-1 min-w-[200px] space-y-1.5">
          {canEdit
            ? <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อชุด เช่น Gift set กระเป๋า + เข็มขัด" className="w-full h-9 px-2.5 text-[15px] font-medium border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200" />
            : <div className="text-[15px] font-medium">{setTitle(s)}</div>}
          <div className="text-xs text-slate-500">SKU ของชุด <span className="font-mono text-slate-700">{s.set_sku?.code ?? "—"}</span> · ชุดเสมือน (ไม่เก็บยอดเอง — นับจากชิ้นในชุด)</div>
        </div>
        <div className="rounded-xl bg-slate-50 px-4 py-2 text-center shrink-0">
          <div className="text-[11px] text-slate-500">ประกอบได้</div>
          <div className="text-2xl font-semibold leading-tight">{av.sets == null ? "—" : av.sets.toLocaleString("th-TH")} <span className="text-sm font-normal">ชุด</span></div>
          {bott && pieces.length > 1 && <div className="text-[11px] text-amber-700">ติดที่ {bott.code}</div>}
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-500">นับยอดจาก</span>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden">
          <button onClick={() => setView("all")} className={`h-7 px-2.5 ${view === "all" ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>ทุกคลัง</button>
          <button onClick={() => setView("online")} className={`h-7 px-2.5 border-l border-slate-200 ${view === "online" ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>คลังขายออนไลน์</button>
        </div>
        {av.sets == null && <span className="text-slate-400">ชิ้นในชุดยังไม่มียอดในคลังนี้</span>}
      </div>

      <PiecesEditor pieces={pieces} setPieces={setPieces} view={view} canEdit={canEdit} packTag={packTag} compact={mobile} />

      <div className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
        ขาย 1 ชุด = ตัด {pieces.map((p) => `${p.code} −${p.qty}`).join(" · ") || "—"} · คืนของ = คืนเข้าชิ้นเดิม · ใบหยิบ/หน้าแพ็กแตกเป็นชิ้นให้ยิงทีละชิ้น
      </div>

      <div className="grid sm:grid-cols-3 gap-2 text-sm">
        <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[11px] text-slate-500">ขาย 30 วัน</div><div className="font-medium">{s.sold_30d.toLocaleString("th-TH")} ชุด</div></div>
        {canCost && <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[11px] text-slate-500">ต้นทุนชุด (รวมชิ้น)</div><div className="font-medium">{cost == null ? <span className="text-slate-400 text-xs">ชิ้นบางตัวยังไม่มีต้นทุน</span> : formatAmount(cost, "THB")}</div></div>}
        <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[11px] text-slate-500">รหัสบนร้านที่ผูกไว้</div><div className="font-medium">{s.shop_codes.length.toLocaleString("th-TH")} รหัส</div></div>
      </div>

      {s.shop_codes.length > 0 && (
        <div>
          <div className="text-xs font-medium text-slate-600 mb-1">รหัสบนร้านที่ผูกกับชุดนี้ (ส่งยอดชุดขึ้นร้านได้เมื่อเปิดซิงก์)</div>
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
      <div className="text-[11px] text-slate-400">จับคู่รหัสบนร้านเพิ่มที่หน้า <a href="/master/sku-match" className="text-indigo-600 hover:underline">จับคู่สินค้า</a> → เลือก SKU ของชุด <span className="font-mono">{s.set_sku?.code}</span></div>

      {canEdit && <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="โน้ต (ไม่บังคับ)" className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg" />}

      {canEdit && (
        <div className={`flex items-center gap-2 ${mobile ? "sticky bottom-0 -mx-3 px-3 py-2 bg-white border-t border-slate-200" : ""}`}>
          <button onClick={() => setConfirmDel(true)} className="h-9 px-3 text-sm rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50">ลบ (ลงถังขยะ)</button>
          <div className="flex-1" />
          {dirty && <button onClick={() => { setName(s.name ?? ""); setNote(s.note ?? ""); setPieces(orig); }} className="h-9 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">ยกเลิกที่แก้</button>}
          <SaveButton onSave={save} disabled={!dirty} label="บันทึก" />
        </div>
      )}
      <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} title="ย้ายชุดไปถังขยะ" variant="danger" confirmText="ย้ายไปถังขยะ"
        message={`ย้าย “${setTitle(s)}” ไปถังขยะ? ชิ้นในชุดไม่ถูกลบ · กู้คืนได้จากถังขยะ (หรือกดย้อนกลับในแจ้งผล)`} onConfirm={() => { setConfirmDel(false); onTrash(); }} />
    </div>
  );
}

// ── ป๊อปสร้างชุด ─────────────────────────────────────────────────────────
function CreateSetModal({ packTag, onClose, onDone }: { packTag: Tag; onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [code, setCode] = useState("");
  const [existing, setExisting] = useState<SkuPickerValue | null>(null);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = !!(name || code || existing || pieces.length);
  const [askClose, setAskClose] = useState(false);

  const submit = async () => {
    setErr(null);
    if (!name.trim()) { setErr("ใส่ชื่อชุดก่อน"); return; }
    if (mode === "new" && !code.trim()) { setErr("ใส่รหัส SKU ของชุด เช่น LM-GS140-L"); return; }
    if (mode === "existing" && !existing) { setErr("เลือก SKU ของชุดก่อน"); return; }
    if (!pieces.length) { setErr("เพิ่มชิ้นในชุดอย่างน้อย 1 ชิ้น"); return; }
    setSaving(true);
    try {
      const j = await apiFetch("/api/sku-sets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, new_code: mode === "new" ? code.trim() : null, set_sku_id: mode === "existing" ? existing?.id : null, items: pieces.map((p) => ({ sku_id: p.sku_id, qty: p.qty })) }) }).then((r) => r.json());
      if (j.error) { setErr(j.error); return; }
      toast.success("สร้างชุดแล้ว"); onDone(j.id);
    } catch { setErr("สร้างไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSaving(false); }
  };
  return (
    <>
      <ERPModal open onClose={() => (dirty ? setAskClose(true) : onClose())} title="สร้างชุดสินค้า" size="lg" storageKey="sku-set-create" loading={saving}
        footer={<div className="flex items-center gap-2 w-full">{err && <span className="text-xs text-rose-600 flex-1">{err}</span>}<div className="flex-1" /><button onClick={() => (dirty ? setAskClose(true) : onClose())} className="h-9 px-3 text-sm rounded-lg border border-slate-200">ยกเลิก</button><SaveButton onSave={submit} saving={saving} label="สร้างชุด" /></div>}>
        <div className="space-y-3">
          <label className="block"><span className="text-xs text-slate-500">ชื่อชุด</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Gift set กระเป๋า + เข็มขัด (L)" className="mt-1 w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" /></label>
          <div>
            <span className="text-xs text-slate-500">SKU ของชุด (ร้าน/ออเดอร์/รายงานอ้างรหัสนี้)</span>
            <div className="mt-1 flex rounded-lg border border-slate-200 overflow-hidden w-fit text-sm">
              <button onClick={() => setMode("new")} className={`h-8 px-3 ${mode === "new" ? "bg-indigo-50 text-indigo-700" : ""}`}>สร้างรหัสใหม่</button>
              <button onClick={() => setMode("existing")} className={`h-8 px-3 border-l border-slate-200 ${mode === "existing" ? "bg-indigo-50 text-indigo-700" : ""}`}>ใช้ SKU ที่มีอยู่</button>
            </div>
            <div className="mt-2">{mode === "new"
              ? <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="LM-GS140-L" className="w-full h-9 px-2.5 text-sm font-mono border border-slate-200 rounded-lg" />
              : <SkuPicker value={existing} onChange={setExisting} placeholder="ค้น SKU ของชุด เช่น LM-GS140" />}</div>
          </div>
          <div><span className="text-xs text-slate-500">ชิ้นในชุด + จำนวนต่อชุด</span><div className="mt-1"><PiecesEditor pieces={pieces} setPieces={setPieces} view="all" canEdit packTag={packTag} /></div></div>
        </div>
      </ERPModal>
      <ConfirmDialog open={askClose} onClose={() => setAskClose(false)} title="ยังไม่ได้บันทึก" message="คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?" confirmText="ออกโดยไม่บันทึก" cancelText="อยู่ต่อ" variant="danger" onConfirm={() => { setAskClose(false); onClose(); }} />
    </>
  );
}

// ── ป๊อปร่างชุดจากรหัสร้าน (ข้อเสนอ 1+2) ───────────────────────────────────
type DraftRow = SetDraftOut & { on: boolean; editName: string; pick: Record<number, SkuPickerValue | null> };
function DraftsModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<DraftRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<"todo" | "all">("todo");

  useEffect(() => {
    let alive = true;
    apiFetch("/api/sku-sets/drafts").then((r) => r.json()).then((j) => {
      if (!alive) return;
      if (j.error) { setErr(j.error); return; }
      setRows((j.drafts as SetDraftOut[]).map((d) => ({ ...d, on: d.ready && !d.exists_set_id, editName: d.name, pick: {} })));
    }).catch(() => alive && setErr("โหลดร่างชุดไม่สำเร็จ ลองใหม่อีกครั้ง"));
    return () => { alive = false; };
  }, []);

  const partSku = (r: DraftRow, i: number) => r.pick[i]?.id ?? r.parts[i].sku_id;
  const complete = (r: DraftRow) => r.parts.every((_, i) => !!partSku(r, i));
  const shown = (rows ?? []).filter((r) => filter === "all" || !r.exists_set_id);
  const chosen = (rows ?? []).filter((r) => r.on && !r.exists_set_id && complete(r));
  const upd = (code: string, f: (r: DraftRow) => DraftRow) => setRows((rs) => rs && rs.map((r) => (r.set_code === code ? f(r) : r)));

  const submit = async () => {
    if (!chosen.length) { setErr("ติ๊กชุดที่จะสร้างอย่างน้อย 1 ชุด"); return; }
    setSaving(true); setErr(null);
    try {
      const drafts = chosen.map((r) => {
        const items = new Map<string, number>();
        r.parts.forEach((p, i) => { const id = partSku(r, i)!; items.set(id, (items.get(id) ?? 0) + p.qty); });
        return { set_code: r.set_code, name: r.editName.trim() || r.name, items: [...items].map(([sku_id, qty]) => ({ sku_id, qty })), shop_codes: r.shop_codes };
      });
      const j = await apiFetch("/api/sku-sets/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ drafts }) }).then((x) => x.json());
      if (j.error) { setErr(j.error); return; }
      const undo = j.undo as DraftUndo;
      toast.action(`สร้าง ${j.created} ชุด · ผูกรหัสร้าน ${j.mappings} รหัส${j.failed?.length ? ` · ไม่สำเร็จ ${j.failed.length}` : ""}`, "ย้อนทั้งหมด", async () => {
        const r = await apiFetch("/api/sku-sets/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo }) }).then((x) => x.json());
        if (r.error) toast.error(r.error); else { toast.success(`ย้อนแล้ว — ${r.sets} ชุดลงถังขยะ`); onDone(); }
      });
      if (j.failed?.length) toast.error(`สร้างไม่สำเร็จ: ${(j.failed as string[]).slice(0, 3).join(" · ")}`);
      onDone();
    } catch { setErr("สร้างไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open onClose={onClose} title="✨ ร่างชุดจากรหัสบนร้าน" size="xl" storageKey="sku-set-drafts" loading={saving}
      description="รหัสบนร้านที่มีวงเล็บบอกชิ้นในชุด เช่น LM-GS140(MGN369-01L,TTM061-04) — ตรวจแล้วติ๊กชุดที่จะสร้าง · ชุดหลายไซซ์แยกเป็นชุดต่อไซซ์ · บันทึกแล้วย้อนทั้งหมดได้"
      footer={<div className="flex items-center gap-2 w-full">{err && <span className="text-xs text-rose-600">{err}</span>}<div className="flex-1" /><span className="text-xs text-slate-500">เลือก {chosen.length} ชุด</span><button onClick={onClose} className="h-9 px-3 text-sm rounded-lg border border-slate-200">ปิด</button><SaveButton onSave={submit} saving={saving} disabled={!chosen.length} label={`สร้าง ${chosen.length} ชุด`} /></div>}>
      {!rows ? (err ? <div className="text-sm text-rose-600 py-6 text-center">{err}</div> : <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-14 rounded-lg bg-slate-100 animate-pulse" />)}<div className="text-xs text-slate-400 text-center">กำลังอ่านรหัสจากทุกร้าน (อาจใช้เวลาครึ่งนาที)…</div></div>) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs">
            <div className="flex rounded-lg border border-slate-200 overflow-hidden">
              <button onClick={() => setFilter("todo")} className={`h-7 px-2.5 ${filter === "todo" ? "bg-indigo-50 text-indigo-700" : ""}`}>ยังไม่ได้สร้าง {rows.filter((r) => !r.exists_set_id).length}</button>
              <button onClick={() => setFilter("all")} className={`h-7 px-2.5 border-l border-slate-200 ${filter === "all" ? "bg-indigo-50 text-indigo-700" : ""}`}>ทั้งหมด {rows.length}</button>
            </div>
            <button onClick={() => setRows((rs) => rs && rs.map((r) => ({ ...r, on: !r.exists_set_id && complete(r) })))} className="h-7 px-2.5 rounded-lg border border-slate-200">ติ๊กทุกชุดที่ครบ</button>
            <button onClick={() => setRows((rs) => rs && rs.map((r) => ({ ...r, on: false })))} className="h-7 px-2.5 rounded-lg border border-slate-200">ไม่ติ๊กเลย</button>
          </div>
          {!shown.length && <div className="text-sm text-slate-400 text-center py-8">ไม่พบรหัสบนร้านที่มีสูตรชุดในวงเล็บ (หรือสร้างครบแล้ว)</div>}
          {shown.map((r) => (
            <div key={r.set_code} className={`border rounded-lg p-2.5 ${r.exists_set_id ? "border-slate-100 bg-slate-50/60" : r.on ? "border-indigo-200 bg-indigo-50/30" : "border-slate-200"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" checked={r.on} disabled={!!r.exists_set_id || !complete(r)} onChange={(e) => upd(r.set_code, (x) => ({ ...x, on: e.target.checked }))} aria-label={`เลือก ${r.set_code}`} />
                <span className="font-mono text-sm font-medium">{r.set_code}</span>
                {r.set_sku ? <span className="text-[10px] px-1.5 rounded bg-slate-100 text-slate-600">ใช้ SKU เดิม</span> : <span className="text-[10px] px-1.5 rounded bg-sky-50 text-sky-700">สร้าง SKU ใหม่</span>}
                {r.exists_set_id && <span className="text-[10px] px-1.5 rounded bg-emerald-50 text-emerald-700">สร้างแล้ว</span>}
                {!complete(r) && <span className="text-[10px] px-1.5 rounded bg-rose-50 text-rose-700">หาชิ้นไม่เจอ — เลือกเอง</span>}
                <span className="text-xs text-slate-400 ml-auto">ขาย 1 ปี {r.sold.toLocaleString("th-TH")} · {r.shop_codes.length} รหัสร้าน</span>
              </div>
              {!r.exists_set_id && <input value={r.editName} onChange={(e) => upd(r.set_code, (x) => ({ ...x, editName: e.target.value }))} className="mt-1.5 w-full h-8 px-2 text-sm border border-slate-200 rounded-md" aria-label="ชื่อชุด" />}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {r.parts.map((p, i) => {
                  const found = partSku(r, i);
                  return found
                    ? <span key={i} className="text-xs px-2 py-1 rounded-md bg-white border border-slate-200"><span className="font-mono">{r.pick[i]?.code ?? p.sku_code}</span>{p.qty > 1 && ` ×${p.qty}`}{p.sku_code && p.sku_code.toUpperCase() !== p.code.toUpperCase() && !r.pick[i] && <span className="text-slate-400"> (บนร้าน {p.code})</span>}</span>
                    : <div key={i} className="w-full sm:w-72"><div className="text-[11px] text-rose-600 mb-0.5">บนร้านเขียน “{p.code}” — หา SKU ไม่เจอ</div><SkuPicker value={r.pick[i] ?? null} onChange={(v) => upd(r.set_code, (x) => ({ ...x, pick: { ...x.pick, [i]: v } }))} placeholder={`เลือก SKU แทน ${p.code}`} /></div>;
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
