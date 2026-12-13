"use client";

/**
 * 🎁 ตัวแก้กติกาของแถม (แผงขวาของหน้า /master/gift-rules · แบบ A ที่เจ้าของเลือก 2026-12-13)
 *   ชื่อ/ช่วงวันที่ → นับยอดจากไหน (4 ฐาน) → ขั้นบันได → เงื่อนไข → ของหมดทำยังไง
 *   ทดลองกับออเดอร์จริง (ไม่บันทึก) · ลองย้อนหลัง 30 วัน (ข้อเสนอ 2)
 */
import { useEffect, useState } from "react";
import { ListDetailBody, ListDetailFooter } from "@/components/list-detail-layout";
import { Choice } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { MoneyInput } from "@/components/money-input";
import { DateInput } from "@/components/date-input";
import { StepInput } from "@/components/step-input";
import { SaveButton } from "@/components/save-button";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { useT, useLang } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { GIFT_BASES, type GiftAmounts, type GiftBasis, type GiftEval, type GiftSimulation } from "@/lib/gift-rules";
import { GiftItemsEditor, NeedEditor, Section, Check, baht, thDay, startIso, endIso, type Draft, type GiftMeta } from "./parts";

const BASIS_ICON: Record<GiftBasis, string> = { items: "tag", shop: "store", buyer: "cash", payout: "bank" };

