"use client";

// ============================================================
// แม่แบบการ์ด · ฟอนต์ · ถังขยะแม่แบบ — หัวข้อในหน้า คำสั่งพิเศษ › ตั้งค่า (สิทธิ์ order_ops.manage)
// สเปก 6 ธ.ค. 1.8-1.9 (เจ้าของเลือก 2026-12-06 + ข้อเสนอ 3):
//   - ลบได้ทุกใบ รวมใบในตัว → ถังขยะแม่แบบ (กู้คืนได้เสมอ) · ถูกใช้ในการ์ดเก่า → เตือนก่อน (การ์ดเก่าเก็บหน้าตาตัวเอง เปิด/พิมพ์ซ้ำได้)
//   - เลื่อนลำดับได้ทุกใบ ไม่ต้องกดแก้ก่อน: ลากด้ามจับ ⋮⋮ (ข้ามกลุ่มได้) + ปุ่ม ▲▼ · บันทึกอัตโนมัติ + ย้อนกลับในแจ้งผล
//   - ย้ายกลุ่มจากเมนู "ย้ายไปกลุ่ม…" · เลข 1, 2, 3 = ลำดับที่พนักงานเห็นตอนเลือกการ์ด
//   - ปุ่มต่อใบเหมือนกันทุกใบ: แก้ / ทำสำเนา / ย้ายกลุ่ม / ลบ (+ คืนค่าเดิม ถ้าเป็นในตัวที่แก้แล้ว)
//   - ชนิดการ์ด (ธรรมดา/พิเศษ) = ป้ายอ่านอย่างเดียว เปลี่ยนในหน้าแก้เท่านั้น (เอาปุ่ม "เป็นพิเศษ/เป็นธรรมดา" ออก)
//   แม่แบบในตัวที่ถูกลบ/เลื่อน = สร้าง "ฉบับแทน" ให้ในฐานข้อมูล (API materializeBuiltin) · ทุกการกระทำลงประวัติ
// API /api/order-gift-cards · กติกา lib/gift-card-design
// ============================================================

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Popover } from "@/components/popover";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { CardPreview, useCardFonts, type UploadedFont } from "@/components/card-designer";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { acceptsMessage, foldLine, groupTemplates, isFolded, isSpecialTemplate, type CardDoc } from "@/lib/gift-card-design";

type Tpl = { id: string; name: string; brand_id: string | null; doc: CardDoc; is_default: boolean; is_special?: boolean | null; builtin: boolean; group?: string | null; sort_order?: number; replaces_builtin?: string | null; updated_at: string | null; updated_by_name: string | null; deleted_at: string | null };
type Font = UploadedFont & { format: string; size_bytes: number | null };
const NO_GROUP = "ไม่มีกลุ่ม";

async function gcJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง");
  return j;
}
const post = <T = Record<string, unknown>,>(body: Record<string, unknown>) => gcJson<T>("/api/order-gift-cards", { method: "POST", body: JSON.stringify(body) });
const del = (body: Record<string, unknown>) => gcJson<{ ids?: string[] }>("/api/order-gift-cards", { method: "DELETE", body: JSON.stringify(body) });

/** แม่แบบการ์ด — part = หัวข้อไหนในหน้าตั้งค่า · reloadKey เปลี่ยน = โหลดใหม่ · onChanged = แจ้งหัวข้ออื่น (ถังขยะ ↔ รายการ) */
export function GiftTemplates({ part = "templates", reloadKey = 0, onChanged }: { part?: "templates" | "fonts" | "trash"; reloadKey?: number; onChanged?: () => void }) {
  if (part === "fonts") return <BrandFonts />;
  if (part === "trash") return <TemplateTrash reloadKey={reloadKey} onChanged={onChanged} />;
  return <TemplateList reloadKey={reloadKey} onChanged={onChanged} />;
}

