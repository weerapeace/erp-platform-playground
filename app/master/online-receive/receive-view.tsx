"use client";

/**
 * หน้ารับสินค้าเข้า (ออนไลน์) — ตัวหน้าจอ (page.tsx บางที่สุด)
 *   ตะกร้า 2 แบบ (ไม่ปนกันเพราะบันทึกคนละทาง):
 *     ① ตะกร้าโอน — ใบสั่งงาน + ของค้างในคลังสินค้าสำเร็จ → POST /api/online-stock/adjust {action:"transfer"} WH-FG → WH-ONLINE
 *        (note ต่อบรรทัด = เลขใบสั่งงาน · ย้อน = โอนกลับทั้งชุด undo_of) · สิทธิ์ stock.adjust
 *     ② ตะกร้ารับตามใบสั่งซื้อ — ของกลาง useReceiveCart (แนบใบรับ+บิล · 1 ใบสั่งซื้อ = 1 ใบรับ) · คลังเริ่มต้น = WH-ONLINE
 *        (ใบที่ระบุคลังไว้ API ใช้คลังนั้นเสมอ) · แก้/ลบใบรับ = GrDetailModal เดิม (ลิงก์ประวัติรับ)
 *   PC: ตะกร้าแผงขวาติดจอ · มือถือ: แถบล่าง → ป๊อปตะกร้า
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ScanInput } from "@/components/scan-input";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { LineGroupSetup } from "@/components/line-group-setup";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { HoverPreview } from "@/components/hover-image";
import { useReceiveCart, ReceiveCartMeta, ReceiveAttachBox, ReceiveCartRows, type ReceiveCartItem } from "@/components/receive-line-modal/receive-cart";
import type { ReceiveInput } from "@/components/receive-line-modal";
import { clampQty, matchScan, onlineReceiveMoState, onlineReceiveMoInState, type OnlineReceiveMoState } from "@/lib/online-receive";

type Brand = { id: string; name: string; name_en: string | null; color: string | null };
type Wh = { id: string; code: string; name: string };
type MoRow = { mo_id: string; mo_no: string; status: string | null; created_at: string; sku_id: string; code: string; name: string; image_url: string | null; brand_id: string | null;
  ordered: number; qc_good: number; online_in: number; fg_available: number; online_now: number; ready: number; qc_pending: number };
type FgRow = { sku_id: string; code: string; name: string; image_url: string | null; brand_id: string | null; fg_available: number; online_now: number };
type Batch = { batch: string; at: string; actor: string | null; undone: boolean; kind?: "qc" | "transfer"; receipt_id?: string; bad?: number; source?: string; to_online?: boolean; presale?: boolean; checked?: boolean; lines: { sku_id: string; code: string; name: string; qty: number; mo_no: string | null }[] };
/** เปิดขายแล้ว รอ QC ตรวจ (ใบรับ presale ที่ยังไม่ตรวจ) */
type PresaleRow = { receipt_id: string; at: string; mo_id: string; mo_no: string; sku_id: string; code: string; name: string; qty: number; source: string; actor: string | null; image_url: string | null; brand_id: string | null; online_now: number; trial?: boolean };
/** 🧪 ใบทดลอง (ไลน์ขึ้นต้น "ทดลอง" / หน้าเว็บโหมดทดลอง) — ไม่แตะสต็อก */
type TrialRow = { receipt_id: string; at: string; actor: string | null; mo_id: string; mo_no: string; code: string; name: string; good: number; bad: { reason: string; qty: number }[];
  to_online: boolean; presale: boolean; check: { good: number; bad: { reason: string; qty: number }[] } | null; source: string; sample: boolean; attachments: string[] };
type Data = { brands: Brand[]; warehouses: { online: Wh; fg: Wh }; mo: MoRow[]; fg: FgRow[]; poLineIds: string[]; recent: Batch[]; presale?: PresaleRow[] };
type MoFilter = OnlineReceiveMoState | "all" | "presale";
type PendItem = ReceiveCartItem & { item_sku_id: string | null; expected_date: string | null; days_remaining: number | null; line_status: string };
type Tab = "mo" | "po" | "fg" | "done" | "trial";
type QcForm = { good: string; bad: { reason: string; qty: string }[]; toOnline: boolean; mode?: "presale" | "checked" };
type CartLine = { key: string; kind: "mo" | "fg"; sku_id: string; mo_no: string | null; code: string; name: string; image_url: string | null; qty: number; max: number };