export function RuleEditor({ draft, setDraft, meta, dirty, saving, onSave, onDiscard }: {
  draft: Draft; setDraft: (d: Draft) => void; meta: GiftMeta; dirty: boolean; saving: boolean;
  onSave: () => Promise<void>; onDiscard: () => void;
}) {
  const t = useT();
  const ro = !meta.can_manage;
  const c = draft.conditions;
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const setC = (p: Partial<Draft["conditions"]>) => set({ conditions: { ...c, ...p } });
  const [simOpen, setSimOpen] = useState(false);

  const tiers = draft.tiers;
  const setTier = (i: number, p: Partial<Draft["tiers"][number]>) => set({ tiers: tiers.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const addTier = () => {
    const last = tiers.length ? Math.max(...tiers.map((x) => x.min)) : 0;
    set({ tiers: [...tiers, { min: last ? last + 500 : 599, items: [], choose_one: false }] });
  };

  return (
    <>
      <ListDetailBody className="space-y-3 bg-slate-50/60 p-3 sm:p-4">
        {ro && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{t("ดูได้อย่างเดียว — ต้องมีสิทธิ์ \"ตั้งกติกาของแถม\" ถึงจะแก้ได้", "View only — you need the \"manage gift rules\" permission to edit")}</div>}

        <Section title={t("ชื่อและช่วงเวลา", "Name & dates")} icon="gift">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-[12px] text-slate-600">{t("ชื่อกติกา", "Rule name")} <span className="text-rose-500">*</span>
              <input value={draft.name} disabled={ro} onChange={(e) => set({ name: e.target.value })} maxLength={120} placeholder={t("เช่น แถมตามยอด ธ.ค.", "e.g. December spend gifts")} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm" />
            </label>
            <label className="block text-[12px] text-slate-600">{t("ชื่ออังกฤษ", "English name")}
              <input value={draft.name_en ?? ""} disabled={ro} onChange={(e) => set({ name_en: e.target.value || null })} maxLength={120} placeholder={t("ว่าง = ใช้ชื่อไทย", "Blank = use the Thai name")} className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm" />
            </label>
            <div className="text-[12px] text-slate-600">{t("เริ่ม (ตามวันที่ลูกค้าสั่ง)", "Starts (by order date)")}
              <DateInput value={thDay(draft.starts_at)} disabled={ro} onChange={(d) => set({ starts_at: startIso(d) })} placeholder={t("ไม่จำกัด", "No limit")} className="mt-1" />
            </div>
            <div className="text-[12px] text-slate-600">{t("สิ้นสุด", "Ends")}
              <DateInput value={thDay(draft.ends_at)} disabled={ro} onChange={(d) => set({ ends_at: endIso(d) })} placeholder={t("ไม่จำกัด", "No limit")} className="mt-1" />
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <ToggleSwitch on={draft.is_active} disabled={ro} onChange={(v) => set({ is_active: v })} label={draft.is_active ? t("เปิดใช้ — หน้าแพ็คจะโชว์ของแถม", "Active — shown at packing") : t("ปิดอยู่ — ยังไม่โชว์ที่หน้าแพ็ค", "Off — not shown at packing yet")} />
          </div>
        </Section>

        <Section title={t("นับยอดจากไหน", "Which amount counts")} note={t("ยอดนี้ใช้เทียบขั้นบันได", "Compared against the tiers")} icon="calc">
          <Choice use="action" disabled={ro} value={draft.basis} onChange={(k) => set({ basis: k })} collapseAt={false}
            options={GIFT_BASES.map((b) => ({ key: b.key, label: b.th, label_en: b.en, hint: b.hintTh, hint_en: b.hintEn, icon: BASIS_ICON[b.key] }))} />
          {draft.basis === "payout" && <p className="mt-2 text-[11.5px] text-amber-700">{t("Lazada/TikTok ยังไม่รู้เงินเข้าร้านตอนแพ็ค → ประมาณจาก % ค่าธรรมเนียม (ตั้งได้ในแท็บตั้งค่า) · ไม่มี % = ใช้ยอดหลังหักคูปองร้านแทน", "Lazada/TikTok payout isn't known at packing → estimated from fee % (set in Settings) · no % = uses the after-coupon amount")}</p>}
        </Section>

        <Section title={t("ขั้นบันได", "Tiers")} note={t("ยอดถึงเท่าไหร่ แถมอะไร", "Reach this amount → get these")} icon="trend-up">
          <Choice use="one" disabled={ro} value={draft.mode} onChange={(k) => set({ mode: k })}
            options={[{ key: "top", label: "ได้ขั้นสูงสุดขั้นเดียว", label_en: "Highest tier only" }, { key: "stack", label: "ได้ทุกขั้นที่ถึง (สะสม)", label_en: "Every tier reached (stack)" }]} />
          <div className="mt-3 space-y-2.5">
            {tiers.map((tier, i) => (
              <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">{t("ขั้น", "Tier")} {i + 1}</span>
                  <span className="text-[12.5px] text-slate-600">{t("ยอดตั้งแต่", "From")}</span>
                  <MoneyInput value={tier.min || ""} disabled={ro} onChange={(v) => setTier(i, { min: Number(v) || 0 })} className="h-8 w-32" />
                  <span className="text-[12.5px] text-slate-600">{t("บาท ขึ้นไป", "baht up")}</span>
                  {!ro && <button type="button" onClick={() => set({ tiers: tiers.filter((_, k) => k !== i) })} className="ml-auto rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={t("ลบขั้นนี้", "Remove tier")} aria-label={t("ลบขั้นนี้", "Remove tier")}><Icon name="delete" /></button>}
                </div>
                <GiftItemsEditor items={tier.items} disabled={ro} onChange={(items) => setTier(i, { items })} />
                {tier.items.length > 1 && <Check checked={tier.choose_one} disabled={ro} onChange={(v) => setTier(i, { choose_one: v })} label={t("เลือกได้ 1 อย่าง (พนักงานแพ็คหยิบตัวที่มี)", "Pick any one (packer takes whichever is in stock)")} hint={t("ไม่ติ๊ก = แถมทุกอย่างในขั้นนี้", "Unticked = every item in this tier")} />}
              </div>
            ))}
            {!ro && tiers.length < 12 && (
              <button type="button" onClick={addTier} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-2 text-[13px] text-slate-600 hover:border-slate-400 hover:bg-white">
                <Icon name="add" />{t("เพิ่มขั้น", "Add tier")}
              </button>
            )}
          </div>
        </Section>

        <Section title={t("เงื่อนไข", "Conditions")} note={t("ไม่เลือก = ทุกช่องทาง/ทุกแบรนด์", "None picked = every channel/brand")} icon="sliders">
          <div className="space-y-3">
            <Choice use="few" collapseAt={10} label={t("ช่องทาง", "Channels")} disabled={ro} values={c.platforms} onChange={(v) => setC({ platforms: v })}
              options={meta.platforms.map((p) => ({ key: p.code, label: p.name, label_en: p.name_en }))} />
            <Choice use="many" label={t("แบรนด์", "Brands")} disabled={ro} values={c.brand_ids} onChange={(v) => setC({ brand_ids: v })} placeholder={t("ทุกแบรนด์", "All brands")}
              options={meta.brands.map((b) => ({ key: b.id, label: b.name, label_en: b.name_en }))} />
            <div>
              <div className="mb-1 text-[11.5px] font-semibold tracking-wide text-slate-700">{t("ต้องมีสินค้าเหล่านี้ในออเดอร์", "Order must contain")} <span className="font-normal text-slate-400">{t("(ว่าง = ไม่บังคับ)", "(blank = not required)")}</span></div>
              <NeedEditor need={c.need} disabled={ro} onChange={(need) => setC({ need })} />
              {c.need.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="flex items-center gap-2 text-[12.5px] text-slate-700">{t("อย่างน้อย", "At least")}
                    <StepInput value={c.need_qty ?? 1} integer min={1} max={999} compact className="h-8 w-[84px]" disabled={ro} onChange={(v) => setC({ need_qty: v && v > 1 ? Math.round(v) : null })} />
                    {t("ชิ้น (รวมทุกตัวที่เลือก)", "pcs (all picked combined)")}
                  </div>
                  <Check checked={c.count_only_matching} disabled={ro} onChange={(v) => setC({ count_only_matching: v })} label={t("นับยอดเฉพาะสินค้าที่เลือก", "Count only the picked products' value")} hint={t("ยอดของสินค้าอื่นในออเดอร์ไม่นับรวม", "Other products in the order don't count")} />
                </div>
              )}
            </div>
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Check checked={c.skip_if_platform_gift} disabled={ro} onChange={(v) => setC({ skip_if_platform_gift: v })} label={t("ไม่แถมซ้ำ ถ้าออเดอร์มีของแถมจากโปรร้านแล้ว", "Skip if the order already has a shop-promo gift")} hint={t("ดูจากสินค้าราคา 0 บาทในออเดอร์", "Detected by ฿0 lines in the order")} />
              <Check checked={c.combine} disabled={ro} onChange={(v) => setC({ combine: v })} label={t("รวมกับกติกาอื่นได้", "Can combine with other rules")} hint={t("ไม่ติ๊ก = ถ้ากติกาที่อยู่บนกว่าแถมแล้ว กติกานี้ไม่แถม", "Unticked = skipped if a higher rule already gave a gift")} />
              <Check checked={c.new_customer} disabled={ro} onChange={(v) => setC({ new_customer: v })} label={t("เฉพาะลูกค้าใหม่ (สั่งครั้งแรก)", "New customers only (first order)")} hint={t("ใช้ได้กับร้านที่เห็นชื่อลูกค้า เช่น Shopee · Lazada/TikTok ปิดชื่อ = ไม่แถม", "Works where names are visible (e.g. Shopee) · Lazada/TikTok hide names = no gift")} />
              <div className="px-1 py-1 text-[13px] text-slate-800">
                {t("แจกได้สูงสุด", "Give at most")}
                <div className="mt-1 flex items-center gap-2"><StepInput value={draft.quota} integer min={1} max={1_000_000} step={10} className="h-8 w-[130px]" disabled={ro} placeholder={t("ไม่จำกัด", "No limit")} onChange={(v) => set({ quota: v && v >= 1 ? Math.round(v) : null })} /><span className="text-[12px] text-slate-500">{t("ออเดอร์", "orders")}</span></div>
              </div>
            </div>
          </div>
        </Section>

        <Section title={t("ถ้าของแถมหมด", "When a gift runs out")} note={t("ใช้เมื่อเปิด \"เช็กสต๊อกของแถม\" ในแท็บตั้งค่า", "Applies when \"check gift stock\" is on in Settings")} icon="warehouse">
          <Choice use="one" disabled={ro} value={draft.out_of_stock} onChange={(k) => set({ out_of_stock: k })}
            options={[{ key: "lower", label: "ลดไปขั้นที่มีของ", label_en: "Drop to a tier in stock" }, { key: "substitute", label: "ใช้ของแทน", label_en: "Use a substitute" }, { key: "show", label: "โชว์ตามเดิม + เตือน", label_en: "Show anyway + warn" }]} />
          {draft.out_of_stock === "substitute" && <div className="mt-2.5"><GiftItemsEditor items={draft.substitutes} disabled={ro} onChange={(substitutes) => set({ substitutes })} placeholder={t("+ เพิ่มของแทน", "+ Add a substitute")} /></div>}
        </Section>

        <Section title={t("โน้ต", "Note")} icon="note">
          <textarea value={draft.note ?? ""} disabled={ro} onChange={(e) => set({ note: e.target.value || null })} rows={2} maxLength={500} placeholder={t("เช่น ใช้คู่กับแคมเปญ 12.12", "e.g. paired with the 12.12 campaign")} className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" />
        </Section>

        <TestPanel draft={draft} />
      </ListDetailBody>
      <ListDetailFooter className="flex flex-wrap items-center gap-2 p-2.5 sm:p-3">
        <button type="button" onClick={() => setSimOpen(true)} disabled={!tiers.some((x) => x.items.length)} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <Icon name="history" />{t("ลองย้อนหลัง 30 วัน", "Try last 30 days")}
        </button>
        <div className="ml-auto flex items-center gap-2">
          {dirty && !ro && <button type="button" onClick={onDiscard} className="h-9 rounded-md px-3 text-[13px] text-slate-600 hover:bg-slate-100">{t("ละทิ้ง", "Discard")}</button>}
          {!ro && <SaveButton onSave={onSave} saving={saving} disabled={!dirty} label={draft.id ? t("บันทึก", "Save") : t("สร้างกติกา", "Create rule")} />}
        </div>
      </ListDetailFooter>
      {simOpen && <SimulateModal draft={draft} onClose={() => setSimOpen(false)} />}
    </>
  );
}

/** ทดลองกับออเดอร์จริง — ยอด 4 ฐาน + ผลของกติกาที่กำลังแก้ (ยังไม่บันทึกก็ลองได้) */
function TestPanel({ draft }: { draft: Draft }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ order: { order_no: string | null; platform: string | null; customer_name: string | null }; amounts: GiftAmounts; has_platform_gift: boolean; new_customer: boolean | null; draft: GiftEval | null; active: GiftEval | null } | null>(null);
  const run = async () => {
    if (!code.trim()) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch("/api/gift-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test", code, id: draft.id, rule: draft }) });
      const j = await r.json();
      if (!r.ok || j.error) { setErr(j.error ?? t("ลองไม่สำเร็จ", "Test failed")); setRes(null); } else setRes(j);
    } catch { setErr(t("เชื่อมต่อไม่ได้ ลองใหม่", "Connection failed — try again")); }
    setBusy(false);
  };
  const d = res?.draft;
  return (
    <Section title={t("ทดลองกับออเดอร์จริง", "Test with a real order")} note={t("ไม่บันทึกอะไร", "Nothing is saved")} icon="test">
      <div className="flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void run(); }} placeholder={t("เลขออเดอร์ / เลขพัสดุ", "Order / tracking no.")} className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 font-mono text-sm" />
        <button type="button" onClick={run} disabled={busy || !code.trim()} className="h-9 shrink-0 rounded-md bg-slate-800 px-3 text-[13px] font-medium text-white hover:bg-slate-900 disabled:opacity-50">{busy ? t("กำลังลอง…", "Testing…") : t("ลอง", "Test")}</button>
      </div>
      {err && <p className="mt-2 text-[12.5px] text-rose-600">{err}</p>}
      {res && (
        <div className="mt-3 space-y-2.5">
          <div className="text-[12px] text-slate-500"><span className="font-mono font-semibold text-slate-700">{res.order.order_no}</span> · {res.order.platform ?? "—"}{res.order.customer_name ? ` · ${res.order.customer_name}` : ""}{res.has_platform_gift ? ` · ${t("มีของแถมจากโปรร้าน", "has shop-promo gift")}` : ""}{res.new_customer != null ? ` · ${res.new_customer ? t("ลูกค้าใหม่", "new customer") : t("ลูกค้าเก่า", "returning customer")}` : ""}</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {GIFT_BASES.map((b) => (
              <div key={b.key} className={`rounded-lg border px-2 py-1.5 ${draft.basis === b.key ? "border-rose-300 bg-rose-50" : "border-slate-200 bg-white"}`}>
                <div className="truncate text-[10.5px] text-slate-500">{t(b.th, b.en)}</div>
                <div className="text-[15px] font-bold tabular-nums text-slate-800">{baht(res.amounts[b.key])}{res.amounts.estimated[b.key] && <span className="ml-1 text-[10px] font-normal text-amber-600">{t("ประมาณ", "est.")}</span>}</div>
              </div>
            ))}
          </div>
          {d && (d.applied.length ? d.applied.map((a) => (
            <div key={a.rule_id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[13px]">
              <div className="font-semibold text-emerald-800">{t("ได้ของแถม", "Gets")} — {t("ขั้น", "tier")} {a.tier_mins.map((m) => baht(m)).join(" + ")} ({t("ยอด", "amount")} {baht(a.amount)}{a.estimated ? ` ${t("ประมาณ", "est.")}` : ""})</div>
              <ul className="mt-1 space-y-0.5">{a.picks.map((p, i) => <li key={i} className="flex gap-1.5"><Icon name="gift" className="mt-0.5 shrink-0 text-rose-500" /><span><span className="font-mono">{p.code}</span> {p.name} × {p.qty}{p.substitute ? ` (${t("ของแทน", "substitute")})` : ""}{p.out_of_stock ? ` · ${t("ของหมด", "out of stock")}` : ""}</span></li>)}</ul>
              {a.notes.map((n, i) => <p key={i} className="mt-1 text-[11.5px] text-amber-700">{t(n.th, n.en)}</p>)}
            </div>
          )) : d.skipped.map((s) => <div key={s.rule_id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[13px] text-slate-700">{t("ไม่ได้ของแถม", "No gift")} — {t(s.th, s.en)}</div>))}
          {res.active && res.active.applied.length > 0 && <p className="text-[11.5px] text-slate-500">{t("กติกาที่เปิดอยู่ตอนนี้ให้:", "Active rules now give:")} {res.active.applied.map((a) => `${a.rule_name} (${a.picks.map((p) => p.code).join(", ")})`).join(" · ")}</p>}
        </div>
      )}
    </Section>
  );
}

/** ลองย้อนหลัง 30 วัน (ข้อเสนอ 2) — ใช้กติกาที่กำลังแก้กับออเดอร์จริงที่ผ่านมา */
function SimulateModal({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const [days, setDays] = useState(30);
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: { summary: GiftSimulation; from: string; to: string } | null }>({ loading: false, error: null, data: null });
  const run = async (n: number) => {
    setDays(n); setState({ loading: true, error: null, data: null });
    try {
      const r = await apiFetch("/api/gift-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "simulate", id: draft.id, rule: draft, days: n }) });
      const j = await r.json();
      setState({ loading: false, error: !r.ok || j.error ? (j.error ?? t("ลองไม่สำเร็จ", "Failed")) : null, data: !r.ok || j.error ? null : j });
    } catch { setState({ loading: false, error: t("เชื่อมต่อไม่ได้ ลองใหม่", "Connection failed — try again"), data: null }); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void run(30); }, []);
  const s = state.data?.summary;
  const maxTier = s ? Math.max(1, ...s.tiers.map((x) => x.orders)) : 1;
  return (
    <ERPModal open onClose={onClose} size="lg" title={t("ลองย้อนหลัง", "Try on past orders")} description={t("ถ้าเปิดกติกานี้ตั้งแต่ก่อนหน้านี้ จะต้องแถมกี่ออเดอร์ (ไม่นับออเดอร์ที่ยกเลิก · ไม่บันทึกอะไร)", "If this rule had been on, how many orders would get gifts (cancelled orders excluded · nothing saved)")}>
      <div className="space-y-3">
        <Choice use="one" value={String(days)} onChange={(k) => void run(Number(k))} disabled={state.loading}
          options={[{ key: "7", label: "7 วัน", label_en: "7 days" }, { key: "30", label: "30 วัน", label_en: "30 days" }, { key: "60", label: "60 วัน", label_en: "60 days" }, { key: "90", label: "90 วัน", label_en: "90 days" }]} />
        {state.loading && <LoadingState label={t("กำลังคิดจากออเดอร์จริง…", "Crunching real orders…")} />}
        {state.error && <ErrorState title={state.error} onRetry={() => void run(days)} />}
        {s && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label={t("ออเดอร์ทั้งหมด", "Orders")} value={s.orders.toLocaleString("en-US")} />
              <Stat label={t("ได้ของแถม", "Get a gift")} value={s.matched.toLocaleString("en-US")} sub={s.orders ? `${Math.round((s.matched / s.orders) * 100)}%` : ""} tone="rose" />
              <Stat label={t("ของแถมที่ต้องใช้", "Gifts needed")} value={s.items.reduce((a, i) => a + i.qty, 0).toLocaleString("en-US")} sub={t("ชิ้น", "pcs")} />
              <Stat label={t("เกือบได้ (ขาดไม่เกิน 10%)", "Almost (within 10%)")} value={s.near.toLocaleString("en-US")} sub={t("ออเดอร์", "orders")} />
            </div>
            <div>
              <div className="mb-1 text-[12px] font-semibold text-slate-700">{t("ต่อขั้น", "Per tier")}</div>
              <div className="space-y-1">
                {s.tiers.map((x) => (
                  <div key={x.min} className="flex items-center gap-2 text-[12.5px]">
                    <span className="w-20 shrink-0 tabular-nums text-slate-600">{baht(x.min)}+</span>
                    <div className="h-4 flex-1 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-rose-400" style={{ width: `${(x.orders / maxTier) * 100}%` }} /></div>
                    <span className="w-16 shrink-0 text-right tabular-nums text-slate-700">{x.orders.toLocaleString("en-US")}</span>
                  </div>
                ))}
              </div>
            </div>
            {s.items.length > 0 && (
              <div>
                <div className="mb-1 text-[12px] font-semibold text-slate-700">{t("ต้องเตรียมของแถม", "Gifts to stock")}</div>
                <ul className="space-y-0.5 text-[12.5px]">{s.items.map((i) => <li key={i.sku_id ?? i.code} className="flex justify-between gap-2"><span className="truncate"><span className="font-mono">{i.code}</span> {i.name}</span><span className="shrink-0 tabular-nums font-semibold">{i.qty.toLocaleString("en-US")}</span></li>)}</ul>
              </div>
            )}
            {s.reasons.length > 0 && (
              <div>
                <div className="mb-1 text-[12px] font-semibold text-slate-700">{t("ไม่ได้เพราะ", "Not given because")}</div>
                <ul className="space-y-0.5 text-[12.5px] text-slate-600">{s.reasons.map((r, i) => <li key={i} className="flex justify-between gap-2"><span>{t(r.th, r.en)}</span><span className="tabular-nums">{r.orders.toLocaleString("en-US")}</span></li>)}</ul>
              </div>
            )}
            {s.estimated > 0 && <p className="text-[11.5px] text-amber-700">{t(`${s.estimated} ออเดอร์ใช้ยอดประมาณ (ยังไม่รู้เงินเข้าร้าน/คูปองจริง)`, `${s.estimated} orders used an estimated amount (payout/coupon not known yet)`)}</p>}
            <p className="text-[11px] text-slate-400">{t("ไม่ได้คิดเรื่องสต๊อกของแถม", "Gift stock isn't considered")} · {new Date(state.data!.from).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH")} – {new Date(state.data!.to).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH")}</p>
          </>
        )}
      </div>
    </ERPModal>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "rose" }) {
  return (
    <div className={`rounded-lg border px-2.5 py-2 ${tone === "rose" ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white"}`}>
      <div className="truncate text-[11px] text-slate-500">{label}</div>
      <div className="text-lg font-bold tabular-nums text-slate-800">{value}{sub && <span className="ml-1 text-[11px] font-normal text-slate-500">{sub}</span>}</div>
    </div>
  );
}
