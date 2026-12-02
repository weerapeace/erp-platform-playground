"use client";

/**
 * 🖨 พิมพ์สรุปผังร้าน — /print/shop-planner?id=<plan id>&k=<key ผังที่ส่งมาจากหน้าผัง>
 *   เปิดจากปุ่ม "พิมพ์สรุป" ในแอปจัดร้าน (/misc/shop-planner) — ผังที่เห็นอยู่ (รวมที่ยังไม่บันทึก) + ภาพ 3D ส่งมาทาง localStorage (app/misc/shop-planner/plan-export)
 *   ไม่มี k / หมดอายุ = โหลดผังที่บันทึกล่าสุดจาก GET /api/shop-planner/<id> (สิทธิ์ shop_planner.view)
 *   ใบพิมพ์ = lib/shop-planner-print · ตั้งค่าหน้าพิมพ์ = ของกลาง ListPrintPanel · JPG = SaveImageButton
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ErrorState, LoadingState } from "@/components/state-views";
import { printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { Check, ListPrintPanel, Section } from "@/components/report/list-print-panel";
import { SaveImageButton } from "@/components/report/save-image-button";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { estimateListPages } from "@/lib/list-print";
import { cleanPlanData, type PlanData } from "@/lib/shop-planner";
import { SHOP_PLAN_PRINT_GROUPS, SHOP_PLAN_PRINT_PRESETS, SHOP_PLAN_PRINT_SORTS, SHOP_PLAN_PRINT_TITLE, buildShopPlanPrint, shopPlanPrintColumns, shopPlanPrintDefaults } from "@/lib/shop-planner-print";
import { readPrintStash } from "@/app/misc/shop-planner/plan-export";
import { loadCatalogThumbs } from "@/app/misc/shop-planner/plan-3d";

type Company = { id: string; name: string; logo_key: string | null };
type Loaded = { data: PlanData; name: string; branch: string | null; img3d: string | null; fromStash: boolean };
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Inner() {
  const sp = useSearchParams();
  const id = sp.get("id") ?? "", key = sp.get("k");
  const [plan, setPlan] = useState<Loaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const st = readPrintStash(key);
    const c = st ? cleanPlanData(st.data) : null;
    if (st && c?.ok) { setPlan({ data: c.data, name: st.name, branch: st.branch, img3d: typeof st.img3d === "string" && st.img3d.startsWith("data:image/") ? st.img3d : null, fromStash: true }); return; }
    if (!id) { setErr("ไม่พบผังที่จะพิมพ์ — กลับไปกด \"พิมพ์สรุป\" ในแอปจัดร้านอีกครั้ง"); return; }
    apiFetch(`/api/shop-planner/${encodeURIComponent(id)}`).then((r) => r.json())
      .then((j: { data?: { name: string; branch: string | null; data: PlanData | null }; error?: string | null }) => {
        if (j.error || !j.data?.data) throw new Error(j.error || "ผังนี้ข้อมูลเสีย เปิดไม่ได้");
        setPlan({ data: j.data.data, name: j.data.name, branch: j.data.branch, img3d: null, fromStash: false });
      })
      .catch((e: Error) => setErr(e.message || "โหลดผังไม่สำเร็จ"));
  }, [id, key]);
  if (err) return <div className="min-h-screen bg-slate-100 py-16"><ErrorState title="เปิดใบสรุปผังไม่สำเร็จ" hint={err} /></div>;
  if (!plan) return <LoadingState />;
  return <View plan={plan} />;
}

function View({ plan }: { plan: Loaded }) {
  const router = useRouter();
  const { can } = useAuth();
  const available = useMemo(() => shopPlanPrintColumns(), []);
  const defaults = useMemo(() => shopPlanPrintDefaults(), []);
  const print = useListPrintSettings({ reportKey: "shop-planner", family: "shop-planner", available, defaults });
  const s = print.settings;
  const [show2d, setShow2d] = useState(true);
  const [show3d, setShow3d] = useState(true);
  const [showGoods, setShowGoods] = useState(true);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [companies, setCompanies] = useState<Company[]>([]);
  useEffect(() => {
    loadCatalogThumbs().then(setThumbs).catch(() => {});
    apiFetch("/api/admin/companies").then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] }))
      .then((co: { data?: Company[] }) => setCompanies((co.data ?? []).map((c) => ({ id: c.id, name: c.name, logo_key: c.logo_key ?? null }))));
  }, []);
  const company = companies.find((c) => c.id === s.companyId) ?? null;
  const goodsCount = plan.data.items.reduce((n, it) => n + (it.goods?.length ?? 0), 0);
  const result = useMemo(() => buildShopPlanPrint({
    data: plan.data, name: plan.name, branch: plan.branch, settings: s, company, thumbs,
    show2d, img3d: show3d ? plan.img3d : null, showGoods,
    origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }), [plan, s, company, thumbs, show2d, show3d, showGoods]);
  const html = result.html;
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); if (html) printReportHtmlInNewWindow(html); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [html]);
  const frameWidth = s.orientation === "landscape" ? (s.paper === "A5" ? 840 : 1180) : s.paper === "A5" ? 600 : 840;
  const paperPx = s.orientation === "landscape" ? (s.paper === "A5" ? 794 : 1123) : s.paper === "A5" ? 559 : 794;
  const title = s.title.trim() || SHOP_PLAN_PRINT_TITLE;

  const extra = (
    <Section title="ใส่ในใบ">
      <Check checked={show2d} onChange={setShow2d}>ภาพผัง 2D (มองจากบน)</Check>
      <Check checked={show3d && !!plan.img3d} onChange={setShow3d}>ภาพ 3D{!plan.img3d && <span className="text-[11px] text-slate-400">(ไม่มี — กดพิมพ์จากหน้าผังใหม่)</span>}</Check>
      <Check checked={showGoods && goodsCount > 0} onChange={setShowGoods}>ตารางกระเป๋าบนชั้น{goodsCount ? ` (${goodsCount} ใบ)` : " (ยังไม่ได้จัด)"}</Check>
      {!plan.fromStash && <div className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">ใช้ผังที่บันทึกล่าสุด (ไม่รวมที่ยังไม่ได้กดบันทึก)</div>}
    </Section>
  );

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <button onClick={() => (window.history.length > 1 ? router.back() : window.close())} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="back" /> กลับ</button>
        <span className="min-w-0 truncate text-sm text-slate-600"><Icon name="print" /> {title} · {plan.name}{plan.branch ? ` · ${plan.branch}` : ""}</span>
        <div className="flex-1" />
        <SaveImageButton html={html} fileName={`${title} ${plan.name} ${todayLocal()}`} pageWidthPx={paperPx} />
        <button onClick={doPrint} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={html} state={print} maxWidth={frameWidth} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label="ตั้งค่าหน้าพิมพ์">
          <ListPrintPanel state={print} available={available} sorts={SHOP_PLAN_PRINT_SORTS} groups={SHOP_PLAN_PRINT_GROUPS} builtinPresets={SHOP_PLAN_PRINT_PRESETS}
            companies={companies} estimatedPages={estimateListPages(result.groupCounts, s) + (show2d || (show3d && plan.img3d) ? 1 : 0)} pageGroups={result.groupCounts}
            defaultTitle={SHOP_PLAN_PRINT_TITLE} canSaveTeam={can("admin.users")} signatureHint="ผู้จัดผัง / ผู้อนุมัติ" extra={extra} />
        </aside>
      </div>
    </div>
  );
}

export default function ShopPlannerPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
