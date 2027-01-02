"use client";

/**
 * ตัวจัดการตัวเลือกกลาง (ของกลาง · ใช้ตัวเดียวกับ แท็ก · ประเภท · สี · หน่วย) — ชนิด/กติกา lib/option-kinds.ts · API /api/options
 *   OptionPicker       = ช่องเลือก (ตัวเดียว/หลายตัว) ค้นได้ · พิมพ์ชื่อใหม่ + Enter = สร้างทันที · เสนอตัวที่ชื่อคล้ายกันก่อน (กันซ้ำ)
 *   OptionManagerModal = ป๊อป "จัดการ": ดูทั้งหมด + จำนวนสินค้าที่ใช้ · เพิ่ม · เปลี่ยนชื่อ · รวมตัวซ้ำ · ลบ (ถังขยะ + เตือนจำนวน) · ตั้งสี · ตั้งรหัสนำหน้า (ประเภท)
 *   ทุกการแก้ลง audit และกด "ย้อนกลับ" ได้จากแจ้งผลมุมจอ
 *   inlineManage (เลือกเปิด) = จัดการในดรอปดาวน์เลย: ช่องเพิ่มใหม่ล่างสุด · ดินสอเปลี่ยนชื่อ (Enter/✓) · ✕ ลบแล้วยืนยันในแถว (บอกจำนวนที่ใช้) · ห้ามลบจนเหลือ 0
 *     ไม่ส่ง = หน้าตาเหมือนเดิมทุกหน้า (มีลิงก์ "จัดการ…" เปิดป๊อป)
 *   ประเภท/หมวดย่อยของเทรนด์ (trend_type · trend_theme) = จัดการ 2 ชั้นที่ ./tree-manager (OptionTreeManager) · สิทธิ์ tasks.edit
 * สิทธิ์: สร้างใหม่ = products.edit · เปลี่ยนชื่อ/รวม/ลบ/ตั้งสี = products.options.manage
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ColorInput } from "@/components/color-picker";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { similarOptions, normName, type ItemKind } from "@/lib/count-new-product";
import { OPTION_CAPS, OPTION_KIND_LABEL, OPTION_KIND_LABEL_EN, chipStyle, isTrendKind, type OptionItem, type OptionKind } from "@/lib/option-kinds";

// ── โหลด + แคชต่อชนิด (ทุกช่องในหน้าใช้ชุดเดียวกัน · แก้ในป๊อปจัดการแล้วทุกช่องเห็นทันที) ──
type Store = { items: OptionItem[]; loaded: boolean; loading: Promise<void> | null; error?: string | null };
const stores: Partial<Record<OptionKind, Store>> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

async function loadKind(kind: OptionKind, force = false): Promise<void> {
  const st = (stores[kind] ??= { items: [], loaded: false, loading: null });
  if (st.loaded && !force) return;
  if (st.loading && !force) return st.loading;
  st.loading = apiFetch(`/api/options?kind=${kind}`).then((r) => r.json()).then((j) => {
    // โหลดพลาด = เก็บรายการเดิมไว้ + บอก error (หน้าจะได้ไม่โชว์ว่า "ว่าง" หลอก ๆ)
    st.error = j.error ? String(j.error) : null;
    if (!st.error || !st.loaded) st.items = (j.items ?? []) as OptionItem[];
    st.loaded = true;
  }).catch(() => { st.error = tr("เชื่อมต่อไม่ได้", "Couldn't connect"); }).finally(() => { st.loading = null; emit(); });
  return st.loading;
}
export function reloadOptions(kind: OptionKind) { return loadKind(kind, true); }

/** รายการตัวเลือกของชนิดนี้ (แคชร่วมกันทั้งหน้า) */
export function useOptions(kind: OptionKind): { items: OptionItem[]; loaded: boolean; error: string | null; reload: () => Promise<void> } {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f); void loadKind(kind);
    return () => { listeners.delete(f); };
  }, [kind]);
  const st = stores[kind];
  return { items: st?.items ?? [], loaded: !!st?.loaded, error: st?.error ?? null, reload: () => loadKind(kind, true) };
}

/** ส่งคำสั่งไป /api/options (ใช้ในของกลางชุดนี้ + หน้าที่มีคำสั่งเฉพาะ เช่น trend_assign) */
export async function postOp(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await apiFetch("/api/options", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `เซิร์ฟเวอร์ตอบผิดรูปแบบ (${res.status})` }));
  if (!res.ok || j.error) throw new Error(j.error || `ทำไม่สำเร็จ (${res.status})`);
  return j;
}
/** ย้อนกลับรายการจาก audit (ใช้กับปุ่ม "ย้อนกลับ" ในแจ้งผล) */
export async function undoOption(auditId: string, kind?: OptionKind) {
  await postOp({ op: "undo", audit_id: auditId, kind });
  if (kind) await reloadOptions(kind);
}
/** ติด/ถอดแท็กหลายรายการ (SKU จริง + สินค้าใหม่ในรอบนับ) — คืน audit_id ไว้ย้อน */
export async function bulkTag(p: { sku_ids?: string[]; new_item_ids?: string[]; add?: string[]; remove?: string[] }) {
  return postOp({ op: "bulk_tag", ...p }) as Promise<{ added: number; removed: number; new_items: number; audit_id: string | null }>;
}

