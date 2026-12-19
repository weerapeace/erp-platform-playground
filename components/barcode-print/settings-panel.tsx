"use client";

/**
 * แผงตั้งค่าหน้าพิมพ์ฉลาก (ของกลาง · หน้าพิมพ์ /print/barcode-labels) — 2026-12-19 จัดใหม่ให้ง่าย
 *   <LabelKindSwitch value onChange />            ปุ่มลัด QR / บาร์โค้ด / ทั้งคู่ บนหัวหน้าพิมพ์
 *   <LabelSettingsPanel … />                      เนื้อหาในแผงข้าง (Drawer) / แผ่นล่างบนมือถือ (BottomSheet)
 * กลุ่ม: แม่แบบ · 1 กระดาษ/ม้วน · 2 ขนาด (แถบ S–XL) · 3 ข้อความบนฉลาก · 4 จัดหน้าเอง · ขั้นสูง (ตัวเลขละเอียด/จูนตำแหน่ง/สี)
 */
import { useState, type ReactNode } from "react";
import { DrawerSection } from "@/components/modal/drawer-parts";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useT } from "@/components/i18n";
import {
  LABEL_PRESETS, ROLL_PRESETS, countLabelOpts, presetToCustom, BARCODE_FORMATS, encodeForFormat, type BarcodeFormat, SIZE_STEPS, nearestSizeStep, rollDriverSize, resolveSizes,
  type CustomLayout, type ElemSizes, type LabelKind, type PrintOpts, type SavedTemplate,
} from "./labels";
import { TemplateMenu } from "./template-menu";

export function LabelKindSwitch({ value, onChange }: { value: LabelKind; onChange: (k: LabelKind) => void }) {
  const t = useT();
  const items: { k: LabelKind; icon: string; label: string }[] = [
    { k: "qr", icon: "qrcode", label: "QR" },
    { k: "barcode", icon: "barcode", label: t("บาร์โค้ด", "Barcode") },
    { k: "both", icon: "columns", label: t("ทั้งคู่", "Both") },
  ];
  return (
    <div role="radiogroup" aria-label={t("ชนิดโค้ดบนฉลาก", "Code type")} className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white">
      {items.map((x) => (
        <button key={x.k} type="button" role="radio" aria-checked={value === x.k} onClick={() => onChange(x.k)}
          className={`inline-flex h-[34px] items-center gap-1 px-3 text-sm ${value === x.k ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"} ${x.k !== "qr" ? "border-l border-slate-200" : ""}`}>
          <Icon name={x.icon} /> {x.label}
        </button>
      ))}
    </div>
  );
}

type Props = {
  opts: PrintOpts;
  autoCodeH: number; autoFont: number;
  updateOpts: (p: Partial<PrintOpts>) => void;
  updateCustom: (p: Partial<CustomLayout>) => void;
  updateSizes: (p: Partial<ElemSizes>) => void;
  templates: SavedTemplate[]; defaultTpl: string | null;
  onLoadTemplate: (name: string) => void; onSaveTemplate: () => void;
  onSetDefault: (name: string) => void; onRename: (name: string) => void; onDelete: (name: string) => void;
  onFreeEdit: () => void;
  /** รหัสที่จะพิมพ์ (ไว้เตือนดวงที่ใช้กับประเภทบาร์โค้ดไม่ได้) */
  codes?: string[];
};

const field = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm";

