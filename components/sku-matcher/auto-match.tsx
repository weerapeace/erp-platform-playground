"use client";
/**
 * ปุ่ม "จับคู่อัตโนมัติ" + ป๊อปสรุปก่อนทำ (เจ้าของขอ 2026-12-01 "หาวิธีจับคู่ให้เร็ว · ไซส์ต้องเพิ่มให้ตรงกัน")
 *   เปิด → ดูตัวเลขจริงว่าระบบจะทำอะไร (ยังไม่เขียน) → ติ๊กเลือกกลุ่ม → เลือกขอบเขต (ทั้งหมด / เฉพาะร้าน / ลอง 100 รหัสแรก)
 *   → พิมพ์ยืนยัน → ทำเบื้องหลังทีละส่วน (กล่องมุมจอ) → จบแล้วเปิดหน้าผลให้เลย (แท็บ "ผลจับคู่อัตโนมัติ" · components/sku-matcher/auto-match-results)
 *   ชุดเก่า: ดูผล / ย้อนทั้งชุด จากรายการท้ายป๊อป
 *   ของกลาง: ERPModal · ConfirmDialog · runBackgroundTask · triggerRefresh · ข้อมูล /api/sku-match/auto · กติกา lib/sku-auto-match
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { runBackgroundTask } from "@/lib/background-tasks";
import { triggerRefresh } from "@/lib/refresh-bus";
import type { AutoPreview, BatchSummary } from "@/lib/sku-auto-match-server";
import type { StockShop } from "@/lib/online-stock";
import { NewColourModal } from "@/components/sku-matcher/new-colour";

const n0 = (n: number) => n.toLocaleString("th-TH");
const ACTION_LABEL: Record<string, string> = { map: "จับคู่ทันที", create_size: "สร้าง SKU ไซซ์", skip: "ให้คนดูเอง", ignore: "ไม่ต้องจับคู่" };
const ACTION_CHIP: Record<string, string> = { map: "bg-emerald-50 text-emerald-700", create_size: "bg-blue-50 text-blue-700", skip: "bg-slate-100 text-slate-600", ignore: "bg-amber-50 text-amber-800" };
const CONFIRM_WORD = "ยืนยัน";
const TRIAL = 100;
export const autoResultsUrl = (batch?: string | null) => `/master/sku-match?tab=auto${batch ? `&batch=${encodeURIComponent(batch)}` : ""}`;

export async function postAuto(body: Record<string, unknown>) {
  const r = await apiFetch("/api/sku-match/auto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "ทำรายการไม่สำเร็จ");
  return j;
}

/** ย้อนทั้งชุด (เบื้องหลัง ทีละส่วน) */
export function undoAutoBatch(batch: string, onDone?: () => void) {
  runBackgroundTask({
    label: "ย้อนจับคู่อัตโนมัติ", icon: "i:hourglass", showElapsed: true, keepOnError: true,
    run: async (report) => {
      let unmapped = 0, off = 0, items = 0, guard = 0;
      for (;;) {
        const j = await postAuto({ action: "undo", batch }) as { unmapped: number; deactivated: number; order_items: number; remaining: number };
        unmapped += j.unmapped; off += j.deactivated; items += j.order_items;
        report(unmapped, undefined, `เหลือ ${j.remaining} ส่วน`);
        if (j.remaining <= 0 || ++guard > 300) break;
      }
      triggerRefresh(); onDone?.();
      return { ok: unmapped, message: `ย้อนแล้ว · ยกเลิกคู่ ${n0(unmapped)} · ปิด SKU ที่สร้าง ${n0(off)} · คืนรายการออเดอร์ ${n0(items)}` };
    },
  });
}

