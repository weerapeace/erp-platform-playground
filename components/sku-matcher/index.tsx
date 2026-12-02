"use client";

/**
 * ตัวจับคู่สินค้า (ของกลาง) — SkuMatchDialog · เจ้าของเลือก 2026-12-01 ข้อ 1, 2, 3
 *   ป๊อปจับคู่ "รหัสจากที่อื่น" (รหัสบนร้าน / รหัสในไฟล์ BigSeller / รายการออเดอร์) ↔ SKU ในระบบ ใช้ได้ทุกหน้า
 *   - ยืนยันตามที่ระบบเดา · เลือก SKU เอง (SkuPicker กลาง) · ไม่ต้องจับคู่ (ถ้าหน้านั้นรองรับ)
 *   - ＋ สร้าง SKU ใหม่ (ระบบยังไม่มี เช่น ร้านมี MGN188-03L แต่ระบบมีแค่ MGN188-03):
 *       ฟอร์ม SKU กลาง (SkuFormModal) กรอกให้ล่วงหน้าโดยคัดลอกจาก SKU ที่ใกล้สุด → บันทึกแล้วจับคู่ทันที
 *   - สร้างครบทุกไซซ์ของสีนั้น (S/M/L…) ทีเดียว ผ่านตัวสร้าง SKU กลาง /api/skus/variant-matrix แล้วจับคู่ให้
 * ไม่บันทึกการจับคู่เอง — ผู้เรียกส่ง onMatch (บันทึกลงที่ของหน้านั้น เช่น marketplace_sku_mappings)
 * ใช้ที่: หน้าสต็อกขายออนไลน์ (แท็บจับคู่รหัสร้าน) · หน้าซิงค์สต๊อก BigSeller (MatchSkuModal)
 * กติกา lib/sku-matcher · ทะเบียน lib/shared-parts-registry ("sku-matcher")
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { SkuFormModal } from "@/components/sku-form-modal";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { sizeOfCode, nameWithSize, validateNewCodes } from "@/lib/sku-matcher";

export type SkuMatchSuggestion = { sku_id: string; code: string; color?: string | null; confidence?: string | null; why?: string | null };
export type SkuMatchItem = {
  /** รหัสจากที่อื่นที่ต้องจับคู่ (เช่น MGN188-03L) */
  code: string;
  /** ชื่อตัวเลือก/ชื่อสินค้าจากที่อื่น (ช่วยตัดสินใจ · ใช้หาไซซ์) */
  label?: string | null;
  /** ที่มา (เช่น "Shopee · Louis Montini") */
  source?: string | null;
  suggestion?: SkuMatchSuggestion | null;
  /** SKU ที่จับคู่อยู่ตอนนี้ (ถ้ามี) */
  current?: { sku_id: string; code: string } | null;
};
/** รหัสพี่น้องไซซ์ (สีเดียวกัน · ยังไม่จับคู่) ให้สร้างพร้อมกัน */
export type SkuMatchSibling = { code: string; label?: string | null };

type BaseSku = { id: string; code: string; parent_sku_id: string | null; name_th: string | null; color_th: string | null; color: string | null; list_price: number | null; raw: Record<string, unknown> };

// ค่าว่างคงที่ — ห้ามใช้ `= []` ใน parameter (สร้างใหม่ทุกรอบ → useEffect([item, siblings]) วนไม่จบ เมื่อหน้าไม่ส่ง siblings)
const NO_SIBLINGS: SkuMatchSibling[] = [];