export function OptionChip({ item, onRemove, small }: { item: Pick<OptionItem, "name" | "color">; onRemove?: () => void; small?: boolean }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full border ${small ? "px-1.5 py-0 text-[11px]" : "px-2 py-0.5 text-xs"}`} style={chipStyle(item.color)}>
      <span className="truncate">{item.name}</span>
      {onRemove && <button type="button" onClick={onRemove} aria-label={`เอา ${item.name} ออก`} className="opacity-60 hover:opacity-100"><Icon name="x" /></button>}
    </span>
  );
}

// ─────────────────────────── ช่องเลือก ───────────────────────────
type PickerProps = {
  kind: OptionKind;
  placeholder?: string;
  disabled?: boolean;
  /** กรองเฉพาะบางตัว (เช่น ประเภทเฉพาะวัตถุดิบ) */
  filter?: (it: OptionItem) => boolean;
  /** ตอนสร้างประเภทใหม่: เป็นวัตถุดิบหรือสินค้า */
  createKind?: ItemKind | null;
  /** ซ่อนลิงก์ "จัดการ" */
  noManage?: boolean;
  /** จัดการในดรอปดาวน์เลย (เพิ่ม/เปลี่ยนชื่อ/ลบ ในแถว) แทนลิงก์ "จัดการ…" — ไม่ส่ง = แบบเดิม */
  inlineManage?: boolean;
  /** ชั้นของแผงตัวเลือก (ค่าเริ่ม 400) — ใช้ในแผงข้าง ImageLightbox (ชั้น 9999) ให้ส่งค่าสูงกว่า */
  panelZ?: number;
  className?: string;
} & (
  | { multi?: false; value: string | null; onChange: (id: string | null, item: OptionItem | null) => void }
  | { multi: true; value: string[]; onChange: (ids: string[], items: OptionItem[]) => void }
);

export function OptionPicker(props: PickerProps) {
  const { kind, placeholder, disabled, filter, createKind, noManage, inlineManage, panelZ = 400, className } = props;
  const t = useT();
  const trend = isTrendKind(kind);
  const label = t(OPTION_KIND_LABEL[kind], OPTION_KIND_LABEL_EN[kind]);
  // ชนิดเดิม (สินค้า) โชว์ชื่อไทยเป็นหลักตามเดิม · เทรนด์สลับตามภาษา
  const nm = (it: OptionItem) => (trend ? t(it.name, it.name_en || it.name) : it.name);
  const toast = useToast();
  const { items } = useOptions(kind);
  const canCreate = usePermission(trend ? "tasks.edit" : "products.edit") && OPTION_CAPS[kind].create;
  const canManage = usePermission(trend ? "tasks.edit" : "products.options.manage");
  const im = useInlineManage(kind, !!inlineManage, createKind ?? null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState(false);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pool = useMemo(() => items.filter((it) => it.active && (!filter || filter(it))), [items, filter]);
  const selectedIds = props.multi ? props.value : props.value ? [props.value] : [];
  const selected = selectedIds.map((id) => items.find((x) => x.id === id) ?? { id, name: "…", active: true } as OptionItem);

  const nq = normName(q);
  const shown = useMemo(() => {
    const list = nq ? pool.filter((it) => [it.name, it.name_en ?? "", ...(it.aliases ?? [])].some((n) => normName(n).includes(nq))) : pool;
    return list.slice(0, 80);
  }, [pool, nq]);
  const similar = useMemo(() => (q.trim() ? similarOptions(q, pool, (it) => [it.name, it.name_en ?? "", ...(it.aliases ?? [])]) : []), [q, pool]);
  const exact = similar.find((h) => h.same)?.item ?? null;
  const nearNotShown = similar.filter((h) => !h.same && !shown.some((s) => s.id === h.item.id));

  const place = useCallback(() => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    const up = r.bottom + 320 > window.innerHeight && r.top > 320;
    setRect({ left: r.left, top: up ? r.top : r.bottom, width: Math.max(r.width, 240), up });
  }, []);
  useEffect(() => {
    if (!open) return;
    place();
    const onDoc = (e: MouseEvent) => { const t = e.target as Node; if (!boxRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false); };
    window.addEventListener("scroll", place, true); window.addEventListener("resize", place); document.addEventListener("mousedown", onDoc);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); document.removeEventListener("mousedown", onDoc); };
  }, [open, place]);

  const pick = (it: OptionItem) => {
    if (props.multi) {
      const has = props.value.includes(it.id);
      const ids = has ? props.value.filter((x) => x !== it.id) : [...props.value, it.id];
      props.onChange(ids, ids.map((id) => items.find((x) => x.id === id)).filter(Boolean) as OptionItem[]);
      setQ(""); inputRef.current?.focus();
    } else {
      props.onChange(it.id, it); setOpen(false); setQ("");
    }
  };
  const create = async () => {
    const name = q.trim();
    if (!name || busy) return;
    if (exact) { pick(exact); return; }
    setBusy(true);
    try {
      const j = await postOp({ op: "create", kind, name, item_kind: createKind ?? null });
      await reloadOptions(kind);
      const it = j.item as OptionItem | null;
      if (it) {
        pick(it);
        if (!j.existed && j.audit_id) toast.undo(t(`สร้าง${label} "${it.name}" แล้ว`, `Created ${label} "${it.name}"`), async () => { await undoOption(String(j.audit_id), kind); toast.success(t("ย้อนแล้ว", "Undone")); });
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : t("สร้างไม่สำเร็จ", "Couldn't create")); }
    finally { setBusy(false); }
  };
  const clear = (id: string) => {
    if (props.multi) { const ids = props.value.filter((x) => x !== id); props.onChange(ids, ids.map((x) => items.find((i) => i.id === x)).filter(Boolean) as OptionItem[]); }
    else props.onChange(null, null);
  };

  return (
    <div className={className}>
      <div ref={boxRef}
        onClick={() => { if (!disabled) { setOpen(true); inputRef.current?.focus(); } }}
        className={`flex min-h-10 w-full flex-wrap items-center gap-1 rounded-lg border px-2 py-1 text-sm ${disabled ? "bg-slate-50 text-slate-500" : "border-slate-200 bg-white focus-within:border-blue-400 focus-within:ring-1 focus-within:ring-blue-100"}`}>
        {props.multi
          ? selected.map((it) => <OptionChip key={it.id} item={{ ...it, name: nm(it) }} onRemove={disabled ? undefined : () => clear(it.id)} />)
          : selected[0] && !open && <span className="flex min-w-0 flex-1 items-center gap-1.5">
              {(kind === "tag" || kind === "type") && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: chipStyle(selected[0].color).color }} />}
              <span className="truncate">{nm(selected[0])}</span>
              {kind === "type" && selected[0].code_prefix && <span className="font-mono text-[11px] text-slate-400">{selected[0].code_prefix}</span>}
            </span>}
        {(props.multi || open || !selected[0]) && (
          <input ref={inputRef} value={q} disabled={disabled} onFocus={() => setOpen(true)}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); if (shown.length === 1 && !q.trim().length) pick(shown[0]); else if (exact) pick(exact); else if (q.trim() && canCreate) void create(); else if (shown[0]) pick(shown[0]); }
              if (e.key === "Escape") setOpen(false);
              if (e.key === "Backspace" && !q && props.multi && props.value.length) clear(props.value[props.value.length - 1]);
            }}
            placeholder={selected.length && props.multi ? "" : placeholder ?? t(`เลือก${label}`, `Choose ${label}`)}
            className="h-7 min-w-[80px] flex-1 bg-transparent outline-none" />
        )}
        {!props.multi && selected[0] && !disabled && !open && (
          <button type="button" onClick={(e) => { e.stopPropagation(); clear(selected[0].id); }} className="text-slate-400 hover:text-slate-600" aria-label={t("ล้าง", "Clear")}><Icon name="x" /></button>
        )}
        {/* ลูกศร ▾ ให้รู้ว่ากดเลือกได้ (เจ้าของขอ 2026-12-18 · ทุกหน้าที่ใช้ตัวเลือกกลางได้ตามด้วย) */}
        {!disabled && <Icon name="chevron-down" className={`ml-auto shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />}
      </div>
      {open && rect && typeof document !== "undefined" && createPortal(
        <div ref={panelRef} style={{ position: "fixed", left: rect.left, width: rect.width, ...(rect.up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.top + 4 }), zIndex: panelZ }}
          className="max-h-80 overflow-auto rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg">
          {q.trim() && !exact && nearNotShown.length > 0 && (
            <div className="mb-1 rounded bg-amber-50 px-2 py-1 text-[12px] text-amber-800">
              {t("มีชื่อคล้ายกันอยู่แล้ว ใช้ตัวนี้แทนไหม?", "A similar name exists. Use it instead?")}
              <div className="mt-1 flex flex-wrap gap-1">{nearNotShown.map((h) => <button key={h.item.id} type="button" onClick={() => pick(h.item)}><OptionChip item={h.item} /></button>)}</div>
            </div>
          )}
          {shown.map((it) => {
            const on = selectedIds.includes(it.id);
            if (inlineManage && im.editId === it.id) return (
              <div key={it.id} className="flex items-center gap-1 rounded bg-blue-50 px-1 py-1">
                <input autoFocus value={im.editName} onChange={(e) => im.setEditName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void im.saveRename(it); } if (e.key === "Escape") { e.stopPropagation(); im.cancel(); } }}
                  className="h-8 min-w-0 flex-1 rounded border border-blue-300 bg-white px-2 text-sm outline-none" />
                <button type="button" disabled={im.busy} onClick={() => void im.saveRename(it)} title="บันทึกชื่อ (Enter)" className="rounded p-1 text-emerald-700 hover:bg-emerald-50"><Icon name="check" /></button>
                <button type="button" onClick={im.cancel} title="ยกเลิก" className="rounded p-1 text-slate-400 hover:bg-slate-100"><Icon name="x" /></button>
              </div>
            );
            if (inlineManage && im.delId === it.id) return (
              <div key={it.id} className="flex flex-wrap items-center gap-1 rounded bg-red-50 px-2 py-1.5 text-[13px] text-red-700">
                <span className="min-w-0 flex-1">ลบ &ldquo;{it.name}&rdquo;?{im.usage == null ? " (กำลังนับ…)" : im.usage[it.id] ? ` ใช้อยู่ ${im.usage[it.id].toLocaleString("th-TH")} รายการ` : " ยังไม่มีรายการใช้"}</span>
                <button type="button" disabled={im.busy} onClick={() => void im.archive(it, pool.length)} className="rounded bg-red-600 px-2 py-0.5 text-[12px] text-white disabled:opacity-50">ลบ</button>
                <button type="button" onClick={im.cancel} className="rounded border border-red-200 bg-white px-2 py-0.5 text-[12px]">ยกเลิก</button>
              </div>
            );
            if (inlineManage) return (
              <div key={it.id} className={`group flex w-full items-center gap-1 rounded pr-1 hover:bg-slate-50 ${on ? "bg-blue-50" : ""}`}>
                <button type="button" onClick={() => pick(it)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left">
                  {props.multi ? <Icon name={on ? "square-check" : "square"} className={on ? "text-blue-600" : "text-slate-300"} />
                    : (kind === "tag" || kind === "type") ? <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: chipStyle(it.color).color }} /> : null}
                  <span className="min-w-0 flex-1 truncate">{it.name}</span>
                  {kind === "type" && it.code_prefix && <span className="font-mono text-[11px] text-slate-400">{it.code_prefix}</span>}
                </button>
                {canManage && <>
                  <button type="button" onClick={() => im.startRename(it)} title="เปลี่ยนชื่อ" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon name="pencil" /></button>
                  <button type="button" onClick={() => im.startDelete(it)} title="ลบ (เก็บเข้าถังขยะ · ย้อนได้)" className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600"><Icon name="x" /></button>
                </>}
              </div>
            );
            return (
              <button key={it.id} type="button" onClick={() => pick(it)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-50 ${on ? "bg-blue-50" : ""}`}>
                {props.multi ? <Icon name={on ? "square-check" : "square"} className={on ? "text-blue-600" : "text-slate-300"} />
                  : (kind === "tag" || kind === "type") ? <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: chipStyle(it.color).color }} /> : null}
                <span className="min-w-0 flex-1 truncate">{nm(it)}{!trend && it.name_en && it.name_en !== it.name && <span className="ml-1 text-[11px] text-slate-400">{it.name_en}</span>}</span>
                {kind === "type" && it.code_prefix && <span className="font-mono text-[11px] text-slate-400">{it.code_prefix}</span>}
                {it.group && kind !== "type" && <span className="truncate text-[11px] text-slate-400">{trend ? t(it.group, it.group_en || it.group) : it.group}</span>}
              </button>
            );
          })}
          {!shown.length && !q.trim() && <div className="px-2 py-3 text-center text-xs text-slate-400">{t(`ยังไม่มี${label}`, `No ${label} yet`)}</div>}
          {q.trim() && !exact && (canCreate
            ? <button type="button" onClick={() => void create()} disabled={busy} className="mt-1 flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-blue-700 hover:bg-blue-50">
                <Icon name={busy ? "refresh" : "plus"} className={busy ? "animate-spin" : ""} /> {t(`สร้าง${label}ใหม่`, `Create new ${label}`)} &ldquo;{q.trim()}&rdquo;
              </button>
            : <div className="px-2 py-1.5 text-[12px] text-slate-400">{trend && !OPTION_CAPS[kind].create ? t("ไม่พบ — เพิ่มหมวดใหม่ที่ปุ่ม \"จัดการประเภท\"", "Not found. Add it under \"Manage types\"")
                : OPTION_CAPS[kind].create ? t("ไม่มีสิทธิ์สร้างใหม่ — ขอหัวหน้าเพิ่มให้", "You can't create new ones. Ask a manager") : t("เพิ่มหน่วยใหม่ที่หน้า \"หน่วยนับ\"", "Add units on the Units page")}</div>)}
          {inlineManage && canCreate && (
            <div className="mt-1 flex items-center gap-1 border-t border-slate-100 pt-1.5">
              <input value={im.addName} onChange={(e) => im.setAddName(e.target.value)} placeholder={`ชื่อ${OPTION_KIND_LABEL[kind]}ใหม่`}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void im.add((it) => pick(it)); } }}
                className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-2 text-sm outline-none focus:border-blue-400" />
              <button type="button" disabled={im.busy || !im.addName.trim()} onClick={() => void im.add((it) => pick(it))} className="h-8 shrink-0 rounded border border-slate-200 px-2 text-[12px] text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="plus" /> เพิ่ม</button>
            </div>
          )}
          {!noManage && !inlineManage && !trend && (
            <button type="button" onClick={() => { setOpen(false); setManage(true); }} className="mt-1 flex w-full items-center gap-1 border-t border-slate-100 px-2 pt-1.5 pb-1 text-left text-[12px] text-slate-500 hover:text-slate-700">
              <Icon name="adjustments" /> จัดการ{OPTION_KIND_LABEL[kind]} (เปลี่ยนชื่อ · รวม · ลบ{OPTION_CAPS[kind].color ? " · ตั้งสี" : ""})
            </button>
          )}
        </div>, document.body)}
      {manage && <OptionManagerModal kind={kind} open={manage} onClose={() => setManage(false)} />}
    </div>
  );
}

// ── จัดการในดรอปดาวน์ (inlineManage) — ใช้ op เดิมของ /api/options (audit + ย้อนได้ทุกครั้ง) ──
function useInlineManage(kind: OptionKind, on: boolean, createKind: ItemKind | null) {
  const toast = useToast();
  const label = OPTION_KIND_LABEL[kind];
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [delId, setDelId] = useState<string | null>(null);
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  const [addName, setAddName] = useState("");
  const [busy, setBusy] = useState(false);
  const cancel = () => { setEditId(null); setDelId(null); };
  const undoToast = (msg: string, auditId: unknown) => {
    if (auditId) toast.undo(msg, async () => { await undoOption(String(auditId), kind); toast.success("ย้อนแล้ว"); }, { ms: 8000 });
    else toast.success(msg);
  };
  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    try { const j = await postOp({ kind, ...body }); await reloadOptions(kind); return j; }
    catch (e) { toast.error(e instanceof Error ? e.message : "ทำไม่สำเร็จ"); return null; }
    finally { setBusy(false); }
  };
  return {
    editId, editName, setEditName, delId, usage, addName, setAddName, busy, cancel,
    startRename: (it: OptionItem) => { setDelId(null); setEditId(it.id); setEditName(it.name); },
    startDelete: (it: OptionItem) => {
      setEditId(null); setDelId(it.id);
      if (!on) return;
      void apiFetch(`/api/options?kind=${kind}&usage=1`).then((r) => r.json())
        .then((j) => setUsage(Object.fromEntries(((j.items ?? []) as OptionItem[]).map((x) => [x.id, Number(x.usage ?? 0)])))).catch(() => setUsage({}));
    },
    saveRename: async (it: OptionItem) => {
      const name = editName.trim();
      if (!name || name === it.name) { cancel(); return; }
      const j = await run({ op: "rename", id: it.id, name });
      if (j) { cancel(); undoToast(`เปลี่ยนชื่อ${label}เป็น "${name}" แล้ว · รายการที่ใช้อยู่เปลี่ยนตาม`, j.audit_id); }
    },
    archive: async (it: OptionItem, activeCount: number) => {
      if (activeCount <= 1) { toast.warning(`ต้องเหลือ${label}อย่างน้อย 1 ตัว — เพิ่มตัวใหม่ก่อนแล้วค่อยลบ`); return; }
      const j = await run({ op: "archive", id: it.id });
      if (j) { cancel(); undoToast(`ลบ${label} "${it.name}" แล้ว (อยู่ในถังขยะ)`, j.audit_id); }
    },
    add: async (onPick: (it: OptionItem) => void) => {
      const name = addName.trim();
      if (!name) return;
      const j = await run({ op: "create", name, item_kind: createKind });
      const it = j?.item as OptionItem | null | undefined;
      if (it) { setAddName(""); onPick(it); if (!j?.existed) undoToast(`เพิ่ม${label} "${it.name}" แล้ว`, j?.audit_id); else toast.info(`มี "${it.name}" อยู่แล้ว — เลือกให้แล้ว`); }
    },
  };
}

// ─────────────────────────── ป๊อปจัดการ ───────────────────────────
export function OptionManagerModal({ kind, open, onClose }: { kind: OptionKind; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const canManage = usePermission("products.options.manage");
  const canCreate = usePermission("products.edit") && OPTION_CAPS[kind].create;
  const caps = OPTION_CAPS[kind];
  const label = OPTION_KIND_LABEL[kind];
  const [items, setItems] = useState<OptionItem[]>([]);
  const [archived, setArchived] = useState<OptionItem[]>([]);
  const [tab, setTab] = useState<"active" | "trash">("active");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<{ id: string; name: string; name_en: string; prefix: string } | null>(null);
  const [mergeFrom, setMergeFrom] = useState<OptionItem | null>(null);
  const [mergeInto, setMergeInto] = useState<string>("");
  const [del, setDel] = useState<OptionItem | null>(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  // ประเภท → แท็ก/หน่วยที่เติมให้อัตโนมัติ (2026-12-18)
  const [defs, setDefs] = useState<{ id: string; tags: string[]; uom: string | null } | null>(null);
  const tagOpts = useOptions("tag").items, uomOpts = useOptions("uom").items;
  const tagName = (id: string) => { const x = tagOpts.find((t) => t.id === id); return x ? tr(x.name, x.name_en || x.name) : null; };
  const uomName = (id: string | null | undefined) => { const x = id ? uomOpts.find((u) => u.id === id) : null; return x ? tr(x.name, x.name_en || x.name) : null; };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([
        apiFetch(`/api/options?kind=${kind}&usage=1`).then((r) => r.json()),
        apiFetch(`/api/options?kind=${kind}&archived=1`).then((r) => r.json()),
      ]);
      setItems((a.items ?? []) as OptionItem[]); setArchived((b.items ?? []) as OptionItem[]);
    } catch { toast.error("โหลดรายการไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, [kind, toast]);
  useEffect(() => { if (open) void load(); }, [open, load]);

  /** ทำคำสั่ง → โหลดใหม่ทั้งป๊อปและทุกช่องเลือก → แจ้งผลพร้อมปุ่มย้อนกลับ */
  const run = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const j = await postOp({ kind, ...body });
      await Promise.all([load(), reloadOptions(kind)]);
      if (j.audit_id) toast.undo(msg, async () => { await undoOption(String(j.audit_id), kind); await load(); toast.success("ย้อนแล้ว"); }, { ms: 8000 });
      else toast.success(msg);
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำไม่สำเร็จ"); return false; }
    finally { setBusy(false); }
  };

  // จับคู่ตัวที่ชื่อคล้ายกัน (เสนอรวม)
  const dupOf = useMemo(() => {
    const m = new Map<string, OptionItem>();
    for (const it of items) {
      const hit = similarOptions(it.name, items.filter((x) => x.id !== it.id), (x) => [x.name, x.name_en ?? ""], 1)[0];
      if (hit) m.set(it.id, hit.item);
    }
    return m;
  }, [items]);
  const list = (tab === "active" ? items : archived).filter((it) => !q.trim() || [it.name, it.name_en ?? "", it.group ?? ""].some((n) => normName(n).includes(normName(q))));
  const newSimilar = newName.trim() ? similarOptions(newName, items, (x) => [x.name, x.name_en ?? ""], 3) : [];

  return (
    <>
      <ERPModal open={open} onClose={onClose} title={`จัดการ${label}`} size="lg" defaultExpanded={false} zIndex={420}
        description={canManage ? "เปลี่ยนชื่อ · รวมตัวที่ซ้ำ · ลบ (เก็บเข้าถังขยะ) — ทุกอย่างกดย้อนกลับได้" : "ดูได้อย่างเดียว — เปลี่ยนชื่อ/รวม/ลบ ต้องมีสิทธิ์ \"จัดการตัวเลือก\""}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 p-0.5 text-sm">
              <button type="button" onClick={() => setTab("active")} className={`rounded-md px-3 py-1 ${tab === "active" ? "bg-slate-100 font-medium" : "text-slate-500"}`}>ใช้งาน ({items.length})</button>
              <button type="button" onClick={() => setTab("trash")} className={`rounded-md px-3 py-1 ${tab === "trash" ? "bg-slate-100 font-medium" : "text-slate-500"}`}><Icon name="trash" /> ถังขยะ ({archived.length})</button>
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ค้น${label}`} className="h-9 min-w-[160px] flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400" />
          </div>
          {tab === "active" && canCreate && (
            <div className="rounded-lg border border-dashed border-slate-300 p-2">
              <div className="flex gap-2">
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={`เพิ่ม${label}ใหม่`} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400"
                  onKeyDown={(e) => { if (e.key === "Enter" && newName.trim() && !newSimilar.some((h) => h.same)) void run({ op: "create", name: newName.trim() }, `เพิ่ม${label} "${newName.trim()}" แล้ว`).then((ok) => ok && setNewName("")); }} />
                <button type="button" disabled={busy || !newName.trim() || newSimilar.some((h) => h.same)} onClick={() => void run({ op: "create", name: newName.trim() }, `เพิ่ม${label} "${newName.trim()}" แล้ว`).then((ok) => ok && setNewName(""))}
                  className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white disabled:opacity-50"><Icon name="plus" /> เพิ่ม</button>
              </div>
              {newSimilar.length > 0 && <div className="mt-1 text-[12px] text-amber-700">{newSimilar.some((h) => h.same) ? "มีชื่อนี้อยู่แล้ว: " : "ชื่อคล้ายของเดิม: "}{newSimilar.map((h) => h.item.name).join(" · ")}</div>}
            </div>
          )}
          {loading ? <div className="py-8 text-center text-sm text-slate-400">กำลังโหลด…</div> : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {list.map((it) => {
                const dup = tab === "active" ? dupOf.get(it.id) : undefined;
                const editing = edit?.id === it.id;
                return (
                  <li key={it.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    {editing ? (
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <input autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="h-8 w-40 rounded border border-slate-300 px-2" aria-label="ชื่อ" />
                        {caps.nameEn && <input value={edit.name_en} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} placeholder="ชื่ออังกฤษ" className="h-8 w-36 rounded border border-slate-300 px-2" />}
                        {caps.prefix && <input value={edit.prefix} onChange={(e) => setEdit({ ...edit, prefix: e.target.value.toUpperCase() })} placeholder="รหัสนำหน้า SKU" className="h-8 w-32 rounded border border-slate-300 px-2 font-mono" />}
                        <button type="button" disabled={busy} onClick={async () => {
                          const ops: Promise<boolean>[] = [];
                          if (edit.name.trim() !== it.name || (caps.nameEn && edit.name_en.trim() !== (it.name_en ?? ""))) ops.push(run({ op: "rename", id: it.id, name: edit.name, ...(caps.nameEn ? { name_en: edit.name_en } : {}) }, `เปลี่ยนชื่อเป็น "${edit.name.trim()}" แล้ว`));
                          if (caps.prefix && edit.prefix.trim() !== (it.code_prefix ?? "")) ops.push(run({ op: "set_prefix", id: it.id, code_prefix: edit.prefix }, "ตั้งรหัสนำหน้าแล้ว"));
                          const r = await Promise.all(ops); if (r.every(Boolean)) setEdit(null);
                        }} className="h-8 rounded bg-blue-600 px-2 text-white"><Icon name="check" /> บันทึก</button>
                        <button type="button" onClick={() => setEdit(null)} className="h-8 rounded border border-slate-200 px-2">ยกเลิก</button>
                      </div>
                    ) : (
                      <>
                        <OptionChip item={it} />
                        {it.name_en && it.name_en !== it.name && <span className="text-[11px] text-slate-400">{it.name_en}</span>}
                        {caps.prefix && it.code_prefix && <span className="rounded bg-slate-100 px-1.5 font-mono text-[11px] text-slate-600">{it.code_prefix}</span>}
                        {it.group && <span className="text-[11px] text-slate-400">{it.group}</span>}
                        {kind === "type" && tab === "active" && ((it.default_tag_ids?.length ?? 0) > 0 || it.default_uom_id) && (
                          <span className="inline-flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
                            <Icon name="sparkles" className="text-blue-500" />
                            {(it.default_tag_ids ?? []).map((id) => tagName(id)).filter(Boolean).map((n) => <span key={n} className="rounded-full bg-blue-50 px-1.5 text-blue-700">{n}</span>)}
                            {uomName(it.default_uom_id) && <span className="rounded bg-slate-100 px-1.5">{uomName(it.default_uom_id)}</span>}
                          </span>
                        )}
                        {tab === "active" && <span className="text-[12px] text-slate-500">{it.usage == null ? "" : `ใช้ ${it.usage.toLocaleString("th-TH")} รายการ`}</span>}
                        {dup && <span className="text-[12px] text-amber-700">คล้าย &ldquo;{dup.name}&rdquo;</span>}
                        <span className="flex-1" />
                        {canManage && tab === "active" && (
                          <div className="flex items-center gap-0.5">
                            {dup && <button type="button" onClick={() => { setMergeFrom(it); setMergeInto(dup.id); }} className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[12px] text-amber-800"><Icon name="arrows-exchange" /> รวมเข้า {dup.name}</button>}
                            {caps.color && <ColorDot value={it.color ?? ""} onChange={(hex) => void run({ op: "set_color", id: it.id, color: hex || null }, `ตั้งสี "${it.name}" แล้ว`)} />}
                            {kind === "type" && <button type="button" title={tr("แท็ก + หน่วยที่เติมให้เมื่อเลือกประเภทนี้", "Tags + unit filled in when this type is picked")} onClick={() => setDefs({ id: it.id, tags: it.default_tag_ids ?? [], uom: it.default_uom_id ?? null })} className="p-1.5 text-slate-400 hover:text-blue-600"><Icon name="tags" /></button>}
                            <button type="button" title="เปลี่ยนชื่อ" onClick={() => setEdit({ id: it.id, name: it.name, name_en: it.name_en ?? "", prefix: it.code_prefix ?? "" })} className="p-1.5 text-slate-400 hover:text-blue-600"><Icon name="pencil" /></button>
                            <button type="button" title="รวมเข้ากับตัวอื่น" onClick={() => { setMergeFrom(it); setMergeInto(""); }} className="p-1.5 text-slate-400 hover:text-blue-600"><Icon name="arrows-exchange" /></button>
                            <button type="button" title="ลบ (เก็บเข้าถังขยะ)" onClick={() => setDel(it)} className="p-1.5 text-slate-400 hover:text-red-600"><Icon name="trash" /></button>
                          </div>
                        )}
                        {defs?.id === it.id && (
                          <div className="mt-1 w-full space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-2">
                            <div className="text-[12px] text-slate-600">{tr("เลือกประเภทนี้แล้วเติมให้อัตโนมัติ", "Filled in automatically when this type is picked")}</div>
                            <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
                              <div><div className="mb-1 text-[11px] text-slate-500">{tr("แท็ก", "Tags")}</div>
                                <OptionPicker kind="tag" multi noManage value={defs.tags} onChange={(ids) => setDefs({ ...defs, tags: ids })} /></div>
                              <div><div className="mb-1 text-[11px] text-slate-500">{tr("หน่วยเริ่มต้น", "Default unit")}</div>
                                <OptionPicker kind="uom" noManage value={defs.uom} onChange={(id) => setDefs({ ...defs, uom: id })} /></div>
                            </div>
                            <div className="flex justify-end gap-2">
                              <button type="button" onClick={() => setDefs(null)} className="h-8 rounded border border-slate-200 bg-white px-2 text-sm">{tr("ยกเลิก", "Cancel")}</button>
                              <button type="button" disabled={busy} onClick={async () => {
                                const ok = await run({ op: "set_type_defaults", id: it.id, default_tag_ids: defs.tags, default_uom_id: defs.uom }, tr(`ตั้งค่า "${it.name}" แล้ว`, `Saved "${it.name_en || it.name}"`));
                                if (ok) setDefs(null);
                              }} className="h-8 rounded bg-blue-600 px-2 text-sm text-white disabled:opacity-50"><Icon name="check" /> {tr("บันทึก", "Save")}</button>
                            </div>
                          </div>
                        )}
                        {canManage && tab === "trash" && <button type="button" disabled={busy} onClick={() => void run({ op: "restore", id: it.id }, `กู้ "${it.name}" คืนแล้ว`)} className="rounded border border-slate-200 px-2 py-0.5 text-[12px]"><Icon name="arrow-back-up" /> กู้คืน</button>}
                      </>
                    )}
                  </li>
                );
              })}
              {!list.length && <li className="px-3 py-6 text-center text-sm text-slate-400">{tab === "trash" ? "ถังขยะว่าง" : "ไม่พบ"}</li>}
            </ul>
          )}
          {kind === "uom" && <p className="text-[12px] text-slate-500">หน่วยมาจากระบบเดิม — เพิ่มหน่วยใหม่และดูประวัติการรวมที่หน้า <a href="/master/uoms" className="text-blue-600 underline">หน่วยนับ</a></p>}
        </div>
      </ERPModal>

      {/* รวม */}
      <ERPModal open={!!mergeFrom} onClose={() => setMergeFrom(null)} title={`รวม${label}`} size="sm" zIndex={430}
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setMergeFrom(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
          <button type="button" disabled={!mergeInto || busy} onClick={async () => {
            const into = items.find((x) => x.id === mergeInto);
            const ok = await run({ op: "merge", from_id: mergeFrom?.id, into_id: mergeInto }, `รวม "${mergeFrom?.name}" เข้า "${into?.name}" แล้ว`);
            if (ok) setMergeFrom(null);
          }} className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white disabled:opacity-50">รวม</button>
        </div>}>
        {mergeFrom && (
          <div className="space-y-2 text-sm">
            <p>ย้ายสินค้าทั้งหมดที่ใช้ <OptionChip item={mergeFrom} /> ({mergeFrom.usage ?? 0} รายการ) ไปเป็น:</p>
            <select value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} className="h-10 w-full rounded-lg border border-slate-200 px-2">
              <option value="">— เลือกตัวที่จะเก็บไว้ —</option>
              {items.filter((x) => x.id !== mergeFrom.id).map((x) => <option key={x.id} value={x.id}>{x.name}{x.usage != null ? ` (${x.usage})` : ""}</option>)}
            </select>
            <p className="text-[12px] text-slate-500">ตัวเดิมเข้าถังขยะ · กดย้อนกลับได้จากแจ้งผลหลังรวม{kind === "color" ? " · ชื่อสีบน SKU ที่ใช้สีนี้จะเปลี่ยนตามด้วย" : ""}</p>
          </div>
        )}
      </ERPModal>

      <ConfirmDialog open={!!del} onClose={() => setDel(null)} variant="danger" confirmText="ลบ (เก็บเข้าถังขยะ)"
        title={`ลบ${label} "${del?.name ?? ""}"?`}
        message={del && (del.usage ?? 0) > 0
          ? <>มีสินค้าใช้อยู่ <b>{del.usage?.toLocaleString("th-TH")} รายการ</b> — ลบแล้วจะไม่โชว์ให้เลือกอีก แต่สินค้าที่ใช้อยู่ไม่ถูกแก้ · ถ้าซ้ำกับตัวอื่น แนะนำกด &ldquo;รวม&rdquo; แทน · กู้คืนได้จากถังขยะ</>
          : "ยังไม่มีสินค้าใช้ · กู้คืนได้จากถังขยะ"}
        onConfirm={() => { const it = del; setDel(null); if (it) void run({ op: "archive", id: it.id }, `ลบ "${it.name}" แล้ว`); }} />
    </>
  );
}

