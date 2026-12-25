"use client";

/**
 * 🖨 การ์ดบาร์โค้ดคำสั่งสถานีแพ็ค — /print/packing-cards
 * พิมพ์ A4 แล้วตัด/เคลือบติดโต๊ะ: แพ็คเสร็จ · มีปัญหา · อัดใหม่ · ยกเลิก · ย้อนการยิง · รับทราบ · ของเสีย · บันทึก + การ์ดรหัสของเสีย D… + การ์ดกล่องทุกขนาด (ยิงการ์ดกล่อง = ตั้งกล่องที่ใช้จริง)
 * ทุกใบพิมพ์ไทย (บรรทัดหลัก) + อังกฤษ (บรรทัดรอง) ในใบเดียว · บาร์โค้ดตัวเดียว ค่าไม่เปลี่ยนตามภาษา (สเปก 6 ธ.ค. ข้อ 4)
 * รหัสขึ้นต้น *PK- (lib/packing PACK_CMD_PREFIX) · พิมพ์เป็น Code128 เท่านั้น (Code39 ใช้ * เป็นตัวคั่น อ่านเพี้ยน)
 * 📖 การ์ดที่มี howto (เช่น ติ๊กมือ) พิมพ์วิธีใช้ตัวเล็กใต้บาร์โค้ด ไทย + อังกฤษ
 * ⚙️ ตั้งค่าก่อนพิมพ์ (เจ้าของสั่ง 2026-12-17 · แบบในวิดเจ็ต + ข้อเสนอ 1-3): บาร์โค้ด / QR / ทั้งสอง · ขนาด เล็ก/กลาง/ใหญ่ · ชุดสำเร็จรูป + ติ๊กทีละใบ
 *   QR ใส่ค่าเดียวกับบาร์โค้ด (*PK-…) → สถานีอ่านเหมือนเดิม (ต้องใช้เครื่องยิงแบบ 2D / กล้องมือถือ) · การ์ดที่ไม่ติ๊ก = ไม่พิมพ์
 *   ค่าที่เลือกจำในเครื่อง (localStorage SETTINGS_KEY) + ปุ่มรีเซ็ต · ชุดตั้งชื่อเอง = ของกลาง PrintPresetMenu (table_id print:packing-cards)
 *   ช่องลองยิง = ของกลาง ScannerTest ของสถานีแพ็ค (อ่านได้แม้คีย์บอร์ดเป็นภาษาไทย)
 * 🧪 ?trial=1 (โหมดทดลอง · ข้อเสนอ 4): ใบปะหน้าตัวอย่าง + บาร์โค้ดสินค้าของออเดอร์ตัวอย่าง + บาร์โค้ด "สินค้าผิด" ไว้ซ้อมด้วยเครื่องยิงจริง
 *   รายการมาจาก localStorage ที่สถานีเขียนไว้ตอนเข้าโหมด (lib/packing-trial TRIAL_LABELS_KEY · ออกจากโหมดแล้วลบ)
 */
import { LoadingState } from "@/components/state-views";
import { useEffect, useMemo, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { QrCode } from "@/components/qr-code";
import { PrintPresetMenu } from "@/components/print-presets";
import { ScannerTest } from "@/components/packing-station/scanner-test";
import { useT } from "@/components/i18n";
import { PACK_COMMANDS, BOX_CARD_EN, boxCommandCode, boxSizeText, defectCommandCode, type BoxSize } from "@/lib/packing";
import { defectCodeEn } from "@/lib/packing-defect";
import { TRIAL_LABELS_KEY, TRIAL_WRONG_CODE, type TrialLabel } from "@/lib/packing-trial";

function Barcode({ value, height = 70, width = 2 }: { value: string; height?: number; width?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try { JsBarcode(ref.current, value, { format: "CODE128", displayValue: false, height, width, margin: 0 }); } catch { /* รหัสแปลก — เว้นว่าง */ }
  }, [value, height, width]);
  return <svg ref={ref} className="mx-auto block max-w-full" />;
}