export function SkuMatchDialog({ item, siblings = NO_SIBLINGS, onClose, onMatch, onMatchMany, onIgnore, onUnmatch, title }: {
  item: SkuMatchItem | null;
  siblings?: SkuMatchSibling[];
  onClose: () => void;
  /** บันทึกการจับคู่ของหน้าที่เรียก (โยน error = โชว์ในป๊อป) */
  onMatch: (skuId: string, skuCode: string) => Promise<void>;
  /** สร้างหลายไซซ์แล้วจับคู่หลายรหัสพร้อมกัน (ไม่ส่ง = ซ่อนตัวเลือกสร้างครบทุกไซซ์) */
  onMatchMany?: (pairs: { code: string; sku_id: string; sku_code: string }[]) => Promise<void>;
  /** "ไม่ต้องจับคู่" (ไม่ส่ง = ซ่อนปุ่ม) */
  onIgnore?: () => Promise<void>;
  /** "ยกเลิกจับคู่" ของคู่ที่มีอยู่ (ไม่ส่ง = ซ่อน) */
  onUnmatch?: () => Promise<void>;
  title?: string;
}) {
  const { can } = useAuth();
  const canCreate = can("products.create");
  const [pick, setPick] = useState<SkuPickerValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [base, setBase] = useState<BaseSku | null>(null);
  const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [many, setMany] = useState<Set<string>>(new Set());

  // SKU ต้นแบบ = ตัวที่ระบบเดา (ใช้คัดลอกข้อมูลตอนสร้างใหม่)
  useEffect(() => {
    setPick(null); setErr(null); setBase(null); setForm(null);
    setMany(new Set([item?.code ?? "", ...siblings.map((s) => s.code)].filter(Boolean)));
    const id = item?.suggestion?.sku_id;
    if (!id) return;
    apiFetch(`/api/master-v2/skus/${id}`).then((r) => r.json()).then((j) => {
      const d = (j.data ?? null) as Record<string, unknown> | null;
      if (d) setBase({ id: String(d.id), code: String(d.code ?? ""), parent_sku_id: (d.parent_sku_id as string) ?? null, name_th: (d.name_th as string) ?? null, color_th: (d.color_th as string) ?? null, color: (d.color as string) ?? null, list_price: d.list_price == null ? null : Number(d.list_price), raw: d });
    }).catch(() => { /* ไม่มีต้นแบบ = สร้างจากฟอร์มว่าง */ });
  }, [item, siblings]);

  const size = useMemo(() => (item ? sizeOfCode(item.code, base?.code ?? item.suggestion?.code ?? null, item.label) : null), [item, base]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  /** ฟอร์ม SKU กลาง กรอกให้ล่วงหน้า (คัดลอกจากต้นแบบ · รหัส/บาร์โค้ด = รหัสใหม่ · ชื่อ + ไซซ์) */
  const openCreate = () => {
    if (!item) return;
    const src = base?.raw ?? {};
    const { id: _i, created_at: _c, updated_at: _u, ...rest } = src as Record<string, unknown>;
    void _i; void _c; void _u;
    setForm({ ...rest, code: item.code, barcode: item.code, name_th: nameWithSize((src.name_th as string) ?? item.label ?? null, size) ?? item.code });
  };

  /** สร้างครบทุกไซซ์ที่ติ๊ก ผ่านตัวสร้าง SKU กลาง (variant-matrix) แล้วจับคู่ */
  const createMany = () => run(async () => {
    if (!base?.parent_sku_id || !onMatchMany) throw new Error("ต้องมี SKU ต้นแบบที่อยู่ในรุ่น (Parent) ก่อน");
    const codes = [...many];
    const errs = validateNewCodes(codes); if (errs.length) throw new Error(errs.join(" · "));
    const all = [{ code: item!.code, label: item!.label }, ...siblings];
    const rows = all.filter((s) => many.has(s.code)).map((s) => {
      const sz = sizeOfCode(s.code, base.code, s.label ?? null);
      return { code: s.code, color: base.color_th ?? base.color ?? "", dim2_value: sz ?? "", dim2_code: sz ?? "", list_price: base.list_price, name_th: nameWithSize(base.name_th ?? base.code, sz) };
    });
    const r = await apiFetch("/api/skus/variant-matrix", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_sku_id: base.parent_sku_id, dimension2_name: "ไซซ์", rows }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || "สร้าง SKU ไม่สำเร็จ");
    const skus = (j.skus ?? []) as { id: string; code: string }[];
    const pairs = rows.map((x) => { const s = skus.find((k) => k.code === x.code); return s ? { code: x.code, sku_id: s.id, sku_code: s.code } : null; }).filter((x): x is { code: string; sku_id: string; sku_code: string } => !!x);
    if (!pairs.length) throw new Error("ไม่ได้ SKU กลับมา — ลองใหม่");
    await onMatchMany(pairs);
  });

  if (!item) return null;
  const sug = item.suggestion;
  return (
    <>
      <ERPModal open={!form} onClose={() => !busy && onClose()} title={title ?? `จับคู่ ${item.code}`} size="md" description={[item.source, item.label].filter(Boolean).join(" · ") || undefined}
        footer={<div className="flex justify-end"><button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ปิด</button></div>}>
        <div className="space-y-4 text-sm">
          {item.current && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">จับคู่อยู่ตอนนี้: <span className="font-mono text-slate-700">{item.current.code}</span>
              {onUnmatch && <button type="button" disabled={busy} onClick={() => void run(onUnmatch)} className="rounded border border-rose-200 px-2 py-px text-rose-600 hover:bg-rose-50">ยกเลิกจับคู่</button>}
            </p>
          )}
          {sug && (
            <section className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs text-slate-500">ระบบเดาว่าเป็น</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <span className="font-mono text-slate-800">{sug.code}</span>{sug.color && <span className="text-xs text-slate-500">{sug.color}</span>}
                {sug.confidence && <span className="rounded bg-amber-50 px-1.5 py-px text-[11px] text-amber-800">{sug.confidence}</span>}
                {sug.why && <span className="text-[11px] text-slate-400">{sug.why}</span>}
                <button type="button" disabled={busy} onClick={() => void run(() => onMatch(sug.sku_id, sug.code))} className="ml-auto h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">ยืนยัน = ใช้ {sug.code}</button>
              </div>
              {size && <p className="mt-1 text-[11px] text-slate-400">ยืนยัน = ไซซ์ {size} ใช้ยอดร่วมกับ {sug.code} (ไม่แยกสต็อก)</p>}
            </section>
          )}

          {canCreate && (
            <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Icon value="i:plus" />
                <b className="text-slate-800">ระบบยังไม่มี {item.code}?</b>
                <button type="button" disabled={busy} onClick={openCreate} className="ml-auto h-8 rounded-lg border border-blue-300 bg-white px-3 text-xs text-blue-700 hover:bg-blue-50 disabled:opacity-50">＋ สร้าง SKU ใหม่ {item.code}</button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">{base ? `ฟอร์มกรอกให้ก่อน คัดลอกจาก ${base.code} (รุ่น สี ราคา รูป)` : "เปิดฟอร์ม SKU กลาง"}{size ? ` · ไซซ์ ${size} ใส่ในชื่อ` : ""} · บันทึกแล้วจับคู่ให้ทันที · SKU ใหม่ต้องนับสต็อกแยก</p>
              {onMatchMany && base?.parent_sku_id && siblings.length > 0 && (
                <div className="mt-2 border-t border-blue-100 pt-2">
                  <div className="text-xs font-medium text-slate-700">หรือสร้างครบทุกไซซ์ของสีนี้ที่อยู่บนร้าน แล้วจับคู่ให้</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {[{ code: item.code, label: item.label }, ...siblings].map((s) => (
                      <label key={s.code} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs">
                        <input type="checkbox" checked={many.has(s.code)} onChange={(e) => setMany((m) => { const n = new Set(m); if (e.target.checked) n.add(s.code); else n.delete(s.code); return n; })} />
                        <span className="font-mono">{s.code}</span>
                      </label>
                    ))}
                  </div>
                  <button type="button" disabled={busy || many.size === 0} onClick={() => void createMany()} className="mt-2 h-8 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">สร้าง {many.size} SKU + จับคู่</button>
                  <p className="mt-1 text-[11px] text-slate-400">ใต้รุ่นเดียวกับ {base.code} · สี/ราคาเดียวกัน · ไซซ์ = ส่วนท้ายรหัส · รหัสที่มีอยู่แล้วไม่สร้างซ้ำ</p>
                </div>
              )}
            </section>
          )}

          <section>
            <div className="mb-1 text-xs font-medium text-slate-600">หรือเลือก SKU เอง</div>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1"><SkuPicker value={pick} onChange={setPick} placeholder="ค้นรหัส / ชื่อ / บาร์โค้ด" /></div>
              <button type="button" disabled={busy || !pick} onClick={() => pick && void run(() => onMatch(pick.id, pick.code))} className="h-9 rounded-lg bg-slate-800 px-3 text-xs font-medium text-white hover:bg-slate-900 disabled:opacity-50">จับคู่</button>
            </div>
          </section>

          {onIgnore && (
            <button type="button" disabled={busy} onClick={() => void run(onIgnore)} className="text-xs text-slate-500 underline hover:text-slate-700">ไม่ต้องจับคู่ (ไม่มีในระบบ / ไม่ซิงก์ตัวนี้)</button>
          )}
          {err && <p className="rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-700">{err}</p>}
        </div>
      </ERPModal>
      {form && (
        <SkuFormModal mode="create" initial={form} copyFromCode={base?.code ?? null}
          onClose={() => setForm(null)}
          onSaved={(id) => { setForm(null); void run(() => onMatch(id, item.code)); }} />
      )}
    </>
  );
}