function ColorDot({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  return <span title="ตั้งสี" className="inline-flex scale-90"><ColorInput value={value} onChange={onChange} allowText={false} /></span>;
}

/**
 * ชิปเลือกหลายอันของ "กลุ่มแท็กเดียว" (เช่น สถานะการใช้: ขายออนไลน์ · ใช้บ่อย …) — แตะชิป = ติด/ถอด · ของกลาง 2026-12-18
 *   ข้อมูล = แท็กกลาง (product_families ในกลุ่ม groupName) · value = id แท็กทั้งหมดของสินค้า (ตัวนี้แตะเฉพาะ id ในกลุ่ม)
 *   เพิ่มตัวเลือกใหม่ในกลุ่มได้ที่ปุ่ม "+" · แก้ชื่อ/สี/ลบ (เก็บถังกู้ได้) ที่ "จัดการ" = OptionManagerModal ตัวเดิม
 *   ใช้คู่กับ OptionPicker kind="tag" ให้ส่ง filter={notInGroup(groupName)} กันชิปซ้ำในช่องแท็ก
 */
export const notInGroup = (groupName: string) => (it: OptionItem) => it.group !== groupName && !String(it.group ?? "").startsWith(`${groupName} ›`);

export function OptionGroupChips({ groupName, value, onChange, disabled }: {
  groupName: string; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean;
}) {
  const toast = useToast();
  const { items } = useOptions("tag");
  const canCreate = usePermission("products.edit");
  const canManage = usePermission("products.options.manage");
  const inGroup = useMemo(() => items.filter((it) => it.active !== false && !notInGroup(groupName)(it)), [items, groupName]);
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState(false);
  const on = new Set(value);
  const toggle = (id: string) => onChange(on.has(id) ? value.filter((x) => x !== id) : [...value, id]);
  const add = async () => {
    const name = (adding ?? "").trim();
    const gid = inGroup[0]?.group_id ?? null;
    if (!name || busy) return;
    if (!gid) { toast.error(tr("ยังไม่มีกลุ่มนี้ — เพิ่มที่ตัวจัดการแท็ก", "This group doesn't exist yet — add it in the tag manager")); return; }
    setBusy(true);
    try {
      const j = await postOp({ op: "create", kind: "tag", name, group_id: gid });
      await reloadOptions("tag");
      const it = j.item as OptionItem | null;
      if (it) onChange([...value, it.id]);
      setAdding(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {inGroup.map((it) => {
        const sel = on.has(it.id);
        const st = chipStyle(it.color);
        return (
          <button key={it.id} type="button" disabled={disabled} onClick={() => toggle(it.id)} aria-pressed={sel}
            className="inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs transition disabled:opacity-50"
            style={sel ? { background: it.color || "#334155", borderColor: it.color || "#334155", color: "#fff" } : { background: "transparent", borderColor: st.borderColor, color: st.color }}>
            {sel && <Icon name="check" />}{tr(it.name, it.name_en || it.name)}
          </button>
        );
      })}
      {!disabled && canCreate && (adding === null
        ? <button type="button" onClick={() => setAdding("")} className="inline-flex h-7 items-center rounded-full border border-dashed border-slate-300 px-2 text-xs text-slate-500 hover:bg-slate-50" aria-label={tr("เพิ่มตัวเลือก", "Add option")}><Icon name="plus" /></button>
        : <span className="inline-flex items-center gap-1">
            <input autoFocus value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } if (e.key === "Escape") setAdding(null); }}
              placeholder={tr("ชื่อใหม่", "New name")} className="h-7 w-32 rounded-full border border-slate-300 px-2.5 text-xs outline-none focus:border-blue-400" />
            <button type="button" disabled={busy || !adding.trim()} onClick={() => void add()} className="h-7 rounded-full bg-slate-800 px-2.5 text-xs text-white disabled:opacity-40">{tr("เพิ่ม", "Add")}</button>
            <button type="button" onClick={() => setAdding(null)} className="text-slate-400 hover:text-slate-600" aria-label={tr("ยกเลิก", "Cancel")}><Icon name="x" /></button>
          </span>)}
      {!disabled && canManage && (
        <button type="button" onClick={() => setManage(true)} className="ml-auto inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"><Icon name="settings" /> {tr("จัดการ", "Manage")}</button>
      )}
      {manage && <OptionManagerModal kind="tag" open onClose={() => { setManage(false); void reloadOptions("tag"); }} />}
    </div>
  );
}