const CMD_TONE: Record<string, string> = {
  DONE: "border-emerald-600 text-emerald-700", PROBLEM: "border-red-600 text-red-700", REDO: "border-sky-600 text-sky-700", SKIP: "border-slate-500 text-slate-700",
  UNDO: "border-amber-500 text-amber-700", ACK: "border-pink-600 text-pink-700", SPDONE: "border-pink-600 text-pink-700", MANUAL: "border-violet-600 text-violet-700", DEFECT: "border-orange-600 text-orange-700", SAVE: "border-orange-600 text-orange-700",
};

// ── ตั้งค่าการพิมพ์ ──────────────────────────────────────────────────
type CodeFormat = "bar" | "qr" | "both";
type CardSize = "s" | "m" | "l";
type CardSettings = { fmt: CodeFormat; size: CardSize; sel: string[] };
const SETTINGS_KEY = "packing-cards:print-settings:v1";
const DAILY_CODES = ["DONE", "PROBLEM", "REDO", "SKIP", "UNDO", "ACK", "SPDONE", "MANUAL"].map((k) => `*PK-${k}`);
const DEFAULT_SETTINGS: CardSettings = { fmt: "bar", size: "m", sel: DAILY_CODES };
/** ขนาด: คอลัมน์ต่อแถว A4 · ความสูงบาร์โค้ด · ความกว้างเส้น · ขนาด QR (px) · ตัวหนังสือ */
const SIZE_SPEC: Record<CardSize, { cols: string; barH: number; barW: number; qr: number; title: string; sub: string; pad: string }> = {
  s: { cols: "grid-cols-3", barH: 40, barW: 1.5, qr: 80, title: "text-xl", sub: "text-sm", pad: "p-2" },
  m: { cols: "grid-cols-2", barH: 70, barW: 2, qr: 120, title: "text-3xl", sub: "text-xl", pad: "p-4" },
  l: { cols: "grid-cols-1", barH: 110, barW: 3, qr: 180, title: "text-5xl", sub: "text-2xl", pad: "p-5" },
};
const isFmt = (v: unknown): v is CodeFormat => v === "bar" || v === "qr" || v === "both";
const isSize = (v: unknown): v is CardSize => v === "s" || v === "m" || v === "l";
function cleanSettings(raw: unknown): CardSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    fmt: isFmt(r.fmt) ? r.fmt : DEFAULT_SETTINGS.fmt,
    size: isSize(r.size) ? r.size : DEFAULT_SETTINGS.size,
    sel: Array.isArray(r.sel) ? r.sel.filter((x): x is string => typeof x === "string") : DEFAULT_SETTINGS.sel,
  };
}

/** รหัสบนการ์ด — บาร์โค้ด / QR / ทั้งสอง · ค่าเดียวกันทุกแบบ */
function CardCode({ value, fmt, size }: { value: string; fmt: CodeFormat; size: CardSize }) {
  const sp = SIZE_SPEC[size];
  return (
    <div className="flex items-center justify-center gap-3">
      {fmt !== "qr" && <div className="min-w-0 flex-1"><Barcode value={value} height={sp.barH} width={sp.barW} /></div>}
      {fmt !== "bar" && <QrCode text={value} size={fmt === "both" ? Math.round(sp.qr * 0.8) : sp.qr} alt={value} className="shrink-0 !rounded-none" />}
    </div>
  );
}