function Num({ label, value, on, hi }: { label: string; value: number; on: (v: number) => void; hi?: boolean }) {
  return (
    <label className="flex flex-col gap-0.5 text-xs">
      <span className={hi ? "font-medium text-indigo-600" : "text-slate-500"}>{label}</span>
      <input type="number" step={0.5} value={value} onChange={(e) => on(Number(e.target.value))} className="h-8 rounded-lg border border-slate-200 px-2 text-sm tabular-nums" />
    </label>
  );
}
function Chip({ on, label, set }: { on: boolean; label: string; set: (v: boolean) => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => set(!on)}
      className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {on && <Icon name="check" />} {label}
    </button>
  );
}
function StepSlider({ label, idx, custom, onPick, onCustom }: { label: ReactNode; idx: number; custom: boolean; onPick: (i: number) => void; onCustom: () => void }) {
  const t = useT();
  const on = "bg-indigo-50 font-medium text-indigo-700", off = "text-slate-600 hover:bg-slate-50";
  return (
    <div>
      <div className="mb-1 text-xs text-slate-500">{label}</div>
      <div className="grid grid-cols-5 overflow-hidden rounded-lg border border-slate-200">
        {SIZE_STEPS.map((s, i) => (
          <button key={s.key} type="button" onClick={() => onPick(i)} aria-pressed={!custom && i === idx}
            className={`h-8 text-sm ${i ? "border-l border-slate-200" : ""} ${!custom && i === idx ? on : off}`}>{s.key}</button>
        ))}
        <button type="button" onClick={onCustom} aria-pressed={custom} className={`h-8 border-l border-slate-200 text-xs ${custom ? on : off}`}>{t("ตั้งเอง", "Custom")}</button>
      </div>
    </div>
  );
}

/** ช่องตัวเลข + ปุ่ม −/+ ทีละ 0.5 มม. (ช่องขอบกระดาษ) */
function MarginNum({ label, value, on }: { label: string; value: number; on: (v: number) => void }) {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return (
    <label className="flex flex-col items-center gap-0.5 text-xs text-slate-500">{label}
      <input type="number" step={0.5} value={value} onChange={(e) => on(Number(e.target.value) || 0)} aria-label={label}
        className="h-8 w-16 rounded-lg border border-slate-200 px-1 text-center text-sm tabular-nums" onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); on(r1(value + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 2 : 0.5))); } }} />
    </label>
  );
}