/**
 * เปลี่ยนประเภท → เติมแท็กที่ประเภทใหม่ผูกไว้ + ถอดแท็กที่ระบบเติมจากประเภทเก่า (แท็กที่ผู้ใช้เลือกเองไม่แตะ) · 2026-12-18
 *   auto = id แท็กที่ระบบเติมให้ (เก็บไว้ในฟอร์มเพื่อรู้ว่าตัวไหนถอดได้)
 */
export function swapTypeTags(next: OptionItem | null, tags: string[], auto: string[]) {
  const want = next?.default_tag_ids ?? [];
  const removed = auto.filter((id) => !want.includes(id) && tags.includes(id));
  const kept = tags.filter((id) => !removed.includes(id));
  const added = want.filter((id) => !kept.includes(id));
  const nextAuto = [...new Set([...auto.filter((id) => want.includes(id) && kept.includes(id)), ...added])];
  return { tags: [...kept, ...added], auto: nextAuto, added, removed };
}

const typeStatsCache = new Map<string, Promise<{ id: string; pct: number }[]>>();
/** ชิป "ประเภทนี้มักใช้" — นับจากสินค้าเดิมของประเภทนี้ (ไม่ใช้ AI) · กดชิป = เพิ่มแท็ก */
export function TypeTagSuggest({ typeId, value, onAdd, disabled, exclude }: {
  typeId: string | null | undefined; value: string[]; onAdd: (id: string) => void; disabled?: boolean; exclude?: (it: OptionItem) => boolean;
}) {
  const { items } = useOptions("tag");
  const [top, setTop] = useState<{ id: string; pct: number }[]>([]);
  useEffect(() => {
    if (!typeId) { setTop([]); return; }
    let live = true;
    let p = typeStatsCache.get(typeId);
    if (!p) {
      p = postOp({ op: "type_tag_stats", kind: "type", id: typeId }).then((j) => ((j.top ?? []) as { id: string; pct: number }[])).catch(() => []);
      typeStatsCache.set(typeId, p);
    }
    void p.then((r) => { if (live) setTop(r); });
    return () => { live = false; };
  }, [typeId]);
  const show = top.filter((x) => x.pct >= 10 && !value.includes(x.id))
    .map((x) => ({ ...x, it: items.find((i) => i.id === x.id && i.active !== false) }))
    .filter((x): x is { id: string; pct: number; it: OptionItem } => !!x.it && !(exclude?.(x.it)))
    .slice(0, 4);
  if (!show.length || disabled) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <span className="text-[10px] text-slate-400">{tr("ประเภทนี้มักใช้", "Often used with this type")}</span>
      {show.map((x) => (
        <button key={x.id} type="button" onClick={() => onAdd(x.id)} title={`${x.pct}%`}
          className="h-6 rounded-full border border-dashed border-blue-300 px-2 text-[11px] text-blue-700 hover:bg-blue-50">+ {tr(x.it.name, x.it.name_en || x.it.name)}</button>
      ))}
    </div>
  );
}
