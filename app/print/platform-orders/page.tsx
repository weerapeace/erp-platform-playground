"use client";

/**
 * 🖨 พิมพ์งานจากศูนย์ออเดอร์ออนไลน์ — /print/platform-orders?kind=pick|pack|label&ids=<id,...>
 *   pick  = ใบหยิบรวม (รวมรหัสทุกออเดอร์) · ตั้งค่าหน้าพิมพ์ด้วยของกลาง ListPrintPanel
 *   pack  = ใบแพ็ก ออเดอร์ละใบ 2 ใบ/แผ่น A4 + บาร์โค้ดเลขออเดอร์
 *   label = ใบปะหน้า: ออเดอร์ตัวอย่าง = ใบจำลองมีลายน้ำ · ออเดอร์ Shopee API = ใบจริงจาก Shopee (RealLabelPanel · docs/shipping-label.md · 2026-11-26)
 * ตัวสร้างใบ = lib/platform-order-print (มีเทสต์) · ข้อมูล = /api/platform-orders?ids=
 */
import { LoadingState } from "@/components/state-views";
import { shortcutKey } from "@/lib/shortcut-key";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import JsBarcode from "jsbarcode";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { usePrintLog } from "@/components/report/use-print-log";
import { ListPrintPanel } from "@/components/report/list-print-panel";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { estimateListPages } from "@/lib/list-print";
import {
  DEMO_LABEL_STYLES, PICK_GROUPS, PICK_PRESETS, PICK_SORTS, PICK_TITLE, buildPickPrint, demoLabelsHtml, demoTrackingOf, packSlipsHtml, pickColumns, pickDefaults, shippingSimLabelsHtml,
  type DemoLabelStyle, type PrintOrder, type ShipSimLabel,
} from "@/lib/platform-order-print";
import { LABEL_SIZES, labelSizeOf, type LabelSize } from "@/lib/shippop";
import { labelSourceSupported } from "@/lib/shipping-label";
import { RealLabelPanel } from "@/components/shipping-label/real-label-panel";

type Kind = "pick" | "pack" | "label";
type ApiOrder = PrintOrder & { source: string | null; platform_id: string | null; brand_id: string | null };
type Company = { id: string; name: string; logo_key: string | null };
const KIND_LABEL: Record<Kind, string> = { pick: "ใบหยิบรวม", pack: "ใบแพ็ก", label: "ใบปะหน้า" };
const LABEL_SIZE_KEY = "platform-orders.label-size";
const DEMO_STYLE_KEY = "platform-orders.demo-label-style";
const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* เก็บไม่ได้ = ข้าม */ } };

