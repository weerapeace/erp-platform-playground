"use client";

/**
 * คิดเร็ว — เครื่องคิดผ้าแบบลอย (เจ้าของขอ 2026-11-18 "คำนวณแบบลอย ๆ ใส่ขนาดแล้วคำนวณเลย")
 *   ปุ่มกลมมุมขวาล่างของหน้า /fabric-calc (ทุกแท็บ) → PC: หน้าต่างเล็กลอย ลากย้าย/ย่อได้ · มือถือ: แผ่นเลื่อนจากล่าง (BottomSheet กลาง)
 *   ใส่ กว้าง × ยาว × ชิ้น/ใบ (หลายแถว) + หน้าผ้า + ผลิตกี่ใบ → ได้หลา/เมตรทันที
 *   คิดด้วยสูตรกลาง calcFabricBuy + ค่าตั้งผ้าชุดเดียวกับหน้าหลัก (หักริม · เว้นรอยตัด · หดตัว · ปัด) — เจ้าของสั่ง 2026-12-21 (เดิมไม่หักริม/ไม่เว้นรอยตัด เลขต่ำกว่าหน้าหลัก)
 *   "ส่งเข้าคิดละเอียด" = ยกชิ้น/หน้าผ้า/จำนวนไปโหมดผ้าเดียว ขั้น 2 (เลือกผ้า ราคา สต็อก แล้วพิมพ์/ส่งจัดซื้อต่อ)
 *   จำค่าที่พิมพ์ไว้ในเครื่อง (localStorage) · ไม่บันทึกลงฐานข้อมูล
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { BottomSheet } from "@/components/modal";
import { useMediaQuery } from "@/lib/use-media-query";
import { calcFabricBuy, convertLength } from "@/lib/fabric-buy";
import { buyInputFromDefaults, FABRIC_HANDOFF_KEY, type FabricHandoff } from "@/lib/fabric-calc-defaults";
import { useFabricCalcDefaults } from "@/lib/use-fabric-calc-defaults";
import { useT } from "@/components/i18n";

export type QuickSend = FabricHandoff;
/** ส่งจากแท็บอื่นของหน้า → แท็บคิดผ้าก่อนซื้อหยิบไปตอนเปิด (ตัวจริงอยู่ lib/fabric-calc-defaults) */
export const QUICK_HANDOFF_KEY = FABRIC_HANDOFF_KEY;
type QRow = { k: string; w: number; l: number; n: number };
/** waste / rotate = null → ใช้ค่าตั้งผ้าของบริษัท/ของฉัน */
type QState = { rows: QRow[]; face: number; qty: number; waste: number | null; rotate: boolean | null };

const LS = "fabric-quick-calc";
let seq = 0;
const row = (p?: Partial<QRow>): QRow => ({ k: `q${seq++}`, w: 0, l: 0, n: 1, ...p });
const DEF: QState = { rows: [row({ w: 40, l: 35, n: 2 })], face: 150, qty: 100, waste: null, rotate: null };
const fmt = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString("th-TH", { maximumFractionDigits: d });

function load(): QState {
  try {
    const j = JSON.parse(window.localStorage.getItem(LS) ?? "null") as (QState & { v?: number }) | null;
    // ค่าที่จำไว้รุ่นก่อน (เผื่อเสีย/หมุน) ไม่เอามา → ตามค่าตั้งผ้ากลาง
    if (j && Array.isArray(j.rows) && j.rows.length) return { ...DEF, rows: j.rows.map((r) => row(r)), face: Number(j.face) || DEF.face, qty: Number(j.qty) || DEF.qty, ...(j.v === 2 ? { waste: j.waste ?? null, rotate: j.rotate ?? null } : {}) };
  } catch { /* ไม่มีค่าเดิม */ }
  return DEF;
}

/** ช่องตัวเลข — มือถือขึ้นแป้นตัวเลข · เลือกทั้งช่องตอนกด (พิมพ์ทับได้เลย) */
function N({ value, onChange, big, label }: { value: number; onChange: (v: number) => void; big?: boolean; label: string }) {
  const [txt, setTxt] = useState(value ? String(value) : "");
  useEffect(() => { setTxt((t) => (Number(t) === value ? t : value ? String(value) : "")); }, [value]);   // ค่าเปลี่ยนจากข้างนอก → ตามไป · พิมพ์ "1." ค้างได้
  return (
    <input aria-label={label} type="text" inputMode="decimal" value={txt} placeholder="0"
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => { const t = e.target.value.replace(/[^\d.]/g, ""); setTxt(t); const v = Number(t); onChange(Number.isFinite(v) ? v : 0); }}
      className={`w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-right tabular-nums outline-none focus:border-indigo-400 ${big ? "h-11 text-base" : "h-8 text-[13px]"}`} />
  );
}

