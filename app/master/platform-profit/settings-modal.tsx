"use client";

/**
 * ตั้งค่ารายงานกำไร — ค่าแพ็ก/กล่องต่อออเดอร์ (ข้อเสนอ 6) + % ค่าธรรมเนียมประมาณของช่องทางที่ยังดึงตัวจริงไม่ได้ (ข้อเสนอ 3)
 *   ค่าแพ็ก = ui_config platform_profit_settings {pack:[{from,amount}]} · กฎเริ่มวันไหน = ใช้ตั้งแต่วันนั้น (ใส่วันย้อนหลัง = แก้ย้อนหลัง)
 *   % ประมาณ = ui_config platform_fee_rates (ตัวเดียวกับแท็บราคาของรุ่น · lib/parent-prices) — เก็บค่าช่องทางอื่นไว้ครบ ไม่ทับ
 *   บันทึกผ่าน /api/ui-config (audit ของกลาง) · บันทึกแล้วมีปุ่ม "ย้อนกลับ" (ค่าเดิมทั้งก้อน) · ปิดตอนยังไม่บันทึก = ถามก่อน
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { apiSave } from "@/lib/save-toast";
import { FEE_RATES_KEY, type FeeRates } from "@/lib/parent-prices";
import { PROFIT_SETTINGS_KEY, type PackRule } from "@/lib/order-profit-calc";

/** hint = % แนะนำ (จาก % จริงของ Shopee ช่วงนี้ ไม่รวมส่วนลดร้าน) — ใช้เป็นตัวช่วยกรอกเท่านั้น ไม่บันทึกเอง */
type Pf = { code: string; name_th: string; hint?: number | null };
type Props = {
  open: boolean; onClose: () => void; onSaved: () => void;
  packRules: PackRule[]; feeRates: FeeRates;
  /** ช่องทางที่ยังไม่มีค่าธรรมเนียมจริงให้เทียบ (ตั้ง % ประมาณได้) */
  estPlatforms: Pf[];
  canPack: boolean;
};
type PackDraft = { from: string; amount: string };
type RateDraft = { pct: string; fixed: string };
const todayYmd = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function ProfitSettingsModal({ open, onClose, onSaved, packRules, feeRates, estPlatforms, canPack }: Props) {
  const toast = useToast();
  const initPack = useMemo<PackDraft[]>(() => packRules.map((r) => ({ from: r.from, amount: String(r.amount) })), [packRules]);
  const initRates = useMemo<Record<string, RateDraft>>(() => Object.fromEntries(estPlatforms.map((p) => [p.code, { pct: feeRates[p.code]?.pct ? String(feeRates[p.code].pct) : "", fixed: feeRates[p.code]?.fixed ? String(feeRates[p.code].fixed) : "" }])), [estPlatforms, feeRates]);
  const [pack, setPack] = useState<PackDraft[]>(initPack);
  const [rates, setRates] = useState<Record<string, RateDraft>>(initRates);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setPack(initPack); setRates(initRates); setErr(null); } }, [open, initPack, initRates]);

  const dirty = JSON.stringify(pack) !== JSON.stringify(initPack) || JSON.stringify(rates) !== JSON.stringify(initRates);

  const save = async () => {
    // ตรวจค่า
    const cleanPack: PackRule[] = [];
    for (const p of pack) {
      if (!p.from && !p.amount) continue;
      const amt = Number(p.amount);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.from)) { setErr("ค่าแพ็ก: ใส่วันที่เริ่มใช้ให้ครบทุกแถว"); return; }
      if (!Number.isFinite(amt) || amt < 0 || amt > 10_000) { setErr("ค่าแพ็ก: ใส่จำนวนเงิน 0 – 10,000 บาท"); return; }
      if (cleanPack.some((x) => x.from === p.from)) { setErr(`ค่าแพ็ก: วันที่ ${p.from} ซ้ำกัน`); return; }
      cleanPack.push({ from: p.from, amount: amt });
    }
    const nextRates: FeeRates = { ...feeRates };
    for (const [code, r] of Object.entries(rates)) {
      const pct = r.pct.trim() === "" ? 0 : Number(r.pct), fixed = r.fixed.trim() === "" ? 0 : Number(r.fixed);
      if (!Number.isFinite(pct) || pct < 0 || pct >= 100) { setErr("% ค่าธรรมเนียมต้องอยู่ระหว่าง 0 – 99"); return; }
      if (!Number.isFinite(fixed) || fixed < 0) { setErr("ค่าธรรมเนียมต่อชิ้นต้องไม่ติดลบ"); return; }
      if (pct > 0 || fixed > 0) nextRates[code] = { pct, fixed }; else delete nextRates[code];
    }
    setErr(null); setSaving(true);
    const prevPack = { pack: packRules }, prevRates = { rates: feeRates };
    const packChanged = JSON.stringify(pack) !== JSON.stringify(initPack);
    const ratesChanged = JSON.stringify(rates) !== JSON.stringify(initRates);
    const put = (key: string, value: unknown, quiet = true) => apiSave(toast, "/api/ui-config", { body: { key, value } }, { quiet, fail: "บันทึกตั้งค่าไม่สำเร็จ" });
    const r1 = packChanged && canPack ? await put(PROFIT_SETTINGS_KEY, { pack: cleanPack.sort((a, b) => a.from.localeCompare(b.from)) }, false) : { ok: true };
    const r2 = r1.ok && ratesChanged ? await put(FEE_RATES_KEY, { rates: nextRates }, false) : { ok: r1.ok };
    setSaving(false);
    if (!r1.ok || !r2.ok) return;
    onSaved(); onClose();
    toast.undo("บันทึกตั้งค่าแล้ว — ตัวเลขกำไรคิดใหม่ให้", async () => {
      const u1 = packChanged && canPack ? await put(PROFIT_SETTINGS_KEY, prevPack) : { ok: true };
      const u2 = ratesChanged ? await put(FEE_RATES_KEY, prevRates) : { ok: true };
      if (u1.ok && u2.ok) { toast.success("ย้อนกลับตั้งค่าเดิมแล้ว"); onSaved(); } else toast.error("ย้อนกลับไม่สำเร็จ — ลองแก้ค่ากลับเองในหน้าตั้งค่า");
    }, { ms: 10_000 });
  };

  return (
    <ERPModal open={open} onClose={onClose} title="ตั้งค่ารายงานกำไร" size="md" hasUnsavedChanges={dirty}
      footer={<>
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ยกเลิก</button>
        <SaveButton onSave={save} saving={saving} disabled={!dirty} label="บันทึก" />
      </>}>
      <div className="space-y-6">
        {canPack && (
          <section>
            <h3 className="text-sm font-medium text-slate-800">ค่าแพ็ก/กล่องต่อออเดอร์</h3>
            <p className="mt-0.5 text-xs text-slate-500">หักจากกำไรทุกออเดอร์ · ใช้ตั้งแต่วันที่เริ่ม (ใส่วันย้อนหลังได้ ถ้าอยากแก้ตัวเลขเก่า) · ลบทุกแถว = ไม่หัก</p>
            <div className="mt-2 space-y-2">
              {pack.map((p, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">เริ่ม</span>
                  <DateInput value={p.from} onChange={(v) => setPack((xs) => xs.map((x, j) => (j === i ? { ...x, from: v } : x)))} className="w-36" />
                  <MoneyInput value={p.amount} onChange={(v) => setPack((xs) => xs.map((x, j) => (j === i ? { ...x, amount: v } : x)))} className="h-9 w-28 rounded-lg border border-slate-200 px-2 text-right text-sm" placeholder="0" />
                  <span className="text-xs text-slate-500">บาท/ออเดอร์</span>
                  <button type="button" onClick={() => setPack((xs) => xs.filter((_, j) => j !== i))} aria-label="ลบแถวนี้" className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>
                </div>
              ))}
              <button type="button" onClick={() => setPack((xs) => [...xs, { from: xs.length ? todayYmd() : "2026-01-01", amount: "" }])}
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="plus" /> เพิ่มอัตรา</button>
            </div>
          </section>
        )}
        <section>
          <h3 className="text-sm font-medium text-slate-800">% ค่าธรรมเนียมประมาณ (ช่องทางที่ยังดึงตัวจริงไม่ได้)</h3>
          <p className="mt-0.5 text-xs text-slate-500">ใช้เมื่อร้านนั้นยังไม่มีค่าธรรมเนียมจริงให้เทียบเลย (เช่น TikTok ที่ยังไม่เปิดสิทธิ์การเงิน) · ใบที่คิดด้วยค่านี้ติดป้าย "ประมาณ" · ค่าเดียวกับแท็บราคาของรุ่น · ค่าแนะนำ = % จริงที่ Shopee หักช่วงนี้ (ไม่รวมส่วนลดร้าน) ใช้เทียบเท่านั้น ตรวจกับบิลจริงของร้านก่อนบันทึก</p>
          {estPlatforms.length === 0 ? <p className="mt-2 text-xs text-slate-400">ทุกช่องทางในช่วงนี้มีค่าธรรมเนียมจริงให้เทียบแล้ว</p> : (
            <div className="mt-2 space-y-2">
              {estPlatforms.map((p) => (
                <div key={p.code} className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex w-36 items-center gap-1.5 text-sm"><PlatformIcon code={p.code} size={16} /> {p.name_th}</span>
                  <input inputMode="decimal" value={rates[p.code]?.pct ?? ""} onChange={(e) => setRates((m) => ({ ...m, [p.code]: { ...(m[p.code] ?? { pct: "", fixed: "" }), pct: e.target.value } }))}
                    className="h-9 w-20 rounded-lg border border-slate-200 px-2 text-right text-sm" placeholder={p.hint != null ? String(p.hint) : "0"} aria-label={`% ค่าธรรมเนียม ${p.name_th}`} />
                  <span className="text-xs text-slate-500">% +</span>
                  <MoneyInput value={rates[p.code]?.fixed ?? ""} onChange={(v) => setRates((m) => ({ ...m, [p.code]: { ...(m[p.code] ?? { pct: "", fixed: "" }), fixed: v } }))} className="h-9 w-20 rounded-lg border border-slate-200 px-2 text-right text-sm" placeholder="0" />
                  <span className="text-xs text-slate-500">บาท/ชิ้น</span>
                  {p.hint != null && !rates[p.code]?.pct && (
                    <button type="button" onClick={() => setRates((m) => ({ ...m, [p.code]: { ...(m[p.code] ?? { pct: "", fixed: "" }), pct: String(p.hint) } }))}
                      title="% จริงที่ Shopee หักช่วงนี้ (ไม่รวมส่วนลดร้าน) — กดแล้วยังต้องกดบันทึกเอง" className="rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-xs text-violet-700 hover:bg-violet-100">ใช้ค่าแนะนำ {p.hint}%</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
        {err && <p className="text-sm text-rose-600">{err}</p>}
      </div>
    </ERPModal>
  );
}
