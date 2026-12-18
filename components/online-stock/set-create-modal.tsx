"use client";

/**
 * ป๊อป "ตรวจก่อนสร้างชุด" — หน้าจับคู่สินค้า แท็บรหัสบนร้าน (เจ้าของเลือก 2026-12-18 · รหัสชุด = รหัสบนร้าน + ข้อ 1-5)
 *   รหัสบนร้านแบบ A+B / ชุด(A,B) = ของหลายชิ้นขายรวม → สร้าง "ชุดสินค้า" (ชุดเสมือน) แล้วจับคู่รหัสร้านเข้า SKU ของชุด
 *   - ระบบเดาชิ้นให้จากรหัส · ชิ้นที่หาไม่เจอ/ผิด เลือกเองด้วย SkuPicker กลาง (ข้อ 3) · แก้จำนวนต่อชุด/รหัส/ชื่อได้
 *   - ชุดเดียวกันหลายร้าน = ชุดเดียว ผูกทุกร้าน (ข้อ 2 · มาจากร่างของ server)
 *   - ชุดที่มีอยู่แล้ว = แค่จับคู่เข้าชุดเดิม (ใช้แก้คู่ที่เคยผูกเป็นชิ้นเดียว · ข้อ 4)
 * บันทึก/ย้อน = API กลาง /api/sku-sets/drafts (สร้างชุด + SKU ของชุด + คู่รหัสร้าน · ย้อนทั้งหมดได้จากแจ้งผลมุมจอ)
 * ของกลาง: ERPModal · SkuPicker · useToast(undo) · กติกา lib/sku-set
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { STOCK_SHOP_LABEL, isStockShop } from "@/lib/online-stock";
import type { SetDraftOut, DraftUndo } from "@/app/api/sku-sets/drafts/route";

type Part = { code: string; qty: number; sku: { id: string; code: string; name: string | null } | null };
type Edit = { key: string; set_code: string; name: string; parts: Part[]; shops: SetDraftOut["shop_codes"]; existing: { id: string; code: string } | null; on: boolean };

const toEdit = (d: SetDraftOut): Edit => ({
  key: d.set_code, set_code: d.set_code, name: d.name, shops: d.shop_codes, on: true,
  existing: d.exists_set_id && d.set_sku ? { id: d.set_sku.id, code: d.set_sku.code } : null,
  parts: d.parts.map((p) => ({ code: p.code, qty: p.qty, sku: p.sku_id ? { id: p.sku_id, code: p.sku_code ?? p.code, name: p.sku_name } : null })),
});

export function SetCreateModal({ drafts, onClose, onDone }: { drafts: SetDraftOut[] | null; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<Edit[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setRows((drafts ?? []).map(toEdit)); setErr(null); }, [drafts]);

  const patch = (i: number, p: Partial<Edit>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const patchPart = (i: number, k: number, p: Partial<Part>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, parts: r.parts.map((x, m) => (m === k ? { ...x, ...p } : x)) } : r)));
  const chosen = rows.filter((r) => r.on);
  const notReady = chosen.filter((r) => !r.existing && (!r.set_code.trim() || !r.parts.length || r.parts.some((p) => !p.sku)));
  const dirty = useMemo(() => JSON.stringify(rows) !== JSON.stringify((drafts ?? []).map(toEdit)), [rows, drafts]);

  const undo = async (u: DraftUndo) => {
    const r = await apiFetch("/api/sku-sets/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo: u }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { toast.error(j.error || t("ย้อนไม่สำเร็จ", "Couldn't undo")); return; }
    toast.success(t("ย้อนแล้ว — ชุดลงถังขยะ คู่รหัสร้านกลับค่าเดิม", "Undone — sets moved to trash, shop codes restored"));
    onDone();
  };

  const save = async () => {
    if (!chosen.length) { setErr(t("ยังไม่ได้ติ๊กชุดที่จะสร้าง", "Tick at least one set")); return; }
    if (notReady.length) { setErr(t(`ยังไม่ครบ ${notReady.length} ชุด — ใส่รหัสชุด และเลือก SKU ให้ทุกชิ้นก่อน`, `${notReady.length} sets aren't ready — enter a set code and pick an SKU for every piece`)); return; }
    setBusy(true); setErr(null);
    try {
      const body = { drafts: chosen.map((r) => ({
        set_code: r.existing?.code ?? r.set_code.trim(), name: r.name.trim() || r.set_code.trim(),
        items: r.parts.map((p) => ({ sku_id: p.sku!.id, qty: Math.max(1, Math.floor(p.qty) || 1) })),
        shop_codes: r.shops, existing_set_sku_id: r.existing?.id ?? null,
      })) };
      const res = await apiFetch("/api/sku-sets/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || t("สร้างชุดไม่สำเร็จ", "Couldn't create sets"));
      const failed = (j.failed ?? []) as string[];
      if (failed.length) toast.error(t(`ทำไม่ได้ ${failed.length} ชุด: ${failed.slice(0, 3).join(" · ")}`, `${failed.length} sets failed: ${failed.slice(0, 3).join(" · ")}`));
      if (j.created || j.mappings) toast.undo(t(`สร้างชุด ${j.created} ชุด · จับคู่รหัสร้าน ${j.mappings} รหัส`, `Created ${j.created} sets · matched ${j.mappings} shop codes`), async () => { await undo(j.undo as DraftUndo); }, { ms: 15000 });
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : t("สร้างชุดไม่สำเร็จ", "Couldn't create sets")); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open={!!drafts} onClose={() => !busy && onClose()} hasUnsavedChanges={dirty} size="lg"
      title={t(`ตรวจก่อนสร้างชุด (${chosen.length})`, `Review before creating sets (${chosen.length})`)}
      description={t("ของหลายชิ้นที่ขายรวมกัน → สร้างเป็นชุดสินค้า ยอดชุด = ประกอบได้จากชิ้นที่เหลือ ขายชุดแล้วตัดสต๊อกชิ้นในชุด · ไม่แตะอะไรบนร้าน", "Items sold together → create a product set. Set stock = how many can be assembled from the pieces; selling a set deducts its pieces · Nothing on the shop is changed")}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        {err && <span className="mr-auto text-xs text-rose-600">{err}</span>}
        <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t(`สร้าง ${chosen.length} ชุด`, `Create ${chosen.length} sets`)}</button>
      </div>}>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={r.key} className={`rounded-lg border p-3 ${r.on ? "border-slate-200" : "border-slate-100 opacity-60"}`}>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <input type="checkbox" checked={r.on} onChange={(e) => patch(i, { on: e.target.checked })} />
              <span className="font-mono">{r.existing?.code ?? r.set_code}</span>
              <span className="ml-auto text-[11px] font-normal text-slate-500">{t("ผูกรหัสร้าน", "Shop codes")}: {r.shops.map((s) => (isStockShop(s.shop) ? STOCK_SHOP_LABEL[s.shop] : s.shop)).join(", ")}</span>
            </label>
            {r.existing ? (
              <p className="mt-2 rounded bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">{t(`มีชุด ${r.existing.code} อยู่แล้ว — จะจับคู่รหัสร้านเข้าชุดเดิม (ไม่สร้างใหม่ · แก้ชิ้นในชุดได้ที่หน้าชุดสินค้า)`, `Set ${r.existing.code} already exists — shop codes will be matched to it (nothing new is created · edit its pieces on the Product sets page)`)}</p>
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="block"><span className="text-[11px] text-slate-500">{t("รหัสชุด (แก้ได้)", "Set code (editable)")}</span>
                  <input value={r.set_code} onChange={(e) => patch(i, { set_code: e.target.value.toUpperCase() })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono text-xs" /></label>
                <label className="block"><span className="text-[11px] text-slate-500">{t("ชื่อชุด", "Set name")}</span>
                  <input value={r.name} onChange={(e) => patch(i, { name: e.target.value })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-xs" /></label>
              </div>
            )}
            {!r.existing && (
              <div className="mt-2 space-y-1.5">
                <div className="text-[11px] text-slate-500">{t("ชิ้นในชุด", "Pieces in the set")}</div>
                {r.parts.map((p, k) => (
                  <div key={k} className="flex flex-wrap items-center gap-2 rounded bg-slate-50 px-2 py-1.5 text-xs">
                    <span className={p.sku ? "text-emerald-600" : "text-rose-600"}><Icon value={p.sku ? "i:check" : "i:x"} /></span>
                    <span className="w-28 shrink-0 font-mono text-slate-500" title={t("รหัสที่อ่านได้จากร้าน", "Code read from the shop")}>{p.code}</span>
                    <div className="min-w-[180px] flex-1">
                      <SkuPicker value={p.sku ? ({ id: p.sku.id, code: p.sku.code, name: p.sku.name ?? p.sku.code } as SkuPickerValue) : null}
                        onChange={(v) => patchPart(i, k, { sku: v ? { id: v.id, code: v.code, name: v.name } : null })}
                        placeholder={p.sku ? t("เปลี่ยน SKU", "Change SKU") : t("หาไม่เจอ — เลือก SKU เอง", "Not found — pick an SKU")} />
                    </div>
                    <label className="flex items-center gap-1 text-slate-500">×<input type="number" min={1} value={p.qty} onChange={(e) => patchPart(i, k, { qty: Number(e.target.value) })} className="h-8 w-14 rounded border border-slate-200 px-1 text-right" /></label>
                    {r.parts.length > 1 && <button type="button" onClick={() => patch(i, { parts: r.parts.filter((_, m) => m !== k) })} title={t("เอาชิ้นนี้ออก", "Remove this piece")} className="h-8 rounded px-1.5 text-slate-400 hover:bg-white hover:text-rose-600"><Icon value="i:trash" /></button>}
                  </div>
                ))}
                <button type="button" onClick={() => patch(i, { parts: [...r.parts, { code: "—", qty: 1, sku: null }] })} className="text-xs text-blue-700 hover:underline">+ {t("เพิ่มชิ้น", "Add piece")}</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </ERPModal>
  );
}
