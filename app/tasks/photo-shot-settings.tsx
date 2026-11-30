"use client";

/**
 * ⚙️ เช็กลิสต์รูปถ่ายต่อหมวดกลางสำหรับลงขาย — /tasks/settings แท็บ "เช็กลิสต์รูปถ่าย" (เจ้าของเลือก 2026-11-30)
 * ซ้าย = หมวดกลาง (31) · ขวา = ช็อตของหมวด: ชื่อ · บังคับ/ไม่บังคับ · คำอธิบาย · รูปตัวอย่างหลายรูป (ImageAttachKeys: ลากวาง/วาง/ถ่าย)
 * ลากจัดลำดับ (SortableList) · แก้/ลบ (ย้อนกลับได้จากแจ้งผลมุมจอ) · คัดลอกจากหมวดอื่น
 * บันทึกทันที → ui_config photo_shot_lists (ประวัติการแก้ลง audit ที่ /api/ui-config) · กติกา lib/photo-shots
 * ล่างสุด: Parent ที่ยังไม่มีหมวดกลาง → ป๊อปเดิม "ตั้งหมวดกลางให้หลายสินค้า" (BulkCategoryDialog) — ย้อนกลับได้
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useDragReorder, DragHandle, moveItem } from "@/components/sortable-list";
import { ImageAttachKeys } from "@/components/image-attach";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { r2ImageUrl } from "@/lib/r2-image";
import { cleanShotLists, newShotId, SHOT_LISTS_KEY, type ShotDef, type ShotLists } from "@/lib/photo-shots";

const BulkCategoryDialog = dynamic(() => import("@/components/platform-listing/bulk-category-dialog").then((m) => m.BulkCategoryDialog), { ssr: false });

type Cat = { id: string; name: string };

let listsCache: Promise<ShotLists> | null = null;
/** รายการช็อต (แคชในหน้า) — ลิ้นชักงานใช้ร่วม */
export function loadShotListsClient(force = false): Promise<ShotLists> {
  if (!listsCache || force) {
    listsCache = apiFetch(`/api/ui-config?key=${SHOT_LISTS_KEY}`).then((r) => r.json()).then((j) => cleanShotLists(j?.value)).catch(() => cleanShotLists(null));
  }
  return listsCache;
}