/** บาร์โค้ด Code128 ของเลขออเดอร์เป็น SVG (สร้างในเบราว์เซอร์) */
function barcodeSvg(text: string): string {
  try {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    JsBarcode(el, text, { format: "CODE128", displayValue: false, height: 40, width: 1.4, margin: 0 });
    return el.outerHTML;
  } catch { return ""; }
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const kindParam = sp.get("kind");
  const [kind, setKind] = useState<Kind>(kindParam === "pack" || kindParam === "label" ? kindParam : "pick");
  const ids = useMemo(() => (sp.get("ids") ?? "").split(",").map((x) => x.trim()).filter(Boolean), [sp]);
  const [orders, setOrders] = useState<ApiOrder[] | null>(null);
  const [shop, setShop] = useState("ออเดอร์ออนไลน์");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!ids.length) { setErr("ไม่ได้เลือกออเดอร์ — กลับไปติ๊กออเดอร์ในศูนย์ออเดอร์ก่อน"); return; }
    let live = true;
    Promise.all([
      apiFetch(`/api/platform-orders?ids=${encodeURIComponent(ids.join(","))}`).then((r) => r.json()),
      apiFetch("/api/platform-accounts").then((r) => r.json()).catch(() => ({})),
    ]).then(([j, a]) => {
      if (!live) return;
      if (j.error) { setErr(j.error); return; }
      const list = (j.orders ?? []) as ApiOrder[];
      setOrders(list);
      if (j.demo) { setShop("Shopee · ร้านตัวอย่าง"); return; }
      const pName = new Map(((a.platforms ?? []) as { id: string; name_th: string }[]).map((p) => [p.id, p.name_th]));
      const bName = new Map(((a.brands_all ?? a.brands ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));   // ทุกแบรนด์ (รวมที่ซ่อนในช่องทางขาย)
      const shops = [...new Set(list.map((o) => [o.platform_id && pName.get(o.platform_id), o.brand_id && bName.get(o.brand_id)].filter(Boolean).join(" · ")).filter(Boolean))];
      if (shops.length) setShop(shops.join(", "));
    }).catch(() => live && setErr("โหลดออเดอร์ไม่สำเร็จ กรุณาลองใหม่"));
    return () => { live = false; };
  }, [ids]);

  const isDemo = !!orders?.length && orders.every((o) => o.source === "demo");
  // ใบปะหน้าจริงจากแพลตฟอร์ม (Shopee API · 2026-11-26) → แผง RealLabelPanel (บันทึกพิมพ์เองเฉพาะใบที่ได้ไฟล์)
  const realOrders = useMemo(() => (kind === "label" && !isDemo ? (orders ?? []).filter((o) => labelSourceSupported(o.source)) : []), [kind, isDemo, orders]);
  // บันทึกว่าพิมพ์แล้ว (ป้ายเอกสาร หยิบ/แพ็ก/ปะหน้า ใต้เลขออเดอร์ในศูนย์ออเดอร์ · 2026-11-23) — ออเดอร์ตัวอย่างไม่บันทึก
  const logItems = useMemo(() => (isDemo ? [] : (orders ?? []).filter((o) => !String(o.id).startsWith("demo-") && !realOrders.includes(o)).map((o) => ({ doc_id: o.id, doc_no: o.order_no ?? null }))), [orders, isDemo, realOrders]);
  usePrintLog(kind === "pack" ? "po_pack" : kind === "label" ? "po_label" : "po_pick", logItems);
  // ใบปะหน้าของออเดอร์ที่จองขนส่งแล้ว (ศูนย์ออเดอร์ › จัดส่ง) — จองจำลอง = ใบของเรามีลายน้ำ · จองจริง = ไฟล์จาก SHIPPOP (ขั้น 2)
  const [ship, setShip] = useState<{ html: string | null; sims: ShipSimLabel[]; booked: string[] } | null>(null);
  // ขนาดใบปะหน้าจาก SHIPPOP (ใช้กับการจองจริง/ทดลอง) — จำต่อเครื่อง
  const [size, setSize] = useState<LabelSize>(() => labelSizeOf(sp.get("size") ?? (typeof window !== "undefined" ? safeGet(LABEL_SIZE_KEY) : null)));
  useEffect(() => {
    if (kind !== "label" || isDemo || !orders?.length || ship || realOrders.length === orders.length) return;
    apiFetch(`/api/platform-orders/ship?ids=${encodeURIComponent(ids.join(","))}&size=${size}`).then((r) => r.json())
      .then((j) => setShip({ html: j.html ?? null, sims: (j.sims ?? []) as ShipSimLabel[], booked: (j.booked ?? []) as string[] })).catch(() => setShip({ html: null, sims: [], booked: [] }));
  }, [kind, isDemo, orders, ids, ship, size, realOrders]);
  const pickSize = (s: LabelSize) => { setSize(s); safeSet(LABEL_SIZE_KEY, s); setShip(null); };
  const barcodes = useMemo(() => {
    const m: Record<string, string> = {};
    if (typeof document !== "undefined") {
      for (const o of orders ?? []) { const no = o.order_no ?? o.id; m[no] = barcodeSvg(no); }
      for (const s of ship?.sims ?? []) m[s.tracking] = barcodeSvg(s.tracking);
      // ใบตัวอย่าง: บาร์โค้ดเลขพัสดุสแกนได้จริง (2026-12-01)
      if (isDemo) (orders ?? []).forEach((o, i) => { const t = demoTrackingOf(o, i); m[t] = barcodeSvg(t); });
    }
    return m;
  }, [orders, ship, isDemo]);
  // ใบตัวอย่าง: หน้าตาตามร้าน (จำต่อเครื่อง) + QR เลขออเดอร์ (โหลดตัวสร้าง QR เฉพาะตอนใช้)
  const [demoStyle, setDemoStyle] = useState<DemoLabelStyle>(() => {
    const v = typeof window !== "undefined" ? safeGet(DEMO_STYLE_KEY) : null;
    return DEMO_LABEL_STYLES.some((s) => s.value === v) ? (v as DemoLabelStyle) : "shopee";
  });
  const [qrs, setQrs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (kind !== "label" || !isDemo || !orders?.length) return;
    let live = true;
    import("qrcode").then(async ({ default: QR }) => {
      const m: Record<string, string> = {};
      for (const o of orders) { const no = o.order_no ?? o.id; try { m[no] = await QR.toString(no, { type: "svg", margin: 0 }); } catch { /* สร้างไม่ได้ = เว้นว่าง */ } }
      if (live) setQrs(m);
    }).catch(() => { /* โหลดไม่ได้ = ใบไม่มี QR */ });
    return () => { live = false; };
  }, [kind, isDemo, orders]);
  const simpleHtml = useMemo(() => {
    if (!orders?.length) return "";
    if (kind === "pack") return packSlipsHtml(orders, { shop, barcodes });
    if (kind === "label" && isDemo) return demoLabelsHtml(orders, { shop: `${DEMO_LABEL_STYLES.find((s) => s.value === demoStyle)?.label ?? "Shopee"} · ร้านตัวอย่าง`, barcodes, qrs, style: demoStyle });
    if (kind === "label" && ship?.html) return ship.html;
    if (kind === "label" && ship?.sims.length) return shippingSimLabelsHtml(ship.sims, { sender: shop, barcodes });
    return "";
  }, [orders, kind, shop, barcodes, isDemo, ship, qrs, demoStyle]);
  const notBooked = kind === "label" && ship ? orders?.filter((o) => !ship.booked.includes(o.id) && !ship.sims.some((s) => s.orderNo === (o.order_no ?? o.id))) ?? [] : [];

  const tabs = (
    <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
      {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
        <button key={k} onClick={() => setKind(k)} className={`h-9 px-3 ${kind === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{KIND_LABEL[k]}</button>
      ))}
    </span>
  );
  const back = <button onClick={() => (window.history.length > 1 ? router.back() : router.push("/master/platform-orders"))} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />กลับ</button>;

  if (err) return <div className="min-h-screen bg-slate-100 p-6"><div className="mb-4">{back}</div><div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</div></div>;
  if (!orders) return <LoadingState />;
  if (kind === "pick") return <PickView orders={orders} shop={shop} header={<>{back}{tabs}</>} />;
  if (realOrders.length) {
    const others = orders.filter((o) => !realOrders.includes(o));
    return (
      <div className="min-h-screen bg-slate-100">
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:px-6">
          {back}{tabs}<span className="text-sm text-slate-600">{orders.length} ออเดอร์ · {shop}</span>
        </div>
        <RealLabelPanel orders={realOrders} />
        {others.length > 0 && (
          <p className="mx-auto max-w-3xl px-4 pb-6 text-sm text-slate-600">
            อีก {others.length} ออเดอร์เป็นช่องทางอื่น (ใบปะหน้าคนละแบบ) —{" "}
            <a className="text-blue-700 underline" href={`/print/platform-orders?kind=label&ids=${encodeURIComponent(others.map((o) => o.id).join(","))}`} target="_blank" rel="noopener noreferrer">พิมพ์แยก</a>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:px-6">
        {back}{tabs}
        <span className="text-sm text-slate-600">{orders.length} ออเดอร์ · {shop}</span>
        {kind === "label" && ship?.html && (
          <label className="inline-flex items-center gap-1.5 text-sm text-slate-600">ขนาด
            <select value={size} onChange={(e) => pickSize(labelSizeOf(e.target.value))} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm">
              {LABEL_SIZES.map((s) => <option key={s.code} value={s.code}>{s.label}{s.hint ? ` · ${s.hint}` : ""}</option>)}
            </select>
          </label>
        )}
        {kind === "label" && isDemo && (
          <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white text-sm" title="หน้าตาใบตัวอย่าง">
            {DEMO_LABEL_STYLES.map((s) => (
              <button key={s.value} onClick={() => { setDemoStyle(s.value); safeSet(DEMO_STYLE_KEY, s.value); }}
                className={`h-9 px-3 ${demoStyle === s.value ? "bg-sky-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{s.label}</button>
            ))}
          </span>
        )}
        <div className="flex-1" />
        {simpleHtml && <button onClick={() => printReportHtmlInNewWindow(simpleHtml)} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">พิมพ์ / บันทึก PDF</button>}
      </div>
      {kind === "label" && !isDemo && notBooked.length > 0 && (
        <div className="mx-auto mt-6 max-w-xl rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
          <p className="font-medium text-slate-900"><Icon value="i:printer" className="mr-1.5" />{notBooked.length} ออเดอร์ยังไม่มีใบปะหน้า</p>
          <p className="mt-2">ออเดอร์ช่องทางของเรา: กด <b>จัดส่ง</b> ในศูนย์ออเดอร์ก่อน (เทียบราคา → เรียกขนส่ง) แล้วกลับมาพิมพ์ · ออเดอร์ Shopee/Lazada: ใบปะหน้ามาจากแพลตฟอร์ม — ตอนนี้พิมพ์จาก Seller Centre ตามเดิม</p>
          <p className="mt-2 text-xs text-slate-500">{notBooked.slice(0, 8).map((o) => o.order_no ?? o.id).join(", ")}{notBooked.length > 8 ? ` และอีก ${notBooked.length - 8}` : ""}</p>
        </div>
      )}
      {kind === "label" && !isDemo && !simpleHtml ? null : (
        <>
          {kind === "label" && isDemo && (
            <p className="no-print mx-6 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <Icon value="i:info-circle" className="mr-1.5" />นี่คือใบตัวอย่าง (โหมดทดลอง) จัดวางเหมือนใบจริงไว้ให้ลองดู/ลองยิงบาร์โค้ด · ออเดอร์จริงจะพิมพ์ไฟล์ PDF ของ Shopee / TikTok / Lazada ตรง ๆ เหมือนกดใน Seller Centre
            </p>
          )}
          <p className="no-print px-6 pt-3 text-xs text-slate-500">ตอนพิมพ์ให้ตั้ง “ขนาดจริง (100%)”{kind === "label" ? ` · กระดาษ ${ship?.html ? LABEL_SIZES.find((s) => s.code === size)?.label ?? size : "สติกเกอร์ 100×150 มม. (4×6 นิ้ว)"}` : " · กระดาษ A4 ตัดครึ่ง"}</p>
          <div className="p-6"><PrintFrame html={simpleHtml} maxWidth={kind === "label" ? 420 : 860} /></div>
        </>
      )}
    </div>
  );
}

