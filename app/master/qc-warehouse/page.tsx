"use client";

/**
 * โกดัง QC — เฟส 1+2 (ข้อมูลจริง)
 * เฟส 1: คิวรอ QC (mo_work_orders) · รับเข้า/ย้าย/ส่งออก/เสีย/ซ่อม/คืนคิว · จัดการชั้น/สาเหตุ (API + audit + qc.*)
 * เฟส 2: 3 มุมมอง (บอร์ด/ตาราง/คิวงาน) · รูปสินค้าบนการ์ด · ปุ่มย้ายชั้นบนการ์ด · overflow เกิน 20 ใบ → "+เพิ่มเติม"
 * (สีแบรนด์จริง + งานลูกค้า + badge งานเหมา + ประวัติของเสียจริง = เฟส 3-4)
 */
import { LoadingState } from "@/components/state-views";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { ERPModal } from "@/components/modal";
import { ParentIssuesPanel } from "@/components/parent-issues-panel";
import { useToast } from "@/components/toast";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { SkuPicker } from "@/components/pickers";
import type { SkuPickerValue } from "@/components/pickers";
import { apiFetch } from "@/lib/api";
import { useViewPref } from "@/lib/use-view-pref";
import { BoardLineSettings } from "@/components/board-line-settings";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { PresaleCheckBanner } from "@/components/online-receive/presale-banner";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { tr } from "@/lib/lang";
import { QcDashboard, type QcKpi } from "./dashboard";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useUserPref } from "@/lib/use-user-pref";
import { SectionJumpNav, useSectionSpy, type JumpSection } from "@/components/section-jump-nav";
import dynamic from "next/dynamic";
import Link from "next/link";

// ป๊อปเลือกชั้นวางจากผัง 3D (ของกลาง) — โหลดตอนกดเท่านั้น
const QcMonthlySummary = dynamic(() => import("./summary"), { ssr: false });
const OrlBotSettings = dynamic(() => import("@/components/online-receive/bot-settings").then((m) => m.OrlBotSettings), { ssr: false });
const WarehouseBinPickerModal = dynamic(() => import("@/components/warehouse-bin-picker").then((m) => m.WarehouseBinPickerModal), { ssr: false });
import { SearchableSelect } from "@/components/searchable-select";
import type { QcShelf, QcItem, QcReason, QcSource, QcQueueCard, QcDeskCard } from "@/app/api/qc-warehouse/route";
import type { DefectLog } from "@/app/api/qc-warehouse/defect-history/route";
import { QC_WAREHOUSES as WAREHOUSES } from "@/lib/qc-ship";   // ปลายทางส่งออก (ของกลาง — ป๊อปอัปเดตงานใช้ร่วม)

// "ผลิต" สำหรับของจากการผลิต · โค้ดเดิม (stock/purchase…) แปลไทย · ที่เหลือ = ชื่อที่ตั้งเอง
const sourceLabel = (s?: string | null) => !s || s === "production" ? tr("ผลิต", "Production") : s === "stock" ? tr("สต็อกเดิม", "Old stock") : s === "purchase" ? tr("ซื้อมา", "Purchased") : s === "return" ? tr("รับคืน", "Returned") : s === "other" ? tr("อื่นๆ", "Other") : s;