function Seg<V extends string>({ value, options, onChange }: { value: V; options: { v: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-slate-300">
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)}
          className={`px-3 py-1.5 text-sm ${value === o.v ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>{o.label}</button>
      ))}
    </div>
  );
}

export default function PackingCardsPrintPage() {
  const t = useT();
  const [boxes, setBoxes] = useState<BoxSize[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // 🧯 การ์ดรหัสของเสีย D01… (รายการเดียวกับ QC) — สเปก 7 ธ.ค.
  const [codes, setCodes] = useState<{ code: string; name: string }[] | null>(null);
  // 🧪 ใบปะหน้าตัวอย่าง (โหมดทดลอง) — null = ไม่ได้เปิดแบบ ?trial=1
  const [trialLabels, setTrialLabels] = useState<TrialLabel[] | null>(null);
  // ⚙️ ค่าที่เลือก (จำในเครื่อง) — loaded กันเขียนค่าเริ่มต้นทับก่อนอ่านของเดิม
  const [cfg, setCfg] = useState<CardSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [showTest, setShowTest] = useState(false);
  useEffect(() => {
    try { const raw = localStorage.getItem(SETTINGS_KEY); if (raw) setCfg(cleanSettings(JSON.parse(raw))); } catch { /* ค่าเสีย = ใช้ค่าเริ่มต้น */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(cfg)); } catch { /* ไม่มี storage ก็แค่ไม่จำ */ }
  }, [cfg, loaded]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("trial") !== "1") return;
    try { setTrialLabels(JSON.parse(localStorage.getItem(TRIAL_LABELS_KEY) ?? "[]") as TrialLabel[]); } catch { setTrialLabels([]); }
  }, []);
  useEffect(() => {
    apiFetch("/api/packing/defects?codes=1").then(async (r) => { const j = await r.json().catch(() => ({})); setCodes(r.ok ? j.codes ?? [] : []); }).catch(() => setCodes([]));
  }, []);
  useEffect(() => {
    apiFetch("/api/packing?boxes=1").then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || t("โหลดรายการกล่องไม่สำเร็จ (ต้องเข้าสู่ระบบ)", "Couldn't load boxes (sign in first)")); setBoxes([]); return; }
      setBoxes(j.boxes ?? []);
    }).catch(() => { setErr(t("เน็ตหลุด — โหลดรายการกล่องไม่ได้", "Connection lost — couldn't load boxes")); setBoxes([]); });
  }, [t]);

  const sel = useMemo(() => new Set(cfg.sel), [cfg.sel]);
  const cmdCodes = PACK_COMMANDS.map((c) => c.code);
  const defectCodes = (codes ?? []).map((c) => defectCommandCode(c.code));
  const boxCodes = (boxes ?? []).map((b) => boxCommandCode(b.name));
  const allCodes = [...cmdCodes, ...defectCodes, ...boxCodes];
  const SETS: { key: string; label: string; codes: string[] }[] = [
    { key: "daily", label: t("ใช้ประจำ", "Everyday"), codes: DAILY_CODES },
    { key: "defect", label: t("ของเสีย", "Defects"), codes: ["*PK-DEFECT", "*PK-SAVE", ...defectCodes] },
    { key: "box", label: t("กล่อง", "Boxes"), codes: boxCodes },
    { key: "all", label: t("ทั้งหมด", "All"), codes: allCodes },
  ];
  const setSel = (list: string[]) => setCfg((c) => ({ ...c, sel: Array.from(new Set(list)) }));
  const toggle = (code: string) => setCfg((c) => ({ ...c, sel: c.sel.includes(code) ? c.sel.filter((x) => x !== code) : [...c.sel, code] }));
  const count = allCodes.filter((c) => sel.has(c)).length;
  const sp = SIZE_SPEC[cfg.size];

  const selCmds = PACK_COMMANDS.filter((c) => sel.has(c.code));
  const selDefects = (codes ?? []).filter((c) => sel.has(defectCommandCode(c.code)));
  const selBoxes = (boxes ?? []).filter((b) => sel.has(boxCommandCode(b.name)));

  const check = (code: string, label: string) => (
    <label key={code} className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 text-sm text-slate-700 hover:bg-slate-50">
      <input type="checkbox" checked={sel.has(code)} onChange={() => toggle(code)} className="h-4 w-4 accent-slate-900" /> <span className="truncate">{label}</span>
    </label>
  );

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } @media print { .no-print { display: none !important; } .card { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[190mm] flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{t("การ์ดบาร์โค้ดคำสั่ง — สถานีแพ็ค", "Command barcode cards — Packing station")}</h1>
          <p className="text-sm text-slate-500">{t("พิมพ์แล้วตัด เคลือบ ติดโต๊ะแพ็ค · ยิงด้วยเครื่องยิงได้เลย ไม่ต้องจับเมาส์", "Print, cut, laminate and stick on the packing desk · scan them instead of using the mouse")}</p>
        </div>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"><Icon name="print" /> {t("พิมพ์", "Print")} {count} {t("ใบ", "cards")}</button>
      </div>

      {/* ⚙️ ตั้งค่าการพิมพ์ — ไม่ติดไปในกระดาษ */}
      <div className="no-print mx-auto mb-4 max-w-[190mm] rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">{t("ตั้งค่าการพิมพ์", "Print settings")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <PrintPresetMenu tableId="print:packing-cards" storageKey="packing-cards-print-preset" label={t("ชุดของฉัน", "My sets")}
              placeholder={t("เช่น โต๊ะ 1", "e.g. Desk 1")} emptyHint={t("ยังไม่มีชุด — ติ๊กการ์ดแล้วกดบันทึกเป็นชุด", "No sets yet — tick cards, then save as a set")}
              getConfig={() => ({ ...cfg })} onApply={(c) => setCfg(cleanSettings(c))} />
            <button type="button" onClick={() => setCfg(DEFAULT_SETTINGS)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              <Icon value="i:refresh" /> {t("รีเซ็ต", "Reset")}
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
          <div>
            <p className="mb-1 text-xs text-slate-500">{t("แบบรหัส", "Code type")}</p>
            <Seg value={cfg.fmt} onChange={(fmt) => setCfg((c) => ({ ...c, fmt }))}
              options={[{ v: "bar", label: t("บาร์โค้ด", "Barcode") }, { v: "qr", label: "QR" }, { v: "both", label: t("ทั้งสอง", "Both") }]} />
          </div>
          <div>
            <p className="mb-1 text-xs text-slate-500">{t("ขนาดการ์ด", "Card size")}</p>
            <Seg value={cfg.size} onChange={(size) => setCfg((c) => ({ ...c, size }))}
              options={[{ v: "s", label: t("เล็ก", "Small") }, { v: "m", label: t("กลาง", "Medium") }, { v: "l", label: t("ใหญ่", "Large") }]} />
            <p className="mt-1 text-[11px] text-slate-400">{cfg.size === "s" ? t("แถวละ 3 ใบ", "3 per row") : cfg.size === "m" ? t("แถวละ 2 ใบ", "2 per row") : t("แถวละ 1 ใบ", "1 per row")}</p>
          </div>
          <div>
            <p className="mb-1 text-xs text-slate-500">{t("ชุดสำเร็จรูป", "Quick sets")}</p>
            <div className="flex flex-wrap gap-1.5">
              {SETS.map((s) => (
                <button key={s.key} type="button" onClick={() => setSel(s.codes)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-50">{s.label}</button>
              ))}
              <button type="button" onClick={() => setSel([])} className="rounded-lg px-2.5 py-1 text-sm text-slate-500 hover:bg-slate-50">{t("ล้าง", "Clear")}</button>
            </div>
          </div>
        </div>
        {cfg.fmt !== "bar" && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {t("QR ต้องใช้เครื่องยิงแบบ 2D (แบบกล้อง) หรือกล้องมือถือ — เครื่องยิงแสงเส้นเดียวอ่าน QR ไม่ได้ · ลองยิงได้ที่ \"ช่องลองยิง\" ด้านล่าง",
              "QR needs a 2D (camera-type) scanner or a phone camera — single-line laser scanners can't read QR · try it with \"Test scan\" below")}
          </p>
        )}
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">{t("การ์ดคำสั่ง", "Command cards")}</p>
            {PACK_COMMANDS.map((c) => check(c.code, t(c.label, c.en)))}
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">{t("รหัสของเสีย", "Defect codes")}</p>
            {codes === null ? <p className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
              : codes.length === 0 ? <p className="text-xs text-slate-400">{t("ไม่มีรหัส", "No codes")}</p>
              : codes.map((c) => check(defectCommandCode(c.code), `${c.code} ${t(c.name, defectCodeEn(c.code))}`))}
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">{t("การ์ดกล่อง", "Box cards")}</p>
            {boxes === null ? <p className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
              : boxes.length === 0 ? <p className="text-xs text-slate-400">{t("ไม่มีกล่อง", "No boxes")}</p>
              : boxes.map((b) => check(boxCommandCode(b.name), `${t("กล่อง", "Box")} ${b.name}`))}
          </div>
        </div>
        <div className="mt-3 border-t border-slate-100 pt-3">
          <button type="button" onClick={() => setShowTest((v) => !v)} className="inline-flex items-center gap-1 text-sm text-slate-700 hover:text-slate-900">
            <Icon value="i:scan" /> {t("ช่องลองยิง — ยิงการ์ดที่พิมพ์แล้ว ดูว่าเครื่องอ่านได้ไหม", "Test scan — scan a printed card to check the scanner reads it")} <Icon value={showTest ? "i:chevron-up" : "i:chevron-down"} />
          </button>
          {showTest && <div className="mt-2"><ScannerTest /></div>}
        </div>
      </div>

      <div className="mx-auto max-w-[190mm] bg-white p-4 print:max-w-none print:p-0">
        {trialLabels && (
          <div className="mb-6">
            <h2 className="mb-1 text-base font-bold text-violet-800">ใบปะหน้าตัวอย่าง (โหมดทดลอง) / Sample labels (trial mode)</h2>
            <p className="mb-2 text-xs text-slate-500">ใช้ซ้อมกับสถานีแพ็คตอนอยู่ในโหมดทดลองเท่านั้น · นอกโหมดยิงแล้วจะ &quot;ไม่พบออเดอร์&quot; · Only works while the station is in trial mode</p>
            {trialLabels.length === 0 ? <p className="text-sm text-red-600">ไม่พบรายการ — เข้าโหมดทดลองที่สถานีแพ็คก่อน แล้วกด &quot;พิมพ์ใบปะหน้าตัวอย่าง&quot; ใหม่ / Enter trial mode at the station first</p> : (
              <div className="grid grid-cols-2 gap-3">
                {trialLabels.map((l) => (
                  <div key={l.code} className="card rounded-xl border-4 border-dashed border-violet-500 p-3">
                    <p className="text-xs font-semibold text-violet-700">ตัวอย่าง · ห้ามส่งจริง / SAMPLE · DO NOT SHIP</p>
                    <p className="text-lg font-black leading-tight text-slate-900">{l.code}</p>
                    <p className="mb-2 text-sm text-slate-600">{l.hint}</p>
                    <Barcode value={l.code} height={60} />
                    <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
                      {l.items.map((i, n) => (
                        <div key={`${i.code}-${n}`} className="text-center">
                          <p className="truncate text-xs text-slate-700">{i.name} × {i.qty}</p>
                          <Barcode value={i.code} height={30} />
                          <p className="font-mono text-[10px] text-slate-500">{i.code}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="card rounded-xl border-4 border-red-500 p-3 text-center">
                  <p className="text-2xl font-black text-red-700">สินค้าผิด</p>
                  <p className="text-lg font-semibold text-red-600">Wrong item</p>
                  <p className="mb-2 text-xs text-slate-600">ยิงตอนกำลังแพ็ค = ซ้อมจอแดง &quot;ไม่อยู่ในออเดอร์&quot;</p>
                  <Barcode value={TRIAL_WRONG_CODE} height={60} />
                  <p className="mt-1 font-mono text-xs text-slate-500">{TRIAL_WRONG_CODE}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {count === 0 && !trialLabels && (
          <p className="no-print py-10 text-center text-sm text-slate-500">{t("ยังไม่ได้เลือกการ์ด — กดชุดสำเร็จรูป หรือติ๊กทีละใบด้านบน", "No cards selected — pick a quick set or tick cards above")}</p>
        )}

        {selCmds.length > 0 && (
          <div className={`grid gap-4 ${sp.cols}`}>
            {selCmds.map((c) => {
              const key = c.code.replace("*PK-", "");
              return (
                <div key={c.code} className={`card rounded-xl border-4 ${sp.pad} text-center ${CMD_TONE[key] ?? "border-slate-400"}`}>
                  <p className={`${sp.title} font-black leading-tight`}>{c.label}</p>
                  <p className={`${sp.sub} font-semibold leading-tight opacity-80`}>{c.en}</p>
                  <p className="mb-3 text-sm text-slate-600">{c.hint}</p>
                  <CardCode value={c.code} fmt={cfg.fmt} size={cfg.size} />
                  <p className="mt-1 font-mono text-xs text-slate-500">{c.code}</p>
                  {c.howto && (   /* 📖 วิธีใช้ตัวเล็กใต้บาร์โค้ด (เจ้าของขอ 2026-12-17) */
                    <div className="mt-2 border-t border-slate-200 pt-1.5 text-left text-[10px] leading-snug text-slate-600">
                      <p>{c.howto}</p>
                      {c.howtoEn && <p className="text-slate-400">{c.howtoEn}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {selDefects.length > 0 && (
          <>
            <h2 className="mt-6 mb-1 text-base font-bold text-slate-800">การ์ดรหัสของเสีย / Defect code cards</h2>
            <p className="mb-2 text-xs text-slate-500">ยิง &quot;ของเสีย&quot; → ยิงสินค้าที่เสีย → ยิงรหัส → ยิง &quot;บันทึก&quot; · รายการเดียวกับ QC (เพิ่ม/แก้ชื่อที่โกดัง QC → จัดการสาเหตุของเสีย)</p>
            <div className={`grid gap-3 ${sp.cols}`}>
              {selDefects.map((c) => (
                <div key={c.code} className={`card rounded-lg border-2 border-orange-400 ${sp.pad} text-center`}>
                  <p className={`${sp.title} font-black leading-tight text-orange-700`}>{c.code}</p>
                  <p className="text-sm font-bold leading-tight text-slate-900">{c.name}</p>
                  <p className="mb-1 text-xs font-semibold leading-tight text-slate-600">{defectCodeEn(c.code)}</p>
                  <CardCode value={defectCommandCode(c.code)} fmt={cfg.fmt} size={cfg.size} />
                </div>
              ))}
            </div>
          </>
        )}
        {sel.size > 0 && codes === null && <LoadingState label={t("กำลังโหลดรหัสของเสีย…", "Loading defect codes…")} boxClassName="no-print text-sm text-slate-400" />}

        {selBoxes.length > 0 && (
          <>
            <h2 className="mt-6 mb-2 text-base font-bold text-slate-800">การ์ดกล่อง / Box cards — ยิงเพื่อบอกว่าใช้กล่องไหนจริง</h2>
            <div className={`grid gap-3 ${sp.cols}`}>
              {selBoxes.map((b) => (
                <div key={b.name} className={`card rounded-lg border-2 border-slate-300 ${sp.pad} text-center`}>
                  <p className={`${sp.title} font-bold leading-tight text-slate-900`}>กล่อง {b.name}</p>
                  <p className="text-sm font-semibold leading-tight text-slate-600">{BOX_CARD_EN} {b.name}</p>
                  <p className="mb-1 text-[11px] text-slate-500">{boxSizeText(b) || " "}</p>
                  <CardCode value={boxCommandCode(b.name)} fmt={cfg.fmt} size={cfg.size} />
                </div>
              ))}
            </div>
          </>
        )}
        {err && <p className="no-print mt-2 text-sm text-red-600">{err}</p>}
        {sel.size > 0 && boxes === null && <LoadingState label={t("กำลังโหลดรายการกล่อง…", "Loading boxes…")} boxClassName="no-print text-sm text-slate-400" />}
      </div>
    </div>
  );
}