export function QuickFabricCalc({ onSend }: { onSend: (q: QuickSend) => void }) {
  const t = useT();
  const fabDef = useFabricCalcDefaults();
  const phone = useMediaQuery("(max-width: 767px)");
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const [st, setSt] = useState<QState>(DEF);
  const loaded = useRef(false);
  useEffect(() => { setSt(load()); loaded.current = true; }, []);
  useEffect(() => { if (!loaded.current) return; try { window.localStorage.setItem(LS, JSON.stringify({ ...st, v: 2 })); } catch { /* ไม่จำ */ } }, [st]);
  const set = (p: Partial<QState>) => setSt((s) => ({ ...s, ...p }));
  const setRow = (k: string, p: Partial<QRow>) => setSt((s) => ({ ...s, rows: s.rows.map((r) => (r.k === k ? { ...r, ...p } : r)) }));

  const good = st.rows.filter((r) => r.w > 0 && r.l > 0 && r.n > 0);
  const waste = st.waste ?? fabDef.effective.waste;
  const rotate = st.rotate ?? fabDef.effective.rotate;
  const unit = fabDef.effective.unit;
  const uTxt = unit === "m" ? t("เมตร", "m") : t("หลา", "yd");
  const res = useMemo(() => {
    if (!good.length || !(st.face > 0) || !(st.qty > 0)) return null;
    return calcFabricBuy(buyInputFromDefaults(fabDef.effective, {
      pieces: good.map((r) => ({ key: r.k, label: `${r.w}×${r.l}`, width_cm: r.w, length_cm: r.l, per_unit: r.n })), qty: Math.round(st.qty), face_width_cm: st.face,
    }, { waste, rotate }));
  }, [good, st.face, st.qty, waste, rotate, fabDef.effective]);

  // ── ลากย้าย (PC) ──
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const onDown = (e: React.PointerEvent) => {
    const r = boxRef.current?.getBoundingClientRect(); if (!r) return;
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current || !boxRef.current) return;
    const w = boxRef.current.offsetWidth, h = boxRef.current.offsetHeight;
    setPos({ x: Math.min(window.innerWidth - w - 4, Math.max(4, e.clientX - drag.current.dx)), y: Math.min(window.innerHeight - 40, Math.max(4, e.clientY - drag.current.dy)) });
  };
  const onUp = () => { drag.current = null; };

  const send = () => {
    if (!good.length) return;
    onSend({ pieces: good.map((r) => ({ label: `${r.w}×${r.l}`, width_cm: r.w, length_cm: r.l, per_unit: r.n })), face: st.face, qty: st.qty });
    setOpen(false);
  };

  const body = (
    <div className="space-y-2 text-[13px]">
      <div className="grid grid-cols-[1fr_1fr_0.8fr_1.6rem] gap-1.5 text-[11px] text-slate-500"><span>{t("กว้าง ซม.", "Width cm")}</span><span>{t("ยาว ซม.", "Length cm")}</span><span>{t("ชิ้น/ใบ", "Pcs/unit")}</span><span /></div>
      {st.rows.map((r) => (
        <div key={r.k} className="grid grid-cols-[1fr_1fr_0.8fr_1.6rem] items-center gap-1.5">
          <N label={t("กว้าง", "Width")} big={phone} value={r.w} onChange={(v) => setRow(r.k, { w: v })} />
          <N label={t("ยาว", "Length")} big={phone} value={r.l} onChange={(v) => setRow(r.k, { l: v })} />
          <N label={t("ชิ้นต่อใบ", "Pieces per unit")} big={phone} value={r.n} onChange={(v) => setRow(r.k, { n: v })} />
          <button type="button" title={t("ลบแถว", "Remove row")} disabled={st.rows.length < 2} onClick={() => set({ rows: st.rows.filter((x) => x.k !== r.k) })} className="text-slate-300 hover:text-rose-500 disabled:opacity-30"><Icon name="x" /></button>
        </div>
      ))}
      <button type="button" onClick={() => set({ rows: [...st.rows, row()] })} className="inline-flex items-center gap-1 text-[12px] text-indigo-600 hover:underline"><Icon name="plus" /> {t("เพิ่มชิ้น", "Add piece")}</button>
      <div className="grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
        <label className="space-y-0.5"><span>{t("หน้าผ้า ซม.", "Width cm")}</span><N label={t("หน้าผ้า", "Fabric width")} big={phone} value={st.face} onChange={(v) => set({ face: v })} /></label>
        <label className="space-y-0.5"><span>{t("ผลิตกี่ใบ", "Units")}</span><N label={t("จำนวนผลิต", "Units to produce")} big={phone} value={st.qty} onChange={(v) => set({ qty: v })} /></label>
        <label className="space-y-0.5"><span>{t("เผื่อเสีย %", "Waste %")}</span><N label={t("เผื่อเสีย", "Waste allowance")} big={phone} value={waste} onChange={(v) => set({ waste: v })} /></label>
      </div>
      <label className="flex items-center gap-1.5 text-[12px] text-slate-600"><input type="checkbox" checked={rotate} onChange={(e) => set({ rotate: e.target.checked })} /> {t("หมุนชิ้นได้ (ผ้าไม่มีลายทิศทาง)", "Pieces can rotate (non-directional fabric)")}</label>
      <div className="text-[11px] text-slate-400">{t(`ค่าตั้งผ้าเดียวกับหน้าหลัก: หักริม ${fmt(fabDef.effective.trim, 1)} · เว้นรอยตัด ${fmt(fabDef.effective.gap, 1)} ซม.`, `Same fabric settings as the main page: trim ${fmt(fabDef.effective.trim, 1)} · gap ${fmt(fabDef.effective.gap, 1)} cm`)}{(st.waste != null || st.rotate != null) && <button type="button" onClick={() => set({ waste: null, rotate: null })} className="ml-1 text-indigo-600 hover:underline">{t("กลับค่าเริ่มต้น", "Reset")}</button>}</div>
      <div className="rounded-xl bg-indigo-50 px-3 py-2">
        {!res ? <div className="text-[12px] text-slate-500">{t("ใส่ขนาดชิ้น หน้าผ้า และจำนวนผลิต", "Enter piece sizes, fabric width and quantity")}</div>
          : !res.ok ? <div className="text-[12px] text-rose-600">{res.fix?.title ?? res.error}</div>
          : <>
              <div className="flex items-baseline gap-2"><b className="text-2xl font-bold tabular-nums text-indigo-700">{fmt(res.need)}</b><span className="text-indigo-700">{uTxt}</span><span className="ml-auto text-[12px] text-slate-500">{unit === "m" ? `${fmt(convertLength(res.need, "m", "yd"))} ${t("หลา", "yd")}` : `${fmt(convertLength(res.need, "yd", "m"))} ${t("ม.", "m")}`}</span></div>
              <div className="text-[11.5px] text-slate-500">{t(`ต้องซื้อ ${fmt(res.need_rounded)} ${uTxt} · ใช้ต่อใบ ${fmt(res.per_unit_cm, 1)} ซม. · คุ้ม ${fmt(res.efficiency_pct, 1)}% · รวมเผื่อเสีย ${fmt(waste, 1)}%`, `Buy ${fmt(res.need_rounded)} ${uTxt} · ${fmt(res.per_unit_cm, 1)} cm per unit · ${fmt(res.efficiency_pct, 1)}% efficient · incl. ${fmt(waste, 1)}% waste`)}</div>
            </>}
      </div>
    </div>
  );
  const sendBtn = (
    <button type="button" disabled={!good.length} onClick={send} className={`inline-flex w-full items-center justify-center gap-1 rounded-lg bg-indigo-600 font-medium text-white hover:bg-indigo-700 disabled:opacity-50 ${phone ? "h-11 text-sm" : "h-8 text-[12.5px]"}`}><Icon name="send" /> {t("ส่งเข้าคิดละเอียด (เลือกผ้า · ราคา · พิมพ์)", "Send to detailed calc (fabric · price · print)")}</button>
  );

  return (
    <>
      {!open && (
        <button type="button" onClick={() => { setOpen(true); setMini(false); }} title={t("คิดเร็ว — ใส่ขนาดแล้วได้หลาทันที", "Quick calc — enter sizes, get yardage instantly")}
          className="fixed bottom-24 right-4 z-40 inline-flex h-12 items-center gap-1.5 rounded-full bg-indigo-600 px-4 text-sm font-medium text-white shadow-lg hover:bg-indigo-700 lg:bottom-6">
          <Icon name="calculator" /> {t("คิดเร็ว", "Quick calc")}
        </button>
      )}
      {open && phone && (
        <BottomSheet open onClose={() => setOpen(false)} title={t("คิดเร็ว", "Quick calc")} subtitle={t("ใส่ขนาดแล้วได้หลาทันที", "Enter sizes, get yardage instantly")} backKey="quick-calc" footer={sendBtn}>{body}</BottomSheet>
      )}
      {open && !phone && (
        <div ref={boxRef} className="fixed z-40 w-[300px] rounded-2xl border border-indigo-200 bg-white shadow-2xl"
          style={pos ? { left: pos.x, top: pos.y } : { right: 24, bottom: 24 }}>
          <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} className="flex cursor-move select-none items-center gap-1.5 rounded-t-2xl border-b border-slate-100 bg-indigo-50/60 px-3 py-2">
            <Icon name="calculator" /> <b className="text-[13px] text-indigo-800">{t("คิดเร็ว", "Quick calc")}</b>
            {mini && res?.ok && <span className="text-[12px] tabular-nums text-indigo-700">{fmt(res.need)} {uTxt}</span>}
            <span className="ml-auto flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
              <button type="button" title={mini ? t("ขยาย", "Expand") : t("ย่อ", "Minimize")} onClick={() => setMini((v) => !v)} className="rounded p-1 text-slate-500 hover:bg-white"><Icon name={mini ? "chevron-down" : "minus"} /></button>
              <button type="button" title={t("ปิด", "Close")} onClick={() => setOpen(false)} className="rounded p-1 text-slate-500 hover:bg-white"><Icon name="x" /></button>
            </span>
          </div>
          {!mini && <div className="max-h-[70vh] space-y-2 overflow-y-auto p-3">{body}{sendBtn}</div>}
        </div>
      )}
    </>
  );
}