function PickView({ orders, shop, header }: { orders: PrintOrder[]; shop: string; header: ReactNode }) {
  const { can } = useAuth();
  const available = useMemo(() => pickColumns(), []);
  const defaults = useMemo(() => pickDefaults(), []);
  const print = useListPrintSettings({ reportKey: "platform-order-pick", family: "platform-order-pick", available, defaults });
  const s = print.settings;
  const [companies, setCompanies] = useState<Company[]>([]);
  useEffect(() => {
    apiFetch("/api/admin/companies").then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] }))
      .then((co: { data?: Company[] }) => setCompanies((co.data ?? []).map((c) => ({ id: c.id, name: c.name, logo_key: c.logo_key ?? null }))));
  }, []);
  const company = companies.find((c) => c.id === s.companyId) ?? null;
  const result = useMemo(() => buildPickPrint({
    orders, settings: s, shop, company, origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }), [orders, s, shop, company]);
  const html = result.html;
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const frameWidth = s.orientation === "landscape" ? 1180 : 840;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        {header}
        <span className="min-w-0 truncate text-sm text-slate-600">{orders.length} ออเดอร์ · {result.lines} รายการ · {result.pieces} ชิ้น</span>
        <div className="flex-1" />
        <button onClick={doPrint} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={html} state={print} maxWidth={frameWidth} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label="ตั้งค่าหน้าพิมพ์">
          <ListPrintPanel state={print} available={available} sorts={PICK_SORTS} groups={PICK_GROUPS} builtinPresets={PICK_PRESETS} companies={companies}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={PICK_TITLE} canSaveTeam={can("admin.users")} signatureHint="ผู้หยิบ / ผู้ตรวจ" />
        </aside>
      </div>
    </div>
  );
}

export default function PlatformOrdersPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