export function SkuAutoMatchButton({ canEdit, canCreate, onDone }: { canEdit: boolean; canCreate: boolean; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [newColour, setNewColour] = useState(false);
  const router = useRouter();
  if (!canEdit) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700">
        <Icon name="ai" size={14} /> จับคู่อัตโนมัติ
      </button>
      {newColour && <NewColourModal onClose={() => setNewColour(false)} onDone={onDone} />}
      {open && <AutoMatchModal canCreate={canCreate} onClose={() => setOpen(false)} onDone={onDone} onNewColour={canCreate ? () => { setOpen(false); setNewColour(true); } : undefined} openResults={(b) => {
        // อยู่หน้าจับคู่อยู่แล้ว = โหลดใหม่ให้สลับแท็บ (หน้าอ่าน ?tab ตอนเปิด) · หน้าอื่น = ไปหน้าผล
        if (window.location.pathname === "/master/sku-match") window.location.assign(autoResultsUrl(b)); else router.push(autoResultsUrl(b));
      }} />}
    </>
  );
}

type Scope = "all" | "shop" | "trial";

function AutoMatchModal({ canCreate, onClose, onDone, openResults, onNewColour }: { canCreate: boolean; onClose: () => void; onDone?: () => void; openResults: (batch: string) => void; onNewColour?: () => void }) {
  const [p, setP] = useState<AutoPreview | null>(null);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [doMap, setDoMap] = useState(true);
  const [doCreate, setDoCreate] = useState(canCreate);
  const [doIgnore, setDoIgnore] = useState(true);
  const [scope, setScope] = useState<Scope>("trial");
  const [scopeShop, setScopeShop] = useState<StockShop | "">("");
  const [typed, setTyped] = useState("");
  const [showWhy, setShowWhy] = useState(false);
  const [undoAsk, setUndoAsk] = useState<BatchSummary | null>(null);

  const load = useCallback(async () => {
    setErr(null); setP(null);
    try {
      const r = await apiFetch("/api/sku-match/auto");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setP(j.preview); setBatches(j.batches ?? []);
      const first = Object.values((j.preview as AutoPreview).by_shop)[0];
      if (first) setScopeShop(first.shop);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const shopRow = p ? Object.values(p.by_shop).find((s) => s.shop === scopeShop) : undefined;
  const base = scope === "shop" ? (shopRow ? (doMap ? shopRow.map : 0) + (doCreate ? shopRow.create_size : 0) + (doIgnore ? shopRow.ignore : 0) : 0)
    : (doMap ? p?.map ?? 0 : 0) + (doCreate ? p?.create_size ?? 0 : 0) + (doIgnore ? p?.ignore ?? 0 : 0);
  const willDo = scope === "trial" ? Math.min(TRIAL, base) : base;
  const ready = !!p && willDo > 0 && typed.trim() === CONFIRM_WORD && (scope !== "shop" || !!scopeShop);

  const start = () => {
    if (!p) return;
    const batch = `am-${Date.now().toString(36)}`;
    const snap = { doMap, doCreate, doIgnore, shops: scope === "shop" && scopeShop ? [scopeShop] : null, limit: scope === "trial" ? TRIAL : null,
      scopeLabel: scope === "trial" ? `ลอง ${TRIAL} รหัสแรก` : scope === "shop" ? `เฉพาะ ${shopRow ? Object.keys(p.by_shop).find((k) => p.by_shop[k] === shopRow) : scopeShop}` : "ทั้งหมด" };
    const total = Math.max(1, willDo);
    onClose();
    runBackgroundTask({
      label: `จับคู่อัตโนมัติ (${snap.scopeLabel})`, icon: "i:hourglass", showElapsed: true, keepOnDone: true, keepOnError: true, total,
      errorAction: { label: "ดูผล", run: () => openResults(batch) },
      run: async (report) => {
        let mapped = 0, created = 0, items = 0, first = true, stall = 0, guard = 0, prevLeft = Number.POSITIVE_INFINITY;
        const errors: string[] = [];
        report(0, total, snap.doMap ? "จับคู่รหัสที่ตรงกัน" : "สร้าง SKU ไซซ์");
        for (;;) {
          const left = snap.limit ? snap.limit - mapped : null;
          if (left !== null && left <= 0) break;
          const j = await postAuto({ action: "step", batch, map: snap.doMap && first, ignore: snap.doIgnore && first, create: snap.doCreate, shops: snap.shops, limit: left, scope: snap.scopeLabel }) as { mapped: number; created: number; order_items: number; remaining: number; errors: string[]; save_failed?: boolean };
          first = false;
          mapped += j.mapped; created += j.created; items += j.order_items; errors.push(...(j.errors ?? []));
          report(Math.min(mapped, total), total, `สร้างแล้ว ${n0(created)} SKU · จับคู่ ${n0(mapped)} รหัส`);
          if (j.save_failed) throw new Error(`บันทึกคู่ไม่สำเร็จ — หยุดงานแล้ว (สร้าง SKU ไป ${n0(created)} ตัว) · เปิดหน้าผลแล้วกด "บันทึกคู่ที่ค้าง" หรือย้อนทั้งชุด`);
          if (!snap.doCreate || j.remaining <= 0 || ++guard > 300) break;
          stall = j.remaining < prevLeft ? 0 : stall + 1; prevLeft = j.remaining;
          if (stall >= 2) break;   // ไม่คืบ 2 รอบติด = หยุด (กันวนไม่จบ)
        }
        triggerRefresh(); onDone?.();
        if (mapped || created) openResults(batch);   // จบแล้วเปิดหน้าผลให้เลย (เจ้าของเลือก ข้อ 1)
        return {
          ok: mapped, fail: errors.length,
          message: `จับคู่ ${n0(mapped)} รหัส · สร้าง SKU ไซซ์ ${n0(created)} · เติม SKU ให้รายการออเดอร์ ${n0(items)}${errors.length ? ` · ข้าม ${errors.length} สี` : ""}`,
          action: { label: "ดูผล", run: () => openResults(batch) },
        };
      },
    });
  };

  const card = (key: "map" | "create_size" | "skip" | "ignore", title: string, sub: string, on?: boolean, setOn?: (v: boolean) => void, disabled?: boolean) => (
    <label className={`flex flex-1 min-w-[150px] flex-col gap-1 rounded-lg border p-3 ${setOn ? "cursor-pointer" : ""} ${on ? "border-violet-300 bg-violet-50/50" : "border-slate-200 bg-white"} ${disabled ? "opacity-50" : ""}`}>
      <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
        {setOn && <input type="checkbox" checked={!!on} disabled={disabled} onChange={(e) => setOn(e.target.checked)} className="h-4 w-4 accent-violet-600" />}
        {title}
      </span>
      <span className="text-2xl font-semibold tabular-nums text-slate-900">{p ? n0(p[key]) : "…"}<span className="ml-1 text-xs font-normal text-slate-500">รหัส</span></span>
      <span className="text-[11px] leading-snug text-slate-500">{sub}</span>
    </label>
  );
  const scopeBtn = (s: Scope, label: string, hint: string) => (
    <label className={`flex flex-1 min-w-[150px] cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${scope === s ? "border-violet-300 bg-violet-50/50" : "border-slate-200 bg-white"}`}>
      <input type="radio" name="am-scope" checked={scope === s} onChange={() => setScope(s)} className="mt-0.5 accent-violet-600" />
      <span><span className="block text-xs font-medium text-slate-700">{label}</span><span className="block text-[11px] text-slate-500">{hint}</span></span>
    </label>
  );

  return (
    <>
      <ERPModal open onClose={onClose} title="จับคู่อัตโนมัติ" size="lg"
        description="ระบบดูรหัสบนร้านที่ยังไม่จับคู่ แล้วจับคู่ให้เฉพาะที่ชัดเจน · ไซซ์ได้ SKU ของตัวเอง (ไม่รวมเข้าสี) · ไม่แตะอะไรบนร้าน"
        footer={<div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-slate-500">พิมพ์ <b>{CONFIRM_WORD}</b> เพื่อเริ่ม</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={CONFIRM_WORD} className="h-9 w-28 rounded-lg border border-slate-300 px-2 text-sm" />
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ปิด</button>
          <button type="button" disabled={!ready} onClick={start} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
            เริ่มจับคู่ {willDo ? n0(willDo) : ""} รหัส
          </button>
        </div>}>
        {err ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err} <button type="button" onClick={() => void load()} className="ml-2 underline">ลองใหม่</button></div>
        ) : !p ? (
          <div className="flex items-center gap-2 py-10 text-sm text-slate-500"><Icon name="refresh" size={16} className="animate-spin" /> กำลังคิดแผนจากรหัสทุกร้าน (ประมาณ 10 วินาที)…</div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {card("map", "จับคู่ทันที", "รหัสตรงกับ SKU ในระบบ (ต่างแค่ช่องว่าง/ตัวพิมพ์) หรือรหัสสี + /เลข ที่ลงขายซ้ำ", doMap, setDoMap)}
              {card("create_size", "สร้าง SKU ไซซ์ + จับคู่", canCreate ? `สร้าง SKU ใหม่ ${n0(p.new_skus)} ตัว ใต้ ${n0(p.colors)} สี (คัดลอกสี/ราคา ใส่ไซซ์ในชื่อ)` : "ต้องมีสิทธิ์เพิ่มสินค้า", doCreate, setDoCreate, !canCreate)}
              {card("ignore", "ไม่ต้องจับคู่ (ไม่ได้ขาย)", "รายการบนร้านปิดขาย + ไม่มีขายใน 1 ปี (เช่น /1 ตัวโปรชั่วคราว) — ไม่ส่งยอดสต็อก · ไม่ขึ้นคิว · ย้อนได้", doIgnore, setDoIgnore)}
              {card("skip", "ให้คนดูเอง", "ไม่ชัด — ระบบไม่ทำ ยังอยู่ในคิวให้กดจับคู่ทีละตัวเหมือนเดิม")}
            </div>

            {onNewColour && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/60 px-3 py-2 text-xs text-violet-900">
                <span className="flex-1">ในกอง &quot;ให้คนดูเอง&quot; มีรหัสที่รุ่นมีแล้วแต่ยังไม่มีสีนั้น (เช่น MGN377-03L) — สร้างสีใหม่ใต้รุ่นได้ (ตรวจเป็นรายการก่อน)</span>
                <button type="button" onClick={onNewColour} className="h-8 rounded-lg bg-violet-600 px-3 font-medium text-white hover:bg-violet-700">สร้างสีใหม่ใต้รุ่น</button>
              </div>
            )}

            <div>
              <div className="mb-1 text-xs font-medium text-slate-600">ทำแค่ไหน</div>
              <div className="flex flex-wrap gap-2">
                {scopeBtn("trial", `ลอง ${TRIAL} รหัสแรก (แนะนำ)`, "ดูผลจริงชุดเล็กก่อน ถ้าโอเคค่อยทำที่เหลือ")}
                {scopeBtn("shop", "เฉพาะร้านเดียว", "ทำทีละร้าน")}
                {scopeBtn("all", "ทั้งหมด", `ทุกร้าน ${n0(base)} รหัส`)}
              </div>
              {scope === "shop" && (
                <select value={scopeShop} onChange={(e) => setScopeShop(e.target.value as StockShop)} className="mt-2 h-9 rounded-lg border border-slate-300 px-2 text-sm">
                  {Object.entries(p.by_shop).map(([label, s]) => <option key={s.shop} value={s.shop}>{label} — จับคู่ {n0(s.map)} · สร้างไซซ์ {n0(s.create_size)} · ไม่ต้องจับคู่ {n0(s.ignore)}</option>)}
                </select>
              )}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-3 py-1.5 text-left font-medium">ร้าน</th><th className="px-3 py-1.5 text-right font-medium">จับคู่ทันที</th><th className="px-3 py-1.5 text-right font-medium">สร้างไซซ์</th><th className="px-3 py-1.5 text-right font-medium">ไม่ต้องจับคู่</th><th className="px-3 py-1.5 text-right font-medium">ให้คนดู</th></tr></thead>
                <tbody>{Object.entries(p.by_shop).map(([shop, s]) => (
                  <tr key={shop} className="border-t border-slate-100"><td className="px-3 py-1.5">{shop}</td><td className="px-3 py-1.5 text-right tabular-nums">{n0(s.map)}</td><td className="px-3 py-1.5 text-right tabular-nums">{n0(s.create_size)}</td><td className="px-3 py-1.5 text-right tabular-nums">{n0(s.ignore)}</td><td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{n0(s.skip)}</td></tr>
                ))}</tbody>
              </table>
            </div>

            <div>
              <button type="button" onClick={() => setShowWhy((v) => !v)} className="text-xs text-violet-700 underline">{showWhy ? "ซ่อน" : "ดู"}ตัวอย่างและเหตุผล</button>
              {showWhy && (
                <div className="mt-2 space-y-2">
                  <ul className="space-y-1">{p.reasons.map((r) => (
                    <li key={r.action + r.reason} className="flex items-center gap-2 text-xs"><span className={`rounded px-1.5 py-px text-[10px] ${ACTION_CHIP[r.action] ?? ""}`}>{ACTION_LABEL[r.action] ?? r.action}</span><span className="flex-1 text-slate-600">{r.reason}</span><span className="tabular-nums text-slate-500">{n0(r.count)}</span></li>
                  ))}</ul>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1 text-left font-medium">ทำ</th><th className="px-2 py-1 text-left font-medium">รหัสบนร้าน</th><th className="px-2 py-1 text-left font-medium">ชื่อตัวเลือก</th><th className="px-2 py-1 text-left font-medium">→ SKU</th></tr></thead>
                      <tbody>{p.samples.map((s, i) => (
                        <tr key={i} className="border-t border-slate-100" title={s.reason}><td className="px-2 py-1"><span className={`rounded px-1.5 py-px text-[10px] ${ACTION_CHIP[s.action] ?? ""}`}>{ACTION_LABEL[s.action]}</span></td><td className="px-2 py-1 font-mono">{s.code}</td><td className="px-2 py-1 text-slate-600">{s.label}</td><td className="px-2 py-1 font-mono">{s.action === "skip" ? "—" : s.target}{s.action === "create_size" && <span className="ml-1 rounded bg-blue-50 px-1 text-[10px] text-blue-700">ใหม่</span>}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
              SKU ไซซ์ใหม่จะเริ่มที่สต็อก 0 — ต้องนับสต็อกแยกไซซ์ก่อนเปิดส่งยอดขึ้นร้าน · ทำเบื้องหลัง ปิดป๊อปไปทำอย่างอื่นได้ (อย่าปิดแท็บ) · จบแล้วเปิดหน้าผลให้ตรวจ ย้อน/แก้ได้ทีละตัว
            </p>

            {batches.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-slate-600">ชุดที่เคยทำ</div>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{batches.slice(0, 6).map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs">
                    <span className="text-slate-500">{new Date(b.at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" })}</span>
                    <span className="flex-1">{b.scope ? `${b.scope} · ` : ""}จับคู่ {n0(b.mapped)} · สร้าง {n0(b.created)} SKU{b.by ? ` · ${b.by}` : ""}</span>
                    <button type="button" onClick={() => { onClose(); openResults(b.id); }} className="rounded border border-slate-200 px-2 py-0.5 text-slate-700 hover:bg-slate-50">ดูผล</button>
                    {b.undone_at ? <span className="text-slate-400">ย้อนแล้ว</span>
                      : <button type="button" onClick={() => setUndoAsk(b)} className="rounded border border-slate-200 px-2 py-0.5 text-slate-700 hover:bg-slate-50">ย้อนทั้งชุด</button>}
                  </li>
                ))}</ul>
              </div>
            )}
          </div>
        )}
      </ERPModal>
      <ConfirmDialog open={!!undoAsk} onClose={() => setUndoAsk(null)} variant="danger" title="ย้อนจับคู่อัตโนมัติทั้งชุด?"
        message={undoAsk ? `ยกเลิกคู่ ${n0(undoAsk.mapped)} รหัส · ปิด SKU ที่ชุดนี้สร้าง ${n0(undoAsk.created)} ตัว (ไม่ลบ เปิดคืนได้ที่หน้า SKU) · คืนรายการออเดอร์ที่เติม SKU ให้ · คู่ที่มีคนแก้ทีหลังจะไม่ถูกแตะ` : ""}
        confirmText="ย้อนทั้งชุด" onConfirm={() => { const b = undoAsk!; setUndoAsk(null); onClose(); undoAutoBatch(b.id, onDone); }} />
    </>
  );
}