export function LabelSettingsPanel(p: Props) {
  const t = useT();
  const { opts, updateOpts, updateCustom, updateSizes } = p;
  const custom = opts.custom;
  const rs = resolveSizes(opts.sizes, p.autoCodeH, p.autoFont);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  // กระดาษ: ม้วนสำเร็จรูป / A4 สำเร็จรูป / ตั้งเอง
  const rollMatch = custom ? ROLL_PRESETS.find((r) => r.layout.labelW === custom.labelW && r.layout.labelH === custom.labelH && r.layout.cols === custom.cols && r.layout.mode === custom.mode) : undefined;
  const a4Match = custom && custom.mode === "a4" ? LABEL_PRESETS.find((x) => { const c = presetToCustom(x.key); return c.labelW === custom.labelW && c.labelH === custom.labelH && c.cols === custom.cols; }) : undefined;
  const [paperCustom, setPaperCustom] = useState(false);
  const paperVal = paperCustom ? "custom" : custom ? (rollMatch ? `roll:${rollMatch.key}` : a4Match ? `a4:${a4Match.key}` : "custom") : `a4:${opts.preset}`;
  const pickPaper = (v: string) => {
    if (v === "custom") { setPaperCustom(true); if (!custom) updateOpts({ custom: presetToCustom(opts.preset) }); return; }
    setPaperCustom(false);
    if (v.startsWith("roll:")) { const r = ROLL_PRESETS.find((x) => x.key === v.slice(5)); if (r) updateOpts({ custom: { ...r.layout } }); }
    else if (v.startsWith("a4:")) updateOpts({ custom: null, preset: v.slice(3) });
  };

  // ขนาด M = ค่าที่จูนไว้กับม้วนนั้น (ม้วนสำเร็จรูป) ไม่งั้น = ขนาดอัตโนมัติของดวง
  const auto = resolveSizes(rollMatch ? countLabelOpts(rollMatch.key).sizes : undefined, p.autoCodeH, p.autoFont);
  const codeCur = opts.showQR ? rs.qr : rs.barcodeH, codeAuto = opts.showQR ? auto.qr : auto.barcodeH;
  const codeIdx = nearestSizeStep(codeCur, codeAuto);
  const fontIdx = nearestSizeStep(rs.fontCode, auto.fontCode);
  const offStep = (cur: number, a: number, i: number) => Math.abs(cur - r1(a * SIZE_STEPS[i].f)) > 0.15;
  const [sizeCustom, setSizeCustom] = useState(false);
  const codeIsCustom = sizeCustom || offStep(codeCur, codeAuto, codeIdx);
  const fontIsCustom = sizeCustom || offStep(rs.fontCode, auto.fontCode, fontIdx);
  const pickCode = (i: number) => { setSizeCustom(false); updateSizes({ qr: r1(auto.qr * SIZE_STEPS[i].f), barcodeH: r1(auto.barcodeH * SIZE_STEPS[i].f) }); };
  const pickFont = (i: number) => { setSizeCustom(false); updateSizes({ fontCode: r1(auto.fontCode * SIZE_STEPS[i].f), fontName: r1(auto.fontName * SIZE_STEPS[i].f), fontPrice: r1(auto.fontPrice * SIZE_STEPS[i].f) }); };

  // จัดหน้า: A4 สำเร็จรูป → แปลงเป็นตั้งเองค่าเท่าเดิมก่อน แล้วค่อยปรับ
  const base = custom ?? presetToCustom(opts.preset);
  const align = (patch: Partial<CustomLayout>) => (custom ? updateCustom(patch) : updateOpts({ custom: { ...presetToCustom(opts.preset), ...patch } }));
  const nudge = (dx: number, dy: number, big: boolean) => { const k = big ? 2 : 0.5; align({ offsetX: r1((base.offsetX ?? 0) + dx * k), offsetY: r1((base.offsetY ?? 0) + dy * k) }); };
  const isRollRow = base.mode === "roll" && (base.rollSplit ?? "row") === "row";

  return (
    <div className="space-y-3">
      {/* แม่แบบ */}
      <DrawerSection title={t("แม่แบบ", "Template")} right={<TemplateMenu templates={p.templates} defaultTpl={p.defaultTpl} onLoad={p.onLoadTemplate} onSetDefault={p.onSetDefault} onRename={p.onRename} onDelete={p.onDelete} />}>
        <div className="flex gap-2">
          <select value="" onChange={(e) => { if (e.target.value) p.onLoadTemplate(e.target.value); e.currentTarget.value = ""; }} className={field} aria-label={t("โหลดแม่แบบ", "Load template")}>
            <option value="">{t("โหลดแม่แบบ…", "Load a template…")}</option>
            {p.templates.map((x) => <option key={x.name} value={x.name}>{x.name === p.defaultTpl ? "⭐ " : ""}{x.name}</option>)}
          </select>
          <button type="button" onClick={p.onSaveTemplate} className="h-9 shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-sm text-indigo-700 hover:bg-indigo-100">
            <Icon name="device-floppy" /> {t("บันทึก", "Save")}
          </button>
        </div>
        {p.defaultTpl && <p className="mt-1 text-[11px] text-amber-700">⭐ {t(`ค่าเริ่มต้นของคุณ: ${p.defaultTpl}`, `Your default: ${p.defaultTpl}`)}</p>}
      </DrawerSection>

      {/* 1 กระดาษ / ขนาดฉลาก */}
      <DrawerSection title={t("1 · กระดาษ / ขนาดฉลาก", "1 · Paper / label size")}>
        <select value={paperVal} onChange={(e) => pickPaper(e.target.value)} className={field} aria-label={t("กระดาษ", "Paper")}>
          <optgroup label={t("ม้วนสติกเกอร์ (เครื่องรีดร้อน)", "Sticker roll (thermal)")}>
            {ROLL_PRESETS.map((r) => <option key={r.key} value={`roll:${r.key}`}>{r.label}</option>)}
          </optgroup>
          <optgroup label="A4">
            {LABEL_PRESETS.map((x) => <option key={x.key} value={`a4:${x.key}`}>{x.label}</option>)}
          </optgroup>
          <option value="custom">{custom && paperVal === "custom" ? t(`ตั้งเอง: ${custom.labelW}×${custom.labelH} มม. · ${custom.cols} ต่อแถว`, `Custom: ${custom.labelW}×${custom.labelH} mm · ${custom.cols} per row`) : t("ตั้งเอง…", "Custom…")}</option>
        </select>
        {paperVal === "custom" && custom && (
          <div className="mt-2 space-y-2">
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
              {(["roll", "a4"] as const).map((m) => (
                <button key={m} type="button" onClick={() => updateCustom({ mode: m })} aria-pressed={custom.mode === m}
                  className={`h-8 px-3 text-xs ${m === "a4" ? "border-l border-slate-200" : ""} ${custom.mode === m ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600"}`}>
                  {m === "roll" ? t("ม้วน", "Roll") : "A4"}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Num label={t("กว้างดวง (มม.)", "Label W (mm)")} value={custom.labelW} on={(v) => updateCustom({ labelW: Math.max(5, v) })} />
              <Num label={t("สูงดวง (มม.)", "Label H (mm)")} value={custom.labelH} on={(v) => updateCustom({ labelH: Math.max(5, v) })} />
              <Num label={t("ต่อแถว", "Per row")} value={custom.cols} on={(v) => updateCustom({ cols: Math.max(1, Math.floor(v)) })} />
              <Num label={t("ช่องไฟ นอน", "Gap X")} value={custom.gapX} on={(v) => updateCustom({ gapX: Math.max(0, v) })} />
              <Num label={t("ช่องไฟ ตั้ง", "Gap Y")} value={custom.gapY} on={(v) => updateCustom({ gapY: Math.max(0, v) })} />
              {custom.mode === "roll" && <Num label={t("กว้างม้วน", "Roll width")} value={custom.rollWidth} on={(v) => updateCustom({ rollWidth: Math.max(10, v) })} />}
            </div>
          </div>
        )}
        {custom?.mode === "roll" && (
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">{t("พิมพ์แบบ", "Feed")}
            {(["row", "continuous"] as const).map((m) => (
              <button key={m} type="button" onClick={() => updateCustom({ rollSplit: m })}
                className={`h-7 rounded-lg border px-2.5 text-xs ${(custom.rollSplit ?? "row") === m ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>
                {m === "row" ? t("แยกทีละแถว", "Row by row") : t("ต่อเนื่อง", "Continuous")}
              </button>
            ))}
          </div>
        )}
        {custom?.mode === "roll" && (custom.rollSplit ?? "row") === "row" && (() => { const ds = rollDriverSize(custom); return (
          <p className="mt-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{t(`ตั้งกระดาษในไดรเวอร์เครื่องพิมพ์: กว้าง ${ds.w} × สูง ${ds.h} มม.`, `Printer driver paper: ${ds.w} × ${ds.h} mm`)}</p>
        ); })()}
      </DrawerSection>

      {/* 2 ขนาด */}
      <DrawerSection title={t("2 · ขนาด QR / ตัวอักษร", "2 · Code / text size")}>
        <div className="space-y-2">
          <StepSlider label={opts.showQR && opts.showBarcode ? t("QR / บาร์โค้ด", "QR / barcode") : opts.showQR ? "QR" : t("บาร์โค้ด", "Barcode")} idx={codeIdx} custom={codeIsCustom} onPick={pickCode} onCustom={() => setSizeCustom(true)} />
          <StepSlider label={t("ตัวอักษร", "Text")} idx={fontIdx} custom={fontIsCustom} onPick={pickFont} onCustom={() => setSizeCustom(true)} />
          {(codeIsCustom || fontIsCustom) && (
            <div className="grid grid-cols-3 gap-2">
              {opts.showQR && <Num label="QR (mm)" value={rs.qr} on={(v) => updateSizes({ qr: Math.max(3, v) })} />}
              {opts.showBarcode && <Num label={t("บาร์โค้ดสูง (mm)", "Barcode H (mm)")} value={rs.barcodeH} on={(v) => updateSizes({ barcodeH: Math.max(2, v) })} />}
              {opts.showCode && <Num label={t("รหัส (pt)", "Code (pt)")} value={rs.fontCode} on={(v) => updateSizes({ fontCode: Math.max(3, v) })} />}
              {opts.showName && <Num label={t("ชื่อ (pt)", "Name (pt)")} value={rs.fontName} on={(v) => updateSizes({ fontName: Math.max(3, v) })} />}
              {opts.showPrice && <Num label={t("ราคา (pt)", "Price (pt)")} value={rs.fontPrice} on={(v) => updateSizes({ fontPrice: Math.max(3, v) })} />}
            </div>
          )}
          {opts.showBarcode && <BarcodeFormatSelect format={opts.barcodeFormat ?? "CODE128"} fallback={opts.barcodeFallback !== false} codes={p.codes} onChange={updateOpts} />}
          <button type="button" onClick={() => { setSizeCustom(false); updateOpts({ sizes: rollMatch ? countLabelOpts(rollMatch.key).sizes : undefined }); }} className="text-xs text-slate-500 underline-offset-2 hover:underline">↺ {t("ขนาดเริ่มต้น", "Default size")}</button>
        </div>
      </DrawerSection>

      {/* 3 จัดหน้า (ขอบกระดาษ) */}
      <DrawerSection title={t("3 · จัดหน้า (ขอบกระดาษ)", "3 · Page margins")}>
        <div className="grid grid-cols-3 place-items-center gap-1.5">
          <span />
          <MarginNum label={t("บน", "Top")} value={base.mTop} on={(v) => align({ mTop: v })} />
          <span />
          <MarginNum label={t("ซ้าย", "Left")} value={base.mLeft} on={(v) => align({ mLeft: v })} />
          <span className="text-[11px] text-slate-400">{t("มม.", "mm")}</span>
          <MarginNum label={t("ขวา", "Right")} value={base.mRight} on={(v) => align({ mRight: v })} />
          <span />
          <MarginNum label={t("ล่าง", "Bottom")} value={base.mBottom} on={(v) => align({ mBottom: v })} />
          <span />
        </div>
        {isRollRow && <p className="mt-1 text-[11px] text-slate-400">{t("ม้วนแยกทีละแถว: ใช้ขอบซ้าย + บน (ขวา/ล่างกำหนดด้วยขนาดกระดาษในไดรเวอร์)", "Row-by-row roll uses left + top (right/bottom come from the driver paper size)")}</p>}
        <div className="mt-3 text-xs text-slate-500">{t("เลื่อนทั้งหน้า (พิมพ์ออกมาไม่ตรงรอยตัด)", "Shift the whole page (if prints miss the cut)")}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {([["←", -1, 0, t("เลื่อนซ้าย", "Left")], ["→", 1, 0, t("เลื่อนขวา", "Right")], ["↑", 0, -1, t("เลื่อนขึ้น", "Up")], ["↓", 0, 1, t("เลื่อนลง", "Down")]] as const).map(([ic, dx, dy, lb]) => (
            <button key={ic} type="button" onClick={(e) => nudge(dx, dy, e.shiftKey)} aria-label={lb} title={t(`${lb} 0.5 มม. (Shift = 2 มม.)`, `${lb} 0.5 mm (Shift = 2 mm)`)}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-base leading-none text-slate-600 hover:bg-slate-50">{ic}</button>
          ))}
          <span className="px-1 text-xs tabular-nums text-slate-600">X {(base.offsetX ?? 0).toFixed(1)} · Y {(base.offsetY ?? 0).toFixed(1)} {t("มม.", "mm")}</span>
          {((base.offsetX ?? 0) !== 0 || (base.offsetY ?? 0) !== 0) && (
            <button type="button" onClick={() => align({ offsetX: 0, offsetY: 0 })} className="h-8 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-100">{t("รีเซ็ต", "Reset")}</button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-slate-400">{t("ค่าจัดหน้าจำไว้ในเครื่องนี้ แยกตามขนาดกระดาษ · กดพิมพ์ทดสอบ 1 แถวเพื่อเช็ก", "Margins are remembered on this computer per paper size · test-print one row to check")}</p>
      </DrawerSection>

      {/* 4 ข้อความบนฉลาก */}
      <DrawerSection title={t("4 · ข้อความบนฉลาก", "4 · Text on label")}>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={opts.showCode} label={t("รหัส", "Code")} set={(v) => updateOpts({ showCode: v })} />
          <Chip on={opts.showName} label={t("ชื่อ", "Name")} set={(v) => updateOpts({ showName: v })} />
          <Chip on={opts.showPrice} label={t("ราคา", "Price")} set={(v) => updateOpts({ showPrice: v })} />
          <Chip on={opts.showLoc ?? false} label={t("ช่องเก็บ", "Bin")} set={(v) => updateOpts({ showLoc: v })} />
          <Chip on={opts.showDate ?? false} label={t("วันที่นับ", "Count date")} set={(v) => updateOpts({ showDate: v })} />
        </div>
        <input value={opts.extraText ?? ""} onChange={(e) => updateOpts({ extraText: e.target.value })} maxLength={60}
          placeholder={t("ข้อความเพิ่ม เช่น ห้ามวางของทับ", "Extra text, e.g. Do not stack")} className={`${field} mt-2`} />
      </DrawerSection>

      {/* 5 จัดหน้าเอง */}
      <button type="button" onClick={p.onFreeEdit}
        className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm ${opts.free ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
        <Icon name="hand-click" />
        <span className="flex-1">{t("5 · จัดวางบนฉลากเอง (ลากวาง)", "5 · Arrange label (drag)")}{opts.free && <span className="ml-1 text-xs">· {t("ใช้อยู่", "on")}</span>}</span>
        <Icon name="chevron-right" />
      </button>

      {/* ขั้นสูง */}
      <details className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
        <summary className="cursor-pointer select-none text-slate-600">{t("ขั้นสูง: สีโค้ด · เส้นตัด · QR เปิดหน้าสินค้า", "Advanced: code color · cut lines · QR link")}</summary>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-700">
          {opts.showQR && <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.qrLink ?? false} onChange={(e) => updateOpts({ qrLink: e.target.checked })} /> {t("QR เปิดหน้าสินค้า", "QR opens product page")}</label>}
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={opts.showBorder} onChange={(e) => updateOpts({ showBorder: e.target.checked })} /> {t("เส้นตัด", "Cut lines")}</label>
          <label className="flex items-center gap-1.5">{t("สีโค้ด", "Code color")} <input type="color" value={opts.codeColor} onChange={(e) => updateOpts({ codeColor: e.target.value })} className="h-7 w-9 cursor-pointer" /></label>
        </div>
      </details>
    </div>
  );
}

/** ปุ่ม "แม่แบบ" บนแถบหัวหน้าพิมพ์ — กดแล้วเลือกแม่แบบได้ทันที (⭐ ค่าเริ่มต้นขึ้นก่อน) · ใช้ของกลาง Popover */
export function TemplateQuickPicker({ templates, defaultTpl, current, onPick, onSave, onManage }: {
  templates: SavedTemplate[]; defaultTpl: string | null; current: string | null;
  onPick: (name: string) => void; onSave: () => void; onManage: () => void;
}) {
  const t = useT();
  const list = [...templates].sort((a, b) => (a.name === defaultTpl ? -1 : b.name === defaultTpl ? 1 : a.name.localeCompare(b.name, "th")));
  return (
    <Popover align="right" panelClassName="w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open}
          className={`inline-flex h-[34px] max-w-[200px] items-center gap-1.5 rounded-lg border px-3 text-sm ${open || current ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          <Icon name="bookmark" /> <span className="truncate">{current ?? t("แม่แบบ", "Template")}</span> <span className="text-[10px]">▾</span>
        </button>
      )}>
      {(close) => (
        <div className="max-h-80 overflow-y-auto text-sm">
          {list.length === 0 && <p className="px-2.5 py-3 text-center text-xs text-slate-400">{t("ยังไม่มีแม่แบบ — ตั้งค่าแล้วกดบันทึกเป็นแม่แบบ", "No templates yet — set up, then save as a template")}</p>}
          {list.map((x) => (
            <button key={x.name} type="button" onClick={() => { onPick(x.name); close(); }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 ${x.name === current ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}>
              <span className="w-4 text-center">{x.name === defaultTpl ? "⭐" : x.name === current ? "✓" : ""}</span>
              <span className="flex-1 truncate">{x.name}</span>
            </button>
          ))}
          <div className="my-1 border-t border-slate-100" />
          <button type="button" onClick={() => { onSave(); close(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-slate-600 hover:bg-slate-50">
            <Icon name="save" /> {t("บันทึกค่าตอนนี้เป็นแม่แบบ…", "Save current as template…")}
          </button>
          <button type="button" onClick={() => { onManage(); close(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-slate-600 hover:bg-slate-50">
            <Icon name="settings" /> {t("จัดการแม่แบบ (ตั้ง ⭐ · เปลี่ยนชื่อ · ลบ)", "Manage templates (⭐ · rename · delete)")}
          </button>
        </div>
      )}
    </Popover>
  );
}

/** เลือกประเภทบาร์โค้ด + เตือนดวงที่รหัสใช้กับประเภทนั้นไม่ได้ + สวิตช์ "พิมพ์เป็น Code 128 แทน" · ใช้ทั้งแผงตั้งค่าและป๊อปพิมพ์บาร์โค้ด */
export function BarcodeFormatSelect({ format, fallback, codes, onChange }: {
  format: BarcodeFormat; fallback: boolean; codes?: string[];
  onChange: (p: { barcodeFormat?: BarcodeFormat; barcodeFallback?: boolean }) => void;
}) {
  const t = useT();
  const bad = codes ? codes.filter((c) => encodeForFormat(format, c) == null) : [];
  const group = (g: "any" | "digits") => BARCODE_FORMATS.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label(t)}</option>);
  return (
    <div>
      <label className="mb-1 block text-xs text-slate-500">{t("ประเภทบาร์โค้ด", "Barcode type")}</label>
      <select value={format} onChange={(e) => onChange({ barcodeFormat: e.target.value as BarcodeFormat })} className={field} aria-label={t("ประเภทบาร์โค้ด", "Barcode type")}>
        <optgroup label={t("ใช้กับรหัสสินค้าได้ทุกตัว (แนะนำ)", "Works with any product code (recommended)")}>{group("any")}</optgroup>
        <optgroup label={t("ต้องเป็นตัวเลขล้วน", "Digits only")}>{group("digits")}</optgroup>
      </select>
      {BARCODE_FORMATS.find((f) => f.key === format)?.group === "digits" && (
        <p className="mt-1 text-[11px] text-slate-400">{t("ใส่เลขขาดหลักสุดท้ายมา ระบบเติมหลักตรวจสอบให้เอง", "Missing the last (check) digit? It is added automatically")}</p>
      )}
      {bad.length > 0 && (
        <div className="mt-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
          {t(`${bad.length} จาก ${codes!.length} รายการ รหัสใช้กับประเภทนี้ไม่ได้ (เช่น ${bad[0]})`, `${bad.length} of ${codes!.length} codes don't fit this type (e.g. ${bad[0]})`)}
          <label className="mt-1 flex items-center gap-1.5">
            <input type="checkbox" checked={fallback} onChange={(e) => onChange({ barcodeFallback: e.target.checked })} />
            {t("พิมพ์รายการเหล่านั้นเป็น Code 128 แทน (ไม่ติ๊ก = ไม่มีบาร์โค้ด)", "Print those as Code 128 instead (off = no barcode)")}
          </label>
        </div>
      )}
    </div>
  );
}
