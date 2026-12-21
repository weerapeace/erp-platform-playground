"use client";

// ============================================================
// FabricCalcModal — "คำนวณจำนวนผ้า" จากบรรทัดตีราคา
//   เลือกวัสดุ (ผ้า) → ใส่จำนวนที่จะผลิต → บอกว่าใช้ผ้ากี่หลา / กี่ผืน
//   คิดด้วยสูตรกลางตัวเดียวกับแอปคำนวณผ้า /fabric-calc (calcFabricBuy · เจ้าของสั่ง 2026-12-21 "ใช้กฎเดียวกับแอปแยก")
//   ค่าตั้งผ้า (หักริม · เว้นรอยตัด · เผื่อเสีย · หดตัว · หน่วย/ปัด · ตัดเป็นแผ่น) = ชุดเดียวกับแอป (useFabricCalcDefaults)
//   → ใส่ชิ้น หน้าผ้า จำนวน และค่าตั้งเท่ากัน ได้เลขเดียวกับแอปเสมอ (เทสต์ lib/__tests__/fabric-calc-defaults.test.ts)
// ============================================================

import { useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { YARD_CM } from "@/lib/fabric-calc";
import { calcFabricBuy, convertLength, layoutSheetLen, type BuyPiece, type BuyRound, type BuyUnit } from "@/lib/fabric-buy";
import { buyInputFromDefaults, putFabricHandoff, type FabricCalcDefaults } from "@/lib/fabric-calc-defaults";
import { useFabricCalcDefaults } from "@/lib/use-fabric-calc-defaults";
import { FabricLayoutPreview } from "./fabric-layout-preview";
import { printReportHtmlInNewWindow } from "@/components/report";
import { pieceLegend, pieceNumbers, planCutMarkers, renderCutSheetHtml, type CutPiece } from "@/lib/fabric-cut-sheet";
import { useT } from "@/components/i18n";

export type CalcLine = {
  key: string;
  item_id?: string | null;
  item_name?: string | null;
  width_cm?: number | null;
  length_cm?: number | null;
  pieces?: number | null;
  face_width_cm?: number | null;
  waste_percent?: number | null;
  uom?: string | null;
};

const n = (v: unknown) => Number(v) || 0;
const fmt = (v: number, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString("th-TH");

export function FabricCalcModal({ lines, onClose, initialMaterial, initialQty }: { lines: CalcLine[]; onClose: () => void;
  /** เปิดมาเลือกวัสดุนี้ไว้ (ชื่อวัสดุ) — จากปุ่มในป๊อปผังวางบนผ้าที่หัวกลุ่ม */ initialMaterial?: string | null;
  /** จำนวนใบตั้งต้น */ initialQty?: number | null }) {
  const t = useT();
  // วัสดุที่เลือกได้ = บรรทัดที่มีกว้าง×ยาว (ตัดได้จริง) จัดกลุ่มตามชื่อวัสดุ
  const materials = useMemo(() => {
    const m = new Map<string, { name: string; lines: CalcLine[] }>();
    for (const l of lines) {
      if (n(l.width_cm) <= 0 || n(l.length_cm) <= 0) continue;
      const key = (l.item_name ?? "").trim() || t("(ไม่ระบุวัสดุ)", "(No material)");
      if (!m.has(key)) m.set(key, { name: key, lines: [] });
      m.get(key)!.lines.push(l);
    }
    return [...m.values()].sort((a, b) => b.lines.length - a.lines.length);
  }, [lines, t]);

  const [matName, setMatName] = useState((initialMaterial && materials.some((m) => m.name === initialMaterial) ? initialMaterial : null) ?? materials[0]?.name ?? "");
  const cur = materials.find((x) => x.name === matName) ?? materials[0];

  const [orderQty, setOrderQty] = useState(Math.max(1, Math.round(initialQty || 1)));            // ผลิตกี่ใบ
  const [mode, setMode] = useState<"roll" | "sheet">("roll");
  const [faceWidth, setFaceWidth] = useState<number>(() => n((materials.find((m) => m.name === matName) ?? materials[0])?.lines.find((l) => n(l.face_width_cm) > 0)?.face_width_cm) || 100);
  const [sheetLength, setSheetLength] = useState(180);     // ผ้าผืน: ยาวต่อผืน
  const [showLayout, setShowLayout] = useState(true);     // โชว์ภาพผังการวาง
  const [showSet, setShowSet] = useState(false);          // เปิดแผงแก้ค่าตั้ง

  // ── ค่าตั้งผ้า = ชุดเดียวกับแอปคำนวณผ้า (ระบบ ← บริษัท ← ของฉัน) · แก้ในป๊อปได้เฉพาะงานนี้ ──
  const fabDef = useFabricCalcDefaults();
  type Over = Partial<Pick<FabricCalcDefaults, "trim" | "rotate" | "shrink" | "gap" | "waste" | "unit" | "round" | "rollLen" | "panelOn">>;
  const [over, setOver] = useState<Over>({});
  const setO = (p: Over) => setOver((o) => ({ ...o, ...p }));
  const cfg = { ...fabDef.effective, ...over };
  const nOver = (Object.keys(over) as (keyof Over)[]).filter((k) => over[k] !== fabDef.effective[k]).length;

  // ชิ้นที่ต้องตัด (ต่อใบ) — ส่งเข้าสูตรกลาง
  const buyPieces: BuyPiece[] = useMemo(() => (cur?.lines ?? []).map((l, i) => ({
    key: l.key || `p${i}`,
    label: `${n(l.width_cm)}×${n(l.length_cm)}`,
    width_cm: n(l.width_cm),
    length_cm: n(l.length_cm),
    per_unit: Math.max(0, n(l.pieces) || 0),
  })), [cur]);

  const input = useMemo(() => buyInputFromDefaults(fabDef.effective, {
    pieces: buyPieces, qty: Math.max(1, orderQty), face_width_cm: faceWidth, form: mode, sheet_length_cm: sheetLength,
  }, over), [fabDef.effective, buyPieces, orderQty, faceWidth, mode, sheetLength, over]);
  const res = useMemo(() => calcFabricBuy(input), [input]);
  const result = res.layout;   // ผังการวางจริง (ใช้หน้ากว้างใช้ได้ = หน้ากว้าง − ริม)
  const usable = res.usable_width_cm;
  const sheetLenForLayout = layoutSheetLen(input, res);
  const unitTxt = (u: BuyUnit) => (u === "m" ? t("เมตร", "m") : t("หลา", "yd"));
  const buyUnitTxt = mode === "sheet" ? t("ผืน", "sheets") : unitTxt(cfg.unit);

  // ส่งงานเข้าแอปคิดผ้า (ขั้น ② — เลือกผ้า ราคา สต็อก แล้วพิมพ์/ส่งจัดซื้อต่อ)
  const openInApp = () => {
    const ps = buyPieces.filter((p) => p.width_cm > 0 && p.length_cm > 0 && p.per_unit > 0).map(({ key: _k, ...p }) => p);
    if (!ps.length) return;
    putFabricHandoff({ pieces: ps, face: faceWidth, qty: Math.max(1, orderQty), form: mode, sheetLen: mode === "sheet" ? sheetLength : null, source: cur?.name ? `ใบออกแบบ · ${cur.name}` : "ใบออกแบบ" });
    window.open("/fabric-calc", "_blank");
  };

  const piecePerUnit = (cur?.lines ?? []).reduce((s, l) => s + Math.max(0, n(l.pieces)), 0);
  // ใบวิธีตัด (ของกลาง lib/fabric-cut-sheet · เจ้าของขอ 2026-11-13) — เลขชิ้นในผังตรงกับตารางในใบพิมพ์
  const cutPieces: CutPiece[] = useMemo(() => (cur?.lines ?? []).map((l, i) => ({
    key: l.key || `p${i}`, label: `${n(l.width_cm)}×${n(l.length_cm)}`, width_cm: n(l.width_cm), length_cm: n(l.length_cm), per_unit: Math.max(0, n(l.pieces) || 0), no_rotate: !cfg.rotate,
  })).filter((p) => p.width_cm > 0 && p.length_cm > 0 && p.per_unit > 0), [cur, cfg.rotate]);
  const nums = useMemo(() => pieceNumbers(cutPieces), [cutPieces]);
  const printCut = () => {
    if (!cutPieces.length || !(usable > 0)) return;
    const date = new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
    const plan = planCutMarkers({ pieces: cutPieces, qty: Math.max(1, orderQty), faceWidthCm: usable, sheetLengthCm: sheetLenForLayout, allowRotate: cfg.rotate, gapCm: cfg.gap });
    printReportHtmlInNewWindow(renderCutSheetHtml(`วิธีตัด ${cur?.name ?? ""}`.trim(), [{
      title: "ใบวิธีตัด", date, fabric_name: cur?.name ?? "-", face_full_cm: faceWidth, usable_cm: usable, sheet_length_cm: sheetLenForLayout,
      qty: Math.max(1, orderQty), legend: pieceLegend(cutPieces, Math.max(1, orderQty)), plan, waste_pct: cfg.waste, unit_label: res.unit_label, status: null,
    }]));
  };
  const inCls = "h-9 w-full px-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500";

  return (
    <ERPModal open onClose={onClose} title={t("🧮 คำนวณจำนวนผ้า", "🧮 Fabric calculator")} size="lg"
      description={t("ใช้สูตรและค่าตั้งผ้าเดียวกับแอปคำนวณผ้า — วางชิ้นจริงบนหน้าผ้าแล้วบอกว่าต้องซื้อเท่าไหร่", "Same formula and fabric settings as the fabric calculator app — lays the real pieces on the fabric and tells you how much to buy")}
      footer={<div className="flex w-full items-center gap-2">
        {materials.length > 0 && <button onClick={printCut} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("พิมพ์วิธีตัด", "Print cutting plan")}</button>}
        {materials.length > 0 && <button onClick={openInApp} title={t("ส่งชิ้น หน้าผ้า และจำนวนไปแอปคำนวณผ้า (เลือกผ้า ราคา สต็อก ส่งจัดซื้อต่อ)", "Send pieces, width and quantity to the fabric calculator app (pick fabric, price, stock, send to purchasing)")} className="h-9 px-3 text-sm font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50">{t("เปิดคิดละเอียดในแอป ↗", "Open in fabric app ↗")}</button>}
        <button onClick={onClose} className="ml-auto h-9 px-4 text-sm font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200">{t("ปิด", "Close")}</button>
      </div>}>
      {materials.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-400">{t("ยังไม่มีบรรทัดที่กรอก กว้าง×ยาว — กรอกขนาดชิ้นในตารางตีราคาก่อน", "No lines with width×length yet — enter piece sizes in the costing table first")}</p>
      ) : (
        <div className="space-y-4">
          {/* เลือกวัสดุ + จำนวนผลิต */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-[12px] text-slate-500 sm:col-span-2">{t("วัสดุที่จะคำนวณ", "Material to calculate")}
              <select value={matName} onChange={(e) => setMatName(e.target.value)} className={`${inCls} mt-1`}>
                {materials.map((m) => <option key={m.name} value={m.name}>{m.name} ({t(`${m.lines.length} บรรทัด`, `${m.lines.length} lines`)})</option>)}
              </select>
            </label>
            <label className="text-[12px] text-slate-500">{t("ผลิตกี่ใบ", "Units to produce")}
              <input type="number" min={1} value={orderQty} onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))} className={`${inCls} mt-1 text-right`} />
            </label>
          </div>

          <p className="text-[12px] text-slate-500 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100">
            {t("สูตรนี้ใช้", "This recipe uses")} <b className="text-slate-700">{t(`${piecePerUnit} ชิ้น`, `${piecePerUnit} pcs`)}</b>{t("/ใบ · ผลิต", "/unit · producing")} {orderQty} {t("ใบ = ต้องตัดทั้งหมด", "units = cut a total of")} <b className="text-slate-700">{t(`${res.total_pieces || piecePerUnit * orderQty} ชิ้น`, `${res.total_pieces || piecePerUnit * orderQty} pcs`)}</b>
          </p>

          {/* แบบผ้า */}
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setMode("roll")} className={`h-9 px-3.5 text-[13px] font-medium rounded-lg border ${mode === "roll" ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500"}`}>{t("🧵 ผ้าเมตร/หลา (ต่อเนื่อง)", "🧵 Roll fabric by m/yd (continuous)")}</button>
            <button onClick={() => setMode("sheet")} className={`h-9 px-3.5 text-[13px] font-medium rounded-lg border ${mode === "sheet" ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500"}`}>{t("🟦 ผ้าผืน (ขนาดตายตัว)", "🟦 Fabric sheet (fixed size)")}</button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="text-[12px] text-slate-500">{t("หน้ากว้างผ้า (ซม.)", "Fabric width (cm)")}
              <input type="number" min={1} step="any" value={faceWidth} onChange={(e) => setFaceWidth(Number(e.target.value) || 0)} className={`${inCls} mt-1 text-right`} />
            </label>
            {mode === "sheet" && (
              <label className="text-[12px] text-slate-500">{t("ยาวต่อผืน (ซม.)", "Length per sheet (cm)")}
                <input type="number" min={1} step="any" value={sheetLength} onChange={(e) => setSheetLength(Number(e.target.value) || 0)} className={`${inCls} mt-1 text-right`} />
              </label>
            )}
            <label className="text-[12px] text-slate-500">{t("หักริม รวม 2 ข้าง (ซม.)", "Selvedge trim, both sides (cm)")}
              <input type="number" min={0} step="any" value={cfg.trim} onChange={(e) => setO({ trim: Number(e.target.value) || 0 })} className={`${inCls} mt-1 text-right`} />
            </label>
            <label className="text-[12px] text-slate-500">{t("ผ้าหดตัว %", "Shrinkage %")}
              <input type="number" min={0} step="any" value={cfg.shrink} onChange={(e) => setO({ shrink: Number(e.target.value) || 0 })} className={`${inCls} mt-1 text-right`} />
            </label>
          </div>

          {/* ค่าตั้งผ้า — ชุดเดียวกับแอปคำนวณผ้า */}
          <div className="rounded-lg border border-slate-200 bg-slate-50">
            <button type="button" onClick={() => setShowSet((v) => !v)} className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 text-left text-[12px] text-slate-600">
              <b className="font-semibold text-slate-700">{t("ค่าตั้งผ้า", "Fabric settings")}</b>
              <span className="text-slate-500">{nOver ? t(`แก้เฉพาะงานนี้ ${nOver} ช่อง`, `${nOver} changed for this job`) : !fabDef.loaded ? t("กำลังโหลด…", "Loading…") : fabDef.source === "mine" ? t("ใช้ค่าของคุณ", "Using your defaults") : fabDef.source === "company" ? t("ใช้ค่าของบริษัท", "Using company defaults") : t("ใช้ค่าของระบบ", "Using system defaults")}</span>
              <span className="text-slate-400">· {t(`เว้นรอยตัด ${fmt(cfg.gap, 1)} · เผื่อเสีย ${fmt(cfg.waste, 1)}% · ${cfg.round === "none" ? "ไม่ปัด" : cfg.round === "roll" ? "ปัดเป็นม้วน" : "ปัดเป็นหน่วยเต็ม"}${cfg.panelOn && mode === "roll" ? " · ตัดเป็นแผ่นก่อน" : ""}`, `gap ${fmt(cfg.gap, 1)} · waste ${fmt(cfg.waste, 1)}% · ${cfg.round === "none" ? "no rounding" : cfg.round === "roll" ? "round to roll" : "round to whole unit"}${cfg.panelOn && mode === "roll" ? " · cut into panels" : ""}`)}</span>
              <span className="ml-auto text-indigo-600">{showSet ? t("▲ ซ่อน", "▲ Hide") : t("▼ แก้ค่าตั้ง", "▼ Edit settings")}</span>
            </button>
            {showSet && (
              <div className="space-y-3 border-t border-slate-200 px-3 py-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="text-[12px] text-slate-500">{t("เผื่อเสีย %", "Waste allowance %")}
                    <input type="number" min={0} step="any" value={cfg.waste} onChange={(e) => setO({ waste: Number(e.target.value) || 0 })} className={`${inCls} mt-1 text-right`} />
                  </label>
                  <label className="text-[12px] text-slate-500">{t("เว้นรอยตัด (ซม.)", "Cutting gap (cm)")}
                    <input type="number" min={0} step="any" value={cfg.gap} onChange={(e) => setO({ gap: Number(e.target.value) || 0 })} className={`${inCls} mt-1 text-right`} />
                  </label>
                  {mode === "roll" && (
                    <label className="text-[12px] text-slate-500">{t("ซื้อเป็น", "Buy in")}
                      <select value={cfg.unit} onChange={(e) => setO({ unit: e.target.value as BuyUnit })} className={`${inCls} mt-1`}>
                        <option value="yd">{t("หลา", "Yards")}</option><option value="m">{t("เมตร", "Meters")}</option>
                      </select>
                    </label>
                  )}
                  {mode === "roll" && (
                    <label className="text-[12px] text-slate-500">{t("ปัดขึ้น", "Round up")}
                      <select value={cfg.round} onChange={(e) => setO({ round: e.target.value as BuyRound })} className={`${inCls} mt-1`}>
                        <option value="none">{t("ไม่ปัด", "No rounding")}</option><option value="unit">{t("หน่วยเต็ม", "Whole unit")}</option><option value="roll">{t("ม้วนเต็ม", "Whole roll")}</option>
                      </select>
                    </label>
                  )}
                  {mode === "roll" && cfg.round === "roll" && (
                    <label className="text-[12px] text-slate-500">{t(`1 ม้วนยาว (${unitTxt(cfg.unit)})`, `1 roll length (${unitTxt(cfg.unit)})`)}
                      <input type="number" min={1} step="any" value={cfg.rollLen} onChange={(e) => setO({ rollLen: Number(e.target.value) || 0 })} className={`${inCls} mt-1 text-right`} />
                    </label>
                  )}
                </div>
                <label className="flex items-center gap-2 text-[13px] text-slate-600">
                  <input type="checkbox" checked={cfg.rotate} onChange={(e) => setO({ rotate: e.target.checked })} className="w-4 h-4 accent-indigo-600" />
                  {t("หมุนชิ้นได้ 90° (ผ้าไม่มีลายทิศทาง — ถ้าผ้ามีลายต้องวางตามลาย ให้เอาติ๊กออก)", "Pieces can rotate 90° (non-directional fabric — untick if the fabric has a pattern that must follow its direction)")}
                </label>
                {mode === "roll" && (fabDef.effective.panelOn || over.panelOn != null) && (
                  <label className="flex items-center gap-2 text-[13px] text-slate-600">
                    <input type="checkbox" checked={!!cfg.panelOn} onChange={(e) => setO({ panelOn: e.target.checked })} className="w-4 h-4 accent-indigo-600" />
                    {t(`ตัดเป็นแผ่นก่อน (แผ่นยาวไม่เกิน ${fmt(cfg.panelMax, 0)} ซม. · เสียขอบข้างละ ${fmt(cfg.panelEdge, 1)} ซม.)`, `Cut into panels first (max ${fmt(cfg.panelMax, 0)} cm · ${fmt(cfg.panelEdge, 1)} cm edge each side)`)}
                  </label>
                )}
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  {nOver > 0 && <button type="button" onClick={() => setOver({})} className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-600 hover:bg-slate-50">{t("กลับค่าเริ่มต้น", "Reset to defaults")}</button>}
                  <span className="text-slate-400">{t("ค่าที่แก้ตรงนี้ใช้เฉพาะงานนี้ · ตั้งค่าเริ่มต้นของคุณ/บริษัทได้ที่แอปคำนวณผ้า", "Changes here apply to this job only · set your/company defaults in the fabric calculator app")}</span>
                </div>
              </div>
            )}
          </div>

          {/* ผลลัพธ์ */}
          {!res.ok || !result ? (
            <div className="px-3.5 py-3 rounded-lg bg-amber-50 border border-amber-200 text-[13px] text-amber-800">
              <div>⚠️ {res.fix?.title ?? res.error}</div>
              {res.fix?.detail && <div className="mt-0.5 text-[12px] text-amber-700">{res.fix.detail}</div>}
            </div>
          ) : (
            <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/40 p-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {mode === "roll" ? (
                  <>
                    <Stat label={t("ต้องซื้อ", "To buy")} value={`${fmt(res.need_rounded)} ${buyUnitTxt}`} big
                      hint={res.need_rounded !== res.need ? t(`คิดได้ ${fmt(res.need)} ${buyUnitTxt} (ปัดขึ้นตามค่าตั้ง)`, `calculated ${fmt(res.need)} ${buyUnitTxt} (rounded up per settings)`) : undefined} />
                    <Stat label={t("เท่ากับ", "Equals")} value={cfg.unit === "m" ? `${fmt(convertLength(res.need, "m", "yd"))} ${unitTxt("yd")}` : `${fmt(convertLength(res.need, "yd", "m"))} ${unitTxt("m")}`}
                      hint={res.rolls ? t(`${res.rolls} ม้วน`, `${res.rolls} rolls`) : undefined} />
                  </>
                ) : (
                  <>
                    <Stat label={t("ต้องใช้", "Needed")} value={t(`${res.need_rounded} ผืน`, `${res.need_rounded} sheets`)} big />
                    <Stat label={t("ผืนละ", "Per sheet")} value={t(`${fmt(faceWidth, 0)}×${fmt(sheetLength, 0)} ซม.`, `${fmt(faceWidth, 0)}×${fmt(sheetLength, 0)} cm`)} />
                  </>
                )}
                <Stat label={t("ความยาวที่วางจริง", "Actual laid length")} value={t(`${fmt(res.used_length_cm, 1)} ซม.`, `${fmt(res.used_length_cm, 1)} cm`)}
                  hint={res.panel ? t(`ตัดเป็นแผ่น ${res.panel.sheets} แผ่น × ${fmt(res.panel.length_cm, 0)} ซม.`, `${res.panel.sheets} panels × ${fmt(res.panel.length_cm, 0)} cm`) : t(`${result.rows.length} แถว · หน้าใช้ได้ ${fmt(usable, 1)} ซม.`, `${result.rows.length} rows · usable width ${fmt(usable, 1)} cm`)} />
                {/* วัดคุณภาพการวางล้วน ๆ (ยังไม่รวมเผื่อเสีย) */}
                <Stat label={t("วางได้คุ้ม (ไม่รวมเผื่อเสีย)", "Layout efficiency (excl. waste allowance)")} value={`${fmt(res.efficiency_pct, 1)}%`}
                  hint={res.efficiency_pct >= 85 ? t("ดีมาก", "Very good") : res.efficiency_pct >= 75 ? t("ดี", "Good") : res.efficiency_pct >= 60 ? t("พอใช้", "Fair") : t("เศษเยอะ", "High waste")} />
              </div>
              {result.sampledFrom && (
                <p className="mt-3 text-[11.5px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {t(`ℹ️ งานล็อตใหญ่ (${result.sampledFrom.total.toLocaleString("th-TH")} ชิ้น) — ระบบจำลองการวางจาก ${result.sampledFrom.simulated.toLocaleString("th-TH")} ชิ้นแล้วขยายผลตามสัดส่วน (การวางซ้ำรูปแบบเดิม ตัวเลขจึงใกล้เคียงของจริง)`, `ℹ️ Large lot (${result.sampledFrom.total.toLocaleString("th-TH")} pcs) — the system simulated ${result.sampledFrom.simulated.toLocaleString("th-TH")} pcs and scaled up proportionally (the layout repeats, so the numbers are close to reality)`)}
                </p>
              )}
              {/* ผ้าที่ต้องซื้อหายไปไหนบ้าง — แยก "เศษจากการวาง" ออกจาก "เผื่อเสียที่เราตั้งเอง" */}
              <div className="mt-3 pt-3 border-t border-emerald-200/70 space-y-1 text-[11.5px] text-slate-600">
                <div className="font-medium text-slate-700">{t("ผ้าที่ต้องซื้อ 100% แบ่งเป็น", "Fabric to buy (100%) breaks down into")}</div>
                <WasteBar
                  piece={res.efficiency_pct}
                  packWaste={100 - res.efficiency_pct}
                  allowance={cfg.waste}
                />
                <p className="text-slate-400">
                  {t(`* “เศษจากการวาง” คือช่องว่างที่ตัดชิ้นอื่นไม่ได้ · “เผื่อเสีย ${fmt(cfg.waste, 0)}%” คือส่วนที่เราตั้งเผื่อไว้เอง (ลดได้ที่ช่องเผื่อเสีย)`, `* “Layout scrap” is gaps where no other piece fits · “Waste allowance ${fmt(cfg.waste, 0)}%” is the buffer you set yourself (lower it in the waste allowance box)`)}
                </p>
              </div>

              {/* ทำไมเหลือเศษ — ขนาดชิ้นกับหน้ากว้างผ้าไม่ลงตัว (บอกให้รู้ว่าแก้ที่ไหนได้) */}
              {(result.fitHints?.length ?? 0) > 0 && (
                <div className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11.5px] text-amber-800 space-y-0.5">
                  <div className="font-medium">{t(`ทำไมยังเหลือเศษ — ขนาดชิ้นกับหน้าผ้าใช้ได้ ${fmt(usable, 1)} ซม. ไม่ลงตัว`, `Why there is scrap — piece sizes don't fit evenly into the ${fmt(usable, 1)} cm usable width`)}</div>
                  {result.fitHints!.map((h, i) => (
                    <div key={i}>
                      • {t("ชิ้น", "Piece")} <b>{h.label}</b> {t(`วางได้ ${h.perRow} ชิ้น/แถว → เหลือแถบว่างกว้าง`, `fits ${h.perRow} pcs/row → leaves an empty strip of`)} <b>{t(`${fmt(h.leftoverCm, 1)} ซม.`, `${fmt(h.leftoverCm, 1)} cm`)}</b>
                      {h.suggestFaceCm ? <> · {t("ถ้าใช้ผ้าหน้ากว้าง", "with a fabric width of")} <b>{t(`${h.suggestFaceCm} ซม.`, `${h.suggestFaceCm} cm`)}</b> {t(`จะวางได้ ${h.perRow + 1} ชิ้น/แถว`, `you could fit ${h.perRow + 1} pcs/row`)}</> : null}
                    </div>
                  ))}
                </div>
              )}

              <p className="mt-3 text-[11.5px] text-slate-500">
                {mode === "roll" && res.naive > 0 && <>{t(`เทียบวิธีเดิม (เอาพื้นที่ ÷ หน้ากว้าง) = ${fmt(res.naive)} ${buyUnitTxt} ·`, `Old method (area ÷ width) = ${fmt(res.naive)} ${buyUnitTxt} ·`)} {t("วิธีนี้คิดเศษที่ตัดไม่ได้ด้วย จึงมักมากกว่า", "this method also counts unusable scrap, so it is usually higher by")} {`${fmt((res.need / res.naive - 1) * 100, 0)}%`} · </>}
                {mode === "roll" && <>{t(`1 หลา = ${YARD_CM} ซม.`, `1 yd = ${YARD_CM} cm`)}</>}
                {result.strategiesTried ? <> · {t(`ระบบลองวาง ${result.strategiesTried} แบบแล้วเลือกแบบที่ประหยัดผ้าที่สุด`, `tried ${result.strategiesTried} layouts and picked the one that uses the least fabric`)}</> : null}
              </p>
            </div>
          )}

          {/* ภาพผังการวาง (เฟส 2) */}
          {res.ok && result && (
            <div className="rounded-xl border border-slate-200 p-3">
              <button onClick={() => setShowLayout((v) => !v)}
                className="w-full flex items-center justify-between text-[13px] font-medium text-slate-700">
                <span>{t("🖼️ ดูผังการวางบนหน้าผ้า", "🖼️ View layout on fabric")}</span>
                <span className="text-[11px] text-slate-400">{showLayout ? t("▲ ซ่อน", "▲ Hide") : t("▼ แสดง", "▼ Show")}</span>
              </button>
              {showLayout && <div className="mt-3"><FabricLayoutPreview result={result} faceWidthCm={usable} sheetLengthCm={sheetLenForLayout} mode={sheetLenForLayout ? "sheet" : "roll"} numbers={nums} /></div>}
            </div>
          )}

          {/* รายการชิ้น */}
          {cur && (
            <details className="rounded-lg border border-slate-200">
              <summary className="px-3 py-2 text-[12.5px] text-slate-600 cursor-pointer">{t(`ชิ้นที่ต้องตัด (${cur.lines.length} แบบ)`, `Pieces to cut (${cur.lines.length} types)`)}</summary>
              <div className="px-3 pb-2 max-h-[30vh] overflow-y-auto">
                {cur.lines.map((l, i) => (
                  <div key={l.key || i} className="flex items-center gap-2 py-1.5 border-b border-slate-50 last:border-0 text-[12.5px]">
                    <span className="text-slate-700 tabular-nums">{n(l.width_cm)} × {n(l.length_cm)} {t("ซม.", "cm")}</span>
                    <span className="text-slate-400">× {n(l.pieces) || 0} {t("ชิ้น/ใบ", "pcs/unit")}</span>
                    <span className="ml-auto font-medium text-slate-600 tabular-nums">= {(n(l.pieces) || 0) * orderQty} {t("ชิ้น", "pcs")}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
          <p className="text-[11px] text-slate-400">{t("* เป็นการประมาณเพื่อตีราคา (วางแนวตรงเป็นแถว) — ช่างตัดจริงวางสลับฟันปลาอาจประหยัดกว่านี้เล็กน้อย", "* An estimate for costing (pieces laid straight in rows) — a real cutter staggering pieces may save a little more")}</p>
        </div>
      )}
    </ERPModal>
  );
}

/** แถบสัดส่วน: ชิ้นจริง / เศษจากการวาง / เผื่อเสีย (รวม = ผ้าที่ต้องซื้อ) */
function WasteBar({ piece, packWaste, allowance }: { piece: number; packWaste: number; allowance: number }) {
  const t = useT();
  const p = Math.max(0, piece), w = Math.max(0, packWaste), a = Math.max(0, allowance);
  const sum = p + w + a || 1;
  const pct = (v: number) => `${(v / sum) * 100}%`;
  return (
    <>
      <div className="flex h-3 w-full overflow-hidden rounded-full border border-slate-200">
        <div style={{ width: pct(p) }} className="bg-emerald-500" title={t("ชิ้นงานจริง", "Actual pieces")} />
        <div style={{ width: pct(w) }} className="bg-rose-300" title={t("เศษจากการวาง", "Layout scrap")} />
        <div style={{ width: pct(a) }} className="bg-amber-300" title={t("เผื่อเสีย", "Waste allowance")} />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        <span><span className="inline-block h-2 w-2 rounded-sm bg-emerald-500 mr-1" />{t("ชิ้นงานจริง", "Actual pieces")} {(p / sum * 100).toFixed(1)}%</span>
        <span><span className="inline-block h-2 w-2 rounded-sm bg-rose-300 mr-1" />{t("เศษจากการวาง", "Layout scrap")} {(w / sum * 100).toFixed(1)}%</span>
        <span><span className="inline-block h-2 w-2 rounded-sm bg-amber-300 mr-1" />{t("เผื่อเสีย", "Waste allowance")} {(a / sum * 100).toFixed(1)}%</span>
      </div>
    </>
  );
}

function Stat({ label, value, hint, big }: { label: string; value: string; hint?: string; big?: boolean }) {
  return (
    <div>
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`font-bold text-slate-800 mt-0.5 ${big ? "text-[22px] text-emerald-700" : "text-[15px]"}`}>{value}</div>
      {hint && <div className="text-[10.5px] text-slate-400">{hint}</div>}
    </div>
  );
}
