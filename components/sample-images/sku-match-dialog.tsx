"use client";
/**
 * SampleSkuMatchDialog — จับคู่รูปตัวอย่างกับ SKU ให้ทีมยืนยัน (เจ้าของเลือกแบบ A + ข้อ 1, 2, 4, 5 · 2026-12-24)
 *   ระบบเสนอคู่ (รูปตัวอย่าง → รูปปก SKU) · ยืนยันทีละรูป หรือยืนยันที่ตรงมากทั้งหมด · เปลี่ยน / ไม่ใช่ / ข้าม / ย้อนกลับ
 *   ยืนยันแล้ว: ลิงก์ลูกค้ารวมเป็นสินค้าเดียวกัน + รูปขึ้นในหน้าสินค้า · ไม่มี SKU = สร้างจากรูปนี้
 * ของกลาง: ERPModal · Choice · ToneChip · AiPriceTag · SkuPicker · SkuFormModal · toast.undo
 * API /api/sample-gallery/matches · กติกา lib/sample-sku-match.ts · คู่มือ docs/sample-customer-gallery.md
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiPriceTag } from "@/components/ai-price-tag";
import { useAuth } from "@/components/auth";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { ToneChip } from "@/components/tone-chip";
import { apiFetch } from "@/lib/api";
import { MATCH_MAX_ITEMS, suggest, type MatchBoard, type MatchChange, type MatchPhoto, type MatchSku, type ScanResult } from "@/lib/sample-sku-match";
import { sampleImgUrl } from "./parts";

const SkuFormModal = dynamic(() => import("@/components/sku-form-modal").then((m) => m.SkuFormModal), { ssr: false });
const PAGE = 40, RATE_WAIT = 20_000, PRICE_KEY = "ai.image_search";
type Filter = "wait" | "none" | "confirmed" | "rejected" | "all";
export type SkuMatchTarget = { brandId: string; albumIds: string[] };

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch("/api/sample-gallery/matches", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
  return j.data as T;
}
const pct = (n: number) => `${Math.round(n * 100)}%`;
const inFilter = (p: MatchPhoto, f: Filter) => f === "all" || (f === "wait" ? p.status === "suggested" : p.status === f);

const Thumb = ({ src, alt, onClick }: { src: string | null; alt: string; onClick?: () => void }) => {
  const box = "h-24 w-24 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover";
  if (!src) return <span className={`${box} flex items-center justify-center text-slate-300`}><Icon value="i:photo" /></span>;
  const img = <img src={src} alt={alt} loading="lazy" className={box} />;
  return onClick ? <button type="button" onClick={onClick} aria-label={alt}>{img}</button> : img;
};

export function SampleSkuMatchDialog({ target, brandName, canEdit, onClose }: {
  /** null = ปิด · albumIds ว่าง = ทุกอัลบั้มของแบรนด์ */
  target: SkuMatchTarget | null;
  brandName: string | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useT(), toast = useToast(), { can } = useAuth();
  const [board, setBoard] = useState<MatchBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("wait");
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<{ done: number; total: number; waiting: boolean } | null>(null);
  const [pickFor, setPickFor] = useState<MatchPhoto | null>(null);
  const [pick, setPick] = useState<SkuPickerValue | null>(null);
  const [createFor, setCreateFor] = useState<MatchPhoto | null>(null);
  const run = useRef(0);   // เลขรอบของการอ่านรูป · เปลี่ยน = หยุดรอบเก่า (กดหยุด / ปิดหน้าต่าง)

  const base = useMemo(() => target && { brand_id: target.brandId, album_ids: target.albumIds }, [target]);
  const load = useCallback(async () => {
    if (!base) return;
    setError(null);
    try { setBoard(await call<MatchBoard>("POST", { ...base, action: "list" })); } catch (e) { setError((e as Error).message); }
  }, [base]);
  useEffect(() => { run.current++; setBoard(null); setScan(null); setFilter("wait"); setLimit(PAGE); setPickFor(null); setCreateFor(null); void load(); const r = run; return () => { r.current++; }; }, [load]);

  const photos = useMemo(() => board?.photos ?? [], [board]);
  const count = useMemo(() => { const n = { wait: 0, none: 0, confirmed: 0, rejected: 0, all: photos.length }; for (const p of photos) n[p.status === "suggested" ? "wait" : p.status]++; return n; }, [photos]);
  const sure = photos.filter((p) => p.status === "suggested" && p.strength === "sure" && p.sku_id);
  const shown = photos.filter((p) => inFilter(p, filter));
  const todo = (board?.todo.photos ?? 0) + (board?.todo.covers ?? 0);
  const createInitial = useMemo(() => (createFor ? { cover_image_r2_key: createFor.key } : null), [createFor]);

  const save = async (items: MatchChange[], message: string, undoable = true, sku?: MatchSku): Promise<boolean> => {
    if (!base || !items.length) return false;
    setBusy(true);
    const before: MatchChange[] = [];
    try {
      for (let i = 0; i < items.length; i += MATCH_MAX_ITEMS) before.push(...(await call<{ before: MatchChange[] }>("PATCH", { ...base, items: items.slice(i, i + MATCH_MAX_ITEMS) })).before);
      const next = new Map(items.map((c) => [c.asset_id, c]));
      setBoard((b) => b && { ...b, skus: sku ? { ...b.skus, [sku.id]: sku } : b.skus, photos: b.photos.map((p) => { const c = next.get(p.id); return c ? { ...p, status: c.status, sku_id: c.sku_id } : p; }) });
      if (undoable) toast.undo(message, () => { void save(before, t("ย้อนกลับแล้ว", "Undone"), false); }, { label: t("ย้อนกลับ", "Undo") }); else toast.success(message);
      return true;
    } catch (e) { toast.error((e as Error).message); if (before.length) void load(); return false; }
    finally { setBusy(false); }
  };
  const confirm = (p: MatchPhoto, sku: MatchSku) => save([{ asset_id: p.id, status: "confirmed", sku_id: sku.id }], t(`จับคู่กับ ${sku.code} แล้ว`, `Matched to ${sku.code}`), true, sku);
  const mark = (p: MatchPhoto, status: "none" | "rejected") => save([{ asset_id: p.id, status, sku_id: null }], status === "none" ? t("ย้ายไปที่ยังไม่เจอคู่", "Moved to No match yet") : t("ข้ามรูปนี้แล้ว", "Photo skipped"));
  const reopen = (p: MatchPhoto) => { const s = suggest(p.candidates); return save([{ asset_id: p.id, status: s.status, sku_id: s.sku_id }], t("เอากลับมารอยืนยันแล้ว", "Back to waiting")); };
  const closePick = () => { setPickFor(null); setPick(null); };
  const choose = async (sku: MatchSku) => { if (pickFor && await confirm(pickFor, sku)) closePick(); };

  /** อ่านทีละชุดจนหมด · หยุดได้ ทำต่อทีหลังได้ (ที่อ่านแล้วไม่เสียเงินซ้ำ) */
  const startScan = async () => {
    if (!base || !todo) return;
    const mine = ++run.current, live = () => run.current === mine, skip: string[] = [];
    let done = 0, covers = 0;
    setScan({ done, total: todo, waiting: false });
    try {
      for (;;) {
        const r = await call<ScanResult>("POST", { ...base, action: "scan", skip });
        if (!live()) return;
        skip.push(...r.failed_ids); done += r.photos + r.covers + r.failed; covers += r.covers;
        const left = r.todo.photos + r.todo.covers;
        setScan({ done, total: done + left, waiting: r.rate_limited });
        if (!left) break;
        if (r.rate_limited) { await new Promise((ok) => setTimeout(ok, RATE_WAIT)); if (!live()) return; }
      }
      if (covers) await call("POST", { ...base, action: "rematch" });   // มีรูปปก SKU ใหม่ → เทียบรูปที่อ่านไว้แล้วอีกรอบ (ไม่เสียเงิน)
      if (!live()) return;
      toast.success(skip.length ? t(`หาคู่เสร็จแล้ว อ่านไม่ได้ ${skip.length} รูป`, `Done. ${skip.length} photos could not be read`) : t("หาคู่เสร็จแล้ว ช่วยตรวจแล้วกดยืนยันได้เลย", "Done. Please review and confirm."));
    } catch (e) { if (live()) toast.error((e as Error).message); }
    finally { if (live()) { setScan(null); void load(); } }
  };
  const stopScan = () => { run.current++; setScan(null); void load(); };

  const created = async (id: string) => {
    const p = createFor;
    setCreateFor(null);
    if (!p || !id) return;
    if (await save([{ asset_id: p.id, status: "confirmed", sku_id: id }], t("สร้าง SKU และจับคู่แล้ว", "SKU created and matched"))) void load();
  };

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50 max-sm:h-11";
  const primary = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50 max-sm:h-11";
  const chip = (p: MatchPhoto) => p.status === "confirmed" ? <ToneChip tone="success"><Icon value="i:check" />{t("ยืนยันแล้ว", "Confirmed")}</ToneChip>
    : p.status === "rejected" ? <ToneChip tone="neutral">{t("ไม่ใช่สินค้าในระบบ", "Not in the system")}</ToneChip>
    : p.status === "suggested" ? <ToneChip tone={p.strength === "sure" ? "success" : "warning"}>{p.strength === "sure" ? t("ตรงมาก", "Strong match") : t("คล้าย ช่วยดูอีกที", "Similar, please check")}</ToneChip>
    : <ToneChip tone="neutral">{p.scanned ? t("ยังไม่เจอคู่", "No match yet") : t("ยังไม่ได้หาคู่", "Not checked yet")}</ToneChip>;

  return (
    <>
      <ERPModal open={!!target} onClose={onClose} size="xl" storageKey="sample-sku-match"
        title={brandName ? t(`จับคู่รูปกับ SKU · ${brandName}`, `Match photos to SKUs · ${brandName}`) : t("จับคู่รูปกับ SKU", "Match photos to SKUs")}
        description={t("ลูกค้าจะเห็นรูปรวมเป็นสินค้าเดียวกันเฉพาะรูปที่ยืนยันแล้ว", "Customers see photos grouped by product only after you confirm them.")}>
        {error ? <ErrorState title={t("โหลดรายการจับคู่ไม่สำเร็จ", "Could not load matches")} hint={error} onRetry={() => void load()} />
          : !board ? <LoadingState className="py-12" /> : (
          <div className="space-y-3">
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-[13px] text-slate-600">
                {scan ? <>
                  <span aria-live="polite" className="flex-1">{scan.waiting ? t("อ่านเร็วเกินโควตา รอสักครู่แล้วทำต่อเอง", "Over the per-minute limit. Resuming shortly.") : t(`กำลังอ่านรูป ${scan.done} จาก ${scan.total}`, `Reading ${scan.done} of ${scan.total}`)}</span>
                  <button type="button" className={btn} onClick={stopScan}>{t("หยุดไว้ก่อน", "Pause")}</button>
                </> : !board.ready ? <span>{t("ระบบอ่านรูปยังไม่พร้อม เลือก SKU เองได้ทุกรูป", "Photo reading is not available. You can still pick SKUs yourself.")}</span>
                  : todo > 0 ? <>
                    <span className="flex-1">{t(`ยังไม่ได้อ่าน: รูปตัวอย่าง ${board.todo.photos} · รูปปก SKU ${board.todo.covers}`, `Not read yet: ${board.todo.photos} samples · ${board.todo.covers} SKU covers`)}</span>
                    <AiPriceTag k={PRICE_KEY} times={todo} />
                    <button type="button" className={primary} disabled={busy} onClick={() => void startScan()}><Icon value="i:search" />{t("ให้ระบบหาคู่", "Find matches")}</button>
                  </> : <span>{t("อ่านครบทุกรูปแล้ว", "All photos have been read")}</span>}
                {board.no_cover > 0 && <span className="w-full text-[12px] text-slate-500">{t(`มี ${board.no_cover} SKU ที่ยังไม่มีรูปปก ระบบหาให้ไม่ได้ ต้องเลือกเอง`, `${board.no_cover} SKUs have no cover photo, so they must be picked by hand.`)}</span>}
              </div>
            )}
            <div className="flex flex-wrap items-end justify-between gap-2">
              <Choice use="one" value={filter} onChange={(f) => { setFilter(f); setLimit(PAGE); }} options={[
                { key: "wait", label: t("รอคุณยืนยัน", "Waiting"), count: count.wait },
                { key: "none", label: t("ยังไม่เจอคู่", "No match"), count: count.none },
                { key: "confirmed", label: t("ยืนยันแล้ว", "Confirmed"), count: count.confirmed },
                { key: "rejected", label: t("ไม่ใช่สินค้าในระบบ", "Not in system"), count: count.rejected },
                { key: "all", label: t("ทั้งหมด", "All"), count: count.all },
              ] satisfies { key: Filter; label: string; count: number }[]} />
              {canEdit && sure.length > 0 && <button type="button" className={primary} disabled={busy || !!scan} onClick={() => void save(sure.map((p) => ({ asset_id: p.id, status: "confirmed", sku_id: p.sku_id })), t(`ยืนยันแล้ว ${sure.length} รูป`, `${sure.length} photos confirmed`))}><Icon value="i:check" />{t(`ยืนยันที่ตรงมากทั้งหมด (${sure.length})`, `Confirm all strong matches (${sure.length})`)}</button>}
            </div>
            {!shown.length ? <EmptyState icon={<Icon value="i:photo" />} title={t("ไม่มีรูปในกลุ่มนี้", "No photos here")} hint={filter === "wait" && todo > 0 ? t("กด \"ให้ระบบหาคู่\" หรือดูกลุ่ม \"ยังไม่เจอคู่\" เพื่อเลือกเอง", "Press Find matches, or open No match to pick by hand.") : undefined} /> : (
              <div className="grid gap-2 lg:grid-cols-2">
                {shown.slice(0, limit).map((p) => {
                  const sku = p.sku_id ? board.skus[p.sku_id] : undefined, score = p.candidates.find((c) => c.sku_id === p.sku_id)?.score;
                  return (
                    <div key={p.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5" data-match={p.status}>
                      <div className="flex items-center gap-2 max-sm:flex-wrap">
                        <Thumb src={sampleImgUrl(p.key, 240)} alt={t(`รูปตัวอย่างจาก ${p.album}`, `Sample from ${p.album}`)} onClick={canEdit ? () => setPickFor(p) : undefined} />
                        <span className="shrink-0 text-slate-400"><Icon value="i:chevron-right" /></span>
                        {sku ? <Thumb src={sku.image_key ? sampleImgUrl(sku.image_key, 240) : null} alt={sku.code} /> : <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 text-2xl text-slate-400">?</span>}
                        <div className="min-w-0 flex-1 space-y-1 text-[13px] max-sm:basis-full">
                          {chip(p)}
                          {sku && <><div className="truncate font-medium text-slate-800">{sku.code}</div><div className="line-clamp-2 text-[12px] text-slate-500" title={sku.name}>{sku.name}</div></>}
                          {p.status === "suggested" && score != null && <div className="text-[12px] text-slate-500">{t(`เหมือน ${pct(score)}`, `${pct(score)} alike`)}</div>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canEdit && p.status === "suggested" && sku && <>
                          <button type="button" className={primary} disabled={busy} onClick={() => void confirm(p, sku)}><Icon value="i:check" />{t("ใช่ ยืนยัน", "Yes, confirm")}</button>
                          <button type="button" className={btn} disabled={busy} onClick={() => setPickFor(p)}>{t("เปลี่ยน SKU", "Change SKU")}</button>
                          <button type="button" className={btn} disabled={busy} onClick={() => void mark(p, "none")}>{t("ไม่ใช่", "No")}</button>
                        </>}
                        {canEdit && p.status === "none" && <>
                          <button type="button" className={primary} disabled={busy} onClick={() => setPickFor(p)}>{t("เลือก SKU", "Pick SKU")}</button>
                          <button type="button" className={btn} disabled={busy} title={t("ไม่ใช่สินค้าในระบบ", "Not a product in the system")} onClick={() => void mark(p, "rejected")}>{t("ข้าม", "Skip")}</button>
                        </>}
                        {canEdit && p.status === "confirmed" && <button type="button" className={btn} disabled={busy} onClick={() => setPickFor(p)}>{t("เปลี่ยน SKU", "Change SKU")}</button>}
                        {canEdit && (p.status === "confirmed" || p.status === "rejected") && <button type="button" className={btn} disabled={busy} onClick={() => void reopen(p)}>{t("ย้อนกลับ", "Undo")}</button>}
                        <span className="ml-auto max-w-[45%] truncate text-[12px] text-slate-400" title={p.album}>{p.album}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {shown.length > limit && <button type="button" className={`${btn} mx-auto !flex`} onClick={() => setLimit((n) => n + PAGE)}>{t(`แสดงเพิ่ม (เหลือ ${shown.length - limit})`, `Show more (${shown.length - limit} left)`)}</button>}
          </div>
        )}
      </ERPModal>

      <ERPModal open={!!pickFor && !createFor} onClose={closePick} size="md" storageKey="sample-sku-pick" title={t("เลือก SKU ให้รูปนี้", "Pick a SKU for this photo")}>
        {pickFor && board && (
          <div className="space-y-4">
            <img src={sampleImgUrl(pickFor.key, 800)} alt={t("รูปตัวอย่าง", "Sample photo")} className="mx-auto max-h-64 rounded-lg object-contain" />
            {pickFor.candidates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[13px] font-medium text-slate-700">{t("คล้ายที่สุด", "Most similar")}</div>
                {pickFor.candidates.map((c) => { const s = board.skus[c.sku_id]; return s && (
                  <button key={s.id} type="button" disabled={busy} onClick={() => void choose(s)} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg border border-slate-200 p-1.5 text-left hover:border-violet-400 hover:bg-violet-50">
                    {s.image_key ? <img src={sampleImgUrl(s.image_key, 160)} alt="" className="h-12 w-12 rounded object-cover" /> : <span className="h-12 w-12 rounded bg-slate-100" />}
                    <span className="min-w-0 flex-1 text-[13px]"><span className="block font-medium text-slate-800">{s.code}</span><span className="block truncate text-[12px] text-slate-500">{s.name}</span></span>
                    <span className="text-[12px] text-slate-500">{pct(c.score)}</span>
                  </button>
                ); })}
              </div>
            )}
            <div className="space-y-1.5">
              <div className="text-[13px] font-medium text-slate-700">{t("ค้นหา SKU", "Search SKUs")}</div>
              <SkuPicker value={pick} onChange={setPick} placeholder={t("พิมพ์รหัสหรือชื่อ", "Type a code or name")} />
              {pick && <button type="button" className={primary} disabled={busy} onClick={() => void choose({ id: pick.id, code: pick.code, name: pick.name, image_key: null }).then(() => load())}><Icon value="i:check" />{t(`ใช้ ${pick.code}`, `Use ${pick.code}`)}</button>}
            </div>
            {can("products.create") && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[13px] text-slate-600">
                <span className="flex-1">{t("ยังไม่มีสินค้านี้ในระบบ?", "Not in the system yet?")}</span>
                <button type="button" className={btn} onClick={() => { setCreateFor(pickFor); closePick(); }}><Icon value="i:plus" />{t("สร้าง SKU จากรูปนี้", "Create a SKU from this photo")}</button>
              </div>
            )}
          </div>
        )}
      </ERPModal>
      {createFor && <SkuFormModal mode="create" initial={createInitial} onClose={() => setCreateFor(null)} onSaved={(id) => void created(id)} />}
    </>
  );
}