export function PhotoShotSettings() {
  const t = useT();
  const toast = useToast();
  const [cats, setCats] = useState<Cat[] | null>(null);
  const [lists, setLists] = useState<ShotLists | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [copyFrom, setCopyFrom] = useState("");
  const [saving, setSaving] = useState(false);
  const listsRef = useRef<ShotLists | null>(null); listsRef.current = lists;

  const load = useCallback(() => {
    setErr(null);
    Promise.all([
      apiFetch("/api/platform-central-categories").then((r) => r.json()),
      loadShotListsClient(true),
    ]).then(([c, l]) => {
      const cs = ((c?.data ?? []) as Cat[]).map((x) => ({ id: String(x.id), name: String(x.name) }));
      setCats(cs); setLists(l);
      setSel((s) => s ?? cs.find((x) => l.byCategory[x.id]?.length)?.id ?? cs[0]?.id ?? null);
    }).catch(() => setErr(t("โหลดไม่สำเร็จ", "Couldn't load")));
  }, [t]);
  useEffect(() => { load(); }, [load]);

  /** บันทึกทั้งก้อน · undoMsg = โชว์ปุ่มย้อนกลับ (คืนค่าก่อนแก้) */
  const save = async (next: ShotLists, msg: string, undo = false) => {
    const prev = listsRef.current;
    setLists(next); setSaving(true);
    try {
      const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: SHOT_LISTS_KEY, value: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      listsCache = Promise.resolve(next);
      if (undo && prev) toast.undo(msg, () => save(prev, t("ย้อนกลับแล้ว", "Undone")));
      else toast.success(msg);
    } catch (e) {
      setLists(prev);
      toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed"));
    } finally { setSaving(false); }
  };

  const shots = useMemo(() => (sel && lists ? lists.byCategory[sel] ?? [] : []), [sel, lists]);
  const setShots = (list: ShotDef[], msg: string, undo = false) => {
    const cur = listsRef.current; if (!cur || !sel) return;
    const bc = { ...cur.byCategory };
    if (list.length) bc[sel] = list; else delete bc[sel];
    void save({ byCategory: bc }, msg, undo);
  };
  const curShots = () => (sel ? listsRef.current?.byCategory[sel] ?? [] : []);
  const patchShot = (id: string, p: Partial<ShotDef>, msg = t("บันทึกแล้ว", "Saved")) => setShots(curShots().map((s) => (s.id === id ? { ...s, ...p } : s)), msg);
  const addShot = () => {
    const id = newShotId(curShots().map((s) => s.id));
    setShots([...curShots(), { id, label: t("ช็อตใหม่", "New shot"), required: true, ref_keys: [] }], t("เพิ่มช็อตแล้ว", "Shot added"));
    setEditId(id);
  };
  const delShot = (s: ShotDef) => setShots(curShots().filter((x) => x.id !== s.id), t(`ลบ "${s.label}" แล้ว`, `Deleted "${s.label}"`), true);
  const drag = useDragReorder((from, to) => setShots(moveItem(curShots(), from, to), t("จัดลำดับแล้ว", "Reordered")));

  const doCopy = async () => {
    if (!copyFrom || !sel || !lists) return;
    const src = lists.byCategory[copyFrom] ?? [];
    if (!src.length) return;
    const srcName = cats?.find((c) => c.id === copyFrom)?.name ?? "";
    let mode: "replace" | "append" = "replace";
    if (curShots().length) {
      const ok = await askConfirm({ title: t("หมวดนี้มีช็อตอยู่แล้ว", "This category already has shots"), message: t(`กด "แทนที่" = ใช้รายการของ ${srcName} แทนทั้งหมด · กด "ยกเลิก" แล้วเลือกใหม่ได้ (ย้อนกลับได้จากแจ้งผลมุมจอ)`, `"Replace" uses ${srcName}'s list instead · undo is available afterwards`), confirmText: t("แทนที่", "Replace") });
      if (!ok) return;
    } else mode = "append";
    const taken = new Set<string>();
    const copied = src.map((s) => { const id = newShotId([...taken]); taken.add(id); return { ...s, id }; });
    setShots(mode === "replace" ? copied : [...curShots(), ...copied], t(`คัดลอกจาก ${srcName} แล้ว`, `Copied from ${srcName}`), true);
    setCopyFrom("");
  };

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!cats || !lists) return <LoadingState />;
  const shown = cats.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const selName = cats.find((c) => c.id === sel)?.name ?? "";
  const withLists = cats.filter((c) => c.id !== sel && (lists.byCategory[c.id]?.length ?? 0) > 0);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{t("เช็กลิสต์รูปถ่าย", "Photo shot checklist")}</h3>
        <p className="text-xs text-slate-500">{t("ตั้งช็อตที่ต้องถ่ายต่อ \"หมวดกลางสำหรับลงขาย\" · งานที่ผูก Parent SKU จะขึ้นเช็กลิสต์ตามหมวดของ Parent ให้เอง · ช็อตบังคับนับเข้า \"ความพร้อมสินค้า\"", "Set the shots to take per central listing category · tasks linked to a Parent SKU show the checklist for its category · required shots count toward product readiness")}</p>
      </div>

      <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
        {/* หมวด */}
        <div className="rounded-lg border border-slate-200 bg-white p-2 md:max-h-[560px] md:overflow-y-auto">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหมวด…", "Search categories…")} className="mb-1.5 h-8 w-full rounded-md border border-slate-200 px-2 text-xs" />
          {/* มือถือ: เลือกจากรายการแบบเลื่อนแนวนอน */}
          <div className="flex gap-1 overflow-x-auto md:block md:space-y-0.5">
            {shown.map((c) => {
              const n = lists.byCategory[c.id]?.length ?? 0;
              return (
                <button key={c.id} type="button" onClick={() => { setSel(c.id); setEditId(null); }}
                  className={`flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs md:w-full ${sel === c.id ? "bg-violet-50 text-violet-700 font-medium" : "text-slate-700 hover:bg-slate-50"}`}>
                  <span className="truncate">{c.name}</span>
                  <span className={`ml-auto shrink-0 text-[10px] ${n ? "text-slate-500" : "text-slate-300"}`}>{n ? n : t("ยังไม่ตั้ง", "not set")}</span>
                </button>
              );
            })}
            {!shown.length && <p className="px-2 py-3 text-xs text-slate-400">{t("ไม่พบหมวด", "No category found")}</p>}
          </div>
        </div>

        {/* ช็อตของหมวด */}
        <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
          {!sel ? <EmptyState title={t("ยังไม่มีหมวดกลาง", "No central categories yet")} hint={t("เพิ่มหมวดกลางได้ในช่องเลือกหมวดของ Parent SKU", "Add one from the category picker on a Parent SKU")} /> : <>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-semibold text-slate-800">{selName}</span>
              {withLists.length > 0 && (
                <span className="flex items-center gap-1">
                  <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="h-8 max-w-[180px] rounded-md border border-slate-200 px-1.5 text-xs">
                    <option value="">{t("คัดลอกจากหมวด…", "Copy from…")}</option>
                    {withLists.map((c) => <option key={c.id} value={c.id}>{c.name} ({lists.byCategory[c.id].length})</option>)}
                  </select>
                  {copyFrom && <button type="button" disabled={saving} onClick={() => void doCopy()} className="h-8 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50"><Icon value="i:copy" /> {t("คัดลอก", "Copy")}</button>}
                </span>
              )}
              <button type="button" disabled={saving} onClick={addShot} className="h-8 rounded-md bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700"><Icon value="i:plus" /> {t("เพิ่มช็อต", "Add shot")}</button>
            </div>

            {!shots.length ? (
              <EmptyState title={t("หมวดนี้ยังไม่ตั้งเช็กลิสต์", "No checklist for this category yet")} hint={t("กด \"เพิ่มช็อต\" หรือคัดลอกจากหมวดอื่น · ยังไม่ตั้ง = งานของหมวดนี้ไม่ขึ้นเช็กลิสต์ และไม่นับข้อถ่ายรูปครบ", "Add a shot or copy from another category · until set, tasks in this category show no checklist")} />
            ) : (
              <div className="divide-y divide-slate-100">
                {shots.map((s, i) => (
                  <div key={s.id} {...drag.rowProps(i)} className={`py-1.5 ${drag.rowCls(i)}`}>
                    <div className="flex items-center gap-2">
                      <DragHandle {...drag.handleProps(i)} title={t("ลากจัดลำดับ", "Drag to reorder")} />
                      <div className="flex shrink-0 gap-1">
                        {s.ref_keys.slice(0, 2).map((k) => <ImageThumbnail key={k} url={r2ImageUrl(k, 160)} size={32} enlargeable />)}
                        {!s.ref_keys.length && <span className="flex h-8 w-8 items-center justify-center rounded border border-dashed border-slate-300 text-slate-300" title={t("ยังไม่มีรูปตัวอย่าง", "No reference photo yet")}><Icon value="i:photo" /></span>}
                        {s.ref_keys.length > 2 && <span className="self-center text-[10px] text-slate-400">+{s.ref_keys.length - 2}</span>}
                      </div>
                      <button type="button" onClick={() => setEditId(editId === s.id ? null : s.id)} className="min-w-0 flex-1 text-left">
                        <div className="truncate text-sm text-slate-800">{s.label}</div>
                        {s.hint && <div className="truncate text-[11px] text-slate-400">{s.hint}</div>}
                      </button>
                      <button type="button" disabled={saving} onClick={() => patchShot(s.id, { required: !s.required })}
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${s.required ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-500"}`}
                        title={t("กดสลับ บังคับ / ไม่บังคับ", "Toggle required")}>{s.required ? t("บังคับ", "Required") : t("ไม่บังคับ", "Optional")}</button>
                      <button type="button" onClick={() => setEditId(editId === s.id ? null : s.id)} className="shrink-0 p-1 text-slate-400 hover:text-violet-600" aria-label={t("แก้", "Edit")}><Icon value="i:edit" /></button>
                      <button type="button" disabled={saving} onClick={() => delShot(s)} className="shrink-0 p-1 text-slate-400 hover:text-red-600" aria-label={t("ลบ", "Delete")}><Icon value="i:trash" /></button>
                    </div>
                    {editId === s.id && <ShotEditor shot={s} disabled={saving} onSave={(p) => patchShot(s.id, p)} />}
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-400"><Icon value="i:arrow-back-up" /> {t("ลบ/คัดลอกทับแล้วกด \"ย้อนกลับ\" ที่แจ้งผลมุมจอได้ · ทุกการแก้ลงประวัติ", "Delete/copy can be undone from the toast · every change is logged")}</p>
          </>}
        </div>
      </div>

      <MissingCategoryBox />
    </div>
  );
}

/** แก้ชื่อ/คำอธิบาย (บันทึกเมื่อกดบันทึก) + รูปตัวอย่าง (บันทึกทันทีที่แนบ/ลบ) */
function ShotEditor({ shot, disabled, onSave }: { shot: ShotDef; disabled: boolean; onSave: (p: Partial<ShotDef>) => void }) {
  const t = useT();
  const [label, setLabel] = useState(shot.label);
  const [hint, setHint] = useState(shot.hint ?? "");
  useEffect(() => { setLabel(shot.label); setHint(shot.hint ?? ""); }, [shot.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = label.trim() !== shot.label || hint.trim() !== (shot.hint ?? "");
  return (
    <div className="ml-7 mt-2 space-y-2 rounded-lg bg-slate-50 p-2.5">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-[11px] text-slate-500">{t("ชื่อช็อต", "Shot name")}
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800" />
        </label>
        <label className="block text-[11px] text-slate-500">{t("คำอธิบายสั้น (ไม่บังคับ)", "Short hint (optional)")}
          <input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={200} placeholder={t("เช่น วางตรง ไม่เอียง", "e.g. straight on, no tilt")} className="mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800" />
        </label>
      </div>
      {dirty && (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { setLabel(shot.label); setHint(shot.hint ?? ""); }} className="h-7 rounded-md px-2 text-xs text-slate-500 hover:bg-white">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={disabled || !label.trim()} onClick={() => onSave({ label: label.trim(), hint: hint.trim() || undefined })} className="h-7 rounded-md bg-violet-600 px-3 text-xs font-medium text-white disabled:opacity-50">{t("บันทึก", "Save")}</button>
        </div>
      )}
      <div>
        <div className="mb-1 text-[11px] text-slate-500">{t("รูปตัวอย่าง (หลายรูปได้ · คนถ่ายจะเห็นข้างช่องถ่ายรูป)", "Reference photos (several allowed · shown next to the capture box)")}</div>
        <ImageAttachKeys value={shot.ref_keys} onChange={(keys) => onSave({ ref_keys: keys.slice(0, 12) })} folder="photo-shot-refs" disabled={disabled} />
      </div>
    </div>
  );
}

/** Parent ที่ยังไม่มีหมวดกลาง (ข้อ 13) → เลือกแล้วตั้งหมวดทีเดียวด้วยป๊อปเดิม · ย้อนกลับได้ */
function MissingCategoryBox() {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<{ id: string; code: string; name: string }[] | null>(null);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [dlg, setDlg] = useState(false);
  const load = useCallback(() => {
    apiFetch("/api/photo-shots/missing-category").then((r) => r.json()).then((j) => { setRows(j.data ?? []); setTotal(j.total ?? 0); }).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!rows || !total) return null;
  const sel = rows.filter((r) => picked.has(r.id));
  const undoSet = async (ids: string[]) => {
    await apiFetch("/api/product-platforms", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set_platform_category: true, parent_sku_ids: ids, platform_category_id: null }) });
    load();
  };
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 text-left text-xs">
        <Icon value="i:alert-triangle" className="text-amber-600" />
        <span className="font-medium text-amber-800">{t(`Parent ที่ยังไม่มีหมวดกลางสำหรับลงขาย ${total.toLocaleString()} ตัว`, `${total.toLocaleString()} Parent SKUs have no central listing category`)}</span>
        <span className="text-amber-700/70">{t("— ไม่ขึ้นเช็กลิสต์รูปถ่าย", "— no photo checklist")}</span>
        <Icon value={open ? "i:chevron-up" : "i:chevron-down"} className="ml-auto text-amber-700" />
      </button>
      {open && (
        <div className="mt-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1"><input type="checkbox" checked={sel.length === rows.length} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /> {t("เลือกทั้งหมดที่แสดง", "Select all shown")}</label>
            <span className="text-slate-500">{t(`เลือก ${sel.length}`, `${sel.length} selected`)}</span>
            <button type="button" disabled={!sel.length} onClick={() => setDlg(true)} className="ml-auto h-7 rounded-md bg-violet-600 px-3 font-medium text-white disabled:opacity-40">{t("ตั้งหมวดกลาง…", "Set category…")}</button>
          </div>
          <div className="grid max-h-64 gap-x-3 overflow-y-auto sm:grid-cols-2">
            {rows.map((r) => (
              <label key={r.id} className="flex items-center gap-2 py-0.5 text-xs text-slate-700">
                <input type="checkbox" checked={picked.has(r.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} />
                <span className="font-mono">{r.code}</span><span className="truncate text-slate-500">{r.name}</span>
              </label>
            ))}
          </div>
          {total > rows.length && <p className="mt-1 text-[11px] text-slate-400">{t(`แสดง ${rows.length} ตัวล่าสุด — ตั้งแล้วรายการจะลดลง`, `Showing latest ${rows.length}`)}</p>}
        </div>
      )}
      <BulkCategoryDialog open={dlg} rows={sel} platformName={t("ทุกร้าน", "every shop")} onClose={() => setDlg(false)}
        onDone={(msg) => { const ids = sel.map((r) => r.id); setDlg(false); setPicked(new Set()); load(); toast.undo(msg, () => undoSet(ids)); }} />
    </div>
  );
}
