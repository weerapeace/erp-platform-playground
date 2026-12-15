"use client";
/**
 * 🏪✨ แท็บ AI ในตัวแต่งหน้าร้าน — AI การตลาด (เจ้าของเลือกข้อ M)
 * - พิมพ์เป้าหมาย (ไม่บังคับ) → "ให้ AI ร่าง" (ป้ายราคา AiPriceTag · มีค่าใช้จ่ายต่อครั้ง)
 * - ผล = ร่างให้ตรวจ ไม่บันทึกเอง:
 *     สินค้าแนะนำ + คะแนน 0-100 (คิดจากยอดขาย/สต็อก/ป้ายจริง ในโค้ด lib/storefront-ai) + เหตุผลจาก AI
 *     เลย์เอาต์บนลงล่าง + เหตุผลแต่ละบล็อก · ติ๊กเลือก → "ใส่ต่อท้าย" หรือ "แทนทั้งหน้า" (ยืนยันก่อน) · ย้อนกลับ Ctrl+Z / ปุ่มย้อนกลับในแจ้งผล
 *     เพิ่มสินค้าที่ติ๊กเข้าบล็อกที่เลือกอยู่ได้
 * - ร่างจำไว้ในแท็บเบราว์เซอร์นี้ (sessionStorage) — สลับแท็บรายละเอียดแล้วกลับมาไม่หาย
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { blockDef, type StorefrontBlock, type StorefrontProduct } from "@/lib/storefront-blocks";
import { aiPlanToBlocks, type ScoredCandidate, type StorefrontAiPlan, type StorefrontRole } from "@/lib/storefront-ai";

type Draft = { candidates: ScoredCandidate[]; plan: StorefrontAiPlan; at: string; goal: string };
const ROLE: Record<StorefrontRole, { th: string; en: string; cls: string }> = {
  hero: { th: "ตัวหลัก", en: "Hero", cls: "bg-violet-100 text-violet-700" },
  new: { th: "ใหม่", en: "New", cls: "bg-sky-100 text-sky-700" },
  bestseller: { th: "ขายดี", en: "Best seller", cls: "bg-emerald-100 text-emerald-700" },
  clearance: { th: "ควรระบาย", en: "Clear stock", cls: "bg-amber-100 text-amber-700" },
  other: { th: "ทั่วไป", en: "Other", cls: "bg-slate-100 text-slate-600" },
};

export function StorefrontAiPanel({ designId, brandId, campaignId, blocks, selected, readOnly, onApply, onAddProducts }: {
  designId: string;
  brandId: string | null;
  campaignId: string | null;
  blocks: StorefrontBlock[];
  /** บล็อกที่เลือกอยู่ (ไว้เพิ่มสินค้าที่ AI แนะนำเข้าไป) */
  selected: StorefrontBlock | null;
  readOnly?: boolean;
  onApply: (next: StorefrontBlock[], msg: string) => void;
  onAddProducts: (products: StorefrontProduct[]) => void;
}) {
  const t = useT();
  const toast = useToast();
  const aiCost = useAiCostNotice("ai.storefront_plan");
  const storeKey = `sf-ai-draft:${designId}`;
  const [goal, setGoal] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickedBlocks, setPickedBlocks] = useState<Set<number>>(new Set());
  const [pickedProds, setPickedProds] = useState<Set<string>>(new Set());
  const [confirmReplace, setConfirmReplace] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storeKey);
      if (raw) { const d = JSON.parse(raw) as Draft; setDraft(d); setGoal(d.goal); setPickedBlocks(new Set(d.plan.layout.map((_, i) => i))); setPickedProds(new Set(d.plan.picks.map((p) => p.code))); }
    } catch { /* ร่างเสีย = เริ่มใหม่ */ }
  }, [storeKey]);

  const byCode = useMemo(() => new Map((draft?.candidates ?? []).map((c) => [c.code, c])), [draft]);
  const prodMap = useMemo(() => new Map((draft?.candidates ?? []).map((c) => [c.code, { parent_sku_id: c.parent_sku_id, code: c.code, name: c.name, image_key: c.image_key } as StorefrontProduct])), [draft]);

  const run = async () => {
    if (!brandId) { toast.warning(t("เลือกแบรนด์ของเวอร์ชันนี้ก่อน (ด้านบน)", "Pick this version's brand first (top bar)")); return; }
    setBusy(true);
    try {
      const res = await apiFetch("/api/ai/storefront-plan", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design_id: designId, brand_id: brandId, campaign_id: campaignId, goal, current_kinds: blocks.map((b) => b.kind) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      const d: Draft = { candidates: j.candidates, plan: j.plan, at: new Date().toISOString(), goal };
      setDraft(d);
      setPickedBlocks(new Set(d.plan.layout.map((_, i) => i)));
      setPickedProds(new Set(d.plan.picks.map((p) => p.code)));
      try { sessionStorage.setItem(storeKey, JSON.stringify(d)); } catch { /* เต็ม = ไม่จำ */ }
      if (!(await aiCost.notify(1, t("AI ร่างเสร็จแล้ว — ตรวจแล้วติ๊กเลือกก่อนใส่", "AI draft ready — review and tick before adding")))) toast.success(t("AI ร่างเสร็จแล้ว — ตรวจแล้วติ๊กเลือกก่อนใส่", "AI draft ready — review and tick before adding"));
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  const chosen = () => (draft?.plan.layout ?? []).filter((_, i) => pickedBlocks.has(i));
  const apply = (mode: "append" | "replace") => {
    const nb = aiPlanToBlocks(chosen(), prodMap);
    if (!nb.length) return;
    onApply(mode === "replace" ? nb : [...blocks, ...nb], mode === "replace"
      ? t(`แทนหน้าร้านด้วยร่าง AI ${nb.length} บล็อก`, `Replaced the page with ${nb.length} AI blocks`)
      : t(`ใส่ร่าง AI ต่อท้าย ${nb.length} บล็อก`, `Added ${nb.length} AI blocks at the end`));
  };
  const selDef = selected ? blockDef(selected.kind) : null;
  const canAddToSel = !!selected && !!selDef && (!!selDef.needs.products || !!selDef.smart);
  const tog = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };

  return (
    <div className="space-y-3 text-[12px]">
      <div>
        <label className="text-[11px] font-semibold text-slate-500">{t("เป้าหมาย (ไม่บังคับ)", "Goal (optional)")}
          <textarea rows={2} value={goal} disabled={readOnly || busy} onChange={(e) => setGoal(e.target.value)}
            placeholder={t("เช่น ดันกระเป๋ารุ่นใหม่ช่วง 12.12 · ระบายของค้าง", "e.g. push new bags for 12.12 · clear old stock")}
            className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[12px] focus:border-violet-300 focus:outline-none" />
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <button type="button" disabled={readOnly || busy} onClick={run}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
            <Icon value={busy ? "i:refresh" : "i:sparkles"} className={busy ? "animate-spin" : ""} />
            {busy ? t("AI กำลังคิด…", "AI thinking…") : draft ? t("ให้ AI ร่างใหม่", "Draft again") : t("ให้ AI ร่าง", "Ask AI to draft")}
          </button>
          <AiPriceTag k="ai.storefront_plan" />
        </div>
        <p className="mt-1 text-[10px] text-slate-400">{t("AI ดูยอดขาย 30 วัน · ของบนร้าน · ป้าย Hero/NEW IN · แคมเปญ · การ์ดแบรนด์ — ได้เป็นร่าง ยังไม่ใส่ให้จนกว่าจะกด", "AI reads 30-day sales, shop stock, Hero/NEW IN labels, campaign and brand card — it's a draft until you add it")}</p>
      </div>

      {draft && (<>
        {(draft.plan.summary_th || draft.plan.summary_en) && (
          <div className="rounded-lg bg-violet-50 px-2.5 py-2 text-violet-900">{t(draft.plan.summary_th, draft.plan.summary_en || draft.plan.summary_th)}</div>
        )}

        {/* เลย์เอาต์ */}
        <section>
          <div className="mb-1 flex items-center text-[11px] font-semibold text-slate-500">
            {t(`เลย์เอาต์ที่แนะนำ (${pickedBlocks.size}/${draft.plan.layout.length})`, `Suggested layout (${pickedBlocks.size}/${draft.plan.layout.length})`)}
            <button type="button" className="ml-auto font-normal text-violet-600 hover:underline"
              onClick={() => setPickedBlocks(pickedBlocks.size === draft.plan.layout.length ? new Set() : new Set(draft.plan.layout.map((_, i) => i)))}>
              {pickedBlocks.size === draft.plan.layout.length ? t("ไม่เลือกเลย", "Select none") : t("เลือกทั้งหมด", "Select all")}
            </button>
          </div>
          <ol className="space-y-1">
            {draft.plan.layout.map((l, i) => {
              const def = blockDef(l.kind);
              return (
                <li key={i}>
                  <label className="flex cursor-pointer gap-2 rounded-lg border border-slate-100 p-1.5 hover:bg-slate-50">
                    <input type="checkbox" className="mt-0.5" checked={pickedBlocks.has(i)} disabled={readOnly} onChange={() => setPickedBlocks(tog(pickedBlocks, i))} />
                    <span className="min-w-0">
                      <span className="font-medium text-slate-800">{i + 1}. {def ? t(def.th, def.en) : l.kind}</span>
                      {(l.title_th || l.title_en) && <span className="text-slate-600"> — {t(l.title_th, l.title_en || l.title_th)}</span>}
                      {l.product_codes.length > 0 && <span className="block truncate text-[10px] text-slate-400">{l.product_codes.join(", ")}</span>}
                      {(l.why_th || l.why_en) && <span className="block text-[11px] text-slate-500">{t(l.why_th, l.why_en || l.why_th)}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>
          {!readOnly && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button type="button" disabled={!pickedBlocks.size} onClick={() => apply("append")}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white disabled:opacity-40"><Icon value="i:plus" />{t("ใส่ต่อท้าย", "Add at end")}</button>
              <button type="button" disabled={!pickedBlocks.size} onClick={() => (blocks.length ? setConfirmReplace(true) : apply("replace"))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:arrows-exchange" />{t("แทนทั้งหน้า", "Replace page")}</button>
            </div>
          )}
        </section>

        {/* สินค้าแนะนำ */}
        <section>
          <div className="mb-1 text-[11px] font-semibold text-slate-500">{t(`สินค้าหลักที่แนะนำ · ${draft.plan.picks.length}`, `Suggested key products · ${draft.plan.picks.length}`)}</div>
          <ul className="space-y-1">
            {draft.plan.picks.map((p) => {
              const c = byCode.get(p.code);
              const thumb = r2ImageUrl(c?.image_key ?? null, 120);
              return (
                <li key={p.code}>
                  <label className="flex cursor-pointer gap-2 rounded-lg border border-slate-100 p-1.5 hover:bg-slate-50">
                    <input type="checkbox" className="mt-0.5" checked={pickedProds.has(p.code)} disabled={readOnly} onChange={() => setPickedProds(tog(pickedProds, p.code))} />
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-100">{thumb && <img src={thumb} alt="" className="h-full w-full object-cover" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1">
                        <b className="text-slate-800">{p.code}</b>
                        <span className={`rounded px-1 text-[10px] ${ROLE[p.role].cls}`}>{t(ROLE[p.role].th, ROLE[p.role].en)}</span>
                        {c && <span className="ml-auto text-[10px] text-slate-500" title={t("คะแนนจากยอดขาย สต็อก และป้าย (คิดในระบบ ไม่ใช่ AI เดา)", "Score from sales, stock and labels (computed, not guessed by AI)")}>{c.score}</span>}
                      </span>
                      {c && <span className="mt-0.5 block h-1 overflow-hidden rounded bg-slate-100"><span className="block h-full bg-violet-400" style={{ width: `${c.score}%` }} /></span>}
                      <span className="block truncate text-[11px] text-slate-600">{c?.name}</span>
                      {(p.reason_th || p.reason_en) && <span className="block text-[11px] text-slate-500">{t(p.reason_th, p.reason_en || p.reason_th)}</span>}
                      {c && c.facts_th.length > 0 && <span className="block text-[10px] text-slate-400">{t(c.facts_th.join(" · "), c.facts_en.join(" · "))}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {!readOnly && (
            <button type="button" disabled={!canAddToSel || !pickedProds.size}
              onClick={() => onAddProducts([...pickedProds].map((c) => prodMap.get(c)).filter((x): x is StorefrontProduct => !!x))}
              title={canAddToSel ? "" : t("เลือกบล็อกที่ใส่สินค้าได้ในหน้าร้านก่อน", "Select a product block in the preview first")}
              className="mt-1.5 inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 px-2.5 text-xs font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-40">
              <Icon value="i:package" />{canAddToSel && selDef ? t(`เพิ่มที่ติ๊กเข้า "${selDef.th}"`, `Add ticked to "${selDef.en}"`) : t("เพิ่มเข้าบล็อกที่เลือก", "Add to selected block")}
            </button>
          )}
        </section>
      </>)}

      <ConfirmDialog open={confirmReplace} onClose={() => setConfirmReplace(false)} onConfirm={() => { setConfirmReplace(false); apply("replace"); }}
        title={t("แทนทั้งหน้าด้วยร่าง AI?", "Replace the whole page with the AI draft?")}
        message={t(`บล็อกเดิม ${blocks.length} บล็อกจะถูกแทน — ย้อนกลับได้ด้วยปุ่มย้อนกลับ / Ctrl+Z และยังไม่บันทึกจนกว่าจะกดบันทึก`, `The current ${blocks.length} blocks will be replaced — undo with the undo button / Ctrl+Z; nothing is saved until you press Save`)}
        confirmText={t("แทนทั้งหน้า", "Replace page")} />
    </div>
  );
}
