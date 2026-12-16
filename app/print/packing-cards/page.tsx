"use client";

/**
 * 🖨 การ์ดบาร์โค้ดคำสั่งสถานีแพ็ค — /print/packing-cards
 * พิมพ์ A4 แล้วตัด/เคลือบติดโต๊ะ: แพ็คเสร็จ · มีปัญหา · อัดใหม่ · ยกเลิก · ย้อนการยิง · รับทราบ · ของเสีย · บันทึก + การ์ดรหัสของเสีย D… + การ์ดกล่องทุกขนาด (ยิงการ์ดกล่อง = ตั้งกล่องที่ใช้จริง)
 * ทุกใบพิมพ์ไทย (บรรทัดหลัก) + อังกฤษ (บรรทัดรอง) ในใบเดียว · บาร์โค้ดตัวเดียว ค่าไม่เปลี่ยนตามภาษา (สเปก 6 ธ.ค. ข้อ 4)
 * รหัสขึ้นต้น *PK- (lib/packing PACK_CMD_PREFIX) · พิมพ์เป็น Code128 เท่านั้น (Code39 ใช้ * เป็นตัวคั่น อ่านเพี้ยน)
 * 🧪 ?trial=1 (โหมดทดลอง · ข้อเสนอ 4): ใบปะหน้าตัวอย่าง + บาร์โค้ดสินค้าของออเดอร์ตัวอย่าง + บาร์โค้ด "สินค้าผิด" ไว้ซ้อมด้วยเครื่องยิงจริง
 *   รายการมาจาก localStorage ที่สถานีเขียนไว้ตอนเข้าโหมด (lib/packing-trial TRIAL_LABELS_KEY · ออกจากโหมดแล้วลบ)
 */
import { LoadingState } from "@/components/state-views";
import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { PACK_COMMANDS, BOX_CARD_EN, boxCommandCode, boxSizeText, defectCommandCode, type BoxSize } from "@/lib/packing";
import { defectCodeEn } from "@/lib/packing-defect";
import { TRIAL_LABELS_KEY, TRIAL_WRONG_CODE, type TrialLabel } from "@/lib/packing-trial";

function Barcode({ value, height = 70 }: { value: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try { JsBarcode(ref.current, value, { format: "CODE128", displayValue: false, height, width: 2, margin: 0 }); } catch { /* รหัสแปลก — เว้นว่าง */ }
  }, [value, height]);
  return <svg ref={ref} className="mx-auto block max-w-full" />;
}

const CMD_TONE: Record<string, string> = {
  DONE: "border-emerald-600 text-emerald-700", PROBLEM: "border-red-600 text-red-700", REDO: "border-sky-600 text-sky-700", SKIP: "border-slate-500 text-slate-700",
  UNDO: "border-amber-500 text-amber-700", ACK: "border-pink-600 text-pink-700", DEFECT: "border-orange-600 text-orange-700", SAVE: "border-orange-600 text-orange-700",
};

export default function PackingCardsPrintPage() {
  const [boxes, setBoxes] = useState<BoxSize[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // 🧯 การ์ดรหัสของเสีย D01… (รายการเดียวกับ QC) — สเปก 7 ธ.ค.
  const [codes, setCodes] = useState<{ code: string; name: string }[] | null>(null);
  // 🧪 ใบปะหน้าตัวอย่าง (โหมดทดลอง) — null = ไม่ได้เปิดแบบ ?trial=1
  const [trialLabels, setTrialLabels] = useState<TrialLabel[] | null>(null);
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
      if (!r.ok) { setErr(j.error || "โหลดรายการกล่องไม่สำเร็จ (ต้องเข้าสู่ระบบ)"); setBoxes([]); return; }
      setBoxes(j.boxes ?? []);
    }).catch(() => { setErr("เน็ตหลุด — โหลดรายการกล่องไม่ได้"); setBoxes([]); });
  }, []);

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } @media print { .no-print { display: none !important; } .card { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[190mm] flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">การ์ดบาร์โค้ดคำสั่ง — สถานีแพ็ค</h1>
          <p className="text-sm text-slate-500">พิมพ์แล้วตัด เคลือบ ติดโต๊ะแพ็ค · ยิงด้วยเครื่องยิงได้เลย ไม่ต้องจับเมาส์</p>
        </div>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"><Icon name="print" /> พิมพ์</button>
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
        <div className="grid grid-cols-2 gap-4">
          {PACK_COMMANDS.map((c) => {
            const key = c.code.replace("*PK-", "");
            return (
              <div key={c.code} className={`card rounded-xl border-4 p-4 text-center ${CMD_TONE[key] ?? "border-slate-400"}`}>
                <p className="text-3xl font-black leading-tight">{c.label}</p>
                <p className="text-xl font-semibold leading-tight opacity-80">{c.en}</p>
                <p className="mb-3 text-sm text-slate-600">{c.hint}</p>
                <Barcode value={c.code} height={80} />
                <p className="mt-1 font-mono text-xs text-slate-500">{c.code}</p>
              </div>
            );
          })}
        </div>

        <h2 className="mt-6 mb-1 text-base font-bold text-slate-800">การ์ดรหัสของเสีย / Defect code cards</h2>
        <p className="mb-2 text-xs text-slate-500">ยิง &quot;ของเสีย&quot; → ยิงสินค้าที่เสีย → ยิงรหัส → ยิง &quot;บันทึก&quot; · รายการเดียวกับ QC (เพิ่ม/แก้ชื่อที่โกดัง QC → จัดการสาเหตุของเสีย)</p>
        {codes === null ? <LoadingState label="กำลังโหลดรหัสของเสีย…" boxClassName="text-sm text-slate-400" /> : (
          <div className="grid grid-cols-3 gap-3">
            {codes.map((c) => (
              <div key={c.code} className="card rounded-lg border-2 border-orange-400 p-2 text-center">
                <p className="text-xl font-black leading-tight text-orange-700">{c.code}</p>
                <p className="text-sm font-bold leading-tight text-slate-900">{c.name}</p>
                <p className="mb-1 text-xs font-semibold leading-tight text-slate-600">{defectCodeEn(c.code)}</p>
                <Barcode value={defectCommandCode(c.code)} height={45} />
              </div>
            ))}
          </div>
        )}

        <h2 className="mt-6 mb-2 text-base font-bold text-slate-800">การ์ดกล่อง / Box cards — ยิงเพื่อบอกว่าใช้กล่องไหนจริง</h2>
        {err && <p className="no-print mb-2 text-sm text-red-600">{err}</p>}
        {boxes === null ? <LoadingState label="กำลังโหลดรายการกล่อง…" boxClassName="text-sm text-slate-400" /> : (
          <div className="grid grid-cols-3 gap-3">
            {boxes.map((b) => (
              <div key={b.name} className="card rounded-lg border-2 border-slate-300 p-2 text-center">
                <p className="text-xl font-bold leading-tight text-slate-900">กล่อง {b.name}</p>
                <p className="text-sm font-semibold leading-tight text-slate-600">{BOX_CARD_EN} {b.name}</p>
                <p className="mb-1 text-[11px] text-slate-500">{boxSizeText(b) || " "}</p>
                <Barcode value={boxCommandCode(b.name)} height={45} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
