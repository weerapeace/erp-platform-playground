"use client";
/**
 * 🖼 ผลรายร้านของชุดโปร + ปุ่มสั่งงาน (ยิงร้านจริง — ถามยืนยันก่อนทุกปุ่ม)
 *   รอบ 4 (5.5/5.8): แถวละ 1 รุ่น + ไอคอนสถานะรายร้าน · รูปก่อน/หลัง กดดูใหญ่ · กรองร้าน/สถานะ (มีปัญหา) · ค้นรุ่น
 *     เลือกหลายรุ่น (ของกลาง select-mode) → ส่งใหม่ / ย้อนปกเดิมเฉพาะที่เลือก · ยอดขายระหว่างโปร vs ก่อนโปร (sales-card)
 *   ทำเดี๋ยวนี้ · เริ่มเดี๋ยวนี้ · ตรวจสถานะตอนนี้ (รายการรอร้านตรวจ — อ่านร้านอย่างเดียว) · ย้อนปกเดิมเดี๋ยวนี้ · ลองใหม่ (ทั้งหมด/รายการ) · ย้อนทับเลย (รายการที่มีคนเปลี่ยนปกเอง) · ยกเลิกการยืนยัน
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePushOpen } from "@/components/push-open";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { ImageLightbox, type LightboxImage } from "@/components/image-lightbox";
import { CAMPAIGN_STATUS, ON_SHOP, PLATFORM_LABEL, PROMO_PLATFORMS, REVIEW_PLATFORMS, STILL_IN_REVIEW, TARGET_STATUS, applyDueAt, campaignProgress, countTargets, isRevertDue, isReviewOverdue, thTime, type PromoPlatform, type TargetStatus } from "@/lib/promo-cover";
import { confirmCampaign, getCampaign, getResults, imgUrl, runCampaign, runUntilDone, type CampaignResults, type Full, type Item, type RunMode, type RunResult, type Target } from "./api";
import { Pill, Thumb } from "./parts";
import { SalesCard } from "./sales-card";

type Ask = { title: string; message: string; confirm: string; danger?: boolean; run: () => Promise<void> };
type Filter = TargetStatus | "all" | "problem";
/** ส่งใหม่ได้จากสถานะไหน (ตรงกับ API mode resend) */
const RESEND_FROM: ReadonlySet<TargetStatus> = new Set<TargetStatus>(["failed", "skipped", "conflict", "review", "reverted"]);
const isOver = (t: Target) => t.error !== STILL_IN_REVIEW && isReviewOverdue(t);
const isProblem = (t: Target) => t.status === "failed" || t.status === "revert_failed" || t.status === "conflict" || isOver(t);
const SHORT: Record<PromoPlatform, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE", website: "เว็บ" };

/** ไอคอนสถานะ 1 ร้าน (ชื่อร้านย่อ + สี) — เลื่อนเมาส์ดูสถานะ/เหตุผล */
function ShopMark({ t }: { t: Target }) {
  const over = isOver(t);
  const st = TARGET_STATUS[t.status];
  const mark = over ? "!" : t.status === "applied" ? "✓" : t.status === "failed" || t.status === "revert_failed" ? "✕" : t.status === "review" ? "…" : t.status === "reverted" ? "↩" : "";
  return <Pill tone={over ? "bad" : st.tone} className="!px-1.5 !text-[11px]"><span title={`${t.label ?? PLATFORM_LABEL[t.platform]} · ${over ? "ร้านตรวจค้างเกินเวลา" : st.label}${t.error ? ` — ${t.error}` : ""}`}>{SHORT[t.platform]} {mark}</span></Pill>;
}

const btnSm = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";

