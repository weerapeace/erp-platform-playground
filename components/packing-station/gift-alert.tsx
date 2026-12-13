"use client";

/**
 * 🎁 กล่อง "ของแถม" ที่หน้าแพ็ค (ข้อเสนอ 1 · เจ้าของเลือก 2026-12-13) — กติกา lib/gift-rules · ตั้งค่า /master/gift-rules
 *   สแกนออเดอร์ที่ยอดถึง → โชว์ของแถมที่ต้องใส่ (รูป/รหัส/จำนวน) · ยิงบาร์โค้ดของแถมนับเหมือนสินค้า หรือแตะ "ใส่แล้ว"
 *   ของหมด = "ข้าม (ของหมด)" (จดเหตุผลลงบันทึก · ยกเลิกข้ามได้) · ยังไม่ใส่/ไม่ข้าม = จบออเดอร์ไม่ได้ (บล็อกที่ requestDone)
 *   เลือกได้ 1 อย่าง = แตะตัวที่หยิบ (หรือยิงบาร์โค้ดตัวนั้น) → ระบบรู้ว่าใส่ตัวไหน (ใช้ตัดสต๊อก/รายงาน)
 */
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { giftBasisLabel, type GiftBasis } from "@/lib/gift-rules";

export type PackGiftOption = { sku_id: string; code: string; name: string; qty: number; image_key: string | null; codes: string[] };
export type PackGift = {
  key: string; rule_id: string; rule_name: string; rule_name_en: string | null; tier_min: number; basis: GiftBasis; amount: number | null; estimated: boolean;
  sku_id: string | null; code: string; name: string; qty: number; image_key: string | null; codes: string[];
  options: PackGiftOption[] | null; substitute: boolean; out_of_stock: boolean; notes: { th: string; en: string }[];
};
export type GiftLineView = { key: string; gift: PackGift; qty: number; count: number; skipped: boolean; reason: string | null; pick: string | null };

/** เหตุผลที่ข้ามของแถม (เก็บเป็นรหัส · แสดง 2 ภาษา) */
export const GIFT_SKIP_OUT = "out_of_stock";
const baht = (n: number | null) => (n == null ? "—" : `฿${Math.round(n).toLocaleString("en-US")}`);

export function GiftAlert({ lines, locked, onTick, onSkip, onUnskip }: {
  lines: GiftLineView[]; locked: boolean;
  onTick: (key: string, pick: string | null) => void; onSkip: (key: string, reason: string) => void; onUnskip: (key: string) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  if (!lines.length) return null;
  const left = lines.filter((l) => !l.skipped && l.count < l.qty);
  const pieces = lines.reduce((a, l) => a + l.qty, 0);
  const rules = [...new Map(lines.map((l) => [l.gift.rule_id, l.gift])).values()];
  return (
    <div className={`rounded-xl border-2 p-3 ${left.length ? "border-orange-400 bg-orange-50" : "border-emerald-300 bg-emerald-50"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`flex items-center gap-1.5 text-lg font-bold ${left.length ? "text-orange-800" : "text-emerald-800"}`}>
          <Icon name="gift" size={22} /> {left.length ? t(`ของแถม — ต้องใส่ ${pieces} ชิ้น`, `Free gift — add ${pieces} pc(s)`) : t("ใส่ของแถมครบแล้ว", "Gifts done")}
        </p>
        {left.length > 0 && <span className="rounded-full bg-orange-600 px-2.5 py-0.5 text-xs font-semibold text-white">{t("ยังไม่ใส่ = จบไม่ได้", "Must add before finishing")}</span>}
      </div>
      <p className="mt-0.5 text-xs text-orange-900/80">
        {rules.map((g) => `${t(g.rule_name, g.rule_name_en || g.rule_name)} · ${giftBasisLabel(g.basis, lang)} ${baht(g.amount)}${g.estimated ? t(" (ประมาณ)", " (est.)") : ""}`).join(" · ")}
      </p>
      <ul className={`mt-2 space-y-2 ${locked ? "pointer-events-none opacity-40" : ""}`}>
        {lines.map((l) => {
          const g = l.gift;
          const done = !l.skipped && l.count >= l.qty;
          const img = r2ImageUrl(g.image_key, 160);
          return (
            <li key={l.key} className={`rounded-lg border bg-white p-2 ${done ? "border-emerald-200" : l.skipped ? "border-slate-200 opacity-80" : "border-orange-200"}`}>
              <div className="flex items-center gap-2.5">
                <HoverImage url={img ? r2ImageUrl(g.image_key, 480) : null} size={52} previewSize={300} rounded="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{g.options ? t("เลือก 1 อย่าง:", "Pick one:") + " " : ""}{g.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    <span className="font-mono">{g.code}</span> · {t("ขั้น", "tier")} {baht(g.tier_min)}+
                    {g.substitute && <span className="ml-1 rounded bg-sky-50 px-1 text-sky-700">{t("ของแทน", "substitute")}</span>}
                    {g.out_of_stock && <span className="ml-1 rounded bg-red-50 px-1 text-red-700">{t("สต๊อกไม่พอ — แจ้งหัวหน้า", "Low stock — tell a lead")}</span>}
                  </p>
                  {l.skipped && <p className="text-xs font-medium text-slate-600">{t("ข้ามแล้ว", "Skipped")}: {l.reason === GIFT_SKIP_OUT ? t("ของหมด", "Out of stock") : l.reason ?? ""}</p>}
                </div>
                <span className={`shrink-0 text-lg font-bold tabular-nums ${done ? "text-emerald-700" : "text-orange-700"}`}>{done ? "✓" : `${l.count}/${l.qty}`}</span>
              </div>
              {!done && !l.skipped && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {g.options ? g.options.map((o) => (
                    <button key={o.sku_id} type="button" onClick={(e) => { e.currentTarget.blur(); onTick(l.key, o.sku_id); }} className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700">
                      <Icon name="done" /> {t("ใส่", "Add")} {o.code}
                    </button>
                  )) : (
                    <button type="button" onClick={(e) => { e.currentTarget.blur(); onTick(l.key, null); }} className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700">
                      <Icon name="done" /> {t("ใส่แล้ว", "Added")}
                    </button>
                  )}
                  <button type="button" onClick={(e) => { e.currentTarget.blur(); onSkip(l.key, GIFT_SKIP_OUT); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50">{t("ข้าม (ของหมด)", "Skip (out of stock)")}</button>
                </div>
              )}
              {l.skipped && <button type="button" onClick={(e) => { e.currentTarget.blur(); onUnskip(l.key); }} className="mt-1.5 text-xs text-sky-700 underline">{t("ยกเลิกข้าม", "Undo skip")}</button>}
              {g.notes.map((n, i) => <p key={i} className="mt-1 text-[11px] text-amber-700">{t(n.th, n.en)}</p>)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
