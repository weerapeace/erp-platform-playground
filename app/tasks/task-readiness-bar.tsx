"use client";

// ============================================================
// แถบ "ความพร้อม" ใต้ความคืบหน้าในลิ้นชักงาน — ป้าย ✓/✕ ทีละเรื่อง (ยังขาดอะไร) · เจ้าของขอ 2026-11-21
//  • ตัวคำนวณ = lib/task-readiness (ใช้ตัวเช็กกลางของปุ่ม "ตรวจเร็ว" + สถานะลงร้านเดียวกับแถบ Platform)
//  • รายการที่เช็กตั้งต่อประเภทงานได้ที่ /tasks/settings (ui_config task_readiness_rules)
//  • กดป้ายที่ขาด → เปิด Parent SKU ที่ต้องแก้ (ป้าย Platform → เปิดตัวช่วยลงร้านที่แถบ Platform)
//  • อ่านอย่างเดียว ไม่แก้ข้อมูล
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { sizeFilled } from "@/lib/product-listing-checks";
import { cleanReadinessRules, readinessFocusTarget, readinessHint, readinessKeysFor, readinessSummary, taskReadiness, READINESS_MODES, READINESS_RULES_KEY, type ReadinessItem, type ReadinessParent, type ReadinessRules } from "@/lib/task-readiness";
import { InfoHint } from "@/components/info-hint";
import { useRefresh } from "@/lib/refresh-bus";
import { getTaskQuickCheck } from "./data";
import { platformLabel } from "./use-options";
import type { PlatformListedStatus } from "./task-platform-listing";
import type { FieldFocusTarget } from "@/lib/field-focus";
import { listingGateText, submitPath, PRE_REVIEW_STATUSES, REVIEW_STATUS } from "@/lib/task-review-flow";
import { listingDone, shopWaiveKey, waivedNote, waiveLabel, type ListingShop, type ListingShopItem } from "@/lib/task-listing-check";
import { ListingShopChips } from "./listing-shop-chips";

const SkuMultiPickerModal = dynamic(() => import("@/components/sku-multi-picker").then((m) => m.SkuMultiPickerModal), { ssr: false });
const ListingRulesModal = dynamic(() => import("./listing-rules-modal").then((m) => m.ListingRulesModal), { ssr: false });
// ลงแพลตฟอร์มจากงาน = ทีละร้าน (เจ้าของเลือก 2026-12-16 ข้อ ข1-ข4 · แทนตัวช่วยแบบติ๊กทุกร้าน)
const TaskListingShopsModal = dynamic(() => import("./task-listing-shops-modal").then((m) => m.TaskListingShopsModal), { ssr: false });
type ListingCheck = { mode: string; shops: ListingShopItem[]; platformIds: Partial<Record<ListingShop, string>>; parentIds?: string[] };

let rulesCache: Promise<ReadinessRules> | null = null;
export function loadReadinessRules(force = false): Promise<ReadinessRules> {
  if (!rulesCache || force) {
    rulesCache = apiFetch(`/api/ui-config?key=${READINESS_RULES_KEY}`).then((r) => r.json())
      .then((j) => cleanReadinessRules(j?.value)).catch(() => cleanReadinessRules(null));
  }
  return rulesCache;
}
export function clearReadinessRulesCache() { rulesCache = null; }