const PALETTE = ["#60a5fa", "#34d399", "#f472b6", "#fb923c", "#a78bfa", "#22d3ee", "#facc15"];
const SHELF_CAP = 20;   // โชว์ไม่เกิน 20 ใบต่อชั้น ที่เหลือกด "+เพิ่มเติม"
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");
const num = (v: number | string) => Math.max(0, Math.floor(Number(v) || 0));
const prodColor = (sku: string | null) => { let h = 0; for (const c of sku ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
// สีการ์ด = สีแบรนด์จริงถ้ามี, ไม่งั้นสีสุ่มตามรหัส
const cardColor = (brand?: string | null, sku?: string | null) => brand || prodColor(sku ?? null);
const dueText = (d: string | null) => d ? new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : null;
// วันรับเข้า (ช่างส่งงานล่าสุด) → ข้อความสั้น + ป้าย "ค้างกี่วัน" (7 วัน=ส้ม · 14 วัน=แดง)
const recvText = (d?: string | null) => (d ? dueText(String(d).slice(0, 10)) : null);
const daysSince = (d?: string | null) => {
  if (!d) return null;
  const t = new Date(String(d).slice(0, 10) + "T00:00:00").getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
};
const waitBadge = (d?: string | null) => {
  const n = daysSince(d);
  if (n === null) return null;
  return { n, t: n === 0 ? tr("วันนี้", "Today") : tr(`ค้าง ${n} วัน`, `${n}d waiting`),
    c: n >= 14 ? "bg-rose-100 text-rose-700" : n >= 7 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500" };
};
const imgUrl = (k?: string | null) => k ? `/api/r2-image?key=${encodeURIComponent(k)}` : null;
const daysLeft = (d: string | null): number | null => { if (!d) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.floor((new Date(d + "T00:00:00").getTime() - t.getTime()) / 86400000); };
function dueBadge(d: string | null): { t: string; c: string; i?: string } | null {
  const n = daysLeft(d); if (n == null) return null;
  if (n < 0) return { t: tr(`เลย ${-n} วัน`, `${-n}d overdue`), c: "bg-rose-100 text-rose-700", i: "alarm" };
  if (n <= 3) return { t: tr(`ด่วน · ${n} วัน`, `Urgent · ${n}d`), c: "bg-rose-100 text-rose-700", i: "status-red" };
  if (n <= 7) return { t: tr(`${n} วัน`, `${n}d`), c: "bg-amber-100 text-amber-700", i: "status-orange" };
  return { t: tr(`${n} วัน`, `${n}d`), c: "bg-slate-100 text-slate-500" };
}
function statusBadge(s: string): { t: string; c: string } {
  if (s === "defect") return { t: tr("ของเสีย", "Defect"), c: "bg-rose-100 text-rose-700" };
  if (s === "repairing") return { t: tr("กำลังซ่อม", "Repairing"), c: "bg-amber-100 text-amber-700" };
  return { t: tr("ของดี", "Good"), c: "bg-emerald-100 text-emerald-700" };
}

type ShelfWithItems = QcShelf & { items: QcItem[] };
type BadRow = { id: string; reasonId: string; qty: number };
const rid = () => Math.random().toString(36).slice(2, 9);

function Thumb({ k, color, size = 44 }: { k?: string | null; color: string; size?: number }) {
  const u = imgUrl(k);
  return u
    ? <img src={u} alt="" className="rounded-md object-cover border border-slate-200 shrink-0" style={{ width: size, height: size }} />
    : <div className="rounded-md shrink-0 border border-slate-200 flex items-center justify-center text-white text-[9px] font-medium" style={{ width: size, height: size, background: color }}>{tr("รูป", "Img")}</div>;
}

export default function QcWarehousePage() {
  const canView = usePermission("qc.view");
  const toast = useToast();
  const t = useT();
  // ปุ่มลบถาวรในป๊อปรายละเอียด — เฉพาะแอดมิน (API ก็ล็อก admin.users อีกชั้น)
  const { user } = useAuth();
  const canAdminUsers = usePermission("admin.users");
  const isAdmin = user?.role === "admin" || canAdminUsers;
  const [delItemBusy, setDelItemBusy] = useState(false);
  // การส่งงานของใบนี้ที่ "ยังไม่ลงวันที่/ค่าแรง" (โผล่ในป๊อปรายละเอียดของงานรอ QC ให้เติมได้เลย)
  const [pendSub, setPendSub] = useState<{ id: string; qty: number; submitted_at: string } | null>(null);
  const [pendDate, setPendDate] = useState("");
  const [pendRate, setPendRate] = useState("");
  const [pendBusy, setPendBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mainTab, setMainTab] = useUserPref<"dash" | "summary">("qc_main_tab", "dash", (v) => (v === "dash" || v === "summary" ? v : null));
  const [shelves, setShelves] = useState<ShelfWithItems[]>([]);
  const [queue, setQueue] = useState<QcQueueCard[]>([]);
  const [reasons, setReasons] = useState<QcReason[]>([]);
  const [sources, setSources] = useState<QcSource[]>([]);
  const [sourceMgr, setSourceMgr] = useState(false);
  const [newSource, setNewSource] = useState("");
  // มุมมอง + จำค่าเริ่มต้นต่อผู้ใช้ ()
  const { view, setView } = useViewPref("qc_warehouse_view", ["board", "table", "queue", "shop"] as const, "board");
  useEffect(() => { setView("table"); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- เปิดหน้า = ตารางเสมอ (เจ้าของขอ 2026-12-19)
  const [tableSearch, setTableSearch] = useState("");
  // ตัวกรองมุมมอง "ช้อป"
  const [shopSearch, setShopSearch] = useState("");
  const [shopStatus, setShopStatus] = useState<"all" | "good" | "defect" | "repairing">("all");
  const [shopShelf, setShopShelf] = useState<string>("__all__");
  const [shopSort, setShopSort] = useState<"qty" | "sku" | "shelf">("qty");
  const [shopGroup, setShopGroup] = useState<"none" | "shelf" | "status" | "brand">("shelf");
  const [shopTab, setShopTab] = useState<"flow" | "shelf">("flow");   // แท็บย่อยในช้อป: รับ-ส่งงาน / ของในชั้น
  const [lineSettingsOpen, setLineSettingsOpen] = useState(false);   // ป๊อปตั้งค่าแจ้งเตือน LINE
  const [lineMenuOpen, setLineMenuOpen] = useState(false);           // เมนู "LINE ▾" บนหัว (แจ้งเตือน + กฎบอทรับของ · เจ้าของเลือก 2026-12-20)
  const [botRulesOpen, setBotRulesOpen] = useState(false);
  const lineMenuRef = useRef<HTMLSpanElement>(null);
  // จุดแดงบนปุ่ม "เครื่องมือ" เมื่อบอทรับของผ่านไลน์ยังไม่ผูกกลุ่ม (null = ยังไม่รู้ → ไม่โชว์จุด)
  const [botLinked, setBotLinked] = useState<boolean | null>(null);
  const loadBotLinked = useCallback(async () => {
    try { const r = await apiFetch("/api/online-stock/receive?bot_status=1"); const j = await r.json(); if (r.ok && !j.error) setBotLinked(!!j.connected); } catch { /* ไม่รู้สถานะ = ไม่โชว์จุด */ }
  }, []);
  useEffect(() => { void loadBotLinked(); }, [loadBotLinked]);
  const [isMax, setIsMax] = useState(false);   // เต็มจอ — คลุมทับเมนูซ้าย/บน
  const [atDesks, setAtDesks] = useState<QcDeskCard[]>([]);   // งานที่จ่ายไปที่โต๊ะ (ยังทำอยู่) — โชว์ในมุมมองช้อป
  // จัดกลุ่มการ์ด "จ่ายไปที่โต๊ะ" ตามโต๊ะ (ค่าเริ่มต้น = จัดกลุ่ม · จำค่าไว้ที่เครื่อง)
  const [deskGroup, setDeskGroup] = useState(true);
  useEffect(() => { try { const v = localStorage.getItem("qc:deskGroup"); if (v != null) setDeskGroup(v === "1"); } catch { /* ignore */ } }, []);
  const toggleDeskGroup = () => setDeskGroup((g) => { const n = !g; try { localStorage.setItem("qc:deskGroup", n ? "1" : "0"); } catch { /* ignore */ } return n; });
  const [histOpen, setHistOpen] = useState(false);
  const [histSearch, setHistSearch] = useState("");
  const [histRows, setHistRows] = useState<DefectLog[]>([]);
  const [skuHist, setSkuHist] = useState<DefectLog[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/qc-warehouse"); const j = await res.json();
      if (j.error) throw new Error(j.error);
      const items = (j.items ?? []) as QcItem[];
      setShelves(((j.shelves ?? []) as QcShelf[]).map((s) => ({ ...s, items: items.filter((i) => i.shelf_id === s.id) })));
      setQueue((j.queue ?? []) as QcQueueCard[]);
      setReasons((j.reasons ?? []) as QcReason[]);
      setSources((j.sources ?? []) as QcSource[]);
      setAtDesks((j.atDesks ?? []) as QcDeskCard[]);
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("โหลดไม่สำเร็จ", "Failed to load")); }
    finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  // จำสถานะเต็มจอ/ซ่อนเมนู ต่อผู้ใช้ (กดครั้งเดียว = ซ่อนตลอดครั้งหน้า)
  useEffect(() => { try { if (localStorage.getItem("qc-fullscreen") === "1") setIsMax(true); } catch { /* ignore */ } }, []);
  const toggleMax = () => setIsMax((m) => { const n = !m; try { localStorage.setItem("qc-fullscreen", n ? "1" : "0"); } catch { /* ignore */ } return n; });

  const defectShelf = useMemo(() => shelves.find((s) => s.kind === "defect") ?? null, [shelves]);
  const storeShelves = useMemo(() => shelves.filter((s) => s.kind === "store"), [shelves]);
  const reasonName = useCallback((id: string) => reasons.find((r) => r.id === id)?.name ?? "ไม่ระบุ", [reasons]);
  const allItems = useMemo(() => shelves.flatMap((s) => s.items.map((i) => ({ ...i, shelfName: s.name, shelfKind: s.kind }))), [shelves]);
  // แถบปุ่มลัดติดบน (เจ้าของเลือก 2026-12-20: ไอคอนใหญ่ดุ๊กดิ๊ก + จำส่วนล่าสุด + ตัวเลขบนปุ่ม + ลิงก์ #ส่วน)
  const jumpIds = ["qc-sec-cal", "qc-sec-kpi", "qc-sec-zone", "qc-sec-flow", "qc-sec-tv"];   // ตัวเลข + ตาราง = ปุ่มเดียว (เจ้าของขอ 2026-12-20)
  const jumpSpy = useSectionSpy(jumpIds, 150, { rememberKey: "qc-dashboard", ready: !loading && mainTab === "dash", hash: true });
  const defectCount = allItems.filter((i) => i.status === "defect").length;
  const loadHist = useCallback(async (search: string) => {
    try { const r = await apiFetch(`/api/qc-warehouse/defect-history?search=${encodeURIComponent(search)}`); const j = await r.json(); setHistRows(j.data ?? []); } catch { /* ignore */ }
  }, []);
  const tsText = (s: string) => { try { return new Date(s).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }); } catch { return s; } };
  // เรียงคิว: ตามกำหนดส่ง (งานด่วนก่อน) หรือ ตามวันรับเข้า (ค้างนานสุดก่อน)
  const [queueSort, setQueueSort] = useState<"due" | "recv">("due");
  const sortedQueue = useMemo(() => [...queue].sort((a, b) => (queueSort === "recv"
    ? String(a.received_at ?? "9999").localeCompare(String(b.received_at ?? "9999"))
    : (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))), [queue, queueSort]);
  const sortSelect = (
    <select value={queueSort} onChange={(e) => setQueueSort(e.target.value as "due" | "recv")} title={t("เรียงคิวงาน", "Sort queue")}
      className="h-7 px-1.5 text-[11px] border border-slate-200 rounded-lg bg-white text-slate-600">
      <option value="due">{t("เรียงตามกำหนดส่ง", "Sort by due date")}</option>
      <option value="recv">{t("เรียงตามวันรับเข้า (ค้างนานก่อน)", "Sort by received date (oldest first)")}</option>
    </select>
  );

  const act = useCallback(async (path: string, body: Record<string, unknown>): Promise<boolean> => {
    try { const res = await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const j = await res.json(); if (j.error) throw new Error(j.error); await load(); return true; }
    catch (e) { toast.error(e instanceof Error ? e.message : tr("ทำรายการไม่สำเร็จ", "Action failed")); return false; }
  }, [load, toast]);
  const reqJson = useCallback(async (path: string, method: string, body?: Record<string, unknown>): Promise<boolean> => {
    try { const res = await apiFetch(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); const j = await res.json(); if (j.error) throw new Error(j.error); await load(); return true; }
    catch (e) { toast.error(e instanceof Error ? e.message : tr("ไม่สำเร็จ", "Failed")); return false; }
  }, [load, toast]);

  // ── ตะกร้าส่งออก (มุมมองช้อป → แท็บของในชั้น) — เลือกของดีหลายชิ้น → ส่งออกทีเดียว ──
  const [shipCartMode, setShipCartMode] = useState(false);          // โหมดใส่ตะกร้า (กดการ์ด = ใส่ตะกร้า)
  const [shipCart, setShipCart] = useState<Set<string>>(new Set()); // item.id ของดีที่เลือกส่งออก
  const [shipCartDest, setShipCartDest] = useState<"sell" | "sales_wh">("sales_wh");   // ปลายทาง
  const [shipCartWh, setShipCartWh] = useState(WAREHOUSES[0]);
  const [shipCartSaving, setShipCartSaving] = useState(false);
  const toggleShipCart = (id: string) => setShipCart((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const submitShipCart = async () => {
    const ids = [...shipCart]; if (ids.length === 0) return;
    setShipCartSaving(true);
    let ok = 0; const fails: string[] = [];
    for (const id of ids) {
      try {
        const res = await apiFetch("/api/qc-warehouse/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ship", item_id: id, mode: shipCartDest, wh: shipCartDest === "sales_wh" ? shipCartWh : null }) });
        const j = await res.json(); if (j.error) throw new Error(j.error); ok++;
      } catch { fails.push(id); }
    }
    setShipCartSaving(false); setShipCart(new Set());
    if (ok > 0) toast.success(t(`ส่งออกแล้ว ${ok} ชิ้น${fails.length ? ` · พลาด ${fails.length}` : ""}`, `Shipped ${ok} pcs${fails.length ? ` · ${fails.length} failed` : ""}`)); else toast.error(t("ส่งออกไม่สำเร็จ", "Ship failed"));
    await load();
  };

  // ── ส่งงาน (จ่ายไปที่โต๊ะ → งานรอ QC) — ป๊อปใส่จำนวน+ค่าแรง · ส่งเดี่ยว/ใส่ตะกร้า ──
  const [sendModal, setSendModal] = useState<QcDeskCard | null>(null);
  const [sendQty, setSendQty] = useState("");
  // ค่าแรงในป๊อปนี้ = "ต่อใบ (ต่อชิ้น)" — ระบบคูณจำนวนที่ส่งให้เอง แล้วค่อยบันทึกเป็นยอดรวม
  //    (เดิมให้กรอกยอดรวมเอง ซึ่งคนหน้างานคิดเป็นต่อใบมากกว่า)
  const [sendRate, setSendRate] = useState("");
  const [sendSaveBom, setSendSaveBom] = useState(false);   // บันทึกค่าแรง/ชิ้น กลับเข้า BOM (ราคากลาง)
  // ส่งงานไว้ก่อน ยังไม่ลงวันที่/ค่าแรง → ไปโผล่ในรายงาน "ยังไม่ครบ" ให้ตามมาเติมทีหลัง
  const [sendPending, setSendPending] = useState(false);
  // วันที่ส่งงาน — ค่าเริ่มต้น "วันนี้" ตามเวลาเครื่อง (เวลาไทย)
  // เดิมปล่อยให้ฐานข้อมูลใส่ CURRENT_DATE ซึ่งเป็นเวลา UTC → ส่งงานหลังเที่ยงคืน–ตี 7 จะถูกบันทึกเป็น "เมื่อวาน"
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const [sendDate, setSendDate] = useState(todayStr);
  const [sendCart, setSendCart] = useState<Record<string, { qty: number; rate: number; saveBom: boolean; date: string; pending?: boolean }>>({});
  const [sendSaving, setSendSaving] = useState(false);
  const openSend = (w: QcDeskCard) => { const remain = Math.max(0, w.qty - w.received_qty); setSendModal(w); setSendQty(String(remain)); setSendRate(w.rate > 0 ? String(w.rate) : ""); setSendSaveBom(w.rate <= 0); setSendDate(todayStr()); setSendPending(false); };
  // บันทึกค่าแรง/ชิ้น กลับเข้า BOM (ราคากลาง — ไม่ระบุช่าง) ผ่านของกลาง /api/bom/labor-rates (หา BOM จาก product_sku ให้เอง)
  const saveBomRate = async (sku: string | null, perUnit: number) => {
    if (!sku || !(perUnit > 0)) return;
    try { await apiFetch("/api/bom/labor-rates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ product_sku: sku, rate: perUnit }) }); } catch { /* ignore */ }
  };
  const postSubmission = async (woId: string, qty: number, wage: number | null, date?: string, pending?: boolean): Promise<string | null> => {
    try { const res = await apiFetch("/api/mo/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wo_id: woId, qty, wage, submitted_at: pending ? undefined : (date || undefined), info_pending: pending === true }) }); const j = await res.json(); return (j.error as string) ?? null; }
    catch (e) { return e instanceof Error ? e.message : t("ส่งงานไม่สำเร็จ", "Submit failed"); }
  };
  const submitSendNow = async () => {
    if (!sendModal) return; const qty = num(sendQty); const rate = Number(sendRate) || 0;
    const wage = Math.round(rate * qty * 100) / 100;   // ยอดรวม = ค่าแรงต่อใบ × จำนวนที่ส่ง
    if (qty <= 0) { toast.error(t("จำนวนต้องมากกว่า 0", "Quantity must be more than 0")); return; }
    setSendSaving(true);
    const err = await postSubmission(sendModal.id, qty, sendPending ? null : wage, sendDate, sendPending);
    if (!err && !sendPending && sendSaveBom && rate > 0) await saveBomRate(sendModal.sku, rate);
    setSendSaving(false);
    if (err) { toast.error(err); return; }
    toast.success(sendPending
      ? t(`ส่งงานแล้ว ${fmt(qty)} ใบ (ยังไม่ลงวันที่/ค่าแรง — ดูที่ตารางส่งงาน แท็บ “ยังไม่ครบ”)`, `Submitted ${fmt(qty)} pcs (no date/wage yet — see Submissions table, “Incomplete” tab)`)
      : t(`ส่งงานแล้ว ${fmt(qty)} ใบ · ค่าแรงรวม ฿${fmt(wage)} → เข้างานรอ QC${sendSaveBom && rate > 0 ? " · บันทึกค่าแรงเข้า BOM" : ""}`, `Submitted ${fmt(qty)} pcs · total wage ฿${fmt(wage)} → awaiting QC${sendSaveBom && rate > 0 ? " · wage saved to BOM" : ""}`)); setSendModal(null); await load();
  };
  const addSendCart = () => {
    if (!sendModal) return; const qty = num(sendQty); const rate = Number(sendRate) || 0;
    if (qty <= 0) { toast.error(t("จำนวนต้องมากกว่า 0", "Quantity must be more than 0")); return; }
    setSendCart((c) => ({ ...c, [sendModal.id]: { qty, rate, saveBom: sendSaveBom, date: sendDate, pending: sendPending } })); setSendModal(null);
  };
  const removeSendCart = (woId: string) => setSendCart((c) => { const n = { ...c }; delete n[woId]; return n; });
  const submitSendCart = async () => {
    const ids = Object.keys(sendCart); if (ids.length === 0) return;
    setSendSaving(true); let ok = 0; const fails: string[] = [];
    for (const id of ids) {
      const d = sendCart[id];
      const err = await postSubmission(id, d.qty, d.pending ? null : Math.round(d.rate * d.qty * 100) / 100, d.date, d.pending);
      if (!err) { ok++; if (!d.pending && d.saveBom && d.rate > 0) { const w = atDesks.find((x) => x.id === id); await saveBomRate(w?.sku ?? null, d.rate); } }
      else fails.push(id);
    }
    setSendSaving(false); setSendCart({});
    if (ok > 0) toast.success(t(`ส่งงานแล้ว ${ok} รายการ${fails.length ? ` · พลาด ${fails.length}` : ""}`, `Submitted ${ok} items${fails.length ? ` · ${fails.length} failed` : ""}`)); else toast.error(t("ส่งงานไม่สำเร็จ", "Submit failed"));
    await load();
  };

  // drag/drop
  const [dragWo, setDragWo] = useState<string | null>(null);
  const [dragItem, setDragItem] = useState<{ shelfId: string; itemId: string } | null>(null);
  const [overShelf, setOverShelf] = useState<string | null>(null);

  // popups
  const [recv, setRecv] = useState<{ card: QcQueueCard; shelf: ShelfWithItems } | null>(null);
  const [recvGood, setRecvGood] = useState(0);
  const [recvBad, setRecvBad] = useState<BadRow[]>([]);
  const [reasonMgr, setReasonMgr] = useState(false);
  const [newReason, setNewReason] = useState("");
  const [ship, setShip] = useState<QcItem | null>(null);
  const [shipMode, setShipMode] = useState<"sell" | "sales_wh">("sales_wh");
  const [shipWh, setShipWh] = useState(WAREHOUSES[0]);
  const [toDefect, setToDefect] = useState<QcItem | null>(null);
  const [tdQty, setTdQty] = useState(0);
  const [tdReason, setTdReason] = useState("");
  const [repair, setRepair] = useState<QcItem | null>(null);
  const [repairBy, setRepairBy] = useState("");
  // ช่าง/แผนก สำหรับเลือกช่างที่ซ่อม (default = คนที่ส่งมา)
  const [craftsmen, setCraftsmen] = useState<{ id: string; name: string; code: string | null; department_id?: string | null }[]>([]);
  const [repairDepts, setRepairDepts] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { void (async () => {
    try { const r = await apiFetch("/api/mo/assignees"); const j = await r.json(); setCraftsmen(j.craftsmen ?? []); } catch { /* ignore */ }
    try { const r = await apiFetch("/api/mo/departments"); const j = await r.json(); setRepairDepts(((j.data ?? []) as { id: string; name: string }[]).map((d) => ({ id: d.id, name: d.name }))); } catch { /* ignore */ }
  })(); }, []);
  const [fromRepair, setFromRepair] = useState<QcItem | null>(null);
  const [frGood, setFrGood] = useState(0);
  const [frScrap, setFrScrap] = useState(0);
  const [frShelf, setFrShelf] = useState("");
  const [detail, setDetail] = useState<{ kind: "queue"; card: QcQueueCard } | { kind: "item"; shelf: ShelfWithItems; item: QcItem } | null>(null);
  const [movePick, setMovePick] = useState<QcItem | null>(null);          // ปุ่มย้ายชั้นบนการ์ด
  const [returnWo, setReturnWo] = useState<QcQueueCard | null>(null);     // คืนงานกลับให้ช่าง (รับผิด / ต้องแก้ใหม่)
  const [overflowShelf, setOverflowShelf] = useState<ShelfWithItems | null>(null);  // ดูของเกิน 20
  const [shelfModal, setShelfModal] = useState<{ mode: "add" } | { mode: "edit"; shelf: ShelfWithItems } | null>(null);
  const [shelfName, setShelfName] = useState("");
  const [shelfKind, setShelfKind] = useState<"store" | "defect">("store");
  // ผูกชั้นวางในผัง 3D + ความจุ (แดชบอร์ด 2026-12-19)
  const [shelfHolder, setShelfHolder] = useState<string | null>(null);
  const [shelfHolderLabel, setShelfHolderLabel] = useState<string>("");
  const [shelfCap, setShelfCap] = useState("");
  const [holderPick, setHolderPick] = useState(false);
  // การ์ดตัวเลขบนแดชบอร์ด (กดแล้วสลับมุมมอง/ตัวกรองด้านล่าง)
  const [kpi, setKpi] = useState<QcKpi>("all");
  const [delShelf, setDelShelf] = useState<ShelfWithItems | null>(null);
  // ใส่ของเข้าชั้นเอง (ยอดยกมา/ไม่ได้มาจากผลิต)
  const [addOpen, setAddOpen] = useState(false);
  const [addShelfId, setAddShelfId] = useState("");
  const [addPickShelf, setAddPickShelf] = useState(false);   // true = เปิดจากปุ่มกลาง (เลือกชั้นในป๊อปอัป)
  const [addMode, setAddMode] = useState<"single" | "bulk">("single");
  const [addSku, setAddSku] = useState<SkuPickerValue | null>(null);
  const [addQty, setAddQty] = useState(1);
  const [addSource, setAddSource] = useState("stock");
  const [addBulk, setAddBulk] = useState("");

  // ดึงประวัติของเสียของ SKU ที่กำลังเปิดดูรายละเอียด
  useEffect(() => {
    const sku = detail ? (detail.kind === "queue" ? detail.card.sku : detail.item.sku) : null;
    if (!sku) { setSkuHist([]); return; }
    let cancel = false;
    apiFetch(`/api/qc-warehouse/defect-history?sku=${encodeURIComponent(sku)}`).then((r) => r.json()).then((j) => { if (!cancel) setSkuHist(j.data ?? []); }).catch(() => {});
    return () => { cancel = true; };
  }, [detail]);

  const openReceive = (card: QcQueueCard, shelf: ShelfWithItems) => { setRecv({ card, shelf }); setRecvGood(card.remaining); setRecvBad([]); };
  const recvBadTotal = useMemo(() => recvBad.reduce((s, r) => s + num(r.qty), 0), [recvBad]);
  const submitReceive = async () => {
    if (!recv) return;
    const badRows = recvBad.filter((r) => num(r.qty) > 0);
    if (badRows.some((r) => !r.reasonId)) { toast.error(t("เลือกสาเหตุของเสียให้ครบ", "Pick a reason for every defect")); return; }
    if (await act("/api/qc-warehouse/items", { action: "receive", wo_id: recv.card.wo_id, shelf_id: recv.shelf.id, good: num(recvGood), bad: badRows.map((r) => ({ reason: reasonName(r.reasonId), qty: num(r.qty) })) })) { toast.success(t("รับเข้าแล้ว", "Received")); setRecv(null); }
  };
  const onDropShelf = async (shelf: ShelfWithItems) => {
    setOverShelf(null);
    if (dragItem) { const di = dragItem; setDragItem(null); if (shelf.kind === "defect") { toast.error(t("ย้ายเข้าชั้นของเสียโดยตรงไม่ได้", "Can not move straight onto the defect shelf")); return; } if (di.shelfId !== shelf.id) await act("/api/qc-warehouse/items", { action: "move", item_id: di.itemId, shelf_id: shelf.id }); return; }
    const card = queue.find((c) => c.wo_id === dragWo); setDragWo(null);
    if (!card) return;
    if (shelf.kind === "defect") { toast.error(t("ลากเข้าชั้นเก็บปกติก่อน", "Drop onto a normal shelf first")); return; }
    openReceive(card, shelf);
  };
  const moveItem = async (item: QcItem, shelfId: string) => { if (await act("/api/qc-warehouse/items", { action: "move", item_id: item.id, shelf_id: shelfId })) toast.success(t("ย้ายชั้นแล้ว", "Moved")); };
  const submitShip = async () => { if (!ship) return; if (await act("/api/qc-warehouse/items", { action: "ship", item_id: ship.id, mode: shipMode, wh: shipMode === "sales_wh" ? shipWh : null })) { toast.success(t("ส่งออกแล้ว", "Shipped")); setShip(null); } };
  const openToDefect = (item: QcItem) => { if (!defectShelf) { toast.error(t("ยังไม่มีชั้นของเสีย", "No defect shelf yet")); return; } setToDefect(item); setTdQty(item.qty); setTdReason(reasons[0]?.id ?? ""); };
  const submitToDefect = async () => { if (!toDefect) return; if (await act("/api/qc-warehouse/items", { action: "to_defect", item_id: toDefect.id, qty: num(tdQty), reason: reasonName(tdReason) })) { toast.success(t("ย้ายไปของเสียแล้ว", "Moved to defects")); setToDefect(null); } };
  const openRepair = (item: QcItem) => { setRepair(item); setRepairBy(item.repair_by || item.worker || ""); };
  const submitRepair = async () => { if (!repair) return; if (await act("/api/qc-warehouse/items", { action: "repair_send", item_id: repair.id, repair_by: repairBy })) { toast.success(t("ส่งซ่อมแล้ว", "Sent to repair")); setRepair(null); } };
  const cancelRepair = (item: QcItem) => act("/api/qc-warehouse/items", { action: "repair_cancel", item_id: item.id });
  const openFromRepair = (item: QcItem) => { setFromRepair(item); setFrGood(item.qty); setFrScrap(0); setFrShelf(storeShelves[0]?.id ?? ""); };
  const submitFromRepair = async () => { if (!fromRepair) return; if (await act("/api/qc-warehouse/items", { action: "repair_receive", item_id: fromRepair.id, good: num(frGood), scrap: num(frScrap), shelf_id: frShelf })) { toast.success(t("รับจากซ่อมแล้ว", "Received from repair")); setFromRepair(null); } };
  const returnQueue = async (item: QcItem) => { if (await act("/api/qc-warehouse/items", { action: "return_queue", item_id: item.id })) { toast.success(t("ย้ายกลับงานรอ QC แล้ว", "Moved back to Awaiting QC")); setDetail(null); } };
  // คืนงานรอ QC กลับไปให้ช่างแก้/ทำใหม่ — ลดยอดรับคืน + เปิดใบกลับบนบอร์ด + ดึงค่าแรงรอบนั้นกลับ + แจ้งช่าง
  const submitReturnWorker = async () => { if (!returnWo) return; if (await act("/api/qc-warehouse/items", { action: "return_worker", wo_id: returnWo.wo_id })) { toast.success(t("คืนงานกลับให้ช่างแล้ว", "Returned to worker")); setReturnWo(null); setDetail(null); } };

  /** แก้ของที่ใส่เข้าชั้นเอง (ลงจำนวน/รหัสผิด) — ของจากใบจ่ายงานแก้ไม่ได้ ต้องย้ายกลับงานรอ QC */
  const [editItem, setEditItem] = useState<{ id: string; qty: string; sku: string; source: string } | null>(null);
  const [editItemBusy, setEditItemBusy] = useState(false);
  const saveEditItem = async () => {
    if (!editItem) return;
    setEditItemBusy(true);
    try {
      if (await act("/api/qc-warehouse/items", { action: "update_item", item_id: editItem.id, qty: num(editItem.qty), sku: editItem.sku.trim(), source: editItem.source })) {
        toast.success(t("แก้รายการแล้ว", "Item updated")); setEditItem(null); setDetail(null);
      }
    } finally { setEditItemBusy(false); }
  };

  /** ลบรายการใน QC ทิ้งถาวร (แอดมินเท่านั้น) — ใช้กับของทดสอบ/ลงผิด */
  const deleteQcItem = async (item: QcItem) => {
    if (!isAdmin) return;
    if (!window.confirm(t(`ลบ "${item.sku_name ?? item.sku ?? "รายการนี้"}" (${fmt(Number(item.qty))} ชิ้น) ออกจากโกดัง QC ถาวร?\n\nลบแล้วเอาคืนไม่ได้ · ยอด "ดึงเข้า QC" ของใบจ่ายงานจะถูกคืนให้`, `Permanently delete "${item.sku_name ?? item.sku ?? "this item"}" (${fmt(Number(item.qty))} pcs) from the QC warehouse?\n\nThis can not be undone · the "pulled into QC" count on the work order will be given back`))) return;
    setDelItemBusy(true);
    try {
      if (await act("/api/qc-warehouse/items", { action: "delete_item", item_id: item.id })) { toast.success(t("ลบรายการแล้ว", "Item deleted")); setDetail(null); }
    } finally { setDelItemBusy(false); }
  };

  // เปิดป๊อปรายละเอียด "งานรอ QC" → เช็กว่ามีการส่งงานที่ยังไม่ลงวันที่/ค่าแรงไหม
  useEffect(() => {
    if (!detail || detail.kind !== "queue" || !detail.card.wo_id) { setPendSub(null); return; }
    let cancel = false;
    void (async () => {
      try {
        const j = await apiFetch(`/api/mo/submissions?pending=1&wo_id=${encodeURIComponent(detail.card.wo_id)}`).then((r) => r.json());
        const rows = (j.data ?? []) as { id: string; wo_id: string | null; qty: number; submitted_at: string }[];
        const hit = rows.find((r) => r.wo_id === detail.card.wo_id) ?? null;
        if (!cancel) {
          setPendSub(hit ? { id: hit.id, qty: Number(hit.qty) || 0, submitted_at: hit.submitted_at } : null);
          setPendDate(todayStr()); setPendRate("");
        }
      } catch { if (!cancel) setPendSub(null); }
    })();
    return () => { cancel = true; };
  }, [detail]);

  const savePendSub = async () => {
    if (!pendSub) return;
    const rate = Number(pendRate) || 0;
    if (!(rate > 0)) { toast.error(t("ใส่ค่าแรงต่อใบก่อน", "Enter the wage per piece first")); return; }
    setPendBusy(true);
    try {
      const wage = Math.round(rate * pendSub.qty * 100) / 100;
      const r = await apiFetch("/api/mo/submissions", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pendSub.id, submitted_at: pendDate || undefined, wage, info_pending: false }) });
      const j = await r.json(); if (j.error) throw new Error(j.error);
      toast.success(t(`ลงข้อมูลแล้ว · ค่าแรงรวม ฿${fmt(wage)}`, `Saved · total wage ฿${fmt(wage)}`));
      setPendSub(null); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setPendBusy(false); }
  };




  // ชื่อชั้นวางในผัง 3D ของชั้น QC (โหลดผังเมื่อเปิดป๊อปแก้ชั้นที่ผูกไว้ · จำไว้ 1 นาทีร่วมกับการ์ด 3D)
  const showHolderName = (hid: string | null) => {
    setShelfHolderLabel(hid ? "…" : "");
    if (!hid) return;
    // คลังผัง 3D โหลดตอนใช้จริง (ไม่ลากเข้าหน้าตั้งแต่เปิด · ตรวจความเร็ว 2026-12-19)
    import("@/components/warehouse-bin-picker/shared").then((m) => m.loadWarehouseLayout()).then((d) => { const r = d.racks.find((x) => x.id === hid); const it = d.items.find((x) => x.id === hid); setShelfHolderLabel(r?.code ?? it?.label ?? t("(ไม่พบในผัง — อาจถูกลบ)", "(not in plan — maybe deleted)")); }).catch(() => setShelfHolderLabel(t("(โหลดผังไม่ได้)", "(couldn't load plan)")));
  };
  const openAddShelf = () => { setShelfName(""); setShelfKind("store"); setShelfHolder(null); setShelfHolderLabel(""); setShelfCap(""); setShelfModal({ mode: "add" }); };
  const openEditShelf = (shelf: ShelfWithItems) => { setShelfName(shelf.name); setShelfKind(shelf.kind); setShelfHolder(shelf.wh_holder_id ?? null); showHolderName(shelf.wh_holder_id ?? null); setShelfCap(shelf.capacity ? String(shelf.capacity) : ""); setShelfModal({ mode: "edit", shelf }); };
  const pickHolderCode = async (code: string) => {
    setHolderPick(false);
    try {
      const [{ loadWarehouseLayout }, { findBinByCode }] = await Promise.all([import("@/components/warehouse-bin-picker/shared"), import("@/lib/warehouse-layout")]);
      const d = await loadWarehouseLayout();
      const ref = findBinByCode(d, code);
      if (!ref) { toast.error(t("ไม่พบช่องนี้ในผัง", "That slot isn't in the plan")); return; }
      setShelfHolder(ref.holder.id); setShelfHolderLabel(ref.holder.code || ref.holder.title);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };
  const submitShelf = async () => {
    if (!shelfModal) return; const name = shelfName.trim(); if (!name) { toast.error(t("ใส่ชื่อชั้นก่อน", "Enter a shelf name first")); return; }
    const extra = { wh_holder_id: shelfHolder, capacity: shelfCap.trim() ? Number(shelfCap) : null };
    const ok = shelfModal.mode === "add" ? await reqJson("/api/qc-warehouse/shelves", "POST", { name, kind: shelfKind, ...extra }) : await reqJson("/api/qc-warehouse/shelves", "PATCH", { id: shelfModal.shelf.id, name, kind: shelfKind, ...extra });
    if (ok) { toast.success(t("บันทึกชั้นแล้ว", "Shelf saved")); setShelfModal(null); }
  };
  const confirmDelShelf = async () => { if (!delShelf) return; if (await reqJson(`/api/qc-warehouse/shelves?id=${delShelf.id}`, "DELETE")) { toast.success(t("ลบชั้นแล้ว", "Shelf deleted")); setDelShelf(null); } };

  // ── ใส่ของเข้าชั้นเอง ──
  const openAddManual = (shelfId: string) => { setAddPickShelf(shelfId === ""); setAddShelfId(shelfId || storeShelves[0]?.id || ""); setAddMode("single"); setAddSku(null); setAddQty(1); setAddSource(sources[0]?.name ?? ""); setAddBulk(""); setAddOpen(true); };
  // จัดการที่มา (เพิ่ม/แก้/ลบ)
  const addSourceItem = async () => { const name = newSource.trim(); if (!name) return; if (await reqJson("/api/qc-warehouse/sources", "POST", { name })) setNewSource(""); };
  const editSource = (id: string, name: string) => setSources((ss) => ss.map((s) => s.id === id ? { ...s, name } : s));
  const saveSource = (id: string, name: string) => reqJson("/api/qc-warehouse/sources", "PATCH", { id, name });
  const removeSource = (id: string) => reqJson(`/api/qc-warehouse/sources?id=${id}`, "DELETE");
  const submitAddManual = async () => {
    const shelf_id = addShelfId || storeShelves[0]?.id || "";
    if (!shelf_id) { toast.error(t("เลือกชั้นก่อน", "Pick a shelf first")); return; }
    if (addMode === "single") {
      if (!addSku) { toast.error(t("เลือกสินค้าก่อน", "Pick a product first")); return; }
      if (await act("/api/qc-warehouse/items", { action: "add_manual", shelf_id, sku: addSku.code, sku_name: addSku.name, qty: num(addQty), source: addSource })) { toast.success(t("เพิ่มของแล้ว", "Added")); setAddOpen(false); }
    } else {
      const rows = addBulk.split("\n").map((line) => { const p = line.split(/[,\t]/); return { sku: (p[0] ?? "").trim(), qty: num(p[1] ?? 0) }; }).filter((r) => r.sku && r.qty > 0);
      if (rows.length === 0) { toast.error(t("ใส่รายการ (SKU, จำนวน) อย่างน้อย 1 บรรทัด", "Enter at least 1 line (SKU, qty)")); return; }
      if (await act("/api/qc-warehouse/items", { action: "add_bulk", shelf_id, source: addSource, rows })) { toast.success(t(`นำเข้า ${rows.length} รายการแล้ว`, `Imported ${rows.length} items`)); setAddOpen(false); }
    }
  };
  const addReason = async () => { const name = newReason.trim(); if (!name) return; if (await reqJson("/api/qc-warehouse/reasons", "POST", { name })) setNewReason(""); };
  const editReason = (id: string, name: string) => setReasons((rs) => rs.map((r) => r.id === id ? { ...r, name } : r));
  const saveReason = (id: string, name: string) => reqJson("/api/qc-warehouse/reasons", "PATCH", { id, name });
  const removeReason = (id: string) => reqJson(`/api/qc-warehouse/reasons?id=${id}`, "DELETE");

  if (!canView) return <AccessDenied />;

  // ── การ์ดของในชั้น (ใช้ทั้งบอร์ด + overflow popup) ──
  const renderItemCard = (shelf: ShelfWithItems, i: QcItem, draggable: boolean) => {
    const isDefect = shelf.kind === "defect";
    return (
      <div key={i.id} onClick={() => setDetail({ kind: "item", shelf, item: i })}
        draggable={draggable && !isDefect}
        onDragStart={draggable && !isDefect ? (e) => { e.stopPropagation(); setDragItem({ shelfId: shelf.id, itemId: i.id }); setDragWo(null); } : undefined}
        onDragEnd={() => setDragItem(null)}
        className={`rounded-lg bg-white border border-slate-200 shadow-sm p-2 cursor-pointer hover:border-indigo-300 ${draggable && !isDefect ? "active:cursor-grabbing" : ""} ${dragItem?.itemId === i.id ? "opacity-50" : ""}`}
        style={{ borderLeft: `4px solid ${cardColor(i.brand_color, i.sku)}` }}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-slate-800 leading-snug truncate">{i.sku_name}</div>
            <div className="text-[11px] text-slate-500 font-mono">{i.sku} · {i.mo_no}</div>
            <div className="text-[11px] text-slate-500"><Icon value="👷" /> {i.worker ?? "—"}</div>
            {i.is_customer_job && <span className="inline-block text-[10px] rounded px-1.5 py-0.5 bg-violet-100 text-violet-700 mt-0.5"><Icon value="👤" /> {t("งานลูกค้า", "Customer job")}</span>}
            {isDefect && i.reason && <div className="text-[11px] text-rose-600 mt-0.5"><Icon value="⚠️" /> {i.reason}</div>}
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <Thumb k={i.image_key} color={cardColor(i.brand_color, i.sku)} />
            <span className="text-xs font-bold text-slate-700">{fmt(Number(i.qty))}</span>
          </div>
        </div>
        {isDefect ? (
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
            {i.status === "repairing" ? (<>
              <span className="text-[10px] text-amber-700 bg-amber-100 rounded px-1.5 py-0.5"><Icon value="🔧" /> {t("ซ่อม", "Repair")}: {i.repair_by}</span>
              <button onClick={() => openFromRepair(i)} className="text-[11px] px-2 py-1 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50"><Icon value="📥" /> {t("รับจากซ่อม", "Receive from repair")}</button>
              <button onClick={() => void cancelRepair(i)} className="text-[11px] px-2 py-1 rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50">{t("ยกเลิกซ่อม", "Cancel repair")}</button>
            </>) : (
              <button onClick={() => openRepair(i)} className="text-[11px] px-2 py-1 rounded-md border border-amber-200 text-amber-700 hover:bg-amber-50"><Icon value="🔧" /> {t("ส่งซ่อม", "Send to repair")}</button>
            )}
          </div>
        ) : (
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => { setShip(i); setShipMode("sales_wh"); setShipWh(WAREHOUSES[0]); }} className="text-[11px] px-2 py-1 rounded-md border border-indigo-200 text-indigo-700 hover:bg-indigo-50"><Icon value="📤" /> {t("ส่งออก", "Ship")}</button>
            <button onClick={() => setMovePick(i)} className="text-[11px] px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value="↔️" /> {t("ย้ายชั้น", "Move")}</button>
            <button onClick={() => openToDefect(i)} className="text-[11px] px-2 py-1 rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50"><Icon value="⚠️" /> {t("เสีย", "Defect")}</button>
          </div>
        )}
      </div>
    );
  };

  // ── การ์ดสำหรับมุมมอง "ช้อป" (แบน ไม่ผูกชั้น + ปุ่มรายใบเหมือนบอร์ด) ──
  const shopBtn = "text-[11px] px-2 py-1 rounded-md border";
  const renderShopCard = (i: QcItem & { shelfName: string; shelfKind: string }) => {
    const sb = statusBadge(i.status);
    return (
      <div key={i.id} onClick={() => {
          if (shipCartMode && i.status === "good") { toggleShipCart(i.id); return; }
          const shelf = shelves.find((s) => s.id === i.shelf_id); if (shelf) setDetail({ kind: "item", shelf, item: i });
        }}
        className={`rounded-xl bg-white border shadow-sm p-2.5 cursor-pointer ${shipCart.has(i.id) ? "border-indigo-400 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"}`}
        style={{ borderLeft: `4px solid ${cardColor(i.brand_color, i.sku)}` }}>
        <div className="flex items-start gap-2">
          <Thumb k={i.image_key} color={cardColor(i.brand_color, i.sku)} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-slate-800 leading-snug truncate">{i.sku_name}</div>
            <div className="text-[11px] text-slate-500 font-mono truncate">{i.sku} · {i.mo_no}</div>
            <div className="text-[11px] text-slate-500 truncate"><Icon value="🗄️" /> {i.shelfName} · <Icon value="👷" /> {i.worker ?? "—"}</div>
            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
              <span className={`text-[10px] rounded px-1.5 py-0.5 ${sb.c}`}>{sb.t}</span>
              {i.reason && <span className="text-[10px] text-rose-600"><Icon value="⚠️" /> {i.reason}</span>}
              {i.is_customer_job && <span className="text-[10px] rounded px-1.5 py-0.5 bg-violet-100 text-violet-700"><Icon value="👤" /> {t("ลูกค้า", "Customer")}</span>}
            </div>
          </div>
          <span className="text-sm font-bold text-slate-700 shrink-0">{fmt(Number(i.qty))}</span>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
          {i.status === "repairing" ? (<>
            <span className="text-[10px] text-amber-700 bg-amber-100 rounded px-1.5 py-0.5"><Icon value="🔧" /> {t("ซ่อม", "Repair")}: {i.repair_by}</span>
            <button onClick={() => openFromRepair(i)} className={`${shopBtn} border-emerald-200 text-emerald-700 hover:bg-emerald-50`}><Icon value="📥" /> {t("รับจากซ่อม", "Receive from repair")}</button>
            <button onClick={() => void cancelRepair(i)} className={`${shopBtn} border-slate-200 text-slate-500 hover:bg-slate-50`}>{t("ยกเลิกซ่อม", "Cancel repair")}</button>
          </>) : i.status === "defect" ? (
            <button onClick={() => openRepair(i)} className={`${shopBtn} border-amber-200 text-amber-700 hover:bg-amber-50`}><Icon value="🔧" /> {t("ส่งซ่อม", "Send to repair")}</button>
          ) : (<>
            <button onClick={() => { setShip(i); setShipMode("sales_wh"); setShipWh(WAREHOUSES[0]); }} className={`${shopBtn} border-indigo-200 text-indigo-700 hover:bg-indigo-50`}><Icon value="📤" /> {t("ส่งออก", "Ship")}</button>
            <button onClick={() => setMovePick(i)} className={`${shopBtn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="↔️" /> {t("ย้ายชั้น", "Move")}</button>
            <button onClick={() => openToDefect(i)} className={`${shopBtn} border-rose-200 text-rose-700 hover:bg-rose-50`}><Icon value="⚠️" /> {t("เสีย", "Defect")}</button>
          </>)}
        </div>
      </div>
    );
  };

  // ── การ์ด "จ่ายไปที่โต๊ะ" (งานที่ช่างกำลังทำอยู่ที่โต๊ะ) — คลิกเพื่อส่งงาน ──
  const renderDeskCard = (w: QcDeskCard) => {
    const remain = Math.max(0, w.qty - w.received_qty);
    const inCart = sendCart[w.id] != null;
    return (
      <div key={w.id} onClick={() => openSend(w)}
        className={`rounded-xl bg-white border p-2.5 cursor-pointer transition ${inCart ? "border-indigo-400 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"}`}
        style={{ borderLeft: `4px solid ${cardColor(w.brand_color, w.sku)}` }} title={t("คลิกเพื่อส่งงาน / ใส่ตะกร้าส่งงาน", "Click to submit / add to submit cart")}>
        <div className="flex items-start gap-2">
          <Thumb k={w.image_key} color={cardColor(w.brand_color, w.sku)} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-slate-700 leading-snug truncate">{w.name || w.sku}</div>
            <div className="text-[11px] text-slate-500 font-mono truncate">{w.sku}{w.mo_no ? ` · ${w.mo_no}` : ""}</div>
            <div className="text-[11px] text-slate-500 truncate"><Icon value="🪑" /> {w.department_name ?? "—"}{w.worker && w.worker !== w.department_name ? <> · <Icon value="👷" /> {w.worker}</> : ""}</div>
            <div className="text-[10px] text-slate-400">{t("จ่าย", "Issued")} {fmt(w.qty)} · {t("ส่งกลับแล้ว", "Returned")} {fmt(w.received_qty)}{w.due_date ? ` · ${t("กำหนด", "Due")} ${dueText(w.due_date)}` : ""}</div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="text-sm font-bold text-indigo-600">{t("เหลือ", "Left")} {fmt(remain)}</span>
            {inCart
              ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600">✓ {t("ในตะกร้า", "In cart")}</span>
              : <span className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-200 text-emerald-700"><Icon value="📤" /> {t("ส่งงาน", "Submit")}</span>}
          </div>
        </div>
      </div>
    );
  };

  // ── การ์ด "งานรอ QC" — กดเปิดป๊อป (เลือกชั้นรับเข้า + ดี/เสีย) ──
  const renderQueueCard = (c: QcQueueCard) => (
    <div key={c.wo_id} onClick={() => setDetail({ kind: "queue", card: c })}
      className="rounded-xl border border-slate-200 bg-white p-2.5 cursor-pointer transition hover:border-indigo-300"
      style={{ borderLeft: `4px solid ${cardColor(c.brand_color, c.sku)}` }} title={t("กดเพื่อรับเข้าชั้น", "Tap to receive onto a shelf")}>
      <div className="flex items-start gap-2">
        <Thumb k={c.image_key} color={cardColor(c.brand_color, c.sku)} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold text-slate-800 leading-snug truncate">{c.name || c.sku}</div>
          <div className="text-[11px] text-slate-500 font-mono truncate">{c.sku} · {c.mo_no}</div>
          <div className="text-[11px] text-slate-500 truncate"><Icon value="👷" /> {c.worker ?? "—"}</div>
          {c.received_at && (() => { const w = waitBadge(c.received_at); return (
            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
              <span><Icon value="📥" /> {recvText(c.received_at)}</span>
              {w && <span className={`text-[10px] rounded px-1.5 py-0.5 ${w.c}`}>{w.t}</span>}
            </div>
          ); })()}
        </div>
        <span className="text-xs font-bold text-indigo-600 shrink-0">{t("รอรับ", "To receive")} {fmt(c.remaining)}</span>
      </div>
    </div>
  );

  return (
    <div className={isMax ? "fixed inset-0 z-40 bg-white overflow-auto px-5 py-4" : "max-w-[1700px] mx-auto px-5 py-5"}>
      <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800"><Icon value="🏭" /> {t("แผนก QC", "QC department")}</h1>
        </div>
        <div className="flex items-center gap-2">
          {/* ปุ่มรวม "เครื่องมือ ▾" (เจ้าของเลือกแบบ B + หัวกลุ่ม + จุดแดงบอท + ลิงก์หน้ารับสินค้า · 2026-12-20) */}
          <span ref={lineMenuRef} className="inline-flex">
            <button type="button" onClick={() => setLineMenuOpen((v) => !v)} aria-expanded={lineMenuOpen} title={botLinked === false ? t("เครื่องมือ · บอทรับของผ่านไลน์ยังไม่ผูกกลุ่ม", "Tools · LINE receive bot has no group linked") : t("เครื่องมือ: นับกล่อง + LINE + ข้อมูล", "Tools: box count + LINE + data")} className="relative inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
              <Icon value="i:tool" size={16} /> {t("เครื่องมือ", "Tools")} <Icon value="i:chevron-down" size={14} />
              {botLinked === false && <span aria-hidden className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />}
            </button>
          </span>
          <FloatingDropdown anchorRef={lineMenuRef} open={lineMenuOpen} onClose={() => setLineMenuOpen(false)} minWidth={260} maxWidth={320}>
            {(() => {
              const row = (ic: string, label: string, sub: string, dot = false) => (<>
                <Icon value={ic} size={16} className="mt-0.5 shrink-0 text-slate-500" />
                <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-sm text-slate-800">{label}{dot && <span className="h-2 w-2 rounded-full bg-rose-500" />}</span><span className="block text-[11px] text-slate-500">{sub}</span></span>
              </>);
              const itemCls = "flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50";
              const head = (label: string) => <div className="px-3 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>;
              return (
                <div className="rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                  {head(t("นับ + เคลียร์งานค้าง", "Count + clear backlog"))}
                  <Link href="/master/qc-warehouse/box-count" onClick={() => setLineMenuOpen(false)} className={itemCls}>{row("i:packages", t("จัดการสถานะปัจจุบัน", "Manage current status"), t("กล่องในโซน QC · นับของ + ตั้งสถานะทีละกล่อง", "Boxes in the QC zone · count + set status box by box"))}</Link>
                  <div className="my-1 border-t border-slate-100" />
                  {head("LINE")}
                  <button type="button" onClick={() => { setLineMenuOpen(false); setLineSettingsOpen(true); }} className={itemCls}>{row("i:bell", t("แจ้งเตือน LINE", "LINE alerts"), t("กลุ่ม + ข้อความแจ้งเตือนของแผนก", "Group + department alert messages"))}</button>
                  <button type="button" onClick={() => { setLineMenuOpen(false); setBotRulesOpen(true); }} className={itemCls}>{row("i:robot", t("กฎบอทรับของผ่านไลน์", "LINE receive bot rules"), botLinked === false ? t("ยังไม่ผูกกลุ่ม LINE · กดเพื่อตั้งค่า", "No LINE group linked yet · tap to set up") : t("คำที่บอทอ่าน · ขั้นตอน · ข้อความตอบ", "Words · steps · replies"), botLinked === false)}</button>
                  <div className="my-1 border-t border-slate-100" />
                  {head(t("ข้อมูล", "Data"))}
                  <button type="button" onClick={() => { setLineMenuOpen(false); setHistSearch(""); setHistOpen(true); void loadHist(""); }} className={itemCls}>{row("i:history", t("ประวัติของเสีย", "Defect history"), t("ค้นของเสียย้อนหลังตาม SKU", "Search past defects by SKU"))}</button>
                  <Link href="/master/online-receive" onClick={() => setLineMenuOpen(false)} className={itemCls}>{row("i:package-import", t("หน้ารับสินค้าออนไลน์", "Online receiving page"), t("รับของเข้าคลังออนไลน์ (WH-ONLINE)", "Receive into the online warehouse (WH-ONLINE)"))}</Link>
                </div>
              );
            })()}
          </FloatingDropdown>
          <button onClick={() => void load()} title={t("โหลดใหม่", "Reload")} className="h-9 px-3 text-sm font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"><Icon value="⟳" /></button>
          <button onClick={toggleMax} title={isMax ? t("ย่อกลับ (โชว์เมนู)", "Exit full screen (show menus)") : t("เต็มจอ (ซ่อนเมนูซ้าย/บน)", "Full screen (hide side/top menus)")} className="h-9 px-3 text-sm font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{isMax ? <Icon value="🗗" /> : <Icon value="⛶" />}</button>
        </div>
      </div>
      {/* แท็บบนสุด: แดชบอร์ด / สรุปรายเดือน (เจ้าของเลือก 2026-12-19) · จำต่อคน */}
      <ScrollTabs className="mb-3" activeKey={mainTab} onChange={(k) => setMainTab(k === "summary" ? "summary" : "dash")}
        items={[{ key: "dash", label: t("แดชบอร์ด", "Dashboard"), icon: "layout-dashboard" }, { key: "summary", label: t("สรุปรายเดือน", "Monthly summary"), icon: "report-analytics" }]} />
      {mainTab === "summary" && <QcMonthlySummary />}
      <div hidden={mainTab === "summary"}>
      {!loading && (
        <div className="sticky top-0 z-20 -mx-1 mb-3 bg-white/95 px-1 py-1.5 backdrop-blur border-b border-slate-100">
          <SectionJumpNav variant="tiles" activeId={jumpSpy.activeId} onJump={jumpSpy.jump} sections={([
            { id: "qc-sec-cal", label: t("ปฏิทิน", "Calendar"), icon: "a:lt-calendar", tone: "teal" },
            { id: "qc-sec-kpi", label: t("ตัวเลข + ตาราง", "Numbers + table"), icon: "a:lt-bar-chart-2", tone: "emerald", count: (queue.length + allItems.length) || null,
              badge: defectCount ? { text: String(defectCount), tone: "danger" } : null,
              title: t(`รอ QC ${queue.length} · ของบนชั้น ${allItems.length} · ของเสีย ${defectCount}`, `${queue.length} waiting QC · ${allItems.length} on shelves · ${defectCount} defects`) },
            { id: "qc-sec-zone", label: t("โซน 3D", "3D zone"), icon: "a:lt-box", tone: "indigo" },
            { id: "qc-sec-flow", label: t("ผังเข้า–ออก", "In / out flow"), icon: "a:lt-repeat", tone: "violet" },
            { id: "qc-sec-tv", label: t("จอทีวี", "TV screen"), icon: "a:lt-tv", tone: "slate" },
          ] satisfies JumpSection[])} />
        </div>
      )}
      <PresaleCheckBanner />
      {/* เรียงบนลงล่าง (เจ้าของเลือก 2026-12-20): ปฏิทิน → ตัวเลข + ตาราง → โซน 3D · ผังเข้า-ออก · จอทีวี
          ส่วนของแดชบอร์ดเป็น display:contents แล้วใช้ order จัดลำดับ (ตารางอยู่ไฟล์นี้ ตัวเลขอยู่ dashboard.tsx) */}
      <div className="flex flex-col gap-3">
      {!loading && (
        <QcDashboard shelves={shelves} items={allItems} queue={queue} kpi={kpi}
          activeShelf={view === "shop" && shopTab === "shelf" && shopShelf !== "__all__" ? shopShelf : null}
          onPickShelf={(id) => { if (id) { setView("shop"); setShopTab("shelf"); setShopStatus("all"); setShopShelf(id); setKpi("all"); } else setShopShelf("__all__"); }}
          onKpi={(k) => {
            setKpi(k);
            if (k === "queue" || k === "stale") { setView("queue"); if (k === "stale") setQueueSort("recv"); return; }
            setView("shop"); setShopTab("shelf"); setShopShelf("__all__"); setShopStatus(k === "all" ? "all" : k);
          }}
          onGo={(to) => {
            if (to === "queue") { setView("queue"); setKpi("queue"); return; }
            if (to === "add") { openAddManual(""); return; }
            if (to === "board") { setView("board"); return; }
            setView("shop"); setShopTab("shelf"); setShopShelf("__all__");
            const st = to === "repairing" ? "repairing" : to === "defect" ? "defect" : "all"; setShopStatus(st); setKpi(st);
          }} />
      )}
      {/* สลับมุมมอง (ย้ายลงมาใต้แดชบอร์ด ติดกับรายการที่มันสลับ · 2026-12-19) */}
      {/* เจ้าของขอ 2026-12-19: เหลือแค่ "ตาราง" — บอร์ด/ช้อป/คิวงานซ่อนปุ่มสลับไว้ก่อน (ยังเปิดได้จากการ์ดตัวเลข/ผังเข้า–ออก เพราะรับเข้า/ส่งออกทำที่นั่น) */}
      {view !== "table" && (
        <div className="order-3 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm text-indigo-800">
          <Icon value={view === "queue" ? "i:clock" : view === "shop" ? "i:shopping-cart" : "i:layout-board"} />
          <span>{view === "queue" ? t("กำลังดู: คิวรอ QC", "Viewing: QC queue") : view === "shop" ? t("กำลังดู: ของบนชั้น", "Viewing: shelf items") : t("กำลังดู: บอร์ด", "Viewing: board")}</span>
          <button type="button" onClick={() => setView("table")} className="ml-auto inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2 text-xs hover:bg-indigo-100"><Icon value="i:table" />{t("กลับไปตาราง", "Back to table")}</button>
        </div>
      )}

      <div id="qc-sec-table" className="order-3 scroll-mt-28">
      {loading ? <LoadingState /> : view === "board" ? (
      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4">
        {/* คิวรอ QC */}
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-3 h-fit">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-base font-bold text-slate-700"><Icon value="📥" /> {t("งานรอ QC", "Awaiting QC")}</span>
            <span className="text-xs font-medium text-slate-500 bg-white rounded-full px-2 py-0.5 border border-slate-200">{queue.length}</span>
          </div>
          <div className="px-1 mb-2">{sortSelect}</div>
          <div className="space-y-2.5">
            {sortedQueue.map((c) => { const db = dueBadge(c.due_date); return (
              <div key={c.wo_id} draggable onDragStart={() => setDragWo(c.wo_id)} onDragEnd={() => setDragWo(null)}
                onClick={() => setDetail({ kind: "queue", card: c })}
                className={`rounded-xl bg-white border shadow-sm p-2.5 cursor-grab active:cursor-grabbing select-none hover:border-indigo-300 ${dragWo === c.wo_id ? "opacity-50 rotate-1" : ""}`}
                style={{ borderLeft: `4px solid ${cardColor(c.brand_color, c.sku)}` }}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-slate-400 font-mono">{c.mo_no}</div>
                    <div className="text-sm font-semibold text-slate-800 leading-snug">{c.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{c.sku}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5"><Icon value="👷" /> {c.worker ?? "—"}</div>
                    {c.received_at && (() => { const w = waitBadge(c.received_at); return (
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
                        <span><Icon value="📥" /> {recvText(c.received_at)}</span>
                        {w && <span className={`text-[10px] rounded px-1.5 py-0.5 ${w.c}`}>{w.t}</span>}
                      </div>
                    ); })()}
                  </div>
                  <Thumb k={c.image_key} color={cardColor(c.brand_color, c.sku)} />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1 flex-wrap">
                  <div className="flex items-center gap-1 flex-wrap">
                    {c.is_customer_job && <span className="text-[10px] rounded px-1.5 py-0.5 bg-violet-100 text-violet-700"><Icon value="👤" /> {t("งานลูกค้า", "Customer job")}</span>}
                    {c.is_subcontract && <span className="text-[10px] rounded px-1.5 py-0.5 bg-orange-100 text-orange-700"><Icon value="🧵" /> {t("งานเหมา", "Subcontract")}</span>}
                    {db && <span className={`inline-flex items-center gap-1 text-[10px] rounded px-1.5 py-0.5 ${db.c}`}>{db.i && <Icon name={db.i} />}{db.t}</span>}
                  </div>
                  <span className="text-xs font-bold text-indigo-600">{t("เหลือรับ", "Left")} {fmt(c.remaining)}</span>
                </div>
              </div>
            ); })}
            {queue.length === 0 && <div className="text-center text-xs text-slate-400 py-10">{t("ไม่มีงานรอ QC", "Nothing awaiting QC")}<br /><span className="text-[11px]">{t("(งานเข้ามาเมื่อช่างส่งคืนจากบอร์ดจ่ายงาน)", "(work arrives when a worker returns it from the dispatch board)")}</span></div>}
          </div>
        </div>

        {/* ชั้นวาง */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between mb-3 px-1 gap-2 flex-wrap">
            <span className="text-base font-bold text-slate-700">{t("ชั้นวางในโกดัง", "Warehouse shelves")}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => openAddManual("")} className="h-9 px-3 text-sm font-medium border border-indigo-200 text-indigo-700 rounded-lg hover:bg-indigo-50"><Icon value="➕" /> {t("ใส่ของเข้าชั้น", "Add to shelf")}</button>
              <button onClick={openAddShelf} className="h-9 px-3 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"><Icon value="➕" /> {t("เพิ่มชั้น", "Add shelf")}</button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {shelves.map((shelf) => {
              const isDefect = shelf.kind === "defect";
              const total = shelf.items.reduce((s, i) => s + Number(i.qty), 0);
              const isOver = overShelf === shelf.id;
              const visible = shelf.items.slice(0, SHELF_CAP);
              const extra = shelf.items.length - visible.length;
              return (
                <div key={shelf.id}
                  onDragOver={(e) => { e.preventDefault(); if (!isDefect) setOverShelf(shelf.id); }}
                  onDragLeave={() => setOverShelf((v) => (v === shelf.id ? null : v))}
                  onDrop={(e) => { e.preventDefault(); void onDropShelf(shelf); }}
                  className={`rounded-2xl border-2 p-2.5 min-h-[180px] transition-colors ${isDefect ? "border-rose-200 bg-rose-50/40" : isOver ? "border-indigo-400 bg-indigo-50/60" : "border-slate-200 bg-slate-50/40"}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 min-w-0"><span>{isDefect ? <Icon value="🛠️" /> : <Icon value="🗄️" />}</span><span className="text-sm font-bold text-slate-700 truncate">{shelf.name}</span></div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] text-slate-500 bg-white rounded-full px-1.5 py-0.5 border border-slate-200">{fmt(total)}</span>
                      {!isDefect && <button onClick={() => openAddManual(shelf.id)} title={t("ใส่ของเข้าชั้นนี้", "Add to this shelf")} className="text-slate-400 hover:text-indigo-600 px-1"><Icon value="➕" /></button>}
                      <button onClick={() => openEditShelf(shelf)} title={t("แก้", "Edit")} className="text-slate-400 hover:text-slate-700 px-1"><Icon value="✏️" /></button>
                      <button onClick={() => setDelShelf(shelf)} title={t("ลบ", "Delete")} className="text-slate-400 hover:text-rose-600 px-1"><Icon value="🗑️" /></button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {visible.map((i) => renderItemCard(shelf, i, true))}
                    {extra > 0 && <button onClick={() => setOverflowShelf(shelf)} className="w-full text-[12px] py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-500 hover:bg-white">+ {t(`อีก ${extra} รายการ`, `${extra} more`)}</button>}
                    {shelf.items.length === 0 && <div className="text-center text-[11px] text-slate-300 py-8">{isDefect ? t("ไม่มีของเสีย", "No defects") : t("ลากการ์ดมาวางที่นี่", "Drag cards here")}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      ) : view === "table" ? (
        /* ── ตาราง ── */
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="p-3 border-b border-slate-100"><input value={tableSearch} onChange={(e) => setTableSearch(e.target.value)} placeholder={t("ค้นหา SKU / ชื่อ / ชั้น / ช่าง…", "Search SKU / name / shelf / worker…")} className="w-full max-w-sm h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" /></div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[12px] text-slate-500"><tr className="text-left">
              <th className="px-3 py-2 font-medium">{t("รูป", "Image")}</th><th className="px-3 py-2 font-medium">SKU</th><th className="px-3 py-2 font-medium">{t("สินค้า", "Product")}</th>
              <th className="px-3 py-2 font-medium">{t("ชั้น", "Shelf")}</th><th className="px-3 py-2 font-medium text-right">{t("จำนวน", "Qty")}</th>
              <th className="px-3 py-2 font-medium">{t("สถานะ", "Status")}</th><th className="px-3 py-2 font-medium">{t("ช่าง", "Worker")}</th><th className="px-3 py-2 font-medium">{t("ใบผลิต", "MO")}</th>
            </tr></thead>
            <tbody>
              {allItems.filter((i) => { const q = tableSearch.trim().toLowerCase(); return !q || `${i.sku} ${i.sku_name} ${i.shelfName} ${i.worker}`.toLowerCase().includes(q); }).map((i) => {
                const sb = statusBadge(i.status);
                const shelf = shelves.find((s) => s.id === i.shelf_id);
                return (
                  <tr key={i.id} onClick={() => shelf && setDetail({ kind: "item", shelf, item: i })} className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer">
                    <td className="px-3 py-1.5"><Thumb k={i.image_key} color={prodColor(i.sku)} size={32} /></td>
                    <td className="px-3 py-1.5 font-mono text-[12px]">{i.sku}</td>
                    <td className="px-3 py-1.5 text-slate-700">{i.sku_name}</td>
                    <td className="px-3 py-1.5 text-slate-600">{i.shelfName}</td>
                    <td className="px-3 py-1.5 text-right font-medium">{fmt(Number(i.qty))}</td>
                    <td className="px-3 py-1.5"><span className={`text-[10px] rounded px-1.5 py-0.5 ${sb.c}`}>{sb.t}{i.reason ? ` · ${i.reason}` : ""}</span><span className="text-[10px] text-slate-400 ml-1">· {sourceLabel(i.source)}</span></td>
                    <td className="px-3 py-1.5 text-slate-500">{i.worker ?? "—"}</td>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-slate-400">{i.mo_no}</td>
                  </tr>
                );
              })}
              {allItems.length === 0 && <tr><td colSpan={8} className="text-center py-12 text-slate-400">{t("ยังไม่มีของในโกดัง", "Warehouse is empty")}</td></tr>}
            </tbody>
          </table>
        </div>
      ) : view === "shop" ? (
        /* ── ช้อป: การ์ด + ค้น/เรียง/จัดกลุ่ม/กรอง + ปุ่มรายใบ ── */
        (() => {
          const q = shopSearch.trim().toLowerCase();
          const items = allItems
            .filter((i) =>
              (shopStatus === "all" || i.status === shopStatus) &&
              (shopShelf === "__all__" || i.shelf_id === shopShelf) &&
              (q === "" || `${i.sku} ${i.sku_name} ${i.mo_no} ${i.worker ?? ""} ${i.shelfName} ${i.reason ?? ""}`.toLowerCase().includes(q)))
            .sort((a, b) => shopSort === "qty" ? Number(b.qty) - Number(a.qty) : shopSort === "sku" ? String(a.sku).localeCompare(String(b.sku)) : String(a.shelfName).localeCompare(String(b.shelfName), "th"));
          const buckets = shopGroup === "none" ? [{ name: "", items }] : (() => {
            const m = new Map<string, typeof items>();
            for (const i of items) { const k = shopGroup === "shelf" ? i.shelfName : statusBadge(i.status).t; (m.get(k) ?? m.set(k, []).get(k)!).push(i); }
            return [...m.entries()].map(([name, its]) => ({ name, items: its })).sort((a, b) => a.name.localeCompare(b.name, "th"));
          })();
          const gridCls = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5";
          const selCls = "h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500";
          const deskFiltered = atDesks.filter((w) => q === "" || `${w.sku ?? ""} ${w.name ?? ""} ${w.mo_no ?? ""} ${w.worker ?? ""} ${w.department_name ?? ""}`.toLowerCase().includes(q));
          const queueFiltered = sortedQueue.filter((c) => q === "" || `${c.sku ?? ""} ${c.name ?? ""} ${c.mo_no ?? ""} ${c.worker ?? ""}`.toLowerCase().includes(q));
          return (
            <div>
              {/* แท็บย่อย: รับ-ส่งงาน / ของในชั้น + ช่องค้นหา */}
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-sm">
                  <button onClick={() => setShopTab("flow")} className={`h-9 px-3 font-medium ${shopTab === "flow" ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="🔄" /> {t("รับ-ส่งงาน", "In / out")}</button>
                  <button onClick={() => setShopTab("shelf")} className={`h-9 px-3 font-medium border-l border-slate-200 ${shopTab === "shelf" ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="📦" /> {t("ของในชั้น", "On shelves")} ({items.length})</button>
                </div>
                <input value={shopSearch} onChange={(e) => setShopSearch(e.target.value)} placeholder={t("ค้นหา SKU / ชื่อ / ใบผลิต / ช่าง / ชั้น", "Search SKU / name / MO / worker / shelf")}
                  className="h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 min-w-[200px] flex-1" />
              </div>

              {shopTab === "flow" ? (
                <>
                  {/* งานรอ QC — ติ๊กเลือกใส่ตะกร้า → รับเข้าชั้นทีเดียว */}
                  <div className="mb-5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5"><Icon value="📥" /> {t("งานรอ QC (กดการ์ด → เลือกชั้นรับเข้า)", "Awaiting QC (tap a card → pick a shelf)")} <span className="text-indigo-400 font-normal">({queueFiltered.length})</span></div>
                      {sortSelect}
                    </div>
                    {queueFiltered.length === 0
                      ? <div className="text-center py-6 text-[12px] text-slate-300">{t("ไม่มีงานรอรับเข้า (งานที่ช่างส่งกลับจากบอร์ดจ่ายงานจะมาโชว์ที่นี่)", "Nothing to receive (work returned from the dispatch board shows up here)")}</div>
                      : <div className={gridCls}>{queueFiltered.map(renderQueueCard)}</div>}
                  </div>
                  {/* จ่ายไปที่โต๊ะ — กดส่งงาน */}
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5 mb-2">
                      <span><Icon value="🪑" /> {t("จ่ายไปที่โต๊ะ (กดการ์ดเพื่อส่งงาน)", "At desks (tap a card to submit)")} <span className="text-slate-400 font-normal">({deskFiltered.length})</span></span>
                      <button onClick={toggleDeskGroup} title={t("สลับ จัดกลุ่มตามโต๊ะ / ไม่จัดกลุ่ม", "Toggle group by desk / no grouping")}
                        className={`ml-auto h-6 px-2 text-[11px] font-medium rounded border ${deskGroup ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"}`}>
                        {deskGroup ? <><Icon value="🪑" /> {t("จัดกลุ่มตามโต๊ะ", "Group by desk")}</> : <><Icon value="▤" /> {t("ไม่จัดกลุ่ม", "No grouping")}</>}
                      </button>
                    </div>
                    {deskFiltered.length === 0 ? (
                      <div className="text-center py-6 text-[12px] text-slate-300">{t("ยังไม่มีงานที่จ่ายไปที่โต๊ะ — งานที่จ่ายให้ช่างที่โต๊ะ (บนบอร์ดจ่ายงาน) จะมาโชว์ที่นี่ แล้วไหลเข้า QC เมื่อช่างส่งงาน", "No work at desks yet — work issued to desks (on the dispatch board) shows here, then flows into QC when submitted")}</div>
                    ) : !deskGroup ? (
                      <div className={gridCls}>{deskFiltered.map(renderDeskCard)}</div>
                    ) : (() => {
                      // จัดกลุ่มตามโต๊ะ — เรียงโต๊ะที่มีงานเยอะก่อน · ในกลุ่มบอกจำนวนใบ/ชิ้นที่ยังไม่ส่ง
                      const byDesk = new Map<string, QcDeskCard[]>();
                      for (const w of deskFiltered) { const k = w.department_name || t("— ไม่ระบุโต๊ะ —", "— No desk —"); (byDesk.get(k) ?? byDesk.set(k, []).get(k)!).push(w); }
                      return [...byDesk.entries()]
                        .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "th"))
                        .map(([name, list]) => {
                          const remain = list.reduce((n, w) => n + Math.max(0, (w.qty || 0) - (w.received_qty || 0)), 0);
                          return (
                            <div key={name} className="mb-4">
                              <div className="flex items-center gap-2 text-[12px] font-bold text-indigo-700 bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1 mb-1.5">
                                <span className="truncate"><Icon value="🪑" /> {name}</span>
                                <span className="text-indigo-400 font-normal">({list.length} {t("ใบ", "jobs")})</span>
                                <span className="ml-auto text-slate-500 font-normal">{t("ยังไม่ส่ง", "Not sent")} {fmt(remain)} {t("ชิ้น", "pcs")}</span>
                              </div>
                              <div className={gridCls}>{list.map(renderDeskCard)}</div>
                            </div>
                          );
                        });
                    })()}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                    <button onClick={() => setShipCartMode((m) => { if (m) setShipCart(new Set()); return !m; })}
                      className={`h-9 px-3 text-sm font-medium rounded-lg border ${shipCartMode ? "bg-indigo-600 text-white border-indigo-600" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                      {shipCartMode ? `✓ ${t("โหมดใส่ตะกร้า (กดของดี = ใส่ตะกร้า)", "Cart mode (tap a good item = add to cart)")}` : <><Icon value="🛒" /> {t("โหมดใส่ตะกร้า — ส่งออกหลายชิ้น", "Cart mode — ship many at once")}</>}
                    </button>
                    <div className="flex items-center gap-2">
                      <button onClick={() => openAddManual("")} className="h-9 px-3 text-sm font-medium border border-indigo-200 text-indigo-700 rounded-lg hover:bg-indigo-50"><Icon value="➕" /> {t("ใส่ของเข้าชั้น", "Add to shelf")}</button>
                      <button onClick={openAddShelf} className="h-9 px-3 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"><Icon value="➕" /> {t("เพิ่มชั้น", "Add shelf")}</button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <select value={shopStatus} onChange={(e) => setShopStatus(e.target.value as typeof shopStatus)} title={t("กรองสถานะ", "Filter status")} className={selCls}>
                      <option value="all">{t("ทุกสถานะ", "All statuses")}</option><option value="good">{t("ของดี", "Good")}</option><option value="defect">{t("ของเสีย", "Defect")}</option><option value="repairing">{t("กำลังซ่อม", "Repairing")}</option>
                    </select>
                    <select value={shopShelf} onChange={(e) => setShopShelf(e.target.value)} title={t("กรองชั้น", "Filter shelf")} className={selCls}>
                      <option value="__all__">{t("ทุกชั้น", "All shelves")}</option>
                      {shelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <select value={shopSort} onChange={(e) => setShopSort(e.target.value as typeof shopSort)} title={t("เรียงลำดับ", "Sort")} className={selCls}>
                      <option value="qty">{t("จำนวนมาก→น้อย", "Qty high→low")}</option><option value="sku">{t("รหัสสินค้า", "SKU")}</option><option value="shelf">{t("ชั้น", "Shelf")}</option>
                    </select>
                    <select value={shopGroup} onChange={(e) => setShopGroup(e.target.value as typeof shopGroup)} title={t("จัดกลุ่ม", "Group")} className={selCls}>
                      <option value="shelf">{t("จัดกลุ่ม: ชั้น", "Group: shelf")}</option><option value="status">{t("จัดกลุ่ม: สถานะ", "Group: status")}</option><option value="none">{t("ไม่จัดกลุ่ม", "No grouping")}</option>
                    </select>
                  </div>
                  {items.length === 0 ? (
                    <div className="text-center py-16 text-slate-300 text-sm">{allItems.length === 0 ? t("ยังไม่มีของในโกดัง", "Warehouse is empty") : t("ไม่พบรายการที่ตรงกับตัวกรอง", "No items match the filters")}</div>
                  ) : shopGroup === "none" ? (
                    <div className={gridCls}>{items.map(renderShopCard)}</div>
                  ) : (
                    <div className="space-y-3">
                      {buckets.map((b) => (
                        <div key={b.name}>
                          <div className="text-xs font-bold text-slate-600 bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5 mb-2">
                            {shopGroup === "shelf" ? <Icon value="🗄️" /> : <Icon value="🏷" />} {b.name} <span className="text-slate-400 font-normal">({b.items.length})</span>
                          </div>
                          <div className={gridCls}>{b.items.map(renderShopCard)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()
      ) : (
        /* ── คิวงาน (สำหรับพนักงาน) เรียงตามกำหนดส่ง ── */
        <div className="max-w-[820px] mx-auto space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-[12px] text-slate-500">{queueSort === "recv" ? t("เรียงตามวันรับเข้า — ค้างนานสุดอยู่บนสุด", "By received date — oldest on top") : t("เรียงตามกำหนดส่ง — งานด่วนอยู่บนสุด", "By due date — most urgent on top")} · {t("กดเพื่อรับเข้าชั้น", "tap to receive onto a shelf")}</p>
            {sortSelect}
          </div>
          {sortedQueue.map((c) => { const db = dueBadge(c.due_date); return (
            <div key={c.wo_id} onClick={() => setDetail({ kind: "queue", card: c })}
              className="flex items-center gap-3 rounded-xl bg-white border border-slate-200 shadow-sm p-2.5 cursor-pointer hover:border-indigo-300" style={{ borderLeft: `4px solid ${cardColor(c.brand_color, c.sku)}` }}>
              <Thumb k={c.image_key} color={cardColor(c.brand_color, c.sku)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-semibold text-slate-800 truncate">{c.name}</span>
                  {c.is_customer_job && <span className="text-[10px] rounded px-1.5 py-0.5 bg-violet-100 text-violet-700"><Icon value="👤" /> {t("งานลูกค้า", "Customer job")}</span>}
                  {c.is_subcontract && <span className="text-[10px] rounded px-1.5 py-0.5 bg-orange-100 text-orange-700"><Icon value="🧵" /> {t("งานเหมา", "Subcontract")}</span>}
                </div>
                <div className="text-[11px] text-slate-500 font-mono">{c.sku} · {c.mo_no} · <Icon value="👷" /> {c.worker ?? "—"}</div>
                {c.received_at && (() => { const w = waitBadge(c.received_at); return (
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
                    <span><Icon value="📥" /> {t("รับเข้า", "Received")} {recvText(c.received_at)}</span>
                    {w && <span className={`text-[10px] rounded px-1.5 py-0.5 ${w.c}`}>{w.t}</span>}
                  </div>
                ); })()}
              </div>
              <div className="text-right shrink-0">
                {db && <div className={`text-[10px] rounded px-1.5 py-0.5 inline-flex items-center gap-1 ${db.c}`}>{db.i && <Icon name={db.i} />}{db.t}</div>}
                <div className="text-xs font-bold text-indigo-600 mt-0.5">{t("เหลือรับ", "Left")} {fmt(c.remaining)}</div>
              </div>
            </div>
          ); })}
          {sortedQueue.length === 0 && <div className="text-center text-sm text-slate-400 py-16">{t("ไม่มีงานรอ QC", "Nothing awaiting QC")} <Icon value="🎉" /></div>}
        </div>
      )}
      </div>
      </div>
      </div>

      {/* รับเข้า */}
      <ERPModal open={recv !== null} onClose={() => { setRecv(null); void load(); }} size="md" title={`${t("รับเข้า", "Receive into")} ${recv?.shelf.name ?? ""}`}
        footer={<><button onClick={() => setRecv(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitReceive} className="h-9 px-4 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("ยืนยันรับเข้า", "Confirm receive")}</button></>}>
        {recv && (
          <div className="space-y-3">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{recv.card.name}</b> · {recv.card.sku} · {recv.card.mo_no}<br /><Icon value="👷" /> {recv.card.worker ?? "—"} · {t("เหลือรับ", "Left")} <b className="text-indigo-600">{fmt(recv.card.remaining)}</b></div>
            <label className="block"><span className="text-[11px] text-emerald-600 font-medium"><Icon value="✅" /> {t("ของดี", "Good")} → {recv.shelf.name}</span>
              <input type="number" min={0} max={recv.card.remaining} value={recvGood} onChange={(e) => setRecvGood(Number(e.target.value))} className="w-full h-10 mt-0.5 px-2 text-right text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" /></label>
            <div className="rounded-lg border border-rose-100 bg-rose-50/40 p-2.5">
              <div className="flex items-center justify-between mb-1.5"><span className="text-[11px] text-rose-600 font-medium"><Icon value="⚠️" /> {t("ของเสีย", "Defect")} → {defectShelf?.name ?? t("(ยังไม่มีชั้นของเสีย)", "(no defect shelf yet)")}</span>
                <button onClick={() => setReasonMgr(true)} className="text-[10px] text-slate-500 hover:text-slate-700 border border-slate-200 bg-white rounded px-1.5 py-0.5"><Icon value="⚙️" /> {t("จัดการสาเหตุ", "Manage reasons")}</button></div>
              <div className="space-y-1.5">
                {recvBad.map((r) => (
                  <div key={r.id} className="flex items-center gap-1.5">
                    <select value={r.reasonId} onChange={(e) => setRecvBad((rs) => rs.map((x) => x.id === r.id ? { ...x, reasonId: e.target.value } : x))} className="flex-1 h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-rose-400">
                      {reasons.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                    <input type="number" min={0} value={r.qty} onChange={(e) => setRecvBad((rs) => rs.map((x) => x.id === r.id ? { ...x, qty: Number(e.target.value) } : x))} className="w-20 h-9 px-2 text-right text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-400" />
                    <button onClick={() => setRecvBad((rs) => rs.filter((x) => x.id !== r.id))} className="text-slate-400 hover:text-rose-600 px-1">✕</button>
                  </div>
                ))}
                <button onClick={() => setRecvBad((rs) => [...rs, { id: rid(), reasonId: reasons[0]?.id ?? "", qty: 1 }])} disabled={!defectShelf} className="text-[11px] text-rose-600 hover:text-rose-700 disabled:text-slate-300">+ {t("เพิ่มสาเหตุของเสีย", "Add defect reason")}</button>
              </div>
            </div>
            <div className="text-[11px] text-slate-400">{t("รวม", "Total")} {fmt(num(recvGood) + recvBadTotal)} / {fmt(recv.card.remaining)} {t("ชิ้น", "pcs")}</div>
          </div>
        )}
      </ERPModal>

      {/* ปุ่มย้ายชั้น (จากการ์ด) */}
      <ERPModal open={movePick !== null} onClose={() => { setMovePick(null); void load(); }} size="sm" title={t("ย้ายชั้น", "Move shelf")}
        footer={<button onClick={() => setMovePick(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ปิด", "Close")}</button>}>
        {movePick && (
          <div className="space-y-2">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{movePick.sku_name}</b> · {fmt(Number(movePick.qty))} {t("ชิ้น", "pcs")}</div>
            <div className="flex flex-wrap gap-1.5">
              {storeShelves.filter((s) => s.id !== movePick.shelf_id).map((s) => (
                <button key={s.id} onClick={() => { void moveItem(movePick, s.id); setMovePick(null); }} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50"><Icon value="🗄️" /> {s.name}</button>))}
              {storeShelves.filter((s) => s.id !== movePick.shelf_id).length === 0 && <span className="text-[11px] text-slate-400">{t("ไม่มีชั้นอื่นให้ย้าย", "No other shelf to move to")}</span>}
            </div>
          </div>
        )}
      </ERPModal>

      {/* คืนงานกลับให้ช่าง (รับผิด / ต้องแก้ใหม่) */}
      <ERPModal open={returnWo !== null} onClose={() => setReturnWo(null)} size="sm" title={t("คืนงานกลับให้ช่าง", "Return work to worker")}
        footer={<><button onClick={() => setReturnWo(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={() => void submitReturnWorker()} className="h-9 px-4 text-sm bg-amber-500 text-white rounded-lg hover:bg-amber-600">{t("ยืนยันคืนงาน", "Confirm return")}</button></>}>
        {returnWo && (
          <div className="space-y-2 text-sm text-slate-600">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{returnWo.name || returnWo.sku}</b> · {returnWo.sku} · {returnWo.mo_no}</div>
            <p>{t("คืนงาน", "Return")} <b className="text-amber-700">{fmt(returnWo.remaining)} {t("ชิ้น", "pcs")}</b> {t("กลับไปให้ช่าง", "to worker")} <b>{returnWo.worker ?? "—"}</b> {t("แก้ไข/ทำใหม่ ใช่ไหม?", "to fix / redo?")}</p>
            <p className="text-[11px] text-slate-400">{t("งานจะกลับไปอยู่ที่บอร์ด/โต๊ะช่าง ให้ส่งใหม่ · ระบบจะแจ้งช่างให้ทราบ · ค่าแรงรอบที่คืนจะถูกดึงกลับ", "The work goes back to the board / worker desk to resubmit · the worker is notified · the wage for this round is taken back")}</p>
          </div>
        )}
      </ERPModal>

      {/* ดูของเกิน 20 (overflow) */}
      <ERPModal open={overflowShelf !== null} onClose={() => setOverflowShelf(null)} size="md" title={`${overflowShelf?.name ?? ""} — ${t("ทั้งหมด", "all")} ${overflowShelf?.items.length ?? 0} ${t("รายการ", "items")}`}
        footer={<button onClick={() => setOverflowShelf(null)} className="h-9 px-4 text-sm bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("ปิด", "Close")}</button>}>
        <div className="max-h-[60vh] overflow-auto space-y-1.5">
          {(overflowShelf?.items ?? []).map((i) => { const sb = statusBadge(i.status); return (
            <div key={i.id} onClick={() => { const sh = overflowShelf; setOverflowShelf(null); if (sh) setDetail({ kind: "item", shelf: sh, item: i }); }}
              className="flex items-center gap-2.5 rounded-lg border border-slate-200 p-2 cursor-pointer hover:border-indigo-300">
              <Thumb k={i.image_key} color={prodColor(i.sku)} size={36} />
              <div className="min-w-0 flex-1"><div className="text-[13px] font-medium text-slate-800 truncate">{i.sku_name}</div><div className="text-[11px] text-slate-500 font-mono">{i.sku} · {i.mo_no}</div></div>
              <span className={`text-[10px] rounded px-1.5 py-0.5 ${sb.c}`}>{sb.t}</span>
              <span className="text-xs font-bold text-slate-700">{fmt(Number(i.qty))}</span>
            </div>
          ); })}
        </div>
      </ERPModal>

      {/* ตะกร้าลอยริมขวา (มุมมองช้อป) — ส่งงาน + รับเข้า */}
      {view === "shop" && (shipCart.size > 0 || Object.keys(sendCart).length > 0) && (
        <div className="fixed right-3 top-24 z-40 w-72 max-w-[92vw] max-h-[calc(100vh-120px)] overflow-y-auto bg-white border border-slate-200 shadow-2xl rounded-xl p-3 space-y-3">
          {Object.keys(sendCart).length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-bold text-emerald-700"><Icon value="📤" /> {t("ตะกร้าส่งงาน", "Submit cart")} ({Object.keys(sendCart).length})</span>
                <button onClick={() => setSendCart({})} className="text-[11px] text-slate-400 hover:text-rose-500">{t("ล้าง", "Clear")}</button>
              </div>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {Object.entries(sendCart).map(([id, d]) => { const w = atDesks.find((x) => x.id === id); return (
                  <div key={id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-slate-100">
                    <Thumb k={w?.image_key} color={cardColor(w?.brand_color, w?.sku)} size={28} />
                    <div className="min-w-0 flex-1"><div className="text-xs font-semibold text-slate-800 truncate">{w?.sku ?? id}</div><div className="text-[10px] text-slate-400">{t("ส่ง", "Send")} {fmt(d.qty)} {t("ใบ", "pcs")} × ฿{fmt(d.rate)} = ฿{fmt(Math.round(d.rate * d.qty * 100) / 100)}</div></div>
                    <button onClick={() => removeSendCart(id)} className="text-slate-300 hover:text-rose-500 text-xs shrink-0">✕</button>
                  </div>
                ); })}
              </div>
              <button onClick={() => void submitSendCart()} disabled={sendSaving} className="mt-2 w-full h-9 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">{sendSaving ? t("กำลังส่ง…", "Sending…") : `${t("ส่งงานทั้งหมด", "Submit all")} (${Object.keys(sendCart).length})`}</button>
            </div>
          )}
          {shipCart.size > 0 && (
            <div className={Object.keys(sendCart).length > 0 ? "pt-3 border-t border-slate-100" : ""}>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-bold text-indigo-700"><Icon value="📤" /> {t("ตะกร้าส่งออก", "Ship cart")} ({shipCart.size})</span>
                <button onClick={() => setShipCart(new Set())} className="text-[11px] text-slate-400 hover:text-rose-500">{t("ล้าง", "Clear")}</button>
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {allItems.filter((i) => shipCart.has(i.id)).map((i) => (
                  <div key={i.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-slate-100">
                    <Thumb k={i.image_key} color={cardColor(i.brand_color, i.sku)} size={28} />
                    <div className="min-w-0 flex-1"><div className="text-xs font-semibold text-slate-800 truncate">{i.sku}</div><div className="text-[10px] text-slate-400">{fmt(Number(i.qty))} {t("ชิ้น", "pcs")} · {i.shelfName}</div></div>
                    <button onClick={() => toggleShipCart(i.id)} className="text-slate-300 hover:text-rose-500 text-xs shrink-0">✕</button>
                  </div>
                ))}
              </div>
              <select value={shipCartDest} onChange={(e) => setShipCartDest(e.target.value as "sell" | "sales_wh")} className="mt-2 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="sales_wh">{t("เข้าคลังขาย", "To sales warehouse")}</option>
                <option value="sell">{t("ขายออก", "Sell out")}</option>
              </select>
              {shipCartDest === "sales_wh" && (
                <select value={shipCartWh} onChange={(e) => setShipCartWh(e.target.value)} className="mt-1.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              )}
              <button onClick={() => void submitShipCart()} disabled={shipCartSaving} className="mt-1.5 w-full h-9 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">{shipCartSaving ? t("กำลังส่งออก…", "Shipping…") : `${t("ส่งออกทั้งหมด", "Ship all")} (${shipCart.size})`}</button>
            </div>
          )}
        </div>
      )}

      {/* ป๊อปส่งงาน (จ่ายไปที่โต๊ะ) — จำนวน + ค่าแรง · ส่งเลย/ใส่ตะกร้า */}
      <ERPModal open={sendModal !== null} onClose={() => { if (sendSaving) return; setSendModal(null); void load(); }} size="sm" title={t("ส่งงานจากโต๊ะ", "Submit from desk")}
        footer={sendModal ? <>
          <button onClick={() => setSendModal(null)} disabled={sendSaving} className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-50">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={addSendCart} disabled={sendSaving} className="h-9 px-3 text-sm border border-emerald-300 text-emerald-700 rounded-lg hover:bg-emerald-50 disabled:opacity-50"><Icon value="🛒" /> {t("ใส่ตะกร้า", "Add to cart")}</button>
          <button onClick={() => void submitSendNow()} disabled={sendSaving} className="h-9 px-4 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">{sendSaving ? t("กำลังส่ง…", "Sending…") : t("ส่งงานเลย", "Submit now")}</button>
        </> : undefined}>
        {sendModal && (() => {
          const remain = Math.max(0, sendModal.qty - sendModal.received_qty);
          return (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Thumb k={sendModal.image_key} color={cardColor(sendModal.brand_color, sendModal.sku)} size={40} />
                <div className="min-w-0"><div className="text-sm font-semibold text-slate-800 truncate">{sendModal.name || sendModal.sku}</div><div className="text-[11px] text-slate-400 font-mono truncate">{sendModal.sku} · {sendModal.mo_no} · <Icon value="🪑" /> {sendModal.department_name ?? "—"}</div></div>
              </div>
              <div className="text-[11px] text-slate-500">{t("จ่ายไป", "Issued")} {fmt(sendModal.qty)} · {t("ส่งกลับแล้ว", "Returned")} {fmt(sendModal.received_qty)} · <b className="text-indigo-600">{t("เหลือส่ง", "Left to send")} {fmt(remain)}</b></div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><span className="text-[11px] text-slate-500">{t("จำนวนที่ส่ง (ใบ)", "Qty to send (pcs)")}</span>
                  <input type="number" min={0} max={remain} value={sendQty} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setSendQty(e.target.value)}
                    className="w-full h-10 mt-0.5 px-2 text-sm text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" /></label>
                {/* ค่าแรง = ต่อใบ (ต่อชิ้น) — ระบบคูณจำนวนให้เอง */}
                <label className="block"><span className="text-[11px] text-slate-500">{t("ค่าแรง / ใบ (บาท)", "Wage / pc (THB)")}</span>
                  <input type="number" min={0} step="any" value={sendPending ? "" : sendRate} disabled={sendPending} onChange={(e) => setSendRate(e.target.value)} placeholder={sendPending ? t("ลงทีหลัง", "Later") : (sendModal.rate > 0 ? String(sendModal.rate) : "0")}
                    className="w-full h-10 mt-0.5 px-2 text-sm text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-400" /></label>
              </div>
              {/* ยอดรวมที่จะบันทึก — คิดให้อัตโนมัติ */}
              {!sendPending && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                  <span className="text-[12px] text-emerald-800">{t("ค่าแรงรวมที่จะบันทึก", "Total wage to record")}</span>
                  <span className="text-sm font-bold text-emerald-700 tabular-nums">
                    {fmt(num(sendQty))} {t("ใบ", "pcs")} × ฿{fmt(Number(sendRate) || 0)} = ฿{fmt(Math.round((Number(sendRate) || 0) * num(sendQty) * 100) / 100)}
                  </span>
                </div>
              )}
              {/* ส่งไว้ก่อน — ยังไม่ลงวันที่/ค่าแรง */}
              <label className={`flex items-start gap-2 text-xs cursor-pointer rounded-lg px-2.5 py-2 border ${sendPending ? "bg-amber-50 border-amber-300 text-amber-800" : "border-slate-200 text-slate-600"}`}>
                <input type="checkbox" checked={sendPending} onChange={(e) => setSendPending(e.target.checked)} className="w-4 h-4 accent-amber-600 mt-0.5" />
                <span>
                  <Icon value="⏳" /> <b>{t("ยังไม่ลงวันที่/ค่าแรง", "No date / wage yet")}</b> — {t("ส่งงานไว้ก่อน ค่อยมาเติมทีหลัง", "submit now, fill in later")}
                  <br /><span className="text-[11px] opacity-80">{t("รายการจะไปรออยู่ที่", "It will wait in")} <b>{t("ตารางส่งงาน → แท็บ", "Submissions table → tab")} “<Icon value="⏳" /> {t("ยังไม่ครบ", "Incomplete")}”</b> · {t("จำนวนที่ส่งยังถูกบันทึกตามปกติ", "the quantity is still recorded as usual")}</span>
                </span>
              </label>
              {/* วันที่ส่งงาน — ขึ้นวันนี้ให้ก่อน (ย้อนวันได้ ถ้าลงบันทึกทีหลัง) */}
              <label className="block">
                <span className="text-[11px] text-slate-500">{t("วันที่ส่งงาน", "Submit date")}</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <input type="date" value={sendPending ? "" : sendDate} disabled={sendPending} onChange={(e) => setSendDate(e.target.value || todayStr())}
                    className="h-10 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400" />
                  {sendDate !== todayStr()
                    ? <button type="button" onClick={() => setSendDate(todayStr())} className="h-7 px-2 text-[11px] text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50">↺ {t("วันนี้", "Today")}</button>
                    : <span className="text-[11px] text-slate-400">= {t("วันนี้", "today")}</span>}
                </div>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer w-fit">
                <input type="checkbox" checked={sendSaveBom} onChange={(e) => setSendSaveBom(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                <Icon value="💾" /> {t("บันทึกค่าแรงนี้กลับเข้า BOM (ราคากลาง/ชิ้น)", "Save this wage back to the BOM (standard rate / pc)")}
              </label>
              <p className="text-[10px] text-slate-400">{t("ค่าแรงต่อใบเติมให้จากราคากลาง", "Wage per piece is prefilled from the standard rate")} ({fmt(sendModal.rate)}/{t("ใบ", "pc")}) {t("แก้ได้ · ส่งงานแล้วจะเข้า “งานรอ QC” ให้รับเข้าชั้นต่อ", "editable · once submitted it goes to “Awaiting QC” to be shelved")}</p>
              {/* รายการปัญหาของสินค้า (ผูก Parent SKU — แชร์ทุกสี) */}
              <ParentIssuesPanel sku={sendModal.sku} editable />
            </div>
          );
        })()}
      </ERPModal>

      <BoardLineSettings open={lineSettingsOpen} onClose={() => setLineSettingsOpen(false)} />
      {botRulesOpen && <OrlBotSettings initialTab="test" onClose={() => { setBotRulesOpen(false); void loadBotLinked(); }} />}

      {/* ประวัติของเสีย (ตาม SKU) */}
      <ERPModal open={histOpen} onClose={() => setHistOpen(false)} size="lg" title={t("ประวัติของเสีย (ตาม SKU)", "Defect history (by SKU)")}
        footer={<button onClick={() => setHistOpen(false)} className="h-9 px-4 text-sm bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("ปิด", "Close")}</button>}>
        <div className="space-y-2">
          <input value={histSearch} onChange={(e) => setHistSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && loadHist(histSearch)} placeholder={t("ค้นหา SKU / ช่าง / สาเหตุ… (Enter)", "Search SKU / worker / reason… (Enter)")} className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <div className="max-h-[55vh] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500"><tr className="text-left">
                <th className="px-3 py-2 font-medium">{t("เลขใบ", "Doc no.")}</th><th className="px-3 py-2 font-medium">{t("เวลา", "Time")}</th><th className="px-3 py-2 font-medium">SKU</th>
                <th className="px-3 py-2 font-medium text-right">{t("จำนวน", "Qty")}</th><th className="px-3 py-2 font-medium">{t("สาเหตุ", "Reason")}</th><th className="px-3 py-2 font-medium">{t("ช่าง", "Worker")}</th><th className="px-3 py-2 font-medium">{t("ประเภท", "Type")}</th>
              </tr></thead>
              <tbody>
                {histRows.length === 0 ? <tr><td colSpan={7} className="text-center py-10 text-slate-400">{t("ยังไม่มีประวัติของเสีย", "No defect history yet")}</td></tr>
                : histRows.map((h) => (
                  <tr key={h.id} className="border-t border-slate-100">
                    <td className="px-3 py-1.5 font-mono text-[11px] text-slate-500">{h.defect_no ?? "—"}</td>
                    <td className="px-3 py-1.5 text-[11px] text-slate-400 whitespace-nowrap">{tsText(h.created_at)}</td>
                    <td className="px-3 py-1.5 font-mono text-[12px]">{h.sku ?? "—"}</td>
                    <td className="px-3 py-1.5 text-right font-medium">{fmt(Number(h.qty ?? 0))}</td>
                    <td className="px-3 py-1.5 text-rose-600">{h.defect_type ?? "—"}</td>
                    <td className="px-3 py-1.5 text-slate-500">{h.worker ?? "—"}</td>
                    <td className="px-3 py-1.5">{h.kind === "scrap" ? <span className="text-[10px] bg-slate-200 text-slate-600 rounded px-1.5 py-0.5">{t("ทิ้ง", "Scrap")}</span> : <span className="text-[10px] bg-rose-100 text-rose-700 rounded px-1.5 py-0.5">{t("เสีย", "Defect")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[11px] text-slate-400">{t("รวม", "Total")} {fmt(histRows.reduce((s, h) => s + Number(h.qty ?? 0), 0))} {t("ชิ้น", "pcs")} · {histRows.length} {t("รายการ", "items")}</div>
        </div>
      </ERPModal>

      {/* จัดการสาเหตุ */}
      <ERPModal open={reasonMgr} onClose={() => setReasonMgr(false)} size="sm" title={t("จัดการสาเหตุของเสีย", "Manage defect reasons")}
        footer={<button onClick={() => setReasonMgr(false)} className="h-9 px-4 text-sm bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("เสร็จ", "Done")}</button>}>
        <div className="space-y-2">
          {reasons.map((r) => (
            <div key={r.id} className="flex items-center gap-2">
              {/* รหัส D… ใช้ร่วมหน้าแพ็ค (การ์ดยิง *PK-Dxx) — เปลี่ยนชื่อได้ รหัสคงเดิม */}
              <span title={t("รหัสของเสีย ใช้ร่วมกับหน้าแพ็ค", "Defect code, shared with the packing page")} className="w-10 shrink-0 rounded bg-slate-100 py-1 text-center font-mono text-xs text-slate-600">{r.code ?? "—"}</span>
              <input value={r.name} onChange={(e) => editReason(r.id, e.target.value)} onBlur={(e) => saveReason(r.id, e.target.value)} className="flex-1 h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <button onClick={() => removeReason(r.id)} className="text-slate-400 hover:text-rose-600 px-1"><Icon value="🗑️" /></button>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
            <input value={newReason} onChange={(e) => setNewReason(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addReason()} placeholder={t("เพิ่มสาเหตุใหม่…", "New reason…")} className="flex-1 h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <button onClick={addReason} className="h-9 px-3 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("เพิ่ม", "Add")}</button>
          </div>
        </div>
      </ERPModal>

      {/* ส่งออก */}
      <ERPModal open={ship !== null} onClose={() => { setShip(null); void load(); }} size="sm" title={t("ส่งออกจากโกดัง QC", "Ship from QC warehouse")}
        footer={<><button onClick={() => setShip(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitShip} className="h-9 px-4 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("ยืนยันส่งออก", "Confirm ship")}</button></>}>
        {ship && (
          <div className="space-y-3">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{ship.sku_name}</b> · {ship.sku} · {fmt(Number(ship.qty))} {t("ชิ้น", "pcs")}</div>
            <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${shipMode === "sales_wh" ? "border-indigo-400 bg-indigo-50/60" : "border-slate-200"}`}>
              <input type="radio" name="sm" checked={shipMode === "sales_wh"} onChange={() => setShipMode("sales_wh")} /><span className="text-sm text-slate-700"><Icon value="🏬" /> {t("เข้าโกดังสำหรับขาย", "To a sales warehouse")}</span></label>
            {shipMode === "sales_wh" && (
              <div className="pl-7"><span className="text-[11px] text-slate-500">{t("เลือกโกดังปลายทาง", "Destination warehouse")}</span>
                <select value={shipWh} onChange={(e) => setShipWh(e.target.value)} className="w-full h-10 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}</select></div>)}
            <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${shipMode === "sell" ? "border-indigo-400 bg-indigo-50/60" : "border-slate-200"}`}>
              <input type="radio" name="sm" checked={shipMode === "sell"} onChange={() => setShipMode("sell")} /><span className="text-sm text-slate-700"><Icon value="💰" /> {t("ส่งออกเพื่อขายเลย", "Ship to sell now")}</span></label>
          </div>
        )}
      </ERPModal>

      {/* ย้ายไปของเสีย */}
      <ERPModal open={toDefect !== null} onClose={() => { setToDefect(null); void load(); }} size="sm" title={t("ย้ายไปชั้นของเสีย", "Move to defect shelf")}
        footer={<><button onClick={() => setToDefect(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitToDefect} className="h-9 px-4 text-sm bg-rose-600 text-white rounded-lg hover:bg-rose-700">{t("ยืนยัน", "Confirm")}</button></>}>
        {toDefect && (
          <div className="space-y-3">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{toDefect.sku_name}</b> · {t("มีในชั้น", "On shelf")} {fmt(Number(toDefect.qty))} {t("ชิ้น", "pcs")}</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="text-[11px] text-rose-600 font-medium">{t("จำนวนที่เสีย", "Defect qty")}</span>
                <input type="number" min={0} max={Number(toDefect.qty)} value={tdQty} onChange={(e) => setTdQty(Number(e.target.value))} className="w-full h-10 mt-0.5 px-2 text-right text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500" /></label>
              <label className="block"><span className="text-[11px] text-slate-500">{t("สาเหตุ", "Reason")}</span>
                <select value={tdReason} onChange={(e) => setTdReason(e.target.value)} className="w-full h-10 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-rose-400">
                  {reasons.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            </div>
          </div>
        )}
      </ERPModal>

      {/* ส่งซ่อม */}
      <ERPModal open={repair !== null} onClose={() => { setRepair(null); void load(); }} size="sm" title={t("ส่งซ่อม", "Send to repair")}
        footer={<><button onClick={() => setRepair(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitRepair} className="h-9 px-4 text-sm bg-amber-500 text-white rounded-lg hover:bg-amber-600">{t("ส่งซ่อม", "Send to repair")}</button></>}>
        {repair && (
          <div className="space-y-3">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{repair.sku_name}</b> · {fmt(Number(repair.qty))} {t("ชิ้น", "pcs")}{repair.reason ? <> · <Icon value="⚠️" /> {repair.reason}</> : ""}</div>
            <label className="block"><span className="text-[11px] text-slate-500">{t("ช่างที่ซ่อม (แผนก / ช่างรายคน)", "Repaired by (department / worker)")}</span>
              <div className="mt-0.5">
                <SearchableSelect value={repairBy} onChange={setRepairBy} placeholder={t("— เลือกช่าง/แผนก —", "— Pick worker / department —")}
                  options={[
                    ...(repairBy && ![...repairDepts.map((d) => d.name), ...craftsmen.map((c) => c.name)].includes(repairBy) ? [{ value: repairBy, label: repairBy, searchText: repairBy }] : []),
                    ...repairDepts.map((d) => ({ value: d.name, label: d.name, searchText: d.name })),
                    ...craftsmen.map((c) => ({ value: c.name, label: `${c.code ? `[${c.code}] ` : ""}${c.name}`, searchText: `${c.code ?? ""} ${c.name}` })),
                  ]} />
              </div>
              <span className="text-[10px] text-slate-400">{t("ค่าเริ่มต้น = คนที่ส่งมา", "Default = who sent it")} ({repair.worker ?? "—"})</span></label>
          </div>
        )}
      </ERPModal>

      {/* รับจากซ่อม */}
      <ERPModal open={fromRepair !== null} onClose={() => { setFromRepair(null); void load(); }} size="sm" title={t("รับจากซ่อม", "Receive from repair")}
        footer={<><button onClick={() => setFromRepair(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitFromRepair} className="h-9 px-4 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">{t("ยืนยัน", "Confirm")}</button></>}>
        {fromRepair && (
          <div className="space-y-3">
            <div className="text-[12px] text-slate-500"><b className="text-slate-700">{fromRepair.sku_name}</b> · {t("กำลังซ่อม", "Repairing")} {fmt(Number(fromRepair.qty))} {t("ชิ้น", "pcs")}</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="text-[11px] text-emerald-600 font-medium"><Icon value="✅" /> {t("ซ่อมได้", "Repaired")}</span>
                <input type="number" min={0} max={Number(fromRepair.qty)} value={frGood} onChange={(e) => setFrGood(Number(e.target.value))} className="w-full h-10 mt-0.5 px-2 text-right text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500" /></label>
              <label className="block"><span className="text-[11px] text-rose-600 font-medium"><Icon value="🗑️" /> {t("ซ่อมไม่ได้ (ทิ้ง)", "Can not repair (scrap)")}</span>
                <input type="number" min={0} max={Number(fromRepair.qty)} value={frScrap} onChange={(e) => setFrScrap(Number(e.target.value))} className="w-full h-10 mt-0.5 px-2 text-right text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500" /></label>
            </div>
            <label className="block"><span className="text-[11px] text-slate-500">{t("ของที่ซ่อมได้ → เก็บที่ชั้น", "Repaired items → store on shelf")}</span>
              <select value={frShelf} onChange={(e) => setFrShelf(e.target.value)} className="w-full h-10 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500">
                {storeShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </div>
        )}
      </ERPModal>

      {/* รายละเอียด */}
      <ERPModal open={detail !== null} onClose={() => setDetail(null)} size="sm" title={t("รายละเอียด", "Details")}
        footer={<button onClick={() => setDetail(null)} className="h-9 px-4 text-sm bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("ปิด", "Close")}</button>}>
        {detail && (() => {
          const d = detail.kind === "queue" ? detail.card : detail.item;
          const name = detail.kind === "queue" ? detail.card.name : detail.item.sku_name;
          const rows: [string, string][] = [[t("สินค้า", "Product"), name ?? "—"], ["SKU", d.sku ?? "—"], [t("เลขใบผลิต", "MO no."), d.mo_no ?? "—"], [t("ช่างผลิต", "Worker"), d.worker ?? "—"]];
          if (detail.kind === "queue") rows.push([t("เหลือรับเข้า", "Left to receive"), `${fmt(detail.card.remaining)} ${t("ชิ้น", "pcs")}`],
            [t("วันรับเข้า (ช่างส่งล่าสุด)", "Received (last submit)"), detail.card.received_at ? (dueText(String(detail.card.received_at).slice(0, 10)) ?? "—") : "—"],
            [t("กำหนดส่ง", "Due date"), dueText(detail.card.due_date) ?? "—"]);
          else { rows.push([t("จำนวน", "Qty"), `${fmt(Number(detail.item.qty))} ${t("ชิ้น", "pcs")}`], [t("วันรับเข้า", "Received"), detail.item.created_at ? tsText(String(detail.item.created_at)) : "—"], [t("อยู่ที่ชั้น", "Shelf"), detail.shelf.name], [t("ที่มา", "Source"), sourceLabel(detail.item.source)]);
            if (detail.shelf.kind === "defect") rows.push([t("สาเหตุ", "Reason"), detail.item.reason ?? "—"], [t("สถานะซ่อม", "Repair status"), detail.item.status === "repairing" ? `${t("กำลังซ่อม", "Repairing")} (${detail.item.repair_by})` : t("รอดำเนินการ", "Pending")]); }
          return (
            <div className="space-y-3">
              <div className="flex items-center gap-3"><Thumb k={d.image_key} color={prodColor(d.sku)} size={56} /><div className="text-sm font-semibold text-slate-800">{name}</div></div>
              <div className="space-y-1.5">{rows.map(([k, v]) => (<div key={k} className="flex justify-between gap-3 text-sm border-b border-slate-50 py-1 last:border-0"><span className="text-slate-400">{k}</span><span className="text-slate-700 font-medium text-right">{v}</span></div>))}</div>
              {skuHist.length > 0 && (
                <div className="pt-1 border-t border-slate-100">
                  <div className="text-[11px] text-slate-500 mb-1.5"><Icon value="📋" /> {t("ประวัติของเสีย — SKU นี้", "Defect history — this SKU")} ({skuHist.length})</div>
                  <div className="space-y-1 max-h-40 overflow-auto">
                    {skuHist.map((h) => (
                      <div key={h.id} className="text-[12px] flex items-center justify-between gap-2 rounded-md bg-rose-50/50 border border-rose-100 px-2 py-1">
                        <span className="text-rose-700 truncate"><Icon value="⚠️" /> {h.defect_type ?? "—"}{h.kind === "scrap" ? ` (${t("ทิ้ง", "scrap")})` : ""}</span>
                        <span className="text-slate-500 whitespace-nowrap"><Icon value="👷" /> {h.worker ?? "—"} · {fmt(Number(h.qty ?? 0))} · {tsText(h.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* รายการปัญหาของสินค้า (ผูก Parent SKU — แชร์ทุกสี) เพิ่ม/ลบได้ */}
              <ParentIssuesPanel sku={d.sku} editable />
              {detail.kind === "item" && detail.shelf.kind === "store" && (
                <div className="pt-1 border-t border-slate-100 space-y-2">
                  <div><div className="text-[11px] text-slate-500 mb-1.5"><Icon value="📦" /> {t("ย้ายเข้าชั้น", "Move to shelf")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {storeShelves.filter((s) => s.id !== detail.shelf.id).map((s) => (<button key={s.id} onClick={() => { void moveItem(detail.item, s.id); setDetail(null); }} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50"><Icon value="🗄️" /> {s.name}</button>))}
                      {storeShelves.filter((s) => s.id !== detail.shelf.id).length === 0 && <span className="text-[11px] text-slate-400">{t("ไม่มีชั้นอื่น", "No other shelf")}</span>}
                    </div></div>
                  <button onClick={() => returnQueue(detail.item)} className="w-full text-[12px] px-2.5 py-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"><Icon value="↩️" /> {t("ย้ายกลับไปงานรอ QC (กรณีรับผิด)", "Move back to Awaiting QC (received by mistake)")}</button>
                </div>
              )}
              {/* การส่งงานนี้ยังไม่ได้ลงวันที่/ค่าแรง — เติมได้ตรงนี้เลย */}
              {detail.kind === "queue" && pendSub && (
                <div className="pt-1 border-t border-slate-100">
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 space-y-2">
                    <div className="text-[12px] text-amber-800 font-medium"><Icon value="⚠️" /> {t("ยังไม่ได้ลงวันที่ส่ง/ค่าแรงของงานนี้", "Submit date / wage not entered for this job")} ({fmt(pendSub.qty)} {t("ใบ", "pcs")})</div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <input type="date" value={pendDate} onChange={(e) => setPendDate(e.target.value)} className="h-8 px-2 text-sm border border-amber-300 rounded-lg" />
                      <input type="number" min={0} step="any" value={pendRate} onChange={(e) => setPendRate(e.target.value)} placeholder={t("฿/ใบ", "฿/pc")}
                        className="w-20 h-8 px-2 text-sm text-right border border-amber-300 rounded-lg" />
                      <span className="text-[11px] text-amber-700">= ฿{fmt(Math.round((Number(pendRate) || 0) * pendSub.qty * 100) / 100)}</span>
                      <button disabled={pendBusy || !(Number(pendRate) > 0)} onClick={() => void savePendSub()}
                        className="ml-auto h-8 px-3 text-xs font-medium bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-40">{pendBusy ? t("บันทึก…", "Saving…") : <><Icon value="💾" /> {t("ลงข้อมูล", "Save")}</>}</button>
                    </div>
                    <p className="text-[10px] text-amber-700/80">{t("ไม่ลงตอนนี้ก็ได้ — รายการจะค้างอยู่ที่ ตารางส่งงาน → แท็บ", "You can skip this now — it stays in Submissions table → tab")} “<Icon value="⏳" /> {t("ยังไม่ครบ", "Incomplete")}”</p>
                  </div>
                </div>
              )}
              {detail.kind === "queue" && (
                <div className="pt-1 border-t border-slate-100 space-y-2">
                  <div><div className="text-[11px] text-slate-500 mb-1.5"><Icon value="📦" /> {t("รับเข้าชั้น", "Receive onto shelf")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {storeShelves.map((s) => (<button key={s.id} onClick={() => { const card = detail.card; setDetail(null); openReceive(card, s); }} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50"><Icon value="🗄️" /> {s.name}</button>))}
                      {storeShelves.length === 0 && <span className="text-[11px] text-rose-500">{t("ยังไม่มีชั้นเก็บ", "No storage shelf yet")}</span>}
                    </div></div>
                  <button onClick={() => { const c = detail.card; setDetail(null); setReturnWo(c); }} className="w-full text-[12px] px-2.5 py-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"><Icon value="↩️" /> {t("คืนงานกลับให้ช่าง (รับผิด / ต้องแก้ใหม่)", "Return to worker (wrong receive / needs redo)")}</button>
                </div>
              )}
              {/* แก้ของที่ใส่เข้าชั้นเอง (ไม่ได้มาจากใบจ่ายงาน) */}
              {detail.kind === "item" && detail.shelf.kind === "store" && !detail.item.wo_id && detail.item.status === "good" && (
                <div className="pt-1 border-t border-slate-100">
                  {editItem?.id === detail.item.id ? (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-2.5 py-2 space-y-2">
                      <div className="text-[12px] font-medium text-blue-800"><Icon value="✏️" /> {t("แก้รายการ (ของที่ใส่เข้าชั้นเอง)", "Edit item (manually added)")}</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="text-[11px] text-slate-500">{t("จำนวน (ชิ้น)", "Qty (pcs)")}
                          <input type="number" min={1} value={editItem.qty} onChange={(e) => setEditItem({ ...editItem, qty: e.target.value })}
                            className="mt-0.5 w-full h-8 px-2 text-sm text-right border border-slate-300 rounded-lg bg-white" /></label>
                        <label className="text-[11px] text-slate-500">{t("รหัสสินค้า (SKU)", "Product code (SKU)")}
                          <input value={editItem.sku} onChange={(e) => setEditItem({ ...editItem, sku: e.target.value })}
                            className="mt-0.5 w-full h-8 px-2 text-sm font-mono border border-slate-300 rounded-lg bg-white" /></label>
                        <label className="text-[11px] text-slate-500 col-span-2">{t("แหล่งที่มา", "Source")}
                          <select value={editItem.source} onChange={(e) => setEditItem({ ...editItem, source: e.target.value })}
                            className="mt-0.5 w-full h-8 px-2 text-sm border border-slate-300 rounded-lg bg-white">
                            {!sources.some((o) => o.name === editItem.source) && <option value={editItem.source}>{editItem.source || "—"}</option>}
                            {sources.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}
                          </select></label>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button disabled={editItemBusy} onClick={() => setEditItem(null)} className="h-8 px-3 text-xs border border-slate-200 bg-white rounded-lg text-slate-600">{t("ยกเลิก", "Cancel")}</button>
                        <button disabled={editItemBusy || !(num(editItem.qty) > 0) || !editItem.sku.trim()} onClick={() => void saveEditItem()}
                          className="h-8 px-3 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40">{editItemBusy ? t("กำลังบันทึก…", "Saving…") : `✓ ${t("บันทึกการแก้ไข", "Save changes")}`}</button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={() => setEditItem({ id: detail.item.id, qty: String(detail.item.qty), sku: detail.item.sku ?? "", source: detail.item.source ?? "" })}
                      className="w-full text-[12px] px-2.5 py-1.5 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50"><Icon value="✏️" /> {t("แก้จำนวน / รหัสสินค้า (ลงผิด)", "Fix qty / product code (entered wrong)")}</button>
                  )}
                </div>
              )}
              {detail.kind === "item" && detail.shelf.kind === "store" && !!detail.item.wo_id && (
                <p className="text-[10px] text-slate-400">{t("ของชิ้นนี้รับมาจากใบจ่ายงาน — ถ้ารับผิดจำนวน กด “ย้ายกลับไปงานรอ QC” แล้วรับเข้าใหม่", "This came from a work order — if the qty is wrong, press “Move back to Awaiting QC” and receive again")}</p>
              )}
              {/* ลบทิ้งถาวร — เฉพาะแอดมิน (ของทดสอบ/ลงผิด) */}
              {detail.kind === "item" && isAdmin && (
                <div className="pt-1 border-t border-slate-100">
                  <button disabled={delItemBusy} onClick={() => void deleteQcItem(detail.item)}
                    className="w-full text-[12px] px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50">
                    {delItemBusy ? t("กำลังลบ…", "Deleting…") : <><Icon value="🗑" /> {t("ลบรายการนี้ถาวร (แอดมิน)", "Delete permanently (admin)")}</>}
                  </button>
                  <p className="text-[10px] text-slate-400 mt-1">{t("ใช้กับของทดสอบ/ลงผิดเท่านั้น · ลบแล้วยอด “ดึงเข้า QC” ของใบจ่ายงานจะคืนให้ · มีบันทึกประวัติว่าใครลบ", "Only for test / wrong entries · the work order gets its “pulled into QC” count back · who deleted it is logged")}</p>
                </div>
              )}
              {detail.kind === "item" && detail.shelf.kind === "defect" && (
                <div className="pt-1 border-t border-slate-100">
                  {detail.item.status === "repairing" ? (
                    <div className="flex gap-1.5">
                      <button onClick={() => { const it = detail.item; setDetail(null); openFromRepair(it); }} className="flex-1 text-[12px] px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"><Icon value="📥" /> {t("รับจากซ่อม", "Receive from repair")}</button>
                      <button onClick={() => { const it = detail.item; setDetail(null); void cancelRepair(it); }} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">{t("ยกเลิกซ่อม", "Cancel repair")}</button>
                    </div>
                  ) : (
                    <button onClick={() => { const it = detail.item; setDetail(null); openRepair(it); }} className="w-full text-[12px] px-2.5 py-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"><Icon value="🔧" /> {t("ส่งซ่อม", "Send to repair")}</button>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </ERPModal>

      {/* ใส่ของเข้าชั้นเอง (ยอดยกมา/ไม่ได้มาจากผลิต) */}
      <ERPModal open={addOpen} onClose={() => setAddOpen(false)} size="md" title={t("ใส่ของเข้าชั้น", "Add to shelf")}
        footer={<><button onClick={() => setAddOpen(false)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitAddManual} className="h-9 px-4 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{addMode === "bulk" ? t("นำเข้า", "Import") : t("เพิ่มของ", "Add item")}</button></>}>
        <div className="space-y-3">
          <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5 w-fit">
            <button onClick={() => setAddMode("single")} className={`h-8 px-3 text-sm rounded-md ${addMode === "single" ? "bg-white shadow-sm font-medium text-slate-800" : "text-slate-500"}`}>{t("ทีละรายการ", "One at a time")}</button>
            <button onClick={() => setAddMode("bulk")} className={`h-8 px-3 text-sm rounded-md ${addMode === "bulk" ? "bg-white shadow-sm font-medium text-slate-800" : "text-slate-500"}`}>{t("นำเข้าหลายรายการ", "Import many")}</button>
          </div>
          {addPickShelf ? (
            <label className="block"><span className="text-[11px] text-slate-500">{t("ชั้นปลายทาง", "Destination shelf")}</span>
              <select value={addShelfId} onChange={(e) => setAddShelfId(e.target.value)} className="w-full h-10 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {storeShelves.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          ) : (
            <div className="text-[12px] text-slate-500">{t("ชั้นปลายทาง", "Destination shelf")}: <b className="text-slate-700">{shelves.find((s) => s.id === addShelfId)?.name ?? "—"}</b></div>
          )}
          <div>
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[11px] text-slate-500">{t("ที่มา", "Source")}</span>
              <button onClick={() => setSourceMgr(true)} className="text-[10px] text-slate-500 hover:text-slate-700 border border-slate-200 bg-white rounded px-1.5 py-0.5"><Icon value="⚙️" /> {t("จัดการที่มา", "Manage sources")}</button>
            </div>
            <select value={addSource} onChange={(e) => setAddSource(e.target.value)} className="w-full h-10 px-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
              {sources.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}
            </select>
          </div>
          {addMode === "single" ? (
            <>
              <div><span className="text-[11px] text-slate-500">{t("สินค้า", "Product")}</span><div className="mt-0.5"><SkuPicker value={addSku} onChange={setAddSku} /></div></div>
              <label className="block"><span className="text-[11px] text-slate-500">{t("จำนวน", "Qty")}</span>
                <input type="number" min={1} value={addQty} onChange={(e) => setAddQty(Number(e.target.value))} className="w-full h-10 mt-0.5 px-2 text-right text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" /></label>
            </>
          ) : (
            <label className="block"><span className="text-[11px] text-slate-500">{t("วาง SKU ทีละบรรทัด (รูปแบบ:", "Paste one SKU per line (format:")} <b>{t("SKU, จำนวน", "SKU, qty")}</b>)</span>
              <textarea value={addBulk} onChange={(e) => setAddBulk(e.target.value)} rows={6} placeholder={"LEA-SAF-001, 10\nFAB-N372-08, 25"} className="w-full mt-0.5 px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <span className="text-[11px] text-slate-400">{t("คั่นด้วยจุลภาคหรือ Tab · ระบบดึงชื่อสินค้าจาก SKU ให้อัตโนมัติ", "Separate with a comma or Tab · product names are filled from the SKU")}</span></label>
          )}
        </div>
      </ERPModal>

      {/* จัดการที่มา */}
      <ERPModal open={sourceMgr} onClose={() => setSourceMgr(false)} size="sm" title={t("จัดการที่มา", "Manage sources")}
        footer={<button onClick={() => setSourceMgr(false)} className="h-9 px-4 text-sm bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("เสร็จ", "Done")}</button>}>
        <div className="space-y-2">
          {sources.map((s) => (
            <div key={s.id} className="flex items-center gap-2">
              <input value={s.name} onChange={(e) => editSource(s.id, e.target.value)} onBlur={(e) => saveSource(s.id, e.target.value)} className="flex-1 h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <button onClick={() => removeSource(s.id)} className="text-slate-400 hover:text-rose-600 px-1"><Icon value="🗑️" /></button>
            </div>
          ))}
          {sources.length === 0 && <div className="text-center text-xs text-slate-300 py-3">{t("ยังไม่มีที่มา", "No sources yet")}</div>}
          <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
            <input value={newSource} onChange={(e) => setNewSource(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addSourceItem()} placeholder={t("เพิ่มที่มาใหม่…", "New source…")} className="flex-1 h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <button onClick={addSourceItem} className="h-9 px-3 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("เพิ่ม", "Add")}</button>
          </div>
        </div>
      </ERPModal>

      {/* เพิ่ม/แก้ชั้น */}
      <ERPModal open={shelfModal !== null} onClose={() => setShelfModal(null)} size="sm" title={shelfModal?.mode === "edit" ? t("แก้ชั้น", "Edit shelf") : t("เพิ่มชั้นใหม่", "New shelf")}
        footer={<><button onClick={() => setShelfModal(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={submitShelf} className="h-9 px-4 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("บันทึก", "Save")}</button></>}>
        <div className="space-y-3">
          <label className="block"><span className="text-[11px] text-slate-500">{t("ชื่อชั้น", "Shelf name")}</span>
            <input value={shelfName} onChange={(e) => setShelfName(e.target.value)} autoFocus className="w-full h-10 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" /></label>
          <div><span className="text-[11px] text-slate-500">{t("ประเภทชั้น", "Shelf type")}</span>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <button onClick={() => setShelfKind("store")} className={`p-2.5 rounded-lg border text-sm ${shelfKind === "store" ? "border-indigo-400 bg-indigo-50/60 text-indigo-700" : "border-slate-200 text-slate-600"}`}><Icon value="🗄️" /> {t("ชั้นเก็บปกติ", "Normal shelf")}</button>
              <button onClick={() => setShelfKind("defect")} className={`p-2.5 rounded-lg border text-sm ${shelfKind === "defect" ? "border-rose-400 bg-rose-50/60 text-rose-700" : "border-slate-200 text-slate-600"}`}><Icon value="🛠️" /> {t("ชั้นของเสีย", "Defect shelf")}</button>
            </div></div>
          <div><span className="text-[11px] text-slate-500">{t("ชั้นวางในผัง 3D (แตะในภาพแดชบอร์ด = กรองชั้นนี้)", "Shelf in the 3D plan (tap it on the dashboard to filter)")}</span>
            <div className="mt-1 flex items-center gap-2">
              <button type="button" onClick={() => setHolderPick(true)} className="h-9 flex-1 truncate rounded-lg border border-slate-200 px-3 text-left text-sm text-slate-700 hover:bg-slate-50">
                <Icon value="🗺️" /> {shelfHolder ? (shelfHolderLabel || "…") : t("เลือกจากผัง 3D…", "Pick from the 3D plan…")}</button>
              {shelfHolder && <button type="button" onClick={() => { setShelfHolder(null); setShelfHolderLabel(""); }} className="h-9 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-500 hover:bg-slate-50" title={t("ยกเลิกการผูก", "Unlink")}>✕</button>}
            </div>
            <span className="mt-0.5 block text-[11px] text-slate-400">{t("กดช่องไหนของชั้นวางก็ได้ ระบบผูกทั้งชั้นวาง", "Tap any slot of the shelf — the whole shelf is linked")}</span></div>
          <label className="block"><span className="text-[11px] text-slate-500">{t("ความจุ (จำนวนรายการ · ไม่ใส่ = ไม่ระบายสีความแน่น)", "Capacity (items · empty = no fill colour)")}</span>
            <input type="number" min={1} inputMode="numeric" value={shelfCap} onChange={(e) => setShelfCap(e.target.value)} placeholder="20" className="w-full h-10 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" /></label>
        </div>
      </ERPModal>
      {holderPick && <WarehouseBinPickerModal open onClose={() => setHolderPick(false)} onPick={(code) => void pickHolderCode(code)} title={t("เลือกชั้นวางของชั้นนี้จากผัง 3D", "Pick this shelf's rack from the 3D plan")} />}

      {/* ลบชั้น */}
      <ERPModal open={delShelf !== null} onClose={() => setDelShelf(null)} size="sm" title={t("ลบชั้น", "Delete shelf")}
        footer={<><button onClick={() => setDelShelf(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={confirmDelShelf} className="h-9 px-4 text-sm bg-rose-600 text-white rounded-lg hover:bg-rose-700">{t("ลบ", "Delete")}</button></>}>
        <p className="text-sm text-slate-600">{t("ต้องการลบ", "Delete")} <b>{delShelf?.name}</b> {t("ใช่ไหม (ต้องไม่มีของในชั้น)", "? (the shelf must be empty)")}</p>
      </ERPModal>
    </div>
  );
}