function TemplateList({ reloadKey, onChanged }: { reloadKey: number; onChanged?: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [tpls, setTpls] = useState<Tpl[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kind, setKind] = useState<"" | "msg" | "fixed" | "fold" | "special">("");
  const [drag, setDrag] = useState<{ id: string; group: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);   // id ใบที่ลากมาวางทับ / "g:กลุ่ม" = ท้ายกลุ่ม
  const [busy, setBusy] = useState(false);
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;

  const load = useCallback(async () => {
    setErr(null);
    try { setTpls((await gcJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates")).templates); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load, reloadKey]);
  const changed = () => { void load(); onChangedRef.current?.(); };

  const groups = tpls ? groupTemplates(tpls.filter((t) => !t.builtin), tpls.filter((t) => t.builtin)) : [];
  const groupNames = groups.map((g) => g.group);
  // ลำดับมีผลแค่ภายในกลุ่ม → เริ่มที่ 0 ทุกครั้ง (10, 20, 30…) ย้อนกลับได้ตรงตัว
  const baseOf = (_items: Tpl[]) => 0;

  /** บันทึกลำดับใหม่ของกลุ่ม (ส่ง id ในตัวได้ — API สร้างฉบับแทนให้) · คืน map id ในตัว → id ใหม่ */
  const saveOrder = async (group: string, ids: string[], base: number) => (await post<{ map: Record<string, string> }>({ action: "template_order", group, ids, base })).map ?? {};

  /** ย้ายใบ id ไปกลุ่ม toGroup ตำแหน่ง toIndex (ไม่ใส่ = ท้ายกลุ่ม) — ย้อนกลับได้ */
  const moveTo = async (id: string, toGroup: string, toIndex?: number) => {
    if (busy) return;
    const src = groups.find((g) => g.items.some((t) => t.id === id));
    if (!src) return;
    const dest = groups.find((g) => g.group === toGroup) ?? { group: toGroup, items: [] as Tpl[] };
    const srcBefore = src.items.map((t) => t.id);
    const destBefore = dest.items.map((t) => t.id);
    const destNext = destBefore.filter((x) => x !== id);
    const at = toIndex == null ? destNext.length : Math.max(0, Math.min(toIndex, destNext.length));
    destNext.splice(at, 0, id);
    if (src.group === toGroup && destNext.join() === destBefore.join()) return;
    setBusy(true);
    try {
      const destBase = baseOf(dest.items);
      const map = await saveOrder(toGroup, destNext, destBase);
      const m = (x: string) => map[x] ?? x;
      let srcMap: Record<string, string> = {};
      const srcBase = baseOf(src.items);
      if (src.group !== toGroup) srcMap = await saveOrder(src.group, srcBefore.filter((x) => x !== id).map(m), srcBase).catch(() => ({}));
      changed();
      const t = tpls?.find((x) => x.id === id);
      toast.undo(src.group === toGroup ? `เลื่อน "${t?.name ?? ""}" แล้ว` : `ย้าย "${t?.name ?? ""}" ไปกลุ่ม ${toGroup} แล้ว`, async () => {
        const mm = (x: string) => srcMap[x] ?? map[x] ?? x;
        if (src.group !== toGroup) await saveOrder(toGroup, destBefore.map(mm), destBase);
        await saveOrder(src.group, srcBefore.map(mm), srcBase);
        changed();
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const moveToNewGroup = async (id: string) => {
    const to = (await askText({ title: "ย้ายไปกลุ่มใหม่", message: "ชื่อกลุ่มใหม่", required: true, confirmText: "ย้าย" }))?.trim();
    if (to) void moveTo(id, to);
  };
  const copy = async (t: Tpl) => {
    try { const j = await post<{ id: string }>({ action: "template_copy", from: t.id }); router.push(`/order-ops/gift-cards/template?id=${j.id}`); }
    catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (t: Tpl) => {
    let cards = 0;
    try { cards = (await gcJson<{ cards: number }>(`/api/order-gift-cards?view=template_usage&ids=${encodeURIComponent(t.id)}`)).cards; } catch { /* นับไม่ได้ = ไม่เตือน */ }
    if (cards > 0 && !(await askConfirm({
      title: `ลบแม่แบบ "${t.name}"?`,
      message: `แม่แบบนี้ใช้กับการ์ดไปแล้ว ${cards.toLocaleString("th-TH")} ใบ — การ์ดเก่ายังเปิดและพิมพ์ซ้ำได้ตามเดิม (เก็บหน้าตาไว้ในการ์ดแล้ว) · ใบใหม่จะเลือกแม่แบบนี้ไม่ได้ · กู้คืนได้จากถังขยะแม่แบบ`,
      confirmText: "ย้ายลงถังขยะ", variant: "danger",
    }))) return;
    try {
      const r = await del({ kind: "template", ids: [t.id] });
      changed();
      toast.undo(`ย้าย "${t.name}" ลงถังขยะแล้ว`, async () => { await del({ kind: "template", ids: r.ids ?? [t.id], restore: true }); changed(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const resetBuiltin = async (t: Tpl) => {
    try {
      const r = await post<{ builtin: string }>({ action: "template_reset_builtin", id: t.id });
      changed();
      toast.undo(`คืนค่าเดิม "${t.name}" แล้ว (ฉบับที่แก้อยู่ในถังขยะ)`, async () => { await post({ action: "template_unreset", id: t.id, builtin: r.builtin }); changed(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const renameGroup = async (from: string) => {
    const to = (await askText({ title: "เปลี่ยนชื่อกลุ่ม", message: "ชื่อกลุ่มใหม่ (ทุกแม่แบบในกลุ่มย้ายตาม)", initial: from, required: true, confirmText: "เปลี่ยนชื่อ" }))?.trim();
    if (!to || to === from) return;
    try {
      await post({ action: "template_group_rename", from, to });
      changed();
      toast.undo(`เปลี่ยนชื่อกลุ่มเป็น "${to}" แล้ว`, async () => { await post({ action: "template_group_rename", from: to, to: from }); changed(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  // ── ลาก-วาง (ด้ามจับ ⋮⋮) ──
  const onDrop = (e: DragEvent, group: string, index?: number) => {
    e.preventDefault(); e.stopPropagation();
    const d = drag; setDrag(null); setOver(null);
    if (d) void moveTo(d.id, group, index);
  };

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!tpls) return <LoadingState />;
  const pass = (t: Tpl) => (kind === "msg" ? acceptsMessage(t.doc) : kind === "fixed" ? !acceptsMessage(t.doc) : kind === "fold" ? isFolded(t.doc) : kind === "special" ? isSpecialTemplate(t) : true);
  const iconBtn = "inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30";
  const textBtn = "inline-flex h-7 items-center rounded-md border border-slate-200 px-2 text-[12px] hover:bg-slate-50";
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-slate-500">ออกแบบครั้งเดียว ใบต่อไปพนักงานแก้แค่ข้อความ · ลากด้ามจับ ⋮⋮ หรือกด ▲▼ เพื่อเลื่อนลำดับ (บันทึกเอง ย้อนได้) · เลข 1, 2, 3 = ลำดับที่พนักงานเห็นตอนเลือกการ์ด</p>
        <Popover align="right" panelClassName="w-64 p-1.5 text-[13px]" trigger={(toggle) => <button type="button" onClick={toggle} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:plus" /> ออกแบบแม่แบบใหม่</button>}>
          {() => (
            <div className="space-y-0.5">
              <Link href="/order-ops/gift-cards/template" className="block rounded px-2 py-1.5 hover:bg-slate-50"><b className="font-medium">การ์ดแผ่นเดียว</b><span className="block text-[11px] text-slate-500">ขนาด A6 / นามบัตร / กำหนดเอง</span></Link>
              <Link href="/order-ops/gift-cards/template?new=fold-side" className="block rounded px-2 py-1.5 hover:bg-slate-50"><b className="font-medium">การ์ดพับ A6 · พับข้าง</b><span className="block text-[11px] text-slate-500">กระดาษ A5 พับครึ่ง เปิดแบบหนังสือ · ข้อความลูกค้าอยู่ด้านใน</span></Link>
              <Link href="/order-ops/gift-cards/template?new=fold-top" className="block rounded px-2 py-1.5 hover:bg-slate-50"><b className="font-medium">การ์ดพับ A6 · พับบน</b><span className="block text-[11px] text-slate-500">กระดาษ A5 พับครึ่ง เปิดขึ้น · ข้อความลูกค้าอยู่ด้านใน</span></Link>
            </div>
          )}
        </Popover>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {([["", "ทั้งหมด"], ["msg", "ใส่ข้อความได้"], ["fixed", "ข้อความตายตัว"], ["fold", "การ์ดพับ"], ["special", "การ์ดพิเศษ"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`h-7 rounded-full border px-3 text-[12px] ${kind === k ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
        ))}
        {kind && <span className="self-center text-[11px] text-slate-400">กำลังกรองอยู่ — กด &quot;ทั้งหมด&quot; เพื่อเลื่อนลำดับ</span>}
      </div>
      {groups.map(({ group, items }) => {
        const shown = items.filter(pass);
        if (!shown.length && kind) return null;
        return (
          <div key={group}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(`g:${group}`); } }}
            onDrop={(e) => onDrop(e, group)}
            className={`mb-4 rounded-xl border bg-white p-3 transition-colors ${over === `g:${group}` && drag ? "border-violet-300 bg-violet-50/30" : "border-slate-200"}`}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Icon value="i:folder" />
              <b className="text-sm font-semibold text-slate-800">{group}</b>
              <span className="text-[12px] text-slate-400">{items.length} แบบ</span>
              <span className="flex-1" />
              {group !== NO_GROUP && items.some((t) => !t.builtin) && <button type="button" onClick={() => void renameGroup(group)} className={textBtn}>เปลี่ยนชื่อกลุ่ม</button>}
              <Link href={`/order-ops/gift-cards/template?group=${encodeURIComponent(group === NO_GROUP ? "" : group)}`} className={`${textBtn} gap-1 text-slate-600`}><Icon value="i:plus" /> เพิ่มในกลุ่มนี้</Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {shown.map((t) => {
                const i = items.indexOf(t);
                const editedBuiltin = !!t.replaces_builtin;
                return (
                  <div key={t.id}
                    onDragOver={(e) => { if (drag && drag.id !== t.id) { e.preventDefault(); e.stopPropagation(); setOver(t.id); } }}
                    onDrop={(e) => onDrop(e, group, i)}
                    className={`rounded-lg border p-2 transition ${drag?.id === t.id ? "opacity-40" : ""} ${over === t.id && drag ? "border-violet-400 ring-2 ring-violet-200" : "border-slate-200"}`}>
                    <CardPreview doc={t.doc} maxHeight={130} marks fold={foldLine(t.doc)} />
                    <div className="mt-2 flex items-center gap-1.5">
                      {!kind && (
                        <span draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.id); setDrag({ id: t.id, group }); }} onDragEnd={() => { setDrag(null); setOver(null); }}
                          title="ลากเพื่อเลื่อนลำดับ / ย้ายกลุ่ม" aria-label="ลากเพื่อเลื่อนลำดับ" className="cursor-grab text-slate-400 hover:text-slate-600 active:cursor-grabbing"><Icon value="i:grip-vertical" /></span>
                      )}
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-50 text-[11px] font-medium text-violet-700">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-800" title={t.name}>{t.name}</span>
                      {!kind && <>
                        <button type="button" disabled={busy || i === 0} onClick={() => void moveTo(t.id, group, i - 1)} aria-label="เลื่อนขึ้น" title="เลื่อนขึ้น" className={iconBtn}><Icon value="i:chevron-up" /></button>
                        <button type="button" disabled={busy || i === items.length - 1} onClick={() => void moveTo(t.id, group, i + 1)} aria-label="เลื่อนลง" title="เลื่อนลง" className={iconBtn}><Icon value="i:chevron-down" /></button>
                      </>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {acceptsMessage(t.doc) ? <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">ใส่ข้อความได้</span> : <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">ข้อความตายตัว</span>}
                      {isFolded(t.doc) && <span className="rounded-full bg-sky-50 px-1.5 text-[10px] text-sky-700">การ์ดพับ A6</span>}
                      {/* ชนิดการ์ด = ป้ายอ่านอย่างเดียว เปลี่ยนในหน้า "แก้" (สเปก 1.9) */}
                      {isSpecialTemplate(t) ? <span className="rounded-full bg-violet-100 px-1.5 text-[10px] font-medium text-violet-800" title="เปลี่ยนชนิดในหน้าแก้">การ์ดพิเศษ</span> : <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500" title="เปลี่ยนชนิดในหน้าแก้">การ์ดธรรมดา</span>}
                      {t.builtin && <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">ในตัว</span>}
                      {editedBuiltin && <span className="rounded bg-amber-50 px-1.5 text-[10px] text-amber-700">ในตัว · แก้แล้ว</span>}
                      {t.is_default && <span className="rounded bg-emerald-50 px-1.5 text-[10px] text-emerald-700">หลัก</span>}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Link href={`/order-ops/gift-cards/template?id=${encodeURIComponent(t.id)}`} className={textBtn}>แก้</Link>
                      <button type="button" onClick={() => void copy(t)} className={textBtn}>ทำสำเนา</button>
                      <Popover align="right" panelClassName="w-52 p-1 text-[13px]" trigger={(toggle) => <button type="button" onClick={toggle} className={textBtn}>ย้ายกลุ่ม…</button>}>
                        {(close) => (
                          <div className="max-h-64 overflow-y-auto">
                            {groupNames.filter((g) => g !== group).map((g) => <button key={g} type="button" onClick={() => { close(); void moveTo(t.id, g); }} className="block w-full rounded px-2 py-1.5 text-left hover:bg-slate-50">{g}</button>)}
                            <button type="button" onClick={() => { close(); void moveToNewGroup(t.id); }} className="block w-full rounded px-2 py-1.5 text-left text-violet-700 hover:bg-violet-50">+ กลุ่มใหม่…</button>
                          </div>
                        )}
                      </Popover>
                      {editedBuiltin && <button type="button" onClick={() => void resetBuiltin(t)} className="h-7 rounded-md border border-amber-200 px-2 text-[12px] text-amber-700 hover:bg-amber-50">คืนค่าเดิม</button>}
                      <button type="button" onClick={() => void remove(t)} className="h-7 rounded-md border border-rose-200 px-2 text-[12px] text-rose-600 hover:bg-rose-50">ลบ</button>
                    </div>
                  </div>
                );
              })}
              {drag && drag.group !== group && <div className="flex min-h-[4rem] items-center justify-center rounded-lg border-2 border-dashed border-violet-200 text-[12px] text-violet-500">วางที่นี่ = ย้ายมากลุ่มนี้</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** ถังขยะแม่แบบ — หัวข้อของตัวเองในหน้าตั้งค่า (ข้อเสนอ 3) · กู้คืนได้เสมอ */
function TemplateTrash({ reloadKey, onChanged }: { reloadKey: number; onChanged?: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Tpl[] | null>(null);
  const load = useCallback(async () => {
    try { setRows((await gcJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates&trash=1")).templates); }
    catch (e) { toast.error((e as Error).message); setRows([]); }
  }, [toast]);
  useEffect(() => { void load(); }, [load, reloadKey]);
  const restore = async (t: Tpl) => {
    try {
      await del({ kind: "template", ids: [t.id], restore: true });
      void load(); onChanged?.();
      toast.undo(`กู้ "${t.name}" คืนแล้ว`, async () => { await del({ kind: "template", ids: [t.id] }); void load(); onChanged?.(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  if (!rows) return <LoadingState />;
  if (!rows.length) return <p className="rounded-lg bg-slate-50 p-3 text-[12px] text-slate-500">ถังขยะแม่แบบว่าง</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {rows.map((t) => (
        <div key={t.id} className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="opacity-60"><CardPreview doc={t.doc} maxHeight={90} fold={foldLine(t.doc)} /></div>
          <p className="mt-1.5 truncate text-[12px] font-medium text-slate-700" title={t.name}>{t.name}</p>
          <p className="text-[11px] text-slate-400">{t.replaces_builtin ? "แม่แบบในตัว · " : ""}ลบเมื่อ {t.deleted_at ? formatDateTime(t.deleted_at) : "—"}</p>
          <button type="button" onClick={() => void restore(t)} className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[12px] text-sky-700 hover:bg-slate-50"><Icon value="i:arrow-back-up" /> กู้คืน</button>
        </div>
      ))}
    </div>
  );
}

/** ฟอนต์ของแบรนด์ — อัปโหลด .ttf/.otf/.woff/.woff2 ใช้ในตัวออกแบบการ์ด */
function BrandFonts() {
  const toast = useToast();
  const [fonts, setFonts] = useState<Font[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fontRef = useRef<HTMLInputElement>(null);
  useCardFonts(fonts ?? []);
  const load = useCallback(async () => {
    try { setFonts((await gcJson<{ fonts: Font[] }>("/api/order-gift-cards?view=fonts")).fonts); }
    catch (e) { toast.error((e as Error).message); setFonts([]); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  const remove = async (f: Font) => {
    try {
      await del({ kind: "font", ids: [f.id] });
      void load();
      toast.undo(`ลบฟอนต์ "${f.name}" แล้ว`, async () => { await del({ kind: "font", ids: [f.id], restore: true }); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", f);
      const res = await apiFetch("/api/order-gift-cards/fonts", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "อัปโหลดไม่สำเร็จ");
      toast.success(`เพิ่มฟอนต์ "${j.font.name}" แล้ว`); void load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); if (fontRef.current) fontRef.current.value = ""; }
  };
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-slate-500">อัปโหลดไฟล์ .ttf / .otf / .woff / .woff2 (ไม่เกิน 4 MB) แล้วเลือกใช้ในตัวออกแบบได้ทันที · มีฟอนต์ Google ให้ 20 แบบอยู่แล้ว</p>
        <button type="button" disabled={busy} onClick={() => fontRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:upload" /> {busy ? "กำลังอัปโหลด…" : "อัปโหลดฟอนต์"}</button>
        <input ref={fontRef} type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {!fonts ? <LoadingState /> : fonts.length === 0 ? <p className="rounded-lg bg-slate-50 p-3 text-[12px] text-slate-500">ยังไม่มีฟอนต์ของแบรนด์</p> : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {fonts.map((f) => (
            <div key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
              <span className="min-w-0 flex-1 truncate text-lg" style={{ fontFamily: `'gcf-${f.id.replace(/[^a-z0-9]/gi, "").slice(0, 32)}', sans-serif` }}>{f.name} สวัสดี Aa</span>
              <span className="text-[11px] text-slate-400">{f.format}</span>
              <button type="button" onClick={() => void remove(f)} className="text-[12px] text-rose-600 hover:underline">ลบ</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