export function TaskReadinessBar({ taskId, taskType, platforms, parentKey, status, onOpenParent, onResult, accent, persist = false, onSaved, taskStatus, revisionNote, onSubmit, brandId, onListing, onPickSkus }: {
  taskId: string;
  taskType: string | null;
  platforms: string[];
  /** id Parent ที่ผูก (เปลี่ยน = โหลดใหม่) */
  parentKey: string;
  status: PlatformListedStatus;
  onOpenParent: (parentId: string, target?: FieldFocusTarget) => void;
  /** ส่งผลขึ้นไป (ใช้เตือนก่อนส่งตรวจ/เสร็จ) */
  onResult?: (items: ReadinessItem[]) => void;
  accent?: string;
  /** บันทึกผลลงงาน (แถบบนการ์ดบอร์ดใช้) — เปิดเฉพาะในลิ้นชักงาน */
  persist?: boolean;
  /** บันทึกผลแล้ว (ค่าเปลี่ยน) → หน้าแม่โหลดรายการงานใหม่ให้การ์ดอัปเดต */
  onSaved?: () => void;
  /** 📤 ความพร้อม 2 ชุด (เจ้าของเลือก 2026-12-14 · แบบ A): สถานะงาน → ลงร้านครบก่อนค่อยส่งตรวจ · ไม่ส่ง = แถบแบบเดิม */
  taskStatus?: string;
  /** โน้ตขอแก้ (สถานะ ต้องแก้) */
  revisionNote?: string | null;
  /** ปุ่ม "ส่งงาน" (ใช้ขั้นส่งตรวจเดิม) — คืน true = ส่งแล้ว */
  onSubmit?: (steps: string[]) => Promise<boolean>;
  brandId?: string | null;
  /** ผลชุด ② สด (ร้านที่ครบ/ทั้งหมด · null = ไม่เช็กร้าน) → หน้าแม่ทำป้าย "รอลงสินค้า" ที่หัวลิ้นชัก */
  onListing?: (v: { done: number; total: number } | null) => void;
  /** ยังไม่ได้เลือก SKU ของงาน (เพิ่มสี/แก้ไขสี) → ปุ่ม "เลือก SKU" ในแถบนี้ · หน้าแม่บันทึกลงงาน (คืน true = บันทึกแล้ว) */
  onPickSkus?: (skuIds: string[]) => Promise<boolean>;
}) {
  const t = useT();
  const [parents, setParents] = useState<ReadinessParent[] | null>(null);
  const [rules, setRules] = useState<ReadinessRules | null>(null);
  const [err, setErr] = useState(false);
  const [reloadN, setReloadN] = useState(0);

  useEffect(() => { let live = true; loadReadinessRules().then((r) => { if (live) setRules(r); }); return () => { live = false; }; }, []);
  useEffect(() => {
    let live = true; setErr(false);
    getTaskQuickCheck(taskId).then((ps) => { if (live) setParents(ps as ReadinessParent[]); }).catch(() => { if (live) { setErr(true); setParents([]); } });
    return () => { live = false; };
  }, [taskId, parentKey, reloadN]);

  const listed = useMemo(() => {
    if (!status.listed || !status.total) return status.list.length === 0 ? {} : null;
    const out: Record<string, boolean> = {};
    for (const code of status.known) out[code] = (status.listed[code] ?? 0) >= status.total;
    return out;
  }, [status.listed, status.known, status.total, status.list.length]); // ไม่ผูกทั้งก้อน status (กันวนอัปเดต)

  // ผูกด้วยข้อความ (ไม่ผูก array ที่หน้าแม่สร้างใหม่ทุกครั้ง) — กันวนอัปเดต
  const platformsKey = platforms.join(",");
  const items = useMemo(() => {
    if (!parents || !rules) return null;
    const keys = readinessKeysFor(rules, taskType).filter((k) => !(taskStatus !== undefined && k === "platform"));   // 2 ชุด = ร้านไปอยู่ชุด ② (ตรงกับฝั่งเซิร์ฟเวอร์ที่ไม่นับร้าน)
    return taskReadiness(parents, keys, { platforms: platformsKey ? platformsKey.split(",") : [], listed, platformLabel: (c) => platformLabel(c) || c });
  }, [parents, rules, taskType, platformsKey, listed, taskStatus]);
  // ส่งผลขึ้นไปเฉพาะตอนผลเปลี่ยนจริง (เทียบลายเซ็น) — หน้าแม่ setState แล้วเรนเดอร์ใหม่จะไม่วนกลับมา
  const sentSig = useRef("");
  const savedSig = useRef("");
  useEffect(() => {
    if (!items) return;
    const sig = items.map((i) => `${i.key}:${i.ok ? 1 : 0}:${i.pending ? 1 : 0}:${i.issues.length}`).join("|");
    if (sig === sentSig.current) return;
    sentSig.current = sig; onResult?.(items);
    // บันทึกผล (ผ่าน/ทั้งหมด) ให้แถบบนการ์ดบอร์ดงาน — รอสถานะลงร้านมาก่อน (ไม่บันทึกตอนยังมีข้อรอ) · ค่าเดิมเท่ากัน server ไม่เขียนซ้ำ
    if (!persist || items.some((i) => i.pending)) return;
    const s = readinessSummary(items); const key = `${s.done}/${s.total}`;
    if (key === savedSig.current) return;
    savedSig.current = key;
    void apiFetch(`/api/creative-tasks/${taskId}/readiness`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done: s.done, total: s.total }) })
      .then((r) => { if (r.ok) onSaved?.(); }).catch(() => undefined);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showAll, setShowAll] = useState(false);
  const toast = useToast();
  // ── ชุด ② ลงแพลตฟอร์ม (ข้อละ 1 ร้าน · lib/task-listing-check) ──
  const twoSets = taskStatus !== undefined;
  const [listing, setListing] = useState<ListingCheck | null | undefined>(undefined);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const listingSeq = useRef(0);
  const [submitting, setSubmitting] = useState(false);
  const loadListing = useCallback(async () => {
    const seq = ++listingSeq.current;   // โหลดซ้อนกัน = เอาผลของครั้งล่าสุดเท่านั้น
    if (!twoSets || !platformsKey) { setListing(null); return; }
    await apiFetch(`/api/creative-tasks/${taskId}/listing-check`).then((r) => r.json()).then((j) => { if (seq === listingSeq.current) setListing((j?.data as ListingCheck | null) ?? null); }).catch(() => { if (seq === listingSeq.current) setListing(null); });
  }, [taskId, twoSets, platformsKey]);
  useEffect(() => { void loadListing(); }, [loadListing, parentKey]);
  // ปิดลิ้นชักสินค้าที่เปิดไปแก้ (จากปุ่มไหนในงานก็ได้) → เช็กใหม่ทั้ง 2 ชุดทันที · กริ่งกลาง lib/refresh-bus (เจ้าของสั่ง 2027-01-01)
  useRefresh(() => { setReloadN((n) => n + 1); void loadListing(); });
  useEffect(() => {
    if (listing === undefined) return;
    const sh = listing?.shops ?? [];
    onListing?.(sh.length ? { done: sh.filter((s) => s.state === "ok" || s.state === "skipped").length, total: sh.length } : null);
  }, [listing]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shopBusy, setShopBusy] = useState(false);
  // "ไม่ลงร้านนี้" = ผูกกับสินค้า มีผลทุกงาน (platform_listing_skips)
  const setNotSold = async (it: ListingShopItem, ids: string[], on: boolean): Promise<boolean> => {
    const pid = listing?.platformIds[it.shop]; if (!pid || !ids.length) return false;
    const r = await apiFetch("/api/platform-catalog/listing-skips", { method: on ? "POST" : "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform_id: pid, parent_sku_ids: ids, reason: on ? "ข้ามจากงาน (ความพร้อมชุดลงแพลตฟอร์ม)" : undefined }) }).catch(() => null);
    await loadListing();
    return !!r?.ok;
  };
  // "ไม่ต้องอัปเดต" = เฉพาะงานนี้ (ตารางข้ามข้อของงาน)
  const setWaived = async (items: ListingShopItem[], on: boolean): Promise<boolean> => {
    const r = await apiFetch(`/api/creative-tasks/${taskId}/readiness-skips`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: items.map((i) => shopWaiveKey(i.shop)), on }) }).catch(() => null);
    await loadListing();
    return !!r?.ok;
  };
  const shopErr = (kind: "waived" | "not_sold") => toast.error(kind === "waived"
    ? t("บันทึกไม่สำเร็จ — ต้องมีสิทธิ์แก้งาน", "Couldn't save — you need permission to edit tasks")
    : t("บันทึกไม่สำเร็จ — ต้องมีสิทธิ์แก้การลงร้าน", "Couldn't save — you need permission to edit shop listings"));
  const runShop = async (fn: () => Promise<void>) => { if (shopBusy) return; setShopBusy(true); try { await fn(); } finally { setShopBusy(false); } };
  const doWaive = (items: ListingShopItem[]) => void runShop(async () => {
    if (!(await setWaived(items, true))) { shopErr("waived"); return; }
    const l = waiveLabel(listing?.mode ?? "new"), names = items.map((i) => i.label).join(", ");
    toast.undo(t(`${names}: ${l.th}แล้ว`, `${names}: ${l.en}`), async () => { if (!(await setWaived(items, false))) shopErr("waived"); });
  });
  const doNotSold = (it: ListingShopItem) => runShop(async () => {
    if (!(await setNotSold(it, it.parentIds, true))) { shopErr("not_sold"); return; }
    toast.undo(t(`ตั้ง ${it.label} เป็นไม่ลงร้านนี้แล้ว`, `${it.label} marked as not listed`), async () => { if (!(await setNotSold(it, it.parentIds, false))) shopErr("not_sold"); });
  });
  const doUndoShop = (it: ListingShopItem) => void runShop(async () => {
    const kind = it.mark?.kind ?? "not_sold";
    const set = (on: boolean) => kind === "waived" ? setWaived([it], on) : setNotSold(it, it.parentIds, on);
    if (!(await set(false))) { shopErr(kind); return; }
    toast.undo(t(`ยกเลิกของ ${it.label} แล้ว กลับมาเช็กตามปกติ`, `${it.label} is checked again`), async () => { if (!(await set(true))) shopErr(kind); });
  });
  // ⤼ ข้ามข้อ (เจ้าของเลือก 2026-12-14 ข้อ 3 + 6) — ข้าม = นับว่าผ่าน · ทุกวิธีเช็ก · ลงประวัติ · ยกเลิกได้
  const [skipBusy, setSkipBusy] = useState<string | null>(null);
  const setSkip = async (key: string, on: boolean): Promise<boolean> => {
    const r = await apiFetch(`/api/creative-tasks/${taskId}/readiness-skips`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, on }) }).catch(() => null);
    setReloadN((n) => n + 1);
    return !!r?.ok;
  };
  const doItemSkip = async (it: ReadinessItem, on: boolean) => {
    if (skipBusy) return;
    setSkipBusy(it.key);
    const ok = await setSkip(it.key, on);
    setSkipBusy(null);
    const label = t(it.label, it.label_en);
    if (!ok) { toast.error(t("บันทึกไม่สำเร็จ — ต้องมีสิทธิ์แก้งาน", "Couldn't save — you need permission to edit tasks")); return; }
    toast.undo(on ? t(`ข้าม "${label}" แล้ว (นับว่าผ่าน)`, `Skipped "${label}" (counts as done)`) : t(`ยกเลิกข้าม "${label}" แล้ว`, `"${label}" is checked again`),
      async () => { await setSkip(it.key, !on); });
  };
  const [pickOpen, setPickOpen] = useState(false);
  const [sizeBusy, setSizeBusy] = useState(false);
  // ปุ่ม "ไม่ต้องใส่ไซส์" (เจ้าของเลือก 2026-11-22) — ติ๊ก parent_skus_v2.size_not_needed ผ่าน API กลาง (ลงประวัติ) · ย้อนกลับได้จากแจ้งผล
  const noSizeIds = (parents ?? []).filter((p) => !sizeFilled(p)).map((p) => p.id);
  const setSizeNotNeeded = async (ids: string[], on: boolean): Promise<boolean> => {
    const res = await Promise.all(ids.map((id) => apiFetch(`/api/master-v2/parent-skus/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ size_not_needed: on }) }).then((r) => r.ok).catch(() => false)));
    const okIds = new Set(ids.filter((_, i) => res[i]));
    if (okIds.size) setParents((ps) => (ps ?? []).map((p) => (okIds.has(p.id) ? { ...p, size_not_needed: on } : p)));
    return okIds.size === ids.length;
  };
  const markNoSize = async () => {
    const ids = noSizeIds; if (!ids.length || sizeBusy) return;
    setSizeBusy(true);
    const ok = await setSizeNotNeeded(ids, true);
    setSizeBusy(false);
    if (!ok) { toast.error(t("บันทึกไม่สำเร็จ — อาจไม่มีสิทธิ์แก้สินค้า", "Save failed — you may not have permission to edit products")); return; }
    toast.undo(t(`ตั้งว่าไม่ต้องใส่ไซส์แล้ว (${ids.length} รุ่น)`, `Marked size not needed (${ids.length})`), async () => { await setSizeNotNeeded(ids, false); });
  };

  if (err) return <p className="text-[11px] text-slate-400">{t("ตรวจความพร้อมไม่สำเร็จ — ลองเปิดใหม่", "Couldn't check readiness — reopen to retry")}</p>;
  if (!items) return <div className="h-5 w-40 rounded bg-slate-100 animate-pulse" />;
  if (!items.length) return null;
  const sum = readinessSummary(items);
  // วิธีเช็กของงาน (เพิ่มสี/แก้ไขสี) — บอกว่าเช็ก SKU ไหน · ไอคอน ⓘ ท้ายแต่ละข้อ = เช็กยังไง (เจ้าของขอ 2026-12-10)
  const scope = (parents ?? []).find((p) => p.scope)?.scope ?? null;
  const mode = scope?.mode ?? "new";
  const targets = (parents ?? []).flatMap((p) => p.scope?.targets ?? []);
  const modeLabel = READINESS_MODES.find((m) => m.key === mode);
  const hint = (it: ReadinessItem) => <InfoHint label={t("เช็กยังไง", "How it's checked")} className="ml-0.5">{readinessHint(it.key, mode, scope?.since)}</InfoHint>;
  const skipBtn = (it: ReadinessItem) => (
    <button type="button" disabled={!!skipBusy} onClick={() => void doItemSkip(it, true)}
      title={t("ข้อนี้ไม่ต้องทำในงานนี้ — นับว่าผ่าน (ลงประวัติ · ยกเลิกได้)", "Not needed for this task — counts as done (logged · undoable)")}
      className="ml-0.5 rounded-full border border-slate-200 px-1.5 py-0.5 text-[10.5px] text-slate-500 hover:bg-slate-50 disabled:opacity-50">
      {skipBusy === it.key ? "…" : t("ข้าม", "Skip")}
    </button>
  );
  const singleParent = (parents ?? []).length === 1 ? parents![0].id : null;
  const pct = sum.total ? Math.round((sum.done / sum.total) * 100) : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <span>{twoSets ? <span className="font-medium text-sky-700">① {t("รายละเอียด", "Details")}</span> : t("ความพร้อมสินค้า", "Product readiness")}</span>
        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: sum.missing ? (twoSets ? "#0ea5e9" : (accent || "#8b5cf6")) : "#10b981" }} /></div>
        <span className={sum.missing ? "text-slate-600 font-medium" : "text-emerald-600 font-medium"}>{sum.done}/{sum.total}{!sum.missing && sum.total > 0 ? ` ${t("ครบ", "done")}` : ""}</span>
        {/* ครบ = เหลือแถบเดียว · ขาด = โชว์เฉพาะข้อที่ขาด · กดดูทั้งหมดได้ (เจ้าของเลือก 2026-11-22) */}
        {sum.done > 0 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="shrink-0 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10.5px] text-slate-500 hover:bg-slate-50">
            {showAll ? t("ซ่อน ▴", "Hide ▴") : sum.missing ? t(`ครบแล้ว ${sum.done} ▾`, `${sum.done} done ▾`) : t("ดูรายการ ▾", "Show ▾")}
          </button>
        )}
      </div>
      {mode !== "new" && modeLabel && (
        <div className="text-[10.5px] text-slate-500">
          {t(`เช็กแบบ${modeLabel.label}`, `Checked as ${modeLabel.label_en}`)}
          {" · "}
          {targets.length
            ? <>{t("SKU ของงาน", "Task SKUs")}: <span className="font-medium text-slate-600">{targets.slice(0, 8).join(", ")}{targets.length > 8 ? ` +${targets.length - 8}` : ""}</span>{scope?.source === "title" ? t(" (อ่านจากชื่องาน)", " (from task title)") : ""}</>
            : t("ยังไม่ได้เลือก SKU", "No SKU picked")}
          <InfoHint label={t("วิธีเช็ก", "Check mode")} className="ml-1">{modeLabel.hint}</InfoHint>
        </div>
      )}
      {/* ยังไม่ได้เลือก SKU = ข้อราย SKU เช็กแบบหลวม (เจ้าของขอ 2026-12-14 ข้อ 7) → เตือนชัด + เลือกได้ตรงนี้ */}
      {mode !== "new" && modeLabel && !targets.length && (parents ?? []).length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
          <span>⚠ {mode === "add_color"
            ? t("ยังไม่ได้เลือก SKU สีใหม่ — ข้อรูป/ราคา/ชื่อสี เช็กไม่ได้", "No new-colour SKU picked — image/price/colour checks can't run")
            : t("ยังไม่ได้เลือก SKU ที่แก้ — ข้อ \"แก้รูป SKU\" จะนับ SKU ไหนก็ได้ที่ถูกแก้", "No edited SKU picked — \"SKU images edited\" counts any SKU that was edited")}</span>
          {onPickSkus && (
            <button type="button" onClick={() => setPickOpen(true)} className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100">
              + {mode === "add_color" ? t("เลือก SKU สีใหม่", "Pick new-colour SKUs") : t("เลือก SKU ที่แก้", "Pick edited SKUs")}
            </button>
          )}
          <span className="text-amber-700/80">{t("หรือใส่รหัสสีในชื่องาน (เช่น MGN161-10)", "or put the colour code in the task title (e.g. MGN161-10)")}</span>
        </div>
      )}
      {pickOpen && onPickSkus && (
        <SkuMultiPickerModal open parentSkuId={singleParent}
          title={mode === "add_color" ? t("เลือก SKU สีใหม่ของงาน", "Pick the task's new-colour SKUs") : t("เลือก SKU ที่แก้ในงาน", "Pick the SKUs edited in this task")}
          description={singleParent ? t("แสดงเฉพาะ SKU ของสินค้าในงานนี้ · บันทึกลงงานทันที (แก้/เอาออกได้ที่ช่อง SKU ของงาน)", "Only this product's SKUs · saved to the task (edit or remove in the task's SKU field)") : undefined}
          onClose={() => setPickOpen(false)}
          onConfirm={async (skus) => {
            setPickOpen(false);
            if (!skus.length) return;
            const ok = await onPickSkus(skus.map((x) => x.id));
            if (ok) { toast.success(t(`เลือก SKU แล้ว ${skus.length} ตัว`, `${skus.length} SKUs picked`)); setReloadN((n) => n + 1); }
            else toast.error(t("บันทึก SKU ไม่สำเร็จ — ต้องมีสิทธิ์แก้งาน", "Couldn't save SKUs — you need permission to edit tasks"));
          }} />
      )}
      <div className="flex flex-wrap gap-1 empty:hidden">
        {items.map((it) => {
          const label = t(it.label, it.label_en);
          if (it.pending) return <span key={it.key} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-400">… {label}{hint(it)}</span>;
          if (it.skipped) return (
            <span key={it.key} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500"
              title={t(`ข้ามเมื่อ ${new Date(it.skipped.at).toLocaleString("th-TH")}`, `Skipped ${new Date(it.skipped.at).toLocaleString("en-GB")}`)}>
              ⤼ {label} · {t("ข้ามแล้ว", "skipped")}{it.skipped.by ? ` · ${it.skipped.by}` : ""}{hint(it)}
              <button type="button" disabled={!!skipBusy} onClick={() => void doItemSkip(it, false)} className="ml-0.5 rounded-full border border-slate-300 px-1.5 text-[10.5px] text-slate-600 hover:bg-white disabled:opacity-50">
                {skipBusy === it.key ? "…" : t("ยกเลิกข้าม", "Unskip")}
              </button>
            </span>
          );
          if (it.ok) return showAll ? <span key={it.key} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">✓ {label}{hint(it)}</span> : null;
          // 🎯 กด = เปิดสินค้าแล้วพาไปช่องที่ต้องกรอก + กะพริบ (ตารางกลาง READINESS_FOCUS · ของกลาง lib/field-focus)
          const target = readinessFocusTarget(it, parents ?? []);
          const canJump = !!target;
          const chip = (
            <button key={it.key} type="button" title={[...it.issues, canJump ? t("กดเพื่อไปกรอก", "Click to fill it in") : ""].filter(Boolean).join("\n")} disabled={!canJump}
              onClick={() => { if (target) onOpenParent(target.parentId, { tab: target.tab, field: target.field, rowText: target.rowText }); }}
              className={`inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700 ${canJump ? "hover:bg-rose-100 cursor-pointer" : "cursor-help"}`}>
              ✕ {label}{it.issues.length > 1 && <span className="text-rose-400">({it.issues.length})</span>}
            </button>
          );
          if (it.key === "size" && noSizeIds.length > 0) return (
            <span key={it.key} className="inline-flex items-center gap-1">
              {chip}{hint(it)}{skipBtn(it)}
              <button type="button" disabled={sizeBusy} onClick={() => void markNoSize()}
                title={t("สินค้านี้ไม่มีขนาดให้วัด — ไม่ต้องเตือนเรื่องขนาดอีก (น้ำหนักยังต้องใส่) · ย้อนกลับได้", "This product has no size to measure — stop warning about size (weight still required) · undoable")}
                className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-50 disabled:opacity-50">
                {sizeBusy ? "…" : t("ไม่ต้องใส่ไซส์", "No size needed")}
              </button>
            </span>
          );
          return <span key={it.key} className="inline-flex items-center">{chip}{hint(it)}{skipBtn(it)}</span>;
        })}
      </div>
      {twoSets && setTwoAndSubmit()}
    </div>
  );

  // ── ชุด ② + ปุ่มส่งงาน (ใช้ค่าในฟังก์ชันหลัก) ──
  function setTwoAndSubmit() {
    const steps = submitPath(taskStatus ?? "");
    const detailsOk = sum.missing === 0 && !items!.some((i) => i.pending);
    const shops = listing?.shops ?? [];
    const lDone = shops.filter((s) => s.state === "ok" || s.state === "skipped").length;
    const lAll = listingDone(shops);
    const waived = listing ? waivedNote(listing.mode, shops) : null;
    const addColor = listing?.mode === "add_color" || listing?.mode === "edit_color";
    const missShops = shops.filter((s) => s.state !== "ok" && s.state !== "skipped").map((s) => s.label);
    // 🏬 แบบ A (เจ้าของเลือก 2026-12-14): ลงร้านครบก่อนค่อยส่งตรวจ — ① ครบแต่ร้านยังไม่ครบ = รอลงสินค้า (ยังอยู่กำลังทำ)
    const waitListing = detailsOk && shops.length > 0 && !lAll && (PRE_REVIEW_STATUSES as readonly string[]).includes(taskStatus ?? "");
    const submit = async () => {
      if (!onSubmit || !steps || submitting) return;
      // ข้อ 2: ปุ่มกดได้ แต่ร้านยังไม่ครบ = เด้งบอกร้านที่ขาด ไม่ส่ง (เซิร์ฟเวอร์กันซ้ำอีกชั้น)
      if (listing && shops.length && !lAll) { const m = listingGateText(missShops); toast.error(t(m.th, m.en)); return; }
      setSubmitting(true);
      try { await onSubmit(steps); } finally { setSubmitting(false); }
    };
    return (
      <div className="space-y-1.5 pt-0.5">
        {taskStatus === "revision" && revisionNote && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">↩ {t("ขอแก้", "Changes requested")}: {revisionNote}</p>
        )}
        {taskStatus === REVIEW_STATUS && <p className="text-[11px] text-amber-700">⏳ {t("ส่งงานแล้ว — รอหัวหน้าอนุมัติ (Discord / ในระบบ)", "Submitted — waiting for approval (Discord / in app)")}</p>}
        {taskStatus === REVIEW_STATUS && waived && <p data-waived-note className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{t("ร้านที่กดผ่าน", "Shops passed by hand")} — {t(waived.th, waived.en)}</p>}
        {waitListing && (
          <p className="text-[11px] text-amber-700">
            {t(`ยังขาด: ${missShops.join(", ")} · ลงให้ครบ หรือกดไม่ต้องอัปเดต แล้วส่งงานได้`, `Missing: ${missShops.join(", ")} · finish listing or mark as no update needed, then submit`)}</p>
        )}
        {onSubmit && steps && (
          <button type="button" disabled={!detailsOk || submitting} onClick={() => void submit()}
            title={!detailsOk ? t("กรอกรายละเอียดชุด ① ให้ครบก่อน", "Complete set ① first") : waitListing ? t("ลงร้านชุด ② ให้ครบก่อน แล้วค่อยส่งตรวจ", "Finish set ② listing first, then submit") : t("ส่งให้หัวหน้าตรวจทั้ง 2 ชุด", "Send both sets for review")}
            className="h-7 rounded-md bg-sky-600 px-3 text-[12px] font-medium text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400">
            {submitting ? t("กำลังส่ง…", "Sending…") : taskStatus === "revision" ? t("ส่งงานอีกครั้ง", "Resubmit") : t("ส่งงาน", "Submit")}
          </button>
        )}
        {listing === undefined ? <div className="h-4 w-32 rounded bg-slate-100 animate-pulse" /> : listing && shops.length > 0 && (
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-violet-700">② {t("ลงแพลตฟอร์ม", "Listing")}</span>
              <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${shops.length ? Math.round((lDone / shops.length) * 100) : 0}%`, background: lAll ? "#10b981" : "#8b5cf6" }} /></div>
              <span className={lAll ? "text-emerald-600 font-medium" : "text-slate-600 font-medium"}>{lDone}/{shops.length}</span>
              <button type="button" onClick={() => setRulesOpen(true)} className="shrink-0 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10.5px] text-slate-500 hover:bg-slate-50">{t("ดูกฎ", "Rules")}</button>
            </div>
            {/* ชุด ② ไม่ล็อกรออนุมัติแล้ว (แบบ A) — ทำได้ตลอด */}
            {(
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <ListingShopChips mode={listing.mode} shops={shops} busy={shopBusy}
                  productCodes={(it) => (parents ?? []).filter((p) => it.parentIds.includes(p.id)).map((p) => p.code).filter(Boolean).join(", ") || t("สินค้านี้", "This product")}
                  canNotSold={(it) => !!listing.platformIds[it.shop]}
                  onWaive={doWaive} onNotSold={doNotSold} onUndo={doUndoShop}
                  onOpen={(it) => { const pid = it.parentIds[0]; if (pid) onOpenParent(pid, { tab: "platforms" }); }} />
                {!lAll && (
                  <button type="button" onClick={() => setWizardOpen(true)}
                    className="h-6 rounded-full border border-violet-300 bg-violet-600 px-2.5 text-[11px] font-medium text-white hover:bg-violet-700">
                    {addColor ? t("ส่งสีใหม่ขึ้นร้าน", "Send new colours to shops") : t("ลงแพลตฟอร์ม", "List on shops")}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {rulesOpen && listing && (
          <ListingRulesModal mode={listing.mode} shops={shops} parentIds={listing.parentIds ?? (parents ?? []).map((p) => p.id)} onReload={loadListing} onClose={() => setRulesOpen(false)} />
        )}
        {wizardOpen && (
          <TaskListingShopsModal parents={(parents ?? []).map((p) => ({ id: p.id, code: p.code ?? null, name: p.name ?? null }))}
            onClose={() => { setWizardOpen(false); void status.reload(); void loadListing(); }} />
        )}
      </div>
    );
  }
}