export function PromoResults({ full, canRun, onReload }: { full: Full; canRun: boolean; onReload: () => Promise<void> }) {
  const toast = useToast();
  const pushOpen = usePushOpen();
  const c = full.campaign;
  const [filter, setFilter] = useState<Filter>("all");
  const [shop, setShop] = useState<PromoPlatform | "">("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [box, setBox] = useState<{ images: LightboxImage[]; index: number }>({ images: [], index: -1 });
  const [sales, setSales] = useState<CampaignResults | null>(null);
  const [salesErr, setSalesErr] = useState<string | null>(null);
  const showSales = c.status === "live" || c.status === "ended";
  const loadSales = useCallback(() => { setSalesErr(null); getResults(c.id).then(setSales).catch((e) => setSalesErr((e as Error).message)); }, [c.id]);
  useEffect(() => { setSales(null); if (showSales) loadSales(); }, [showSales, loadSales]);
  useEffect(() => { setSel(new Set()); setQ(""); setShop(""); setFilter("all"); }, [c.id]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const counts = countTargets(full.targets);
  const codeOf = useMemo(() => new Map(full.items.map((i) => [i.id, i])), [full.items]);
  const shopsInSet = PROMO_PLATFORMS.filter((p) => full.targets.some((t) => t.platform === p));
  const problemCount = full.targets.filter(isProblem).length;
  // แถวละ 1 รุ่น: เป้าหมายของรุ่นนั้น (ตามตัวกรองร้าน) · ผ่านตัวกรองสถานะถ้ามีอย่างน้อย 1 ร้านตรง
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const byItem = new Map<string, Target[]>();
    for (const t of full.targets) { if (shop && t.platform !== shop) continue; const a = byItem.get(t.item_id); if (a) a.push(t); else byItem.set(t.item_id, [t]); }
    const out: { item: Item; targets: Target[] }[] = [];
    for (const it of full.items) {
      const ts = byItem.get(it.id); if (!ts?.length) continue;
      if (s && !`${it.code} ${it.name}`.toLowerCase().includes(s)) continue;
      if (filter === "problem" ? !ts.some(isProblem) : filter !== "all" && !ts.some((t) => t.status === filter)) continue;
      out.push({ item: it, targets: ts });
    }
    return out;
  }, [full.targets, full.items, shop, q, filter]);
  const sm = useSelectMode({ order: rows.map((r) => r.item.id), selected: sel, onChange: setSel, enabled: canRun });
  const picked = rows.filter((r) => sel.has(r.item.id)).flatMap((r) => r.targets);
  const canResend = (c.status === "scheduled" || c.status === "live") && !c.revert_requested_at;
  const resendIds = picked.filter((t) => RESEND_FROM.has(t.status)).map((t) => t.id);
  const revertIds = picked.filter((t) => t.status === "applied" || t.status === "review" || t.status === "revert_failed").map((t) => t.id);
  const openBox = (it: Item, index: number) => {
    const before = full.targets.find((t) => t.item_id === it.id && t.before_cover_url)?.before_cover_url ?? imgUrl(it.cover_key, 1200);
    const promo = imgUrl(it.promo_key, 1200);
    const images: LightboxImage[] = [...(before ? [{ url: before, label: `${it.code} · ปกเดิม` }] : []), ...(promo ? [{ url: promo, label: `${it.code} · ปกโปร` }] : [])];
    if (images.length) setBox({ images, index: Math.min(index, images.length - 1) });
  };
  const progress1 = campaignProgress(counts);
  const backTotal = counts.reverted + counts.revert_failed + counts.applied + counts.review + counts.conflict;
  const onShop = full.targets.filter((t) => ON_SHOP.has(t.status)).length;
  const startFuture = !!c.starts_at && Date.parse(c.starts_at) > Date.now();
  const nextDue = Math.min(...PROMO_PLATFORMS.filter((p) => c.platforms.includes(p)).map((p) => applyDueAt(c, p) ?? Infinity));

  /** ย้อนปกเดิมเฉพาะที่เลือก (ชุดยังใช้ต่อ) — เรียกซ้ำถ้าหมดเวลารอบ */
  const doRevertSome = async (ids: string[]) => {
    setBusy("revert_some"); setProgress(`กำลังย้อนปกเดิม ${ids.length} รายการ…`);
    const total = { reverted: 0, failed: 0, conflict: 0, remaining: 0 };
    try {
      for (let i = 0; i < 10; i++) {
        const r = await runCampaign(c.id, "revert_some", ids);
        total.reverted += r.reverted; total.failed += r.failed; total.conflict += r.conflict; total.remaining = r.remaining;
        setProgress(`ย้อนแล้ว ${total.reverted} · ไม่ผ่าน ${total.failed}${r.remaining ? ` · เหลือ ${r.remaining}` : ""}`);
        if (!r.timedOut) break;
      }
      const msg = `ย้อนปกเดิม ${total.reverted} รายการ${total.failed ? ` · ไม่ผ่าน ${total.failed}` : ""}${total.conflict ? ` · มีคนเปลี่ยนปกเอง ${total.conflict} (ไม่ทับ)` : ""}${total.remaining ? ` · รอร้านตรวจ ${total.remaining}` : ""}`;
      if (total.failed || total.conflict) toast.warning(msg); else toast.success(msg);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); setProgress(null); await onReload(); }
  };
  const doRun = async (mode: RunMode, label: string, ids?: string[]) => {
    // เปิดหน้าให้เช็กหลังส่ง (ของกลาง push-open · ค่าเริ่มปิด) — ต้องเตรียมแท็บ "ก่อน await" ตอนยังอยู่ในจังหวะกดยืนยัน
    const touch: ReadonlySet<TargetStatus> = new Set<TargetStatus>(
      mode === "run" || mode === "start_now" ? ["pending"] : mode === "resend" ? [...RESEND_FROM] : mode === "retry" ? ["failed", "revert_failed"] : mode === "revert" ? ["applied", "review", "revert_failed"] : ["conflict", "revert_failed", "review"]);
    const before = new Map(full.targets.map((t) => [t.id, t.status]));
    const affected = full.targets.filter((t) => touch.has(t.status) && (!ids || ids.includes(t.id)));
    const session = affected.length ? pushOpen.prepare([...new Set(affected.map((t) => t.platform))].map((code) => ({ code }))) : null;
    setBusy(label); setProgress("กำลังทำ…");
    try {
      const r: RunResult = await runUntilDone(c.id, mode, (_x, total) => setProgress(`ส่งปกโปร ${total.applied} · ย้อน ${total.reverted} · ไม่ผ่าน ${total.failed}${total.remaining ? ` · เหลือ ${total.remaining}` : ""}`), ids);
      const msg = `ส่งปกโปร ${r.applied} · ย้อนปกเดิม ${r.reverted}${r.failed ? ` · ไม่ผ่าน ${r.failed}` : ""}${r.conflict ? ` · มีคนเปลี่ยนปกเอง ${r.conflict}` : ""}${r.remaining ? ` · ค้าง ${r.remaining} (ตัวตั้งเวลาทำต่อ)` : ""}`;
      if (r.failed || r.conflict) toast.warning(msg); else toast.success(r.applied + r.reverted ? msg : "ไม่มีงานที่ถึงเวลา");
      if (session) {
        const fresh = await getCampaign(c.id).catch(() => null);
        const done = (fresh?.targets ?? []).filter((t) => before.get(t.id) !== t.status && (t.status === "applied" || t.status === "review" || t.status === "reverted"));
        session.finish(done.map((t) => ({
          code: t.platform, shopName: t.label ?? PLATFORM_LABEL[t.platform], productId: t.platform === "website" ? t.parent_sku_id : t.external_product_id ?? null,
          label: codeOf.get(t.item_id)?.code, shopRef: t.shop_ref ?? null,
          state: t.status === "review" || (t.status === "reverted" && REVIEW_PLATFORMS.has(t.platform)) ? "review" as const : "live" as const,
          ...(t.platform === "website" ? { links: { sellerCenter: t.web_slug ? `${window.location.origin}/website/${t.web_slug}?tab=listings` : null, sellerExact: true, sellerLabel: "หน้าแก้ใน ERP" } } : {}),
        })));
      }
    } catch (e) { session?.finish([]); toast.error((e as Error).message); }
    finally { setBusy(null); setProgress(null); await onReload(); }
  };
  const confirmRun = (a: Ask) => setAsk(a);
  // ตรวจสถานะตอนนี้ — อ่านร้านอย่างเดียว ไม่แก้รูปบนร้าน (ไม่ต้องถามยืนยัน)
  const reviewing = full.targets.filter((t) => t.status === "review" && t.error !== STILL_IN_REVIEW).length;
  const overdue = full.targets.filter((t) => t.error !== STILL_IN_REVIEW && isReviewOverdue(t)).length;
  const canCheck = reviewing > 0 && (c.status === "scheduled" || c.status === "live") && !isRevertDue(c);
  const doCheck = async () => {
    setBusy("check"); setProgress(`กำลังตรวจสถานะบนร้าน ${reviewing} รายการ…`);
    try {
      const r = await runCampaign(c.id, "check");
      const k = r.check;
      const msg = k ? `ตรวจ ${k.checked} รายการ · ร้านผ่าน ${k.passed} · ยังตรวจ ${k.waiting + k.overdue}${k.rejected ? ` · ไม่ผ่าน ${k.rejected}` : ""}${k.changed ? ` · มีคนเปลี่ยนเอง ${k.changed}` : ""}${k.skipped ? ` · อ่านร้านไม่ได้ ${k.skipped}` : ""}${k.timedOut ? " · ยังไม่ครบ กดอีกครั้ง" : ""}` : "ตรวจแล้ว";
      if (k && (k.rejected || k.changed || k.skipped)) toast.warning(msg); else toast.success(msg);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); setProgress(null); await onReload(); }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-800">ผลรายร้าน <Pill tone={CAMPAIGN_STATUS[c.status].tone} className="ml-1">{CAMPAIGN_STATUS[c.status].label}</Pill></p>
          <p className="text-[12px] text-slate-500">
            {c.status === "scheduled" && (Number.isFinite(nextDue) ? `เริ่มส่ง ${thTime(new Date(nextDue).toISOString())}` : "รอส่ง")}
            {c.status === "live" && (c.revert_requested_at ? "กำลังย้อนปกเดิม" : c.ends_at ? `จบ ${thTime(c.ends_at)}${c.auto_revert ? " → ย้อนปกเดิมเอง" : " (ไม่ย้อนเอง)"}` : "ไม่มีวันจบ — กดย้อนเอง")}
            {c.status === "ended" && `ย้อนปกเดิมแล้ว ${counts.reverted}/${backTotal}${counts.revert_failed + counts.conflict ? ` · ต้องดู ${counts.revert_failed + counts.conflict}` : ""}`}
            {c.status !== "ended" && counts.total > 0 && <span className="ml-1">· {progress1.text}</span>}
            {overdue > 0 && <span className="ml-1 font-medium text-rose-700">· ร้านตรวจค้างเกินเวลา {overdue} รายการ</span>}
          </p>
        </div>
        {canRun && !c.deleted_at && (
          <div className="flex flex-wrap gap-1.5">
            {(c.status === "scheduled" || c.status === "live") && (
              <button type="button" className={btnSm} disabled={!!busy} onClick={() => confirmRun({ title: "ทำงานที่ถึงเวลาเดี๋ยวนี้", message: "ระบบจะส่ง/ย้อนปกบนร้านจริงเฉพาะรายการที่ถึงเวลาแล้ว (ไม่ต้องรอตัวตั้งเวลา 5 นาที)", confirm: "ทำเดี๋ยวนี้", run: () => doRun("run", "run") })}>
                <Icon name="refresh" /> ทำเดี๋ยวนี้
              </button>
            )}
            {c.status === "scheduled" && startFuture && (
              <button type="button" className={btnSm} disabled={!!busy} onClick={() => confirmRun({ title: "เริ่มโปรเดี๋ยวนี้", message: `เลื่อนเวลาเริ่มจาก ${thTime(c.starts_at)} เป็นตอนนี้ แล้วส่งปกโปรขึ้นร้านจริงทันที`, confirm: "เริ่มเดี๋ยวนี้", run: () => doRun("start_now", "start") })}>
                <Icon name="open" /> เริ่มเดี๋ยวนี้
              </button>
            )}
            {(c.status === "scheduled" || c.status === "live") && onShop > 0 && (
              <button type="button" className={`${btnSm} text-rose-700`} disabled={!!busy} onClick={() => confirmRun({ title: "ย้อนปกเดิมเดี๋ยวนี้", message: `เอาปกเดิมกลับทุกร้าน (${onShop} รายการ) และจบชุดโปรนี้ · รายการที่มีคนเปลี่ยนปกเองระหว่างโปร ระบบจะไม่ทับ`, confirm: "ย้อนปกเดิม", danger: true, run: () => doRun("revert", "revert") })}>
                <Icon name="back" /> ย้อนปกเดิมเดี๋ยวนี้
              </button>
            )}
            {canCheck && (
              <button type="button" className={`${btnSm} ${overdue ? "border-rose-300 text-rose-700" : ""}`} disabled={!!busy} onClick={() => void doCheck()} title="อ่านสถานะบนร้านจริงตอนนี้ (ไม่แก้รูปบนร้าน) · ปกติระบบเช็กเองทุก 1 ชม.">
                <Icon name="search" /> {busy === "check" ? "กำลังตรวจ…" : `ตรวจสถานะตอนนี้ (${reviewing})`}
              </button>
            )}
            {(counts.failed + counts.revert_failed) > 0 && (
              <button type="button" className={btnSm} disabled={!!busy} onClick={() => confirmRun({ title: "ลองใหม่ทั้งหมด", message: `ลองส่ง/ย้อนรายการที่ไม่ผ่านอีกครั้ง (${counts.failed + counts.revert_failed} รายการ) บนร้านจริง`, confirm: "ลองใหม่", run: () => doRun("retry", "retry") })}>
                <Icon name="refresh" /> ลองใหม่ที่ไม่ผ่าน
              </button>
            )}
            {c.status === "scheduled" && onShop === 0 && (
              <button type="button" className={btnSm} disabled={!!busy} onClick={async () => { setBusy("undo"); try { await confirmCampaign(c.id, { undo: true }); toast.success("กลับเป็นร่างแล้ว — แก้ต่อได้"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); await onReload(); } }}>
                <Icon name="edit" /> ยกเลิกการยืนยัน (กลับไปแก้)
              </button>
            )}
          </div>
        )}
      </div>
      {progress && <p className="rounded-md bg-sky-50 px-2 py-1.5 text-[12px] text-sky-800">{progress} — อย่าเพิ่งปิดหน้านี้</p>}

      {/* สรุปต่อร้าน */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {PROMO_PLATFORMS.filter((p) => full.targets.some((t) => t.platform === p)).map((p) => {
          const n = countTargets(full.targets.filter((t) => t.platform === p));
          return (
            <div key={p} className="rounded-lg bg-slate-50 p-2">
              <p className="text-[12px] text-slate-500">{PLATFORM_LABEL[p]}</p>
              <p className="text-[13px] text-slate-800">{n.applied + n.review > 0 && <span className="text-emerald-700">ขึ้น {n.applied}{n.review ? ` · รอตรวจ ${n.review}` : ""} </span>}
                {n.reverted > 0 && <span className="text-slate-600">ย้อน {n.reverted} </span>}
                {n.pending > 0 && <span className="text-slate-600">รอ {n.pending} </span>}
                {n.failed + n.revert_failed > 0 && <span className="text-rose-700">ไม่ผ่าน {n.failed + n.revert_failed} </span>}
                {n.conflict > 0 && <span className="text-amber-700">เปลี่ยนเอง {n.conflict}</span>}</p>
            </div>
          );
        })}
      </div>

      {/* ผลลัพธ์ยอดขาย (กำลังใช้/จบแล้ว) */}
      {(c.status === "live" || c.status === "ended") && <SalesCard data={sales} err={salesErr} onRetry={loadSales} />}

      {/* ตัวกรอง: ค้นรุ่น · ร้าน · สถานะ (มีปัญหา = ไม่ผ่าน/มีคนเปลี่ยนเอง/ค้างเกินเวลา) */}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นรหัส/ชื่อรุ่น…" aria-label="ค้นรุ่น" className="h-8 min-w-[9rem] flex-1 rounded-md border border-slate-300 px-2 text-[13px]" />
        <select value={shop} onChange={(e) => setShop(e.target.value as PromoPlatform | "")} aria-label="ร้าน" className="h-8 rounded-md border border-slate-300 px-2 text-[13px]">
          <option value="">ทุกร้าน</option>
          {shopsInSet.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
        </select>
        <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="สถานะ" className="h-8 rounded-md border border-slate-300 px-2 text-[13px]">
          <option value="all">ทุกสถานะ ({counts.total})</option>
          {problemCount > 0 && <option value="problem">มีปัญหา ({problemCount})</option>}
          {(["pending", "applied", "review", "failed", "conflict", "revert_failed", "reverted", "skipped"] as const).filter((s) => counts[s] > 0).map((s) => <option key={s} value={s}>{TARGET_STATUS[s].label} ({counts[s]})</option>)}
        </select>
      </div>

      {sm.mode && <SelectModeBar count={sel.size} total={rows.length} onAll={sm.selectAll} onClear={sm.exit} unit="รุ่น" />}
      {sel.size > 0 && canRun && !c.deleted_at && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-slate-600">เลือก {sel.size} รุ่น{shop ? ` · เฉพาะ ${PLATFORM_LABEL[shop]}` : ""}:</span>
          <button type="button" className={btnSm} disabled={!!busy || !canResend || !resendIds.length} title={canResend ? undefined : "ส่งใหม่ได้เฉพาะชุดที่รอเริ่ม/กำลังใช้ (ไม่ได้กำลังย้อน)"}
            onClick={() => confirmRun({ title: `ส่งปกโปรใหม่ ${resendIds.length} รายการ`, message: `รายการที่ส่งไม่ผ่าน/ถูกข้าม/มีคนเปลี่ยนเอง/รอร้านตรวจ/ย้อนแล้ว ของ ${sel.size} รุ่นที่เลือก จะถูกส่งปกโปรขึ้นร้านจริงอีกครั้ง · ปกเดิมก่อนโปรยังเก็บไว้ ย้อนกลับได้`, confirm: "ส่งใหม่", run: async () => { await doRun("resend", "resend", resendIds); setSel(new Set()); } })}>
            <Icon name="upload" /> ส่งใหม่ ({resendIds.length})
          </button>
          <button type="button" className={`${btnSm} text-rose-700`} disabled={!!busy || !revertIds.length}
            onClick={() => confirmRun({ title: `ย้อนปกเดิม ${revertIds.length} รายการ`, message: `เอาปกเดิมก่อนโปรกลับ เฉพาะ ${sel.size} รุ่นที่เลือก (ชุดยังใช้ต่อกับรุ่นอื่น) · รายการที่มีคนเปลี่ยนปกเองระหว่างโปร ระบบจะไม่ทับ`, confirm: "ย้อนปกเดิม", danger: true, run: async () => { await doRevertSome(revertIds); setSel(new Set()); } })}>
            <Icon name="back" /> ย้อนปกเดิม ({revertIds.length})
          </button>
        </div>
      )}

      {rows.length === 0 ? <p className="py-4 text-center text-[13px] text-slate-500">{full.targets.length ? "ไม่มีรุ่นที่ตรงตัวกรอง" : "ยังไม่มีรายการ"}</p> : (
        <ul className="divide-y divide-slate-100">
          {rows.slice(0, 300).map(({ item: it, targets: ts }) => {
            const before = ts.find((t) => t.before_cover_url)?.before_cover_url ?? imgUrl(it.cover_key, 160);
            const promo = imgUrl(it.promo_key, 160);
            const live = ts.some((t) => t.status === "applied" || t.status === "review");
            const picked = sel.has(it.id);
            const fails = ts.filter((t) => t.status === "failed" || t.status === "revert_failed");
            const forceable = ts.filter((t) => t.status === "conflict" || (t.status === "review" && t.error === STILL_IN_REVIEW));
            const errs = ts.filter((t) => t.error && (t.status === "failed" || t.status === "revert_failed" || t.status === "conflict" || isOver(t)));
            const sold = sales?.by_item[it.id];
            return (
              <li key={it.id} {...(canRun ? sm.pressProps(it.id) : {})} onClick={(e) => { if (sm.mode) sm.pick(it.id, e); }}
                className={`flex flex-wrap items-start gap-2 py-2 sm:flex-nowrap ${picked ? "bg-sky-50/60" : ""} ${sm.mode ? "cursor-pointer" : ""}`}>
                {canRun && <input type="checkbox" className="mt-3 shrink-0" checked={picked} aria-label={`เลือก ${it.code}`} onClick={(e) => { e.stopPropagation(); sm.pick(it.id, e); }} onChange={() => {}} />}
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={(e) => { e.stopPropagation(); openBox(it, 0); }} title="กดดูรูปใหญ่" className="rounded-md"><Thumb src={before} size={40} label="เดิม" /></button>
                  <span className="text-slate-300">→</span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); openBox(it, 1); }} title="กดดูรูปใหญ่" className="rounded-md"><Thumb src={promo} size={40} accent={live} label="โปร" /></button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-slate-800">{it.code || "—"} <span className="text-slate-500">{it.name}</span></p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {ts.map((t) => <ShopMark key={t.id} t={t} />)}
                  </div>
                  {sold && (sold.during.qty > 0 || sold.before.qty > 0) && <p className="mt-0.5 text-[11px] text-slate-500">ขายระหว่างโปร {sold.during.qty.toLocaleString()} ชิ้น · ก่อนโปร {sold.before.qty.toLocaleString()} ชิ้น</p>}
                  {errs.slice(0, 3).map((t) => <p key={t.id} className="mt-0.5 text-[11px] text-rose-600">{t.label ?? PLATFORM_LABEL[t.platform]}: {t.error}</p>)}
                </div>
                {canRun && !sm.mode && (fails.length > 0 || forceable.length > 0) && (
                  <div className="flex shrink-0 flex-wrap gap-1">
                    {fails.length > 0 && <button type="button" className={btnSm} disabled={!!busy} onClick={(e) => { e.stopPropagation(); confirmRun({ title: "ลองใหม่รุ่นนี้", message: `${it.code} — ลองส่ง/ย้อนรายการที่ไม่ผ่าน (${fails.length}) อีกครั้งบนร้านจริง`, confirm: "ลองใหม่", run: () => doRun("retry", `retry:${it.id}`, fails.map((t) => t.id)) }); }}>ลองใหม่</button>}
                    {forceable.length > 0 && <button type="button" className={`${btnSm} text-rose-700`} disabled={!!busy} onClick={(e) => { e.stopPropagation(); confirmRun({ title: "ย้อนทับเลย", message: `${it.code} — ${forceable.some((t) => t.status === "conflict") ? "รูปแรกบนร้านถูกเปลี่ยนไปแล้ว (ไม่ใช่ปกโปรของเรา) · ย้อนทับ = เอาปกเดิมก่อนโปรใส่เป็นรูปแรก แทนรูปที่คนเปลี่ยนไว้" : "ร้านยังตรวจปกโปรไม่เสร็จ · ย้อนทับ = ส่งชุดรูปเดิมก่อนโปรให้ร้านอีกรอบ"}`, confirm: "ย้อนทับเลย", danger: true, run: () => doRun("force_revert", `force:${it.id}`, forceable.map((t) => t.id)) }); }}>ย้อนทับเลย</button>}
                  </div>
                )}
              </li>
            );
          })}
          {rows.length > 300 && <li className="py-2 text-center text-[12px] text-slate-500">แสดง 300 จาก {rows.length} รุ่น — ค้นหรือกรองเพื่อดูส่วนที่เหลือ</li>}
        </ul>
      )}
      <ImageLightbox images={box.images} index={box.index} onIndex={(i) => setBox({ ...box, index: i })} onClose={() => setBox({ images: [], index: -1 })} />

      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} title={ask?.title ?? ""} message={ask?.message ?? ""} confirmText={ask?.confirm} variant={ask?.danger ? "danger" : "default"}
        onConfirm={() => { const a = ask; setAsk(null); if (a) void a.run(); }} />
    </div>
  );
}