const BRAND_KEY = "online_receive_brand", MO_STATE_KEY = "online_receive_mo_state";
const EMPTY_INPUT: ReceiveInput = { recv: "0", def: "0" };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export function OnlineReceiveView() {
  const t = useT();
  const toast = useToast();
  const canTransfer = usePermission("stock.adjust");
  const canReceivePo = usePermission("products.edit");
  const canQc = usePermission("qc.receive");
  const isAdmin = usePermission("admin.users");
  const [data, setData] = useState<Data | null>(null);
  const [po, setPo] = useState<PendItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("mo");
  const [brand, setBrand] = useState<string>("");          // "" = ทั้ง 2 แบรนด์ · จำในเครื่อง
  const [moState, setMoState] = useState<MoFilter>("ready");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [poInputs, setPoInputs] = useState<Record<string, ReceiveInput>>({});
  const [saving, setSaving] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);       // มือถือ: ป๊อปตะกร้า
  const [undoTarget, setUndoTarget] = useState<Batch | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [qcTarget, setQcTarget] = useState<MoRow | null>(null);    // ป๊อป รับ + ผ่าน QC (ไล่ขั้น)
  const [qcForm, setQcForm] = useState<QcForm>({ good: "0", bad: [], toOnline: true });
  const [qcSaving, setQcSaving] = useState(false);
  const [reasons, setReasons] = useState<string[] | null>(null);
  const [chkTarget, setChkTarget] = useState<PresaleRow | null>(null);   // ป๊อปตรวจ QC ใบที่เปิดขายไปแล้ว
  const [chkForm, setChkForm] = useState<QcForm>({ good: "0", bad: [], toOnline: true });
  const [chkSaving, setChkSaving] = useState(false);
  const [trialMode, setTrialMode] = useState(false);             // 🧪 โหมดทดลองหน้าเว็บ (ข้อเสนอ 4) — กดรับ/เปิดขาย/ตรวจ ไม่แตะสต็อก
  const [trialRows, setTrialRows] = useState<TrialRow[]>([]);
  const [trialClearAll, setTrialClearAll] = useState(false);
  const [lineOpen, setLineOpen] = useState(false);              // ตั้งค่ากลุ่มไลน์บอทรับของ (แอดมิน)   // แถบหลังบันทึก (ลิงก์ส่งยอดขึ้นร้าน)
  const rc = useReceiveCart();

  useEffect(() => {
    const b = localStorage.getItem(BRAND_KEY); if (b !== null) setBrand(b);
    const s = localStorage.getItem(MO_STATE_KEY); if (s === "ready" || s === "qc_pending" || s === "with_worker" || s === "done" || s === "all" || s === "presale") setMoState(s);
    const qs = new URLSearchParams(window.location.search).get("state"); if (qs === "presale") { setMoState("presale"); setTab("mo"); }
    if (new URLSearchParams(window.location.search).get("line") === "1") setLineOpen(true);
    if (new URLSearchParams(window.location.search).get("tab") === "trial") setTab("trial");   // ลิงก์จากบอทไลน์ (ทดลอง)   // จากเมนู "บอทไลน์รับของ"
  }, []);
  const changeBrand = (v: string) => { setBrand(v); localStorage.setItem(BRAND_KEY, v); };
  const changeMoState = (v: MoFilter) => { setMoState(v); localStorage.setItem(MO_STATE_KEY, v); };

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const [j, pj] = await Promise.all([
        apiFetch("/api/online-stock/receive").then((r) => r.json()),
        apiFetch("/api/purchasing/receivable").then((r) => r.json()).catch(() => ({ data: [] })),
      ]);
      if (j.error) throw new Error(j.error);
      const d = j as Data;
      setData(d);
      const ids = new Set(d.poLineIds);
      setPo(((pj.data ?? []) as PendItem[]).filter((p) => ids.has(p.id)));
    } catch (e) { setErr((e as Error).message ?? String(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // ตะกร้ารับตามใบสั่งซื้อ: คลังเริ่มต้น = คลังออนไลน์ (ใบที่ระบุคลังไว้ API ใช้คลังนั้นเสมอ)
  const onlineWh = data?.warehouses.online;
  useEffect(() => { if (onlineWh && !rc.wh) rc.setWh({ id: onlineWh.id, code: onlineWh.code, name: onlineWh.name }); }, [onlineWh, rc]);

  const brandMap = useMemo(() => new Map((data?.brands ?? []).map((b) => [b.id, b])), [data]);
  const brandName = (id: string | null) => { const b = id ? brandMap.get(id) : null; return b ? t(b.name, b.name_en || b.name) : ""; };
  const skuBrand = useMemo(() => {   // ใบสั่งซื้อไม่มี brand_id ในข้อมูล → เดาจาก SKU ที่รู้จักในใบสั่งงาน/คลังสำเร็จ
    const m = new Map<string, string | null>();
    for (const r of data?.mo ?? []) m.set(r.sku_id, r.brand_id);
    for (const r of data?.fg ?? []) m.set(r.sku_id, r.brand_id);
    return m;
  }, [data]);
  const ql = q.trim().toLowerCase();
  const hit = (...vals: (string | null | undefined)[]) => !ql || vals.some((v) => (v ?? "").toLowerCase().includes(ql));
  const inBrand = (id: string | null | undefined) => !brand || id === brand;

  const moCounts = useMemo(() => {
    const c = { ready: 0, qc_pending: 0, with_worker: 0, done: 0, all: 0 };
    for (const r of data?.mo ?? []) {
      if (!inBrand(r.brand_id)) continue;
      for (const k of ["ready", "qc_pending", "with_worker", "done"] as const) if (onlineReceiveMoInState(r, k)) c[k] += 1;
      c.all += 1;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, brand]);
  const presaleRows = useMemo(() => (data?.presale ?? []).filter((r) => inBrand(r.brand_id) && hit(r.mo_no, r.code, r.name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
    , [data, brand, ql]);
  const moRows = useMemo(() => (data?.mo ?? []).filter((r) => inBrand(r.brand_id) && moState !== "presale" && (moState === "all" || onlineReceiveMoInState(r, moState)) && hit(r.mo_no, r.code, r.name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
    , [data, brand, moState, ql]);
  const fgRows = useMemo(() => (data?.fg ?? []).filter((r) => inBrand(r.brand_id) && hit(r.code, r.name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
    , [data, brand, ql]);
  const poRows = useMemo(() => po.filter((p) => (!brand || !p.item_sku_id || !skuBrand.has(p.item_sku_id) || skuBrand.get(p.item_sku_id) === brand) && hit(p.po_no, p.code, p.item_name, p.seller_name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
    , [po, brand, ql, skuBrand]);
  const recent = data?.recent ?? [];

  // ── ตะกร้าโอน ──
  const cartLines = Object.values(cart);
  const poCart = po.filter((p) => num(poInputs[p.id]?.recv) > 0 || num(poInputs[p.id]?.def) > 0);
  const cartCount = cartLines.length + poCart.length;
  const addLine = (l: Omit<CartLine, "qty">, qty: number) => setCart((c) => ({ ...c, [l.key]: { ...l, qty: clampQty(qty, l.max) } }));
  const setLineQty = (key: string, qty: number) => setCart((c) => (c[key] ? { ...c, [key]: { ...c[key], qty: clampQty(qty, c[key].max) } } : c));
  const removeLine = (key: string) => setCart((c) => { const n = { ...c }; delete n[key]; return n; });
  const moLine = (r: MoRow): Omit<CartLine, "qty"> => ({ key: `mo:${r.mo_id}`, kind: "mo", sku_id: r.sku_id, mo_no: r.mo_no, code: r.code, name: r.name, image_url: r.image_url, max: r.ready });
  const fgLine = (r: FgRow): Omit<CartLine, "qty"> => ({ key: `fg:${r.sku_id}`, kind: "fg", sku_id: r.sku_id, mo_no: null, code: r.code, name: r.name, image_url: r.image_url, max: r.fg_available });
  const setPoInput = (id: string, patch: Partial<ReceiveInput>) => setPoInputs((p) => ({ ...p, [id]: { ...(p[id] ?? EMPTY_INPUT), ...patch } }));
  const inCartQty = (skuId: string) => cartLines.filter((l) => l.sku_id === skuId).reduce((s, l) => s + l.qty, 0);

  // สแกน: QR/เลขใบสั่งงาน = ใส่ทั้งที่พร้อมรับ · รหัสสินค้า = +1 ชิ้น (ยิงซ้ำได้)
  const onScan = (text: string) => {
    if (tab === "po") {
      const p = matchScan(poRows, text, (r) => [r.code, r.po_no]);
      if (!p) { toast.warning(t(`ไม่พบ "${text}" ในใบสั่งซื้อที่รอรับ`, `"${text}" is not in the purchase orders waiting`)); return; }
      const cur = num(poInputs[p.id]?.recv);
      setPoInput(p.id, { recv: String(p.po_no.toLowerCase() === text.trim().toLowerCase() ? p.remaining : cur + 1) });
      return;
    }
    if (tab === "fg") {
      const r = matchScan(fgRows, text, (x) => [x.code]);
      if (!r) { toast.warning(t(`ไม่พบ "${text}" ในคลังสินค้าสำเร็จ`, `"${text}" is not in finished goods`)); return; }
      addLine(fgLine(r), (cart[`fg:${r.sku_id}`]?.qty ?? 0) + 1);
      return;
    }
    const open = (data?.mo ?? []).filter((r) => inBrand(r.brand_id) && (r.ready > 0 || r.qc_pending > 0));
    const r = matchScan(open.filter((x) => x.ready > 0), text, (x) => [x.mo_no, x.code]) ?? matchScan(open, text, (x) => [x.mo_no, x.code]);
    if (!r) { toast.warning(t(`ไม่พบ "${text}" ในใบสั่งงานที่รับได้`, `"${text}" is not in a work order you can receive`)); return; }
    if (r.ready <= 0) { openQc(r); return; }
    const byMo = r.mo_no.toLowerCase() === text.trim().toLowerCase();
    addLine(moLine(r), byMo ? r.ready : (cart[`mo:${r.mo_id}`]?.qty ?? 0) + 1);
  };

  // ── บันทึกตะกร้าโอน (1 ชุด) + ย้อนกลับในแจ้งผลมุมจอ ──
  const postTransfer = async (lines: { sku_id: string; qty: number; note: string | null }[], from: string, to: string, undoOf?: string) => {
    const res = await apiFetch("/api/online-stock/adjust", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "transfer", lines, from, to, ...(undoOf ? { undo_of: undoOf } : {}) }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
    return j as { batch: string; moved: number; skipped: { sku_id: string; error: string }[] };
  };
  const undoBatch = async (b: Batch) => {
    try {
      const r = await postTransfer(b.lines.map((l) => ({ sku_id: l.sku_id, qty: l.qty, note: l.mo_no })), "WH-ONLINE", "WH-FG", b.batch);
      if (r.skipped.length) toast.warning(t(`ย้อนได้ ${r.moved} รายการ · ข้าม ${r.skipped.length} (${r.skipped[0].error})`, `Undid ${r.moved} · skipped ${r.skipped.length} (${r.skipped[0].error})`));
      else toast.success(t(`ย้อนกลับแล้ว ${r.moved} รายการ — ของกลับไปคลังสินค้าสำเร็จ`, `Undone ${r.moved} items — back in finished goods`));
      setUndoTarget(null); await load();
    } catch (e) { toast.error(t("ย้อนกลับไม่สำเร็จ", "Couldn't undo"), { details: e }); }
  };
  const saveTransfer = async () => {
    const lines = cartLines.filter((l) => l.qty > 0).map((l) => ({ sku_id: l.sku_id, qty: l.qty, note: l.mo_no }));
    if (!lines.length) { toast.warning(t("ยังไม่ได้ใส่จำนวน", "No quantities yet")); return; }
    setSaving(true);
    try {
      const r = await postTransfer(lines, "WH-FG", "WH-ONLINE");
      const batch: Batch = { batch: r.batch, at: new Date().toISOString(), actor: null, undone: false,
        lines: cartLines.filter((l) => l.qty > 0).map((l) => ({ sku_id: l.sku_id, code: l.code, name: l.name, qty: l.qty, mo_no: l.mo_no })) };
      if (r.skipped.length) toast.warning(t(`รับเข้า ${r.moved} รายการ · ข้าม ${r.skipped.length}: ${r.skipped[0].error}`, `Received ${r.moved} · skipped ${r.skipped.length}: ${r.skipped[0].error}`));
      if (r.moved > 0) toast.undo(t(`รับเข้าคลังออนไลน์แล้ว ${r.moved} รายการ`, `Received ${r.moved} items into the online warehouse`), () => undoBatch(batch), { ms: 10000 });
      setCart({}); setSheetOpen(false); setLastSaved(r.moved > 0 ? r.batch : null);
      await load();
    } catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: e }); }
    finally { setSaving(false); }
  };
  // ── รับ + ผ่าน QC (ช่างส่งคืนแล้วแต่ QC ยังไม่รับ) → เข้าออนไลน์ · ย้อนได้ทั้ง 2 ขั้น ──
  const openQc = (r: MoRow) => {
    setQcTarget(r); setQcForm({ good: String(r.qc_pending), bad: [], toOnline: true, mode: "presale" });
    loadReasons();
  };
  const loadReasons = () => {
    if (reasons === null) void apiFetch("/api/qc-warehouse/reasons").then((x) => x.json()).then((j) => setReasons(((j.data ?? []) as { name: string }[]).map((x) => x.name))).catch(() => setReasons([]));
  };
  // ── 🧪 โหมดทดลอง (เจ้าของเลือก 2026-12-19 แบบ A + ข้อเสนอ 1-5) ──
  const loadTrial = useCallback(async () => {
    try {
      const r = await apiFetch("/api/online-stock/receive?trial=1");
      const j = await r.json();
      if (r.ok && !j.error) setTrialRows(j.trial ?? []);
    } catch { /* แท็บทดลองว่างไว้ก่อน */ }
  }, []);
  useEffect(() => { void loadTrial(); }, [loadTrial]);
  const clearTrial = async (ids: string[] | "all") => {
    try {
      const back = ids === "all" ? trialRows.map((x) => x.receipt_id) : ids;
      const j = await postQc({ action: "trial_clear", ids }) as { n: number };
      toast.undo(t(`ล้างข้อมูลทดลองแล้ว ${j.n} รายการ`, `Cleared ${j.n} trial records`), () => void postQc({ action: "trial_clear", ids: back, restore: true }).then(() => loadTrial()), { ms: 10000 });
      setTrialClearAll(false); await loadTrial();
    } catch (e) { toast.error(t("ล้างไม่สำเร็จ", "Couldn't clear"), { details: e }); }
  };
  const trialToCheck = (r: TrialRow): PresaleRow => ({ receipt_id: r.receipt_id, at: r.at, mo_id: r.mo_id, mo_no: r.mo_no, sku_id: "", code: r.code, name: r.name, qty: r.good,
    source: r.source, actor: r.actor, image_url: null, brand_id: null, online_now: r.good, trial: true });
  const qcGood = Math.max(0, Math.floor(num(qcForm.good)));
  const qcBad = qcForm.bad.reduce((sum, b) => sum + Math.max(0, Math.floor(num(b.qty))), 0);
  const qcOver = !!qcTarget && qcGood + qcBad > qcTarget.qc_pending;
  const qcPresale = qcForm.mode === "presale";
  const qcDirty = !!qcTarget && (qcGood !== qcTarget.qc_pending || qcForm.bad.length > 0 || !qcForm.toOnline || !qcPresale);
  const postQc = async (payload: Record<string, unknown>) => {
    const res = await apiFetch("/api/online-stock/receive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
    return j;
  };
  const undoQc = async (receiptId: string) => {
    try {
      const j = await postQc({ action: "qc_undo", receipt_id: receiptId }) as { problems: string[] };
      if (j.problems?.length) toast.warning(t(`ย้อนแล้ว แต่มีบางขั้นไม่สำเร็จ: ${j.problems[0]}`, `Undone with issues: ${j.problems[0]}`));
      else toast.success(t("ย้อนแล้ว — ของกลับไปรอ QC ตามเดิม", "Undone — back to waiting for QC"));
      setUndoTarget(null); await load();
    } catch (e) { toast.error(t("ย้อนกลับไม่สำเร็จ", "Couldn't undo"), { details: e }); }
  };
  const saveQc = async () => {
    if (!qcTarget) return;
    if (trialMode) {   // 🧪 ทดลอง: ไม่แตะสต็อก/QC
      if (qcGood + (qcPresale ? 0 : qcBad) < 1 || qcOver) { toast.warning(t("จำนวนไม่ถูกต้อง", "Check the quantity")); return; }
      setQcSaving(true);
      try {
        await postQc({ action: "trial_receive", mo_id: qcTarget.mo_id, good: qcGood, presale: qcPresale, to_online: qcPresale || qcForm.toOnline,
          bad: qcPresale ? [] : qcForm.bad.map((b) => ({ reason: b.reason.trim() || "ไม่ระบุ", qty: Math.floor(num(b.qty)) })).filter((b) => b.qty > 0) });
        toast.success(t("🧪 (ทดลอง) บันทึกแล้ว — ไม่ได้แตะสต็อกจริง · ดูที่แท็บ “ทดลอง”", "🧪 (Trial) saved — real stock untouched · see the “Trial” tab"));
        setQcTarget(null); await loadTrial();
      } catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: e }); }
      finally { setQcSaving(false); }
      return;
    }
    if (qcPresale) {   // เปิดขายก่อน ตรวจ QC ทีหลัง (ขายเต็มจำนวน)
      if (qcGood < 1) { toast.warning(t("กรอกจำนวนอย่างน้อย 1 ชิ้น", "Enter at least 1 piece")); return; }
      if (qcGood > qcTarget.qc_pending) { toast.warning(t(`เกินที่ช่างส่งคืน (${qcTarget.qc_pending})`, `More than returned (${qcTarget.qc_pending})`)); return; }
      setQcSaving(true);
      try {
        const j = await postQc({ action: "presale", mo_id: qcTarget.mo_id, qty: qcGood }) as { receipt_id: string | null; meta: { online_moved: number; problems: string[] } };
        if (j.meta.problems.length) toast.warning(t(`บางขั้นไม่สำเร็จ: ${j.meta.problems[0]}`, `Some steps failed: ${j.meta.problems[0]}`));
        const msg = t(`เปิดขายแล้ว ${j.meta.online_moved} ชิ้น · ของยังอยู่ที่ QC รอตรวจ`, `On sale: ${j.meta.online_moved} pcs · still at QC, check later`);
        if (j.receipt_id) { const id = j.receipt_id; toast.undo(msg, () => void undoQc(id), { ms: 10000 }); } else toast.success(msg);
        if (j.meta.online_moved > 0) setLastSaved(qcTarget.mo_no);
        setQcTarget(null); await load();
      } catch (e) { toast.error(t("เปิดขายไม่สำเร็จ", "Couldn't put on sale"), { details: e }); }
      finally { setQcSaving(false); }
      return;
    }
    if (qcGood + qcBad < 1) { toast.warning(t("กรอกจำนวนอย่างน้อย 1 ชิ้น", "Enter at least 1 piece")); return; }
    if (qcOver) { toast.warning(t(`รวมเกินที่ช่างส่งคืน (${qcTarget.qc_pending})`, `More than returned (${qcTarget.qc_pending})`)); return; }
    if (qcForm.bad.some((b) => num(b.qty) > 0 && !b.reason.trim())) { toast.warning(t("เลือกสาเหตุของเสียก่อน", "Pick a defect reason first")); return; }
    setQcSaving(true);
    try {
      const j = await postQc({ action: "qc_receive", mo_id: qcTarget.mo_id, good: qcGood, to_online: qcForm.toOnline,
        bad: qcForm.bad.map((b) => ({ reason: b.reason.trim(), qty: Math.floor(num(b.qty)) })).filter((b) => b.qty > 0) }) as { receipt_id: string | null; meta: { good: number; online_moved: number; problems: string[] } };
      const m = j.meta;
      if (m.problems.length) toast.warning(t(`บางขั้นไม่สำเร็จ: ${m.problems[0]}`, `Some steps failed: ${m.problems[0]}`));
      const msg = m.online_moved > 0
        ? t(`ผ่าน QC ${m.good} ชิ้น · เข้าคลังออนไลน์แล้ว`, `Passed QC ${m.good} pcs · moved online`)
        : t(`ผ่าน QC แล้ว ${m.good} ชิ้น (ยังอยู่คลังสินค้าสำเร็จ)`, `Passed QC ${m.good} pcs (still in finished goods)`);
      if (j.receipt_id) { const id = j.receipt_id; toast.undo(msg, () => void undoQc(id), { ms: 10000 }); } else toast.success(msg);
      if (m.online_moved > 0) setLastSaved(qcTarget.mo_no);
      setQcTarget(null); await load();
    } catch (e) { toast.error(t("รับไม่สำเร็จ", "Couldn't receive"), { details: e }); }
    finally { setQcSaving(false); }
  };
  // ── ตรวจ QC ใบที่เปิดขายไปแล้ว (ดีไม่ต้องย้าย · เสีย → ออนไลน์ไปคลังของเสีย) ──
  const openCheck = (r: PresaleRow) => { setChkTarget(r); setChkForm({ good: String(r.qty), bad: [], toOnline: true }); loadReasons(); };
  const chkGood = Math.max(0, Math.floor(num(chkForm.good)));
  const chkBad = chkForm.bad.reduce((sum, b) => sum + Math.max(0, Math.floor(num(b.qty))), 0);
  const chkMismatch = !!chkTarget && chkGood + chkBad !== chkTarget.qty;
  const chkShort = !!chkTarget && chkBad > chkTarget.online_now ? chkBad - chkTarget.online_now : 0;
  const chkDirty = !!chkTarget && (chkGood !== chkTarget.qty || chkForm.bad.length > 0);
  const undoCheck = async (receiptId: string) => {
    try { await postQc({ action: "presale_check_undo", receipt_id: receiptId }); toast.success(t("ย้อนผลตรวจแล้ว — กลับไปรอ QC ตรวจ", "Check undone — back to waiting for QC")); await load(); }
    catch (e) { toast.error(t("ย้อนกลับไม่สำเร็จ", "Couldn't undo"), { details: e }); }
  };
  const saveCheck = async () => {
    if (!chkTarget) return;
    if (chkMismatch) { toast.warning(t(`ดี + เสีย ต้องเท่ากับที่เปิดขาย (${chkTarget.qty})`, `Good + defect must equal ${chkTarget.qty}`)); return; }
    if (chkForm.bad.some((b) => num(b.qty) > 0 && !b.reason.trim())) { toast.warning(t("เลือกสาเหตุของเสียก่อน", "Pick a defect reason first")); return; }
    if (chkTarget.trial) {
      setChkSaving(true);
      try {
        await postQc({ action: "trial_check", receipt_id: chkTarget.receipt_id, good: chkGood, bad: chkForm.bad.map((b) => ({ reason: b.reason.trim() || "ไม่ระบุ", qty: Math.floor(num(b.qty)) })).filter((b) => b.qty > 0) });
        const id = chkTarget.receipt_id;
        toast.undo(t(`🧪 (ทดลอง) ตรวจ QC แล้ว ดี ${chkGood} เสีย ${chkBad}`, `🧪 (Trial) checked: good ${chkGood}, defect ${chkBad}`), () => void postQc({ action: "trial_check_undo", receipt_id: id }).then(() => loadTrial()), { ms: 10000 });
        setChkTarget(null); await loadTrial();
      } catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: e }); }
      finally { setChkSaving(false); }
      return;
    }
    setChkSaving(true);
    try {
      const j = await postQc({ action: "presale_check", receipt_id: chkTarget.receipt_id, good: chkGood,
        bad: chkForm.bad.map((b) => ({ reason: b.reason.trim(), qty: Math.floor(num(b.qty)) })).filter((b) => b.qty > 0) }) as { check: { shortfall: number } };
      if (j.check.shortfall > 0) toast.warning(t(`ขายเกิน ${j.check.shortfall} ชิ้น — แจ้งทีมออนไลน์แล้ว ให้เลื่อน/ยกเลิกออเดอร์`, `Oversold by ${j.check.shortfall} — online team notified`));
      const id = chkTarget.receipt_id;
      toast.undo(t(`ตรวจ QC แล้ว ดี ${chkGood} เสีย ${chkBad}`, `QC checked: good ${chkGood}, defect ${chkBad}`), () => void undoCheck(id), { ms: 10000 });
      setChkTarget(null); await load();
    } catch (e) { toast.error(t("บันทึกผลตรวจไม่สำเร็จ", "Couldn't save the check"), { details: e }); }
    finally { setChkSaving(false); }
  };
  /** แถวของเสีย (ใช้ทั้งป๊อปรับ และป๊อปตรวจทีหลัง) · สาเหตุจากรายการกลางของโกดัง QC */
  const defectEditor = (form: QcForm, set: (fn: (f: QcForm) => QcForm) => void) => (
    <>
      <div className="flex items-center gap-3 flex-wrap">
        <label className="inline-flex items-center gap-2">{t("ของดี", "Good")}
          <input type="number" inputMode="numeric" min={0} value={form.good} onChange={(e) => set((f) => ({ ...f, good: e.target.value }))} onFocus={(e) => e.target.select()} className="w-20 h-9 text-center border border-slate-200 rounded-md tabular-nums" /></label>
        <button type="button" onClick={() => set((f) => ({ ...f, good: String(Math.max(0, Math.floor(num(f.good)) - 1)), bad: [...f.bad, { reason: reasons?.[0] ?? "", qty: "1" }] }))} className="h-9 px-3 rounded-md border border-slate-200 text-slate-600 text-xs hover:bg-slate-50 inline-flex items-center gap-1"><Icon value="i:plus" />{t("เพิ่มของเสีย", "Add defect")}</button>
      </div>
      {form.bad.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-red-700 w-12">{t("ของเสีย", "Defect")}</span>
          <input type="number" inputMode="numeric" min={0} value={b.qty} onChange={(e) => set((f) => ({ ...f, bad: f.bad.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)) }))} onFocus={(e) => e.target.select()} className="w-16 h-9 text-center border border-slate-200 rounded-md tabular-nums" aria-label={t("จำนวนของเสีย", "Defect quantity")} />
          {reasons && reasons.length > 0 ? (
            <select value={b.reason} onChange={(e) => set((f) => ({ ...f, bad: f.bad.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)) }))} className="order-last basis-full sm:order-none sm:basis-0 sm:flex-1 min-w-0 h-9 border border-slate-200 rounded-md px-2 text-sm" aria-label={t("สาเหตุ", "Reason")}>
              {reasons.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          ) : (
            <input value={b.reason} onChange={(e) => set((f) => ({ ...f, bad: f.bad.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)) }))} placeholder={t("สาเหตุ เช่น ด้ายหลุด", "Reason, e.g. loose thread")} className="order-last basis-full sm:order-none sm:basis-0 sm:flex-1 min-w-0 h-9 border border-slate-200 rounded-md px-2 text-sm" />
          )}
          <button type="button" onClick={() => set((f) => ({ ...f, good: String(Math.floor(num(f.good)) + Math.max(0, Math.floor(num(f.bad[i]?.qty)))), bad: f.bad.filter((_, j) => j !== i) }))} aria-label={t("ลบแถวนี้", "Remove row")} className="w-8 h-8 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"><Icon value="i:x" /></button>
        </div>
      ))}
    </>
  );
  const savePo = async () => {
    const r = await rc.save(poCart, poInputs);
    if (!r || !r.grNos.length) return;
    toast.success(t(`รับตามใบสั่งซื้อแล้ว ${r.grNos.length} ใบรับ: ${r.grNos.join(", ")}`, `Received ${r.grNos.length} receipts: ${r.grNos.join(", ")}`));
    setPoInputs({}); setSheetOpen(false); setLastSaved(r.grNos[0]);
    await load();
  };

  // ── ชิ้นส่วนแถว ──
  const thumb = (url: string | null) => (
    <HoverPreview url={url} previewW={280}>
      <div className="w-12 h-12 rounded-lg bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center shrink-0">
        {url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt="" className="w-full h-full object-cover" /> : <Icon value="i:photo" className="text-slate-300" size={20} />}
      </div>
    </HoverPreview>
  );
  const brandChip = (id: string | null) => {
    const b = id ? brandMap.get(id) : null;
    if (!b) return null;
    return <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md border border-slate-200 text-slate-600 whitespace-nowrap"><span className="w-2 h-2 rounded-full" style={{ background: b.color || "#94a3b8" }} />{t(b.name, b.name_en || b.name)}</span>;
  };
  const stepper = (line: CartLine) => (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={() => setLineQty(line.key, line.qty - 1)} aria-label={t("ลด", "Less")} className="w-8 h-8 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value="i:minus" /></button>
      <input type="number" inputMode="numeric" min={0} max={line.max} value={line.qty} onChange={(e) => setLineQty(line.key, Number(e.target.value))} onFocus={(e) => e.target.select()}
        className="w-14 h-8 text-center text-sm border border-slate-200 rounded-md tabular-nums" aria-label={t("จำนวนที่รับ", "Quantity")} />
      <button type="button" onClick={() => setLineQty(line.key, line.qty + 1)} aria-label={t("เพิ่ม", "More")} className="w-8 h-8 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value="i:plus" /></button>
      <button type="button" onClick={() => removeLine(line.key)} aria-label={t("เอาออกจากตะกร้า", "Remove")} className="w-8 h-8 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"><Icon value="i:x" /></button>
    </span>
  );
  const onlineAfter = (skuId: string, now: number) => {
    const add = inCartQty(skuId);
    return <span className="text-[11px] text-slate-500 whitespace-nowrap">{t("ออนไลน์", "Online")} {now.toLocaleString()}{add > 0 && <> → <b className="text-emerald-700">{(now + add).toLocaleString()}</b></>}</span>;
  };
  const row = (key: string, { img, top, title, sub, mid, action }: { img: string | null; top: ReactNode; title: string; sub: ReactNode; mid?: ReactNode; action: ReactNode }) => (
    <div key={key} className="flex flex-wrap sm:flex-nowrap items-start sm:items-center gap-x-3 gap-y-2 px-3 py-2.5 border-t border-slate-100 first:border-t-0">
      {thumb(img)}
      <div className="flex-1 min-w-0 basis-[calc(100%-60px)] sm:basis-auto">
        <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">{top}</div>
        <div className="text-sm font-medium text-slate-800 line-clamp-2 sm:truncate break-words" title={title}>{title}</div>
        <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">{sub}</div>
        {mid && <div className="sm:hidden mt-1">{mid}</div>}
      </div>
      {mid && <div className="hidden sm:block w-52 shrink-0">{mid}</div>}
      <div className="shrink-0 self-center w-full sm:w-auto flex justify-end">{action}</div>
    </div>
  );
  const moProgress = (r: MoRow) => {
    const pct = (v: number) => (r.ordered > 0 ? Math.min(100, Math.round((v / r.ordered) * 100)) : 0);
    return (
      <div>
        <div className="flex h-1.5 rounded-full overflow-hidden bg-slate-100">
          <div className="bg-emerald-500" style={{ width: `${pct(r.online_in)}%` }} />
          <div className="bg-blue-400" style={{ width: `${Math.max(0, pct(r.qc_good) - pct(r.online_in))}%` }} />
        </div>
        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{t("สั่ง", "Ordered")} {r.ordered.toLocaleString()} · {t("ผ่าน QC", "Passed QC")} {r.qc_good.toLocaleString()} · {t("เข้าออนไลน์", "Online")} {r.online_in.toLocaleString()}{r.qc_pending > 0 && <span className="text-amber-700"> · {t("ช่างส่งคืนรอ QC", "Returned, waiting QC")} {r.qc_pending.toLocaleString()}</span>}</div>
      </div>
    );
  };

  const tabs = [
    { key: "mo", label: t("ตามใบสั่งงาน", "By work order"), icon: "i:clipboard-list", count: moCounts.ready || null },
    { key: "po", label: t("ตามใบสั่งซื้อ", "By purchase order"), icon: "i:shopping-bag", count: poRows.length || null },
    { key: "fg", label: t("ของค้างในคลังสำเร็จ", "In finished goods"), icon: "i:package", count: fgRows.length || null },
    { key: "done", label: t("รับแล้ว", "Received"), icon: "i:history", count: null },
    { key: "trial", label: t("ทดลอง", "Trial"), icon: "i:flask", count: trialRows.length || null },
  ];
  const stateChips: { key: MoFilter; label: string; n: number }[] = [
    { key: "ready", label: t("พร้อมรับ", "Ready"), n: moCounts.ready },
    { key: "qc_pending", label: t("ช่างส่งคืนแล้ว รอ QC รับ", "Returned, waiting QC"), n: moCounts.qc_pending },
    { key: "presale", label: t("ขายได้แล้ว รอ QC ตรวจ", "On sale, waiting QC check"), n: presaleRows.length },
    { key: "with_worker", label: t("ยังอยู่กับช่าง", "Still with workers"), n: moCounts.with_worker },
    { key: "done", label: t("เข้าครบแล้ว", "Fully received"), n: moCounts.done },
    { key: "all", label: t("ทั้งหมด", "All"), n: moCounts.all },
  ];

  // ── แผงตะกร้า (PC ขวา · มือถือในป๊อป) ──
  const transferPanel = (
    <div className="space-y-2">
      <div className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:arrows-exchange" />{t("โอนเข้าคลังออนไลน์", "Move into online warehouse")} <span className="text-slate-400 font-normal">({cartLines.length})</span></div>
      {cartLines.length === 0 ? (
        <p className="text-xs text-slate-400">{t("กด “รับ” ที่ใบสั่งงาน หรือของค้างในคลังสำเร็จ", "Tap “Receive” on a work order or finished goods")}</p>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
          {cartLines.map((l) => (
            <div key={l.key} className="px-2.5 py-2">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">{l.mo_no ? <ToneChip tone="info">{l.mo_no}</ToneChip> : <ToneChip tone="neutral">{t("คลังสำเร็จ", "Finished goods")}</ToneChip>}<span className="font-mono truncate">{l.code}</span></div>
              <div className="text-xs text-slate-700 truncate mb-1" title={l.name}>{l.name}</div>
              <div className="flex items-center justify-between gap-2">{stepper(l)}<span className="text-[11px] text-slate-400">/{l.max.toLocaleString()}</span></div>
            </div>
          ))}
        </div>
      )}
      {cartLines.length > 0 && (
        <button type="button" onClick={() => void saveTransfer()} disabled={saving || !canTransfer} title={!canTransfer ? t("ต้องมีสิทธิ์ปรับสต๊อก (stock.adjust)", "Needs stock.adjust permission") : ""}
          className="w-full h-10 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
          {saving ? t("กำลังบันทึก…", "Saving…") : t(`บันทึกรับเข้า (${cartLines.reduce((s, l) => s + l.qty, 0).toLocaleString()} ชิ้น)`, `Receive (${cartLines.reduce((s, l) => s + l.qty, 0).toLocaleString()} pcs)`)}
        </button>
      )}
      {!canTransfer && cartLines.length > 0 && <p className="text-[11px] text-amber-700">{t("บัญชีนี้ยังไม่มีสิทธิ์ปรับสต๊อก — ขอสิทธิ์จากหัวหน้า", "This account can't adjust stock yet — ask your manager")}</p>}
    </div>
  );
  const poPanel = poCart.length > 0 && (
    <div className="space-y-2 pt-3 border-t border-slate-200">
      <div className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:shopping-bag" />{t("รับตามใบสั่งซื้อ", "Receive purchase orders")} <span className="text-slate-400 font-normal">({poCart.length})</span></div>
      <ReceiveCartMeta cart={rc} compact />
      <ReceiveAttachBox cart={rc} compact />
      {rc.err && <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-md px-2.5 py-1.5">{rc.err}</div>}
      <ReceiveCartRows compact items={poCart} inputs={poInputs} onInput={setPoInput} onRemove={(it) => setPoInput(it.id, { recv: "0", def: "0" })} />
      <button type="button" onClick={() => void savePo()} disabled={rc.saving || !rc.attachReady || !canReceivePo} title={!rc.attachReady ? t("แนบใบรับของ + บิลก่อน", "Attach the delivery note and bill first") : ""}
        className="w-full h-10 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
        {rc.saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึกรับตามใบสั่งซื้อ", "Save purchase order receipt")}
      </button>
    </div>
  );
  const cartPanel = <div className="space-y-3">{transferPanel}{poPanel}</div>;

  // ── รายการตามแท็บ ──
  let body: ReactNode;
  if (loading && !data) body = <LoadingState variant="list" rows={6} />;
  else if (err) body = <ErrorState title={t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load")} hint={err} onRetry={() => void load()} />;
  else if (tab === "mo") {
    body = (
      <>
        <div className="flex gap-1.5 flex-wrap mb-2">
          {stateChips.map((c) => (
            <button key={c.key} type="button" onClick={() => changeMoState(c.key)}
              className={`h-8 px-3 rounded-full text-xs border ${moState === c.key ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>{c.label} <span className="tabular-nums opacity-70">{c.n.toLocaleString()}</span></button>
          ))}
        </div>
        {moState === "presale" ? (presaleRows.length === 0 ? (
          <EmptyState icon={<Icon value="i:circle-check" size={28} />} title={t("ไม่มีของที่เปิดขายแล้วรอตรวจ QC", "Nothing on sale waiting for a QC check")} onClearFilters={ql ? () => setQ("") : undefined} />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {presaleRows.map((r) => {
              const days = Math.floor((Date.now() - Date.parse(r.at)) / 86400000);
              return row(r.receipt_id, { img: r.image_url,
                top: (<><span className="font-mono text-slate-700">{r.mo_no}</span>{brandChip(r.brand_id)}<ToneChip tone={days >= 3 ? "danger" : "warning"}>{t("อยู่ที่ QC ยังไม่ตรวจ", "At QC, not checked")}{days >= 1 ? ` · ${days} ${t("วัน", "d")}` : ""}</ToneChip>{r.source === "line" && <ToneChip tone="success">{t("จากไลน์", "From LINE")}</ToneChip>}</>),
                title: r.name, sub: (<><span className="font-mono">{r.code}</span><span>{t("เปิดขาย", "On sale")} {r.qty.toLocaleString()} · {t("ออนไลน์ตอนนี้", "online now")} {r.online_now.toLocaleString()}</span></>),
                action: (<button type="button" onClick={() => openCheck(r)} disabled={!canQc || !canTransfer} title={!canQc || !canTransfer ? t("ต้องมีสิทธิ์รับเข้า QC + ปรับสต๊อก", "Needs QC receive + stock adjust") : ""}
                  className="h-9 px-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"><Icon value="i:circle-check" />{t("ตรวจ QC", "QC check")}</button>) });
            })}
          </div>
        )) : moRows.length === 0 ? (
          <EmptyState icon={<Icon value="i:clipboard-list" size={28} />} title={moState === "ready" ? t("ยังไม่มีใบสั่งงานที่ผ่าน QC รอเข้าออนไลน์", "No work orders have passed QC yet") : t("ไม่พบใบสั่งงาน", "No work orders found")}
            hint={moState === "ready" ? (moCounts.qc_pending > 0
              ? t(`มี ${moCounts.qc_pending} ใบที่ช่างส่งคืนแล้วแต่ QC ยังไม่รับ — ดูที่ “ช่างส่งคืนแล้ว รอ QC รับ” แล้วกด “รับ + ผ่าน QC”`, `${moCounts.qc_pending} orders were returned but QC hasn't received them — open “Returned, waiting QC” and tap “Receive + pass QC”`)
              : t("ของจะโผล่ที่นี่เมื่อโกดัง QC รับของดีเข้าคลังสินค้าสำเร็จแล้ว", "Items appear here once the QC warehouse passes them into finished goods")) : undefined}
            onClearFilters={ql ? () => setQ("") : undefined} />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {moRows.slice(0, 300).map((r) => {
              const line = cart[`mo:${r.mo_id}`];
              return (
                row(r.mo_id, { img: r.image_url,
                  top: (<><span className="font-mono text-slate-700">{r.mo_no}</span>{brandChip(r.brand_id)}<ToneChip tone="info">{t("ใบสั่งงาน", "Work order")}</ToneChip></>),
                  title: r.name, sub: (<><span className="font-mono">{r.code}</span>{onlineAfter(r.sku_id, r.online_now)}</>),
                  mid: moProgress(r),
                  action: (
                    <div className="flex flex-wrap justify-end items-center gap-1.5">
                      {line ? stepper(line) : r.ready > 0 && <button type="button" onClick={() => addLine(moLine(r), r.ready)} className="h-9 px-3 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-900 inline-flex items-center gap-1 whitespace-nowrap"><Icon value="i:plus" />{t(`รับ ${r.ready.toLocaleString()}`, `Receive ${r.ready.toLocaleString()}`)}</button>}
                      {r.qc_pending > 0 && <button type="button" onClick={() => openQc(r)} disabled={!canQc} title={!canQc ? t("ต้องมีสิทธิ์รับเข้า QC (qc.receive)", "Needs the QC receive permission (qc.receive)") : ""}
                        className="h-9 px-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"><Icon value="i:circle-check" />{t(`รับ + ผ่าน QC ${r.qc_pending.toLocaleString()}`, `Receive + pass QC ${r.qc_pending.toLocaleString()}`)}</button>}
                      {!line && r.ready <= 0 && r.qc_pending <= 0 && <ToneChip tone={onlineReceiveMoState(r) === "done" ? "success" : "neutral"}>{onlineReceiveMoState(r) === "done" ? t("เข้าครบแล้ว", "Done") : t("ยังอยู่กับช่าง", "With workers")}</ToneChip>}
                    </div>) })
              );
            })}
            {moRows.length > 300 && <div className="px-3 py-2 text-xs text-slate-400 border-t border-slate-100">{t(`แสดง 300 จาก ${moRows.length.toLocaleString()} ใบ — ค้นหาเพื่อหาใบอื่น`, `Showing 300 of ${moRows.length.toLocaleString()} — search to find others`)}</div>}
          </div>
        )}
      </>
    );
  } else if (tab === "fg") {
    body = fgRows.length === 0 ? (
      <EmptyState icon={<Icon value="i:package" size={28} />} title={t("ไม่มีของ 2 แบรนด์นี้ค้างในคลังสินค้าสำเร็จ", "No stock of these brands in finished goods")} onClearFilters={ql ? () => setQ("") : undefined} />
    ) : (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {fgRows.map((r) => {
          const line = cart[`fg:${r.sku_id}`];
          return (
            row(r.sku_id, { img: r.image_url, top: (<>{brandChip(r.brand_id)}<ToneChip tone="neutral">{t("คลังสำเร็จ", "Finished goods")}</ToneChip></>),
              title: r.name, sub: (<><span className="font-mono">{r.code}</span><span>{t("ในคลังสำเร็จ", "In finished goods")} {r.fg_available.toLocaleString()}</span>{onlineAfter(r.sku_id, r.online_now)}</>),
              action: (line ? stepper(line) : <button type="button" onClick={() => addLine(fgLine(r), r.fg_available)} className="h-9 px-3 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-900 inline-flex items-center gap-1 whitespace-nowrap"><Icon value="i:plus" />{t(`รับ ${r.fg_available.toLocaleString()}`, `Receive ${r.fg_available.toLocaleString()}`)}</button>) })
          );
        })}
      </div>
    );
  } else if (tab === "po") {
    body = poRows.length === 0 ? (
      <EmptyState icon={<Icon value="i:shopping-bag" size={28} />} title={t("ไม่มีใบสั่งซื้อของ 2 แบรนด์นี้ที่รอรับ", "No purchase orders waiting for these brands")}
        hint={t("ใบสั่งซื้อจากแท็บ “สั่งซื้อเติม” ในหน้าคลังสินค้าออนไลน์ จะมาโผล่ที่นี่", "Orders from the “Refill” tab of the online stock page show up here")} onClearFilters={ql ? () => setQ("") : undefined} />
    ) : (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {poRows.map((p) => {
          const recv = num(poInputs[p.id]?.recv);
          return (
            row(p.id, { img: p.image_url ?? null,
              top: (<><span className="font-mono text-slate-700">{p.po_no}</span>{p.item_sku_id && brandChip(skuBrand.get(p.item_sku_id) ?? null)}<ToneChip tone="warning">{t("ใบสั่งซื้อ", "Purchase order")}</ToneChip></>),
              title: p.item_name, sub: (<><span className="font-mono">{p.code}</span><span>{p.seller_name}</span><span>{t("ค้าง", "Waiting")} {p.remaining.toLocaleString()} {p.uom}</span>{p.expected_date && <span>{t("คาดเข้า", "ETA")} {formatDate(p.expected_date)}</span>}</>),
              action: (recv > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <input type="number" inputMode="numeric" min={0} value={poInputs[p.id]?.recv ?? "0"} onChange={(e) => setPoInput(p.id, { recv: e.target.value })} onFocus={(e) => e.target.select()} className="w-16 h-8 text-center text-sm border border-slate-200 rounded-md tabular-nums" aria-label={t("จำนวนที่รับ", "Quantity")} />
                  <button type="button" onClick={() => setPoInput(p.id, { recv: "0", def: "0" })} aria-label={t("เอาออกจากตะกร้า", "Remove")} className="w-8 h-8 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"><Icon value="i:x" /></button>
                </span>
              ) : <button type="button" onClick={() => setPoInput(p.id, { recv: String(p.remaining), def: "0" })} className="h-9 px-3 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-900 inline-flex items-center gap-1 whitespace-nowrap"><Icon value="i:plus" />{t("รับครบ", "Receive all")}</button>) })
          );
        })}
      </div>
    );
  } else if (tab === "trial") {
    body = (
      <div className="space-y-2">
        <div className="text-xs text-slate-600 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 flex items-start gap-2 flex-wrap">
          <span className="flex-1 min-w-[220px]">{t("รายการทดลอง — ไม่แตะสต็อก / โกดัง QC / แจ้งเตือนของเสีย · ในไลน์พิมพ์ “ทดลอง” นำหน้า เช่น “ทดลอง TTM131 ดำ เข้า 50” (มีใบตัวอย่าง MO-ทดลอง-… ให้ลองได้เสมอ) · หน้าเว็บกดปุ่ม “โหมดทดลอง” ด้านบน", "Trial records — no stock, QC shelf or defect alerts touched · in LINE start with “ทดลอง”, e.g. “ทดลอง TTM131 black in 50” (sample orders MO-ทดลอง-… always available) · on the web use “Trial mode” above")}</span>
          {trialRows.length > 0 && <button type="button" onClick={() => setTrialClearAll(true)} className="h-8 px-3 rounded-md border border-amber-300 bg-white text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1"><Icon value="i:trash" />{t("ล้างข้อมูลทดลองทั้งหมด", "Clear all trial records")}</button>}
        </div>
        {trialRows.length === 0 ? <EmptyState icon={<Icon value="i:flask" size={28} />} title={t("ยังไม่มีรายการทดลอง", "No trial records yet")} /> : trialRows.map((r) => (
          <div key={r.receipt_id} className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
              <span className="font-medium text-slate-700">{formatDate(r.at)} {new Date(r.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
              {r.actor && <span>· {r.actor}</span>}
              <ToneChip tone="warning">{t("ทดลอง", "Trial")}</ToneChip>
              {r.source === "line" && <ToneChip tone="success">{t("จากไลน์", "From LINE")}</ToneChip>}
              {r.sample && <ToneChip tone="neutral">{t("ใบตัวอย่าง", "Sample order")}</ToneChip>}
              {r.presale && <ToneChip tone={r.check ? "success" : "info"}>{r.check ? t("เปิดขายก่อน · ตรวจ QC แล้ว", "Sold first · QC checked") : t("เปิดขายก่อน · รอตรวจ QC", "Sold first · waiting QC check")}</ToneChip>}
              {r.attachments.length > 0 && <span className="inline-flex items-center gap-1"><Icon value="i:photo" />{r.attachments.length}</span>}
              <span className="flex-1" />
              {r.presale && !r.check && <button type="button" onClick={() => openCheck(trialToCheck(r))} className="h-8 px-3 rounded-md bg-slate-800 text-white hover:bg-slate-900 inline-flex items-center gap-1"><Icon value="i:checklist" />{t("ตรวจ QC", "QC check")}</button>}
              <button type="button" onClick={() => void clearTrial([r.receipt_id])} className="h-8 px-3 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Icon value="i:trash" />{t("ล้าง", "Clear")}</button>
            </div>
            <div className="mt-1.5 text-xs text-slate-700"><span className="font-mono">{r.code}</span> · {r.name} · {r.mo_no}</div>
            <div className="mt-0.5 text-xs text-slate-500">{t("ดี", "Good")} {r.good.toLocaleString()}{r.bad.length ? ` · ${t("เสีย", "defect")} ${r.bad.map((b) => `${b.qty} ${b.reason}`).join(", ")}` : ""}{!r.presale && !r.to_online ? ` · ${t("รับเข้า QC อย่างเดียว", "QC only")}` : ""}{r.check ? ` · ${t("ผลตรวจ", "check")}: ${t("ดี", "good")} ${r.check.good} ${t("เสีย", "defect")} ${r.check.bad.reduce((x, b) => x + b.qty, 0)}` : ""}</div>
          </div>
        ))}
      </div>
    );
  } else {
    body = (
      <div className="space-y-2">
        <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
          {t("ชุดที่โอนเข้าคลังออนไลน์ 14 วันล่าสุด — กด “ย้อนกลับ” ถ้ารับผิด (ของกลับไปคลังสินค้าสำเร็จ)", "Moves into the online warehouse in the last 14 days — use “Undo” if wrong (goes back to finished goods)")}
          <a href="/purchasing/receive-history" className="text-blue-600 hover:underline inline-flex items-center gap-1">{t("ประวัติรับตามใบสั่งซื้อ (แก้/ลบใบรับ)", "Purchase order receipts (edit/delete)")}<Icon value="i:external-link" /></a>
        </div>
        {recent.length === 0 ? <EmptyState icon={<Icon value="i:history" size={28} />} title={t("ยังไม่มีการรับเข้าใน 14 วัน", "Nothing received in the last 14 days")} /> : recent.map((b) => (
          <div key={b.batch} className={`bg-white border rounded-xl p-3 ${b.undone ? "border-slate-200 opacity-60" : "border-slate-200"}`}>
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
              <span className="font-medium text-slate-700">{formatDate(b.at)} {new Date(b.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
              {b.actor && <span>· {b.actor}</span>}
              <span>· {b.lines.length} {t("รายการ", "items")} · {b.lines.reduce((s, l) => s + l.qty, 0).toLocaleString()} {t("ชิ้น", "pcs")}</span>
              {b.kind === "qc" && (b.presale
                ? <ToneChip tone={b.checked ? "success" : "warning"}>{b.checked ? t("เปิดขายก่อน · ตรวจ QC แล้ว", "Sold first · QC checked") : t("เปิดขายก่อน · รอตรวจ QC", "Sold first · waiting QC check")}</ToneChip>
                : <ToneChip tone="warning">{t("ผ่าน QC ที่หน้านี้", "Passed QC here")}{b.bad ? ` · ${t("เสีย", "defect")} ${b.bad}` : ""}</ToneChip>)}
              {b.kind === "qc" && !b.to_online && <ToneChip tone="neutral">{t("ยังไม่เข้าออนไลน์", "Not moved online")}</ToneChip>}
              {b.source === "line" && <ToneChip tone="success">{t("จากไลน์", "From LINE")}</ToneChip>}
              <span className="flex-1" />
              {b.undone ? <ToneChip tone="neutral">{t("ย้อนแล้ว", "Undone")}</ToneChip>
                : <button type="button" onClick={() => setUndoTarget(b)} disabled={!canTransfer || (b.kind === "qc" && !canQc)} className="h-8 px-3 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 disabled:opacity-50"><Icon value="i:arrow-back-up" />{t("ย้อนกลับ", "Undo")}</button>}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {b.lines.slice(0, 12).map((l, i) => <span key={i} className="text-[11px] px-2 py-0.5 rounded-md bg-slate-50 border border-slate-100 text-slate-600"><span className="font-mono">{l.code}</span> ×{l.qty.toLocaleString()}{l.mo_no ? ` · ${l.mo_no}` : ""}</span>)}
              {b.lines.length > 12 && <span className="text-[11px] text-slate-400">+{b.lines.length - 12}</span>}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] p-3 sm:p-5 pb-24 lg:pb-5">
      <div className="flex items-start gap-3 flex-wrap mb-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2"><Icon value="i:package" />{t("รับสินค้าเข้า (ออนไลน์)", "Receive goods (online)")}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t("รับสินค้าสำเร็จรูปของแบรนด์ขายออนไลน์เข้าคลังออนไลน์ — ตามใบสั่งงาน (ผ่าน QC แล้ว) หรือตามใบสั่งซื้อ", "Receive finished goods of the online brands into the online warehouse — by work order (after QC) or purchase order")}</p>
        </div>
        <span className="flex-1" />
        {onlineWh && <span className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs rounded-lg border border-slate-200 text-slate-600"><Icon value="i:package" />{t("เข้าคลัง", "Into")} {onlineWh.code}</span>}
        <button type="button" onClick={() => setTrialMode((v) => !v)} aria-pressed={trialMode} className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-xs rounded-lg border ${trialMode ? "border-amber-400 bg-amber-100 text-amber-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Icon value="i:flask" />{trialMode ? t("โหมดทดลอง: เปิด", "Trial mode: on") : t("โหมดทดลอง", "Trial mode")}</button>
        {isAdmin && <button type="button" onClick={() => setLineOpen(true)} className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value="i:message-circle" />{t("บอทไลน์รับของ", "LINE receiving bot")}</button>}
        <button type="button" onClick={() => void load()} disabled={loading} className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:refresh" />{t("โหลดใหม่", "Reload")}</button>
      </div>

      {/* ข้อเสนอ 1: ชิปเลือกแบรนด์ (จำในเครื่อง) */}
      <div className="flex gap-1.5 flex-wrap mb-3">
        {[{ id: "", name: t("ทั้ง 2 แบรนด์", "Both brands"), color: null as string | null }, ...(data?.brands ?? []).map((b) => ({ id: b.id, name: t(b.name, b.name_en || b.name), color: b.color }))].map((b) => (
          <button key={b.id || "all"} type="button" onClick={() => changeBrand(b.id)}
            className={`h-8 px-3 rounded-full text-xs border inline-flex items-center gap-1.5 ${brand === b.id ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
            {b.color && <span className="w-2 h-2 rounded-full" style={{ background: b.color }} />}{b.name}
          </button>
        ))}
      </div>

      <div className="mb-3"><ScrollTabs items={tabs} activeKey={tab} onChange={(k) => { setTab(k as Tab); setQ(""); }} /></div>

      {trialMode && (
        <div className="mb-3 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-sm text-amber-900 flex items-center gap-2 flex-wrap">
          <Icon value="i:flask" />{t("โหมดทดลอง — กดรับ / เปิดขาย / ตรวจ QC ได้ตามปกติ แต่ไม่แตะสต็อกจริง · ผลอยู่ในแท็บ “ทดลอง”", "Trial mode — receive / sell / check as usual, real stock untouched · results in the “Trial” tab")}
          <button type="button" onClick={() => setTrialMode(false)} className="ml-auto h-8 px-3 text-xs rounded-md border border-amber-300 bg-white hover:bg-amber-100">{t("ปิดโหมดทดลอง", "Turn off")}</button>
        </div>
      )}

      {lastSaved && (
        <div className="mb-3 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800 flex items-center gap-2 flex-wrap">
          <Icon value="i:circle-check" />{t("บันทึกแล้ว — ยอดคลังออนไลน์เปลี่ยนแล้ว", "Saved — online stock updated")}
          {/* ข้อเสนอ 4: ส่งยอดขึ้นร้าน — ใช้หน้าส่งยอดเดิม (ยังล็อกจนกว่าเจ้าของเปิดโหมดส่งจริง) */}
          <a href="/master/online-stock" className="ml-auto h-8 px-3 inline-flex items-center gap-1 text-xs rounded-md border border-emerald-300 bg-white hover:bg-emerald-100"><Icon value="i:send" />{t("ไปส่งยอดขึ้นร้าน", "Push stock to shops")}</a>
          <button type="button" onClick={() => setLastSaved(null)} aria-label={t("ปิด", "Close")} className="w-8 h-8 rounded-md hover:bg-emerald-100"><Icon value="i:x" /></button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <div className="min-w-0">
          {tab !== "done" && (
            <div className="mb-2">
              {/* ข้อเสนอ 2: สแกน (เครื่องยิง/กล้อง/พิมพ์) · พิมพ์ = กรองรายการไปด้วย */}
              <ScanInput onScan={onScan} onTextChange={setQ} compact allowTypedRepeat keepFocus
                placeholder={tab === "mo" ? t("สแกน QR ใบสั่งงาน / บาร์โค้ดสินค้า หรือพิมพ์ค้นหา", "Scan a work order QR / product barcode, or type to search") : t("สแกนบาร์โค้ดสินค้า หรือพิมพ์ค้นหา", "Scan a product barcode, or type to search")} />
            </div>
          )}
          {body}
        </div>
        <aside className="hidden lg:block sticky top-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
          {cartPanel}
        </aside>
      </div>

      {/* มือถือ: แถบตะกร้าล่างจอ → ป๊อปตะกร้า */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-3 py-2 flex items-center gap-2">
        <Icon value="i:shopping-bag" size={20} className="text-slate-500" />
        <span className="flex-1 text-sm text-slate-700">{cartCount > 0 ? t(`ตะกร้า ${cartCount} รายการ`, `Cart: ${cartCount} items`) : t("ตะกร้าว่าง", "Cart is empty")}</span>
        <button type="button" onClick={() => setSheetOpen(true)} disabled={cartCount === 0} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium disabled:opacity-40">{t("เปิดตะกร้า", "Open cart")}</button>
      </div>
      {sheetOpen && (
        <ERPModal open onClose={() => !saving && !rc.saving && setSheetOpen(false)} size="md" storageKey="online-receive-cart"
          title={t("ตะกร้ารับเข้า", "Receive cart")} description={t("ตรวจจำนวน แล้วกดบันทึก", "Check quantities, then save")}>
          {cartPanel}
        </ERPModal>
      )}

      {undoTarget && (
        <ERPModal open onClose={() => setUndoTarget(null)} size="sm" storageKey="online-receive-undo" closeOnBackdrop={false}
          title={t("ย้อนการรับเข้านี้?", "Undo this receipt?")}
          description={undoTarget.kind === "qc"
            ? t("ของออกจากคลังออนไลน์ กลับขึ้นชั้นโกดัง QC แล้วกลับไปเป็น “ช่างส่งคืนแล้ว รอ QC รับ” ตามเดิม (ของเสียด้วย)", "Goods leave the online warehouse and go back to “Returned, waiting QC” (defects too)")
            : t(`${undoTarget.lines.length} รายการ จะถูกโอนกลับไปคลังสินค้าสำเร็จ (WH-FG)`, `${undoTarget.lines.length} items will move back to finished goods (WH-FG)`)}
          footer={<>
            <button type="button" onClick={() => setUndoTarget(null)} className="px-4 h-9 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{t("ไม่ย้อน", "Keep")}</button>
            <button type="button" onClick={() => void (undoTarget.kind === "qc" && undoTarget.receipt_id ? undoQc(undoTarget.receipt_id) : undoBatch(undoTarget))} className="px-5 h-9 text-sm font-medium bg-red-600 text-white rounded-lg hover:bg-red-700">{t("ย้อนกลับ", "Undo")}</button>
          </>}>
          <p className="text-xs text-slate-500">{t("ถ้าของบางตัวขายออกไปแล้วจนคลังออนไลน์เหลือไม่พอ ระบบจะข้ามตัวนั้นและแจ้งให้ทราบ", "If some items were already sold and the online stock is short, those are skipped and reported")}</p>
        </ERPModal>
      )}

      {qcTarget && (
        <ERPModal open onClose={() => !qcSaving && setQcTarget(null)} size="sm" storageKey="online-receive-qc" hasUnsavedChanges={qcDirty}
          title={t(`รับ ${qcTarget.mo_no} · ${qcTarget.code}`, `Receive ${qcTarget.mo_no} · ${qcTarget.code}`)}
          description={t(`ช่างส่งคืน ${qcTarget.qc_pending.toLocaleString()} ชิ้น ยังไม่ผ่าน QC`, `${qcTarget.qc_pending.toLocaleString()} pcs returned, not passed QC yet`)}
          footer={<>
            <button type="button" onClick={() => setQcTarget(null)} disabled={qcSaving} className="px-4 h-9 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void saveQc()} disabled={qcSaving || qcOver || (!trialMode && (qcPresale || qcForm.toOnline) && !canTransfer)} className="px-5 h-9 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">{qcSaving ? t("กำลังบันทึก…", "Saving…") : `${trialMode ? "🧪 " : ""}${qcPresale ? t(`เปิดขาย ${qcGood.toLocaleString()} ชิ้น`, `Put ${qcGood.toLocaleString()} on sale`) : t("ยืนยันรับ", "Confirm")}`}</button>
          </>}>
          <div className="space-y-3 text-sm">
            {trialMode && <p className="text-xs rounded-md bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1.5">{t("🧪 โหมดทดลอง — ไม่แตะสต็อกจริง", "🧪 Trial mode — real stock untouched")}</p>}
            <div className="flex items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-blue-700"><span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">1</span>{qcPresale ? t("รับจากช่าง", "Receive from worker") : t("ตรวจ QC", "QC check")}</span>
              <span className={`inline-flex items-center gap-1.5 ${qcPresale || qcForm.toOnline ? "font-medium text-blue-700" : "text-slate-400"}`}><span className={`w-5 h-5 rounded-full flex items-center justify-center ${qcPresale || qcForm.toOnline ? "bg-blue-600 text-white" : "bg-slate-100"}`}>2</span>{qcPresale ? t("เปิดขาย", "On sale") : t("เข้าออนไลน์", "Move online")}</span>
            </div>
            <div className="grid gap-2">
              {(["presale", "checked"] as const).map((m) => (
                <label key={m} className={`flex items-start gap-2 rounded-lg p-2.5 cursor-pointer ${qcForm.mode === m ? "border-2 border-blue-500 bg-blue-50/40" : "border border-slate-200"}`}>
                  <input type="radio" name="qc-mode" checked={qcForm.mode === m} onChange={() => setQcForm((f) => ({ ...f, mode: m, bad: m === "presale" ? [] : f.bad, good: m === "presale" ? String(qcTarget.qc_pending) : f.good, toOnline: true }))} className="mt-0.5" />
                  <span>{m === "presale" ? t("เปิดขายเลย ตรวจ QC ทีหลัง", "Put on sale now, QC check later") : t("ตรวจ QC เสร็จแล้ว", "QC already checked")}
                    <span className="block text-xs text-slate-500">{m === "presale" ? t("เข้าสต็อกออนไลน์ทันที ของยังวางที่ QC — ตรวจแล้วกดที่ “ขายได้แล้ว รอ QC ตรวจ”", "Goes into online stock now; goods stay at QC — check later under “On sale, waiting QC check”") : t("กรอกของดี/ของเสีย", "Enter good / defect")}</span></span>
                </label>
              ))}
            </div>
            {qcPresale ? (
              <label className="inline-flex items-center gap-2">{t("จำนวนที่เปิดขาย", "Qty to sell")}
                <input type="number" inputMode="numeric" min={0} value={qcForm.good} onChange={(e) => setQcForm((f) => ({ ...f, good: e.target.value }))} onFocus={(e) => e.target.select()} className="w-20 h-9 text-center border border-slate-200 rounded-md tabular-nums" /></label>
            ) : defectEditor(qcForm, setQcForm)}
            {qcOver && <p className="text-xs text-red-600">{t(`รวมเกินที่ช่างส่งคืน (${qcTarget.qc_pending})`, `More than returned (${qcTarget.qc_pending})`)}</p>}
            {qcPresale ? (
              <p className="text-xs text-slate-600 rounded-lg bg-slate-50 px-2.5 py-2">{t("ออนไลน์", "Online")} {qcTarget.online_now.toLocaleString()} → {(qcTarget.online_now + qcGood).toLocaleString()}</p>
            ) : <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-2.5">
              <input type="checkbox" checked={qcForm.toOnline} onChange={(e) => setQcForm((f) => ({ ...f, toOnline: e.target.checked }))} className="mt-0.5" />
              <span>{t(`ของดี ${qcGood.toLocaleString()} ย้ายเข้าสต็อกออนไลน์เลย`, `Move the ${qcGood.toLocaleString()} good pcs into online stock now`)}
                <span className="block text-xs text-slate-500">{t("ออนไลน์", "Online")} {qcTarget.online_now.toLocaleString()} → {(qcTarget.online_now + (qcForm.toOnline ? qcGood : 0)).toLocaleString()}</span></span>
            </label>}
            {!trialMode && (qcPresale || qcForm.toOnline) && !canTransfer && <p className="text-xs text-amber-700">{t("บัญชีนี้ยังไม่มีสิทธิ์ปรับสต๊อก — เอาติ๊กออก เพื่อรับเข้า QC อย่างเดียว", "This account can't adjust stock — untick to receive into QC only")}</p>}
            {!qcPresale && <p className="text-[11px] text-slate-500">{t("ดี → คลังสินค้าสำเร็จ → ออนไลน์ (ไม่ค้างบนชั้นโกดัง QC) · เสีย → คลังของเสีย + แจ้งเตือนของเสียแบบเดียวกับโกดัง QC · ย้อนได้ในแท็บ “รับแล้ว”", "Good → finished goods → online (not left on a QC shelf) · Defects → scrap + the usual QC defect alerts · Undo in the “Received” tab")}</p>}
          </div>
        </ERPModal>
      )}

      {chkTarget && (
        <ERPModal open onClose={() => !chkSaving && setChkTarget(null)} size="sm" storageKey="online-receive-check" hasUnsavedChanges={chkDirty}
          title={t(`ตรวจ QC ${chkTarget.mo_no} · ${chkTarget.code}`, `QC check ${chkTarget.mo_no} · ${chkTarget.code}`)}
          description={t(`เปิดขายไปแล้ว ${chkTarget.qty.toLocaleString()} ชิ้น · ออนไลน์เหลือ ${chkTarget.online_now.toLocaleString()}`, `${chkTarget.qty.toLocaleString()} pcs on sale · ${chkTarget.online_now.toLocaleString()} left online`)}
          footer={<>
            <button type="button" onClick={() => setChkTarget(null)} disabled={chkSaving} className="px-4 h-9 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void saveCheck()} disabled={chkSaving || chkMismatch} className="px-5 h-9 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">{chkSaving ? t("กำลังบันทึก…", "Saving…") : t("บันทึกผลตรวจ", "Save check")}</button>
          </>}>
          <div className="space-y-3 text-sm">
            {chkTarget.trial && <p className="text-xs rounded-md bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1.5">{t("🧪 ใบทดลอง — จดผลอย่างเดียว ไม่ย้ายของเสีย", "🧪 Trial — records the result only, nothing moved")}</p>}
            {defectEditor(chkForm, setChkForm)}
            {chkMismatch && <p className="text-xs text-red-600">{t(`ดี + เสีย ต้องเท่ากับที่เปิดขาย (${chkTarget.qty})`, `Good + defect must equal ${chkTarget.qty}`)}</p>}
            {chkShort > 0 && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-2">{t(`⚠️ ออนไลน์เหลือ ${chkTarget.online_now} แต่ของเสีย ${chkBad} — ขายเกิน ${chkShort} ชิ้น ระบบจะย้ายเท่าที่มี แล้วแจ้งกระดิ่งทีมออนไลน์ให้เลื่อน/ยกเลิกออเดอร์`, `⚠️ Only ${chkTarget.online_now} left online but ${chkBad} defects — oversold by ${chkShort}; the online team will be notified`)}</p>}
            <p className="text-[11px] text-slate-500">{t("ดี = ไม่ต้องย้าย (อยู่ในออนไลน์แล้ว) · เสีย → ย้ายจากออนไลน์ไปคลังของเสีย + แจ้งเตือนของเสียแบบเดียวกับโกดัง QC · ย้อนได้ 10 วินาทีหลังบันทึก", "Good = no move (already online) · Defects → moved from online to scrap + the usual QC defect alerts · Undo within 10 s")}</p>
          </div>
        </ERPModal>
      )}

      <ConfirmDialog open={trialClearAll} onClose={() => setTrialClearAll(false)} onConfirm={() => void clearTrial("all")} variant="danger"
        title={t("ล้างข้อมูลทดลองทั้งหมด?", "Clear all trial records?")}
        message={t(`ล้าง ${trialRows.length} รายการทดลอง (ไม่กระทบสต็อกจริง) · กดย้อนกลับได้ 10 วินาทีหลังล้าง`, `Clear ${trialRows.length} trial records (real stock unaffected) · undo for 10 s afterwards`)}
        confirmText={t("ล้างทั้งหมด", "Clear all")} />

      {lineOpen && (
        <ERPModal open onClose={() => setLineOpen(false)} size="md" storageKey="online-receive-line" title={t("บอทไลน์รับของ", "LINE receiving bot")}
          description={t("พนักงานพิมพ์ในกลุ่ม เช่น “TTM131 ดำ เข้า 50” → บอทถาม “ใช่ตัวนี้ไหม” → “เปิดขายเลยไหม” · พิมพ์ “ยกเลิก” ภายใน 10 นาทีเพื่อย้อน", "Staff type e.g. “TTM131 black in 50” → the bot asks “this one?” → “put on sale now?” · type “ยกเลิก” within 10 min to undo")}>
          <LineGroupSetup slot="online_receive" setupUrl="/api/online-stock/receive?setup=1" reloadKey={0} onOpenConsole={() => window.open("/admin/line", "_blank")}
            text={{
              purpose: t("รับของเข้าออนไลน์", "online receiving"),
              readyNote: t("พิมพ์รายการรับของในกลุ่มนี้ได้เลย บอทตอบด้วยปุ่ม (ไม่เสียโควตา) · คนพิมพ์ต้องผูกไลน์กับบัญชี ERP และมีสิทธิ์รับเข้า QC (เปิดขายต้องมีสิทธิ์ปรับสต๊อก)", "Type receipts in this group; the bot replies with buttons (no quota) · senders must link LINE to their ERP account and have QC receive permission (stock adjust to put on sale)"),
              pickHint: t("แนะนำกลุ่มที่ใช้รับของอย่างเดียว — ข้อความที่มีจำนวน (เช่น เข้า 50) จะถูกบอทอ่าน", "Use a group only for receiving — messages with quantities (e.g. “เข้า 50”) are read by the bot"),
              busyWarn: t("กลุ่มนี้ใช้กับระบบอื่นอยู่ — ข้อความรับของจะปนกับเรื่องอื่น", "This group is used by another system — receipts will mix with other chat"),
            }} />
        </ERPModal>
      )}
    </div>
  );
}
